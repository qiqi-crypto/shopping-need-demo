(()=>{
 const $=id=>document.getElementById(id),status=$('status');
 const params=new URLSearchParams(location.search);
 const identity=window.rsIdentity;
 const nameField=$('return-username');
 function nameError(message){
  $('username-error').textContent=message;$('username-error').hidden=!message;
  nameField.setAttribute('aria-invalid',String(!!message));
  if(message){status.textContent=message;nameField.focus();}
 }
 nameField.addEventListener('input',()=>{if(!$('username-error').hidden){nameError('');status.textContent='';}});
 function checkName(value){
  const normalized=value.normalize('NFKC').trim().toLowerCase();
  if(normalized.includes('@')){
   return /^[a-z0-9_+.%'-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(normalized)&&!normalized.includes('..')&&!normalized.includes('.@')&&!/^[.+=-]/.test(normalized)?'':'请填写完整邮箱，例如 name@example.com。';
  }
  return /^[\p{L}\p{N}_.-]{2,40}$/u.test(normalized)?'':'请填写 2–40 个字的用户名，可用中文、字母、数字、下划线、短横线或点号。';
 }
 const draftKey='rs_plan_draft_v1';
 let state=null,mode=null,initial=null,requestId=null,draft=null,submitting=false,readVersion=0,seenOwner=identity.get()?.participant_id;
 try{
  const stored=JSON.parse(sessionStorage.getItem(draftKey));
  if(stored?.id&&stored.id===params.get('entry'))draft=stored;
 }catch{}
 try{initial=JSON.parse(sessionStorage.getItem('rs_need_handoff_v1')||'null');}catch{}
 const money=n=>new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(n);
 function setBusy(button,busy){button.disabled=busy;}
 function error(e){status.textContent=e?.message||'暂时无法连接，请重试。';}
 function modeButton(value){mode=value;$('start-task').textContent=value==='agent_browser'?'委托助手，开始查找':value==='self_browser'?'进入商城，自己搜索':'开始挑选这件商品';for(const [id,v] of [['self','self_browser'],['agent','agent_browser']])$(id).setAttribute('aria-pressed',String(v===mode));}
 $('self').onclick=()=>modeButton('self_browser');$('agent').onclick=()=>modeButton('agent_browser');
 function canStart(){
  if(draft)return !draft.owner||draft.owner===identity.get()?.participant_id;
  return params.get('v')==='month1'&&!initial?.sequential&&!!window.studyScenes[initial?.confirmedNeed?.lifeContext?.id];
 }
 window.addEventListener('rs-identity-changed',()=>{
  const owner=identity.get()?.participant_id;
  if(seenOwner&&seenOwner!==owner){location.replace('index.html');return;}
  seenOwner=owner;if(!submitting)restore();
 });
 function showScene(context,tasks=[]){
  const scene=window.studyScenes[context?.confirmedNeed?.lifeContext?.id];
  $('plan-title').textContent=scene?scene.label+'购物计划':'我的购物计划';
  $('plan-situation').textContent=scene?.situation||'';
  const completed=tasks.filter(task=>task.completed_at).map(task=>String(task.need||'').replace(/\s/g,''));
  const suggestions=(scene?.needSuggestions||[]).filter(label=>!completed.some(need=>need.includes(label) || (label==='跑步腰包'&&need.includes('腰包')))).slice(0,12);
  $('need-examples').hidden=!suggestions.length;
  const field=$('need');
  $('need-options').replaceChildren(...suggestions.map(label=>{
   const button=document.createElement('button');
   button.type='button';button.id='need-example-'+context.confirmedNeed.lifeContext.id+'-'+label;
   button.textContent=label;
   button.onclick=()=>{
    const text=field.value.trim();
    const previous=suggestions.find(item=>text===item||text.startsWith(item+'，'));
    const detail=previous?text.slice(previous.length).replace(/^，/,''):text;
    const value=detail?label+'，'+detail:label;
    if(value.length>field.maxLength){field.focus();return;}
    field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));
    field.focus();field.setSelectionRange(value.length,value.length);
   };
   return button;
  }));
 }
 showScene(initial);
 function goActive(a,startAgent=false){
  if(startAgent&&a.arm==='agent_browser')sessionStorage.setItem('rs_launch_agent',JSON.stringify([identity.get().participant_id,a.assigned_at,a.round_index]));
  if(a.context)sessionStorage.setItem('rs_need_handoff_v1',JSON.stringify(a.context));
  sessionStorage.setItem('rs_study_entry',JSON.stringify(a));
  location.replace((a.arm==='agent_browser'?'agent.html':'catalog.html')+'?scene='+encodeURIComponent(a.context?.confirmedNeed?.lifeContext?.id||'baby'));
 }
 function localTime(iso){return new Date(iso).toLocaleString('zh-CN',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'});}
 async function showReceipt(a){
  const panel=$('wave-receipt');panel.hidden=true;$('retry-wave').hidden=true;
  if(!['waiting','due','finished'].includes(a.visit?.phase))return;
  const receipt=await identity.request('/api/participant/sequential/visit-code',{study_id:a.assigned_at,first_round:a.visit.first_round,last_round:a.task_count});
  if(state!==a)return;
  $('wave-code').value=receipt.code;
  $('copy-wave-status').textContent='';panel.hidden=false;
 }
 $('copy-wave').onclick=async()=>{
  const field=$('wave-code');
  try{await navigator.clipboard.writeText(field.value);$('copy-wave-status').textContent='已复制，请填回本期问卷。';}
  catch{field.focus();field.select();$('copy-wave-status').textContent='请复制选中的完成码。';}
 };
 function showVisit(a){
  const loadReceipt=()=>showReceipt(a).catch(e=>{if(state===a){error(e);$('retry-wave').hidden=false;}});
  $('retry-wave').onclick=loadReceipt;loadReceipt();
  const v=a.visit,card=$('visit-card');
  if(!card)return;
  card.hidden=!v||!a.task_count||v.phase==='finished';
  if(card.hidden)return;
  const waiting=v.phase==='waiting',due=v.phase==='due';
  $('visit-heading').textContent=waiting?'本次访问已结束':due?'可以开始下一次购物了':'本次已完成 '+v.count+' 个需求';
  $('visit-window').textContent=waiting?'请在 '+localTime(v.opens_at)+' 至 '+localTime(v.target_by)+' 回来继续。请把本次完成码填回当期见数问卷。换设备时，用商城用户名和回访码找回订单。逾期也可以继续。':
    due?'打开下方表单写下新需求。本次最多完成 '+Math.min(3,8-a.task_count)+' 个，沿用上次的剩余预算。':'可以点「今天先到这里」保存进度，也可以继续完成最多 '+Math.min(3-v.count,8-a.task_count)+' 个需求。';
  $('end-visit').hidden=v.phase!=='open';
  if(waiting)$('task-form').hidden=true;
 }
 if($('show-settings'))$('show-settings').onclick=()=>$('identity-connect').click();
 if($('end-visit'))$('end-visit').onclick=async()=>{
  $('end-visit').disabled=true;
  try{render(await identity.request('/api/participant/sequential/end-visit',{study_id:state.assigned_at,first_round:state.visit.first_round,last_round:state.task_count}));}
  catch(e){error(e);}finally{$('end-visit').disabled=false;}
 };
 if($('signup-opt-in'))$('return-username').addEventListener('input',()=>{
  const email=$('return-username').value.includes('@');
  $('signup-reminders').hidden=!email;
  if(!email)$('signup-opt-in').checked=false;
 });
 window.addEventListener('pageshow',e=>{if(e.persisted&&!submitting)restore();});
 window.addEventListener('focus',()=>{if(state?.visit?.phase==='waiting'&&!submitting)restore();});
 function render(a){
  $('draft-total-budget')?.labels[0]?.remove();$('draft-total-budget')?.remove();
  status.textContent='';state=a;showScene(a.context,a.tasks);if(a.completed){location.replace('completed.html?v=20261126-balanced1');return;}
  if(a.arm){goActive(a);return;}
  $('dashboard').hidden=false;
  $('new-account').hidden=true;$('home-link').hidden=true;
  $('task-title').textContent='第 '+(a.task_count+1)+' 件想买什么？';
  $('budget-summary').hidden=!a.task_count;
  $('history-box').hidden=!a.task_count;$('finish-box').hidden=!a.task_count;
  $('budget-total').textContent=money(a.budget);$('budget-spent').textContent=a.remaining===null?'部分价格待确认':money(a.spent||0);
  $('budget-remaining').textContent=a.remaining===null?'部分价格待确认':money(a.remaining);
  $('task-count').textContent='（'+a.task_count+' / 8）';
  if(!window.rsOrders.render($('tasks'),a.tasks||[],a.budget))$('tasks').textContent='还没有完成购物需求。';
  const balanced=a.allocation_rule==='balanced8_v1',counts=a.mode_counts||{},self=counts.self_browser||0,agent=counts.agent_browser||0;
  $('mode-hint').textContent=balanced?'本件开始后，完成当前需求才能为下一件重新选择方式。某种方式使用 5 次后，请使用另一种方式完成余下需求。':'本件开始后，完成当前需求才能为下一件重新选择方式。';
  $('mode-counts').textContent=balanced?'自己搜索 '+self+' 次 · 购物助手 '+agent+' 次；两种方式各至少 3 次。':'你之前开始的体验仍按原规则进行：完成 5 至 8 个需求。';
  $('self').disabled=balanced&&self>=5;$('agent').disabled=balanced&&agent>=5;
  if((mode==='self_browser'&&$('self').disabled)||(mode==='agent_browser'&&$('agent').disabled))modeButton(null);
  $('task-form').hidden=a.task_count>=8;$('finish').disabled=balanced?(a.task_count!==8||self<3||agent<3):a.task_count<5;
  if(balanced){
   if(a.task_count>=8)$('finish-hint').textContent='已完成 8 个需求，请结束体验并领取参与码。';
   else $('finish-hint').textContent='还需完成 '+(8-a.task_count)+' 个不同需求；自己搜索还需至少 '+Math.max(0,3-self)+' 次，购物助手还需至少 '+Math.max(0,3-agent)+' 次。'+(self>=5?' 自己搜索已用满 5 次，接下来请选择购物助手。':agent>=5?' 购物助手已用满 5 次，接下来请选择自己搜索。':'');
  }else if(a.task_count>=8)$('finish-hint').textContent='已完成 8 个需求，请结束体验并领取参与码。';
  else if(a.task_count>=5)$('finish-hint').textContent='你可以结束体验，也可以继续添加需求，最多 8 个。';
  else $('finish-hint').textContent='还需完成 '+(5-a.task_count)+' 个需求，之后可以结束体验；最多可完成 8 个。';
  showVisit(a);
  if(!a.task_count&&a.context?.confirmedNeed?.currentWords){$('need').value=a.context.confirmedNeed.currentWords.want||'';$('item-budget').value=a.context.confirmedNeed.currentWords.budget||'';}
 }
 function renderFirst(){
  if(!canStart()){
   status.textContent='请先选择购物场景并填写购买记录。';$('home-link').hidden=false;
   return;
  }
  const scene=draft?.history.context||initial.confirmedNeed.lifeContext;
  showScene({confirmedNeed:{lifeContext:scene}});
  $('dashboard').hidden=false;$('new-account').hidden=!!identity.get()?.username;
  $('budget-summary').hidden=true;$('history-box').hidden=true;$('finish-box').hidden=true;
  $('task-title').textContent=window.studyScenes[scene.id].firstNeed;
  // Drafts from the previous entry page have shopping history but no chosen budget.
  if(!(draft?.totalBudget>=2000)&&!$('draft-total-budget')){
   const label=document.createElement('label');
   label.htmlFor='draft-total-budget';label.textContent='这 8 个需求合计的模拟总预算（至少 2,000 元）';
   const input=document.createElement('input');
   Object.assign(input,{id:'draft-total-budget',type:'number',inputMode:'decimal',min:'2000',max:'10000000',step:'0.01',required:true});
   $('task-title').after(label,input);
  }
  const previous=draft?draft.answers:initial.confirmedNeed.currentWords;
  $('need').value=previous?.want||'';$('item-budget').value=previous?.budget||'';
  if(previous?.mode)modeButton(previous.mode);
 }
 async function restore(){
  const version=++readVersion;$('retry').hidden=true;$('home-link').hidden=true;$('resume-old').hidden=true;
  $('dashboard').hidden=true;status.textContent='';
  if(!identity.get()){renderFirst();return;}
  try{
   const a=await identity.request('/api/participant/study');
   if(version!==readVersion||submitting)return;
   const samePlan=draft?a.context?.entryId===draft.id:a.context?.confirmedNeed?.confirmedAt===initial?.confirmedNeed?.confirmedAt;
   if(a.completed&&canStart()&&!samePlan){renderFirst();return;}
   if(a.protocol==='shopping-sequential-v1'){render(a);return;}
   if(a.completed){location.replace('completed.html');return;}
   status.textContent='你还有一次购物体验待完成。';$('resume-old').hidden=false;$('resume-old').onclick=()=>goActive(a);
  }catch(e){
   if(version!==readVersion||submitting)return;
   if(e.status===404){renderFirst();return;}
   error(e);$('retry').hidden=false;
  }
 }
 $('retry').onclick=restore;
 function firstContext(want,budget){
  if(!draft){
   const confirmedNeed={...initial.confirmedNeed,lifeContext:{...initial.confirmedNeed.lifeContext,design:'month-scenes-v3'},
    currentWords:{...initial.confirmedNeed.currentWords,want,budget}};
   return {...initial,confirmedNeed,totalBudgetSource:'participant'};
  }
  const history=draft.history;
  const source={method:history.method,screenshotCount:0,transcriptionStatus:'not_required'};
  const words={want,budget,reason:'',timing:null,stage:null,withoutStudy:null};
  return {entryId:draft.id,totalBudgetSource:'participant',reportedHistory:history.items,reportedHistorySource:source,feedbacks:[],notVerifiedSourceLabel:true,
   confirmedNeed:{lifeContext:{...history.context,design:'month-scenes-v3'},reportedHistory:history.items,reportedHistorySource:source,historyStatus:'provided',
    historyBeforeCurrentNeed:history,initialBeforeAttributeGuidance:{...words,capturedAt:draft.confirmedAt},currentWords:words,
    confirmedAt:draft.confirmedAt,finalNote:''}};
 }
 async function createPlan(want,budget,username,totalBudget){
  await identity.ensure();
  if(!canStart())throw Error('个人记录已改变，请返回首页重新进入。');
  if(draft){
   draft.owner=identity.get().participant_id;draft.totalBudget=totalBudget;draft.answers={want,budget,mode};draft.confirmedAt=draft.confirmedAt||new Date().toISOString();
   sessionStorage.setItem(draftKey,JSON.stringify(draft));
  }
  if(!identity.get().username){
   let account;
   try{account=await identity.request('/api/participant/username',{username,reminder_opt_in:!!$('signup-opt-in')?.checked});}
   catch(e){if(e.status===409||e.status===422)e.field='username';throw e;}
   identity.remember({...identity.get(),username:account.username});
  }
  await window.rsLinkVisit?.();
  const context=await window.purchaseHistory.submit(firstContext(want,budget));
  const plan=await identity.request('/api/participant/sequential/start',{context,budget:totalBudget});
  // Another tab may already have started a different visit. Resume that visit
  // without submitting this form's item to it.
  if(plan.arm||plan.task_count||plan.context?.confirmedNeed?.confirmedAt!==context.confirmedNeed.confirmedAt){render(plan);return false;}
  state=plan;sessionStorage.removeItem('rs_restart_completed_study');
  return true;
 }
 $('task-form').onsubmit=async e=>{
  e.preventDefault();if(submitting)return;
  status.textContent='';const need=$('need').value.trim(),budget=$('item-budget').value.trim(),username=$('return-username').value.trim();
  if(!state&&!identity.get()?.username){const message=checkName(username);if(message){nameError(message);return;}}
  if(!need){status.textContent='请先填写这次想买什么。';return;}
  if(!mode){status.textContent='请选择自己搜索或让购物助手帮忙。';return;}
  const totalBudget=$('draft-total-budget')?.valueAsNumber??draft?.totalBudget;
  if(!state&&(!Number.isFinite(totalBudget)||totalBudget<2000||totalBudget>10000000)){
   status.textContent='请输入至少 2,000 元的整项计划总预算。';return;
  }
  submitting=true;
  const form=e.currentTarget;
  form.inert=true;form.setAttribute('aria-busy','true');
  status.textContent='正在保存需求并进入购物…';
  requestId=requestId||crypto.randomUUID();setBusy($('start-task'),true);
  try{
   if(!state&&!await createPlan(need,budget,username,totalBudget))return;
   const a=await identity.request('/api/participant/sequential/task',{request_id:requestId,need,item_budget:budget,arm:mode});
   if(draft&&JSON.parse(sessionStorage.getItem(draftKey)||'null')?.id===draft.id)sessionStorage.removeItem(draftKey);
   requestId=null;if(a.arm)goActive(a,true);else render(a);
  }catch(e){form.inert=false;if(e.field==='username')nameError(e.message==='服务器暂时不可用'?'请检查回访邮箱或用户名后重试。':e.message);else error(e);}finally{form.inert=false;form.removeAttribute('aria-busy');submitting=false;setBusy($('start-task'),false);}
 };
 $('finish').onclick=async()=>{status.textContent='';setBusy($('finish'),true);try{const a=await window.rsIdentity.request('/api/participant/sequential/finish',{});if(a.completed)location.href='completed.html?v=20261126-balanced1';}catch(e){error(e);setBusy($('finish'),false);}};
 restore();
})();
