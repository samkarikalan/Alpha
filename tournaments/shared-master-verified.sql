-- Additive SCSTDB migration with a business-data preservation assertion.
lock table public.tournaments,public.sessions,public.tournament_live_matches,scs_private.live_match_passwords in share mode;
create temporary table scs_setup_before on commit drop as
select 'tournaments'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,'')) as digest from public.tournaments t
union all
select 'sessions'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,'')) as digest from public.sessions t
union all
select 'matches'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,'')) as digest from public.tournament_live_matches t
union all
select 'passwords'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.match_id)::text,'')) as digest from scs_private.live_match_passwords t;
-- Rev1 shared server master. All RPCs are service-role only; Worker authorizes the club.
create table if not exists public.scs_setup_identity(
 club_id uuid not null, identity_key text not null, record_id uuid not null,
 deleted boolean not null default false, primary key(club_id,identity_key), unique(club_id,record_id)
);
create table if not exists public.scs_setup_receipts(
 club_id uuid not null, request_id text not null, table_name text not null, record_id uuid not null,
 actor_id uuid, accepted_at timestamptz not null default clock_timestamp(), primary key(club_id,request_id)
);
create table if not exists public.scs_setup_changes(
 revision bigint generated always as identity primary key, club_id uuid not null,
 table_name text not null check(table_name in ('tournaments','sessions')), record_id uuid not null, family_key text not null default '',
 deleted boolean not null default false
);
create index if not exists scs_setup_changes_club_revision on public.scs_setup_changes(club_id,revision);
alter table public.scs_setup_identity enable row level security;
alter table public.scs_setup_receipts enable row level security;
alter table public.scs_setup_changes enable row level security;
revoke all on public.scs_setup_identity,public.scs_setup_receipts,public.scs_setup_changes from public,anon,authenticated;
grant all on public.scs_setup_identity,public.scs_setup_receipts,public.scs_setup_changes to service_role;
revoke all on sequence public.scs_setup_changes_revision_seq from public,anon,authenticated;
grant usage,select on sequence public.scs_setup_changes_revision_seq to service_role;

create or replace function public.scs_setup_identity_key(p_club uuid,p_format text,p_state jsonb)
returns text language plpgsql stable set search_path=public,pg_temp as $$
declare parent_ref text; event_ref text;
begin
 if coalesce(p_state->>'_scsMainTournament','false')='true' then
  return jsonb_build_array('main',p_format,coalesce(nullif(p_state->>'_scsClientTournamentId',''),nullif(p_state->>'id',''),p_state->>'_scsCloudTournamentId'))::text;
 end if;
 parent_ref:=coalesce(nullif(p_state->>'_scsParentTournamentId',''),nullif(p_state->>'_scsKoMainId',''),nullif(p_state->>'_scsTeamMainId',''),'');
 select coalesce(nullif(t.state->>'_scsClientTournamentId',''),nullif(t.state->>'id',''),t.id::text) into event_ref
 from public.tournaments t where t.club_id=p_club and t.state->>'_scsMainTournament'='true'
 and parent_ref in (t.id::text,t.state->>'_scsClientTournamentId',t.state->>'id') order by t.created_at,t.id limit 1;
 parent_ref:=coalesce(event_ref,parent_ref);
 event_ref:=coalesce(nullif(p_state->>'_scsGroupEventId',''),nullif(p_state->>'_scsKoEventId',''),nullif(p_state->>'_scsClientTournamentId',''),p_state->>'_scsCloudTournamentId');
 return jsonb_build_array('event',parent_ref,p_format,event_ref,coalesce(p_state->>'_scsGroupKnockoutStage',''))::text;
end $$;

create or replace function public.scs_setup_family_key(p_club uuid,p_format text,p_state jsonb)
returns text language sql stable set search_path=public,pg_temp as $$
 select case when k->>0='main' then k->>2 when coalesce(k->>1,'')<>'' then k->>1 else coalesce(p_state->>'_scsCloudTournamentId',k->>3) end from(select public.scs_setup_identity_key(p_club,p_format,p_state)::jsonb k) x;
$$;

