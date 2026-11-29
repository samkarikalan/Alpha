/* Durable, account/club-scoped tournament journal. A save receipt means the
   IndexedDB transaction committed; only the sync worker can mark it synced. */
(function(){'use strict';
const DB='scs-tournament-local-v1', OWNER='scs_tournament_local_owner_v1';
const raw={get:sbGet,post:sbPost,patch:sbPatch,del:sbDelete};
const storage={get:Storage.prototype.getItem,set:Storage.prototype.setItem,remove:Storage.prototype.removeItem,key:Storage.prototype.key,length:Object.getOwnPropertyDescriptor(Storage.prototype,'length').get};
const recordCommits=new Map();
const records=new Map(),actions=new Map(),legacy=new Map(),loaded=new Map(),hydrated=new Set(),commits=new Set();
let activeTournamentId=null;
let database,flight=null,timer=null,lastError='',dbError='',seq=0;
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v)),uuid=()=>crypto.randomUUID(),stamp=()=>new Date().toISOString();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),validTables=new Set(['tournaments','sessions']);
function nativeGet(key){return storage.get.call(localStorage,key);}
function scope(){let user;try{user=typeof authGetUser==='function'?authGetUser():JSON.parse(nativeGet('auth_user')||'null');}catch(_){}const club=typeof getMyClub==='function'?getMyClub():{id:nativeGet('kbrr_my_club_id')};return user?.id&&club?.id?{accountId:String(user.id),clubId:String(club.id),key:String(user.id)+'|'+String(club.id)}:null;}
function assertScope(s){if(scope()?.key!==s.key)throw Error('The account or club changed. The original pending work is retained.');}
function key(s,table,id){return s.key+'|'+table+'|'+id;}
function managed(k){return /^(scs_(?:knockout_|group_|team_(?:event_|main_|tournament_|active_)|tournament_(?:court_session_|cloud_id_)))/.test(k)&&k!=='scs_tournament_sync_outbox_v406';}
function isSession(row){return row?.started_by==='__SCS_TOURNAMENT_COURT_CENTER__'||(row?.rounds_data||[]).some(r=>r.tournament);}
function openDB(){if(!database)database=new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{for(const name of ['records','jobs','legacy','actions'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,{keyPath:'key'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Local tournament database could not be opened.'));r.onblocked=()=>reject(Error('Close other app tabs to open the local tournament database.'));});return database;}
async function transaction(names,work){const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction(names,'readwrite');try{work(tx);}catch(e){tx.abort();reject(e);return;}tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('Local tournament save failed.'));tx.onabort=()=>reject(tx.error||Error('Local tournament save was interrupted.'));});}
async function all(name){const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction(name,'readonly'),r=tx.objectStore(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function track(p){commits.add(p);p.then(()=>commits.delete(p),e=>{commits.delete(p);dbError=e.message;notify();});return p;}
async function ready(forScope,allowChanged=false){const s=forScope||scope();if(!s)return;const generation=s.key;if(!loaded.has(generation)){const promise=(async()=>{const [rs,ls,as]=await Promise.all([all('records'),all('legacy'),all('actions')]);for(const a of as)if(a.scope===generation&&!actions.has(a.key))actions.set(a.key,a);for(const r of rs)if(r.scope===generation&&!records.has(r.key))records.set(r.key,r);for(const r of ls)if(r.scope===generation&&!legacy.has(r.key))legacy.set(r.key,r.value);
 if(!nativeGet(OWNER)&&scope()?.key===generation){const imports=[];for(let i=0;i<storage.length.call(localStorage);i++){const k=storage.key.call(localStorage,i);if(k&&managed(k)){const value=nativeGet(k);const row={key:generation+'|'+k,scope:generation,name:k,value};legacy.set(row.key,value);imports.push(row);}}await transaction(['legacy'],tx=>imports.forEach(r=>tx.objectStore('legacy').put(r)));try{storage.set.call(localStorage,OWNER,generation);}catch(_){} }
 })();loaded.set(generation,promise);promise.catch(e=>{loaded.delete(generation);dbError=e.message;notify();});}await loaded.get(generation);if(!allowChanged)assertScope(s);if(!hydrated.has(generation)){hydrated.add(generation);const cached=[];for(const [name,value] of legacy){if(!name.startsWith(generation+'|'))continue;const parsed=legacySnapshot(name.slice(generation.length+1),value);if(!parsed?.state)continue;const st=parsed.state;if(!st._scsCloudTournamentId)continue;const x=snapshot(parsed.format,st,s);if(findRecord(s,'tournaments',x.row))continue;const record={key:key(s,'tournaments',x.row.id),scope:generation,table:'tournaments',row:x.row,base:null,pending:false,deleted:false};records.set(record.key,record);cached.push(record);}if(cached.length)await transaction(['records'],tx=>cached.forEach(r=>tx.objectStore('records').put(r)));}}
function notify(){window.dispatchEvent(new CustomEvent('scs-tournament-sync-status'));queueMicrotask(renderStatus);}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>sync({background:true}).catch(()=>{}),450);}
const matchTables=new Set(['match_publications','match_passwords','match_scores','match_actions']);let matchFlight=null;

// Session backups do not own event court allocations. Resolve the current
// parent/event metadata without fetching tournament snapshots from Scoreboard.
function publicationAllocation(s,publication,fallback){
 const number=v=>typeof v==='number'?v:typeof v==='string'&&/^\d+$/.test(v.trim())?Number(v):NaN;
 const eventRecord=records.get(key(s,'tournaments',publication.tournamentId)),state=eventRecord&&!eventRecord.deleted?eventRecord.row.state:fallback;
 const refs=[publication.parentKey,state?._scsParentTournamentId,state?._scsKoMainId,state?._scsTeamMainId].filter(Boolean),parent=[...records.values()].find(r=>r.scope===s.key&&r.table==='tournaments'&&!r.deleted&&r.row.state?._scsMainTournament&&[r.row.id,r.row.state.id,r.row.state._scsClientTournamentId].some(id=>id&&refs.includes(id)));
 const eventIds=[state?._scsCourtPoolEventId,state?._scsGroupEventId,state?._scsKoEventId,state?._scsClientTournamentId,publication.event?._scsGroupEventId,publication.event?._scsKoEventId,publication.event?._scsClientTournamentId,publication.tournamentId].filter(Boolean);
 let numbers;for(const id of eventIds)if(Object.hasOwn(parent?.row.state?.courtAllocations||{},id)){numbers=parent.row.state.courtAllocations[id];break;}
 if(numbers===undefined){
  // A live Court Center session may use physical courts while its bracket
  // still has an auto-generated 1..count list. Keep its explicit allocation
  // unless the shared parent has a real allocation for this event.
  if(Array.isArray(fallback?.courtNumbers)&&fallback.courtNumbers.length)numbers=fallback.courtNumbers;
  else if(publication.sourceSessionId&&Array.isArray(publication.courtNumbers)&&publication.courtNumbers.map(number).includes(number(publication.court)))numbers=publication.courtNumbers;
  else if(Array.isArray(state?.courtNumbers))numbers=state.courtNumbers;
  else if(state){const count=number(state.courtCount??state.numCourts);if(Number.isInteger(count)&&count>=0&&count<=64)numbers=Array.from({length:count},(_,i)=>i+1);}
 }
 if(numbers===undefined)numbers=publication.courtNumbers;
 return {...clone(publication),court:number(publication.court),courtNumbers:Array.isArray(numbers)?[...new Set(numbers.map(number))]:numbers};
}
function validatePublicationCourt(publication){const court=publication.court,numbers=publication.courtNumbers;if(!Number.isInteger(court)||court<1||court>64||!Array.isArray(numbers)||numbers.some(n=>!Number.isInteger(n)||n<1||n>64)||!numbers.includes(court)){const error=Error(Number.isInteger(court)?'Court '+court+' is not allocated to this event. Reassign this match to an allocated court, then tap Sync.':'This match has no valid court. Assign it to an event court, then tap Sync.');error.code='INVALID_COURT_ALLOCATION';throw error;}}
async function repairPublicationAllocations(s){
 for(const record of [...records.values()]){if(record.scope!==s.key||record.table!=='match_publications'||!record.pending||!record.row.publication)continue;const publication=publicationAllocation(s,record.row.publication);if(!sameSyncPayload(publication,record.row.publication))await enqueue(s,'match_publications',{...clone(record.row),publication});}
}

function publicationJobs(s,table,row){
 if(window.SCSSportContext?.appModule==='scoreboard'||!['tournaments','sessions'].includes(table))return [];
 const sources=table==='sessions'?(row.rounds_data||[]).filter(r=>r.tournament).map(r=>({state:r.tournament,eventId:r.tournament._scsCloudTournamentId,format:'knockout',games:r.games||[],sessionId:row.id,numbers:r.tournament.courtNumbers||Array.from({length:r.tournament.courtCount??r.tournament.numCourts??r.numCourts??0},(_,i)=>i+1)})):[{state:row.state,eventId:row.id,format:row.format,games:row.format==='team'?(row.state?.encounters||[]).flatMap(e=>e.matches||[]):row.state?.matches||[],numbers:row.state?.courtNumbers||Array.from({length:row.state?.courtCount||row.state?.numCourts||0},(_,i)=>i+1)}];const result=[];
 for(const source of sources){const state=source.state;if(!state||state._scsMainTournament||!(/^[0-9a-f-]{36}$/i.test(source.eventId||'')))continue;
 const parentRef=state._scsParentTournamentId||state._scsKoMainId||state._scsTeamMainId||source.eventId,parent=[...records.values()].find(r=>r.scope===s.key&&r.table==='tournaments'&&r.row.state?._scsMainTournament&&[r.row.id,r.row.state.id,r.row.state._scsClientTournamentId].includes(parentRef)),parentKey=parent?.row.id||parentRef;
 for(const game of source.games){if(!game.court||game.status==='approved'||game.court_center_status==='approved')continue;
 const pairs=table==='sessions'?[game.pair1,game.pair2]:source.format==='group'?[state.assignments?.[game.a],state.assignments?.[game.b]]:game.pairs;if(!pairs?.every(p=>Array.isArray(p)&&p.length===2))continue;
 const matchKey=String(table==='sessions'?game.tournament_match:game.id),metadata={title:state.title||row.title||'Tournament',format:source.format,sport:state.sport||state.scoringRules?.sport,scoringRules:game.scoringRules||state.scoringRules};for(const field of ['_scsClientTournamentId','_scsGroupEventId','_scsKoEventId','_scsGroupKnockoutStage'])if(state[field]!==undefined)metadata[field]=state[field];
 const publication={tournamentId:source.eventId,matchKey,parentKey,event:metadata,pair1:pairs[0],pair2:pairs[1],court:Number(game.court),courtNumbers:source.numbers,started:game.status==='playing'||game.score_status==='scoring'||!!game.started_at||!!game.startedAt,startedAt:game.started_at||game.startedAt,ccid:game.ccid,sourceSessionId:source.sessionId,assignmentRevision:Number(game.assignmentRevision??game.assignment_revision)||0};
 result.push({id:source.eventId+'|'+matchKey,title:metadata.title+' · Match '+matchKey,publication:publicationAllocation(s,publication,state)});
 }}return result;
}
async function queuePublications(s,table,row){for(const value of publicationJobs(s,table,row))await enqueue(s,'match_publications',value);}
async function recoverMatchPublications(s){const snapshots=[...records.values()].filter(r=>r.scope===s.key&&!r.deleted&&['tournaments','sessions'].includes(r.table));for(const record of snapshots)await queuePublications(s,record.table,record.row);}
async function saveMatchPassword(event,matchKey,password){const s=scope();if(!s)throw Error('Sign in to set a match password.');await ready(s);if(!/^[0-9a-f-]{36}$/i.test(event||''))throw Error('The local match identity is not ready. Reopen the event.');await enqueue(s,'match_passwords',{id:event+'|'+matchKey,tournamentId:event,matchKey,password,title:'Match '+matchKey+' · Scoring password'});return confirmRecord('match_passwords',event+'|'+matchKey);}
async function sendIndependentMatch(job){
 if(job.table==='match_publications'){validatePublicationCourt(job.row.publication);const result=await SCSLiveMatches.publish(job.row.publication,job.revision);if(result.club_id!==job.owner.clubId)throw Error('Match publication returned a different club.');return clone(job.row);}
 if(job.table==='match_passwords'){await SCSLiveMatches.password('set',job.row.tournamentId,job.row.matchKey,job.row.password);return clone(job.row);}
 return sendLiveScoreJob(job);
}
async function syncMatches(options={}){
 await ready();const s=scope();if(!s||navigator.onLine===false)return false;
 if(matchFlight){await matchFlight.catch(()=>false);if(!options.afterFlight)return syncMatches({...options,afterFlight:true});return ![...records.values()].some(r=>r.scope===s.key&&matchTables.has(r.table)&&r.pending);}
 matchFlight=(async()=>{if(window.SCSSportContext?.appModule!=='scoreboard'){await recoverMatchPublications(s);await repairPublicationAllocations(s);}const jobs=(await all('jobs')).filter(j=>j.scope===s.key&&matchTables.has(j.table)&&(!options.targetKey||j.key===options.targetKey)&&(!options.allowedKeys||options.allowedKeys.includes(j.key))).sort((a,b)=>Number(b.table==='match_passwords')-Number(a.table==='match_passwords')||Number(b.table==='match_publications')-Number(a.table==='match_publications')||a.created-b.created);
 for(const job of jobs){assertScope(s);const current=records.get(job.key);if(current?.revision!==job.revision)continue;if(current.blocked&&!options.interactive)continue;job.row=clone(current.row);job.base=clone(current.base);
 try{await acknowledge(job,await sendIndependentMatch(job));}catch(error){const record=records.get(job.key);if(record?.revision===job.revision){record.error=error.message;record.errorCode=error.code;record.blocked=['AUTH','SCORING_PASSWORD_REQUIRED','MATCH_APPROVED','MATCH_CHANGED','COURT_OCCUPIED','INVALID_COURT_ALLOCATION','23514','22P02'].includes(error.code);await transaction(['records','jobs'],tx=>{tx.objectStore('records').put(record);const req=tx.objectStore('jobs').get(job.key);req.onsuccess=()=>{if(req.result?.revision===job.revision)tx.objectStore('jobs').put({...req.result,error:record.error,blocked:record.blocked});};});}notify();if(error.code==='AUTH'||navigator.onLine===false)break;}
 }
 return ![...records.values()].some(r=>r.scope===s.key&&matchTables.has(r.table)&&r.pending&&(!options.targetKey||r.key===options.targetKey));
 })().finally(()=>{matchFlight=null;notify();retryPendingChanges();});notify();return matchFlight;
}
async function sync(options={}){if(window.SCSSportContext?.appModule==='scoreboard')return syncMatches(options);if(options.targetKey&&[...matchTables].some(table=>options.targetKey.includes('|'+table+'|')))return syncMatches(options);if(options.parentsOnly)return syncSnapshots(options);const outcomes=await Promise.all([syncMatches(options),syncSnapshots(options)]);return outcomes.every(Boolean);}

// Inserted inside the existing durable journal closure.

async function ingestLiveMatches(matches){
 const s=scope();if(!s)return;await ready(s);const updates=[];
 for(const record of records.values()){if(record.scope!==s.key||!['sessions','tournaments'].includes(record.table)||record.deleted)continue;
  const base=window.SCSLiveMatches.overlay(record.table,record.base||record.row,matches),row=record.pending?record.row:window.SCSLiveMatches.overlay(record.table,record.row,matches);
  if(sameSyncPayload(record.row,row)&&sameSyncPayload(record.base||{},base||{}))continue;
  const updated={...record,row,base};records.set(record.key,updated);hydrateLegacy(s,row);updates.push(updated);
 }
 if(updates.length)await transaction(['records','legacy'],tx=>{for(const r of updates)tx.objectStore('records').put(r);for(const [k,value] of legacy)if(k.startsWith(s.key+'|'))tx.objectStore('legacy').put({key:k,scope:s.key,name:k.slice(s.key.length+1),value});});
}
function matchParts(table,row){
 const parts=[];if(table==='sessions'){for(const r of row?.rounds_data||[])if(r.tournament?._scsCloudTournamentId)for(const game of r.games||[])parts.push({event:r.tournament._scsCloudTournamentId,key:String(game.tournament_match),game,pairs:[game.pair1,game.pair2]});}
 else if(row?.state&&!row.state._scsMainTournament){const state=row.state;for(const m of row.format==='team'?(state.encounters||[]).flatMap(e=>e.matches||[]):state.matches||[])parts.push({event:row.id,key:String(m.id),game:row.format==='knockout'?{...m,...(state.results?.[m.id]?{status:'approved'}:{}),...(state.matchScores?.[m.id]?{score:state.matchScores[m.id]}:{})}:m,pairs:row.format==='group'?[state.assignments?.[m.a],state.assignments?.[m.b]]:m.pairs});}return parts;
}
function matchSkeleton(table,row){const value=clone(row);delete value.updated_at;delete value.status;if(table==='sessions'){delete value.status;for(const round of value.rounds_data||[]){round.games=[];if(round.tournament){delete round.tournament.results;delete round.tournament.matchScores;}}}else if(value.state){delete value.state.assignmentSerial;if(value.format==='knockout'){delete value.state.results;delete value.state.matchScores;}const dynamic=['score','scoreboard','winner','status','court','completedCourt','assignedOrder','completedOrder','startedAt','started_at','scoringRules','conduct_finished','remoteScoreRevision','assignmentRevision'];for(const m of value.format==='team'?(value.state.encounters||[]).flatMap(e=>e.matches||[]):value.state.matches||[])for(const field of dynamic)delete m[field];}return value;}
async function sendMatchChanges(job){
 if(!window.SCSLiveMatches||!await SCSLiveMatches.enabled())return null;
 const desired=matchParts(job.table,job.row),before=matchParts(job.table,job.base);
 if(!desired.length||!job.base||!job.scoreRef&&!equal(matchSkeleton(job.table,job.row),matchSkeleton(job.table,job.base)))return null;
 const changes=desired.filter(part=>{const old=before.find(p=>p.event===part.event&&p.key===part.key);return !old||!equal(part.game,old.game);});
 if(!changes.length)return null;const resolved=await Promise.all(changes.map(part=>SCSLiveMatches.find(part.event,part.key)));if(resolved.some(row=>!row))return null;const results=[];
 for(const [partIndex,part] of changes.entries()){const old=before.find(p=>p.event===part.event&&p.key===part.key),game=part.game,row=resolved[partIndex];
  const approved=game.status==='approved'||game.court_center_status==='approved';
  const assigned=game.court&&(!old?.game.court||Number(old.game.court)!==Number(game.court)||!old.game.started_at&&game.started_at||!old.game.startedAt&&game.startedAt);
  let result=row;const token=job.revision+':'+row.id;
  if(row.direct_publication&&!job.scoreRef&&!approved){
   if(game.score?.finished&&['L','R'].includes(game.winner)&&(!row.data.score?.finished||row.data.winner!==game.winner||!equal(SCSLiveMatches.scorePayload(game.score),row.data.score))){const error=Error('A local finished result needs submission through its match record. It is retained for review; the server score was not overwritten.');error.code='CONFLICT';throw error;}
   results.push(row);continue;
  }
  if(approved){if(row.status!=='approved')result=await SCSLiveMatches.apply(row,'approve',{},token+':approve');}
  else if(assigned||row.status==='pending'&&game.court){if(!part.pairs?.every(p=>Array.isArray(p)&&p.length===2))return null;result=await SCSLiveMatches.apply(row,'assign',{court:Number(game.court),pair1:part.pairs[0],pair2:part.pairs[1],ccid:game.ccid,started:game.status==='playing'||game.score_status==='scoring',startedAt:game.started_at||game.startedAt},token+':assign');}
  else if(!game.court&&old?.game.court)return null;
  if(!approved&&game.score&&(!old||!equal(game.score,old.game.score)||game.winner!==old.game.winner))result=await SCSLiveMatches.apply(result,'score',{score:SCSLiveMatches.scorePayload(game.score),winner:game.winner||null,finish:!!game.conduct_finished},token+':score');
  results.push(result);
 }
 return SCSLiveMatches.overlay(job.table,job.row,results);
}
async function saveLiveScore(match,score,winner,finish){const s=scope();if(!s)throw Error('Sign in before saving scores.');await ready(s,true);return enqueue(s,'match_scores',{id:match.remoteMatch.id,matchRef:clone(match.remoteMatch),score:clone(score),winner:winner||null,finish:!!finish});}
async function manageLiveMatch(match,operation,fields){
 if(!['reassign','unassign','manual'].includes(operation))throw Error('Unknown match action.');const s=scope();if(!s)throw Error('Sign in before changing a match.');await ready(s);
 const previous=records.get(key(s,'match_actions',match.id));if(previous?.pending&&(!previous.blocked||previous.errorCode!=='MATCH_CHANGED'))throw Error('This match has a change waiting to sync. Retry Sync before changing it again.');
 const row={id:match.id,operation,fields:clone(fields||{}),expectedRevision:match.revision,title:(match.event.title||'Tournament')+' · Match '+match.match_key,matchRef:{id:match.id,tournamentId:match.tournament_id,matchKey:match.match_key}};if(previous?.pending)row.previousAttempt=clone(previous.row);
 await enqueue(s,'match_actions',row);await confirmRecord('match_actions',match.id);await SCSLiveMatches.refresh(true);return SCSLiveMatches.values().find(m=>m.id===match.id);
}
async function approveLiveMatch(match){
 const s=scope();if(!s)throw Error('Sign in before approving.');await ready(s);
 const previous=records.get(key(s,'match_actions',match.id));if(previous?.pending&&previous.row.operation!=='approve')throw Error('A match change is waiting to sync. Sync it before approval.');
 await enqueue(s,'match_actions',{id:match.id,operation:'approve',matchRef:{id:match.id,tournamentId:match.tournament_id,matchKey:match.match_key}});
 await confirmRecord('match_actions',match.id);await SCSLiveMatches.refresh(true);return SCSLiveMatches.values().find(row=>row.id===match.id);
}
async function sendLiveScoreJob(job){
 if(!await SCSLiveMatches.enabled())throw Error('The match-sync Worker is unavailable. Keep the saved result and retry after updating it.');
 const all=await SCSLiveMatches.refresh(),match=all.find(m=>m.id===job.row.id);if(!match)throw Error('Assigned match not found.');
 if(['reassign','unassign','manual'].includes(job.row.operation)){if(job.row.operation==='manual'&&match.status==='approved'&&match.data.manual_request===job.revision)return clone(job.row);const result=await SCSLiveMatches.apply({...match,revision:job.row.expectedRevision},job.row.operation,job.row.fields,job.revision);return {...clone(job.row),serverReceipt:{id:result.id,revision:result.revision,status:result.status}};}
 if(job.row.operation==='approve'){if(match.status!=='approved')await SCSLiveMatches.apply(match,'approve',{},job.revision);return clone(job.row);}
 const result=await SCSLiveMatches.apply(match,'score',{score:SCSLiveMatches.scorePayload(job.row.score),winner:job.row.winner,finish:job.row.finish},job.revision);
 if(job.row.winner&&(!['submitted','approved'].includes(result.status)||result.data.winner!==job.row.winner||!equal(result.data.score,SCSLiveMatches.scorePayload(job.row.score))))throw Error('The server has not confirmed this finished result. Keep the local result and retry submission.');
 return {...clone(job.row),serverReceipt:{id:result.id,revision:result.revision,status:result.status,winner:result.data.winner||null}};
}

function matchValue(row,field){if(field.startsWith('state->>'))return row.state?.[field.slice(8)];return row[field];}
function filterRows(rows,query,serverIds){const p=new URLSearchParams(query||'');let result=rows.filter(row=>{for(const [field,rule] of p){if(['select','order','limit','offset'].includes(field))continue;const dot=rule.indexOf('.'),op=rule.slice(0,dot),v=rule.slice(dot+1),actual=matchValue(row,field);if(serverIds?.has(row.id)&&actual===undefined)continue;if(op==='eq'&&String(actual)!==v)return false;if(op==='neq'&&String(actual)===v)return false;if(op==='in'&&!v.replace(/^\(|\)$/g,'').split(',').includes(String(actual)))return false;if(op==='is'&&(v==='null'?actual!=null:String(actual)!==v))return false;if(op==='gte'&&String(actual)<v||op==='gt'&&String(actual)<=v||op==='lte'&&String(actual)>v||op==='lt'&&String(actual)>=v)return false;}return true;});const order=p.get('order');if(order){const [field,direction]=order.split(',')[0].split('.');result.sort((a,b)=>String(a[field]??'').localeCompare(String(b[field]??''))*(direction==='desc'?-1:1));}const offset=Number(p.get('offset'))||0,limit=p.has('limit')?Number(p.get('limit')):result.length;return result.slice(offset,offset+limit);}
function rowsFor(s,table){return [...records.values()].filter(r=>r.scope===s.key&&r.table===table&&!r.deleted).map(r=>clone(r.row));}
function findRecord(s,table,row){if(row.id&&String(row.id).startsWith('local-tournament-')){const old=[...records.values()].find(r=>r.scope===s.key&&r.table===table&&r.legacyId===row.id);if(old)return old;}if(row.id){const r=records.get(key(s,table,row.id));if(r)return r;}if(table==='tournaments'&&row.state?._scsClientTournamentId)return [...records.values()].find(r=>r.scope===s.key&&r.table===table&&r.row.format===row.format&&r.row.state?._scsClientTournamentId===row.state._scsClientTournamentId);}
function clean(value){if(Array.isArray(value))return value.map(clean);if(value&&typeof value==='object'){const out={};for(const k of Object.keys(value).sort())if(!['_scsCloudTournamentId','_scsLocalSync','_scsSyncError'].includes(k))out[k]=clean(value[k]);return out;}return value;}
function equal(a,b){return same(clean(a),clean(b));}
function arrayKey(v){return v&&typeof v==='object'?(v.ccid!=null?'cc:'+v.ccid:v.id!=null?'id:'+v.id:v.tournament_match!=null?'match:'+v.tournament_match:v.round!=null?'round:'+v.round:null):null;}
function merge(base,local,remote,path=''){
 if(equal(local,base))return clone(remote);if(equal(remote,base)||equal(local,remote))return clone(local);
 if(path.endsWith('.activeEventId')||path.endsWith('.updated_at'))return clone(local);
 if(Array.isArray(base)&&Array.isArray(local)&&Array.isArray(remote)&&[...base,...local,...remote].every(x=>arrayKey(x)!=null)){
  const maps=[base,local,remote].map(a=>new Map(a.map(x=>[arrayKey(x),x])));for(const m of maps)if(m.size!==[base,local,remote][maps.indexOf(m)].length)throw Error('Conflicting tournament entries require review.');
  const result=[];for(const id of new Set([...maps[2].keys(),...maps[1].keys(),...maps[0].keys()])){const x=merge(maps[0].get(id),maps[1].get(id),maps[2].get(id),path+'['+id+']');if(x!==undefined)result.push(x);}return result;
 }
 if(base&&local&&remote&&!Array.isArray(base)&&typeof base==='object'&&typeof local==='object'&&typeof remote==='object'){
  const result={};for(const field of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){if(local._scsMainTournament&&remote.courtPoolVersion===1&&['courtCount','courtAllocations','courtPoolVersion'].includes(field)){result[field]=clone(remote[field]);continue;}const value=merge(base[field],local[field],remote[field],path+'.'+field);if(value!==undefined)result[field]=value;}return result;
 }
 const e=Error('Server and device changed the same tournament field ('+(path||'record')+'). Local work is retained for review.');e.code='CONFLICT';throw e;
}
async function remember(s,table,rows){const writes=[];for(const value of rows||[]){if(table==='sessions'&&!isSession(value))continue;let row=clone(value);row.club_id=row.club_id||s.clubId;if(row.club_id!==s.clubId||!row.id)continue;if(table==='tournaments'&&row.state)row.state._scsCloudTournamentId=row.id;const k=key(s,table,row.id),previous=records.get(k);row={...(previous?.base||previous?.row||{}),...row};if(previous?.pending||previous?.draft||previous?.deleted||previous?.localError||Date.parse(previous?.base?.updated_at)>Date.parse(row.updated_at))continue;const record={key:k,scope:s.key,table,row,base:clone(row),pending:false,deleted:false};records.set(k,record);hydrateLegacy(s,row);writes.push(record);}if(writes.length)await transaction(['records','legacy'],tx=>{writes.forEach(r=>tx.objectStore('records').put(r));for(const [k,value] of legacy)if(k.startsWith(s.key+'|'))tx.objectStore('legacy').put({key:k,scope:s.key,name:k.slice(s.key.length+1),value});});}
function mirror(s,name,value){legacy.set(s.key+'|'+name,value);if(scope()?.key===s.key)try{storage.set.call(localStorage,name,value);}catch(_){} }
function hydrateLegacy(s,row){if(row.state){const st=row.state,f=row.format;let name;if(st._scsMainTournament)name=f==='group'?'scs_group_multi_event_v1':f==='team'?'scs_team_main_tournament_v1':'scs_knockout_multi_event_v1';else if(st._scsGroupKnockoutStage!=null)name='scs_group_knockout_'+st._scsGroupEventId+'_'+st._scsGroupKnockoutStage;else if(f==='group')name='scs_group_event_'+(st._scsGroupEventId||st._scsClientTournamentId);else if(f==='team')name='scs_team_event_'+st._scsClientTournamentId;else name='scs_knockout_event_'+(st._scsKoEventId||st._scsClientTournamentId);if(st._scsMainTournament){let selected;try{selected=JSON.parse(legacy.get(s.key+'|'+name)||'null');}catch(_){}if(selected?._scsCloudTournamentId&&selected._scsCloudTournamentId!==row.id)return;}mirror(s,name,JSON.stringify(st));if(f==='group'&&st._scsParentFormat==='knockout')mirror(s,'scs_knockout_event_'+st._scsGroupEventId,JSON.stringify(st));}else if(isSession(row)){const record=records.get(key(s,'sessions',row.id)),compat=clone(row);if(record?.legacyId)compat.id=record.legacyId;mirror(s,'scs_tournament_court_session_v115',JSON.stringify(compat));}}
// Ignore only the generated row timestamp; nested scores, settings and array order remain meaningful.
function sameSyncPayload(a,b){const normalize=value=>Array.isArray(value)?value.map(normalize):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,normalize(value[k])])):value;const payload=row=>{const copy={...row};delete copy.updated_at;return JSON.stringify(normalize(copy));};return payload(a)===payload(b);}
let retryDelay=1500;
function retryPendingChanges(){const s=scope();if(!s||navigator.onLine===false||dbError)return;const pending=[...records.values()].some(r=>r.scope===s.key&&r.pending&&!r.blocked)||[...actions.values()].some(a=>a.scope===s.key&&!a.blocked&&!activeCourtActions.has(a.revision));if(!pending){retryDelay=1500;return;}clearTimeout(timer);timer=setTimeout(()=>sync({background:true}).catch(()=>{}),retryDelay);retryDelay=Math.min(60000,retryDelay*2);}
function enqueue(s,table,data,options={}){
 const row=clone(data),previous=findRecord(s,table,row),legacyId=table==='sessions'&&String(row.id||'').startsWith('local-tournament-')?row.id:previous?.legacyId;if(legacyId&&String(row.id||'').startsWith('local-tournament-'))row.id=previous?.row.id||uuid();row.id=row.id||previous?.row.id||uuid();if(previous?.deleted&&!options.remove)throw Error('This tournament or session was deleted. Its old editor cannot recreate it.');row.club_id=s.clubId;if(table==='tournaments'&&row.state){row.state._scsCloudTournamentId=row.id;row.state._scsClientTournamentId=row.state._scsClientTournamentId||row.id;}
 const k=key(s,table,row.id),old=records.get(k);
 if(old&&!(options.publish&&!old.publishRequested)&&!old.localError&&old.deleted===(options.remove===true)&&(old.pending||old.base||old.draft)&&sameSyncPayload(old.row,row))return Promise.resolve(old.durable===false?recordCommits.get(k+'|'+old.revision):undefined).then(()=>clone(old.row));
 const draft=table==='tournaments'&&!old?.base&&!old?.publishRequested&&!options.publish;
 const revision=Date.now()+'-'+(++seq)+'-'+uuid(),record={key:k,scope:s.key,table,row,base:old?.base||null,pending:!draft,draft,publishRequested:old?.publishRequested||options.publish===true,deleted:options.remove===true,revision,error:'',blocked:false,durable:false,localError:'',legacyId:legacyId||null};
 records.set(k,record);hydrateLegacy(s,row);
 const job={key:k,scope:s.key,owner:s,table,row:clone(row),base:clone(record.base),remove:record.deleted,revision,scoreRef:options.scoreRef||null,created:Date.now(),blocked:false,error:''};
 const promise=track((async()=>{await ready(s,true);await transaction(['records','jobs','legacy'],tx=>{tx.objectStore('records').put({...record,durable:true});if(draft)tx.objectStore('jobs').delete(k);else tx.objectStore('jobs').put(job);for(const [name,value] of legacy)if(name.startsWith(s.key+'|'))tx.objectStore('legacy').put({key:name,scope:s.key,name:name.slice(s.key.length+1),value});});if(records.get(k)?.revision===revision)records.get(k).durable=true;dbError='';notify();if(!options.remove&&['tournaments','sessions'].includes(table))await queuePublications(s,table,row);schedule();return clone(row);})().catch(error=>{const current=records.get(k);if(current?.revision===revision){current.localError=error.message;current.durable=false;current.pending=false;}throw error;}));
 recordCommits.set(k+'|'+revision,promise);promise.then(()=>recordCommits.delete(k+'|'+revision),()=>recordCommits.delete(k+'|'+revision));return promise;
}
function snapshot(format,state,forScope){const s=forScope||scope();if(!s)throw Error('Sign in and select a club before saving tournaments.');const st=clone(state);st._scsClientTournamentId=st._scsClientTournamentId||st._scsGroupEventId||st._scsKoEventId||uuid();state._scsClientTournamentId=st._scsClientTournamentId;const old=findRecord(s,'tournaments',{format,state:st});const id=st._scsCloudTournamentId||old?.row.id||uuid();st._scsCloudTournamentId=id;state._scsCloudTournamentId=id;return {s,row:{...(old?.row||{}),id,club_id:s.clubId,format,title:String(st.title||'Tournament'),status:typeof _scsTournamentStatus==='function'?_scsTournamentStatus(format,st):(st.status||'draft'),state_version:1,state:st,created_by:old?.row.created_by||s.accountId,updated_at:stamp()}};}
async function saveTournament(format,state){const s=scope();if(!s)throw Error('Sign in and select a club before saving.');await ready(s,true);const x=snapshot(format,state,s);const row=await enqueue(x.s,'tournaments',x.row);activeTournamentId=row.id;return row.id;}
function legacySnapshot(name,value){let state;try{state=JSON.parse(value);}catch(_){return null;}if(!state||typeof state!=='object'||Array.isArray(state))return null;let envelope=null;if(state.draw&&name.startsWith('scs_knockout_assist_draft')){envelope=state;state=clone(state.draw);if(state.assistStep==null)state.assistStep=envelope.assistStep;}
 if(name==='scs_tournament_court_session_v115')return isSession(state)?{session:state}:null;
 if(!('title'in state)&&!state._scsMainTournament)return null;
 let format=name.startsWith('scs_group_')?'group':name.startsWith('scs_team_')?'team':name.startsWith('scs_knockout_')?'knockout':null;if(!format)return null;
 const group=name.match(/^scs_group_event_(.+)$/),ko=name.match(/^scs_knockout_event_(.+)$/),team=name.match(/^scs_team_event_(.+)$/),stage=name.match(/^scs_group_knockout_(.+)_([01])$/);
 if(group){state._scsGroupEventId=state._scsGroupEventId||group[1];state._scsClientTournamentId=state._scsClientTournamentId||group[1];}
 if(ko){state._scsClientTournamentId=state._scsClientTournamentId||ko[1];if(state.assignments){format='group';state._scsGroupEventId=state._scsGroupEventId||ko[1];}else state._scsKoEventId=state._scsKoEventId||ko[1];}
 if(team)state._scsClientTournamentId=state._scsClientTournamentId||team[1];
 if(stage){format='knockout';state._scsGroupEventId=stage[1];state._scsGroupKnockoutStage=Number(stage[2]);state._scsClientTournamentId=state._scsClientTournamentId||'group-stage-'+stage[1]+'-'+stage[2];}
 return {format,state,envelope};
}
Storage.prototype.getItem=function(name){if(this!==localStorage||!managed(String(name)))return storage.get.call(this,name);const s=scope();if(!s)return null;const k=s.key+'|'+name;if(legacy.has(k)){const value=legacy.get(k),parsed=legacySnapshot(String(name),value);if(parsed?.state){activeTournamentId=parsed.state._scsCloudTournamentId||activeTournamentId;const r=findRecord(s,'tournaments',{format:parsed.format,state:parsed.state,id:parsed.state._scsCloudTournamentId});if(r?.deleted)return null;}else if(parsed?.session&&findRecord(s,'sessions',parsed.session)?.deleted)return null;return value;}if(!nativeGet(OWNER))return storage.get.call(this,name);return null;};
Storage.prototype.setItem=function(name,value){if(this!==localStorage||!managed(String(name)))return storage.set.call(this,name,value);const s=scope();if(!s)return storage.set.call(this,name,value);name=String(name);value=String(value);const parsed=legacySnapshot(name,value);let task;
 if(parsed?.state){const x=snapshot(parsed.format,parsed.state);activeTournamentId=x.row.id;const previous=findRecord(s,'tournaments',x.row);if(previous?.pending&&previous.base&&equal(x.row.state,previous.base.state))x.row.state=clone(previous.row.state);if(parsed.envelope){parsed.envelope.draw=x.row.state;value=JSON.stringify(parsed.envelope);}else value=JSON.stringify(x.row.state);mirror(s,name,value);if(previous&&!previous.pending&&equal(previous.row.state,x.row.state))task=transaction(['legacy'],tx=>tx.objectStore('legacy').put({key:s.key+'|'+name,scope:s.key,name,value}));else task=enqueue(s,'tournaments',x.row);}
 else if(parsed?.session){const row=parsed.session;if(!row.id)row.id=uuid();value=JSON.stringify(row);mirror(s,name,value);task=enqueue(s,'sessions',row);}
 else{mirror(s,name,value);task=transaction(['legacy'],tx=>tx.objectStore('legacy').put({key:s.key+'|'+name,scope:s.key,name,value}));}
 track(Promise.resolve(task)).catch(()=>{});};
