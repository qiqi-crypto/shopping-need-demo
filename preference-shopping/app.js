/* Independent shopping preference study with append-only action records. */
'use strict';
(() => {
const cfg=window.PREFERENCE_CONFIG||{},API=cfg.apiBase,CAT=cfg.catalogBase||API;
const scenes={sports:{label:'运动与户外',categories:{'全部商品':/.*/, '徒步鞋':/徒步鞋|登山鞋/i,'登山杖':/登山杖|徒步杖/i,'户外背包':/户外背包|徒步背包|登山背包/i,'运动短裤':/运动短裤|跑步短裤|健身短裤|训练短裤|瑜伽短裤|篮球短裤|骑行短裤/i,'运动上衣':/运动上衣|运动T恤|运动衫|运动背心|运动短袖|运动长袖|健身上衣|健身T恤|健身背心|健身短袖|跑步上衣|跑步T恤|跑步背心|训练上衣|训练T恤|训练背心|瑜伽上衣|瑜伽T恤|瑜伽背心/i}},moving:{label:'居家办公',categories:{'全部商品':/.*/, '办公椅':/办公椅/i,'办公桌':/办公桌|电脑桌|书桌|写字台|学习桌|升降桌|游戏桌/i,'书架':/书架|书柜/i,'台灯':/台灯/i,'电脑支架':/电脑支架|笔记本支架/i}}};
const $=id=>document.getElementById(id),app=$('app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=x=>JSON.parse(JSON.stringify(x));
const params=new URLSearchParams(location.search);
const credamoRound=params.get('credamo_round')==='1'?1:params.get('credamo_round')==='2'?2:0;
const engineeringTest=params.get('engineering_test')==='1';
const key=credamoRound
 ? 'shopping_preference_credamo_v1'+(engineeringTest?'_test':'')
 : 'shopping_preference_study_v1';
let state=null;try{state=JSON.parse(sessionStorage.getItem(key))}catch{}
if(!state||state.version!==1)state={version:1,participant_id:'sp_'+crypto.randomUUID(),stage:'start',scene:'sports',category:'全部商品',need:'',budget:null,revision:null,order:[],rounds:[],comparison:null};
// Only reset a now-hidden category before the experiment starts. Existing rounds
// keep their original category and pinned catalogue revision until completion.
if(state.stage==='start'){if(!scenes[state.scene])state.scene='sports';if(!scenes[state.scene].categories[state.category])state.category='全部商品'}
if(!Array.isArray(state.ai_feedbacks))state.ai_feedbacks=[];
let current=[],history=[],page=1,selection=null,ratings={},preferences={},loading=false,aiExplanation='',recommendationMeta=null;
const recorder=window.createStudyRecorder({experiment:'shopping',participantId:state.participant_id,engineeringTest:new URLSearchParams(location.search).get('engineering_test')==='1',apiBase:API,getContext:()=>({phase:state.stage,round:state.stage==='start'?0:Math.min(2,state.rounds.length+1),mode:state.order[state.rounds.length]})});
const save=()=>sessionStorage.setItem(key,JSON.stringify(state));
const method=m=>m==='human'?'自己搜索':'AI 辅助搜索';
const catalogCategory=()=>state.scene_wide_catalog?'全部商品':state.category;
const contextNeed=value=>state.scene_wide_catalog&&state.category!=='全部商品'&&!String(value).includes(state.category)?`${state.category} ${value}`:value;
function hide(text,brand){let value=String(text??'');for(const b of [brand].flat().filter(x=>typeof x==='string'&&x.trim().length>=2)){const safe=b.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&');value=value.replace(new RegExp(safe,'gi'),'');}return value.replace(/\s{2,}/g,' ').replace(/^\s*[-–—·:：]+\s*/,'').trim();}
function brandValues(p){return [p.brand,...Object.entries(p.attributes||{}).filter(([k])=>/品牌|制造商|manufacturer|brand/i.test(k)).flatMap(([,v])=>Array.isArray(v)?v:[v])].filter(Boolean)}
function title(p){return hide(p.title||p.title_cn_navigation||'商品',brandValues(p)).replace(/[A-Za-z][A-Za-z0-9._'\-]*/g,(word,offset,all)=>word.toUpperCase()==='T'&&all.slice(offset+word.length).startsWith('恤')?word:'').replace(/\s{2,}/g,' ').replace(/^\s*[-–—·:：]+\s*/,'').trim()||'商品';}
function image(p){try{let src=p.images?.[0]?.src||p.image||'';let url=new URL(src,CAT+'/');return ['http:','https:'].includes(url.protocol)?url.href:''}catch{return ''}}
// Generic unit/material abbreviations remain; other Latin words may be brand aliases.
const ALLOWED_SPEC_TERMS=new Set(['CM','MM','M','KM','G','KG','MG','ML','L','LB','LBS','OZ','IN','INCH','INCHES','FT','W','V','MAH','USB','PVC','TPU','TPR','EVA','ABS','BPA','PP','PE','PC','PU','XS','S','M','L','XL','XXL','XXS']);
function safeDetail(text,brands){return hide(text,brands).replace(/[A-Za-z][A-Za-z0-9._'\-]*/g,word=>ALLOWED_SPEC_TERMS.has(word.toUpperCase())?word:'').replace(/\s{2,}/g,' ').trim();}
// Distinguish recorded color attributes from what is visible in one product image.
// Only recognizable color words are displayed; marketing names such as “Alien”
// or an uncertain model response are never presented as confirmed colors.
function colorNames(value){
 let text=Array.isArray(value)?value.join(' / '):String(value??'');
 if(/未知|不确定|无法|未能|不明显|unknown|unsure|unclear/i.test(text))return [];
 const names=[];
 const patterns=[[/多色|彩色|multicolou?r/gi,'多色'],[/米白色?|象牙白|奶油白|\b(?:ivory|cream)\b|\boff[\s-]?white\b/gi,'米白色'],[/金黄色?|金色|\bgold(?:en)?\b/gi,'金色'],[/银灰色?|银色|\bsilver\b/gi,'银色'],[/浅蓝色?|淡蓝色?|天蓝色?|\blight[\s-]?blue\b|\bsky[\s-]?blue\b/gi,'浅蓝色'],[/深蓝色?|藏蓝色?|海军蓝|\bnavy\b/gi,'深蓝色'],[/深灰色?|炭灰色?|\bcharcoal\b/gi,'深灰色'],[/黑色?|\bblack\b/gi,'黑色'],[/白色?|\bwhite\b/gi,'白色'],[/黄色?|\byellow\b/gi,'黄色'],[/蓝色?|\bblue\b/gi,'蓝色'],[/红色?|\bred\b/gi,'红色'],[/绿色?|\bgreen\b/gi,'绿色'],[/灰色?|\bgr[ae]y\b/gi,'灰色'],[/粉色?|粉红色?|\bpink\b/gi,'粉色'],[/紫色?|\bpurple\b/gi,'紫色'],[/橙色?|橘色?|\borange\b/gi,'橙色'],[/棕色?|咖啡色?|\bbrown\b/gi,'棕色'],[/米色?|卡其色?|\bbeige\b|\bkhaki\b/gi,'米色'],[/透明色?|\btransparent\b|\bclear\b/gi,'透明']];
 for(const [pattern,label] of patterns)text=text.replace(pattern,()=>{if(!names.includes(label))names.push(label);return ' '});
 return names;
}
function colorInfo(p){
 const colors=Object.entries(p.attributes||{}).filter(([k])=>/^(?:颜色|顏色|color|colour)$/i.test(k.trim())).flatMap(([,v])=>colorNames(v));
 const recorded=[...new Set(colors)],shown=colorNames(p.image_colors||p.image_color);
 return `${recorded.length?`<p class="product-color">商品资料颜色：${esc(recorded.join(' / '))}</p>`:''}${shown.length?`<p class="product-color">图片主体颜色：${esc(shown.join(' / '))}</p>`:''}`;
}
function scrub(p){const brands=brandValues(p), attrs={};for(const [k,v] of Object.entries(p.attributes||{}))if(!/品牌|制造商|manufacturer|brand/i.test(k))attrs[safeDetail(k,brands)]=(Array.isArray(v)?v:[v]).map(x=>safeDetail(x,brands)).filter(Boolean);const reviews=(Array.isArray(p.reviews)?p.reviews:[]).map(x=>({rating:x.rating,text:safeDetail(String(x.text||'').replace(/<[^>]*>/g,' '),brands)})).filter(x=>x.text);return {...p,title:title(p),brand:undefined,attributes:attrs,description:safeDetail(p.description,brands),features:(p.features||[]).map(x=>safeDetail(x,brands)).filter(Boolean),reviews,images:p.images||[{src:p.image||''}]}}
function shuffle(){return crypto.getRandomValues(new Uint8Array(1))[0]<128?['human','ai']:['ai','human']}
async function request(base,path,options={}){const r=await fetch(base+path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})},signal:AbortSignal.timeout(path==='/api/preference/shopping/recommend'?110000:60000)});if(!r.ok){let m;try{m=(await r.json()).detail}catch{}throw Error(typeof m==='string'?m:'暂时连接不上，请稍后重试');}return r.json()}
function header(text){$('progress').textContent=text}
function error(text){const e=$('error');if(e)e.textContent=text||''}
function choices(){
 $('scenes').innerHTML=Object.entries(scenes).map(([s,o])=>`<button data-scene="${s}" class="${s===state.scene?'selected':''}" type="button">${esc(o.label)}</button>`).join('');
 $('cats').innerHTML=Object.keys(scenes[state.scene].categories).map(c=>`<button data-category="${esc(c)}" class="${c===state.category?'selected':''}" type="button">${esc(c)}</button>`).join('');
 document.querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>{state.scene=b.dataset.scene;state.category='全部商品';save();choices()});
 document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{state.category=b.dataset.category;save();choices()});
}
function start(){header('开始前');app.innerHTML=`<div class="panel"><span class="tag">购物搜索体验</span><h1>先确定这次想买什么</h1><p>接下来你会体验两种查找方式，先后顺序随机，两轮使用相同的需求。每轮结束后回答几个体验问题。你的操作和选择会保存用于研究。</p><div class="row"><label>1. 选择一个场景</label><div class="choices" id="scenes"></div></div><div class="row"><label>2. 选择商品类别</label><div class="choices" id="cats"></div></div><div class="row split"><div><label for="need">3. 这次想买什么？</label><textarea id="need" maxlength="490" placeholder="例如：轻便防水的徒步鞋"></textarea></div><div><label for="budget">预算上限（可不填）</label><input id="budget" type="number" min="1" max="1000000" placeholder="人民币 / 元"><p class="hint">商品价格为数据集的人民币换算参考价。</p></div></div><div class="actions"><button class="primary" id="begin">确认需求，开始体验</button></div><p class="error" id="error"></p></div>`;choices();$('need').value=state.need;$('budget').value=state.budget??'';$('begin').onclick=async()=>{const need=$('need').value.trim(),raw=$('budget').value.trim(),amount=raw?Number(raw):null;if(!need){error('请先写下你这次的具体要求。');return}if((state.category!=='全部商品'?state.category.length+1:0)+need.length>500){error('需求描述太长，请稍微简短一些。');return}if(raw&&(!Number.isFinite(amount)||amount<=0||amount>1000000)){error('请填写有效的预算，或留空。');return}const btn=$('begin');btn.disabled=true;try{const m=await request(API,'/api/preference/shopping/catalog/manifest');if(!/^[a-f0-9]{64}$/.test(m.revision))throw Error('商品库暂不可用');if(!Number.isFinite(m.counts?.[state.scene]?.['全部商品'])||m.counts[state.scene]['全部商品']<=0)throw Error('这个类别暂时没有商品，请换一个类别。');state.need=need;state.budget=amount;state.instrument_version=credamoRound?'credamo-survey-v1':'credamo-round-v1';state.scene_wide_catalog=true;state.revision=m.revision;state.order=shuffle();state.rounds=[];state.ai_feedbacks=[];state.ai_current=[];state.ai_history=[];state.ai_meta=null;state.ai_explanation='';state.stage='round';recorder.checkpoint({action:'start',scene:state.scene,category:state.category,need:state.need,budget:state.budget,order:state.order});save();round()}catch(e){error(e.message);btn.disabled=false}}}
function summary(){return `<div class="summary"><b>${esc(scenes[state.scene].label)} · ${esc(state.category)}</b><p>${esc(state.need)}${state.budget?` · 预算不超过 ¥${esc(state.budget)}`:''}</p><small>两轮使用同一需求</small></div>`}
function round(){
 const i=state.rounds.length;if(i>=2){state.stage='compare';save();compare();return}
 const m=state.order[i];header(`第 ${i+1} / 2 轮`);page=1;selection=null;ratings={};current=[];history=[];aiExplanation='';recommendationMeta=null;
 app.innerHTML=`<div class="panel"><span class="tag">第 ${i+1} 轮 · ${esc(method(m))}</span><h1>${m==='human'?'自己找一件合适的商品':'让 AI 帮你找商品'}</h1><p>${m==='human'?'搜索并浏览商品，选择最符合你需求的一件。':'AI 会根据同样的需求，从商品库中挑选候选，你可以查看后选择。'}</p>${summary()}<p class="hint">商品价格为人民币换算参考价。</p><div id="controls"></div><p id="result-status" class="muted"></p><div id="grid" class="grid"></div><div id="feedback-dock"></div><section id="previous-section" hidden><h2>之前的候选</h2><div id="previous-grid" class="grid"></div></section><div id="paging" class="actions"></div><p id="selection" class="banner">还没有选择商品。</p><div class="actions"><button id="next" class="primary" disabled>${credamoRound?'确认选择，完成本轮':'确认选择，评价本轮'}</button><button id="none">没有合适的商品</button></div><p id="error" class="error"></p></div>`;
 if(m==='human'){
  $('controls').innerHTML=`<form id="search-form" class="choices"><input id="query" style="flex:1;min-width:180px" maxlength="500" value="" placeholder="搜索商品"><button>搜索</button></form>`;
  $('search-form').onsubmit=e=>{e.preventDefault();page=1;search()};search();
 }else{
  $('controls').innerHTML=`<section class="assistant-area" aria-label="购物助手"><div class="assistant-head"><span class="assistant-icon" aria-hidden="true">✦</span><div><b>购物助手</b><small>根据你的需求挑选商品</small></div></div><div id="ai-conversation" aria-live="polite"></div></section>`;
  $('feedback-dock').innerHTML=`<section class="assistant-feedback" aria-label="补充购物需求"><div><b>想调整一下？</b><p>告诉我你的新要求，我会重新查找。</p></div><form id="feedback-form" class="feedback-form"><label class="sr-only" for="ai-feedback">补充购物需求</label><input id="ai-feedback" maxlength="250" placeholder="例如：更轻便一些，不要黑色"><button id="send-feedback" class="primary" type="submit">发送</button></form><button id="recommend" class="plain retry-button" type="button">换一批商品</button></section>`;
  $('recommend').onclick=recommend;
  $('feedback-form').onsubmit=e=>{e.preventDefault();const input=$('ai-feedback'),v=input.value.trim();if(!v||loading)return;if(state.ai_feedbacks.length>=8){error('补充要求已达上限，请根据当前结果选择。');return}state.ai_feedbacks.push(v);save();input.value='';recommend()};if(Array.isArray(state.ai_current)&&state.ai_current.length){current=state.ai_current;history=state.ai_history||[];recommendationMeta=state.ai_meta;aiExplanation=state.ai_explanation||'';renderAi();}else recommend();
 }
 $('next').onclick=credamoRound?finishCredamoRound:evaluate;$('none').onclick=()=>{selection={id:null,title:'没有合适的商品'};renderSelection();};
}
function renderSelection(){if(!$('selection'))return;$('selection').textContent=selection?'已选择：'+selection.title:'还没有选择商品。';$('next').disabled=!selection;}
function renderCards(){
 function cards(items,group){const isAi=state.order[state.rounds.length]==='ai';return items.map((p,i)=>`<article data-record-product="${esc(p.id)}" class="card ${isAi?'assistant-card':''} ${selection?.id===p.id?'card-selected':''}"><img src="${esc(image(p))}" alt=""><div class="card-body"><h3>${esc(title(p))}</h3>${colorInfo(p)}<div class="price">¥${Number(p.display_price??p.price).toFixed(2)}</div><p class="rating">${p.rating?`★ ${esc(p.rating)}${p.rating_count?` · ${esc(p.rating_count)} 个评分`:''}`:'暂无评分'}</p>${isAi&&p.recommendation_reason?`<p class="product-evidence"><b>商品信息</b>${esc(safeDetail(p.recommendation_reason,brandValues(p)))}</p>`:''}<div class="actions"><button data-view="${i}" data-group="${group}">查看详情</button><button class="${selection?.id===p.id?'selected':'select-product'}" aria-pressed="${selection?.id===p.id?'true':'false'}" data-select="${i}" data-group="${group}">${selection?.id===p.id?'已选择':'选择这件'}</button></div></div></article>`).join('')}
 $('grid').innerHTML=cards(current,'current');$('previous-grid').innerHTML=cards(history,'history');$('previous-section').hidden=!history.length;
 const item=b=>(b.dataset.group==='history'?history:current)[Number(b.dataset.view??b.dataset.select)];
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>detail(item(b)));
 document.querySelectorAll('[data-select]').forEach(b=>b.onclick=()=>{const p=item(b);selection={id:p.id,title:title(p),budget_exceeded:!!p.budget_exceeded||(Number.isFinite(Number(state.budget))&&state.budget!==null&&Number(p.display_price??p.price)>Number(state.budget)),color_status:p.color_status||null,candidate_source:p.presentation_source||(recommendationMeta?.recommendation_source??'human_search')};renderSelection();renderCards();});
}
function renderAi(){
 const messages=state.ai_feedbacks.map(x=>`<div class="chat-user"><span>你</span><p>${esc(x)}</p></div>`).join('');
 const hasBudgetIssue=current.some(p=>p.budget_exceeded),hasColorIssue=current.some(p=>['conflict','unknown'].includes(p.color_status));
 let text=recommendationMeta?.recommendation_source==='search_fallback'?'AI 暂未给出足够的候选，下面展示系统根据搜索结果找到的商品。':(aiExplanation||'我找到了这些候选，你可以查看商品详情。');
 if(hasBudgetIssue||hasColorIssue)text+='请结合价格、颜色等信息查看是否合适。';
 $('ai-conversation').innerHTML=`${messages}<div class="chat-assistant"><div class="assistant-avatar" aria-hidden="true">✦</div><div class="assistant-bubble"><span class="assistant-label">${recommendationMeta?.recommendation_source==='search_fallback'?'搜索提示':'购物助手'}</span><p>${esc(text).replace(/\n/g,'<br>')}</p></div></div>`;
 $('result-status').textContent=current.length?`为你找到 ${current.length} 件候选，请查看并选择。`:'这个类别暂时没有可展示的商品。';renderCards();
}
async function search(){if(loading)return;loading=true;error('');$('result-status').textContent='正在搜索…';$('grid').innerHTML='';$('paging').innerHTML='';try{const query=$('query').value;let p=new URLSearchParams({scene:state.scene,category:'全部商品',revision:state.revision,query,page:String(page)});const d=await request(API,'/api/preference/shopping/catalog/search?'+p);if(d.revision!==state.revision)throw Error('商品库版本已变化，请稍后重试。');current=[...d.items,...(Array.isArray(d.budget_alternatives)?d.budget_alternatives:[])];$('result-status').textContent=current.length?(query.trim()?`搜索结果 · 第 ${d.page} 页`:`商品列表 · 第 ${d.page} 页`):(query.trim()?'没有找到匹配的商品，请尝试其他关键词。':'这个场景暂时没有可展示的商品。');renderCards();const visiblePages=Math.max(1,Number(d.pages)||1);$('paging').innerHTML=`<button id="prev" ${d.page<=1?'disabled':''}>上一页</button><span class="muted">${d.page} / ${visiblePages}</span><button id="next-page" ${d.page>=visiblePages?'disabled':''}>下一页</button>`;$('prev').onclick=()=>{page--;search()};$('next-page').onclick=()=>{page++;search()};}catch(e){$('result-status').textContent='';error(e.message)}finally{loading=false}}
async function recommend(){
 if(loading)return;loading=true;error('');$('recommend').disabled=true;$('send-feedback').disabled=true;$('result-status').textContent='AI 正在查找，访问较多时可能需要排队，请稍候…';
 try{
  const tracking={participant_id:state.participant_id,round:state.rounds.length+1,request_id:crypto.randomUUID(),requested_at:new Date().toISOString(),engineering_test:new URLSearchParams(location.search).get('engineering_test')==='1'};
  const d=await request(API,'/api/preference/shopping/recommend',{method:'POST',body:JSON.stringify({scene:state.scene,category:catalogCategory(),need:contextNeed(state.need),budget:state.budget,revision:state.revision,feedbacks:state.ai_feedbacks,previous_ids:current.map(p=>p.id),tracking})});
  if(!Array.isArray(d.items))throw Error('AI 候选暂不可用。');
  const next=d.items.filter(p=>p&&typeof p.id==='string'&&Number.isFinite(p.display_price??p.price)).slice(0,5).map(p=>({...p,presentation_source:p.presentation_source||d.recommendation_source||'unknown'}));
  if(!next.length)throw Error('没有找到符合要求的商品，可以调整需求后重试。');
  const nextIds=new Set(next.map(p=>p.id)),seen=new Set(nextIds);history=[...current,...history].filter(p=>{if(seen.has(p.id))return false;seen.add(p.id);return true});current=next;
  aiExplanation=typeof d.explanation==='string'?safeDetail(d.explanation,[]):'';
  recommendationMeta={recommendation_source:d.recommendation_source||'unknown',fallback_reason:d.fallback_reason||null,budget_relaxed:!!d.budget_relaxed,in_budget_total:Number.isInteger(d.in_budget_total)?d.in_budget_total:null,effective_budget:d.effective_budget??null};
  state.ai_current=current;state.ai_history=history;state.ai_meta=recommendationMeta;state.ai_explanation=aiExplanation;save();renderAi();
 }catch(e){if(current.length)renderAi();else $('result-status').textContent='';error(e.message)}finally{loading=false;$('recommend').disabled=false;$('send-feedback').disabled=false}
}
async function detail(card){const dialog=$('detail');$('detail-body').textContent='正在加载商品详情…';dialog.showModal();try{let d=await request(API,'/api/preference/shopping/catalog/items/'+encodeURIComponent(card.id)+'?'+new URLSearchParams({revision:state.revision}));const p=scrub({...d.item,image_colors:card.image_colors});const shownColors=colorInfo({...d.item,image_colors:card.image_colors});const rows=Object.entries(p.attributes||{}).filter(([k,v])=>k&&v.length);$('detail-body').innerHTML=`<img src="${esc(image(p))}" alt=""><h2>${esc(p.title)}</h2>${shownColors}<b class="price">¥${Number(p.display_price).toFixed(2)}</b>${p.price_time_note?`<p class="hint">${esc(p.price_time_note)}</p>`:''}${p.rating?`<p class="rating">★ ${esc(p.rating)}${p.rating_count?` · ${esc(p.rating_count)} 个评分`:""}</p>`:""}${p.features?.length?`<h3>商品特点</h3><ul>${p.features.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}${p.description?`<h3>商品描述</h3><p>${esc(p.description)}</p>`:''}${rows.length?`<h3>规格</h3><table>${rows.map(([k,v])=>`<tr><th>${esc(k)}</th><td>${esc(v.join(' / '))}</td></tr>`).join('')}</table>`:''}${p.reviews.length?`<h3>用户评价</h3>${p.reviews.map(r=>`<div class="question">${Number.isFinite(Number(r.rating))&&r.rating!==null&&r.rating!==''&&Number(r.rating)>=0&&Number(r.rating)<=5?`<p class="rating">★ ${esc(r.rating)} / 5</p>`:''}<p>${esc(r.text)}</p></div>`).join('')}`:'<h3>用户评价</h3><p>暂无评价正文</p>'}`;}catch(e){$('detail-body').textContent=e.message}}
$('close-detail').onclick=()=>$('detail').close();
const roundQuestions=[
 ['express','这一轮，我把自己想买什么以及有哪些偏好表达清楚了。'],
 ['adjust','这一轮，我能按自己的想法补充或调整搜索条件。'],
 ['organize','这一轮，搜索方式帮助我整理和比较了商品信息。'],
 ['effort','这一轮，我需要自己花很多精力筛选和比较商品。'],
 ['preference_fit','这一轮找到的商品符合我事先写下的偏好。'],
 ['need_fit','这一轮找到的商品符合我的实际购买需要。'],
 ['satisfaction','总体来说，我对这一轮的搜索体验感到满意。'],
 ['reuse','以后想找类似商品时，我愿意再次使用这一轮的搜索方式。']
];
const agreementChoices=[['1','1 非常不同意'],['2','2 不同意'],['3','3 既不同意也不反对'],['4','4 同意'],['5','5 非常同意'],['unable','无法判断']];
function finishCredamoRound(){
 const index=state.rounds.length;
 if(state.stage!=='round'||index+1!==credamoRound||!selection)return;
 if(loading){error('请等待当前查找完成后再确认。');return}
 const mode=state.order[index];
 const result={
  mode,selected_item_id:selection.id,selected_title:selection.title,
  selected_budget_exceeded:!!selection.budget_exceeded,
  selected_color_status:selection.color_status||null,
  selected_candidate_source:selection.candidate_source||null,
  instrument_version:state.instrument_version,completed_at:new Date().toISOString(),
  ...(mode==='ai'?{feedbacks:clone(state.ai_feedbacks),...(recommendationMeta||{})}:{search_scope:'全部商品'})
 };
 recorder.checkpoint({action:'round_complete',selected_item_id:selection.id});
 state.rounds.push(result);
 state.stage=index===0?'round':'credamo-save';
 save();
 credamoScreen();
 if(index===0)void recorder.flush().catch(()=>{});
}
function credamoScreen(){
 if(credamoRound===1){
  if(!state.rounds.length){if(state.stage==='round')round();else start();return}
  header('第 1 / 2 轮完成');
  const first=state.rounds[0];
  app.innerHTML=`<div class="panel"><h1>第一轮体验已完成</h1><p><strong>第一轮 · ${esc(method(first.mode))}</strong></p><p>你选择了 ${esc(first.selected_title)}。</p><p>点击问卷弹窗的「继续作答」，先确认本轮方式，再回答第一轮体验题。</p></div>`;
  return;
 }
 if(!state.rounds.length){
  header('第二轮');
  app.innerHTML='<div class="panel"><h1>请先完成第一轮体验</h1><p>返回见数，在同一标签页完成第一轮，再打开第二轮。</p></div>';
  return;
 }
 if(state.stage==='done'){done();return}
 if(state.rounds.length===1){round();return}
 header('两轮已完成');
 app.innerHTML='<div class="panel"><h1>两轮体验已完成</h1><p>正在保存实验记录并获取完成码。</p><p id="error" class="error" role="status"></p><button id="save-code" class="primary">重试获取完成码</button></div>';
 $('save-code').onclick=saveCredamoCompletion;
 void saveCredamoCompletion();
}
async function saveCredamoCompletion(){
 const button=$('save-code');
 if(button.disabled)return;
 button.disabled=true;
 error('');
 try{
  await recorder.flush();
  const payload={experiment:'shopping',engineering_test:engineeringTest,participant_id:state.participant_id,
   instrument_version:state.instrument_version,catalog_revision:state.revision,scene:state.scene,
   category:state.category,catalog_scope:catalogCategory(),need:state.need,budget:state.budget,
   order:state.order,rounds:state.rounds,comparison:null};
  const data=await request(API,'/api/preference/results',{method:'POST',body:JSON.stringify(payload)});
  if(!/^G[0-9A-F]{32}$/.test(data.completion_code||''))throw Error('完成码暂未生成');
  state.receipt=data.completion_code;state.stage='done';save();done();
 }catch(e){error(e.message+'。请重试获取完成码。');button.disabled=false}
}
function evaluate(){
 if(state.instrument_version!=='credamo-round-v1')return evaluateLegacy();
 const n=state.rounds.length+1,m=state.order[state.rounds.length];header(`第 ${n} / 2 轮 · 体验反馈`);
 app.innerHTML=`<div class="panel"><span class="tag">第 ${n} 轮完成 · ${esc(method(m))}</span><h1>这轮体验怎么样？</h1><p>你选择：${esc(selection.title)}</p><p>请根据刚才的体验，选择最符合你感受的选项。</p>${roundQuestions.map(([id,q])=>`<fieldset class="question"><legend>${esc(q)}</legend><div class="agreement">${agreementChoices.map(([v,t])=>`<label><input type="radio" name="${id}" value="${v}"> ${esc(t)}</label>`).join('')}</div></fieldset>`).join('')}<div class="actions"><button class="primary" id="submit-round">${n===1?'进入第二轮':'继续比较'}</button></div><p class="error" id="error"></p></div>`;
 $('submit-round').onclick=()=>{
  const answer={};for(const [id] of roundQuestions){const selected=document.querySelector(`input[name="${id}"]:checked`);if(!selected){error('请回答上面每一道题。');return}answer[id]=selected.value==='unable'?'unable':Number(selected.value)}
  state.rounds.push({mode:m,selected_item_id:selection.id,selected_budget_exceeded:!!selection.budget_exceeded,selected_color_status:selection.color_status||null,selected_candidate_source:selection.candidate_source||null,ratings:answer,instrument_version:state.instrument_version,...(m==='ai'?{feedbacks:clone(state.ai_feedbacks),...(recommendationMeta||{})}:{search_scope:'全部商品'})});
  state.stage=state.rounds.length===2?'compare':'round';save();round();
 };
}
function evaluateLegacy(){const n=state.rounds.length+1,m=state.order[state.rounds.length];header(`第 ${n} / 2 轮 · 体验反馈`);const qs=[['match','这种方式找到的结果有多符合你的需求？'],['ease','使用这种方式有多轻松？'],['satisfaction','你对这轮体验有多满意？']];app.innerHTML=`<div class="panel"><span class="tag">第 ${n} 轮完成 · ${esc(method(m))}</span><h1>这轮体验怎么样？</h1><p>你选择：${esc(selection.title)}</p>${qs.map(([id,q])=>`<div class="question"><p>${esc(q)}</p><div class="scales" data-scale="${id}">${[1,2,3,4,5].map(i=>`<button type="button" data-q="${id}" data-value="${i}">${i}</button>`).join('')}</div><div class="layout-actions muted"><small>1 分：非常不</small><small>5 分：非常</small></div></div>`).join('')}<div class="actions"><button class="primary" id="submit-round">${n===1?'进入第二轮':'继续比较'}</button></div><p class="error" id="error"></p></div>`;document.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{ratings[b.dataset.q]=Number(b.dataset.value);document.querySelectorAll(`[data-q="${b.dataset.q}"]`).forEach(x=>x.classList.toggle('selected',x===b))});$('submit-round').onclick=()=>{if(qs.some(([k])=>!ratings[k])){error('请完成上面三个评分。');return}state.rounds.push({mode:m,selected_item_id:selection.id,selected_budget_exceeded:!!selection.budget_exceeded,selected_color_status:selection.color_status||null,selected_candidate_source:selection.candidate_source||null,ratings:clone(ratings),...(m==='ai'?{feedbacks:clone(state.ai_feedbacks),...(recommendationMeta||{})}:{search_scope:'全部商品'})});state.stage=state.rounds.length===2?'compare':'round';save();round()}}
function compare(){header('最后比较');const qs=[['match','哪种方式更符合你的需求？'],['ease','哪种方式更省力？'],['preferred','总体上你更喜欢哪一种？']];app.innerHTML=`<div class="panel"><span class="tag">两轮都完成了</span><h1>比较一下两种方式</h1><p>结合刚才的体验回答下面的问题。</p><div class="round-results">${state.rounds.map((r,i)=>`<div><b>第 ${i+1} 轮 · ${esc(method(r.mode))}</b><p>${r.instrument_version==='credamo-round-v1'?'已完成本轮反馈':`符合需求 ${r.ratings.match}/5 · 轻松程度 ${r.ratings.ease}/5`}</p></div>`).join('')}</div>${qs.map(([k,q])=>`<div class="question"><p>${esc(q)}</p><div class="choices">${[['human','自己搜索'],['ai','AI 辅助搜索'],['same','差不多']].map(([v,t])=>`<button data-comparison="${k}" data-choice="${v}">${t}</button>`).join('')}</div></div>`).join('')}<div class="row"><label for="reason">原因（可不填）</label><textarea id="reason" maxlength="500" placeholder="例如：更省时间、结果更符合我的要求"></textarea></div><div class="actions"><button id="finish" class="primary">提交体验</button></div><p class="error" id="error"></p></div>`;document.querySelectorAll('[data-comparison]').forEach(b=>b.onclick=()=>{preferences[b.dataset.comparison]=b.dataset.choice;document.querySelectorAll(`[data-comparison="${b.dataset.comparison}"]`).forEach(x=>x.classList.toggle('selected',x===b))});$('finish').onclick=async()=>{if(qs.some(([k])=>!preferences[k])){error('请完成上面三个比较问题。');return}state.comparison={...preferences,reason:$('reason').value.trim()};const payload={experiment:'shopping',engineering_test:new URLSearchParams(location.search).get('engineering_test')==='1',participant_id:state.participant_id,instrument_version:state.instrument_version||'legacy',catalog_revision:state.revision,scene:state.scene,category:state.category,catalog_scope:state.scene_wide_catalog?'全部商品':state.category,need:state.need,budget:state.budget,order:state.order,rounds:state.rounds,comparison:state.comparison};$('finish').disabled=true;try{await recorder.flush();let d=await request(API,'/api/preference/results',{method:'POST',body:JSON.stringify(payload)});if(!/^G[0-9A-F]{32}$/.test(d.completion_code||''))throw Error('完成码暂未生成，请重试');state.stage='done';state.receipt=d.completion_code;save();done()}catch(e){error('提交失败：'+e.message+'；你的回答仍在当前页面，可以重试。');$('finish').disabled=false}}}
function done(){header('已完成');app.innerHTML=`<div class="panel"><span class="tag">感谢参与</span><h1>两轮体验已完成</h1>${credamoRound?`<p><strong>第一轮 · ${esc(method(state.order[0]))}</strong><br><strong>第二轮 · ${esc(method(state.order[1]))}</strong></p><p>请先复制完成码，再点击问卷弹窗的「继续作答」返回见数，把完成码粘贴到紧接着的一题。</p>`:'<p>请复制完成码，返回 Credamo 粘贴提交。</p>'}${state.receipt?`<p>完成码：<strong>${esc(state.receipt)}</strong></p><button type="button" id="copy-code">复制完成码</button><p id="copy-status" aria-live="polite"></p>`:''}${credamoRound?'':'<div class="actions"><button id="restart">再次体验</button></div>'}</div>`;if($('copy-code'))$('copy-code').onclick=async()=>{try{await navigator.clipboard.writeText(state.receipt);$('copy-status').textContent='已复制';}catch{$('copy-status').textContent='请长按或选中上方完成码复制。';}};if($('restart'))$('restart').onclick=async()=>{try{await recorder.flush();sessionStorage.removeItem(key);location.reload()}catch{if($('copy-status'))$('copy-status').textContent='请先连接网络，保存操作记录后再继续。'}}}
if(credamoRound)credamoScreen();else if(state.stage==='done')done();else if(state.stage==='compare'&&state.rounds.length===2)compare();else if(state.stage==='round'&&state.order.length===2)round();else start();
})();