-- Retain old duplicates, but pin one canonical record. Match-linked records take
-- precedence over an accidental empty copy; no scores or tournament data are deleted.
insert into public.scs_setup_identity(club_id,identity_key,record_id)
select club_id,identity_key,id from (
 select t.club_id,t.id,public.scs_setup_identity_key(t.club_id,t.format,t.state||jsonb_build_object('_scsCloudTournamentId',t.id)) as identity_key,
 row_number() over(partition by t.club_id,public.scs_setup_identity_key(t.club_id,t.format,t.state||jsonb_build_object('_scsCloudTournamentId',t.id))
 order by (select count(*) from public.tournament_live_matches m where m.club_id=t.club_id and m.tournament_id=t.id) desc,
 jsonb_array_length(case when jsonb_typeof(t.state->'matches')='array' then t.state->'matches' else '[]' end) desc,t.created_at,t.id) as position
 from public.tournaments t
) ranked where position=1 on conflict do nothing;

create or replace function public.scs_setup_guard() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare ident text; pinned public.scs_setup_identity; old_ident text;
begin
 -- The club lock serializes change sequence allocation with transaction commits.
 perform pg_advisory_xact_lock(hashtextextended('scs-setup:'||coalesce(new.club_id,old.club_id)::text,0));
 if tg_op='DELETE' then return old; end if;
 if tg_op='UPDATE' and (new.id<>old.id or new.club_id<>old.club_id) then raise exception 'Published identity cannot change' using errcode='23514'; end if;
 if tg_table_name='tournaments' then
  ident:=public.scs_setup_identity_key(new.club_id,new.format,new.state||jsonb_build_object('_scsCloudTournamentId',new.id));
  if tg_op='UPDATE' then if exists(select 1 from unnest(array['_scsCloudTournamentId','_scsClientTournamentId','_scsGroupEventId','_scsKoEventId','_scsParentTournamentId','_scsKoMainId','_scsTeamMainId','_scsGroupKnockoutStage']) k where old.state->k is distinct from new.state->k) then raise exception 'Published event identifiers are immutable' using errcode='23514';end if;old_ident:=public.scs_setup_identity_key(old.club_id,old.format,old.state||jsonb_build_object('_scsCloudTournamentId',old.id));if ident<>old_ident then raise exception 'Published event identity cannot change' using errcode='23514';end if;end if;
  select * into pinned from public.scs_setup_identity where club_id=new.club_id and identity_key=ident;
  if found and (pinned.deleted or pinned.record_id<>new.id) then raise exception 'Use the existing server event' using errcode='23505',hint=pinned.record_id::text;end if;
  if not found then insert into public.scs_setup_identity values(new.club_id,ident,new.id,false);end if;
 end if;
 if tg_op='UPDATE' then new.updated_at:=greatest(clock_timestamp(),old.updated_at+interval '1 microsecond');end if;
 return new;
end $$;
create or replace function public.scs_setup_record_change() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare r jsonb:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
 if tg_table_name='tournaments' and tg_op='DELETE' then update public.scs_setup_identity set deleted=true where club_id=old.club_id and record_id=old.id;end if;
 insert into public.scs_setup_changes(club_id,table_name,record_id,deleted,family_key) values((r->>'club_id')::uuid,tg_table_name,(r->>'id')::uuid,tg_op='DELETE',coalesce(public.scs_setup_family_key((r->>'club_id')::uuid,coalesce(r->>'format','knockout'),case when tg_table_name='tournaments' then (r->'state')||jsonb_build_object('_scsCloudTournamentId',r->>'id') else r->'rounds_data'->0->'tournament' end),''));
 return null;
end $$;
drop trigger if exists scs_setup_guard on public.tournaments;
create trigger scs_setup_guard before insert or update or delete on public.tournaments for each row execute function public.scs_setup_guard();
drop trigger if exists scs_setup_guard on public.sessions;
create trigger scs_setup_guard before insert or update or delete on public.sessions for each row execute function public.scs_setup_guard();
drop trigger if exists scs_setup_change on public.tournaments;
create trigger scs_setup_change after insert or update or delete on public.tournaments for each row execute function public.scs_setup_record_change();
drop trigger if exists scs_setup_change on public.sessions;
create trigger scs_setup_change after insert or update or delete on public.sessions for each row execute function public.scs_setup_record_change();

create or replace view public.scs_current_tournaments with(security_invoker=true) as
 select t.* from public.tournaments t join public.scs_setup_identity i on i.club_id=t.club_id and i.record_id=t.id and not i.deleted;