Storage.prototype.removeItem=function(name){if(this!==localStorage||!managed(String(name)))return storage.remove.call(this,name);const s=scope();if(s){legacy.delete(s.key+'|'+name);track(transaction(['legacy'],tx=>tx.objectStore('legacy').delete(s.key+'|'+name))).catch(()=>{});}try{storage.remove.call(this,name);}catch(_){} };
async function tournamentRemoteRead(s,table,query){if(!s)return raw.get(table,query);const params=new URLSearchParams(query||''),id=params.get('id'),known=id?.startsWith('eq.')?records.get(key(s,table,id.slice(3))):null;if(table==='tournaments'||table==='sessions'&&(params.get('started_by')==='eq.__SCS_TOURNAMENT_COURT_CENTER__'||known&&isSession(known.row)))return request(s,'get',table,query);return raw.get(table,query);}
async function read(table,query){const s=scope();if(!s)return tournamentRemoteRead(s,table,query);await ready(s);const queryClub=new URLSearchParams(query||'').get('club_id');
if(queryClub&&queryClub!=='eq.'+s.clubId)return tournamentRemoteRead(s,table,query);let server=[],error;
 try{if(navigator.onLine===false)throw Error('Offline');server=table==='tournaments'?await incrementalRead(s,table,query):await tournamentRemoteRead(s,table,query)||[];assertScope(s);if(window.SCSLiveMatches&&await SCSLiveMatches.enabled()){const live=await SCSLiveMatches.refresh();server=server.map(row=>SCSLiveMatches.overlay(table,row,live));}await remember(s,table,server);}catch(e){error=e;}
 const serverIds=new Set(server.map(r=>r.id)),map=new Map(server.map(r=>[r.id,r]));for(const r of records.values())if(r.scope===s.key&&r.table===table){if(r.deleted){map.delete(r.row.id);serverIds.delete(r.row.id);}else if(r.pending||r.draft||r.localError||error&&!map.has(r.row.id)){map.set(r.row.id,clone(r.row));serverIds.delete(r.row.id);}}
 const result=filterRows([...map.values()],query,serverIds);const idFilter=new URLSearchParams(query||'').get('id'),known=idFilter?.startsWith('eq.')&&records.has(key(s,table,idFilter.slice(3)));if(error&&!result.length&&table==='sessions'&&!known&&!/__SCS_TOURNAMENT_COURT_CENTER__/.test(query||''))throw error;return result;
}
window.sbGet=async function(table,query){if(window.SCSSportContext?.appModule==='scoreboard'&&table==='sessions')return raw.get(table,query);return validTables.has(table)?read(table,query):raw.get(table,query);};
window.sbPost=async function(table,data,prefer){if(table!=='tournaments'&&(table!=='sessions'||!(Array.isArray(data)?data:[data]).every(isSession)))return raw.post(table,data,prefer);const s=scope();if(!s)throw Error('Sign in and select a club before saving.');await ready(s,true);const rows=[];for(const row of Array.isArray(data)?data:[data])rows.push(await enqueue(s,table,row));return rows;};
window.sbPatch=async function(table,query,data,prefer,scoreRef){if(!validTables.has(table))return raw.patch(table,query,data,prefer,scoreRef);const s=scope();if(!s)return raw.patch(table,query,data,prefer,scoreRef);await ready(s,true);let rows=filterRows(rowsFor(s,table),query.replace(/(?:^|&)updated_at=[^&]*/g,''));if(!rows.length){try{assertScope(s);const fetched=await raw.get(table,query.replace(/(?:^|&)updated_at=[^&]*/g,''));await remember(s,table,fetched);rows=fetched||[];}catch(_){}}
 if(table==='sessions'&&!rows.some(isSession)&&!(data.rounds_data||[]).some(r=>r.tournament))return raw.patch(table,query,data,prefer,scoreRef);
 if(!rows.length)throw Error('This tournament is not saved on this device yet. Connect and load it before editing.');const result=[];for(const row of rows){if(table==='sessions'&&!isSession(row))continue;result.push(await enqueue(s,table,{...clone(row),...clone(data)},{scoreRef}));}return result;};
