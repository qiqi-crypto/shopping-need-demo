'use strict';
(()=>{
const $=x=>document.getElementById(x);
const testParams=new URLSearchParams(location.search);
const credamoRound=testParams.get('credamo_round')==='1'?1:testParams.get('credamo_round')==='2'?2:0;
const engineeringTest=testParams.get('engineering_test')==='1';
const K=credamoRound
 ? 'preference_topics_credamo_v1'+(engineeringTest?'_test':'')
 : 'preference_topics_v1';let state;try{state=JSON.parse(sessionStorage.getItem(K))}catch{};
if(!state||state.version!==1)state={version:1,study:'information_search',participant_id:crypto.randomUUID(),phase:'setup',round:0,order:crypto.getRandomValues(new Uint8Array(1))[0]%2?['human','ai']:['ai','human'],answers:{},comparison:null};
if(state.phase!=='setup' && state.phase!=='done' && state.mode!=='qovia'){state.phase='setup';state.round=0;}
if(engineeringTest&&state.phase==='setup'&&testParams.get('test_order')==='human_first')state.order=['human','ai'];
const recorder=window.createStudyRecorder({experiment:'topics',participantId:state.participant_id,engineeringTest:new URLSearchParams(location.search).get('engineering_test')==='1',apiBase:window.PREFERENCE_API_BASE,getContext:()=>({phase:state.phase,round:state.phase==='setup'?0:Math.min(2,state.round+1),mode:state.order[state.round],snapshot_digest:state.snapshot_digest})});
const save=()=>sessionStorage.setItem(K,JSON.stringify(state));const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const base=window.PREFERENCE_API_BASE,qoviaBase=window.QOVIA_API_BASE||base;let busy=false;
function msg(s){$('message').textContent=s||''}function fmt(t){if(!t)return '';try{return new Date(t).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}catch{return ''}}
async function req(path,options={}){if(!base)throw Error('信息搜索服务尚未配置，请稍后再试。');let r;const target=path.startsWith('/api/topics/qovia/')?(state.phase==='setup'?qoviaBase:(state.qovia_endpoint||base)):base;try{r=await fetch(target+path,{...options,headers:{'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout((path==='/api/topics/summary'||path==='/api/topics/qovia/summary')?240000:path.startsWith('/api/topics/search')?80000:45000)})}catch{throw Error('暂时连接不上信息搜索服务，请稍后重试。')}let d;try{d=await r.json()}catch{throw Error('服务返回的数据无法读取。')}if(!r.ok){const e=Error(typeof d.detail==='string'?d.detail:'搜索服务暂时不可用，请稍后重试。');e.status=r.status;throw e}return d}
function post(path,data){return req(path,{method:'POST',body:JSON.stringify(data)})}
function buttons(id,handler){$(id).addEventListener('click',handler)}
const methodName=arm=>arm==='human'?'自己搜索':'AI 辅助搜索';
function sourceCard(x,number){return `<article class="source" ${number?`id="topic-source-${number}"`:''} data-record-post="${esc(x.id||'')}"><h3>${esc(x.author||'公开帖子')} ${x.published_at?' · '+esc(fmt(x.published_at)):''}</h3><p>${esc(x.text)}</p></article>`}
function sourceDescription(){return state.snapshot_digest?`资料采集于 ${fmt(state.snapshot_at)}（北京时间），${state.page_count?state.page_count+' 次拉取，':''}去重后 ${state.items.length} 条`:`本批资料共 ${state.items.length} 条`}
const scales=[['fit','这种方式多大程度上帮助你了解想知道的内容？','完全没有','非常有帮助'],['ease','你觉得这种方式使用起来有多省力？','非常费力','非常省力'],['satisfaction','你对这次查找体验满意吗？','非常不满意','非常满意']];
const roundQuestions=[
 ['express','这一轮，我把自己想了解的问题表达清楚了。'],
 ['adjust','这一轮，我能按自己的想法补充或调整搜索内容。'],
 ['organize','这一轮，搜索方式帮助我整理了需要的信息。'],
 ['effort','这一轮，我需要自己花很多精力筛选和整理信息。'],
 ['answer','这一轮找到的信息回答了我事先写下的问题。'],
 ['focus','这一轮找到的信息符合我想了解的重点。'],
 ['satisfaction','总体来说，我对这一轮的搜索体验感到满意。'],
 ['reuse','以后遇到类似问题时，我愿意再次使用这一轮的搜索方式。']
];
const agreementChoices=[['1','1 非常不同意'],['2','2 不同意'],['3','3 既不同意也不反对'],['4','4 同意'],['5','5 非常同意'],['unable','无法判断']];
function evaluation(){
 if(state.instrument_version!=='credamo-round-v1')return evaluationLegacy();
 let arm=state.order[state.round];$('phase-label').textContent='本轮体验';
 $('app').innerHTML=`<h1>这一轮体验怎么样？</h1><p>请根据刚才${arm==='human'?'自己查找':'使用 AI'}的体验作答。</p><form id="eval">${roundQuestions.map(([id,q])=>`<fieldset><legend>${esc(q)}</legend><div class="agreement">${agreementChoices.map(([v,t])=>`<label><input type="radio" name="${id}" value="${v}" required> ${esc(t)}</label>`).join('')}</div></fieldset>`).join('')}<div class="actions"><button type="submit" class="primary">${state.round===0?'进入下一轮':'比较两种方式'}</button></div></form>`;
 $('eval').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);state.answers[arm]=Object.fromEntries(roundQuestions.map(([id])=>[id,f.get(id)==='unable'?'unable':Number(f.get(id))]));if(state.round===0){state.round=1;state.phase='round'}else state.phase='comparison';save();render()};
}
function evaluationLegacy(){let arm=state.order[state.round];$('phase-label').textContent='本轮体验';$('app').innerHTML=`<h1>这一轮体验怎么样？</h1><p>请根据刚才${arm==='human'?'自己查找':'使用 AI'}的体验作答。</p><form id="eval">${scales.map(([id,q,l,r])=>`<fieldset><legend>${q}</legend><div class="scale">${[1,2,3,4,5].map(v=>`<label><input type="radio" name="${id}" value="${v}" required>${v}</label>`).join('')}</div><div class="help">1：${l}　　5：${r}</div></fieldset>`).join('')}<div class="actions"><button type="submit" class="primary">${state.round===0?'进入下一轮':'比较两种方式'}</button></div></form>`;$('eval').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);state.answers[arm]=Object.fromEntries(scales.map(([id])=>[id,Number(f.get(id))]));if(state.round===0){state.round=1;state.phase='round'}else state.phase='comparison';save();render()}}
function comparison(){ $('phase-label').textContent='比较两种方式';$('progress').textContent='4 / 4';$('app').innerHTML=`<h1>你更喜欢哪一种？</h1><p>两轮都围绕“${esc(state.question)}”。</p><form id="compare">${[['preferred','总体来说，你更喜欢哪一种？'],['fit','哪一种更符合你的需求？'],['ease','哪一种让你觉得更省力？']].map(([n,q])=>`<fieldset><legend>${q}</legend><div class="scale">${[['human','自己查找'],['ai','AI 帮助'],['same','差不多']].map(([v,t])=>`<label><input type="radio" name="${n}" value="${v}" required>${t}</label>`).join('')}</div></fieldset>`).join('')}<label for="reason">还有什么想说的？（可选）</label><textarea id="reason" maxlength="500"></textarea><div class="actions"><button class="primary" type="submit">提交</button></div></form>`;$('compare').onsubmit=async e=>{e.preventDefault();if(busy)return;let f=new FormData(e.target);state.comparison={preferred:f.get('preferred'),fit:f.get('fit'),ease:f.get('ease'),reason:$('reason').value.trim()};state.completed_at=state.completed_at||new Date().toISOString();save();busy=true;let btn=e.target.querySelector('button');btn.disabled=true;msg('正在保存…');try{await recorder.flush();let submission=await post('/api/preference/results',{schema:'preference-study-v1',study:state.study,engineering_test:new URLSearchParams(location.search).get('engineering_test')==='1',participant_id:state.participant_id,instrument_version:state.instrument_version||'legacy',topic:state.topic,question:state.question,snapshot_id:state.snapshot_id,snapshot_at:state.snapshot_at,snapshot_digest:state.snapshot_digest||null,source_pages:state.page_count||null,order:state.order,round_answers:state.answers,comparison:state.comparison,ai_answer_mode:state.ai?.answer_mode||'unknown',ai_selected_count:state.ai?.retrieved_count??null,ai_model_context_count:state.ai?.model_context_count??null,completed_at:state.completed_at});if(!/^W[0-9A-F]{32}$/.test(submission.completion_code||''))throw Error('完成码暂未生成，请重试');state.receipt=submission.completion_code;state.phase='done';save();msg('');render()}catch(err){msg('未提交成功：'+err.message+' 你的回答仍保存在当前浏览器，可重试。')}finally{busy=false;btn.disabled=false}}}
// The following experiment-only adapter is enabled only in this isolated copy.
let qoviaPage=1,qoviaQuery='',qoviaBusy=false;
const commonQuestions=[
 '这件事发生了什么？',
 '大家对这件事有什么看法？',
 '巴基斯坦航天员的任务是什么？'
];
const normalizeQuestion=question=>String(question??'').normalize('NFKC').trim().replace(/\s+/g,' ').replace(/[\s?？!！。．.]+$/,'');
const isCommonQuestion=question=>commonQuestions.some(preset=>normalizeQuestion(preset)===normalizeQuestion(question));
function setup(){
 $('phase-label').textContent='确定话题';$('progress').textContent='1 / 4';
 $('app').innerHTML=`<h1>你想了解什么？</h1><p>两轮使用同一批已保存的历史资料。你的操作和选择会保存用于研究。</p><div class="banner"><strong>神舟二十四号发射与中国空间站首位外籍航天员</strong></div><input id="topic" type="hidden" value="神舟二十四号发射与中国空间站首位外籍航天员"><label for="question">你具体想知道什么？</label><textarea id="question" maxlength="300" placeholder="例如：这件事发生了什么？有哪些不同的说法？">${esc(state.question||'')}</textarea><p class="help">也可以选择一个想了解的问题</p><div class="topics" id="common-questions">${commonQuestions.map(question=>`<button type="button" class="topic" data-question="${esc(question)}">${esc(question)}</button>`).join('')}</div><div class="actions"><button id="begin" class="primary">开始查找</button></div>`;
 $('common-questions').addEventListener('click',event=>{const option=event.target.closest('[data-question]');if(option)$('question').value=option.dataset.question});
 buttons('begin',begin);
}

async function begin(){
 if(busy)return;
 const question=$('question').value.trim();
 if(!question){msg('请填写想了解的问题。');return}
 busy=true;$('begin').disabled=true;msg('正在准备资料，请稍候…');
 try{
  const d=await req('/api/topics/qovia/manifest?topic_version=shenzhou24');
  if(!/^[a-f0-9]{64}$/.test(d.revision)||!Number.isInteger(d.total)||d.total<1||d.topic!=='神舟二十四号发射与中国空间站首位外籍航天员')throw Error('新话题资料尚未准备好，请稍后重试。');
  Object.assign(state,{instrument_version:credamoRound?'credamo-survey-v1':'credamo-round-v1',mode:'qovia',qovia_endpoint:qoviaBase,topic:d.topic,question,snapshot_id:'qovia:'+d.revision,snapshot_digest:d.revision,snapshot_at:null,page_count:null,corpus_total:d.total,items:[],ai:null,ai_job:null,phase:'round',round:0});
  recorder.checkpoint({action:'start',topic:state.topic,question:state.question,order:state.order,corpus_revision:state.snapshot_digest});save();msg('');render();
 }catch(e){msg(e.message)}finally{busy=false;if($('begin'))$('begin').disabled=false}
}
function qoviaCard(x){return sourceCard({...x,author:'',truncated:x.completeness==='provider_truncated',text_completeness:x.completeness==='provider_truncated'?'partial':x.completeness})}
async function qoviaSearch(){
 if(qoviaBusy)return;qoviaBusy=true;msg('');$('sources').innerHTML='<p>正在搜索…</p>';
 try{
  const d=await req('/api/topics/qovia/posts?'+new URLSearchParams({revision:state.snapshot_digest,query:qoviaQuery,page:String(qoviaPage),page_size:'10'}));
  if(d.revision!==state.snapshot_digest||!Array.isArray(d.items))throw Error('历史资料版本不一致。');
  if(!$('sources'))return;
  $('sources').innerHTML=d.items.length?d.items.map(qoviaCard).join(''):'<p>没有找到相关内容，请尝试其他关键词。</p>';
  $('qovia-page-info').textContent=`第 ${d.page} 页 · 共 ${d.total} 条`;
  $('qovia-prev').disabled=d.page<=1;$('qovia-next').disabled=d.page*d.page_size>=d.total;
 }catch(e){if($('sources'))$('sources').innerHTML='';msg(e.message)}finally{qoviaBusy=false}
}
function round(){
 const arm=state.order[state.round];
 const prepared=isCommonQuestion(state.question);
 const label=`第 ${state.round+1} 轮`;
 $('phase-label').textContent=credamoRound?`${label} · ${methodName(arm)}`:label;$('progress').textContent=`${state.round+2} / 4`;
 $('app').innerHTML=`<h1>${arm==='human'?'自己查找信息':'AI 帮你整理'}</h1><p>两轮使用同一个历史资料库。</p><div class="banner"><strong>${esc(state.topic)}</strong><br>${esc(state.question)}</div>${arm==='human'?`<div class="bar"><input type="text" id="filter" placeholder="在历史帖子中搜索"><button id="filter-button">搜索</button></div><p class="help">共 ${state.corpus_total} 条资料，仅展示微博配文；可输入关键词筛选，也可以浏览。</p><div id="sources"></div><div class="actions"><button id="qovia-prev">上一页</button><span id="qovia-page-info"></span><button id="qovia-next">下一页</button></div>`:`<p class="help">AI 会从资料库中挑选微博并整理，请查看引用。</p><button id="get-ai" class="primary">${state.ai?'重新生成摘要':prepared?'加载整理结果':'生成摘要'}</button><p id="ai-status" class="ai-status" role="status" aria-live="polite"></p><div id="ai-result"></div>`}<div class="actions"><button id="to-eval" class="primary" ${arm==='ai'&&!state.ai?'disabled':''}>${credamoRound?'完成本轮':'完成本轮，填写体验'}</button></div>`;
 if(arm==='human'){
  qoviaPage=1;qoviaQuery='';$('filter-button').onclick=()=>{qoviaPage=1;qoviaQuery=$('filter').value.trim();qoviaSearch()};
  $('filter').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('filter-button').click()}});
  $('qovia-prev').onclick=()=>{if(!qoviaBusy&&qoviaPage>1){qoviaPage--;qoviaSearch()}};$('qovia-next').onclick=()=>{if(!qoviaBusy){qoviaPage++;qoviaSearch()}};qoviaSearch();
 }else{
  const button=$('get-ai');
  button.onclick=generate;
  if(state.ai)showAI();
  if(state.ai_job||(!state.ai&&state.qovia_endpoint&&prepared)){
   // Let the current render finish and release its busy flag first.
   queueMicrotask(()=>{if($('get-ai')===button)void generate()});
  }
 }
 $('to-eval').onclick=credamoRound?finishCredamoRound:()=>{state.phase='evaluation';save();render()};
}
async function generate(){
 if(busy)return;busy=true;$('get-ai').disabled=true;$('to-eval').disabled=true;msg('');$('ai-status').textContent=isCommonQuestion(state.question)?'正在载入整理结果…':'正在准备整理资料…';
 try{
  // Sessions started before the parallel service keep using the original
  // synchronous endpoint and original corpus. New sessions pin the new origin.
  if(!state.qovia_endpoint){
   const tracking={participant_id:state.participant_id,round:state.round+1,request_id:crypto.randomUUID(),requested_at:new Date().toISOString(),engineering_test:new URLSearchParams(location.search).get('engineering_test')==='1'};
   const d=await post('/api/topics/qovia/summary',{revision:state.snapshot_digest,query:state.question,tracking});
   if(d.revision!==state.snapshot_digest||typeof d.answer!=='string'||!d.answer.trim()||!Array.isArray(d.citations)||!d.citations.length)throw Error('AI 没有返回可核对的资料引用。');
   state.ai={answer:d.answer,citations:d.citations,retrieved_count:d.retrieved_count,matched_total:d.matched_total,corpus_total:Number.isInteger(d.corpus_total)?d.corpus_total:null,selection_method:d.selection_method||null,model_context_count:Number.isInteger(d.model_context_count)?d.model_context_count:null,answer_mode:d.answer_mode||'live'};save();$('ai-status').textContent='';showAI();$('to-eval').disabled=false;return;
  }
  // Create the identifier before the request. A dropped connection or reload
  // retries this same job instead of starting another billable workflow.
  const fresh=!state.ai_job;
  if(fresh){const id=crypto.randomUUID();state.ai_job={id,revision:state.snapshot_digest,question:state.question,tracking:{participant_id:state.participant_id,round:state.round+1,request_id:id,requested_at:new Date().toISOString(),engineering_test:new URLSearchParams(location.search).get('engineering_test')==='1'}};save()}
  const job=state.ai_job;
  if(job.revision!==state.snapshot_digest||job.question!==state.question)throw Error('需求已变化，请重新开始。');
  // On recovery query the existing task first. Never create a second model
  // workflow automatically after a lost response or a server restart.
  let d=fresh?await post('/api/topics/qovia/summary/jobs',{job_id:job.id,revision:job.revision,query:job.question,...(job.tracking?{tracking:job.tracking}:{})}):await req('/api/topics/qovia/summary/jobs/'+encodeURIComponent(job.id));
  while(d.status==='running'){
   if(!$('ai-status'))return;
   $('ai-status').textContent=d.waiting?'正在排队，请稍候…':Number.isInteger(d.total_batches)?`正在整理资料（${d.completed_batches} / ${d.total_batches} 批），请稍候…`:'正在准备整理资料，请稍候…';
   await new Promise(resolve=>setTimeout(resolve,8000));
   d=await req('/api/topics/qovia/summary/jobs/'+encodeURIComponent(job.id));
  }
  if(d.status==='failed'){state.ai_job=null;save();throw Error(d.detail||'摘要暂时无法完成，请稍后重试。')}
  if(d.status!=='complete'||!d.result)throw Error('摘要状态暂不可用，请重试。');
  d=d.result;
  if(d.revision!==state.snapshot_digest||typeof d.answer!=='string'||!d.answer.trim()||!Array.isArray(d.citations)||!d.citations.length)throw Error('AI 没有返回可核对的资料引用。');
  state.ai={answer:d.answer,citations:d.citations,retrieved_count:d.retrieved_count,matched_total:d.matched_total,corpus_total:Number.isInteger(d.corpus_total)?d.corpus_total:null,selection_method:d.selection_method||null,model_context_count:Number.isInteger(d.model_context_count)?d.model_context_count:null,answer_mode:d.answer_mode||'live'};state.ai_job=null;save();$('ai-status').textContent='';showAI();$('to-eval').disabled=false;
 }catch(e){if(e.status===404){state.ai_job=null;save()}if($('ai-status'))$('ai-status').textContent='摘要暂时无法生成：'+e.message+' 请点击按钮重试。'}finally{busy=false;if($('to-eval'))$('to-eval').disabled=!state.ai;if($('get-ai')){$('get-ai').disabled=false;$('get-ai').textContent=state.ai?'重新生成摘要':'重新尝试生成摘要'}}
}
function formatAnswer(answer){
 // Render only headings actually present in the answer; never invent sections.
 const withReferences=text=>esc(text).replace(/\[(\d{1,2})\]/g,(full,n)=>Number(n)>0&&Number(n)<=state.ai.citations.length?`<a href="#topic-source-${Number(n)}">${full}</a>`:full);
 return String(answer||'').split(/\n+/).map(line=>line.trim()).filter(Boolean).map(line=>{
  const match=line.match(/^(?:#{1,3}\s*)?(事情概况|事件概况|前情和经过|经过与后续|发射与会师|在轨生活与科学任务|在轨生活|后续安排与关注|后续安排|身份与任务|任务如何开展|训练与合作|自豪与激动|关注合作中的具体细节|关注技术与长期任务|祝福与期待|微博上的反应|事件经过|事情经过|前情|经过|后续进展|后续|微博里的观点|不同观点|网友看法|大家的看法|对行业影响|对国产算力|对公司未来|关于是否回归|关于继任人选|关于公司治理)[：:]?\s*(.*)$/);
  return match?`<div class="answer-section"><h3>${esc(match[1])}</h3>${match[2]?`<p>${withReferences(match[2])}</p>`:''}</div>`:`<p>${withReferences(line)}</p>`;
 }).join('');
}
function showAI(){
 $('ai-result').innerHTML=`<h2>整理结果</h2><div class="answer">${formatAnswer(state.ai.answer)}</div><h2>参考资料</h2>${state.ai.citations.map((x,i)=>sourceCard({...x,author:`参考资料 ${i+1}`},i+1)).join('')}`;
}
function finishCredamoRound(){
 if(busy||state.phase!=='round'||state.round+1!==credamoRound)return;
 const arm=state.order[state.round];
 if(arm==='ai'&&!state.ai)return;
 recorder.checkpoint({action:'round_complete'});
 const rounds=state.credamo_rounds||[];
 rounds.push({mode:arm,completed_at:new Date().toISOString()});
 state.credamo_rounds=rounds;
 if(state.round===0)state.round=1;
 else{state.phase='credamo-save';state.completed_at=rounds[1].completed_at}
 save();render();
 if(rounds.length===1)void recorder.flush().catch(()=>{});
}
function renderCredamoRound(){
 const rounds=state.credamo_rounds||[];
 if(credamoRound===1&&rounds.length){
  $('phase-label').textContent='第 1 轮完成';$('progress').textContent='1 / 2';
  $('app').innerHTML=`<h1>第一轮体验已完成</h1><p><strong>第一轮 · ${methodName(rounds[0].mode)}</strong></p><p>点击问卷弹窗的「继续作答」，先确认本轮方式，再回答第一轮体验题。</p>`;
  return true;
 }
 if(credamoRound===2&&!rounds.length){
  $('phase-label').textContent='第二轮';$('progress').textContent='2 / 2';
  $('app').innerHTML='<h1>请先完成第一轮体验</h1><p>返回见数，在同一标签页完成第一轮，再打开第二轮。</p>';
  return true;
 }
 if(state.phase==='credamo-save'){
  $('phase-label').textContent='两轮已完成';$('progress').textContent='2 / 2';
  $('app').innerHTML='<h1>两轮体验已完成</h1><p>正在保存实验记录并获取完成码。</p><button id="save-code" class="primary">重试获取完成码</button>';
  $('save-code').onclick=saveCredamoCompletion;
  void saveCredamoCompletion();
  return true;
 }
 return false;
}
async function saveCredamoCompletion(){
 if(busy)return;
 busy=true;
 const button=$('save-code');button.disabled=true;msg('');
 try{
  await recorder.flush();
  const data=await post('/api/preference/results',{schema:'preference-study-v1',study:state.study,
   engineering_test:engineeringTest,participant_id:state.participant_id,instrument_version:state.instrument_version,
   topic:state.topic,question:state.question,snapshot_id:state.snapshot_id,snapshot_at:state.snapshot_at,
   snapshot_digest:state.snapshot_digest||null,source_pages:state.page_count||null,order:state.order,
   round_answers:{},rounds:state.credamo_rounds,comparison:null,
   ai_answer_mode:state.ai?.answer_mode||'unknown',ai_selected_count:state.ai?.retrieved_count??null,
   ai_model_context_count:state.ai?.model_context_count??null,completed_at:state.completed_at});
  if(!/^W[0-9A-F]{32}$/.test(data.completion_code||''))throw Error('完成码暂未生成');
  state.receipt=data.completion_code;state.phase='done';save();render();
 }catch(err){msg(err.message+'。请重试获取完成码。');button.disabled=false}
 finally{busy=false}
}
function render(){msg('');if(credamoRound&&renderCredamoRound())return;if(state.phase==='setup')setup();else if(state.phase==='round')round();else if(state.phase==='evaluation')evaluation();else if(state.phase==='comparison')comparison();else if(state.phase==='done'){$('phase-label').textContent='已完成';$('progress').textContent='完成';$('app').innerHTML=`<h1>已完成，谢谢参与！</h1>${credamoRound?`<p><strong>第一轮 · ${methodName(state.order[0])}</strong><br><strong>第二轮 · ${methodName(state.order[1])}</strong></p><p>请先复制完成码，再点击问卷弹窗的「继续作答」返回见数，把完成码粘贴到紧接着的一题。</p>`:'<p>请复制完成码，返回 Credamo 粘贴提交。</p>'}${state.receipt?`<p>完成码：<strong>${esc(state.receipt)}</strong></p><button id="copy-code" type="button">复制完成码</button><p id="copy-status" aria-live="polite"></p>`:''}${credamoRound?'':'<div class="actions"><button id="restart">再次体验</button></div>'}`;if($('copy-code'))$('copy-code').onclick=async()=>{try{await navigator.clipboard.writeText(state.receipt);$('copy-status').textContent='已复制';}catch{$('copy-status').textContent='请长按或选中上方完成码复制。';}};if($('restart'))$('restart').onclick=async()=>{try{await recorder.flush();sessionStorage.removeItem(K);location.reload()}catch{if($('copy-status'))$('copy-status').textContent='请先连接网络，保存操作记录后再继续。'}}}else{state.phase='setup';save();setup()}}
render();
})();