revoke all on public.scs_current_tournaments from public,anon,authenticated;
grant select on public.scs_current_tournaments to service_role;

-- Tournament publication may resolve setup identity, but discovery/scoring still
-- use only normalized matches. No setup record is required for a new local event.
create or replace function public.scs_setup_match_identity_guard() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare pinned public.scs_setup_identity; owner public.tournaments; allocation jsonb; event_ref text;
begin
 select * into pinned from public.scs_setup_identity where club_id=new.club_id and identity_key=public.scs_setup_identity_key(new.club_id,new.event->>'format',new.event||jsonb_build_object('_scsParentTournamentId',new.parent_key,'_scsCloudTournamentId',new.tournament_id));
 if found and (pinned.deleted or pinned.record_id<>new.tournament_id) then raise exception 'Use the existing published event identity; the local duplicate was not published' using errcode='23514';end if;
 select * into owner from public.scs_current_tournaments t where t.club_id=new.club_id and t.state->>'_scsMainTournament'='true' and new.parent_key in(t.id::text,t.state->>'_scsClientTournamentId',t.state->>'id') limit 1;
 event_ref:=coalesce(new.event->>'_scsGroupEventId',new.event->>'_scsKoEventId',new.event->>'_scsClientTournamentId');allocation:=owner.state->'courtAllocations'->event_ref;
 if allocation is not null and new.court is not null and not allocation @> jsonb_build_array(new.court) then raise exception 'This court is not allocated to the event on the server' using errcode='23514';end if;
 return new;
end $$;
drop trigger if exists scs_setup_match_identity on public.tournament_live_matches;
create trigger scs_setup_match_identity before insert on public.tournament_live_matches for each row execute function public.scs_setup_match_identity_guard();


create or replace function public.scs_setup_validate_courts(p_club uuid,p_id uuid,p_before jsonb,p_after jsonb)
returns void language plpgsql set search_path=public,pg_temp as $$
declare st jsonb:=p_after->'state'; previous jsonb:=p_before->'state'; total int; item record; number_value jsonb; held int[]:='{}'; busy record; ref text; owner public.tournaments; event_ref text; allocated jsonb;
begin
 if st->>'_scsMainTournament'='true' then
  if st->'courtCount' is not distinct from previous->'courtCount' and st->'courtAllocations' is not distinct from previous->'courtAllocations' then return;end if;
  if coalesce(st->>'courtCount','') !~ '^([1-9]|[1-5][0-9]|6[0-4])$' then raise exception 'Choose 1 to 64 tournament courts' using errcode='23514';end if;total:=(st->>'courtCount')::int;
  if st?'courtAllocations' and jsonb_typeof(st->'courtAllocations')<>'object' then raise exception 'Invalid court allocation' using errcode='23514';end if;
  for item in select * from jsonb_each(coalesce(st->'courtAllocations','{}')) loop
   if jsonb_typeof(item.value)<>'array' then raise exception 'Invalid event court list' using errcode='23514';end if;
   for number_value in select value from jsonb_array_elements(item.value) loop
    if jsonb_typeof(number_value)<>'number' or number_value::text !~ '^[0-9]+$' then raise exception 'Court IDs must be integers' using errcode='23514';end if;
    if number_value::text::int not between 1 and total or number_value::text::int=any(held) then raise exception 'Court allocations overlap or exceed the tournament total' using errcode='23514';end if;
    held:=array_append(held,number_value::text::int);
   end loop;
  end loop;
  for busy in select m.court,m.event from public.tournament_live_matches m where m.club_id=p_club and m.parent_key in(p_id::text,st->>'_scsClientTournamentId',st->>'id') and m.status in('assigned','playing','submitted') loop
   event_ref:=coalesce(busy.event->>'_scsGroupEventId',busy.event->>'_scsKoEventId',busy.event->>'_scsClientTournamentId');
   if busy.court>total or st->'courtAllocations' is not null and not coalesce(st->'courtAllocations'->event_ref @> jsonb_build_array(busy.court),false) then raise exception 'An occupied court cannot be removed. Finish or move its active match first.' using errcode='23514';end if;
  end loop;
 else
  ref:=coalesce(st->>'_scsParentTournamentId',st->>'_scsKoMainId',st->>'_scsTeamMainId');
  select * into owner from public.scs_current_tournaments t where t.club_id=p_club and t.state->>'_scsMainTournament'='true' and ref in(t.id::text,t.state->>'_scsClientTournamentId',t.state->>'id') limit 1;
  event_ref:=coalesce(st->>'_scsCourtPoolEventId',st->>'_scsGroupEventId',st->>'_scsKoEventId',st->>'_scsClientTournamentId');allocated:=owner.state->'courtAllocations'->event_ref;
  if allocated is not null and st->'courtNumbers' is distinct from previous->'courtNumbers' and st->'courtNumbers' is distinct from allocated then raise exception 'Event courts are controlled by the tournament allocation' using errcode='23514';end if;
  if allocated is not null and ((st->'courtCount' is distinct from previous->'courtCount' and (st->>'courtCount')::int<>jsonb_array_length(allocated)) or (st->'numCourts' is distinct from previous->'numCourts' and (st->>'numCourts')::int<>jsonb_array_length(allocated))) then raise exception 'Event court count must match its tournament allocation' using errcode='23514';end if;
 end if;