window.sbDelete=async function(table,query){if(!validTables.has(table))return raw.del(table,query);const s=scope();if(!s)return raw.del(table,query);await ready(s,true);let rows=filterRows(rowsFor(s,table),query);if(!rows.length&&table==='tournaments'){assertScope(s);let fetched;try{fetched=await raw.get(table,query);}catch(_){throw Error('Connect and load this tournament before deleting it.');}await remember(s,table,fetched||[]);rows=filterRows(rowsFor(s,table),query);}if(table==='sessions'&&!rows.some(isSession))return raw.del(table,query);for(const row of rows){await enqueue(s,table,row,{remove:true});if(table==='tournaments'){const st=row.state||{},parent=st._scsClientTournamentId,eventId=st._scsGroupEventId||st._scsKoEventId||parent;for(const session of rowsFor(s,'sessions'))if((session.rounds_data||[]).some(r=>{const t=r.tournament||{},p=t._scsParentTournamentId||t._scsKoMainId||t._scsTeamMainId,e=t._scsGroupEventId||t._scsKoEventId||t._scsClientTournamentId;return st._scsMainTournament?p===parent:e===eventId&&(!st._scsParentTournamentId||p===st._scsParentTournamentId);})){await enqueue(s,'sessions',session,{remove:true});}}}return rows;};
async function request(s,method,table,query,data,scoreRef){assertScope(s);if(navigator.onLine===false)throw Error('Offline');const user=typeof authGetUser==='function'?authGetUser():null,token=typeof _getLocalToken==='function'?_getLocalToken():null;if(user?.id!==s.accountId||!token){const e=Error('Sign in again to sync tournament changes.');e.code='AUTH';throw e;}
 let scoringPassword;if(scoreRef){scoringPassword=window.SCSMatchPasswords?.get(scoreRef.tournamentId,scoreRef.matchKey);}
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
 try{const res=await fetch(WORKER_URL+'/tournament/store/'+method,{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({table,query,data,clubId:s.clubId,prefer:'return=representation',userAccountId:s.accountId,sessionToken:token,scoringPassword})});const body=await res.json().catch(()=>null);if(!res.ok){const e=Error(body?.error||'Server sync failed ('+res.status+').');e.code=body?.code||(method==='delta'&&res.status===400&&/Unsupported tournament store action/i.test(body?.error||'')?'WORKER_UPDATE_REQUIRED':res.status===401||res.status===403?'AUTH':res.status===409?'CONFLICT':null);if(e.code==='WORKER_UPDATE_REQUIRED')e.message='Update the Worker before saving changes. Your local edits are retained.';throw e;}return body;}finally{clearTimeout(timeout);}
}
function mergeMatchScore(job,latest){
 const fail=message=>{const error=Error(message);error.code='CONFLICT';throw error;};
 const row=clone(latest),key=String(job.scoreRef.matchKey);let before,next,target;
 if(job.table==='sessions'){
  const localRound=(job.row.rounds_data||[]).find(r=>(r.games||[]).some(g=>String(g.tournament_match)===key));
  next=localRound?.games?.find(g=>String(g.tournament_match)===key);
  const round=(row.rounds_data||[]).find(r=>String(r.round)===String(localRound?.round));
  target=round?.games?.find(g=>next?.ccid?g.ccid===next.ccid:String(g.tournament_match)===key);
  if(!next||!target||!equal([next.pair1,next.pair2],[target.pair1,target.pair2])||Number(next.court)!==Number(target.court))fail('Match assignment changed. Refresh the assigned match before sending.');
  if(target.court_center_status==='approved')fail('This match is approved. Its score cannot be replaced.');
 }else{
  const matches=s=>job.row.format==='team'?(s?.encounters||[]).flatMap(e=>e.matches||[]):s?.matches||[];
  next=matches(job.row.state).find(m=>String(m.id)===key);target=matches(row.state).find(m=>String(m.id)===key);
  const pairs=(state,m)=>job.row.format==='group'?[state.assignments?.[m?.a],state.assignments?.[m?.b]]:m?.pairs;
  if(!next||!target||!equal(pairs(job.row.state,next),pairs(row.state,target))||Number(next.court)!==Number(target.court))fail('Match assignment changed. Refresh the assigned match before sending.');
  if(target.status==='approved')fail('This match is approved. Its score cannot be replaced.');
 }
 if((target.score_status==='scored'||target.status==='score_ready')&&!next.score?.finished)return row;
 if(target.score?.finished&&next.score?.finished&&target.winner&&next.winner&&(target.winner!==next.winner||!equal(target.score.currentScore,next.score.currentScore)||!equal((target.score.completedSets||[]).map(s=>s.score),(next.score.completedSets||[]).map(s=>s.score)))){const error=Error('A different finished result is already on the server. Review both scores before changing it. Your device score is retained.');error.code='CONFLICT';throw error;}
 const fields=job.table==='sessions'?['score','score_status','winner','conduct_finished']:['score','winner','status','remoteScoreRevision','conduct_finished'];
 for(const field of fields)if(Object.hasOwn(next,field))target[field]=clone(next[field]);return row;
}

