(function(){
'use strict';
const tx=(key,fallback)=>typeof t==='function'?t(key):fallback;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api=window.ScsApi=window.ScsApi||{};
api.cards=api.cards||{};
api.buttons=api.buttons||{};
api.navigation=api.navigation||{};
api.events=api.events||{};
// One palette per view. Components consume tokens rather than fixed view colours.
api.tournamentTheme=(()=>{
 const storageKey='scs_tournament_view_colors_v1',defaults={organizer:'#184c87',event:'#008a38'};
 const valid=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
 let colors={...defaults};try{const saved=JSON.parse(localStorage.getItem(storageKey)||'{}');for(const role of Object.keys(defaults))if(valid(saved[role]))colors[role]=saved[role].toLowerCase();}catch(_){}
 function palette(role){const hex=colors[role]||defaults.organizer,r=parseInt(hex.slice(1,3),16)/255,g=parseInt(hex.slice(3,5),16)/255,b=parseInt(hex.slice(5,7),16)/255,max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;let hue=0;if(d){hue=max===r?((g-b)/d+(g<b?6:0)):max===g?(b-r)/d+2:(r-g)/d+4;hue*=60;}const saturation=d?Math.max(28,Math.min(82,d/(1-Math.abs(2*l-1))*100)):0;
  const shade=(light,factor=1)=>'hsl('+hue.toFixed(2)+' '+(saturation*factor).toFixed(2)+'% '+light+'%)';
  const foreground=light=>{const level=light/100,s=saturation/100,c=(1-Math.abs(2*level-1))*s,x=c*(1-Math.abs((hue/60)%2-1)),m=level-c/2,h=Math.floor(hue/60),rgb=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][h%6].map(v=>v+m),linear=rgb.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4),lum=.2126*linear[0]+.7152*linear[1]+.0722*linear[2];return 1.05/(lum+.05)>=4.5?shade(100,0):shade(0,0);};
  return {buttonText:foreground(28),selectedText:foreground(39),base:hex,hue:hue.toFixed(2),bg:shade(11),surface:shade(16,.82),raised:shade(22,.72),header:shade(14),input:shade(10,.8),button:shade(28),selected:shade(39),accent:shade(77,.85),border:shade(47,.65),text:shade(96,.32),muted:shade(79,.4)};
 }
 function attach(node,role){if(!node)return;role=role==='event'?'event':'organizer';const p=palette(role),signature=role+'|'+p.base;if(node.id==='scsTournamentPersistentHeader'&&window.SCSSportContext?.appModule==='tournaments'){const meta=document.getElementById('metaThemeColor')||document.querySelector('meta[name="theme-color"]');if(meta&&meta.getAttribute('content')!==p.header)meta.setAttribute('content',p.header);}if(node.dataset.scsTournamentTheme===role&&node._scsThemeSignature===signature)return;node.dataset.scsTournamentTheme=role;node._scsThemeSignature=signature;for(const [key,value] of Object.entries(p))node.style.setProperty('--scs-ui-'+key,value);for(const [name,value] of Object.entries({'--bg':p.bg,'--surface':p.surface,'--surface2':p.raised,'--text':p.text,'--muted':p.muted,'--text-dim':p.muted,'--border':p.border,'--border2':p.border,'--scs-event-bg':p.header,'--scs-event-accent':p.accent,'--scs-event-hue':p.hue}))node.style.setProperty(name,value,'important');}
 function refresh(){for(const node of document.querySelectorAll('[data-scs-tournament-theme]'))attach(node,node.dataset.scsTournamentTheme);window.dispatchEvent(new CustomEvent('scs-tournament-theme-change',{detail:{...colors}}));}
 function set(role,color){if(!Object.hasOwn(defaults,role)||!valid(color))throw Error('Choose a valid view colour.');color=color.toLowerCase();if(colors[role]===color)return;const next={...colors,[role]:color};localStorage.setItem(storageKey,JSON.stringify(next));colors=next;refresh();}
 function controls(){const box=document.createElement('div');box.className='scs-tournament-theme-controls';box.dataset.progressViewControls='';for(const [role,title] of [['organizer','Organizer colour'],['event','Event colour']]){const label=document.createElement('label');label.textContent=title;const input=document.createElement('input');input.type='color';input.value=colors[role];input.dataset.viewThemeColor=role;input.setAttribute('aria-label',title);input.oninput=()=>{try{set(role,input.value);status.textContent='Colours updated on this device.';}catch(error){status.textContent=error.message;}};label.append(input);box.append(label);}const reset=document.createElement('button');reset.type='button';reset.textContent='Reset colours';reset.onclick=()=>{for(const role of Object.keys(defaults))set(role,defaults[role]);box.querySelectorAll('input').forEach(input=>input.value=colors[input.dataset.viewThemeColor]);status.textContent='Default colours restored.';};const status=document.createElement('p');status.setAttribute('role','status');box.append(reset,status);return box;}
 return {attach,palette,set,controls,get:()=>({...colors})};
})();

let tournamentNavigationVersion=0;api.events.navigationVersion=()=>tournamentNavigationVersion;document.addEventListener('click',e=>{if(e.target.closest?.('nav button,[role="tab"],[data-team-nav],[data-group-nav],[data-tm-nav],[data-ko-nav],[data-rev1-open],[data-open-event-stage],[data-open-event],[data-ko-open-event],[data-select-event-card],[data-close],[data-action="close"],#scsTournamentSideMenu button'))tournamentNavigationVersion++;},true);
// Preserve the visible content, not just a tab's numeric scroll offset.
let viewportIntent=0;for(const name of ['wheel','touchmove','pointerdown'])document.addEventListener(name,()=>viewportIntent++,{capture:true,passive:true});document.addEventListener('keydown',e=>{if(['PageUp','PageDown','Home','End','ArrowUp','ArrowDown',' '].includes(e.key))viewportIntent++;},true);
const viewportCandidates='[data-progress-event],[data-event-card-id],[data-assignment-key],[data-tournament-court],[data-match-id],[data-group-court-card],[data-tm-id],fieldset,h2,h3,h4,h5';
function viewportIdentity(root){return JSON.stringify([root.dataset.eventIdentity||'',root.dataset.rev1HomeView||'',Array.from(root.querySelectorAll('[aria-current="page"],[data-tm-tab][aria-selected="true"],[data-tab].active,[data-matchtab].active')).map(n=>['data-group-nav','data-team-nav','data-tm-nav','data-tm-tab','data-tab','data-matchtab'].map(k=>n.getAttribute(k)||'').join(':'))]);}
function viewportKey(node){for(const name of ['data-progress-event','data-event-card-id','data-assignment-key','data-tournament-court','data-match-id','data-group-court-card','data-tm-id'])if(node.hasAttribute(name))return [name,node.getAttribute(name)];return ['text',node.tagName,(node.tagName==='FIELDSET'?node.querySelector('legend')?.textContent:node.textContent)?.trim().replace(/\s+/g,' ')||''];}
api.events.captureViewport=function(root){if(!root?.isConnected||root.hidden)return null;const previous=root._scsViewportSnapshot;if(previous&&!previous.finished&&previous.navigation===tournamentNavigationVersion&&previous.intent===viewportIntent&&(root._scsViewportRestorePending||previous.identity===viewportIdentity(root)))return previous;
 const selectors=['@root','[data-scs-workspace-content]','.scs-gt-sheet','.scs-team-sheet','#scsTmScroll','.scs-team-matrix-scroll','.scs-gt-matrix-scroll'],seen=new Set(),panes=[];
 for(const selector of selectors){const node=selector==='@root'?root:root.querySelector(selector);if(!node||seen.has(node)||!node.clientHeight||node.scrollHeight<=node.clientHeight&&node.scrollWidth<=node.clientWidth&&!node.scrollTop&&!node.scrollLeft)continue;seen.add(node);const rect=node.getBoundingClientRect();const anchor=Array.from(node.querySelectorAll(viewportCandidates)).filter(n=>{const r=n.getBoundingClientRect();return r.height>0&&r.bottom>rect.top+2&&r.top<rect.bottom-2;}).sort((a,b)=>Math.abs(a.getBoundingClientRect().top-rect.top)-Math.abs(b.getBoundingClientRect().top-rect.top))[0];panes.push({selector,top:node.scrollTop,left:node.scrollLeft,anchor:anchor?{key:viewportKey(anchor),offset:anchor.getBoundingClientRect().top-rect.top}:null});}
 const snapshot={navigation:tournamentNavigationVersion,intent:viewportIntent,identity:viewportIdentity(root),finished:false,restore(){if(snapshot.finished||root._scsViewportSnapshot!==snapshot||!root.isConnected||root.hidden||snapshot.navigation!==tournamentNavigationVersion||snapshot.intent!==viewportIntent)return;if(viewportIdentity(root)!==snapshot.identity)return;snapshot.applied=true;for(const saved of panes){let node=saved.selector==='@root'?root:root.querySelector(saved.selector);if(saved.selector==='@root'&&node.scrollHeight<=node.clientHeight&&saved.top)node=root.querySelector('[data-scs-workspace-content]')||node;if(!node)continue;node.scrollTop=saved.top;node.scrollLeft=saved.left;if(saved.anchor){const anchor=Array.from(node.querySelectorAll(viewportCandidates)).find(n=>JSON.stringify(viewportKey(n))===JSON.stringify(saved.anchor.key)&&n.getClientRects().length);if(anchor&&anchor.getClientRects().length)node.scrollTop+=anchor.getBoundingClientRect().top-node.getBoundingClientRect().top-saved.anchor.offset;}}}};root._scsViewportSnapshot=snapshot;return snapshot;};
api.events.restoreViewport=function(root){const saved=root?._scsViewportSnapshot;if(!saved)return;saved.restore();requestAnimationFrame(()=>{saved.restore();requestAnimationFrame(()=>{saved.restore();if(saved.applied&&!root._scsViewportRestorePending)saved.finished=true;});});};
api.events.preserveViewport=function(root,change){const saved=api.events.captureViewport(root);const finish=()=>{window.SCSWorkspaceBounds?.commit?.();if(saved)api.events.restoreViewport(root);};try{const result=change();if(result?.then)return result.finally(finish);finish();return result;}catch(e){finish();throw e;}};
// Viewer access survives rerenders; mutation controls never become interactive.
api.tournamentAccess={attach(root,viewer){
 if(!root)return;
 if(window.SCSEventEditor?.hasEditorAccessForRoot?.(root))viewer=false;
 root.dataset.tournamentMode=viewer?'viewer':'organiser';
 if(root._scsViewerObserver){root._scsViewerObserver.disconnect();root._scsViewerObserver=null}
 if(!viewer)return;
 const mutating=el=>{
  const text=(el.textContent||'').trim().replace(/^[^A-Za-z]+/,'');
  return /^(?:save|delete|edit|remove|add|create|generate|start|approve|assign|clear|reset|confirm|finish|complete|mark completed|new tournament|new event|build bracket|update score|auto.assign|shuffle|set password|change password)\b/i.test(text)||el.matches('[data-player-toggle],[data-player-done],[data-remove],[data-choose],[data-start],[data-approve],[data-add-event],[data-courts],[data-config],[data-slot],[data-team-remove]');
 };
 const apply=()=>{
  root.querySelectorAll('input,select,textarea').forEach(el=>{if(el.matches('select[data-results-group-select],select[data-subclub]'))return;el.disabled=true;el.setAttribute('aria-readonly','true')});
  root.querySelectorAll('[contenteditable]').forEach(el=>el.contentEditable='false');
  root.querySelectorAll('button,[role="button"],a[onclick]').forEach(el=>{if(mutating(el)){el.hidden=true;el.style.setProperty('display','none','important');el.setAttribute('aria-disabled','true');if('disabled'in el)el.disabled=true}});
 };
 if(!root._scsViewerCapture){
  root._scsViewerCapture=e=>{if(root.dataset.tournamentMode!=='viewer')return;const el=e.target.closest('button,[role="button"],a,input,select,textarea,[contenteditable]');if(el&&!el.matches('select[data-results-group-select]')&&(mutating(el)||el.matches('input,select,textarea,[contenteditable]'))){e.preventDefault();e.stopImmediatePropagation()}};
  ['click','input','change','submit'].forEach(type=>root.addEventListener(type,root._scsViewerCapture,true));
 }
 apply();root._scsViewerObserver=new MutationObserver(apply);root._scsViewerObserver.observe(root,{childList:true,subtree:true});
}};