end $$;

create or replace function public.scs_setup_resolve(p_club uuid,p_format text,p_state jsonb)
returns setof public.tournaments language sql stable set search_path=public,pg_temp as $$
 select t.* from public.scs_setup_identity i join public.tournaments t on t.id=i.record_id and t.club_id=i.club_id
 where i.club_id=p_club and i.identity_key=public.scs_setup_identity_key(p_club,p_format,p_state) and not i.deleted;
$$;
create or replace function public.scs_setup_publish(p_club uuid,p_row jsonb,p_request text,p_actor uuid default null)
returns setof public.tournaments language plpgsql set search_path=public,pg_temp as $$
declare ident text; pinned public.scs_setup_identity; r public.tournaments;
begin
 if p_request is null or length(p_request) not between 1 and 180 then raise exception 'Request ID required' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('scs-setup:'||p_club::text,0));
 p_row:=jsonb_set(p_row,'{state,_scsCloudTournamentId}',to_jsonb(p_row->>'id'),true);
 ident:=public.scs_setup_identity_key(p_club,p_row->>'format',p_row->'state');
 if exists(select 1 from public.scs_setup_identity where club_id=p_club and record_id=(p_row->>'id')::uuid and identity_key<>ident) then raise exception 'Published event identity cannot change' using errcode='23514';end if;
 select * into pinned from public.scs_setup_identity where club_id=p_club and identity_key=ident;
 if found then
  if pinned.deleted then raise exception 'This event was deleted on the server' using errcode='23514';end if;
  -- Existing publication is returned verbatim: never apply the caller's snapshot.
  return query select * from public.tournaments where club_id=p_club and id=pinned.record_id;return;
 end if;
 r:=jsonb_populate_record(null::public.tournaments,p_row);
 insert into public.tournaments(id,club_id,format,title,status,state_version,state,created_by,started_at,completed_at)
 values(coalesce(r.id,gen_random_uuid()),p_club,r.format,coalesce(r.title,''),coalesce(r.status,'draft'),coalesce(r.state_version,1),coalesce(r.state,'{}'),p_actor,r.started_at,r.completed_at) returning * into r;
 insert into public.scs_setup_receipts values(p_club,p_request,'tournaments',r.id,p_actor,clock_timestamp());
 return next r;
end $$;