// Paths are arrays, so player names and IDs containing punctuation are unambiguous.
function deltaChanges(before,after,path=[]){
 if(same(before,after))return [];
 const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
 if(object(before)&&object(after)){let ops=[];for(const name of new Set([...Object.keys(before),...Object.keys(after)])){if(!path.length&&['id','club_id','created_at','created_by'].includes(name))continue;ops.push(...deltaChanges(before[name],after[name],[...path,name]));}return ops;}
 if(Array.isArray(before)&&Array.isArray(after)&&before.length===after.length&&before.every((v,i)=>arrayKey(v)===arrayKey(after[i]))){return before.flatMap((v,i)=>deltaChanges(v,after[i],[...path,String(i)]));}
 return [{path,remove:after===undefined,...(after===undefined?{}:{value:clone(after)})}];
}
function tournamentFamily(s,id){
 const candidates=[...records.values()].filter(r=>r.scope===s.key&&r.table==='tournaments'&&!r.deleted),start=candidates.find(r=>r.row.id===id);if(!start)return [];
 const aliases=r=>[r.row.id,r.row.state?.id,r.row.state?._scsClientTournamentId,r.row.state?._scsGroupEventId,r.row.state?._scsKoEventId].filter(Boolean).map(String);
 const parent=r=>r.row.state?._scsParentTournamentId||r.row.state?._scsKoMainId||r.row.state?._scsTeamMainId;
 let selected=[start],changed=true;while(changed){changed=false;const ids=new Set(selected.flatMap(aliases)),parents=new Set(selected.map(parent).filter(Boolean).map(String));for(const r of candidates)if(!selected.includes(r)&&(ids.has(String(parent(r)))||aliases(r).some(x=>parents.has(x)))){selected.push(r);changed=true;}}
 return selected.sort((a,b)=>Number(!a.row.state?._scsMainTournament)-Number(!b.row.state?._scsMainTournament));
}
async function publishTournament(id=activeTournamentId){
 await settled();const s=scope();if(!s)throw Error('Sign in and select a club first.');const family=tournamentFamily(s,id);if(!family.length)throw Error('Open a tournament before publishing.');
 for(const record of family)if(!record.base||record.draft)await enqueue(s,'tournaments',record.row,{publish:true});
 for(const record of family)await confirmRecord('tournaments',record.row.id);
 notify();return id;
}
async function saveOpenedTournament(id=activeTournamentId){return publishTournament(id);}
// Only metadata is compared on repeat reads; full rows are downloaded for changed IDs.
async function incrementalRead(s,table,query){
 const params=new URLSearchParams(query||''),metadataQuery=new URLSearchParams(params);metadataQuery.set('select','id,updated_at');
 const metadata=await request(s,'get',table,metadataQuery.toString())||[];assertScope(s);
 const changed=metadata.filter(r=>{const cached=records.get(key(s,table,r.id));return !cached?.base||cached.base.updated_at!==r.updated_at;});
 for(let i=0;i<changed.length;i+=100){const ids=changed.slice(i,i+100).map(r=>r.id);if(!ids.length)continue;const q=new URLSearchParams({club_id:'eq.'+s.clubId,id:'in.('+ids.join(',')+')',select:'*'});if(table==='sessions')q.set('started_by','eq.__SCS_TOURNAMENT_COURT_CENTER__');const rows=await request(s,'get',table,q.toString());await remember(s,table,rows||[]);}
 return metadata.map(meta=>{const record=records.get(key(s,table,meta.id));return clone(record?.base||record?.row);}).filter(Boolean);
}
async function refreshFromServer(id=activeTournamentId){
 await ready();const s=scope();if(!s)throw Error('Sign in and select a club first.');if(window.SCSSportContext?.appModule==='scoreboard')return;
 const family=tournamentFamily(s,id),query=new URLSearchParams({club_id:'eq.'+s.clubId});if(family.length){const ids=family.map(r=>r.row.id),aliases=[...new Set(family.flatMap(r=>[r.row.id,r.row.state?.id,r.row.state?._scsClientTournamentId]).filter(v=>/^[a-z0-9_-]+$/i.test(String(v))))];query.set('or','(id.in.('+ids.join(',')+'),'+['_scsParentTournamentId','_scsKoMainId','_scsTeamMainId'].map(field=>'state->>'+field+'.in.('+aliases.join(',')+')').join(',')+')');}
 await incrementalRead(s,'tournaments',query.toString());notify();window.dispatchEvent(new CustomEvent('scs-tournament-master-refreshed'));
}