api.cards.expandableRoster=function(markup,kind,expanded,onToggle){
 const holder=document.createElement('div');holder.innerHTML=markup;const card=holder.firstElementChild,heading=card.querySelector('.scs-tm-pool-heading');if(!heading)return markup;
 const details=document.createElement('details');details.className=card.className+' scs-roster-disclosure';if(card.hasAttribute('style'))details.setAttribute('style',card.getAttribute('style'));details.dataset.rosterKind=kind;details.open=!!expanded;details.setAttribute('ontoggle',onToggle);
 const summary=document.createElement('summary');summary.className='scs-tm-pool-heading scs-roster-summary';summary.innerHTML=heading.innerHTML;const actions=summary.querySelector('.scs-tm-pool-actions');if(actions)actions.remove();summary.insertAdjacentHTML('beforeend','<span class="scs-roster-chevron" aria-hidden="true">⌄</span>');details.appendChild(summary);
 const body=document.createElement('div');body.className='scs-roster-body';if(actions&&actions.children.length)body.appendChild(actions);Array.from(card.children).forEach(child=>{if(child!==heading)body.appendChild(child)});details.appendChild(body);return details.outerHTML;
};
api.events.assist=function({title,steps,closeAction,statusId='',className=''}){
 return '<section class="scs-shared-assist '+esc(className)+'"><header><h2>'+esc(title)+'</h2><button type="button" '+closeAction+'>Close</button></header><p>Complete each step to unlock the next.</p>'+(statusId?'<span id="'+esc(statusId)+'" role="status"></span>':'')+'<div class="scs-shared-assist-steps">'+steps.map((step,i)=>'<button type="button" class="scs-shared-assist-step" style="--assist-accent:'+step.color+'" '+step.action+' '+(step.available?'':'disabled')+'><strong class="scs-assist-number">'+(i+1)+'</strong><span class="scs-assist-copy"><b>'+esc(step.name)+'</b><small>'+(step.done?'Completed':step.available?'Open step':'Complete the previous step')+'</small></span><span aria-hidden="true">'+(step.available?'›':'🔒')+'</span></button>').join('')+'</div></section>';
};
api.cards.player=function(name,levelMarkup=''){
 return '<span class="scs-tm-shared-player"><span class="scs-tm-ring-slot" data-tm-player="'+esc(name)+'"></span><span class="scs-tm-shared-name">'+esc(name)+'</span>'+levelMarkup+'</span>';
};
// Shared player roster row: used by tournament modules with their own player selection rules.
api.cards.rosterPlayer=function({name='',levelMarkup='',subClub='',accent='#5279aa',level=undefined,gender=null}={}){
 const pill=subClub?'<span class="scs-team-inline-club-pill scs-api-subclub-pill" style="--pill-accent:'+esc(accent)+'">'+esc(subClub)+'</span>':'';
 // Shared tournament level pill, using the same class and level colors as team cards.
 if(level!==undefined&&level!==null&&Number(level)>=1&&Number(level)<=5){
  const prefix=/female|woman|lady|women|f$/i.test(String(gender||''))?'L':'M';
  levelMarkup='<span class="scs-team-level-pill scs-api-level-pill" data-level="'+esc(level)+'">'+prefix+esc(level)+'</span>';
 }
 const player=api.cards.player(name,levelMarkup);
 return '<div class="scs-api-roster-row">'+player+pill+'</div>';
};
api.buttons.render=function({label='',action='',className='',disabled=false}={}){
 return '<button type="button"'+(action?' data-'+esc(action):'')+(className?' class="'+esc(className)+'"':'')+(disabled?' disabled':'')+'>'+esc(label)+'</button>';
};
api.navigation.bottom=function({active='home',attribute='data-team-nav',ariaLabel='Tournament sections',tournamentName='',eventName=''}={}){
 const icons={
 home:'<svg viewBox="0 0 24 24"><path d="M3 11 12 3l9 8v10h-6v-7H9v7H3Z"/></svg>',
 event:'<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M8 12h8M8 16h6"/></svg>',
 tournament:'<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="5"/><rect x="2" y="17" width="6" height="5"/><rect x="16" y="17" width="6" height="5"/><path d="M12 7v5M5 17v-5h14v5"/></svg>',
 match:'<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1"/><rect x="8" y="8" width="8" height="8"/></svg>'
 };
 if(active==='clubs'||active==='teams')active='event';
 if(active==='home')return '';
 const items=[['event','Event',icons.event],['tournament','Draw & Results',icons.tournament],['match','Assign & Approve',icons.match]];
 return '<nav style="grid-template-columns:repeat(3,minmax(0,1fr))!important" class="scs-tm-organized-tabs scs-tm-bottom-nav scs-gt-bottom-nav scs-team-bottom-nav scs-four-tab-nav scs-three-tab-nav" aria-label="'+esc(ariaLabel)+'">'+items.map(([key,label,icon])=>'<button type="button" '+esc(attribute)+'="'+key+'" class="'+(active===key?'active':'')+'"'+(active===key?' aria-current="page"':'')+'><span class="scs-tm-nav-icon" aria-hidden="true">'+icon+'</span><span class="scs-tm-nav-label">'+label+'</span></button>').join('')+'<button type="button" hidden style="display:none!important" data-event-return-home '+esc(attribute)+'="home" aria-label="Return to Tournament"></button></nav>';
};
api.events.overview=function({name='Event',parent='',format='',sport='',rules='',teams=[],matches=[],courts=null,status=''}={}){
 const done=matches.filter(m=>m.status==='approved'||m.status==='completed'||m.winner!=null&&m.approved===true).length,total=matches.length;
 const progress=total?Math.round(done/total*100):0;
 const state=status==='completed'?'Completed':done===total&&total?'Results ready':matches.some(m=>['playing','approved','score_ready','completed'].includes(m.status))?'In progress':'Not started';
 return '<section class="scs-event-overview"><p class="scs-event-breadcrumb">'+esc(parent?parent+' › '+name:name)+'</p><h2>Event overview</h2><section class="scs-overview-card"><div class="scs-overview-heading"><h3>'+esc(name)+'</h3><span class="scs-event-card-status">'+esc(state)+'</span></div><p>'+esc([sport,format].filter(Boolean).join(' · '))+'</p><p>'+esc(rules||'Scoring rules set when scoring starts')+'</p></section><section class="scs-overview-card"><h3>Match progress</h3><strong class="scs-overview-total">'+done+' of '+total+' completed</strong><div class="scs-overview-progress" role="progressbar" aria-label="Completed matches" aria-valuemin="0" aria-valuemax="'+(total||1)+'" aria-valuenow="'+done+'"><span style="width:'+progress+'%"></span></div><div class="scs-overview-metrics"><span>'+teams.length+' Teams</span><span>'+Math.max(0,total-done)+' Remaining</span></div></section><section class="scs-overview-card" data-event-schedule><h3>Schedule & Courts</h3><p>'+esc(courts?courts+' court'+(Number(courts)===1?'':'s'):'Courts not configured')+'</p></section></section>';
};
api.events.createForm=function(){
 return '<section class="scs-gt-card scs-team-main-create"><div class="scs-team-main-icon">🏆</div><h2>'+esc(tx('scsCreateMainHeading','New Tournament'))+'</h2><p>'+esc(tx('scsCreateMainHelp','Enter a tournament name.'))+'</p><label for="scs-main-name">'+esc(tx('scsCreateMainName','Tournament Name'))+'</label><input id="scs-main-name" data-main-name type="text" maxlength="100" autocomplete="off" placeholder="'+esc(tx('scsCreateMainPlaceholder','e.g. Spring Tournament 2027'))+'" /><small data-main-error hidden>'+esc(tx('scsCreateMainError','Please enter a tournament name.'))+'</small><div class="scs-team-main-actions"><button type="button" data-main-cancel>'+esc(tx('scsTournamentCancel','Cancel'))+'</button><button type="button" class="scs-gt-primary" data-main-create>'+esc(tx('scsCreateMainButton','Create Tournament'))+' →</button></div></section>';
};
api.events.requestCreate=function({onCreate,onCancel}={}){
 const backdrop=document.createElement('div');backdrop.className='scs-gt-overlay scs-team-overlay';backdrop.id='scs-api-create-overlay';backdrop.style.zIndex='2147483000';
 backdrop.innerHTML='<div class="scs-gt-sheet scs-team-sheet scs-team-create-sheet" role="dialog" aria-label="'+esc(tx('scsCreateMainButton','Create Tournament'))+'"><header><strong>'+esc(tx('scsNavTournament','Tournament'))+'</strong><button type="button" data-main-cancel aria-label="'+esc(tx('scsTournamentClose','Close'))+'">✕</button></header>'+api.events.createForm()+'</div>';
 document.body.appendChild(backdrop);
 const cancel=()=>{backdrop.remove();if(onCancel)onCancel()};
 backdrop.querySelectorAll('[data-main-cancel]').forEach(b=>b.addEventListener('click',cancel));
 const submit=()=>{const input=backdrop.querySelector('[data-main-name]');const name=input.value.trim();if(!name){backdrop.querySelector('[data-main-error]').hidden=false;input.focus();return}backdrop.remove();if(onCreate)onCreate(name)};
 backdrop.querySelector('[data-main-create]').addEventListener('click',submit);
 backdrop.querySelector('[data-main-name]').addEventListener('keydown',e=>{if(e.key==='Enter')submit()});
 setTimeout(()=>backdrop.querySelector('[data-main-name]')?.focus(),0);
};
api.events.homePage=function({title='',events=[],activeEventId=null,viewOnly=false,navAttribute='data-team-nav',ariaLabel='Tournament sections'}={}){
 return '<div class="scs-gt-sheet scs-team-sheet scs-team-main-sheet"><header><strong>'+esc(title)+'</strong><button type="button" data-close aria-label="'+esc(tx('scsTournamentClose','Close'))+'">✕</button></header>'+api.events.home({events,activeEventId,viewOnly})+'</div>'+api.navigation.bottom({active:'home',attribute:navAttribute,ariaLabel,tournamentName:title,eventName:events.find(e=>e.id===activeEventId)?.title||''});
};
// One Home mounting path for Team, Knockout and Group. Keep the original
// host's tournament-specific logic separate from the shared Home presentation.
let eventReturnLocation=null;
function rememberTournamentPosition(root,eventId){const pane=root.querySelector('[data-scs-workspace-content]')||root,card=[...root.querySelectorAll('[data-event-card-id]')].find(n=>n.dataset.eventCardId===String(eventId));eventReturnLocation={owner:(typeof authGetUser==='function'?authGetUser()?.id:'')+'|'+(typeof getMyClub==='function'?getMyClub()?.id:''),parent:root._scsReturnParent,eventId:String(eventId),top:pane.scrollTop,offset:card?card.getBoundingClientRect().top-pane.getBoundingClientRect().top:null,pending:false};}
function restoreTournamentPosition(root){const saved=eventReturnLocation;if(!saved?.pending||saved.parent!==root._scsReturnParent||saved.owner!==(typeof authGetUser==='function'?authGetUser()?.id:'')+'|'+(typeof getMyClub==='function'?getMyClub()?.id:''))return;saved.pending=false;const intent=viewportIntent,nav=tournamentNavigationVersion;const restore=()=>{if(!root.isConnected||root.hidden||!root.classList.contains('scs-api-home-host')||intent!==viewportIntent||nav!==tournamentNavigationVersion)return;const pane=root.querySelector('[data-scs-workspace-content]')||root,card=[...root.querySelectorAll('[data-event-card-id]')].find(n=>n.dataset.eventCardId===saved.eventId);pane.scrollTop=saved.top;if(card&&saved.offset!=null)pane.scrollTop+=card.getBoundingClientRect().top-pane.getBoundingClientRect().top-saved.offset;};requestAnimationFrame(()=>{restore();requestAnimationFrame(restore);});}
document.addEventListener('click',event=>{const button=event.target.closest?.('[data-open-event-stage],[data-open-event],[data-ko-open-event],[data-destination-stage="event"]'),root=button?.closest('.scs-api-home-host');if(!root||button.disabled)return;const id=button.dataset.stageEventId||button.dataset.openEvent||button.dataset.koOpenEvent||button.closest('[data-event-card-id]')?.dataset.eventCardId;if(id)rememberTournamentPosition(root,id);},true);
// Tournament-level swipes reuse the existing password-protected navigation actions.
api.events.swipeViews=(()=>{
 const contexts=new Map();let start=null;
 const owner=()=>String(typeof authGetUser==='function'?authGetUser()?.id||'':'')+'|'+String(typeof getMyClub==='function'?getMyClub()?.id||'':'');
 const aliases=p=>[p?._scsCloudTournamentId,p?._scsClientTournamentId,p?.id].filter(Boolean).map(String);
 const visible=root=>root?.isConnected&&!root.hidden&&getComputedStyle(root).display!=='none';
 const blocked=()=>!![...document.querySelectorAll('.scs-court-popup-overlay,.scs-tm-entry-modal,.scs-api-player-selector,[data-access-dialog],dialog[open]')].find(n=>n.getClientRects().length);
 const pane=root=>root.querySelector('[data-scs-workspace-content]')||root.querySelector('.scs-gt-sheet,.scs-tm-panel')||root;
 function context(parent){return [...contexts.values()].find(c=>c.owner===owner()&&aliases(parent).some(id=>c.aliases.includes(id)));}
 function remember(c,root){const id=root.dataset.swipeView==='event'?String(root.dataset.eventIdentity):'organizer',nav=root.querySelector('nav [aria-current="page"]'),attribute=nav&&[...nav.attributes].find(a=>/^data-(?:group|team|tm|ko)-nav$/.test(a.name));c.positions.set(id,{top:pane(root).scrollTop,left:pane(root).scrollLeft,tab:attribute?{name:attribute.name,value:attribute.value}:null,stage:root.dataset.swipeStage||'group',view:root.dataset.rev1HomeView});}
 const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 async function restore(c,root,id){const saved=c.positions.get(id);if(!saved)return;await frame();if(!visible(root)||c.owner!==owner())return;if(saved.tab){const button=[...root.querySelectorAll('nav button')].find(n=>n.getAttribute(saved.tab.name)===saved.tab.value);if(button&&!button.disabled&&!button.hasAttribute('aria-current'))button.click();}await frame();await frame();if(visible(root)&&c.owner===owner()){pane(root).scrollTop=saved.top;pane(root).scrollLeft=saved.left;}}

 function finish(c){c.organizerLoading?.();c.organizerLoading=null;c.passwordDialogSeen=false;c.openingEvent=null;if(c.pending&&c.pending!=='organizer')directStageRequests.delete(String(c.pending));c.busy=false;c.pending=null;}
 function openEvent(c,id){if(c.openingEvent===String(id))return;const root=c.home;if(!visible(root)||c.owner!==owner()){finish(c);return;}const button=[...root.querySelectorAll('[data-open-event],[data-ko-open-event]')].find(n=>String(n.dataset.openEvent||n.dataset.koOpenEvent)===String(id));if(!button||button.disabled){finish(c);return;}c.openingEvent=String(id);const stageName=c.positions.get(String(id))?.stage||'group',findStage=()=>[...root.querySelectorAll('[data-open-event-stage]')].find(n=>String(n.dataset.stageEventId)===String(id)&&String(n.dataset.openEventStage)===stageName);let stage=findStage();if(stage&&!stage.disabled){root._scsDestinationSelection?.beforeOpen?.(stage);stage=findStage()||stage;stage.click();}else{directStageRequests.set(String(id),stageName);button.click();}}
 function home(root,parent,options){let c=context(parent);if(!c){c={owner:owner(),aliases:aliases(parent),positions:new Map(),busy:false,pending:null};contexts.set(c.owner+'|'+(c.aliases[0]||options.title),c);}c.aliases=[...new Set([...c.aliases,...aliases(parent)])];c.events=(parent?.events||options.events||[]).map(e=>({id:String(e.id),title:e.title}));c.home=root;root._scsSwipeContext=c;root.dataset.swipeView='organizer';api.tournamentTheme.attach(root,'organizer');
  if(c.pending){const target=c.pending;requestAnimationFrame(async()=>{if(!visible(root)||c.owner!==owner()){finish(c);return;}if(target==='organizer'){const saved=c.positions.get('organizer');try{await root._scsCourtDashboard?.openView?.(saved?.view&&saved.view!=='landing'?saved.view:'overview');await restore(c,root,'organizer');}finally{finish(c);}}else openEvent(c,target);});}
 }
 function event(root,parent,id,stage){root.dataset.swipeView='event';api.tournamentTheme.attach(root,'event');const c=context(parent);if(!c)return;root._scsSwipeContext=c;root.dataset.swipeView='event';root.dataset.swipeStage=stage==null?'group':String(stage);if(c.pending===String(id)&&!c.restoring){c.restoring=true;requestAnimationFrame(async()=>{try{if(visible(root))await restore(c,root,String(id));}finally{c.restoring=false;finish(c);}});}}
 function go(root,direction){const c=root._scsSwipeContext;if(!c||c.owner!==owner()||c.busy||blocked()||root.dataset.assistOnly==='true')return;const current=root.dataset.swipeView==='event'?c.events.findIndex(e=>e.id===String(root.dataset.eventIdentity))+1:0,next=current+direction;if(next<0||next>c.events.length)return;remember(c,root);c.pending=next===0?'organizer':c.events[next-1].id;c.busy=true;if(c.pending==='organizer'){c.organizerLoading?.();c.organizerLoading=api.loading?.indicator?.('Loading organizer…')||(()=>{});}
  if(current===0){openEvent(c,c.pending);return;}
  const back=root.querySelector('[data-event-return-home]');if(!back){finish(c);return;}back.click();
 }
 function ignored(target,root){if(!target||target.closest('button,a,input,select,textarea,[contenteditable="true"],nav,canvas,svg,.scs-gt-matrix-scroll,.scs-team-matrix-scroll,.scs-bracket-scroll,[data-no-page-swipe]'))return true;for(let n=target;n&&n!==root;n=n.parentElement){const css=getComputedStyle(n);if(n.scrollWidth>n.clientWidth+4&&/auto|scroll/.test(css.overflowX))return true;}return false;}
 document.addEventListener('touchstart',e=>{start=null;if(e.touches.length!==1||blocked())return;const t=e.touches[0];if(t.clientX<24||t.clientX>innerWidth-24)return;const root=e.target.closest('#scsGroupTournament,#scsTeamTournament,#scsTournamentOverlay');if(!visible(root)||!root._scsSwipeContext||ignored(e.target,root))return;start={root,id:t.identifier,x:t.clientX,y:t.clientY,time:Date.now()};},{passive:true});
 document.addEventListener('touchend',e=>{const s=start;start=null;const t=[...e.changedTouches].find(t=>t.identifier===s?.id);if(!s||!t||e.touches.length||!visible(s.root))return;const dx=t.clientX-s.x,dy=t.clientY-s.y;if(Date.now()-s.time>900||Math.abs(dx)<75||Math.abs(dx)<Math.abs(dy)*1.8)return;go(s.root,dx>0?1:-1);},{passive:true});
 document.addEventListener('touchcancel',()=>{start=null;},{passive:true});
 // A cancelled password/loading dialog leaves the original view selected.
 new MutationObserver(()=>{for(const c of contexts.values()){if(!c.busy)continue;if(document.querySelector('[data-access-dialog]'))c.passwordDialogSeen=true;if(c.passwordDialogSeen&&!c.restoring&&!blocked()&&!document.querySelector('[data-navigation-loading]')&&visible(c.home)&&c.home.dataset.swipeView==='organizer'){if(c.cancelFrame)cancelAnimationFrame(c.cancelFrame);c.cancelFrame=requestAnimationFrame(()=>{c.cancelFrame=null;if(c.busy&&!c.restoring&&visible(c.home)&&c.home.dataset.swipeView==='organizer'&&!blocked()&&!document.querySelector('[data-navigation-loading]'))finish(c);});}}}).observe(document.body,{childList:true});

 return {home,event,failed(root){const c=root?._scsSwipeContext;if(c)finish(c);}};
})();

