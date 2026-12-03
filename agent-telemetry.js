/* Identical event envelope; identity and operator source are attached by the server. */
(() => {
 const h=new URLSearchParams(location.hash.slice(1));let run=h.get('agent_run'),token=h.get('write_token');
 if(run&&token){if(h.has('saved_cart'))sessionStorage.setItem('rs_restore_cart:'+run,h.get('saved_cart'));if(h.has('need'))sessionStorage.setItem('rs_agent_need:'+run,JSON.stringify({want:h.get('need'),budget:h.get('cap')}));sessionStorage.setItem('rs_agent_observer',JSON.stringify({run,token}));history.replaceState({},'',location.pathname+location.search);}
 else{try{const saved=JSON.parse(sessionStorage.getItem('rs_agent_observer'));run=saved?.run;token=saved?.token;}catch{}}
 if(run&&token){
 document.documentElement.dataset.agentBrowser='true';
 const pointer=document.createElement('div');pointer.setAttribute('aria-hidden','true');pointer.id='rs-observer-pointer';pointer.style.cssText='display:none;position:fixed;z-index:2147483647;pointer-events:none;width:24px;height:30px;filter:drop-shadow(0 1px 2px #fff)';pointer.innerHTML='<svg width="24" height="30" viewBox="0 0 24 30"><path d="M2 1L2 24L8 18L13 28L18 25L13 15L22 14Z" fill="#ee5816" stroke="white" stroke-width="1.5"/></svg>';
 const mount=()=>{const host=document.querySelector('dialog[open]')||document.body;if(pointer.parentNode!==host)host.append(pointer);};
 document.addEventListener('pointermove',e=>{if(!e.isTrusted)return;window.rsLastPointer={x:e.clientX,y:e.clientY,at:new Date().toISOString(),kind:'actual_move'};mount();pointer.style.display='block';pointer.style.left=e.clientX+'px';pointer.style.top=e.clientY+'px';},true);
 document.addEventListener('pointerdown',e=>{if(!e.isTrusted)return;pointer.style.filter='drop-shadow(0 0 5px #f45b15)';},true);
 document.addEventListener('pointerup',()=>{pointer.style.filter='drop-shadow(0 1px 2px #fff)';},true);
 document.addEventListener('click',()=>setTimeout(mount,0),true);window.addEventListener('popstate',mount);
 }
 // Same trusted-input sampler for people and browser agents; no synthetic events.
 let motion=[],motionTimer;
 function flushMotion(){if(!motion.length)return;window.rsRecordBrowserInteraction?.('pointer_move',{points:motion});motion=[];}
 document.addEventListener('pointermove',e=>{if(!e.isTrusted)return;motion.push({x:Math.round(e.clientX),y:Math.round(e.clientY),at:new Date().toISOString()});if(motion.length>=16)flushMotion();clearTimeout(motionTimer);motionTimer=setTimeout(flushMotion,180);},{capture:true,passive:true});
 document.addEventListener('click',e=>{if(!e.isTrusted)return;flushMotion();window.rsRecordBrowserInteraction?.('pointer_click',{x:Math.round(e.clientX),y:Math.round(e.clientY),button:e.button});},{capture:true,passive:true});
 window.addEventListener('pagehide',flushMotion);
 // Previously published catalog.html has no journal script. Persist early events
 // using the original keys before downloading the shared outbox.
 const prefix='rs_event_outbox_v2:',earlyRows=new Map();
 const journalUrl=new URL('event-journal.js?v=telemetry2',document.currentScript?.src||document.baseURI);
 let loading=null;
 function ready(){
  if(window.rsTelemetryOutbox)return Promise.resolve(window.rsTelemetryOutbox);
  if(!loading)loading=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src=journalUrl.href;
   script.onload=()=>window.rsTelemetryOutbox?resolve(window.rsTelemetryOutbox):reject(Error('等待加载记录组件。'));
   script.onerror=()=>reject(Error('记录已暂存，请保持联网。'));
   document.head.append(script);
  }).finally(()=>{loading=null;});
  return loading;
 }
 function owner(){return run?'run:'+run:window.rsIdentity?.get()?.participant_id;}
 async function flush(){
  const id=owner();if(!id)return;
  const outbox=await ready();
  for(const [key,row] of earlyRows){outbox.save(key,row);earlyRows.delete(key);}
  const identity=window.rsIdentity?.get(),base=window.SHOPPING_AGENT_API||location.origin;
  if(id!==owner())return;
  const endpoint=run?'/api/platform/'+encodeURIComponent(run):base+'/api/participant/events';
  return outbox.flushPlatform(id,(sid,events)=>outbox.post(endpoint,run?token:identity.token,sid,events));
 }
 function background(){flush().catch(e=>window.rsSyncStatus?.(e.message));}
 window.rsSendPlatformEvent=(record,sessionId)=>{
  const id=owner();if(!id)throw Error('请先连接参与记录，再开始购物。');
  const key=prefix+record.event_uuid,row={record,sessionId,owner:id};
  if(window.rsTelemetryOutbox)window.rsTelemetryOutbox.save(key,row);
  else{
   try{localStorage.setItem(key,JSON.stringify(row));}
   catch{earlyRows.set(key,row);window.rsSyncStatus?.('记录组件正在恢复，请保持页面联网。');}
  }
  if(['cart_add','cart_remove','page_exit','session_ended','session_started'].includes(record.type))queueMicrotask(background);
 };
 window.rsDrainPlatformEvents=async()=>{
  await flush();
  const pending=(await (await ready()).rows(prefix)).filter(row=>row.owner===owner()).length;
  return {pending};
 };
 window.addEventListener('beforeunload',e=>{if(earlyRows.size){e.preventDefault();e.returnValue='';}});
 setInterval(background,1200);window.addEventListener('online',background);
 window.addEventListener('pagehide',background);document.addEventListener('visibilitychange',()=>{if(document.hidden)background();});
 window.rsFlushPlatformEvents=background;
 if(!window.rsTelemetryOutbox)ready().then(background).catch(()=>{});
})();
