/* An event stays in the browser until the server acknowledges its UUID. */
(() => {
 'use strict';
 const pendingWrites=new Map(), inFlight=new Map(), encoder=new TextEncoder();
 let database;
 function openOverflow(){
  if(!database)database=new Promise((resolve,reject)=>{
   const request=indexedDB.open('rs_pending_events_v1',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('events',{keyPath:'key'});
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error);
  }).catch(e=>{database=null;throw e;});
  return database;
 }
 async function overflow(mode,operation){
  const db=await openOverflow();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('events',mode),request=operation(tx.objectStore('events'));
   tx.oncomplete=()=>resolve(request?.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
 }
 function save(key,row){
  try{localStorage.setItem(key,JSON.stringify(row));return;}catch{}
  const saved={...row,key};
  pendingWrites.set(key,saved);
  overflow('readwrite',store=>store.put(saved)).then(()=>{
   if(pendingWrites.get(key)===saved)pendingWrites.delete(key);
  }).catch(()=>window.rsSyncStatus?.('浏览器暂时无法缓存新记录，请保持此页联网，直到显示保存完成。'));
 }
 window.addEventListener('beforeunload',event=>{
  if(pendingWrites.size){event.preventDefault();event.returnValue='';}
 });
 async function rows(prefix){
  const result=new Map();
  try{for(const row of await overflow('readonly',store=>store.getAll()))if(row.key.startsWith(prefix))result.set(row.key,row);}catch{}
  for(const [key,row] of pendingWrites)if(key.startsWith(prefix))result.set(key,row);
  try{for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);if(!key?.startsWith(prefix))continue;
   const value=localStorage.getItem(key);if(value)result.set(key,{...JSON.parse(value),key});
  }}catch{}
  return [...result.values()].sort((a,b)=>a.record.at.localeCompare(b.record.at)||a.record.event_id-b.record.event_id);
 }
 async function remove(batch){
  const overflowKeys=[];
  for(const row of batch){
   try{if(localStorage.getItem(row.key)!==null)localStorage.removeItem(row.key);else overflowKeys.push(row.key);}
   catch{overflowKeys.push(row.key);}
   pendingWrites.delete(row.key);
  }
  if(overflowKeys.length)await overflow('readwrite',store=>{for(const key of overflowKeys)store.delete(key);}).catch(()=>{});
 }
 function firstBatch(rows){
  const chosen=[];let bytes=0;
  for(const row of rows.sort((a,b)=>a.record.event_id-b.record.event_id)){
   const size=encoder.encode(JSON.stringify(row.record)).length+1;
   if(chosen.length&&(chosen.length>=40||bytes+size>44000))break;
   chosen.push(row);bytes+=size;
  }
  return chosen;
 }
 async function post(path,token,sessionId,events){
  const body=JSON.stringify({session_id:sessionId,events});
  const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   body,keepalive:encoder.encode(body).length<=48000,signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('浏览记录待同步（'+r.status+'）');
  return r.json();
 }
 function drain(lock,prefix,accept,transport){
  if(inFlight.has(lock))return inFlight.get(lock);
  const work=(async()=>{
   const failed=new Set();let error;
   while(true){
    const pending=(await rows(prefix)).filter(accept);
    const first=pending.find(r=>!failed.has(r.sessionId));
    if(!first){if(error)throw error;return;}
    const batch=firstBatch(pending.filter(r=>r.sessionId===first.sessionId));
    try{
     const reply=await transport(first.sessionId,batch.map(r=>r.record),first);
     const ack=new Set(reply.acknowledged||[]);
     if(!batch.every(r=>ack.has(r.record.event_uuid)))throw Error('部分浏览记录尚未保存。');
     await remove(batch);
    }catch(e){failed.add(first.sessionId);error=e;}
   }
  })().finally(()=>inFlight.delete(lock));
  inFlight.set(lock,work);return work;
 }
 const platformPrefix='rs_event_outbox_v2:', journalPrefix='rs_durable_v3:';
 function flushPlatform(owner,transport){
  return drain('platform:'+owner,platformPrefix,row=>row.owner===owner,transport);
 }
 function replay(){
  const identity=window.rsIdentity?.get();if(!identity)return;
  const base=window.SHOPPING_AGENT_API||location.origin;
  const {participant_id,token}=identity;
  const catalog=flushPlatform(participant_id,(sid,events)=>post(base+'/api/participant/events',token,sid,events));
  const reviews=drain('previous-reviews:'+participant_id,journalPrefix+'review:',
   row=>row.participant_id===participant_id&&!!row.run_id&&row.run_id!==window.rsActiveReviewRun,
   (sid,events,row)=>post(base+'/api/participant/review-events/'+encodeURIComponent(row.run_id),token,sid,events));
  return Promise.all([catalog,reviews]);
 }
 window.rsEnsureShoppingSaved=async()=>{
  const id=window.rsIdentity?.get()?.participant_id;
  if(!id)throw Error('请先连接参与记录。');
  for(let n=0;n<3;n++){
   if(window.rsIdentity?.get()?.participant_id!==id)throw Error('账号已变更，请刷新。');
   await replay();
   const pending=[...await rows(platformPrefix),...await rows(journalPrefix+'review:')];
   if(!pending.some(r=>r.owner===id||r.participant_id===id))return;
  }
  throw Error('还有浏览记录未保存，请保持联网并重试。');
 };
 function background(){replay()?.catch(()=>{});}
 window.rsTelemetryOutbox={save,rows,drain,post,flushPlatform,platformPrefix};
 window.rsCreateJournal=function({owner,sessionPrefix,transport,metadata={},routing={}}){
  const prefix=journalPrefix+owner+':',id=sessionPrefix+crypto.randomUUID();let seq=0,ended=false;
  const flush=async()=>{
   // A concurrent flush may have taken its snapshot before the final click.
   for(let i=0;i<3;i++){
    await drain('journal:'+owner,prefix,()=>true,transport);
    if(!(await rows(prefix)).length)return;
   }
   throw Error('还有记录未保存，请重试。');
  };
  const backgroundFlush=()=>flush().catch(()=>{});
  function record(type,data={}){
   if(ended)return;
   const e={...metadata,...data,type,schema_version:'rs-platform-event-v3',event_id:++seq,event_uuid:crypto.randomUUID(),at:new Date().toISOString(),...(window.rsEventClock?.envelope()||{}),viewport:{width:innerWidth,height:innerHeight}};
   save(prefix+e.event_uuid,{sessionId:id,record:e,...routing});
   if(['session_started','session_ended','cart_open','item_considered','page_exit'].includes(type))queueMicrotask(backgroundFlush);
   return e;
  }
  record('session_started');const timer=setInterval(backgroundFlush,1200);
  window.addEventListener('online',backgroundFlush);window.addEventListener('pagehide',backgroundFlush);
  return {id,record,flush,finish:async(status)=>{
   if(!ended){record('session_ended',{status});ended=true;}
   clearInterval(timer);window.removeEventListener('online',backgroundFlush);window.removeEventListener('pagehide',backgroundFlush);await flush();
  }};
 };
 window.addEventListener('online',background);window.addEventListener('pageshow',background);
 window.addEventListener('rs-identity-changed',background);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)background();});
 setInterval(background,10000);
})();
