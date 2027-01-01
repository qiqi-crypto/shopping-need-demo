(async()=>{if(!await window.rsStudyReady)return;
'use strict';
const el=id=>document.getElementById(id),API=window.SHOPPING_AGENT_API||location.origin;
let latestState=null,feedbackPending=false,feedbackAccepted=false,pendingBaseCount=0;
let confirmedChoice=false,finishing=false;
let run=null,polling=false,lastMessageCount=0,latestBlob=null,lastScreenshotRevision=null;
let previewSocket=null,previewLive=false,previewRetryAt=0;
function connectPreview(){
 if(window.SHOPPING_AGENT_API?.endsWith(".ngrok-free.app"))return; // Use the existing screenshot polling path.
 if(!run||previewSocket||Date.now()<previewRetryAt||['closed','error','stopping'].includes(latestState?.status))return;
 const url=new URL(API+'/api/sessions/'+run.id+'/preview');url.protocol=url.protocol==='https:'?'wss:':'ws:';
 const ws=new WebSocket(url);previewSocket=ws;
 ws.onopen=()=>ws.send(JSON.stringify({token:run.token}));
 ws.onmessage=e=>{let data;try{data=JSON.parse(e.data);}catch{return;}if(data.type!=='frame')return;
  previewLive=true;el('live-screen').src='data:image/jpeg;base64,'+data.jpeg;el('live-screen').hidden=false;el('screen-empty').hidden=true;
  document.querySelector('.pointer-note').hidden=false;document.querySelector('.pointer-note').textContent='实时浏览画面';
 };
 ws.onerror=()=>ws.close();
 ws.onclose=()=>{if(previewSocket===ws){previewSocket=null;previewLive=false;previewRetryAt=Date.now()+3000;}document.querySelector('.pointer-note').textContent='浏览画面';};
}
const linkParams=new URLSearchParams(location.hash.slice(1));
const resumeId=linkParams.get('run'),resumeToken=linkParams.get('token');
if(resumeId&&resumeToken){sessionStorage.setItem('trialsh1_shopping_agent_session',JSON.stringify({id:resumeId,token:resumeToken}));history.replaceState({},'',location.pathname+location.search);}
const inviteFromLink=linkParams.get('invite');
if(inviteFromLink)history.replaceState({},'',location.pathname+location.search);
try{run=JSON.parse(sessionStorage.getItem('trialsh1_shopping_agent_session')||'null');}catch{}

async function api(path,options={}){const signal=options.signal||(/\/(selection|review-events)$/.test(path)?AbortSignal.timeout(30000):undefined);const r=await fetch(API+path,{...options,signal,headers:{'Content-Type':'application/json',...(run?{Authorization:'Bearer '+run.token}:{}),...options.headers}});if(!r.ok){let d;try{d=await r.json();}catch{}throw Error(d?.detail||'暂时连接不上服务器（'+r.status+'）');}return r;}
const cartDetails=window.createAgentCartDetails({api,getRun:()=>run,getState:()=>latestState,choose:confirmFinal,base:API});
function sessionUI(){el('setup').hidden=true;el('send').textContent='发送反馈';el('message').placeholder='例如：这个太贵了，改成 100 元以内；不要塑料的。';for(const id of ['stop','export'])el(id).disabled=false;}
function error(e){el('feedback-status').textContent=e.message;}
async function startSession(text,participant){
 const options={method:'POST',body:JSON.stringify({scene:el('scene').value,message:text,participant_token:participant.token})};
 async function create(){
  const response=await api('/api/sessions',{...options,signal:AbortSignal.timeout(20000)});
  return response.json();
 }
 try{return await create();}
 catch(error){
  if(!(error instanceof TypeError)&&error.name!=='TimeoutError')throw error;
  // The server returns the existing session for an already linked study round.
  el('feedback-status').textContent='连接中断，正在重新连接本轮助手…';
  try{return await create();}
  catch(retryError){
   if(!(retryError instanceof TypeError)&&retryError.name!=='TimeoutError')throw retryError;
   throw Error('连接暂时中断，需求已保留。请点击“开始帮我找”继续。');
  }
 }
}
let changeId=0,switching=null,frameRequest=null;
function startChange(text){
 const generation=++changeId;
 switching={generation,version:latestState?.feedback_version||0,revision:latestState?.screenshot_revision,started:Date.now()};
 frameRequest?.abort();
 el('switch-title').textContent='正在发送新要求…';
 el('switch-request').textContent=text;
 el('switch-note').textContent='购物车里的商品已保留';
 el('switching').hidden=false;
}
function endChange(){
 switching=null;el('switching').hidden=true;
}
function changeProgress(s){
 if(!switching)return;
 const elapsed=Date.now()-switching.started;
 if(feedbackAccepted&&['closed','error','waiting_for_user','waiting_for_feedback','paused'].includes(s.status)&&!s.queued_feedback&&s.messages.length>pendingBaseCount){endChange();return;}
 if(elapsed>20000){endChange();return;}
 if(!feedbackAccepted)return;
 el('switch-title').textContent=s.queued_feedback?'已收到，正在停止上一次挑选…':'正在按新要求重新查找…';
}
el('chat-form').onsubmit=async e=>{e.preventDefault();const text=el('message').value.trim();if(el('send').disabled)return;if(!text){el('message').focus();return;}const isFeedback=!!run;if(isFeedback){startChange(text);feedbackPending=true;feedbackAccepted=false;pendingBaseCount=latestState?.messages?.length||0;renderActivity(latestState);}el('send').disabled=true;try{if(!run){const participant=await window.rsIdentity.ensure();run=await startSession(text,participant);sessionStorage.setItem('trialsh1_shopping_agent_session',JSON.stringify(run));sessionUI();}else {await api('/api/sessions/'+run.id+'/message',{method:'POST',signal:AbortSignal.timeout(15000),body:JSON.stringify({text})});feedbackAccepted=true;el('switch-title').textContent='已收到，正在切换搜索条件…';}if(el('message').value.trim()===text)el('message').value='';el('feedback-status').textContent='';await poll();}catch(e){endChange();feedbackPending=false;feedbackAccepted=false;renderActivity(latestState);
 if(!run){
  el('messages').firstElementChild.textContent='助手尚未连接。你可以保留下方需求，再试一次。';
  el('send').textContent='开始帮我找';
 }
 error(e);}finally{el('send').disabled=false;}};
el('review-need').onclick=()=>{
 const box=el('message');
 if(!box.value.trim()){box.value=recap(latestState);box.focus();box.setSelectionRange(box.value.length,box.value.length);return;}
 box.focus();
};
function renderActivity(s){
 const messages=s?.messages||[],last=messages[messages.length-1];
 if(feedbackPending&&feedbackAccepted&&messages.length>pendingBaseCount&&last?.role==='assistant'&&!s?.queued_feedback&&['waiting_for_feedback','waiting_for_user','paused','closed','error'].includes(s?.status)){feedbackPending=false;feedbackAccepted=false;}
 if(['closed','error'].includes(s?.status)){feedbackPending=false;feedbackAccepted=false;}
 const waiting=!!s?.queued_feedback||feedbackPending;
 const active=waiting||['queued','starting','running'].includes(s?.status);
 el('agent-activity').hidden=!active;
 if(!active)return;
 const count=(s?.cart||[]).length;
 el('agent-activity-text').textContent=s?.status==='queued'?'正在等待购物助手…':waiting&&s?.status!=='running'?'已收到，正在等待助手处理…':waiting?'正在按最新要求重新挑选…':count?'已加入 '+count+' 件，助手还在挑选…':(waiting||(s?.feedback_version||0)>1)?'正在根据你的要求调整商品…':'正在搜索和挑选商品…';
}

const statuses={queued:'正在等待空闲助手…',stopping:'正在结束，当前动作可能需要几秒钟收尾',starting:'正在启动浏览器…',running:'正在查看页面并决定下一步',waiting_for_user:'正在等你回答，再继续找',waiting_for_feedback:'已挑好候选，可以继续提要求',paused:'请补充要求，我会接着找',closed:'这次浏览已结束',error:'助手遇到问题，请稍后再试'};
let finishRequested=false,lastCartSignature='',lastToolView='';
function renderToolView(s){
 if(s.engine!=='catalog-tools'){el('tool-view').hidden=true;document.querySelector('.pointer-note').hidden=!s.has_screenshot;return;}
 document.querySelector('.pointer-note').hidden=true;
 document.querySelector('.footnote').textContent='商品价格统一为人民币参考价。';
 el('live-screen').hidden=true;
 if(!s.tool_view)return;
 el('screen-empty').hidden=true;el('tool-view').hidden=false;
 const view=s.tool_view,signature=JSON.stringify(view);if(signature===lastToolView)return;lastToolView=signature;
 el('tool-view-title').textContent=view.kind==='search_products'?'正在找：'+(view.query||'本场景商品'):'正在查看这些商品';
 el('tool-products').replaceChildren(...view.products.map(p=>{
  const card=document.createElement('article');card.className='tool-product';
  const image=document.createElement('img');image.src=p.image;image.alt='';
  const title=document.createElement('h3');title.textContent=p.title;
  const price=document.createElement('b');price.textContent='¥'+Number(p.price).toFixed(2);
  const rating=document.createElement('small');rating.textContent=p.rating?'★ '+p.rating+' · '+(p.rating_count||0)+' 条评分':'';
  card.append(image,title,price,rating);
  if(p.attributes){const specs=document.createElement('p');specs.textContent=Object.entries(p.attributes).slice(0,4).map(([k,v])=>k+'：'+(Array.isArray(v)?v.join(' / '):v)).join('；');card.append(specs);}
  return card;
 }));
 if(!view.products.length){const text=document.createElement('p');text.textContent='当前条件没有合适商品，助手正在为你调整。';el('tool-products').append(text);}
}

// Only inspect this run's participant messages. Never infer dislike from browsing.
function currentNeed(state){
 const fields={},excluded=new Map();
 for(const m of state.messages||[]){
  if(m.role!=='user')continue;
  for(const part of m.text.replace(/^【核对后重试】/,'').normalize('NFKC').split(/[，,。；;！!\n]/)){
   if(/预算不限|不限预算|不设上限|价格不是问题|不限制价格/.test(part))delete fields.cap;
   if(/只加一件|挑一件|只推荐一款|只选一件|只加1件/.test(part))fields.one=true;
   else if(/(?:加|挑|选|推荐)[两二三四五六七八九十2-9]/.test(part))fields.one=false;
   const kind=part.match(/马克杯|保温杯|瑜伽裤|猫爬架|猫抓板|晾衣架|晾晒架|托特包|双肩包|运动鞋|茶杯|水杯|背包|奶瓶|收纳箱|跑鞋|耳机|书架|餐椅|台灯/);
   if(kind&&!/不要|拒绝|别选/.test(part.slice(0,kind.index)))fields.category=kind[0];
   const style=part.match(/简约原木风|原木风|极简风|简约风|复古风|北欧风|可爱风/);
   if(style&&!/不要|拒绝|别选/.test(part))fields.style=style[0];
   const amount=part.match(/(?:预算[:：]?(?:改为|改成|降到|提高到|调到|为|是)?|最多|不超过|上限|控制在|改成|改为)\s*[¥￥]?(\d+(?:\.\d+)?)\s*(?:元|块|以内|以下|$)/)||part.match(/(\d+(?:\.\d+)?)\s*(?:元|块)\s*(?:以内|以下|之内)/);
   if(amount&&!/左右|至少|以上|起步|到\d+元以上/.test(part))fields.cap=Number(amount[1]);
   for(const hit of part.matchAll(/多件装|多条装|短裤|壁挂|猫砂盆|毛绒|塑料|卡通|花纹|图案|文字|印花|高腰|低腰|陶瓷|玻璃|不锈钢|木质|实木|帆布|纯棉|真皮|纯白色|[黑白红蓝绿粉灰紫黄]色/g)){
    const term=hit[0],prefix=part.slice(0,hit.index);
    const group=term.endsWith('色')?'color':term.endsWith('腰')?'waist':/陶瓷|玻璃|不锈钢|木质|实木|帆布|纯棉|真皮|塑料/.test(term)?'material':null;
    const neg=/(不要|不想要|排除|别选|拒绝|不带|不含|不能有|避免|无)(?:(?!改成|换成|改为|想要|改要).)*$/.test(prefix);
    if(neg){
     excluded.set(term,term);
     if(group&&fields[group]===term)delete fields[group];
    }else if(!/不限|随意|无所谓|都行/.test(part)){
     excluded.delete(term);
     if(group)fields[group]=term;
    }
   }
   if(/颜色不限|不限颜色/.test(part))delete fields.color;
   if(/材质不限|不限材质/.test(part))delete fields.material;
  }
 }
 return {...fields,exclude:[...excluded.keys()]};
}
function checkCandidate(p,need){
 const title=p.title.normalize('NFKC'),issues=[];
 if(need.cap!=null&&Number(p.price)>need.cap)issues.push('超出 '+need.cap+' 元');
 for(const term of need.exclude){
  const found=/^多[件条]装$/.test(term)?/(?:[2-9]|[1-9]\d+|两|二|三|四|五|六|七|八|九|十)\s*(?:件|条|双|个)\s*(?:装|套)/.test(title):title.includes(term)&&!['无','不含','不带','非','没有'].some(w=>title.includes(w+term));
  if(found)issues.push('请核对「不要'+term+'」');
 }
 for(const v of [need.category,need.color,need.material,need.waist,need.style]){
  if(v&&!title.includes(v))issues.push('标题未确认'+v);
 }
 return issues.join(' · ');
}
function lookupInterrupted(s){
 const steps=(s.timeline||[]).filter(e=>e.feedback_version===s.feedback_version&&e.type==='step_completed');
 const recent=steps.slice(-4);
 return recent.some(e=>e.results?.some(r=>/暂时不可用|无法继续搜索|请先回到商城商品列表|页面已清空/.test(r.error||r.long_term_memory||'')))&&!recent.some(e=>e.results?.some(r=>r.is_done&&r.success===true));
}
function recap(s){
 const need=currentNeed(s);
 const terms=[need.category,need.material,need.color,need.waist,need.style].filter(Boolean).join('，');
 if(!need.category)return '';
 return "【核对后重试】"+[terms,need.cap!=null?need.cap+'元以内':'',need.exclude.map(t=>'不要'+t).join('，'),need.one?'只加一件':'','请按以上要求重新搜索，条件不符不要加购，无法核实的先问我'].filter(Boolean).join('，')+'。';
}

function checkNote(p,s){
 const message=checkCandidate(p,currentNeed(s));
 if(!message)return null;
 const n=document.createElement('span');n.className='candidate-note';n.textContent=message;
 return n;
}
function renderLiveCart(s){
 const cart=s.cart||[],prior=new Set(s.prior_candidates||[]),signature=JSON.stringify([cart,[...prior].sort(),currentNeed(s)]);
 el('preview-cart').textContent=(s.cart||[]).length?'去购物车选一件':'查看空购物车';
 el('preview-cart').disabled=!run||!!s.choice||(!cart.length&&['queued','starting','stopping'].includes(s.status));
 if(signature===lastCartSignature)return;lastCartSignature=signature;
 el('live-cart-count').textContent=cart.length;
 const rows=cart.map(p=>{const row=document.createElement('button');row.className='live-cart-item';row.dataset.reviewItem=p.id;row.title=p.title;row.onclick=()=>cartDetails.open(p.id);row.setAttribute('aria-label','查看详情：'+p.title);const im=document.createElement('img');im.src=new URL(p.image,API+'/').href;im.alt='';const info=document.createElement('span'),title=document.createElement('strong'),price=document.createElement('b');title.textContent=p.title;price.textContent='¥'+Number(p.price).toFixed(2);const hint=document.createElement('small');hint.textContent=(prior.size?(prior.has(p.id)?'之前已加入 · ':'本次新加入 · '):'')+'查看详情 →';info.append(title,price);const note=checkNote(p,s);if(note)info.append(note);info.append(hint);row.append(im,info);return row;});
 if(!rows.length){const empty=document.createElement('p');empty.className='cart-empty';empty.textContent='助手挑好的商品会出现在这里';rows.push(empty);}
 el('live-cart-items').replaceChildren(...rows);cartDetails.observeCandidates?.(el('live-cart-items'),'assistant_cart_panel');el('live-cart-update').textContent='购物车已更新，'+cart.length+' 件商品';
 if(el('agent-cart').open)showCart();
}
el('preview-cart').onclick=()=>latestState?.cart?.length?showCart():el('finish-shopping').click();
let snapshotInFlight=false;
async function updateFallbackPreview(state){
 const revision=state.screenshot_revision||String(state.step)+state.status;
 if(previewLive||snapshotInFlight||!state.has_screenshot||revision===lastScreenshotRevision)return;
 if(switching&&(!feedbackAccepted||state.queued_feedback||state.feedback_version<=switching.version||revision===switching.revision))return;
 const id=run.id,generation=changeId;snapshotInFlight=true;
 frameRequest=new AbortController();
 try{
  const response=await api('/api/sessions/'+id+'/screenshot',{signal:AbortSignal.any?.([frameRequest.signal,AbortSignal.timeout(10000)])||AbortSignal.timeout(10000)});
  const blob=await response.blob();
  if(previewLive||run?.id!==id||generation!==changeId)return;
  if(latestBlob)URL.revokeObjectURL(latestBlob);
  latestBlob=URL.createObjectURL(blob);
  el('live-screen').src=latestBlob;el('live-screen').hidden=false;el('screen-empty').hidden=true;
  lastScreenshotRevision=revision;
  if(switching)endChange();
 }catch{ /* The next poll may retry a frame; shopping and feedback continue. */ }
 finally{snapshotInFlight=false;}
}
async function finishConfirmed(choice){
 if(finishing)return;
 finishing=true;confirmedChoice=true;latestState={...latestState,choice};
 previewSocket?.close();
 const panel=el('agent-return');panel.hidden=false;panel.replaceChildren();
 el('feedback-status').textContent='已确认选择，正在保存购物记录…';
 for(const id of ['message','send','finish-shopping','preview-cart'])el(id).disabled=true;
 for(const id of ['agent-choice','agent-cart'])if(el(id).open)el(id).close();
 try{
  await cartDetails.finish();
  el('feedback-status').textContent='选择已确认，正在同步记录。';
  await window.showRoundNext(panel,{run_id:run.id});
  el('feedback-status').textContent='选择已确认，请查看下一步。';
 }catch(e){
  finishing=false;el('feedback-status').textContent='商品选择已确认，购物记录尚待同步。';
  const retry=document.createElement('button');retry.type='button';retry.textContent='重试同步并继续';
  retry.onclick=()=>finishConfirmed(choice);panel.replaceChildren(retry);
 }
}
async function poll(){if(!run||polling||confirmedChoice)return;polling=true;const generation=changeId;try{const s=await(await api('/api/sessions/'+run.id,{signal:AbortSignal.timeout(9000)})).json();if(confirmedChoice||generation!==changeId)return;if(s.choice){await finishConfirmed(s.choice);return;}latestState=s;changeProgress(s);renderActivity(s);cartDetails.observeState(s);cartDetails.update();renderLiveCart(s);renderToolView(s);el('finish-shopping').disabled=!!s.choice||['queued','stopping','starting'].includes(s.status);el('status').textContent=s.engine==='catalog-tools'&&['starting','running'].includes(s.status)?'正在搜索和挑选商品…':s.status==='queued'?'正在等待空闲助手'+(s.queue_position?'，排在第 '+s.queue_position+' 位':''):(s.status==='waiting_for_feedback'&&!s.cart?.length?'这次还没有找到合适的商品，可以补充要求':statuses[s.status]||s.status);el('step').textContent='第 '+s.step+' 步';const interrupted=s.status==='waiting_for_feedback'&&lookupInterrupted(s)&&/没找到|没有新增|未能/.test(s.messages.at(-1)?.text||'');
 if(interrupted)el('status').textContent='本轮查找中断，可按原要求重试';
 else if(s.status==='waiting_for_feedback'&&s.cart?.length&&s.cart.every(p=>checkCandidate(p,currentNeed(s))))el('status').textContent='购物车里的商品还有条件需要核对';
 el('review-need').hidden=!(s.status==='waiting_for_feedback'&&recap(s)&&!s.queued_feedback);
 if(s.messages.length!==lastMessageCount){el('messages').replaceChildren(...s.messages.map(m=>{const d=document.createElement('div');d.className='message '+m.role;d.textContent=interrupted&&m===s.messages.at(-1)&&m.role==='assistant'?'查找时遇到问题，这轮没有新增商品。可以核对要求后重试，无需先放宽条件。':m.text.replace(/\*\*/g,'');return d;}));lastMessageCount=s.messages.length;el('messages').scrollTop=el('messages').scrollHeight;}
 el('feedback-status').textContent='';
 if(switching)el('status').textContent=el('switch-title').textContent;
 else if(s.queued_feedback)el('status').textContent='新要求已收到，正等待助手切换。';
 if(s.engine!=='catalog-tools')connectPreview();
 updateFallbackPreview(s);
 if(['closed','error'].includes(s.status)){el('send').disabled=!s.can_continue;if(s.can_continue)el('feedback-status').textContent='购物车已保留。补充要求后，助手会继续添加候选。';else if(!s.choice)el('feedback-status').textContent='本次查找已结束。你可以打开购物车确认选择，也可以返回首页查看以前的订单。';el('stop').textContent='已结束';el('stop').disabled=true;previewSocket?.close();}else{el('stop').disabled=false;el('stop').textContent='停止助手';}
 if(finishRequested&&['waiting_for_user','waiting_for_feedback','paused','closed','error'].includes(s.status)){finishRequested=false;showCart();}

 }catch(e){if(switching&&Date.now()-switching.started>15000)endChange();if(!confirmedChoice)error(e);}finally{polling=false;}}
for(const command of ['stop'])el(command).onclick=async()=>{if(command==='stop'&&el('stop').textContent==='开始新一轮'){sessionStorage.removeItem('trialsh1_shopping_agent_session');location.reload();return;}try{await api('/api/sessions/'+run.id+'/control/'+command,{method:'POST'});await poll();}catch(e){error(e);}};
el('export').onclick=async()=>{try{const data=await(await api('/api/sessions/'+run.id+'/export')).json();const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='shopping-agent-'+run.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){error(e);}};
const entryScene=new URLSearchParams(location.search).get('scene');if(entryScene)el('scene').value=entryScene;
if(window.rsStudyAssignment?.protocol==='shopping-sequential-v1'){
 const scene=window.rsStudyAssignment.context.confirmedNeed.lifeContext.id;
 el('scene').replaceChildren(new Option(window.rsStudyAssignment.context.confirmedNeed.lifeContext.label||window.studyScenes[scene]?.label||scene,scene,true,true));
 el('scene').disabled=true;
}
let need=null;try{need=JSON.parse(sessionStorage.getItem('rs_need_handoff_v1'));}catch{}
// The server's current study assignment is authoritative; a leftover draft in
// this tab must not replace the confirmed need for either shopping round.
if(window.rsStudyAssignment?.context?.confirmedNeed)need=window.rsStudyAssignment.context;
if(!run&&need?.confirmedNeed&&!el('message').value.trim()){
 const request=need.confirmedNeed.currentWords||{},note=need.confirmedNeed.finalNote||'';
 const text=[request.want,request.budget?'预算：'+request.budget:'',note?'补充要求：'+note:''].filter(x=>typeof x==='string'&&x.trim()).join('\n');
 if(text){el('message').value=text;el('messages').firstElementChild.textContent='已带入你填写的购买需求，可以直接发送，也可以修改。';}
}
// The participant explicitly delegated this item on the task form.
const assignment=window.rsStudyAssignment;
if(assignment?.arm==='agent_browser'){
 const launch=JSON.stringify([window.rsIdentity.get()?.participant_id,assignment.assigned_at,assignment.round_index]);
 if(sessionStorage.getItem('rs_launch_agent')===launch){
  sessionStorage.removeItem('rs_launch_agent');
  if(!run&&el('message').value.trim()){
   if(el('message').value.trim().length===1)el('message').value='我想买'+el('message').value.trim();
   el('messages').firstElementChild.textContent='正在按你的需求查找商品。';
   el('chat-form').requestSubmit();
  }
 }
}
el('finish-shopping').onclick=async()=>{try{if(latestState?.cart?.length){showCart();return;}if(!['waiting_for_user','waiting_for_feedback','paused','closed','error'].includes(latestState?.status)){finishRequested=true;await api('/api/sessions/'+run.id+'/control/pause',{method:'POST'});el('feedback-status').textContent='正在整理购物车，当前动作完成后自动打开。';return;}showCart();}catch(e){error(e);}};
function showCart(){
 if(!el('agent-cart').open)cartDetails.record('cart_open',{item_ids:(latestState?.cart||[]).map(p=>p.id),surface:'assistant_cart'});
 el('agent-cart-items').replaceChildren(...(latestState?.cart||[]).map(p=>{
  const row=document.createElement('div');row.className='cart-row';row.dataset.reviewItem=p.id;
  const photo=document.createElement('button');photo.className='cart-photo';photo.setAttribute('aria-label','查看详情：'+p.title);
  const im=document.createElement('img');im.src=new URL(p.image,API+'/').href;im.alt='';photo.append(im);photo.onclick=()=>cartDetails.open(p.id,true);
  const info=document.createElement('div');const title=document.createElement('button');title.className='cart-title';title.textContent=p.title;title.onclick=()=>cartDetails.open(p.id,true);
  const price=document.createElement('b');price.textContent='¥'+Number(p.price).toFixed(2);
  const actions=document.createElement('div');actions.className='cart-item-actions';
  const details=document.createElement('button');details.textContent='查看详情';details.onclick=()=>cartDetails.open(p.id,true);
  const choose=document.createElement('button');choose.textContent='最终选这件';choose.onclick=()=>confirmFinal(p.id,p.title);
  actions.append(details,choose);info.append(title,price);const note=checkNote(p,latestState);if(note)info.append(note);info.append(actions);row.append(photo,info);return row;
 }));
 if(!latestState?.cart?.length)el('agent-cart-items').textContent='购物车还是空的。可以让助手把合适的候选加入购物车。';
 if(!el('agent-cart').open)el('agent-cart').showModal();
 cartDetails.observeCandidates?.(el('agent-cart-items'),'assistant_cart_dialog');
}
let pendingFinal=null, savingFinal=false;
function confirmFinal(id,title){pendingFinal={id,title};el('cancel-final').textContent=cartDetails.isOpen()?'返回商品详情':'返回购物车';el('agent-choice-title').textContent=title||'这次没有合适的商品';const product=latestState?.cart?.find(p=>p.id===id);
 const warning=product&&checkCandidate(product,currentNeed(latestState));
 el('agent-choice-prompt').textContent=warning?warning+'。仍要选择这件吗？':id?'确定选这件并结束助手的本次查找？':'确定结束本轮，不选商品？';el('final-error').textContent='';el('agent-choice').showModal();}
el('cancel-final').onclick=()=>{if(!savingFinal)el('agent-choice').close();};
el('agent-choice').addEventListener('cancel',e=>{if(savingFinal)e.preventDefault();});
el('confirm-final').onclick=async()=>{
 if(!pendingFinal||savingFinal||confirmedChoice)return;
 savingFinal=true;el('confirm-final').disabled=true;el('final-error').textContent='正在确认商品…';
 try{
  await cartDetails.flush();
  const path='/api/sessions/'+run.id;
  const payload={method:'POST',body:JSON.stringify({item_id:pendingFinal.id})};
  let response;
  try { response=await api(path+'/selection',payload); }
  catch(e){
   // An already-running server may still finish its current action before committing.
   if(!e.message.includes('请先暂停助手'))throw e;
   el('final-error').textContent='正在保存你的选择…';
   let pauseSent=false;
   const deadline=Date.now()+120000;
   while(Date.now()<deadline){
    const state=await(await api(path)).json();
    if(state.choice){await finishConfirmed(state.choice);return;}
    if(!state.queued_feedback){
     if(['waiting_for_user','waiting_for_feedback','paused','closed','error'].includes(state.status)){
      response=await api(path+'/selection',payload);break;
     }
     if(!pauseSent){await api(path+'/control/pause',{method:'POST'});pauseSent=true;}
    }
    await new Promise(resolve=>setTimeout(resolve,750));
   }
   if(!response)throw Error('助手还在结束当前操作，请重试确认。');
  }
  await finishConfirmed(await response.json());
 }catch(e){
  if(!confirmedChoice)el('final-error').textContent='暂未收到确认，请再试一次。'+e.message;
 }finally{savingFinal=false;el('confirm-final').disabled=confirmedChoice;}
};
el('close-cart').onclick=()=>el('agent-cart').close();el('agent-cart').addEventListener('close',async()=>{if(!confirmedChoice&&!savingFinal&&latestState?.status==='paused'){try{await api('/api/sessions/'+run.id+'/control/resume',{method:'POST'});}catch(e){error(e);}}});el('final-none').onclick=()=>confirmFinal(null);
if(run){sessionUI();poll();}setInterval(poll,1000);

})();