api.events.mountHome=function(root,options={}){
 if(!root)throw Error('Tournament Home host is required');if(root.classList.contains('scs-api-home-host')){api.events.captureViewport(root);root._scsViewportRestorePending=true;}root._scsCourtDashboard?.dispose();
 root.classList.add('scs-api-home-host');const parent=options.courtDashboard?.parentState?.();root._scsReturnParent=parent?._scsCloudTournamentId||parent?._scsClientTournamentId||parent?.id||options.courtDashboard?.id||options.title;
 api.eventIdentity?.clear(root);root.innerHTML=api.events.homePage(options);api.events.swipeViews.home(root,parent,options);
 const homeRevision=root._scsHomeRevision=(root._scsHomeRevision||0)+1;queueMicrotask(()=>{if(root._scsHomeRevision!==homeRevision||!root.isConnected||!root.classList.contains('scs-api-home-host'))return;api.events.styleCards(root,options);window.SCSTournamentCourts?.mount(root,options);api.events.bindDestinations(root,options);window.SCSTournamentLocal?.editorHome?.(root,options);window.SCSWorkspaceBounds?.commit();api.events.restoreViewport(root);restoreTournamentPosition(root);});
 return root;
};
// Only a page's own uncached read may show a loader. Cached navigation stays immediate.
(function(){
 const requests=new WeakMap();
 function begin(root){if(!root)return ()=>{};let state=requests.get(root);if(!state){state={count:0,timer:null};requests.set(root,state);}state.count++;
  if(!state.timer)state.timer=setTimeout(()=>{state.timer=null;if(state.count&&root.isConnected&&!root.hidden){root.classList.add('scs-page-loading');root.setAttribute('aria-busy','true');}},120);
  let done=false;return ()=>{if(done)return;done=true;state.count--;if(!state.count){clearTimeout(state.timer);state.timer=null;root.classList.remove('scs-page-loading');root.removeAttribute('aria-busy');}};
 }
 const notices=new Map();let noticeId=0,noticeNode=null;
 function indicator(label='Loading…'){const id=++noticeId;notices.set(id,label);function draw(){if(!notices.size){noticeNode?.remove();noticeNode=null;return;}if(!noticeNode){noticeNode=document.createElement('div');noticeNode.dataset.navigationLoading='';noticeNode.className='scs-navigation-loading';noticeNode.setAttribute('role','status');noticeNode.setAttribute('aria-live','polite');noticeNode.innerHTML='<span class="scs-navigation-spinner" aria-hidden="true"></span><span></span>';document.body.append(noticeNode);}noticeNode.lastElementChild.textContent=[...notices.values()].at(-1);}draw();let ended=false;return ()=>{if(ended)return;ended=true;notices.delete(id);draw();};}
 api.loading={begin,indicator,async run(root,read){const end=begin(root);try{return await read();}finally{end();}},preserve(root,render){return api.events.preserveViewport(root,render);}};
})();
// Feedback changes paint only; navigation and touch scrolling remain untouched.
(function(){const scope='#scsTournamentPersistentHeader,#scsTournamentManager,#scsTournamentContinue,#scsGroupTournament,#scsTeamTournament,#scsTournamentOverlay',pick=target=>{const node=target.closest?.('button,a,summary,[role="button"]');return node&&node.closest(scope)&&!node.disabled&&node.getAttribute('aria-disabled')!=='true'?node:null;};let active=null,release=null,startX=0,startY=0;function clear(){clearTimeout(release);active?.classList.remove('scs-press-feedback');active=null;}function press(node){clear();active=node;active.classList.add('scs-press-feedback');}document.addEventListener('pointerdown',e=>{const node=pick(e.target);if(node){startX=e.clientX;startY=e.clientY;press(node);}},true);document.addEventListener('pointermove',e=>{if(active&&Math.max(Math.abs(e.clientX-startX),Math.abs(e.clientY-startY))>8)clear();},true);document.addEventListener('pointerup',()=>{if(active)release=setTimeout(clear,120);},true);document.addEventListener('pointercancel',clear,true);document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&!e.repeat){const node=pick(e.target);if(node)press(node);}},true);document.addEventListener('keyup',e=>{if(e.key==='Enter'||e.key===' ')release=setTimeout(clear,120);},true);document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});})();
api.eventIdentity=(()=>{
 const colors=new Map(),properties=['--scs-event-bg','--scs-event-accent','--scs-event-hue'];
 function palette(id,parent,stage){const club=typeof getMyClub==='function'?getMyClub()?.id||'':'',key=club+':'+id;let offset=colors.get(key);if(offset===undefined){const index=parent?.events?.findIndex(e=>String(e.id)===String(id))??-1;let hash=0;for(const ch of String(id))hash=(Math.imul(hash,31)+ch.charCodeAt(0))>>>0;offset=(index>=0?index:hash)*137.508;colors.set(key,offset);}const hue=((String(stage)==='0'?246:String(stage)==='1'?184:210)+offset)%360;return {hue:hue.toFixed(2),bg:'hsl('+hue.toFixed(2)+' 24% 24%)',accent:'hsl('+hue.toFixed(2)+' 35% 76%)'};}
 function paint(card,event,parent,stage){const color=palette(event.id,parent,stage);card.style.removeProperty('border-color');card.style.setProperty('background','var(--scs-ui-surface, #112e4b)','important');card.style.setProperty('--scs-event-bg',color.bg);card.style.setProperty('--scs-event-accent',color.accent);card.dataset.eventColor=String(event.id);const anchor=card.querySelector('.scs-event-card-top>span')||card.querySelector('strong')||card;if(!anchor.querySelector('.scs-event-colour-badge')){const badge=document.createElement('span');badge.className='scs-event-colour-badge';badge.setAttribute('aria-hidden','true');anchor.prepend(badge);}}

 function label(state,parent){const id=state?._scsGroupEventId||state?._scsKoEventId||state?._scsClientTournamentId,base=parent?.events?.find(e=>String(e.id)===String(id))?.title||String(state?.title||'Event').replace(/\s*[—–-]\s*(?:Top|Bottom)\s+Knockout$/i,'');return base+(state?._scsGroupKnockoutStage!=null?' · KO '+(Number(state._scsGroupKnockoutStage)+1):'');}
 function apply(root,parent,id,name,stage){if(!root)return;api.events.swipeViews?.event(root,parent,id,stage);const color=api.tournamentTheme.palette('event');root.dataset.eventIdentity=String(id);root.dataset.eventName=name;for(const property of properties){if(!property.startsWith('--scs-event-')){if(root.style.getPropertyValue(property))root.style.removeProperty(property);continue;}const value=property==='--scs-event-hue'?color.hue:property.includes('accent')?color.accent:color.bg;if(root.style.getPropertyValue(property)!==value)root.style.setProperty(property,value);}refreshHeader();}
 function clear(root){if(!root)return;delete root.dataset.eventIdentity;delete root.dataset.eventName;for(const property of properties)root.style.removeProperty(property);refreshHeader();}
 function updateHeaderNavigation(header,active){
  if(!header)return;
  const preview=active?.querySelector('.scs-tournament-home-tabs:not([hidden])');
  const home=active?.querySelector('.scs-rev1-landing:not([hidden])');
  const manager=document.getElementById('scsTournamentManager');
  const chooser=document.getElementById('scsTournamentContinue');
  const listVisible=!!chooser&&!chooser.hidden&&getComputedStyle(chooser).display!=='none';
  const isEvent=!!active?.dataset.eventIdentity;
  const isHome=!!home||(!active&&(listVisible||manager&&!manager.hidden&&getComputedStyle(manager).display!=='none'));
  const menu=header.querySelector('[aria-controls="scsTournamentSideMenu"]');
  const hideMenu=isEvent||!isHome;if(menu&&menu.hidden!==hideMenu)menu.hidden=hideMenu;
  let back=header.querySelector('[data-tournament-home-back]');
  if(!back){back=document.createElement('button');back.type='button';back.dataset.tournamentHomeBack='';back.textContent='‹';back.setAttribute('aria-label','Back to Tournament');back.onclick=()=>{for(const id of ['scsGroupTournament','scsTeamTournament','scsTournamentOverlay']){const root=document.getElementById(id);if(root&&!root.hidden&&getComputedStyle(root).display!=='none'){const action=root.querySelector('[data-event-return-home]')||root.querySelector('.scs-rev1-back');if(action){if(eventReturnLocation)eventReturnLocation.pending=true;const end=api.loading?.indicator?.('Loading organizer…')||(()=>{});try{action.click();}finally{requestAnimationFrame(()=>requestAnimationFrame(end));}break;}}}};header.insertBefore(back,header.querySelector('strong'));}
  const hideBack=!(isEvent||preview);if(back.hidden!==hideBack)back.hidden=hideBack;
 }
 function refreshHeader(){let active=null;for(const id of ['scsGroupTournament','scsTeamTournament','scsTournamentOverlay']){const root=document.getElementById(id);if(root&&!root.hidden&&getComputedStyle(root).display!=='none')active=root;}const header=document.getElementById('scsTournamentPersistentHeader'),title=document.getElementById('scsTournamentDynamicTitle');updateHeaderNavigation(header,active);if(header)api.tournamentTheme.attach(header,active?.dataset.eventIdentity?'event':'organizer');if(active?.dataset.eventName){if(title&&title.textContent!==active.dataset.eventName)title.textContent=active.dataset.eventName;if(header){header.dataset.eventIdentity=active.dataset.eventIdentity;const bg=active.style.getPropertyValue('--scs-event-bg');if(header.style.getPropertyValue('--scs-event-bg')!==bg)header.style.setProperty('--scs-event-bg',bg);}}else if(header){delete header.dataset.eventIdentity;header.style.removeProperty('--scs-event-bg');}}
 return {palette,paint,label,apply,clear,refreshHeader};
})();
api.events.groupComplete=function(id,state){
 if(!state?.started||!state.matches?.length||!state.matches.every(m=>m.status==='approved'))return false;
 for(let i=0;i<Math.max(1,Math.min(2,Number(state.config?.knockouts)||1));i++){
  let ko;try{ko=JSON.parse(localStorage.getItem('scs_group_knockout_'+id+'_'+i)||'null')}catch(_){return false}
  const final=ko?.matches?.find(m=>m.final&&!m.third);
  if(!ko||!final||!ko.results?.[final.id]?.winner)return false;
 }
 return true;
};
const directStageRequests=new Map();
api.events.styleCards=function(root,options={}){
 root._scsDestinationSelection=null;
 if(!root._scsStageCardClick){root._scsStageCardClick=true;root.addEventListener('click',event=>{const stage=event.target.closest('[data-open-event-stage]');if(!stage)return;if(root._scsDestinationSelection&&!root._scsDestinationSelection.beforeOpen(stage)){event.preventDefault();event.stopImmediatePropagation();return;}event.preventDefault();event.stopImmediatePropagation();const id=stage.dataset.stageEventId;const opener=[...root.querySelectorAll('[data-ko-open-event],[data-open-event]')].find(button=>String(button.dataset.koOpenEvent||button.dataset.openEvent)===id);if(!opener)return;directStageRequests.set(id,stage.dataset.openEventStage);opener.click();},true);}

 const eventState=event=>{try{return options.courtDashboard?.loadEventState?.(event)||JSON.parse(localStorage.getItem('scs_group_event_'+event.id)||'null')}catch(_){return null}};
 const eventStatus=(event,fallback)=>{const state=eventState(event);return event.format==='group'||state?.assignments?(api.events.groupComplete(event.id,state)?'Completed':state?.started?'In progress':'Not started'):fallback};
 const stageSummary=(card,event)=>{
  const state=eventState(event);if(!state?.assignments)return;
  card.classList.add('scs-event-flow-card');
  const header=card.querySelector('.scs-event-card-top'),name=card.querySelector('h3');
  if(header&&name)header.insertBefore(name,header.querySelector('.scs-event-card-status'));
  const matches=state.matches||[],complete=matches.filter(m=>m.status==='approved').length,groupDone=matches.length>0&&complete===matches.length,count=Math.max(0,Math.min(2,Number(state.config?.knockouts)||0)),teams=Object.values(state.assignments||{}).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Boolean)).length||Number(event.teams)||0;
  const knockout=Array.from({length:count},(_,i)=>{try{return JSON.parse(localStorage.getItem('scs_group_knockout_'+event.id+'_'+i)||'null')}catch(_){return null}});
  const finished=st=>(st?.matches||[]).filter(m=>st.results?.[m.id]?.winner);
  const overallDone=complete+knockout.reduce((n,st)=>n+finished(st).length,0),overallTotal=matches.length+knockout.reduce((n,st)=>n+(st?.matches||[]).length,0);
  const meta=card.querySelector('.scs-event-card-meta');if(meta){meta.className='scs-event-flow-stats';meta.innerHTML='<span><b>'+teams+'</b><small>Teams</small></span><span><b>'+overallDone+' / '+overallTotal+'</b><small>Matches approved</small></span>';}
  const stats=(n,done,total,label)=>'<span class="scs-event-stage-stats">'+(n?'<span>'+n+' teams</span>':'')+'<span>'+done+' / '+total+' '+label+'</span></span>';
  const winnerText=value=>Array.isArray(value)?value.join(' / '):typeof value==='string'&&!['L','R','top','bottom'].includes(value)?value:'';
  const node=(stage,label,status,kind,details,winner)=>'<button type="button" class="scs-event-flow-stage is-'+kind+'" data-open-event-stage="'+esc(stage)+'" data-stage-event-id="'+esc(event.id)+'" aria-label="Open '+esc(event.title||'Event')+' '+esc(label)+'"><span class="scs-event-stage-copy"><strong>'+esc(label)+'</strong><small class="scs-event-stage-status">'+esc(status)+'</small>'+details+(winner?'<small class="scs-event-stage-winner">Winner: '+esc(winner)+'</small>':'')+'</span><span class="scs-event-flow-open">Open ›</span></button>';
  if(!state.started){
   if(meta)meta.innerHTML='<span><b>'+teams+'</b><small>Teams</small></span><span><b>Setup</b><small>Not live yet</small></span>';
   const setup=document.createElement('div');setup.className='scs-event-stage-tree is-group-only';setup.dataset.eventSetupAssist='';setup.innerHTML='<h4 class="scs-event-stages-title">Event setup</h4>'+node('group','Setup Assist','Complete setup to go live','progress','','');
   (meta||name||header).after(setup);return;
  }
  const branches=knockout.map((saved,i)=>{const final=saved?.matches?.find(m=>m.final&&!m.third),result=final&&saved.results?.[final.id],done=!!result?.winner,started=!!saved?.live||finished(saved).length>0,generated=!!saved?.matches?.length,entries=(saved?.entries||saved?.teams||[]),qualified=Array.isArray(entries)?entries.filter(Boolean).length:0;const details=generated?stats(qualified||null,finished(saved).length,saved.matches.length,'KO matches'):'';return node(String(i),count===1?'Knockout':'Knockout '+(i+1),done?'Completed':started?'In progress':groupDone?'Not started':'Awaiting group results',done?'complete':started?'progress':'waiting',details,done?winnerText(result.winner):'');}).join('');
  const tree=document.createElement('div');tree.className='scs-event-stage-tree'+(!count?' is-group-only':'');tree.innerHTML='<h4 class="scs-event-stages-title">Stages</h4>'+node('group','Group stage',groupDone?'Completed':state.started?'In progress':'Not started',groupDone?'complete':state.started?'progress':'waiting',stats(teams,complete,matches.length,'group matches'),'')+(count?'<div class="scs-event-ko-branches">'+branches+'</div>':'');
  knockout.forEach((saved,i)=>{const button=tree.querySelector('[data-open-event-stage="'+i+'"]');if(button&&!groupDone&&!saved?.live&&!Object.values(saved?.results||{}).some(result=>result?.winner)){button.disabled=true;button.setAttribute('aria-disabled','true');button.dataset.unavailableReason='Awaiting group results. Finish and approve all group matches first.';const status=button.querySelector('.scs-event-stage-status');if(status)status.textContent=button.dataset.unavailableReason;}});
  (meta||name||header).after(tree);
 };
 const markActive=(card,event)=>{if(String(event.id)!==String(options.activeEventId))return;card.classList.add('is-active');card.setAttribute('aria-label','Active event: '+(event.title||'Event'));const marker=document.createElement('span');marker.className='scs-active-event-marker';marker.textContent='✓ Active event';card.querySelector('h3')?.appendChild(marker);};
 const header=(status,format)=>'<div class="scs-event-card-top"><span>▦ '+esc(format==='group'?'Group Stage + Knockout':format==='knockout'?'Knockout':'Event')+'</span><span class="scs-event-card-status '+(status==='Completed'?'is-completed':'')+'">'+esc(status)+'</span></div>';
 root.querySelectorAll('.scs-ko-home-event').forEach(card=>{
  if(card.classList.contains('scs-event-card'))return;
  const summary=card.querySelector('.scs-ko-home-event-summary'),name=summary?.querySelector('strong')?.textContent||'Event',meta=summary?.querySelector('small')?.textContent||'',event=options.events?.find(e=>String(e.id)===String(card.querySelector('[data-ko-open-event]')?.dataset.koOpenEvent))||{},status=eventStatus(event,card.querySelector('.scs-ko-home-status')?.textContent||'Live');
  card.classList.add('scs-event-card');summary?.remove();
  card.insertAdjacentHTML('afterbegin',header(status,card.dataset.cardFormat)+'<h3>'+esc(name)+'</h3><p class="scs-event-card-meta">'+esc(meta)+'</p>');
  api.eventIdentity.paint(card,event,options.courtDashboard?.parentState?.()||{events:options.events});markActive(card,event);stageSummary(card,event);
  const actions=card.querySelector('.scs-ko-home-card-actions'),open=actions?.querySelector('.scs-ko-event-open'),del=actions?.querySelector('.scs-ko-delete-event');
  if(open){if(card.classList.contains('scs-event-flow-card'))open.style.setProperty('display','none','important');open.classList.add('scs-event-card-open');open.innerHTML=(status==='Completed'?'View results':'Open event')+'<span aria-hidden="true">➜</span>'}
  if(del&&!options.viewOnly){const menu=document.createElement('details');menu.className='scs-event-card-menu';menu.innerHTML='<summary aria-label="Actions for '+esc(name)+'">⋯</summary><div class="scs-event-card-menu-panel"></div>';menu.querySelector('div').appendChild(del);card.querySelector('.scs-event-card-top').appendChild(menu);menu.addEventListener('keydown',e=>{if(e.key==='Escape'){menu.open=false;menu.querySelector('summary').focus()}})}else del?.remove();
 });
 root.querySelectorAll('button[data-open-event]').forEach(button=>{
  if(button.closest('.scs-event-flow-card'))return;
  const event=options.events?.find(e=>String(e.id)===button.dataset.openEvent)||{},state=eventState(event),meta=button.querySelector('small')?.textContent||'',status=eventStatus(event,event.status==='completed'||(Number(event.matches)>0&&Number(event.completed)>=Number(event.matches))?'Completed':'Live');
  if(state?.assignments){const card=document.createElement('article');card.className='scs-event-card';button.before(card);card.innerHTML=header(status,event.format)+'<h3>'+esc(event.title||'Event')+'</h3><p class="scs-event-card-meta">'+esc(meta)+'</p>';card.append(button);button.style.setProperty('display','none','important');api.eventIdentity.paint(card,event,options.courtDashboard?.parentState?.()||{events:options.events});markActive(card,event);stageSummary(card,event);}
  else{button.classList.add('scs-event-card','scs-event-card-button');button.innerHTML=header(status,event.format)+'<h3>'+esc(event.title||'Event')+'</h3><p class="scs-event-card-meta">'+esc(meta)+'</p><span class="scs-event-card-open">'+(status==='Completed'?'View results':'Open event')+'<span aria-hidden="true">➜</span></span>';api.eventIdentity.paint(button,event,options.courtDashboard?.parentState?.()||{events:options.events});markActive(button,event);}
 });
 const parent=options.courtDashboard?.parentState?.()||{},parentId=parent._scsClientTournamentId||parent.id||parent._scsCloudTournamentId||options.courtDashboard?.id;
 let preferenceKey=null;try{const account=typeof authGetUser==='function'?authGetUser()?.id:'',club=typeof getMyClub==='function'?getMyClub()?.id:'';if(parentId&&account&&club)preferenceKey='scs_event_card_selection_v1|'+account+'|'+club+'|'+parentId;}catch(_){}
 let savedSelection;try{savedSelection=preferenceKey&&localStorage.getItem(preferenceKey)}catch(_){}
 const cards=[...root.querySelectorAll('.scs-event-card')].map(original=>{
  let card=original;
  if(card.tagName==='BUTTON'){
   const article=document.createElement('article');article.className=card.className;article.classList.remove('scs-event-card-button');
   card.before(article);while(card.firstChild)article.append(card.firstChild);card.className='scs-event-card-open';card.textContent='Open event ›';article.querySelector('.scs-event-card-open')?.remove();article.append(card);card=article;
  }
  const opener=card.querySelector('[data-ko-open-event],[data-open-event]'),id=String(opener?.dataset.koOpenEvent||opener?.dataset.openEvent||'');
  const event=options.events?.find(e=>String(e.id)===id);if(!event)return null;
  const savedEvent=eventState(event);if(!card.classList.contains('scs-event-flow-card')&&savedEvent&&!savedEvent.live&&!savedEvent.started&&event.status!=='completed'&&savedEvent.status!=='completed'&&!(savedEvent.encounters||[]).some(e=>(e.matches||[]).some(m=>m.status!=='pending'))){const setupOpen=card.querySelector('[data-ko-open-event],[data-open-event]');if(setupOpen)setupOpen.textContent='Setup Assist →';}
  card.dataset.eventCardId=id;card.style.removeProperty('background');card.style.setProperty('border','1px solid #526f89','important');card.classList.add('scs-event-filled-card');card.parentElement.classList.add('scs-event-card-list');
  card.querySelectorAll('.scs-event-flow-sport,.scs-event-colour-badge,.scs-active-event-marker').forEach(el=>el.remove());
  const header=card.querySelector('.scs-event-card-top'),title=card.querySelector('h3');
  header?.querySelectorAll(':scope>span:not(.scs-event-card-status)').forEach(el=>el.remove());
  if(header&&title){header.prepend(title);title.textContent='';const toggle=document.createElement('button');toggle.type='button';toggle.className='scs-event-select';toggle.dataset.selectEventCard=id;toggle.textContent=event.title||'Event';toggle.setAttribute('aria-label','Select '+(event.title||'Event'));title.append(toggle);const label=document.createElement('small');label.className='scs-event-selected-label';label.textContent='Selected event';title.append(label);}
  return card;
 }).filter(Boolean);
 const select=(id,persist=true)=>{
  if(!cards.some(card=>card.dataset.eventCardId===String(id)))id=cards[0]?.dataset.eventCardId;
  for(const card of cards){const selected=card.dataset.eventCardId===String(id);card.classList.toggle('is-selected-event',selected);card.classList.toggle('is-compact-event',!selected);card.classList.remove('is-active');card.querySelector('[data-select-event-card]')?.setAttribute('aria-expanded',String(selected));card.querySelectorAll('details[open]').forEach(menu=>menu.open=false);}
  root.dataset.selectedEventId=id||'';
  if(id)options.onSelectEvent?.(String(id));
  if(id)root._scsDestinationSelection?.eventSelected(String(id));
  if(persist&&id&&preferenceKey)try{localStorage.setItem(preferenceKey,String(id))}catch(_){}
 };
 root._scsEventCardSelection={select};
 select(savedSelection?(cards.some(c=>c.dataset.eventCardId===savedSelection)?savedSelection:cards[0]?.dataset.eventCardId):options.activeEventId||cards[0]?.dataset.eventCardId);
 if(!root._scsEventCardSelectListener){root._scsEventCardSelectListener=true;root.addEventListener('click',event=>{const card=event.target.closest('.scs-event-filled-card');if(!card||!root.contains(card)||event.target.closest('.scs-event-card-menu,details,summary,[data-editor-home-control],[data-editor-action]'))return;const toggle=event.target.closest('[data-select-event-card]');if(toggle||card.classList.contains('is-compact-event')){event.preventDefault();event.stopImmediatePropagation();root._scsEventCardSelection?.select(card.dataset.eventCardId);}},true);}

};
api.events.bindDestinations=function(root,options={}){
 const parent=options.courtDashboard?.parentState?.()||{},parentId=parent._scsClientTournamentId||parent.id||parent._scsCloudTournamentId||options.courtDashboard?.id;
 let storageKey;try{const account=typeof authGetUser==='function'?authGetUser()?.id:null,club=typeof getMyClub==='function'?getMyClub()?.id:null;if(account&&club&&parentId)storageKey='scs_destination_selection_v1|'+account+'|'+club+'|'+parentId;}catch(_){}
 const overview=root.querySelector('[data-rev1-open="overview"]');
 const stages=[...root.querySelectorAll('[data-open-event-stage]')];
 for(const button of root.querySelectorAll('.scs-event-filled-card:not(.scs-event-flow-card) .scs-event-card-open')){button.dataset.destinationStage='event';button.dataset.stageEventId=button.closest('.scs-event-filled-card').dataset.eventCardId;stages.push(button);}
 const nodes=[...(overview?[overview]:[]),...stages];
 if(!nodes.length)return;
 for(const node of nodes){node.dataset.destinationLabel=(node.getAttribute('aria-label')||(node===overview?'Tournament Overview':node.querySelector('strong')?.textContent)||'Event').replace(/^(?:Open|Select) /,'');node.classList.add('scs-destination-card');const label=document.createElement('small');label.className='scs-destination-selected-label';label.textContent='Selected';if(!node.querySelector('.scs-destination-selected-label'))(node.querySelector('.scs-event-stage-copy')||node).append(label);}
 if(overview){overview.querySelector('span[aria-hidden]')?.remove();const arrow=overview.querySelector('b');if(arrow)arrow.classList.add('scs-overview-open');}
 const stageOf=node=>node.dataset.openEventStage||node.dataset.destinationStage;
 const key=node=>node===overview?'overview':JSON.stringify([node.dataset.stageEventId,stageOf(node)]);
 let applying=false,selectedKey=null;
 const findStage=(eventId,stage)=>stages.find(n=>n.dataset.stageEventId===String(eventId)&&stageOf(n)===String(stage)&&!n.disabled);
 const defaultStage=id=>findStage(id,'group')||stages.find(n=>n.dataset.stageEventId===String(id)&&!n.disabled);
 const choose=(node,persist=true)=>{
  if(!node||node.disabled)return;applying=true;selectedKey=key(node);
  if(node!==overview)root._scsEventCardSelection?.select(node.dataset.stageEventId,persist);
  else for(const card of root.querySelectorAll('.scs-event-filled-card')){card.classList.remove('is-selected-event');card.classList.add('is-compact-event');card.querySelector('[data-select-event-card]')?.setAttribute('aria-expanded','false');}
  for(const item of nodes){const selected=item===node;item.classList.toggle('is-selected-destination',selected);item.classList.toggle('is-compact-destination',!selected);item.setAttribute('aria-pressed',String(selected));item.setAttribute('aria-expanded',String(selected));item.setAttribute('aria-label',(selected?'Open ':'Select ')+item.dataset.destinationLabel);let open=item===overview?item.querySelector('b'):item.querySelector('.scs-event-flow-open');if(!selected){open?.remove();}else{if(!open&&item.dataset.destinationStage!=='event'){open=document.createElement(item===overview?'b':'span');open.className=item===overview?'scs-overview-open':'scs-event-flow-open';item.append(open);}if(open){const name=item===overview?'Overview':item.querySelector('strong')?.textContent||'Event';open.hidden=false;open.textContent='Open '+name+' →';}}}
  const value={eventId:node===overview?root.dataset.selectedEventId:node.dataset.stageEventId,stage:node===overview?'overview':stageOf(node)};
  if(persist&&storageKey)try{localStorage.setItem(storageKey,JSON.stringify(value))}catch(_){}
  applying=false;
 };
 root._scsDestinationSelection={
  beforeOpen(node){if(node.disabled||node.getAttribute('aria-disabled')==='true')return false;if(key(node)!==selectedKey){choose(node);return false;}return true;},
  eventSelected(id){if(applying)return;const current=stages.find(n=>key(n)===selectedKey&&n.dataset.stageEventId===id);const next=current||defaultStage(id);if(next)choose(next);else if(overview){for(const item of nodes){item.classList.remove('is-selected-destination');item.classList.add('is-compact-destination');}selectedKey=null;if(storageKey)try{localStorage.removeItem(storageKey)}catch(_){}}}
 };
 let saved;try{saved=storageKey&&JSON.parse(localStorage.getItem(storageKey)||'null')}catch(_){}
 const restored=saved?.stage==='overview'?overview:saved?findStage(saved.eventId,saved.stage):null;
 choose(restored||defaultStage(root.dataset.selectedEventId)||overview);
 if(!root._scsDestinationClick){root._scsDestinationClick=true;root.addEventListener('click',event=>{const button=event.target.closest('[data-rev1-open="overview"],[data-destination-stage="event"]');if(button&&root.contains(button)&&!root._scsDestinationSelection?.beforeOpen(button)){event.preventDefault();event.stopImmediatePropagation();}},true);}
};
api.events.leaveHome=function(root){if(root){root._scsViewportRestorePending=false;root._scsHomeRevision=(root._scsHomeRevision||0)+1;root._scsCourtDashboard?.dispose();root.classList.remove('scs-api-home-host')}};
api.events.eventForm=function({parentTitle=''}={}){
 return '<section class="scs-gt-card scs-team-main-create"><div class="scs-team-main-icon">🏸</div><h2>'+esc(tx('scsCreateEventHeading','Add Event'))+'</h2><p>'+esc(tx('scsCreateEventHelpStart','Create an event under'))+' <strong>'+esc(parentTitle)+'</strong>. '+esc(tx('scsCreateEventHelpEnd','Each event has its own matches and results.'))+'</p><label for="scs-event-name">'+esc(tx('scsCreateEventName','Event Name'))+'</label><input id="scs-event-name" data-event-name type="text" maxlength="100" autocomplete="off" placeholder="'+esc(tx('scsCreateEventPlaceholder','e.g. Men’s Doubles'))+'" /><label>Event editing password<input data-event-password type="password" autocomplete="new-password" minlength="8" maxlength="64" placeholder="8–64 characters" /></label><label>Confirm password<input data-event-password-confirm type="password" autocomplete="new-password" maxlength="64" /></label><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" data-event-remember style="width:20px;height:20px" />Remember event access on this device</label><small data-event-error hidden>'+esc(tx('scsCreateEventError','Please enter an event name.'))+'</small><div class="scs-team-main-actions"><button type="button" data-event-cancel>'+esc(tx('scsTournamentCancel','Cancel'))+'</button><button type="button" class="scs-gt-primary" data-event-create>'+esc(tx('scsCreateEventButton','Create Event'))+' →</button></div></section>';
};
api.events.chooseEventStage=function(event,state){
 const request=directStageRequests.get(String(event.id));if(request!==undefined){directStageRequests.delete(String(event.id));return Promise.resolve(request);}
 if(!(Number(state?.config?.knockouts)>1))return Promise.resolve('group');
 return new Promise(resolve=>{const previous=document.activeElement,overlay=document.createElement('div');overlay.className='scs-court-popup-overlay';overlay.dataset.eventStageChooser='';const dialog=document.createElement('section');dialog.className='scs-court-popup scs-stage-choice';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','Choose stage for '+(event.title||'Event'));dialog.innerHTML='<div class="scs-court-popup-head"><h3>'+esc(event.title||'Event')+' · Choose stage</h3><button type="button" data-stage-cancel aria-label="Cancel">×</button></div><p>Choose the stage you are organising. Only that stage will open.</p>'+[['group','Group','Group setup, matches and results'],['0','KO 1','Draw, assignment and approval for KO 1'],['1','KO 2','Draw, assignment and approval for KO 2']].map(([id,label,description])=>'<button type="button" class="scs-stage-choice-option" data-stage-choice="'+id+'"><strong>'+label+'</strong><small>'+description+'</small><span aria-hidden="true">›</span></button>').join('');let done=false;const finish=value=>{if(done)return;done=true;overlay.remove();document.removeEventListener('keydown',keyboard);previous?.isConnected&&previous.focus();resolve(value);},keyboard=e=>{if(e.key==='Escape'){e.preventDefault();finish(null);}if(e.key==='Tab'){const buttons=[...dialog.querySelectorAll('button')],first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};dialog.querySelectorAll('[data-stage-choice]').forEach(button=>api.eventIdentity.paint(button,event,undefined,button.dataset.stageChoice));dialog.querySelector('[data-stage-cancel]').onclick=()=>finish(null);dialog.querySelectorAll('[data-stage-choice]').forEach(button=>button.onclick=()=>finish(button.dataset.stageChoice));overlay.append(dialog);overlay.onclick=e=>{if(e.target===overlay)finish(null);};document.addEventListener('keydown',keyboard);document.body.append(overlay);dialog.querySelector('[data-stage-choice]').focus();});
};
api.events.prepareEvent=async function(host,parentState,eventFormat){const password=host.querySelector('[data-event-password]'),confirm=host.querySelector('[data-event-password-confirm]'),status=host.querySelector('[data-event-error]');try{if(!password||password.value.length<8||password.value.length>64)throw Error('Use an event password with 8–64 characters.');if(password.value!==confirm.value)throw Error('Passwords do not match.');const id=await SCSEventEditor.createEventPassword(password.value,parentState,{title:host.querySelector('[data-event-name]')?.value.trim(),format:eventFormat||host.querySelector('[data-event-format]')?.value||'group',remember:!!host.querySelector('[data-event-remember]')?.checked});password.value='';confirm.value='';return id;}catch(e){status.textContent=e.message;status.hidden=false;return null;}};
api.events.requestEvent=function({parentTitle='',parentState,onCreate,onCancel,chooseFormat=false}={}){
 const creationParent=parentState?JSON.parse(JSON.stringify(parentState)):null;
 const backdrop=document.createElement('div');backdrop.className='scs-gt-overlay scs-team-overlay';backdrop.style.zIndex='2147483000';
 backdrop.innerHTML='<div class="scs-gt-sheet scs-team-sheet scs-team-create-sheet" role="dialog" aria-label="'+esc(tx('scsCreateEventHeading','Add Event'))+'"><header><strong>'+esc(parentTitle)+'</strong><button type="button" data-event-cancel aria-label="'+esc(tx('scsTournamentClose','Close'))+'">✕</button></header>'+api.events.eventForm({parentTitle})+'</div>';
 if(chooseFormat)backdrop.querySelector('.scs-team-main-actions').insertAdjacentHTML('beforebegin','<label class="scs-event-format-label">Event format<select data-event-format><option value="knockout">Knockout</option><option value="group">Group Stage + Knockout</option></select></label><p>Choose a format for this event. Other events can use a different format.</p>');
 document.body.appendChild(backdrop);const input=backdrop.querySelector('[data-event-name]');
 const cancel=()=>{backdrop.remove();onCancel?.()};backdrop.querySelectorAll('[data-event-cancel]').forEach(b=>b.onclick=cancel);
 let submitting=false;const submit=async()=>{if(submitting)return;const name=input.value.trim();if(!name){backdrop.querySelector('[data-event-error]').hidden=false;input.focus();return}const format=backdrop.querySelector('[data-event-format]')?.value||null;submitting=true;const button=backdrop.querySelector('[data-event-create]');button.disabled=true;button.textContent='Creating…';try{const id=await api.events.prepareEvent(backdrop,creationParent);if(!id)return;backdrop.remove();onCreate?.(name,format,id)}finally{submitting=false;button.disabled=false;button.textContent='Create Event →';}};
 backdrop.querySelector('[data-event-create]').onclick=submit;input.onkeydown=e=>{if(e.key==='Enter')submit()};setTimeout(()=>input.focus(),0);
};
api.events.home=function({events=[],activeEventId=null,viewOnly=false}={}){
 const countClubs=new Set(events.flatMap(e=>Array.isArray(e.clubs)?e.clubs:[]).filter(Boolean)).size;
 const eventGender=e=>/^L(?:-|\d|$)/i.test(String(e.title||'').trim())?'ladies':/^M(?:-|\d|$)/i.test(String(e.title||'').trim())?'men':'other';
 const section=(kind,title)=>{
  const items=events.filter(e=>eventGender(e)===kind);
  if(!items.length)return '';
  return '<section class="scs-team-event-section"><h2>'+esc(title)+' <span>('+items.length+')</span></h2><div class="scs-team-event-list">'+items.map(e=>{
   const clubs=Array.isArray(e.clubs)?e.clubs:[];
   const active=e.id===activeEventId;
   return '<button type="button" class="scs-team-event-row '+kind+(active?' is-active':'')+'" data-open-event="'+esc(e.id)+'"'+(active?' aria-label="Active Event: '+esc(e.title||'Event')+'"':'')+'><span class="scs-team-event-code">'+esc(e.title||'Event')+'</span><span class="scs-team-event-details"><strong>'+esc(clubs.join(', ')||tx('scsEventsNoClubs','Clubs not selected'))+'</strong><small>'+clubs.length+' teams · '+Number(e.completed||0)+' / '+Number(e.matches||0)+' '+esc(tx('scsEventsMatchesDone','matches completed'))+'</small>'+(active?'<span class="scs-team-event-active-label">✓ '+esc(tx('scsEventsActive','Active Event'))+'</span>':'')+'</span><span class="scs-team-event-arrow" aria-hidden="true">›</span></button>';
  }).join('')+'</div></section>';
 };
 return '<div class="scs-team-event-home"><p class="scs-team-event-summary">'+events.length+' '+esc(tx('scsEventsCount','events'))+' · '+countClubs+' '+esc(tx('scsEventsTeams','teams'))+'</p>'+
  (events.length?section('men',tx('scsEventsMen','Men’s Events'))+section('ladies',tx('scsEventsLadies','Ladies’ Events'))+section('other',tx('scsEventsOther','Other Events')):'<p class="scs-team-event-empty">'+esc(tx('scsEventsNone','No events yet. Add an event to get started.'))+'</p>')+
  (viewOnly?'':api.buttons.render({label:'＋ '+tx('scsEventsAdd','Add Event'),action:'add-event',className:'scs-gt-primary scs-team-add-event-bottom'}))+'</div>';
};
api.players=api.players||{};
async function pickRegisteredRoster(onDone, providers={}){
 const {registeredClubChoices,registeredClubPlayers,playerRow,hydratePlayerCards}=providers;
 if([registeredClubChoices,registeredClubPlayers,playerRow,hydratePlayerCards].some(f=>typeof f!=='function'))throw Error('Shared roster picker requires registered-club providers');
 const modal=document.createElement('section');modal.className='scs-tm-entry-modal';
 modal.innerHTML='<div class="scs-tm-entry-editor scs-team-club-editor"><div class="scs-team-club-scroll"><div class="scs-team-editor-head"><h3>Club players</h3><p>Select a registered sub-club and its players</p></div><label>Sub-club<select data-club><option value="">Select a sub-club</option></select></label><p data-status>Loading clubs…</p><div data-roster></div></div><div class="scs-tm-import-actions"><button type="button" data-cancel>'+esc(tx('scsTournamentCancel','Cancel'))+'</button><button type="button" class="scs-tm-primary" data-done data-player-done>'+esc(tx('scsTournamentDone','Done'))+'</button></div></div>';
 document.body.appendChild(modal);
 const sel=modal.querySelector('[data-club]'),status=modal.querySelector('[data-status]'),list=modal.querySelector('[data-roster]');let clubs=[],names=[];
 const close=()=>modal.remove();modal.querySelector('[data-cancel]').onclick=close;
 try{clubs=await registeredClubChoices();clubs.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;sel.appendChild(o)});status.textContent=clubs.length?'Choose a sub-club.':'No registered sub-clubs available.'}
 catch(e){status.textContent='Unable to load clubs: '+(e.message||e)}
 sel.onchange=async()=>{names=[];list.innerHTML='';if(!sel.value)return;status.textContent=(typeof t === 'function' ? t('scsLoadingPlayers') : "Loading players…");try{const id=sel.value;const loaded=await registeredClubPlayers(id);if(sel.value!==id)return;names=loaded;status.textContent=names.length+' registered players';list.innerHTML=names.map(n=>'<label class="scs-gt-player scs-team-level-row" style="display:flex;align-items:center;gap:10px;padding:8px"><input type="checkbox" data-name="'+esc(n)+'"><span>'+playerRow(n)+'</span></label>').join('');hydratePlayerCards()}catch(e){status.textContent='Unable to load players: '+(e.message||e)}};
 modal.querySelector('[data-done]').onclick=()=>{const club=clubs.find(c=>c.id===sel.value);if(!club){status.textContent=(typeof t === 'function' ? t('scsSelectSubClub') : "Select a sub-club first.");return}const selected=[...list.querySelectorAll('input[data-name]:checked')].map(x=>x.dataset.name);if(!selected.length){status.textContent=(typeof t === 'function' ? t('scsSelectOnePlayer') : "Select at least one player.");return}close();onDone({clubId:club.id,clubName:club.name,players:selected})};
}
api.players.pickRegisteredRoster=pickRegisteredRoster;

