/* Entry, plan, history and completion pages store actions without raw form values. */
(()=>{
 const api=window.SHOPPING_AGENT_API||location.origin,key='trialsh1_rs_visit_v1',retryPrefix='trialsh1_rs_visit_pending_identity:';
 const page=location.pathname.split('/').pop()||'index.html';
 let current;
 function fresh(){return {local_id:crypto.randomUUID(),token:crypto.randomUUID()+crypto.randomUUID()};}
 function connector(credential){
  let connecting=null;
  async function connect(){
   if(credential.visitor_id)return;
   if(!connecting)connecting=(async()=>{
    const response=await fetch(api+'/api/visits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:credential.token}),signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error('访客记录连接失败');
    credential.visitor_id=(await response.json()).visitor_id;
    if(current?.credential===credential)localStorage.setItem(key,JSON.stringify(credential));
   })().finally(()=>{connecting=null;});
   return connecting;
  }
  async function transport(id,events){
   await connect();
   if(window.rsTelemetryOutbox)return window.rsTelemetryOutbox.post(api+'/api/visits/events',credential.token,id,events);
   const body=JSON.stringify({session_id:id,events});
   const r=await fetch(api+'/api/visits/events',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+credential.token},body,keepalive:body.length<12000});
   if(!r.ok)throw Error('访客记录待同步');return r.json();
  }
  return {connect,transport};
 }
 function start(credential){
  const connection=connector(credential);
  localStorage.setItem(key,JSON.stringify(credential));
  const journal=window.rsCreateJournal({owner:'visit:'+credential.local_id,sessionPrefix:'visit-',metadata:{page},transport:connection.transport});
  const stop=window.rsStartPresence(journal.record,()=>true,()=>({page}));
  return {credential,journal,stop,...connection};
 }
 function retire(previous){
  const retryKey=retryPrefix+previous.credential.local_id;
  localStorage.setItem(retryKey,JSON.stringify(previous.credential));
  previous.stop();previous.journal.finish('identity_changed').then(()=>localStorage.removeItem(retryKey)).catch(()=>{});
 }
 function replayRetired(){
  if(!window.rsTelemetryOutbox)return;
  for(const cacheKey of Object.keys(localStorage).filter(k=>k.startsWith(retryPrefix))){
   const credential=JSON.parse(localStorage.getItem(cacheKey)||'null');if(!credential)continue;
   const owner='visit:'+credential.local_id;
   window.rsTelemetryOutbox.drain('journal:'+owner,'rs_durable_v3:'+owner+':',()=>true,connector(credential).transport)
    .then(()=>localStorage.removeItem(cacheKey)).catch(()=>{});
  }
 }
 let credential;try{credential=JSON.parse(localStorage.getItem(key));}catch{}
 if(credential?.linked_participant_id&&credential.linked_participant_id!==window.rsIdentity?.get()?.participant_id){
  localStorage.setItem(retryPrefix+credential.local_id,JSON.stringify(credential));credential=null;
 }
 current=start(credential||fresh());
 window.rsVisitEvent=(type,data)=>current.journal.record(type,data);
 document.addEventListener('click',e=>{if(!e.isTrusted)return;const button=e.target.closest('button,a');if(button?.id)current.journal.record('ui_click',{control_id:button.id});},true);
 window.addEventListener('pagehide',()=>current.journal.record('page_exit'));
 function rotate(){
  const previous=current;retire(previous);current=start(fresh());window.rsVisitCredential=current.credential;
 }
 async function link(){
  const identity=window.rsIdentity?.get();
  if(current.credential.linked_participant_id&&identity?.participant_id!==current.credential.linked_participant_id)rotate();
  if(!identity||current.credential.linked_participant_id===identity.participant_id)return;
  const visit=current;
  if(visit.linking)return visit.linking;
  visit.linking=(async()=>{
   await visit.connect();
   if(current!==visit||window.rsIdentity?.get()?.participant_id!==identity.participant_id)return;
   const r=await fetch(api+'/api/participant/visit-link',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+identity.token},body:JSON.stringify({token:visit.credential.token}),signal:AbortSignal.timeout(15000)});
   if(current!==visit)return;
   if(r.status===409){rotate();return link();}
   if(!r.ok)throw Error('入口记录暂未关联，请稍后重试。');
   visit.credential.linked_participant_id=identity.participant_id;
   localStorage.setItem(key,JSON.stringify(visit.credential));
  })().finally(()=>{visit.linking=null;});
  return visit.linking;
 }
 window.rsVisitCredential=current.credential;window.rsLinkVisit=link;
 window.rsSaveCheckpoint=async(step)=>{
  try{
   const pid=window.rsIdentity?.get()?.participant_id;
   await link();
   if(!pid||current.credential.linked_participant_id!==pid)throw Error('未关联');
   const visit=current;
   visit.journal.record('questionnaire_step',{step});
   await Promise.all([visit.journal.flush(),window.rsEnsureShoppingSaved()]);
   if(current!==visit||window.rsIdentity.get()?.participant_id!==pid)throw Error('身份变化');
  }catch{
   throw Error('记录尚未全部保存，请保持页面打开，联网后重试。');
  }
 };
 function resume(){link().catch(()=>{});replayRetired();}
 window.addEventListener('rs-identity-changed',resume);window.addEventListener('online',resume);
 window.addEventListener('pageshow',resume);setInterval(resume,10000);resume();
})();