create or replace function public.scs_setup_edit(p_club uuid,p_table text,p_id uuid,p_expected timestamptz,p_changes jsonb,p_request text,p_actor uuid default null)
returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare current_row jsonb; op jsonb; path text[]; path_item text; allowed text[]; changed jsonb; cols text; receipt public.scs_setup_receipts; top_key text;
begin
 if p_table not in ('tournaments','sessions') or p_request is null or length(p_request) not between 1 and 180 or jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>20000 then raise exception 'Invalid edit request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('scs-setup:'||p_club::text,0));
 select * into receipt from public.scs_setup_receipts where club_id=p_club and request_id=p_request;
 if found and (receipt.record_id<>p_id or receipt.table_name<>p_table) then raise exception 'Request ID belongs to another record' using errcode='23514';end if;
 execute format('select to_jsonb(t) from public.%I t where id=$1 and club_id=$2 for update',p_table) into current_row using p_id,p_club;
 if current_row is null then raise exception 'Server record not found' using errcode='P0002';end if;
 if receipt.request_id is not null then return jsonb_build_array(current_row);end if;
 if p_expected is null or (current_row->>'updated_at')::timestamptz<>p_expected then return '[]'::jsonb;end if;
 if p_table='tournaments' and not exists(select 1 from public.scs_setup_identity where club_id=p_club and record_id=p_id and not deleted) then raise exception 'Use the canonical server event' using errcode='23514';end if;
 if p_table='sessions' and current_row->>'started_by'<>'__SCS_TOURNAMENT_COURT_CENTER__' then raise exception 'Not a tournament session' using errcode='23514';end if;
 allowed:=case when p_table='tournaments' then array['title','status','state_version','state','started_at','completed_at'] else array['date','shuttle_data','scheduler_state','handover_pin','source_slot_id','status','players','rounds_data'] end;
 changed:=current_row;
 for op in select value from jsonb_array_elements(p_changes) loop
  if jsonb_typeof(op->'path')<>'array' or jsonb_array_length(op->'path') not between 1 and 100 then raise exception 'Invalid edit path' using errcode='22023';end if;
  path:=array(select value from jsonb_array_elements_text(op->'path'));
  if path[1]='updated_at' then continue;end if;
  if not path[1]=any(allowed) or path&&array['__proto__','prototype','constructor'] then raise exception 'Invalid edit path' using errcode='22023';end if;
  if p_table='tournaments' and path[1]='state' and (cardinality(path)=1 or path[2] in ('_scsCloudTournamentId','_scsClientTournamentId','_scsGroupEventId','_scsKoEventId','_scsParentTournamentId','_scsKoMainId','_scsTeamMainId','_scsGroupKnockoutStage','_scsMainTournament')) then raise exception 'Published identity/state cannot be replaced' using errcode='23514';end if;
  if cardinality(path)>1 then
   if changed #> path[1:cardinality(path)-1] is null then raise exception 'Edit path changed on the server' using errcode='40001';end if;
   if jsonb_typeof(changed #> path[1:cardinality(path)-1])='array' and (path[cardinality(path)] !~ '^(0|[1-9][0-9]*)$' or length(path[cardinality(path)])>8) then raise exception 'Invalid array edit' using errcode='22023';end if;
   if jsonb_typeof(changed #> path[1:cardinality(path)-1])='array' and (coalesce((op->>'remove')::boolean,false) or path[cardinality(path)]::int>=jsonb_array_length(changed #> path[1:cardinality(path)-1])) then raise exception 'Array edit no longer matches' using errcode='40001';end if;
  end if;
  if coalesce((op->>'remove')::boolean,false) then
   if cardinality(path)=1 then raise exception 'Cannot remove a database column' using errcode='22023';end if;
   changed:=changed #- path;
  elsif op?'value' then changed:=jsonb_set(changed,path,op->'value',true);
  else raise exception 'Missing edit value' using errcode='22023';end if;
 end loop;
 if changed=current_row then insert into public.scs_setup_receipts values(p_club,p_request,p_table,p_id,p_actor,clock_timestamp());return jsonb_build_array(current_row);end if;
 if p_table='tournaments' then perform public.scs_setup_validate_courts(p_club,p_id,current_row,changed);end if;
 -- A service-only RPC updates only permitted columns. No dynamic identifiers originate from the request.
 if p_table='tournaments' then
  update public.tournaments set title=changed->>'title',status=changed->>'status',state_version=(changed->>'state_version')::int,state=changed->'state',started_at=(changed->>'started_at')::timestamptz,completed_at=(changed->>'completed_at')::timestamptz where id=p_id and club_id=p_club returning to_jsonb(tournaments.*) into current_row;
 else
  update public.sessions set date=changed->>'date',shuttle_data=changed->'shuttle_data',scheduler_state=changed->'scheduler_state',handover_pin=changed->>'handover_pin',source_slot_id=(changed->>'source_slot_id')::uuid,status=changed->>'status',players=changed->'players',rounds_data=changed->'rounds_data' where id=p_id and club_id=p_club returning to_jsonb(sessions.*) into current_row;
 end if;
 insert into public.scs_setup_receipts values(p_club,p_request,p_table,p_id,p_actor,clock_timestamp());
 return jsonb_build_array(current_row);
end $$;

create or replace function public.scs_setup_feed(p_club uuid,p_since bigint default 0,p_limit int default 200,p_root text default null)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare result jsonb; last_revision bigint;
begin
 select jsonb_agg(jsonb_build_object('revision',c.revision::text,'table',c.table_name,'id',c.record_id,'deleted',c.deleted or case when c.table_name='tournaments' then t.id is null else s.id is null end,
 'row',case when c.table_name='tournaments' then to_jsonb(t) else to_jsonb(s) end)),max(c.revision) into result,last_revision
 from (select * from public.scs_setup_changes where club_id=p_club and revision>greatest(p_since,0) order by revision limit least(greatest(p_limit,1),200)) c
 left join public.scs_current_tournaments t on c.table_name='tournaments' and t.club_id=p_club and t.id=c.record_id
 left join public.sessions s on c.table_name='sessions' and s.club_id=p_club and s.id=c.record_id where p_root is null or c.family_key=p_root;
 select max(revision) into last_revision from(select revision from public.scs_setup_changes where club_id=p_club and revision>greatest(p_since,0) order by revision limit least(greatest(p_limit,1),200)) scanned;
 return jsonb_build_object('changes',coalesce(result,'[]'::jsonb),'cursor',coalesce(last_revision,p_since,0)::text,'more',exists(select 1 from public.scs_setup_changes where club_id=p_club and revision>coalesce(last_revision,p_since,0)));
end $$;
-- Seed the current master once, so cursor zero works for new and existing devices.
insert into public.scs_setup_changes(club_id,table_name,record_id,family_key)
select club_id,'tournaments',id,public.scs_setup_family_key(club_id,format,state||jsonb_build_object('_scsCloudTournamentId',id)) from public.scs_current_tournaments t where not exists(select 1 from public.scs_setup_changes c where c.club_id=t.club_id and c.table_name='tournaments' and c.record_id=t.id);
insert into public.scs_setup_changes(club_id,table_name,record_id,family_key)
select club_id,'sessions',id,coalesce(public.scs_setup_family_key(club_id,'knockout',rounds_data->0->'tournament'),'') from public.sessions s where not exists(select 1 from public.scs_setup_changes c where c.club_id=s.club_id and c.table_name='sessions' and c.record_id=s.id);

revoke all on function public.scs_setup_identity_key(uuid,text,jsonb),public.scs_setup_family_key(uuid,text,jsonb),public.scs_setup_guard(),public.scs_setup_validate_courts(uuid,uuid,jsonb,jsonb),public.scs_setup_match_identity_guard(),public.scs_setup_record_change(),public.scs_setup_resolve(uuid,text,jsonb),public.scs_setup_publish(uuid,jsonb,text,uuid),public.scs_setup_edit(uuid,text,uuid,timestamptz,jsonb,text,uuid),public.scs_setup_feed(uuid,bigint,int,text) from public,anon,authenticated;
grant execute on function public.scs_setup_identity_key(uuid,text,jsonb),public.scs_setup_family_key(uuid,text,jsonb),public.scs_setup_guard(),public.scs_setup_validate_courts(uuid,uuid,jsonb,jsonb),public.scs_setup_match_identity_guard(),public.scs_setup_record_change(),public.scs_setup_resolve(uuid,text,jsonb),public.scs_setup_publish(uuid,jsonb,text,uuid),public.scs_setup_edit(uuid,text,uuid,timestamptz,jsonb,text,uuid),public.scs_setup_feed(uuid,bigint,int,text) to service_role;

notify pgrst, 'reload schema';

do $verify$
begin
if exists(select * from (select 'tournaments'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,'')) as digest from public.tournaments t
union all
select 'sessions'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,'')) as digest from public.sessions t
union all
select 'matches'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.id)::text,'')) as digest from public.tournament_live_matches t
union all
select 'passwords'::text as source,count(*) as count,md5(coalesce(jsonb_agg(to_jsonb(t) order by t.match_id)::text,'')) as digest from scs_private.live_match_passwords t) after_rows except select * from scs_setup_before) then raise exception 'Business data changed during the setup migration';end if;
end $verify$;