// One tournament-wide player selector. Competition modules own pair/group rules.
api.players.select=async function({selected=[],onDone,onCancel,host:requestedHost,editorState}={}){
 const selectedMap=new Map((selected||[]).filter(p=>p&&p.player).map(p=>[String(p.subClubId||p.subClub||'')+'|'+String(p.playerId||p.player).toLowerCase(),p]));
 const modal=document.createElement('section');modal.className='scs-tm-entry-modal scs-api-player-selector';modal.dataset.playerSelectorBuild='Full-44';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
 modal.innerHTML='<div class="scs-tm-entry-editor scs-team-club-editor"><div class="scs-team-club-scroll"><div class="scs-team-editor-head"><h3>Tournament Players Manager</h3><p>Select players from the selected main club and its sub-clubs</p></div><label>Club filter<select data-subclub><option value="">All — main club and sub-clubs</option></select></label><p data-status role="status">Loading sub-clubs…</p><div data-players></div><h4 data-count>Selected players ('+selectedMap.size+')</h4></div><div class="scs-tm-import-actions"><button type="button" data-cancel>'+esc(tx('scsTournamentCancel','Cancel'))+'</button><button type="button" class="scs-tm-primary" data-done data-player-done>'+esc(tx('scsTournamentDone','Done'))+'</button></div></div>';
 const buildLabel=document.createElement('small');buildLabel.textContent='Full-44';buildLabel.style.cssText='display:block;text-align:right;opacity:.65;font-size:11px;margin-top:6px';modal.querySelector('.scs-team-editor-head').append(buildLabel);
 // Mount inside the invoking tournament overlay so its existing modal CSS and
 // stacking context apply. In particular, Team Tournament has a high-z-index
 // overlay and a body-mounted selector would be hidden underneath it on iOS.
 // The invoking event explicitly owns the selector. Background overlays can
 // have different viewer permissions and must not disable this event’s roster.
 const visibleKnockout=document.querySelector('#scsTournamentOverlay:not([hidden])');
 const focusedHost=document.activeElement?.closest?.('.scs-team-overlay, .scs-gt-overlay, .scs-tm-overlay');
 const host=(requestedHost?.isConnected&&!requestedHost.hidden?requestedHost:null) || focusedHost || visibleKnockout || document.querySelector('#scsGroupTournament:not([hidden])') || document.querySelector('#scsTeamTournament:not([hidden])') || document.body;
 // Keep the editor-owned picker above background tournament overlays on iOS.
 const oldLayer={value:host.style.getPropertyValue('z-index'),priority:host.style.getPropertyPriority('z-index')};
 let layerRestored=false;const restoreLayer=()=>{if(layerRestored)return;layerRestored=true;layerWatch.disconnect();if(host.style.getPropertyValue('z-index')==='2147483500'){if(oldLayer.value)host.style.setProperty('z-index',oldLayer.value,oldLayer.priority);else host.style.removeProperty('z-index');}};
 const layerWatch=new MutationObserver(()=>{if(!modal.isConnected)restoreLayer();});
 if(host!==document.body){host.style.setProperty('z-index','2147483500','important');layerWatch.observe(host,{childList:true});}
 host.appendChild(modal);
 const canEdit=window.SCSEventEditor?.bindPlayerSelector?.(modal,host,editorState)||(()=>host.dataset.tournamentMode!=='viewer');
 const sel=modal.querySelector('[data-subclub]'),status=modal.querySelector('[data-status]'),list=modal.querySelector('[data-players]'),count=modal.querySelector('[data-count]');
 const finish=(value)=>{if(value!==null&&!canEdit()){status.textContent='Editing access is required. Reopen this event and enter its password.';return;}modal.remove();restoreLayer();if(value===null){if(onCancel)onCancel();return null}if(onDone)onDone(value.map(p=>({playerId:p.playerId||null,player:p.player,subClubId:p.subClubId||null,subClub:p.subClub,gender:p.gender,level:p.level})));return value};
 modal.querySelector('[data-cancel]').onclick=()=>finish(null);
 count.setAttribute('role','status');count.setAttribute('aria-live','polite');const redrawCount=()=>{count.textContent='Selected players ('+selectedMap.size+')';modal.querySelector('[data-done]').textContent=selectedMap.size?'Done · '+selectedMap.size+' selected':'Done';};
 let clubs=[],mainClub=null;
 const timed=(work)=>Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Request timed out. Check connection and try again.')),15000))]);
 try{mainClub=await timed(()=>scsResolveOrganizerClub());clubs=await timed(()=>dbGetSubClubs(mainClub.id));[mainClub,...clubs].forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;sel.appendChild(o)});status.textContent='Showing players from '+(mainClub.name||'main club')+' and its sub-clubs.';await loadSelection();}
 catch(e){status.textContent='Could not load sub-clubs: '+(e.message||e)}
 async function loadSelection(){
  const chosen=sel.value;
  list.innerHTML='';status.textContent=(typeof t === 'function' ? t('scsLoadingPlayers') : 'Loading players…');
  try{
   if(!mainClub)throw Error('Main club is not available');
   const sources=chosen?[mainClub,...clubs].filter(c=>String(c.id)===String(chosen)):[mainClub,...clubs];
   const groups=await Promise.all(sources.map(async c=>({club:c,rows:await timed(()=>sbGet('memberships','club_id=eq.'+encodeURIComponent(c.id)+'&select=nickname,player_id'))})));
   if(sel.value!==chosen)return;
   const ids=[...new Set(groups.flatMap(g=>(g.rows||[]).map(m=>m.player_id).filter(Boolean)))];let info=new Map();
   if(ids.length){const rows=await timed(()=>sbGet('players','id=in.('+ids.map(encodeURIComponent).join(',')+')&select=id,gender,level'));info=new Map((rows||[]).map(p=>[String(p.id),p]))}
   if(sel.value!==chosen)return;
   const seen=new Set();
   const players=groups.flatMap(({club,rows})=>(rows||[]).filter(m=>m.nickname).map(m=>{
    const details=info.get(String(m.player_id))||{};
    const g=String(details.gender||'').toLowerCase();const gender=/^(f|female|woman|women|lady|ladies|l)$/.test(g)?'Female':/^(m|male|man|men)$/.test(g)?'Male':(details.gender||null);
    const n=Number(details.level);return {playerId:m.player_id||null,player:String(m.nickname).trim(),subClubId:club.id,subClub:club.name||'',gender,level:Number.isInteger(n)&&n>=1&&n<=5?n:null};
   })).filter(p=>{const key=p.playerId?'id:'+p.playerId:'club:'+p.subClubId+'|'+p.player.toLowerCase();if(seen.has(key))return false;seen.add(key);return true});
   list.innerHTML='';players.forEach(p=>{
    const key=String(p.subClubId||p.subClub)+'|'+String(p.playerId||p.player).toLowerCase();const row=document.createElement('button');row.type='button';row.className='scs-gt-player scs-team-level-row scs-api-select-row';row.dataset.playerToggle='';row.setAttribute('role','checkbox');row.setAttribute('aria-label',p.player+(p.subClub?' · '+p.subClub:''));
    const checkbox=document.createElement('span');checkbox.className='scs-player-selection-check';checkbox.setAttribute('aria-hidden','true');
    const selected=()=>selectedMap.has(key)||selectedMap.has(p.subClub+'|'+p.player.toLowerCase());
    const paintSelection=()=>{const checked=selected();row.setAttribute('aria-checked',String(checked));checkbox.textContent=checked?'✓':'';row.classList.toggle('is-selected',checked);};
    row.onclick=()=>{if(!canEdit()){status.textContent='Editing access is required. Reopen this event and enter its password.';return;}if(selected()){selectedMap.delete(key);selectedMap.delete(p.subClub+'|'+p.player.toLowerCase());}else{selectedMap.delete(p.subClub+'|'+p.player.toLowerCase());selectedMap.set(key,p);}paintSelection();redrawCount();};paintSelection();
    const content=document.createElement('span');content.className='scs-api-select-content';
    content.innerHTML=api.cards.rosterPlayer({name:p.player,subClub:p.subClub,level:p.level,gender:p.gender,levelMarkup:'<span class="scs-tournament-gender-level">'+esc((p.gender==='Female'?'L':p.gender==='Male'?'M':'')+(p.level??'—'))+'</span>'});
    const slot=content.querySelector('.scs-tm-ring-slot');if(slot){slot.dataset.tmPlayerId=p.playerId||'';slot.dataset.tmSubclubId=p.subClubId||'';slot.dataset.tmGender=p.gender||'';slot.dataset.tmLevel=p.level??'';}
    row.append(checkbox,content);list.appendChild(row);
   });
   status.textContent=players.length+' registered players';
   if(window.SCSTournamentPlayerLevel)window.SCSTournamentPlayerLevel.hydrate(list);
  }catch(e){status.textContent='Could not load players: '+(e.message||e)}
 }
 sel.onchange=loadSelection;
 modal.querySelector('[data-done]').onclick=()=>finish([...selectedMap.values()]);
 return modal;
};