async function send(job){const s=job.owner;assertScope(s);if(matchTables.has(job.table))return sendIndependentMatch(job);if(['sessions','tournaments'].includes(job.table)){const compact=await sendMatchChanges(job);if(compact)return compact;}const q='id=eq.'+encodeURIComponent(job.row.id)+'&club_id=eq.'+encodeURIComponent(s.clubId);let latest=(await request(s,'get',job.table,q+'&select=*'))?.[0];assertScope(s);
 if(job.remove){if(latest){if(job.base&&latest.updated_at!==job.base.updated_at){const error=Error('The server tournament changed before deletion. Review the master before removing it.');error.code='CONFLICT';throw error;}const removed=await request(s,'delete',job.table,q+'&updated_at=eq.'+encodeURIComponent(latest.updated_at));if(!removed?.length){const error=Error('The server tournament changed during deletion. Local work is retained.');error.code='CONFLICT';throw error;}}return null;}
 if(latest&&job.table==='sessions'&&job.scoreRef){
  const proposed=(job.row.rounds_data||[]).flatMap(r=>r.games||[]);
  for(const game of (latest.rounds_data||[]).flatMap(r=>r.games||[])){if(game.court_center_status!=='approved'||String(game.tournament_match)!==String(job.scoreRef.matchKey))continue;const next=proposed.find(g=>game.ccid?g.ccid===game.ccid:String(g.tournament_match)===String(game.tournament_match));if(!next||!sameSyncPayload({score:game.score,winner:game.winner,status:game.court_center_status},{score:next.score,winner:next.winner,status:next.court_center_status})){const error=Error('An approved result cannot be replaced by a queued score.');error.code='CONFLICT';throw error;}}
 }

 // Older clients aliased row and base after acknowledgement. Court allocation
 // could then alter base without a server write. Equal server versions prove
 // these court fields can be rebased; all other conflict checks remain intact.
 if(job.table==='tournaments'&&!job.row.state?._scsMainTournament&&job.base?.updated_at&&latest?.updated_at===job.base.updated_at&&job.base.state&&latest.state){
  const baseline=clone(job.base);for(const field of ['courtCount','numCourts','courtNumbers']){if(Object.hasOwn(latest.state,field))baseline.state[field]=clone(latest.state[field]);else delete baseline.state[field];}job.base=baseline;
 }

 if(!latest&&job.base){const e=Error('This event is missing from the selected server. The device copy is retained for review.');e.code='CONFLICT';throw e;}
 if(latest&&!job.base&&!equal(job.table==='tournaments'?latest.state:{rounds_data:latest.rounds_data,players:latest.players,scheduler_state:latest.scheduler_state},job.table==='tournaments'?job.row.state:{rounds_data:job.row.rounds_data,players:job.row.players,scheduler_state:job.row.scheduler_state})){const error=Error('A server master already exists. Refresh from server before saving this local draft.');error.code='CONFLICT';throw error;}
 let row=clone(job.row);if(latest&&job.table==='tournaments'&&latest.state?._scsClientTournamentId&&job.row.state?._scsClientTournamentId&&latest.state._scsClientTournamentId!==job.row.state._scsClientTournamentId){const e=Error('This save points to a different event. The device copy is retained.');e.code='CONFLICT';throw e;}if(latest){if(job.scoreRef)row=mergeMatchScore(job,latest);else if(job.base)row=merge(job.base,row,latest);else if(job.table==='tournaments'&&window.SCSTournamentScores&&['group','team'].includes(row.format))SCSTournamentScores.merge(row.format,row.state,latest.state||{});}
 row.id=job.row.id;row.club_id=s.clubId;row.updated_at=stamp();if(row.state)row.state._scsCloudTournamentId=row.id;
 for(let attempt=0;attempt<3;attempt++){
  if(job.scoreRef&&!latest)throw Error('A score submission cannot create a tournament or session. Refresh the assigned match.');
  const payload=job.scoreRef?(job.table==='sessions'?{rounds_data:row.rounds_data,updated_at:row.updated_at}:{state:row.state,updated_at:row.updated_at}):row;
  const result=await request(s,latest&&!job.scoreRef?'delta':latest?'patch':'post',job.table,latest?q+(latest.updated_at?'&updated_at=eq.'+encodeURIComponent(latest.updated_at):''):'',latest&&!job.scoreRef?{changes:deltaChanges(latest,payload)}:payload,job.scoreRef);
  if(Array.isArray(result)&&result.length)return {...row,...result[0]};
  if(!latest)throw Error('Server did not confirm creation. Local work is retained.');
  latest=(await request(s,'get',job.table,q+'&select=*'))?.[0];if(!latest)throw Error('The saved tournament was removed on the server. Local work is retained.');row=job.scoreRef?mergeMatchScore(job,latest):job.base?merge(job.base,job.row,latest):clone(job.row);row.updated_at=stamp();
 }
 const e=Error('Tournament changed during sync. Local work is retained for review.');e.code='CONFLICT';throw e;
}
async function acknowledge(job,row){const current=records.get(job.key);if(!current)return;const updated=current.revision===job.revision?{...current,row:clone(row||current.row),base:clone(row),pending:false,blocked:false,error:'',deleted:job.remove}: {...current,row:row?merge(job.row,current.row,row):clone(current.row),base:clone(row)};records.set(job.key,updated);if(row)hydrateLegacy(job.owner,updated.row);
 await transaction(['records','jobs','legacy'],tx=>{const req=tx.objectStore('jobs').get(job.key);req.onsuccess=()=>{const pending=req.result;if(!pending)return;if(pending.revision===job.revision)tx.objectStore('jobs').delete(job.key);else tx.objectStore('jobs').put({...pending,row:clone(updated.row),base:row});};tx.objectStore('records').put(updated);for(const [name,value] of legacy)if(name.startsWith(job.scope+'|'))tx.objectStore('legacy').put({key:name,scope:job.scope,name:name.slice(job.scope.length+1),value});});notify();}