api.matchCenter=api.matchCenter||{};

/* V941: one visible and programmatic gate for incomplete event setup. */
api.events.validScoringRules=function(rules){return !!rules&&[1,3].includes(Number(rules.matchSets))&&Array.isArray(rules.setRules)&&rules.setRules.length>=rules.matchSets&&rules.setRules.slice(0,rules.matchSets).every(r=>Number.isInteger(Number(r.win))&&Number(r.win)>=1&&Number.isInteger(Number(r.max))&&Number(r.max)>=Number(r.win));};
api.events.setupIssues=function({title='',teams=[],minimum=2,courts=1,rules=null,extra=[]}={}){
 const issues=[];if(!String(title).trim())issues.push('Enter the event name.');
 if(teams.length<minimum||teams.some(t=>!Array.isArray(t)||t.length!==2||t.some(n=>!String(n||'').trim()||/^Entry \d+$/i.test(String(n)))))issues.push('Form at least '+minimum+' complete teams with two players each.');
 const names=teams.flat().map(n=>String(n||'').trim().toLocaleLowerCase()).filter(Boolean);
 if(new Set(names).size!==names.length)issues.push('A player cannot appear in more than one team.');
 if(!Number.isInteger(Number(courts))||Number(courts)<1)issues.push('Set a valid number of courts.');
 if(rules&&!api.events.validScoringRules(rules))issues.push('Complete valid scoring rules.');
 return [...new Set([...issues,...extra.filter(Boolean)])];
};
api.events.ruleFormIssues=function(root,saved,countSelector,winSelector,maxSelector){
 const countInput=root?.querySelector(countSelector);if(!countInput)return [];
 const count=Number(countInput.value),rows=[];if(![1,3].includes(count))return ['Select a valid match format.'];
 for(let i=0;i<count;i++){
  const win=Number(root.querySelector(winSelector(i))?.value),max=Number(root.querySelector(maxSelector(i))?.value);
  if(!Number.isInteger(win)||win<1||!Number.isInteger(max)||max<win)return ['Enter positive scoring points with Maximum at least Points to win.'];rows.push({win,max});
 }
 if(Number(saved.matchSets)!==count||rows.some((r,i)=>Number(saved.setRules[i]?.win)!==r.win||Number(saved.setRules[i]?.max)!==r.max))return ['Apply the edited scoring rules.'];
 return [];
};
// Keep the current editor in place when controls/checklists change height.
api.events.keepEditorPosition=function(root,selector,change){return api.events.preserveViewport(root,change);};
api.events.revealSetupField=function(target){
 if(!target)return;for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
 target.scrollIntoView({block:'center',behavior:'smooth'});if(typeof target.focus==='function')target.focus({preventScroll:true});
};
api.events.gateNavigation=function(root,attribute,issues,showNote=true,steps=[]){
 if(!root)return;
 const message=issues.length?'Complete Event setup: '+issues.join(' '):'';
 root.querySelectorAll('['+attribute+'="tournament"],['+attribute+'="match"]').forEach(button=>{button.disabled=!!issues.length;button.setAttribute('aria-disabled',String(!!issues.length));button.title=message;});
 let note=root.querySelector('[data-event-readiness]');
 if(!message||!showNote){note?.remove();return;}
 if(!note){note=document.createElement('section');note.dataset.eventReadiness='';note.className='scs-event-readiness scs-event-setup-assist';note.setAttribute('aria-label','Event Assist');const host=root.querySelector('.scs-event-overview,.scs-gt-sheet,.scs-tm-panel')||root;host.prepend(note);}
 const signature=JSON.stringify([message,steps.map(s=>[s.label,!!s.done,s.available!==false])]);if(note.dataset.signature===signature)return;note.dataset.signature=signature;
 note.replaceChildren();const title=document.createElement('h3');title.textContent='Event Assist';note.append(title);
 if(steps.length){
  const progress=document.createElement('p');progress.className='scs-event-assist-progress';progress.textContent=steps.filter(s=>s.done).length+' of '+steps.length+' steps complete';note.append(progress);
  const list=document.createElement('ol');list.className='scs-event-assist-steps';
  steps.forEach(step=>{const row=document.createElement('li');row.className=step.done?'is-complete':'is-missing';row.dataset.eventAssistStep=step.label;
   const control=document.createElement(typeof step.run==='function'?'button':'span');if(control.tagName==='BUTTON'){control.type='button';control.disabled=step.available===false;control.onclick=step.run;}
   const mark=document.createElement('span');mark.className='scs-event-assist-mark';mark.textContent=step.done?'✓':'○';mark.setAttribute('aria-hidden','true');
   const text=document.createElement('span');text.textContent=step.label;const status=document.createElement('small');status.textContent=step.done?'Complete':step.available===false?'Finish earlier steps':'To do';control.append(mark,text,status);row.append(control);list.append(row);
  });note.append(list);
 }
 const help=document.createElement('p');help.className='scs-event-assist-message';help.setAttribute('role','status');help.setAttribute('aria-live','polite');help.textContent=message;note.append(help);
};
})();