const activeCourtActions=new Set();
async function recordCourtAction(payload){const s=scope();if(!s)throw Error('Sign in before changing courts.');await ready(s,true);const k=s.key+'|courts|'+payload.parentId+'|'+(payload.eventId||'')+'|'+payload.action,action={key:k,scope:s.key,owner:s,payload:clone(payload),revision:Date.now()+'-'+uuid(),error:'',blocked:false};activeCourtActions.add(action.revision);actions.set(k,action);try{await transaction(['actions'],tx=>tx.objectStore('actions').put(action));}catch(error){activeCourtActions.delete(action.revision);if(actions.get(k)?.revision===action.revision)actions.delete(k);throw error;}notify();return action;}
function allocationState(state,eventId,data){const st=clone(state);if(st._scsMainTournament){st.courtCount=data.total;st.courtAllocations=clone(data.allocations);st.courtPoolVersion=1;}else if(eventId&&String(st._scsGroupEventId||st._scsKoEventId||st._scsClientTournamentId)===String(eventId)){st.courtNumbers=clone(data.courtNumbers);if(st.assignments||st.encounters)st.courtCount=data.courtNumbers.length;else st.numCourts=data.courtNumbers.length;}return st;}
async function finishCourtAction(action,data){activeCourtActions.delete(action.revision);const pending=actions.get(action.key);if(!pending||pending.revision!==action.revision)return;actions.delete(action.key);const parents=[...records.values()].filter(r=>r.scope===action.scope&&r.row.state?._scsMainTournament&&[r.row.id,r.row.state.id,r.row.state._scsClientTournamentId].includes(action.payload.parentId)),aliases=new Set([action.payload.parentId,...parents.flatMap(r=>[r.row.id,r.row.state.id,r.row.state._scsClientTournamentId])]);const changed=[];for(const r of records.values()){if(r.scope!==action.scope)continue;const state=r.row.state,tag=state?._scsParentTournamentId||state?._scsKoMainId||state?._scsTeamMainId,ids=[r.row.id,state?.id,state?._scsClientTournamentId];if(state&&(state._scsMainTournament&&ids.includes(action.payload.parentId)||aliases.has(tag))){r.row={...r.row,state:allocationState(state,action.payload.eventId,data)};if(state._scsMainTournament&&r.base?.state)r.base.state=allocationState(r.base.state,action.payload.eventId,data);hydrateLegacy(action.owner,r.row);changed.push(r);}}
 await transaction(['actions','records','jobs','legacy'],tx=>{const request=tx.objectStore('actions').get(action.key);request.onsuccess=()=>{if(request.result?.revision===action.revision)tx.objectStore('actions').delete(action.key);};for(const r of changed){tx.objectStore('records').put(r);const q=tx.objectStore('jobs').get(r.key);q.onsuccess=()=>{if(q.result&&q.result.revision===r.revision)tx.objectStore('jobs').put({...q.result,row:clone(r.row),base:clone(r.base)});};}for(const [name,value] of legacy)if(name.startsWith(action.scope+'|'))tx.objectStore('legacy').put({key:name,scope:action.scope,name:name.slice(action.scope.length+1),value});});notify();}
async function failCourtAction(action,error){activeCourtActions.delete(action.revision);const current=actions.get(action.key);if(current?.revision!==action.revision)return;current.error=error.message||'Could not confirm court reservation.';current.blocked=error.status>=400&&error.status<500;await transaction(['actions'],tx=>tx.objectStore('actions').put(current));notify();}
async function sendCourtAction(action){assertScope(action.owner);const user=authGetUser(),token=typeof _getLocalToken==='function'?_getLocalToken():null;if(user?.id!==action.owner.accountId||!token)throw Error('Sign in to confirm the court reservation.');const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);try{const response=await fetch(WORKER_URL+'/tournament/courts',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({...action.payload,userAccountId:user.id,sessionToken:token})});const data=await response.json();if(!response.ok){const e=Error(data.error||'Court reservation was not confirmed.');e.status=response.status;throw e;}if(!Array.isArray(data.courtNumbers)||!Number.isInteger(data.total))throw Error('Court service returned an invalid allocation.');await finishCourtAction(action,data);}finally{clearTimeout(timeout);}}

async function syncSnapshots(options={}){await ready();if(flight){const result=await flight.catch(()=>false);if(!options.background&&!options.afterFlight&&status().pending&&navigator.onLine!==false)return sync({...options,afterFlight:true});return result;}const s=scope();if(!s||navigator.onLine===false)return false;let followUp=false;flight=(async()=>{lastError='';const jobs=(await all('jobs')).filter(j=>j.scope===s.key&&!matchTables.has(j.table)&&(!options.targetKey||j.key===options.targetKey)&&(!options.allowedKeys||options.allowedKeys.includes(j.key))).sort((a,b)=>Number(b.table==='match_scores')-Number(a.table==='match_scores')||Number(!a.row.state?._scsMainTournament)-Number(!b.row.state?._scsMainTournament)||a.created-b.created);
 let courtsDone=false;for(const job of [...jobs,null]){if(!courtsDone&&(!job||!job.row.state?._scsMainTournament)){courtsDone=true;if(!options.parentsOnly&&!options.targetKey){for(const action of [...actions.values()].filter(a=>a.scope===s.key&&(!options.courtKeys||options.courtKeys.includes(a.key)))){if(activeCourtActions.has(action.revision)||action.blocked&&!options.interactive)continue;try{await sendCourtAction(action);}catch(error){await failCourtAction(action,error);lastError=error.message;}}}}if(!job)break;if(options.parentsOnly&&!job.row.state?._scsMainTournament)continue;assertScope(s);const current=records.get(job.key);if(current?.revision===job.revision){job.row=clone(current.row);job.base=clone(current.base);}if(current?.revision!==job.revision){followUp=true;continue;}
 if(current?.draft)continue;if(job.blocked&&!options.interactive)continue;
 try{if(options.interactive&&job.scoreRef&&job.error&&window.SCSMatchPasswords&&!await SCSMatchPasswords.authorize(job.scoreRef.tournamentId,job.scoreRef.matchKey))continue;const row=await send(job);await acknowledge(job,row);if(records.get(job.key)?.pending)followUp=true;}
 catch(error){lastError=error.message;const blocked=['CONFLICT','AUTH','SCORING_PASSWORD_REQUIRED','MATCH_APPROVED','WORKER_UPDATE_REQUIRED'].includes(error.code);const current=records.get(job.key);if(current?.revision===job.revision){current.error=error.message;current.blocked=blocked;await transaction(['records','jobs'],tx=>{tx.objectStore('records').put(current);const r=tx.objectStore('jobs').get(job.key);r.onsuccess=()=>{if(r.result?.revision===job.revision)tx.objectStore('jobs').put({...job,error:error.message,blocked});};});}notify();if(!blocked)break;}
 }
 return ![...records.values()].some(r=>r.scope===s.key&&r.pending)&&![...actions.values()].some(a=>a.scope===s.key);
 })().finally(()=>{flight=null;notify();if(followUp)schedule();else retryPendingChanges();});notify();return flight;}
async function readServerRows(table,query){const s=scope();if(!s||!validTables.has(table))throw Error('Select the match club before checking approval.');assertScope(s);if(navigator.onLine===false)throw Error('Connect to check tournament approval before submitting.');const rows=await request(s,'get',table,query);assertScope(s);return rows||[];}
async function confirmRecord(table,id){
 const s=scope();if(!s)throw Error('Sign in and select the match club before sending.');await settled();
 await sync({interactive:true,targetKey:key(s,table,id)});assertScope(s);
 const record=records.get(key(s,table,id));
 if(!record||record.draft||!record.base||record.pending||record.deleted||record.localError||record.durable===false){const error=Error(record?.error||record?.localError||'Result is saved on this device but not confirmed by the server. Retry sending.');error.code=record?.errorCode;throw error;}
 return clone(record.base||record.row);
}
async function settled(){await ready();while(commits.size)await Promise.all([...commits]);if(dbError)throw Error(dbError);}
async function importLegacy(){const s=scope();if(!s)return;let box;try{box=JSON.parse(nativeGet('scs_tournament_sync_outbox_v406')||'{}');}catch(_){return;}for(const [k,item] of Object.entries(box)){if(!k.startsWith(s.clubId+':')||!item?.state)continue;assertScope(s);await saveTournament(item.format,item.state);const latest=JSON.parse(nativeGet('scs_tournament_sync_outbox_v406')||'{}');if(latest[k]?.revision===item.revision){delete latest[k];try{storage.set.call(localStorage,'scs_tournament_sync_outbox_v406',JSON.stringify(latest));}catch(_){}}}}

function openedRecords(s,id=activeTournamentId){
 const all=[...records.values()].filter(r=>r.scope===s.key),family=tournamentFamily(s,id);if(!family.length)return all;
 const ids=new Set(family.map(r=>r.row.id)),aliases=new Set(family.flatMap(r=>[r.row.id,r.row.state?.id,r.row.state?._scsClientTournamentId]));
 return all.filter(r=>r.table==='tournaments'?ids.has(r.row.id):r.table==='sessions'?(r.row.rounds_data||[]).some(round=>{const st=round.tournament;return st&&(ids.has(st._scsCloudTournamentId)||aliases.has(st._scsParentTournamentId||st._scsKoMainId||st._scsTeamMainId));}):ids.has(r.row.tournamentId||r.row.publication?.tournamentId||r.row.matchRef?.tournamentId));
}
function openedCourtActions(s,id=activeTournamentId){const family=tournamentFamily(s,id),aliases=new Set(family.flatMap(r=>[r.row.id,r.row.state?.id,r.row.state?._scsClientTournamentId]));return [...actions.values()].filter(a=>a.scope===s.key&&(!family.length||aliases.has(a.payload.parentId)));}
function openedStatus(){const s=scope();if(!s)return status();const work=openedRecords(s),pending=work.filter(r=>r.pending),courts=openedCourtActions(s);return {pending:pending.length+courts.length,syncing:!!(flight||matchFlight),localError:dbError||work.find(r=>r.localError)?.localError||'',error:pending.find(r=>r.error)?.error||courts.find(a=>a.error)?.error||''};}
async function syncOpened(){const s=scope();if(!s)return false;const allowedKeys=openedRecords(s).map(r=>r.key),courtKeys=openedCourtActions(s).map(a=>a.key);return sync({interactive:true,allowedKeys,courtKeys});}

function status(){const s=scope(),failed=[...records.values()].find(r=>r.scope===s?.key&&r.localError),pending=[...records.values()].filter(r=>r.scope===s?.key&&r.pending&&r.durable!==false).concat([...actions.values()].filter(a=>a.scope===s?.key));return {pending:pending.length,blocked:pending.filter(r=>r.blocked).length,syncing:!!(flight||matchFlight),error:failed?.localError||dbError||pending.find(r=>r.error)?.error||'',localError:failed?.localError||dbError};}
function describe(){const current=records.get(key(scope()||{key:''},'tournaments',activeTournamentId)),s=openedStatus();if(s.localError)return 'Local save failed: '+s.localError;if(current?.draft||current&&!current.base&&!current.pending)return 'Saved locally · Not published';return s.pending?'Saved locally · '+s.pending+' change'+(s.pending===1?'':'s')+' waiting to sync':current?.base?'Saved to server':'No unsent changes on this device';}
function renderStatus(){const save=document.getElementById('scsTournamentHeaderSave'),currentRecord=records.get(key(scope()||{key:''},'tournaments',activeTournamentId));if(save&&!save.hidden)save.hidden=true;const active=document.querySelector('#scsGroupTournament:not([hidden]),#scsTeamTournament:not([hidden]),#scsTournamentOverlay:not([hidden]),#scsScoringOverlay:not([hidden])');let bar=document.getElementById('scsTournamentLocalStatus');const modalOpen=[...document.querySelectorAll('.scs-court-popup-overlay,[role="dialog"][aria-modal="true"],dialog[open]')].some(node=>!node.matches('.scs-gt-sheet')&&!node.closest('[hidden]')&&node.getClientRects().length&&getComputedStyle(node).display!=='none'&&getComputedStyle(node).visibility!=='hidden');if(!active||modalOpen){if(bar){if(!bar.hidden)bar.hidden=true;if(bar.style.display!=='none')bar.style.setProperty('display','none','important');}return;}const headerButton=document.getElementById('scsTournamentHeaderSync');if(headerButton){const current=openedStatus(),caption=smartFlight?'Syncing…':'Sync',description=current.localError?'Sync: local save needs attention':current.error?'Sync: some changes need attention':current.pending?'Sync: changes waiting to send':'Sync tournament';if(headerButton.textContent!==caption)headerButton.textContent=caption;if(headerButton.title!==description)headerButton.title=description;headerButton.setAttribute('aria-label',description);headerButton.onclick=()=>openPanel(true);if(bar){if(!bar.hidden)bar.hidden=true;if(bar.style.display!=='none')bar.style.setProperty('display','none','important');}return;}if(!bar){bar=document.createElement('div');bar.id='scsTournamentLocalStatus';bar.setAttribute('role','status');bar.style.cssText='position:fixed;left:10px;right:10px;z-index:2147483200;padding:8px 12px;border:1px solid #4c8495;border-radius:8px;background:#102e42;color:#e9f7ff;font:14px system-ui;display:flex;gap:12px;align-items:center';bar.innerHTML='<span style="flex:1"></span><button type="button" style="padding:8px;color:inherit;background:#24556e;border:0;border-radius:5px">Sync</button>';bar.querySelector('button').onclick=()=>Promise.resolve(openPanel(true)).catch(e=>{lastError=e.message;notify();});document.body.append(bar);}const s=status(),hidden=!s.localError&&!s.error&&!(s.pending&&navigator.onLine===false);if(bar.hidden!==hidden)bar.hidden=hidden;const display=hidden?'none':'flex';if(bar.style.display!==display)bar.style.setProperty('display',display,'important');let edge=innerHeight;for(const nav of active.querySelectorAll('nav.scs-tm-bottom-nav,nav.scs-tmgr-bottom-nav'))if(nav.getClientRects().length)edge=Math.min(edge,nav.getBoundingClientRect().top);const bottom=Math.max(8,innerHeight-edge+4)+'px';if(bar.style.bottom!==bottom)bar.style.bottom=bottom;const text=s.localError?'Local save needs attention':s.error?'Saved locally · Sync needs attention':s.syncing?'Saved locally · Syncing…':describe();const label=bar.querySelector('span'),button=bar.querySelector('button');if(label.textContent!==text)label.textContent=text;if(button.disabled!==s.syncing)button.disabled=s.syncing;const caption='Sync';if(button.textContent!==caption)button.textContent=caption;}

async function exportBackup(){try{await settled();}catch(_){}const s=scope();if(!s)throw Error('Sign in and select a club to export local tournament data.');const data={version:1,exportedAt:stamp(),accountId:s.accountId,clubId:s.clubId,status:status(),records:[...records.values()].filter(r=>r.scope===s.key),pendingCourtRequests:[...actions.values()].filter(a=>a.scope===s.key),snapshots:[...legacy].filter(([k])=>k.startsWith(s.key+'|')).map(([k,value])=>({name:k.slice(s.key.length+1),value}))};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='SCS-tournaments-'+s.clubId+'-'+Date.now()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function refreshAllocationConflicts(id=activeTournamentId){
 const s=scope();if(!s)throw Error('Sign in and select the tournament club.');await settled();
 const parents=(await readServerRows('tournaments','club_id=eq.'+encodeURIComponent(s.clubId)+'&select=id,state')||[]).filter(r=>r.state?._scsMainTournament&&r.state.courtPoolVersion===1);
 const changed=[];for(const record of records.values()){
  if(record.scope!==s.key||!openedRecords(s,id).includes(record)||!record.pending||!/court allocation changed|not allocated to this event/i.test(record.error||''))continue;
  const next=clone(record.row),states=record.table==='tournaments'?[next.state]:(next.rounds_data||[]).map(r=>r.tournament);let repaired=false;
  for(const state of states){if(!state||state._scsMainTournament)continue;const ref=state._scsParentTournamentId||state._scsKoMainId||state._scsTeamMainId,event=state._scsGroupEventId||state._scsKoEventId||state._scsClientTournamentId;
   const parent=parents.find(p=>[p.id,p.state.id,p.state._scsClientTournamentId].map(String).includes(String(ref)));if(!parent||!Object.hasOwn(parent.state.courtAllocations||{},event))continue;
   const numbers=parent.state.courtAllocations[event],games=record.table==='sessions'?(next.rounds_data||[]).filter(r=>r.tournament===state).flatMap(r=>r.games||[]):state.encounters?(state.encounters||[]).flatMap(e=>e.matches||[]):state.matches||[];
   const occupied=games.find(g=>g.court&&g.status!=='approved'&&g.court_center_status!=='approved'&&!numbers.includes(Number(g.court)));if(occupied)throw Error('Court '+occupied.court+' has a pending match but is no longer allocated. Review this event’s courts before retrying. Your scores are retained.');
   state.courtNumbers=numbers.slice();if(state.assignments||state.encounters)state.courtCount=numbers.length;else state.numCourts=numbers.length;repaired=true;
  }
  if(repaired)changed.push({...record,row:next,blocked:false,error:''});
 }
 await transaction(['records','jobs'],tx=>{for(const record of changed){tx.objectStore('records').put(record);const request=tx.objectStore('jobs').get(record.key);request.onsuccess=()=>{const job=request.result;if(job&&job.revision===record.revision)tx.objectStore('jobs').put({...job,row:clone(record.row),blocked:false,error:''});};}});
 for(const record of changed){records.set(record.key,record);hydrateLegacy(s,record.row);}notify();return changed.length;
}
async function restoreLocalTournament(recordKey){
 const s=scope();if(!s)throw Error('Sign in and select the tournament club first.');await ready(s);if(flight)await flight.catch(()=>false);assertScope(s);
 const current=records.get(recordKey);if(!current||current.scope!==s.key||current.table!=='tournaments'||current.deleted||!current.pending||!current.row?.state)throw Error('This local tournament cannot be restored here.');
 if(!/(removed|missing).*server/i.test(current.error||''))throw Error('Review the current sync error before restoring this tournament.');
 const originalRevision=current.revision,latest=await request(s,'get','tournaments','id=eq.'+encodeURIComponent(current.row.id)+'&club_id=eq.'+encodeURIComponent(s.clubId)+'&select=id');assertScope(s);
 if(latest?.length)throw Error('This tournament now exists on the server. Use Sync now to review it; nothing was overwritten.');
 if(records.get(recordKey)?.revision!==originalRevision)throw Error('The local tournament changed. Review its latest copy before restoring.');
 const revision=Date.now()+'-'+(++seq)+'-'+uuid(),record={...clone(current),base:null,recoveryBase:clone(current.base),revision,error:'',errorCode:null,blocked:false,pending:true,durable:true},job={key:recordKey,scope:s.key,owner:s,table:'tournaments',row:clone(record.row),base:null,remove:false,revision,scoreRef:null,created:Date.now(),blocked:false,error:''};
 await transaction(['records','jobs'],tx=>{tx.objectStore('records').put(record);tx.objectStore('jobs').put(job);});records.set(recordKey,record);notify();return confirmRecord('tournaments',record.row.id);
}

let smartFlight=null;const syncReports=new Map();
function syncIssue(error,code){const value=String(error||'');if(/Invalid allocated court/i.test(value))return 'Saved court details need refreshing. Tap Sync to retry with the event’s current courts.';if(code==='COURT_OCCUPIED'||/unique constraint.*scs_live_match_court|duplicate key.*court/i.test(value))return 'Court occupied. Finish, approve or move its match first.';if(/only free event courts|active matches first/i.test(value))return 'Court is busy. Finish or move its active match before reducing courts.';if(/(removed|missing).*server/i.test(value))return 'Not uploaded: this tournament is missing from the server. Your local copy is safe; review it under Details.';return value||'Saved on this device. Sending has not been confirmed.';}
function syncOverview(s,id){
 const work=openedRecords(s,id),courts=openedCourtActions(s,id),group=(name,test)=>{const rows=work.filter(test),pending=rows.filter(r=>r.pending||r.draft||r.localError);return {name,status:pending.length?'waiting':'ready',detail:pending.length?pending.length+' change'+(pending.length===1?'':'s')+' saved on this device.':'No unsent changes.',issues:pending.map(r=>({label:r.row.title||r.row.publication?.event?.title||'Saved change',message:r.draft?'Local draft. Sync will publish it.':syncIssue(r.localError||r.error,r.errorCode)}))};};
 return {server:{name:'Server',status:'ready',detail:'Sync checks the latest server copy.',issues:[]},tournament:group('Tournament',r=>!matchTables.has(r.table)),matches:group('Scoreboard matches',r=>matchTables.has(r.table)),courts:{name:'Court settings',status:courts.length?'waiting':'ready',detail:courts.length?courts.length+' court change'+(courts.length===1?'':'s')+' not confirmed.':'No unsent changes.',issues:courts.map(a=>({label:'Court settings',message:syncIssue(a.error)}))}};
}
async function smartSync(options={}){
 const s=scope(),id=options.id===undefined?activeTournamentId:options.id;if(window.SCSSportContext?.appModule==='scoreboard')throw Error('Use Tournament to sync setup. Scoreboard matches sync separately.');if(!s)throw Error('Sign in and select a club first.');const reportKey=s.key+'|'+(id||'');
 if(smartFlight){if(smartFlight.key!==reportKey)throw Error('Another tournament is syncing. Its saved work is safe. Try again when it finishes.');return smartFlight.promise;}
 const report={key:reportKey,id,busy:true,summary:'Syncing…',steps:syncOverview(s,id),completedAt:null};
 const emit=()=>{syncReports.set(reportKey,clone(report));try{options.onProgress?.(clone(report));}catch(_){}window.dispatchEvent(new CustomEvent('scs-smart-sync-progress',{detail:{key:reportKey}}));notify();};
 const task=(async()=>{
  let localFailure='';const failures={};try{await settled();assertScope(s);}catch(e){localFailure=e.message;}
  const initial=syncOverview(s,id),before=openedRecords(s,id).filter(r=>r.pending||r.draft).map(r=>({key:r.key,match:matchTables.has(r.table)}));
  if(localFailure||navigator.onLine===false){for(const step of Object.values(report.steps)){step.status='waiting';step.detail=localFailure?'Local save needs attention: '+localFailure:'Offline. Your local work is safe; connect and tap Sync.';}report.summary=localFailure?'Local save needs attention.':'Offline · Nothing sent';report.busy=false;emit();return clone(report);}
  for(const step of Object.values(report.steps)){step.status='running';step.detail='Checking…';}emit();
  // Match delivery starts independently, even if setup downloads or uploads stall.
  const matchTask=(async()=>{try{await syncMatches({interactive:true,allowedKeys:openedRecords(s,id).map(r=>r.key)});assertScope(s);if(window.SCSLiveMatches?.enabled){if(!await SCSLiveMatches.enabled())throw Error('Match service could not be checked. Your local work is safe.');if(SCSLiveMatches.refresh)await SCSLiveMatches.refresh(true);}}catch(e){failures.matches=e.message;}const step=syncOverview(s,id).matches;step.status=step.status==='waiting'||failures.matches?'waiting':'done';step.detail=failures.matches?syncIssue(failures.matches):step.status==='done'?'Match delivery checked; no unsent changes.':step.detail;report.steps.matches=step;emit();})();
  try{await refreshFromServer(id);report.steps.server={name:'Server',status:'done',detail:'Latest server copy checked.',issues:[]};}catch(e){failures.server=e.message;report.steps.server={name:'Server',status:'waiting',detail:'Server check did not finish. '+syncIssue(e.message),issues:[]};}emit();
  try{
   assertScope(s);
   // Tapping Sync explicitly publishes this family's local drafts. Timers still do not.
   for(const record of tournamentFamily(s,id))if(record.draft||!record.base&&!record.pending)await enqueue(s,'tournaments',record.row,{publish:true});
   const scoped=openedRecords(s,id);if(scoped.some(r=>r.pending&&/court allocation changed|not allocated to this event/i.test(r.error||'')))try{await refreshAllocationConflicts(id);}catch(e){failures.tournament=e.message;}
   await syncSnapshots({interactive:true,allowedKeys:openedRecords(s,id).map(r=>r.key),courtKeys:openedCourtActions(s,id).map(a=>a.key)});
  }catch(e){failures.tournament=e.message;}
  await matchTask;assertScope(s);
  // An initial attempt may precede the parent metadata download. Retry this
  // specific metadata error once against the now-refreshed allocation.
  if(report.steps.server.status==='done'&&openedRecords(s,id).some(r=>r.table==='match_publications'&&r.pending&&(r.errorCode==='INVALID_COURT_ALLOCATION'||/Invalid allocated court/i.test(r.error||'')))){
   try{await syncMatches({interactive:true,allowedKeys:openedRecords(s,id).map(r=>r.key)});if(window.SCSLiveMatches?.refresh&&await SCSLiveMatches.enabled())await SCSLiveMatches.refresh(true);delete failures.matches;}catch(e){failures.matches=e.message;}
  }
  const final=syncOverview(s,id);
  for(const name of ['tournament','matches','courts']){
   const step=final[name];if(step.status==='waiting'||failures[name]){step.status='waiting';step.detail=failures[name]?syncIssue(failures[name]):step.detail;}else{step.status='done';const completed=before.filter(r=>(name==='matches'?r.match:name==='tournament'?!r.match:false)&&!records.get(r.key)?.pending).length;step.detail=name==='courts'?initial.courts.status==='waiting'?'Court changes confirmed by server.':'Court settings are up to date.':completed?completed+' change'+(completed===1?'':'s')+' confirmed by server.':name==='matches'?'Matches checked; no unsent changes.':'Tournament is up to date.';}
   report.steps[name]=step;
  }
  const remaining=Object.values(report.steps).filter(step=>step.status==='waiting').length;report.summary=remaining?(4-remaining)+' done · '+remaining+' not done':'Everything is synced';report.completedAt=stamp();report.busy=false;emit();return clone(report);
 })().catch(error=>{report.busy=false;report.summary='Sync could not finish. Your local work is safe.';for(const step of Object.values(report.steps))if(step.status==='running'){step.status='waiting';step.detail=syncIssue(error.message);}emit();return clone(report);}).finally(()=>{smartFlight=null;notify();});
 smartFlight={key:reportKey,promise:task};return task;
}
async function openPanel(autoStart=false){
 await ready();const s=scope(),id=activeTournamentId;if(!s){alert('Sign in and select a club first.');return;}window.scsTournamentMenuToggle?.(false);document.getElementById('scsLocalDataPanel')?.remove();
 const overlay=document.createElement('div');overlay.id='scsLocalDataPanel';overlay.className='scs-court-popup-overlay';
 const modal=document.createElement('section');modal.className='scs-court-popup scs-smart-sync';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Tournament sync');
 modal.style.cssText='max-height:85dvh;overflow-y:auto';const head=document.createElement('div');head.className='scs-smart-sync-head';const title=document.createElement('h3');title.textContent='Tournament sync';
 const close=document.createElement('button');close.type='button';close.textContent='Close';const dismiss=()=>{window.removeEventListener('scs-smart-sync-progress',onProgress);overlay.remove();};close.onclick=dismiss;head.append(title,close);
 const info=document.createElement('p');info.setAttribute('role','status');info.setAttribute('aria-live','polite');const hint=document.createElement('p');hint.className='scs-smart-sync-hint';hint.textContent='Saves your changes and checks for server updates.';
 const button=document.createElement('button');button.type='button';button.className='scs-smart-sync-primary';button.textContent='Sync';
 const list=document.createElement('div');list.className='scs-smart-sync-results';const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Details';const technical=document.createElement('div');details.append(summary,technical);modal.append(head,info,hint,button,list,details);overlay.append(modal);
 let busy=false;const reportKey=s.key+'|'+(id||'');
 function paint(report){if(!overlay.isConnected)return;const steps=report?.steps||syncOverview(s,id);busy=!!report?.busy;button.disabled=busy;button.textContent=busy?'Syncing…':'Sync';modal.setAttribute('aria-busy',String(busy));info.textContent=report?.summary||(Object.values(steps).some(step=>step.status==='waiting')?'Some changes are saved on this device.':'Ready to sync');list.replaceChildren();
  for(const step of Object.values(steps)){const item=document.createElement('section');item.className='scs-smart-sync-result';item.dataset.state=step.status;const heading=document.createElement('strong');heading.textContent=(step.status==='done'?'✓ ':step.status==='waiting'?'! ':step.status==='running'?'↻ ':'')+step.name;const state=document.createElement('span');state.textContent=step.status==='done'?'Done':step.status==='waiting'?'Not done':step.status==='running'?'In progress':'Ready';const text=document.createElement('p');text.textContent=step.detail;item.append(heading,state,text);for(const issue of step.issues||[]){const reason=document.createElement('p');reason.className='scs-smart-sync-issue';reason.textContent=(issue.label===step.name?'':issue.label+' · ')+issue.message;item.append(reason);}list.append(item);}
  technical.replaceChildren();const note=document.createElement('p');note.textContent='Local changes stay on this device until the server confirms them. Occupied courts and conflicting server records need review.';technical.append(note);
  for(const r of openedRecords(s,id)){if(!r.pending||r.table!=='tournaments'||!r.base||r.deleted||!/(removed|missing).*server/i.test(r.error||''))continue;const restore=document.createElement('button');restore.type='button';restore.textContent='Review missing tournament';restore.disabled=busy;restore.onclick=async()=>{if(busy||!confirm('Restore the saved local copy of "'+(r.row.title||'Tournament')+'" to the server using the same ID?'))return;restore.disabled=true;try{await restoreLocalTournament(r.key);await run();}catch(error){info.textContent=syncIssue(error.message);restore.disabled=false;}};technical.append(restore);}
  const backup=document.createElement('button');backup.type='button';backup.textContent='Download local backup';backup.disabled=busy;backup.onclick=()=>exportBackup().catch(e=>{info.textContent=e.message;});technical.append(backup);
 }
 async function run(){if(busy)return;busy=true;button.disabled=true;try{const report=await smartSync({id});paint(report);}catch(e){busy=false;button.disabled=false;info.textContent=syncIssue(e.message);}}
 function onProgress(event){if(!overlay.isConnected){window.removeEventListener('scs-smart-sync-progress',onProgress);return;}if(event.detail?.key===reportKey)paint(syncReports.get(reportKey));}
 window.addEventListener('scs-smart-sync-progress',onProgress);button.onclick=run;overlay.onclick=e=>{if(e.target===overlay)dismiss();};overlay.onkeydown=e=>{if(e.key==='Escape')dismiss();};document.body.append(overlay);paint(syncReports.get(reportKey)?.busy?syncReports.get(reportKey):null);button.focus();if(autoStart===true)run();
}

async function readRemoteScores(){const s=scope();if(s&&window.SCSLiveMatches&&await SCSLiveMatches.enabled()){await SCSLiveMatches.refresh(true);return rowsFor(s,'tournaments').filter(r=>!r.state?._scsMainTournament&&['group','team'].includes(r.format)).map(row=>SCSLiveMatches.overlay('tournaments',row,SCSLiveMatches.values()));}if(!s)throw Error('Select a club to refresh scores.');await ready(s);const rows=await raw.get('tournaments','club_id=eq.'+encodeURIComponent(s.clubId)+'&status=eq.live&select=id,club_id,format,state');assertScope(s);return (rows||[]).filter(row=>row.club_id===s.clubId);}
window.SCSTournamentLocal=Object.freeze({smartSync,openedTournamentId:()=>activeTournamentId,publishTournament,saveOpenedTournament,refreshFromServer,deltaChanges,restoreLocalTournament,manageLiveMatch,syncMatches,saveMatchPassword,ingestLiveMatches,saveLiveScore,approveLiveMatch,readRemoteScores,readServerRows,confirmRecord,ready,settled,saveTournament,sync,importLegacy,status,describe,merge,openPanel,exportBackup,recordCourtAction,finishCourtAction,failCourtAction,saveSession:async row=>{const s=scope();if(!s)throw Error('Select a club before saving.');await ready(s,true);return enqueue(s,'sessions',row);},listSessions:async()=>{await ready();const s=scope();return s?rowsFor(s,'sessions'):[];},isTournamentSession:isSession});
window.addEventListener('online',()=>sync().catch(()=>{}));window.addEventListener('storage',()=>ready().then(notify).catch(()=>{}));document.addEventListener('visibilitychange',()=>{if(!document.hidden)ready().then(()=>sync({background:true})).catch(()=>{});});
document.addEventListener('click',event=>{if(!event.target.closest?.('#scsTournamentManager,#scsTournamentContinue,#scsTournamentOverlay,#scsGroupTournament,#scsTeamTournament'))return;const s=scope();if(!s||hydrated.has(s.key))return;event.preventDefault();event.stopImmediatePropagation();const target=event.target;ready().then(()=>{if(target.isConnected)target.click();}).catch(e=>alert(e.message));},true);
function init(){ready().then(()=>window.SCSSportContext?.appModule==='tournaments'?refreshFromServer().catch(()=>{}):undefined).then(()=>importLegacy()).then(()=>sync({background:true})).catch(e=>{dbError=e.message;notify();});new MutationObserver(renderStatus).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
