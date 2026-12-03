(async()=>{if(!await window.rsStudyReady)return;
'use strict';
// Platform observations and private questionnaire answers are stored separately.
// This preview never infers or fabricates a Human/Agent ground-truth label.
const agentBrowserMode=document.documentElement.dataset.agentBrowser==='true';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Hard publication gate: both a sourced positive price and a validated local image.
const allItems = window.M5_CATALOG.items.filter(p => Number.isFinite(p.price) && p.price > 0 && p.price_status === 'source_crawl_price' && p.images?.[0]?.src && Number.isFinite(p.display_price) && p.display_currency==='CNY');
const priceLabel = p => new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(p.display_price);
let fxReference = window.M5_CATALOG.fx_reference;
// Original fields stay USD; these explicit fields describe what the participant actually saw.
function priceCaption(p) {
 const labels={midpoint:'区间中点参考价',lower_bound:'区间下限参考价',upper_bound:'区间上限参考价',title_exact:'标题标示价'};
 return labels[p.price_method] || (p.price_source_field?'历史'+p.price_source_field:'人民币参考价');
}
const priceRecord = p => ({price:p.price,currency:p.currency,source_price:p.price_status==='experimental_reference'?null:p.price,source_currency:p.currency,
 displayed_price:p.display_price,displayed_currency:p.display_currency,display_price_status:p.display_price_status,
 price_method:p.price_method,price_lower_fen:p.price_lower_fen,price_upper_fen:p.price_upper_fen,price_source_field:p.price_source_field,price_conversion:p.price_conversion,fx_reference:p.currency==='CNY'?null:fxReference});
const ratingLabel = p => Number.isFinite(p.rating) && p.rating > 0 ? `★ ${p.rating.toFixed(1)}${p.rating_count ? ' · '+p.rating_count+' 个评分' : ''}` : '';
const attributesOf = p => Object.fromEntries(Object.entries(p.attributes||{}).filter(([k,v])=>k && Array.isArray(v) && v.some(x=>String(x).trim())));
const itemMap = new Map(allItems.map(p => [p.id, p]));
const SCENES = {baby:'母婴用品',pets:'宠物生活',moving:'搬家家居',sports:'运动户外'};
const SCENE_COPY = {baby:['母婴好物','从喂养到出行，给成长中的每一天多一点准备。'],pets:['宠物生活','吃饭、玩耍、出门，照顾它的日常小事。'],moving:['住进喜欢的生活','收纳、清洁与家居用品，让新家一点点有模样。'],sports:['准备好，动起来','从日常锻炼到户外出行，找到顺手的运动装备。']};
const currentOwner=()=>document.documentElement.dataset.agentBrowser ? 'agent:'+JSON.parse(sessionStorage.getItem('rs_agent_observer')).run : window.rsIdentity?.get()?.participant_id??null;
let STORE_KEY = 'rs_m5_store_v2:'+String(currentOwner()||'anonymous');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
let storageOkay = true;
function load(key, fallback) {try {return JSON.parse(localStorage.getItem(key)) || fallback;} catch {storageOkay=false;return fallback;}}
function ownedStore(){const saved=load(STORE_KEY,null);if(saved)return saved;const old=load('rs_m5_store_v1',{sessions:[]});return {version:1,user_id:'local-'+uid(),sessions:old.sessions.filter(s=>s.recording_owner===currentOwner())};}
let db = ownedStore();
let researchContext = null;
try {researchContext=JSON.parse(sessionStorage.getItem('rs_need_handoff_v1') || 'null');} catch {}
// The remote browser has no participant login. Keep its server-assigned catalog
// and revision when a store link or a reload drops the original query string.
let params=new URLSearchParams(location.search);
if(agentBrowserMode){
 const key='rs_plan_catalog:'+currentOwner();
 const pinned=sessionStorage.getItem(key);
 if(pinned)params=new URLSearchParams(pinned);
 else if(params.get('plan')==='sequential'&&window.studyScenes[params.get('scene')])sessionStorage.setItem(key,params.toString());
 document.querySelector('.store-header .brand').href='catalog.html?'+params;
}
const lockedPlan=window.rsStudyAssignment?.protocol==='shopping-sequential-v1'||(agentBrowserMode&&params.get('plan')==='sequential');
const initialScene=lockedPlan&&!agentBrowserMode ? window.rsStudyAssignment.context.confirmedNeed.lifeContext.id : params.get('scene');
let scene = SCENES[initialScene] ? initialScene : 'baby';
// Both operators load identical scene data. Agent browser uses the local server origin.
let humanLoader=null,humanManifest=null;
{
 document.querySelector('.catalog-total').textContent='商品加载中…';
 $('result-count').textContent='正在加载完整商品库…';
 try{
  humanLoader=window.createHumanCatalogLoader({baseUrl:agentBrowserMode?location.origin:window.SHOPPING_AGENT_API,items:allItems,itemMap,revision:window.rsStudyAssignment?.catalog_revision||params.get('revision')||''});
  humanManifest=await humanLoader.initialize();fxReference=humanManifest.fx_reference;window.M5_CATALOG.fx_reference=fxReference;await humanLoader.load(scene);
  document.querySelector('.catalog-total').textContent=(humanManifest.global_count||Object.values(humanManifest.counts).reduce((a,b)=>a+b,0)).toLocaleString('zh-CN')+' 件商品，慢慢挑';
  window.M5_CATALOG.version='human-expansion-'+humanManifest.revision;
 }catch(e){
  $('result-count').textContent='完整商品库暂时无法连接，请稍后刷新重试。';
  $('product-grid').replaceChildren();$('empty').hidden=true;
  const bar=document.querySelector('.bottom-bar');if(bar)bar.hidden=true;
  return;
 }
}
let searchScope='scene';
let defaultToGlobal=lockedPlan&&!!humanManifest.global_count;
let priceBounds={};
function markPricePreset(){
 const applied=[priceBounds.min_price??'',priceBounds.max_price??''].join(',');
 const chip=$('remove-price'),{min_price:lo,max_price:hi}=priceBounds;
 chip.hidden=lo==null&&hi==null;
 const range=lo==null?'¥'+hi+' 以内':hi==null?'¥'+lo+' 以上':'¥'+lo+' – ¥'+hi;
 chip.textContent=chip.hidden?'':'价格：'+range+' ×';chip.setAttribute('aria-label','移除价格筛选');
 document.querySelectorAll('[data-price]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.price===applied)));
}
function clearPrices(){priceBounds={};$('price-filter')?.reset();markPricePreset();}
let group = '', query = '', sort = 'default', page = 1, shown = [], visible = new Set(), compared = new Set();
let detailOpenedAt = null;
let renderedState=null,renderSerial=0,searchAbort=null,detailSerial=0;
let cart=new Set();
let currentItem = null, pendingChoice = null, variants = {}, pageViewId = '', availableSnapshot = null;
let session, observer,stopPresence=null;
function save() {try {const checkpoint={...db,sessions:db.sessions.slice(-20).map(s=>({...s,events:s.events.slice(-200),local_copy_is_tail:true}))};localStorage.setItem(STORE_KEY,JSON.stringify(checkpoint));} catch {storageOkay=false;window.rsSyncStatus?.('本机空间不足，请保持页面联网保存记录。');}}
function startSession() {
 const previous=db.sessions.at(-1), now=new Date().toISOString();
 session={session_id:'session-'+uid(),user_id:db.user_id,started_at:now,
  session_gap_seconds:previous ? (Date.parse(now)-Date.parse(previous.started_at))/1000 : null,
  recording_owner:document.documentElement.dataset.agentBrowser ? 'agent:'+JSON.parse(sessionStorage.getItem('rs_agent_observer')).run : window.rsIdentity?.get()?.participant_id??null,
  catalog_version:window.M5_CATALOG.version,interface_version:'storefront-20261115-flow4',study_round:window.rsStudyAssignment?.round_index??null,events:[],consideration_steps:[],final_selection:null,
  purchase:{status:'not_observed',item_id:null},status:'open',anchor_source:null,
  research_only:{questionnaire:researchContext,operator_verification:'unverified',agent_connected:false}};
 db.sessions.push(session);sessionStorage.setItem('rs_active_catalog_session',session.session_id);save();event('session_started',{catalog_version:session.catalog_version,interface_version:session.interface_version});
}
function event(type,payload={}) {const record={scope:searchScope,schema_version:'rs-platform-event-v2',event_uuid:uid(),event_id:(session.last_event_id??session.events.at(-1)?.event_id??0)+1,at:new Date().toISOString(),...(window.rsEventClock?.envelope()||{}),viewport:{width:innerWidth,height:innerHeight},type,...payload};session.last_event_id=record.event_id;window.rsSendPlatformEvent(record,session.session_id);session.events.push(record);save();return record;}
window.rsRecordBrowserInteraction=(type,payload)=>{if(session?.status==='open')event(type,{...payload,surface:document.querySelector('dialog[open]')?.id||'page',item_id:document.querySelector('#detail-dialog[open]')?currentItem:null});};
function toast(text){$('toast').textContent=text;$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',3500);}
function activeSession(){if(session.status==='open')return true;toast('这次已结束。可以返回问卷开始下一次。');return false;}
function displayState(){return {page_view_id:pageViewId,...(renderedState||{scene,group,query,sort,page}),
 available_item_ids:shown.map(p=>p.id),viewport_item_ids:[...visible],
 positions:shown.map((p,i)=>({item_id:p.id,page_position:i+1,result_position:((renderedState?.page??page)-1)*18+i+1}))};}
function consider(id,reason,snapshot=displayState(),comparisonGroup=null) {
 if(!activeSession())return;
 const avail=[...new Set([...snapshot.available_item_ids,id])];
 const position=snapshot.positions.find(p=>p.item_id===id);
 const record=event('item_considered',{item_id:id,reason,comparison_group_id:comparisonGroup,exposure_context:snapshot,
  controls:{display_position:position?.result_position??null,repeated_consideration:session.consideration_steps.some(s=>s.item_id===id),promotion:false,sponsored:false}});
 session.consideration_steps.push({k:session.consideration_steps.length+1,item_id:id,at:record.at,event_id:record.event_id,
  available_item_ids:avail,viewport_item_ids:snapshot.viewport_item_ids,
  availability_definition:'rendered_current_page_or_explicit_comparison_set',controls:record.controls});save();
}
function changeScope(scope, words, trigger) {
 if (!activeSession()) return;
 defaultToGlobal=false;
 searchScope = scope;
 group = '';
 page = 1;
 query = words;
 $('query').value = words;
 event('search', {trigger, scope, scene, query, ...priceBounds});
 render();
}
$('search-all-results').onclick = () => changeScope('all', query, 'expand_search');
function renderSceneTabs() {
 const scopeBox=$('search-scopes');
 if(scopeBox)scopeBox.hidden=!humanManifest.global_count;
 scopeBox?.querySelectorAll('[data-scope]').forEach(button=>{
  button.setAttribute('aria-pressed',String(searchScope===button.dataset.scope));
  button.disabled=!defaultToGlobal&&searchScope===button.dataset.scope;
  button.onclick=()=>changeScope(button.dataset.scope, $('query').value.trim(), 'scope_change');
 });
 document.querySelector('#search-form button').textContent=defaultToGlobal?'搜索全库':'搜索';
 $('query').placeholder=defaultToGlobal||searchScope==='all'?'搜索全库商品、品牌、规格':'搜索当前场景的商品、品牌、规格';
 $('scene-heading').textContent=searchScope==='all'?'全库商品':SCENE_COPY[scene][0];$('scene-description').textContent=searchScope==='all'?'按关键词和价格查找各类商品。':SCENE_COPY[scene][1];
 if(lockedPlan){
  $('scene-tabs').textContent=window.studyScenes[scene].label;
  return;
 }
 $('scene-tabs').innerHTML=Object.entries(SCENES).map(([id,label])=>`<button data-scene="${id}" aria-pressed="${searchScope==='scene'&&scene===id}">${label} <small>· ${humanManifest?.counts?.[id]??allItems.filter(p=>p.scene===id).length}</small></button>`).join('');
 $('scene-tabs').querySelectorAll('button').forEach(b=>b.onclick=async()=>{if(!activeSession())return;const next=b.dataset.scene;
  {const buttons=[...$('scene-tabs').querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);try{await humanLoader.load(next);}catch(e){toast(e.message);return;}finally{buttons.forEach(x=>x.disabled=false);}}
  scene=next;searchScope='scene';clearPrices();group='';query='';$('query').value='';page=1;event('scene_filter',{scene});render();});
}
function renderGroups(){$('group-list').hidden=searchScope==='all';$('group-list').previousElementSibling.hidden=searchScope==='all';const counts=humanManifest.groups[scene];
 $('group-list').innerHTML=[['','全部品类'],...Object.entries(counts).map(([g,n])=>[g,g+' · '+n])].map(([g,label])=>`<button data-group="${esc(g)}" aria-pressed="${g===group}">${esc(label)}</button>`).join('');
 $('group-list').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(!activeSession())return;defaultToGlobal=false;group=b.dataset.group;page=1;event('category_filter',{group});render();});}
function highlights(p){return Object.entries(attributesOf(p)).filter(([k,v])=>/材质|品牌|容量|尺寸|规格|适用对象/.test(k)&&v.length<=3).slice(0,2).map(([k,v])=>k+'：'+v.join(' / '));}
function render(){renderSceneTabs();renderGroups();renderProducts();}
async function renderProducts(){
 const serial=++renderSerial;searchAbort?.abort();searchAbort=new AbortController();
 document.querySelectorAll('[data-sort]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sort===sort)));
 const requested={scene,scope:searchScope,group,query,sort,page,...priceBounds};
 observer?.disconnect();$('product-grid').inert=true;$('product-grid').setAttribute('aria-busy','true');$('product-grid').querySelectorAll('button').forEach(b=>b.disabled=true);
 $('pagination').querySelectorAll('button').forEach(b=>b.disabled=true);
 $('result-count').textContent='正在查找商品…';
 $('search-all-results').hidden=true;
 let response;
 try{response=await humanLoader.search(requested,searchAbort.signal);}catch(e){if(e.name!=='AbortError'&&serial===renderSerial){$('result-count').textContent='加载失败，请重新搜索或刷新。';toast(e.message);}return;}
 if(serial!==renderSerial||session.status!=='open')return;
 visible.clear();page=response.page;shown=response.items;renderedState={...requested,page};pageViewId='view-'+uid();
 const pages=response.pages,resultCount=response.total;
 const retrieval={scores:new Map(response.scores.map(s=>[s.item_id,s.score])),matchedCount:response.matched_count,version:response.search_version,mode:response.search_mode};
 $('product-grid').inert=false;$('product-grid').setAttribute('aria-busy','false');
 $('result-count').textContent=searchScope==='all'?(query?'含搜索词的商品 '+resultCount+' 件（含配件及用途描述）':'全库商品 '+resultCount+' 件'):query?`${retrieval.matchedCount?retrieval.matchedCount+' 件相关商品优先，其他商品随后展示':'未找到相关商品，以下为本场景其他商品'} · 共 ${resultCount} 件`:`${resultCount} 件商品 · ${group||'全部品类'}`;
 if(response.product_type){
  const kind=response.product_type==='洗衣机'?'洗衣机整机':response.product_type;
  $('result-count').textContent=resultCount?'找到 '+resultCount+' 件'+kind:
   response.type_absent?(searchScope==='all'?'全库':'当前场景')+'暂无匹配的'+kind+'（不限价也无结果）':'当前价格范围内没有找到'+kind;

 }
 if(response.constrained) $('result-count').textContent=resultCount?'符合搜索条件的商品 '+resultCount+' 件':'暂无同时符合这些条件的商品';
 if(searchScope==='all' && response.query_fallback && response.effective_query){
  $('result-count').textContent += ' · 按“'+response.effective_query+'”查找';
 }
 $('search-all-results').hidden = !(humanManifest.global_count && searchScope==='scene' && query);
 $('empty').hidden=resultCount>0;
 $('product-grid').innerHTML=shown.map((p,i)=>`${query&&(retrieval.scores.get(p.id)||0)<1&&(i===0||(retrieval.scores.get(shown[i-1].id)||0)>=1)?'<p class="search-tail-label" style="grid-column:1 / -1;margin:0;color:#777">其他商品</p>':''}<article class="product-card" data-item="${esc(p.id)}"><button class="image-button" data-open="${esc(p.id)}" aria-label="查看 ${esc(p.title)}"><img src="${esc(p.images[0].src)}" alt="${esc(p.title)}" loading="lazy"></button><div class="card-copy"><span class="category-tag">${esc(p.category)}</span><button class="title-button" data-open="${esc(p.id)}">${esc(p.title)}</button><div class="spec-chips">${highlights(p).map(t=>`<span title="${esc(t)}">${esc(t)}</span>`).join('')}</div><div class="price">${esc(priceLabel(p))}<small class="price-caption">${esc(priceCaption(p))}</small></div><div class="card-bottom"><small>${esc(ratingLabel(p))}</small><button type="button" class="compare-toggle" data-compare="${esc(p.id)}">对比</button><button class="primary" data-cart="${esc(p.id)}">${cart.has(p.id)?'已加入购物车':'加入购物车'}</button></div></div></article>`).join('');
 $('product-grid').querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openItem(b.dataset.open));
 $('product-grid').querySelectorAll('[data-cart]').forEach(b=>b.onclick=()=>toggleCart(b.dataset.cart));
 $('product-grid').querySelectorAll('[data-compare]').forEach(button => {
  button.onclick = () => toggleComparison(button.dataset.compare);
 });
 refreshComparisonButtons();

 $('pagination').innerHTML=`<button id="prev-page" ${page===1?'disabled':''}>上一页</button><span>${page} / ${pages}</span><button id="next-page" ${page===pages?'disabled':''}>下一页</button>`;
 $('prev-page').onclick=()=>changePage(-1);$('next-page').onclick=()=>changePage(1);
 event('results_rendered',{...displayState(),sort_version:response.sort_version,search_version:retrieval.version,search_mode:retrieval.mode,effective_query:response.effective_query??query,query_fallback:!!response.query_fallback,matched_result_count:retrieval.matchedCount,result_count:resultCount,search_scores:shown.map(p=>({item_id:p.id,score:retrieval.scores.get(p.id)??0,query_match:!!query&&(retrieval.scores.get(p.id)||0)>=1})),item_snapshots:shown.map((p,i)=>({item_id:p.id,position:i+1,title:p.title,...priceRecord(p),price_status:p.price_status,review_status:p.review_status,rating_shown:p.rating??null,rating_count_shown:p.rating_count??null,attributes_shown:highlights(p),image_src:p.images[0].src}))});
 observer=new IntersectionObserver(entries=>{const added=[];for(const entry of entries){const id=entry.target.dataset.item;if(entry.isIntersecting&&entry.intersectionRatio>=.5){if(!visible.has(id))added.push(id);visible.add(id);}else visible.delete(id);}if(added.length)event('viewport_exposure',{page_view_id:pageViewId,item_ids:added,visible_item_ids:[...visible],threshold:0.5});},{threshold:0.5});
 $('product-grid').querySelectorAll('.product-card').forEach(el=>observer.observe(el));
 updateCart();
}
function changePage(delta){if(!activeSession())return;page+=delta;event('page_navigation',{page,direction:delta>0?'next':'previous'});renderProducts();$('search-form').scrollIntoView({behavior:'smooth'});}
async function openItem(id,context=displayState()){if(!activeSession())return;const request=++detailSerial;currentItem=null;detailOpenedAt=null;$('detail-body').textContent='正在加载商品详情…';if(!$('detail-dialog').open)$('detail-dialog').showModal();let p;try{p=await humanLoader.detail(id);}catch(e){if(request===detailSerial)$('detail-body').textContent=e.message;return;}if(request!==detailSerial||!$('detail-dialog').open||!activeSession())return;currentItem=id;detailOpenedAt=performance.now();variants={};availableSnapshot=context;consider(id,'detail_open',availableSnapshot);
 const optionHTML=Object.entries(p.variant_options||{}).map(([key,values])=>`<label class="variant-select">${esc(key)}<select data-variant="${esc(key)}"><option value="">请选择 / 暂不确定</option>${values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`).join('');
 const attributes=attributesOf(p);
 $('detail-body').innerHTML=`<div class="detail-layout"><div class="detail-picture"><img src="${esc(p.images[0].src)}" alt="${esc(p.title)}"></div><div class="detail-info"><span class="category-tag">${esc(p.group)}</span><h2>${esc(p.title)}</h2><div class="detail-price"><strong>${esc(priceLabel(p))}</strong><p>${p.price_source_field?esc(priceCaption(p))+' · '+esc(p.price_source_value):'历史价格换算的人民币参考价'}</p></div>${ratingLabel(p)?`<p class="rating">${esc(ratingLabel(p))}</p>`:''}${optionHTML}<div class="detail-actions"><button class="primary" id="choose-item">加入购物车</button></div></div></div>
 ${p.features?.length?`<section class="detail-section"><h3>商品特点</h3><ul>${p.features.filter(Boolean).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section>`:''}
 ${p.description?`<section class="detail-section"><h3>商品描述</h3><p style="white-space:pre-line">${esc(p.description)}</p></section>`:''}
 ${Object.keys(attributes).length?`<section class="detail-section"><h3>规格与属性</h3><table class="spec-table"><tbody>${Object.entries(attributes).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v.map(esc).join(' / ')}</td></tr>`).join('')}</tbody></table></section>`:''}
<section class="detail-section"><h3>买家评价</h3><div id="buyer-reviews"></div></section>
`;
 window.mountDetailNavigation?.($('detail-body'),meta=>{if(currentItem===id&&session?.status==='open')event('detail_section_view',{item_id:id,...meta});});
 $('choose-item').dataset.cart=id;$('choose-item').onclick=()=>toggleCart(id);updateCart();
 $('detail-body').querySelectorAll('[data-variant]').forEach(el=>el.onchange=()=>{variants[el.dataset.variant]=el.value;event('variant_change',{item_id:id,attribute:el.dataset.variant,value:el.value,combination_verified:false});});
 if(!history.state?.detail)history.pushState({detail:id},'',location.pathname+location.search+'#item='+encodeURIComponent(id));
 $('detail-dialog').showModal();if(p.scene==='global')$('buyer-reviews').textContent='暂无评价记录。';else window.showProductReviews?.($('buyer-reviews'),id,meta=>{if(currentItem===id&&session.status==='open')event('detail_section_toggle',{item_id:id,section:'买家评价',open:true,trigger:'content_loaded',visibility:'not_measured',...meta});});
 $('detail-body').querySelectorAll('details').forEach(d=>d.addEventListener('toggle',()=>event('detail_section_toggle',{item_id:id,section:d.querySelector('summary')?.textContent,open:d.open}))); 
}
function closeDialog(id){if(id==='detail-dialog'&&detailScrollTimer)recordDetailScroll();if(id==='detail-dialog')++detailSerial;if(id==='detail-dialog'&&history.state?.detail){history.back();return;}$(id).close();event('back_or_close',{from:id,item_id:id==='detail-dialog'?currentItem:null});}
window.addEventListener('popstate',()=>{if($('detail-dialog').open){++detailSerial;$('detail-dialog').close();event('back_or_close',{from:'detail-dialog',item_id:currentItem,via:'browser_history',elapsed_open_ms:detailOpenedAt===null?null:Math.round(performance.now()-detailOpenedAt)});currentItem=null;}});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeDialog(b.dataset.close));
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('cancel',e=>{if(d.id==='detail-dialog')++detailSerial;if(d.id==='detail-dialog'&&history.state?.detail){e.preventDefault();history.back();}else event('back_or_close',{from:d.id,via:'escape'});}));
function retainedCandidate(id){
 const policy=agentBrowserMode&&window.rsFeedbackCartPolicy;
 return policy?.keepPrior && policy.previous.includes(id);
}
function requestedAdditionsComplete(){
 const policy=agentBrowserMode&&window.rsFeedbackCartPolicy;
 return policy?.maximum!=null && [...cart].filter(id=>!policy.previous.includes(id)).length>=policy.maximum;
}
function updateCart(){
 session.cart=[...cart];save();
 $('cart-open').textContent='购物车（'+cart.size+'） · 最后选一件';
 const complete=requestedAdditionsComplete();
 document.querySelectorAll('[data-cart]').forEach(button=>{
  const added=cart.has(button.dataset.cart);
  button.textContent=added?(agentBrowserMode?'已加入购物车':'已加入 · 点击移除'):complete?'本次已加够':'加入购物车';
  if(agentBrowserMode)button.disabled=added||complete;
 });
}
if(agentBrowserMode)window.rsRefreshCartControls=updateCart;

function refreshComparisonButtons() {
 const button = $('compare-open');
 button.hidden = compared.size === 0;
 button.textContent = '查看对比（' + compared.size + '）';
 for (const toggle of $('product-grid').querySelectorAll('[data-compare]')) {
  const selected = compared.has(toggle.dataset.compare);
  toggle.setAttribute('aria-pressed', String(selected));
  toggle.textContent = selected ? '已勾选对比' : '对比';
 }
}
function toggleComparison(id) {
 if (!activeSession()) return;
 const removing = compared.has(id);
 if (!removing && compared.size >= 4) { toast('每次最多对比 4 件，请先移出一件。'); return; }
 if (removing) compared.delete(id); else compared.add(id);
 session.compared = [...compared];
 event(removing ? 'compare_remove' : 'compare_add', {item_id:id, item_ids:[...compared]});
 refreshComparisonButtons();
}
$('compare-open').onclick = () => {
 if (!activeSession() || !compared.size) return;
 const products = [...compared].map(id => itemMap.get(id)).filter(Boolean);
 const ids = products.map(p => p.id);
 const groupId = 'compare-' + uid();
 const columns = products.map(p => '<th scope="col"><img src="' + esc(p.images[0].src) + '" alt=""><span>' + esc(p.title) + '</span><button type="button" data-uncompare="' + esc(p.id) + '">移出对比</button></th>');
 const specs = [...new Set(products.flatMap(p => Object.keys(attributesOf(p))))];
 const rows = [['参考价',priceLabel],['品牌',p => p.brand],['评分',ratingLabel],
  ...specs.filter(k => k !== '品牌').map(k => [k,p => attributesOf(p)[k]?.join(' / ')])];
 $('compare-body').innerHTML = '<table><thead><tr><th scope="col">商品</th>' + columns.join('') +
  '</tr></thead><tbody>' + rows.map(([label,get]) => '<tr><th scope="row">' + esc(label) + '</th>' +
  products.map(p => '<td>' + esc(get(p) || '—') + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
 $('compare-body').querySelectorAll('[data-uncompare]').forEach(button => {
  button.onclick = () => { toggleComparison(button.dataset.uncompare); closeDialog('compare-dialog'); };
 });
 $('compare-dialog').showModal();
 if (products.length < 2) return;
 const positions = ids.map((item_id, i) => ({item_id, result_position:i+1}));
 const context = {surface:'comparison', available_item_ids:ids, viewport_item_ids:[], positions};
 event('comparison_open',{...context, comparison_group_id:groupId, item_ids:ids,
  item_snapshots:products.map(p => ({item_id:p.id,title:p.title,...priceRecord(p),rating_shown:p.rating??null,rating_count_shown:p.rating_count??null}))});
 for (const id of ids) consider(id, 'explicit_comparison', context, groupId);
};
function toggleCart(id,explicitRemoval=false){if(agentBrowserMode){
 if(cart.has(id)&&(!explicitRemoval||retainedCandidate(id)))return;
 if(!cart.has(id)&&requestedAdditionsComplete()){
  toast('已加够本次要求的候选，请查看购物车');return;
 }
}if(!activeSession())return;const removing=cart.has(id);if(removing)cart.delete(id);else cart.add(id);event(removing?'cart_remove':'cart_add',{item_id:id,cart_item_ids:[...cart],...priceRecord(itemMap.get(id))});updateCart();if(!removing&&$('cart-dialog').open&&!$('cart-dialog').matches(':modal'))$('cart-dialog').close();toast(removing?'已移出购物车':'已加入购物车，可以继续挑选');}
$('cart-open').onclick=()=>{if(!activeSession())return;event('cart_open',{item_ids:[...cart]});$('cart-body').innerHTML=cart.size?[...cart].map(id=>{const p=itemMap.get(id);return `<div class="cart-row"><img src="${esc(p.images[0].src)}" alt=""><div><b>${esc(p.title)}</b><p>${priceLabel(p)}</p><button data-cart-remove="${esc(id)}" ${retainedCandidate(id)?'disabled':''}>${retainedCandidate(id)?'已保留':'移出'}</button> ${agentBrowserMode?'':`<button class="primary" data-final="${esc(id)}">最终选这件</button>`}</div></div>`;}).join(''):'购物车还是空的，先去找找想要的商品。';$('cart-body').querySelectorAll('[data-cart-remove]').forEach(b=>b.onclick=()=>{toggleCart(b.dataset.cartRemove,true);$('cart-dialog').close();$('cart-open').click();});$('cart-body').querySelectorAll('[data-final]').forEach(b=>b.onclick=()=>choose(b.dataset.final));if($('cart-dialog').open)$('cart-dialog').close();cart.size?$('cart-dialog').showModal():$('cart-dialog').show();};
function choose(id){if(!activeSession())return;consider(id,'explicit_final_choice',{available_item_ids:[...cart],viewport_item_ids:[],positions:[...cart].map((item_id,i)=>({item_id,result_position:i+1}))});pendingChoice={item_id:id,variant_options:id===currentItem?{...variants}:{},displayed_price:itemMap.get(id).display_price,currency:'CNY',price_method:itemMap.get(id).price_method,price_lower_fen:itemMap.get(id).price_lower_fen,price_upper_fen:itemMap.get(id).price_upper_fen,source_price:itemMap.get(id).price_status==='experimental_reference'?null:itemMap.get(id).price,source_currency:itemMap.get(id).currency,price_source_field:itemMap.get(id).price_source_field,price_conversion:itemMap.get(id).price_conversion,fx_reference:itemMap.get(id).currency==='CNY'?null:fxReference,price_status:itemMap.get(id).display_price_status};$('choice-title').textContent=itemMap.get(id).title;$('choice-dialog').showModal();event('selection_proposed',pendingChoice);}
$('confirm-choice').onclick=()=>{if(agentBrowserMode)return;if(!activeSession())return;const choice={...pendingChoice,at:new Date().toISOString(),kind:'preview_preference_selection',price_accepted:false};session.final_selection=choice;event('selection_confirmed',choice);finish('selected');};
$('no-selection').onclick=()=>{if(agentBrowserMode)return;if(!activeSession())return;session.final_selection={item_id:null,at:new Date().toISOString(),kind:'explicit_no_selection'};event('no_selection');finish('no_selection');};
function finish(status){finishScroll();++renderSerial;++detailSerial;searchAbort?.abort();stopPresence?.();history.replaceState({},'',location.pathname+location.search);event('session_ended',{status});session.status=status;session.ended_at=new Date().toISOString();save();showOutcome(status);}
function showOutcome(status){document.querySelectorAll('dialog[open]').forEach(d=>d.close());observer?.disconnect();document.querySelector('.bottom-bar').hidden=true;$('outcome').hidden=false;$('outcome').innerHTML='<strong>'+ (status==='selected'?'已记录你的选择':'已记录：这次先不选')+'</strong><p>'+ (status==='selected'?esc(itemMap.get(session.final_selection.item_id).title):'这轮没有选中商品。')+'</p><div id="round-next"></div>';window.showRoundNext?.($('round-next'),{client_id:session.session_id});$('outcome').scrollIntoView({behavior:'smooth'});}
$('new-session').onclick=()=>{if(agentBrowserMode)return;if(session.status==='open'){event('session_ended',{status:'abandoned'});session.status='abandoned';session.ended_at=new Date().toISOString();save();}compared.clear();cart.clear();clearPrices();group='';query='';$('query').value='';page=1;startSession();$('outcome').hidden=true;render();toast('新会话已开始，用户身份保持不变，连接后会自动存到服务器。');};
$('search-form').onsubmit=e=>{e.preventDefault();if(!activeSession())return;query=$('query').value.trim();if(defaultToGlobal&&query){changeScope('all',query,'submit');return;}page=1;event('search',{query,scene,group,...priceBounds});renderProducts();};
document.querySelectorAll('[data-price]').forEach(b=>b.onclick=()=>{
 if(!activeSession())return;
 const [low,high]=b.dataset.price.split(',');
 $('min-price').value=low;$('max-price').value=high;
 $('price-filter').requestSubmit();
});
if($('price-filter')) $('price-filter').onsubmit=e=>{
 e.preventDefault();if(!activeSession())return;
 const low=$('min-price').valueAsNumber, high=$('max-price').valueAsNumber;
 if(Number.isFinite(low)&&Number.isFinite(high)&&low>high){toast('最低价不能高于最高价');return;}
 priceBounds={};
 if(Number.isFinite(low))priceBounds.min_price=low;
 if(Number.isFinite(high))priceBounds.max_price=high;
 query=$('query').value.trim();page=1;
 markPricePreset();if(defaultToGlobal&&query){changeScope('all',query,'price_filter');return;}event('search',{trigger:'price_filter',scene,group,query,...priceBounds});renderProducts();
};
$('remove-price').onclick=()=>{if(!activeSession())return;clearPrices();page=1;event('search',{trigger:'remove_price',scope:searchScope,scene,group,query});renderProducts();};
document.querySelectorAll('[data-sort]').forEach(button=>button.onclick=()=>{
 if(!activeSession())return;
 $('sort').value=button.dataset.sort;$('sort').dispatchEvent(new Event('change'));
});
$('sort').onchange=()=>{if(!activeSession())return;sort=$('sort').value;page=1;event('sort_change',{sort,sort_version:window.catalogSorting.version});renderProducts();};
$('clear-filters').onclick=()=>{if(!activeSession())return;clearPrices();group='';query='';page=1;sort='default';$('query').value='';$('sort').value=sort;event('filters_cleared');render();};
function platformSession(s){return {user_id:s.user_id,session_id:s.session_id,started_at:s.started_at,ended_at:s.ended_at??null,
 session_gap_seconds:s.session_gap_seconds,catalog_version:s.catalog_version,O_us:s.events,
 C_us_ordered:s.consideration_steps.map(k=>k.item_id),C_us_unique:[...new Set(s.consideration_steps.map(k=>k.item_id))],
 consideration_steps:s.consideration_steps,observed_selection:s.final_selection,purchase:s.purchase,
 y_us:null,y_us_status:'正式模型的购买结果尚未观测；不能把预览选择直接当实际购买',status:s.status};}
function exportData(){return {schema_version:'rs-agent-preview-v1',model_reference:'RS_Agent.pdf equations 3-5, 9, 18-27, 29, 40-44',
 warning:'Prototype data only: no real purchases, no verified source anchors, no trained model.',
 fx_reference:fxReference,platform_observations:{user_id:db.user_id,sessions:db.sessions.map(platformSession),items:allItems},
 study_only:db.sessions.map(s=>({session_id:s.session_id,anchor_source:s.anchor_source,...s.research_only})),
 candidate_extraction_rule:'detail_open and explicit_comparison count; list rendering alone does not; repeats retained in ordered C, deduplicated in final-choice set',
 missing_for_training:['verified purchase or agreed final-choice target','verified human anchor sessions','repeats and simultaneous-comparison model rule','price/variant verification']};}
$('open-records').onclick=()=>{$('record-summary').textContent=`本机标识 ${db.user_id.slice(0,16)}… · ${db.sessions.length} 次会话 · ${session.events.length} 条本次事件${storageOkay?'':' · 浏览器存储不可用，请及时导出'}`;$('record-json').textContent=JSON.stringify(platformSession(session),null,2);$('records-dialog').showModal();};
$('export-records').onclick=()=>{const blob=new Blob([JSON.stringify(exportData(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='rs-agent-shopping-preview.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('erase-records').onclick=()=>{if(!confirm('清除这个浏览器中的购物记录？服务器记录和待同步记录不会删除，个人身份保持不变。'))return;db={version:1,user_id:'local-'+uid(),sessions:[]};researchContext=null;try{sessionStorage.removeItem('rs_need_handoff_v1');}catch{}startSession();$('records-dialog').close();compared.clear();$('outcome').hidden=true;render();toast('本机购物记录已清除。');};
document.addEventListener('visibilitychange',()=>{if(session.status==='open')event('visibility_change',{state:document.visibilityState});});
let scrollTimer,detailScrollTimer;
function recordPageScroll(){
 clearTimeout(scrollTimer);scrollTimer=null;
 if(session.status==='open')event('scroll',{y:Math.round(scrollY),page_view_id:pageViewId,visible_item_ids:[...visible]});
}
function recordDetailScroll(){
 clearTimeout(detailScrollTimer);detailScrollTimer=null;
 if(session.status==='open'&&$('detail-dialog').open)event('scroll',{surface:'detail_dialog',item_id:currentItem,y:Math.round($('detail-dialog').scrollTop),viewport_height:$('detail-dialog').clientHeight});
}
function finishScroll(){if(scrollTimer)recordPageScroll();if(detailScrollTimer)recordDetailScroll();}
window.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(recordPageScroll,500);},{passive:true});
$('detail-dialog').addEventListener('scroll',()=>{clearTimeout(detailScrollTimer);detailScrollTimer=setTimeout(recordDetailScroll,350);},{passive:true});
if(researchContext?.confirmedNeed?.currentWords?.want){$('need-context').hidden=false;$('need-text').textContent=researchContext.confirmedNeed.currentWords.want;}
if(window.rsStudyAssignment?.protocol==='shopping-sequential-v1')$('need-context').querySelector('a').hidden=true;

const activeId=sessionStorage.getItem('rs_active_catalog_session');
const last=db.sessions.find(s=>s.session_id===activeId);
if(last&&last.recording_owner===currentOwner()&&last.session_id===window.rsStudyAssignment?.active_client_id&&['selected','no_selection'].includes(last.status)){session=last;}
else if(last?.status==='open' && last.recording_owner===currentOwner() && last.catalog_version===window.M5_CATALOG.version && last.interface_version==='storefront-20261115-flow4' && last.study_round===(window.rsStudyAssignment?.round_index??null) && (last.research_only?.questionnaire?.confirmedNeed?.confirmedAt??null)===(researchContext?.confirmedNeed?.confirmedAt??null)){
 session=last;event('session_resumed',{catalog_version:window.M5_CATALOG.version});
}else{startSession();}
window.addEventListener('rs-identity-changed',()=>{
 // Never upload earlier local browsing or another participant's history under a new identity.
 if(session.recording_owner===currentOwner())return;
 session.status='identity_changed';session.ended_at=new Date().toISOString();save();
 if(!currentOwner()){location.replace('index.html');return;}
 STORE_KEY='rs_m5_store_v2:'+String(currentOwner()||'anonymous');db=ownedStore();
 document.querySelectorAll('dialog[open]').forEach(d=>d.close());compared.clear();cart.clear();startSession();render();
});
window.addEventListener('pagehide',()=>{finishScroll();if(session.status==='open')event('page_exit',{page_view_id:pageViewId});});
if(agentBrowserMode){for(const id of ['new-session','no-selection','confirm-choice','open-records']){$(id).disabled=true;$(id).hidden=true;}document.querySelectorAll('.utility-bar nav,.need-entry').forEach(n=>n.hidden=true);}
compared = new Set(session.compared || []);
const restoreKey=agentBrowserMode?'rs_restore_cart:'+currentOwner().slice(6):null;
const savedCart=restoreKey&&sessionStorage.getItem(restoreKey);
if(savedCart)session.cart=JSON.parse(savedCart);
const restoreIds = [...new Set([...(session.cart || []), ...compared])];
if(restoreIds.some(id=>!itemMap.has(id))){
 try{await humanLoader.restore(restoreIds);}
 catch(e){toast('购物车商品暂时无法加载，请刷新重试。');return;}
}
// Start self-directed visits with the participant's own confirmed task.
if(lockedPlan&&session.status==='open'){
 const words=agentBrowserMode?JSON.parse(sessionStorage.getItem('rs_agent_need:'+currentOwner().slice(6))||'null'):window.rsStudyAssignment?.context?.confirmedNeed?.currentWords;
 if(words?.want&&humanManifest.global_count){
  searchScope='all';query=words.want;$('query').value=query;
  const cap=String(words.budget||'').trim().match(/^(?:[¥￥]\s*)?(\d+(?:\.\d{1,2})?)\s*元?(?:以内|以下)?$/);
  if(cap&&Number(cap[1])>0){priceBounds.max_price=Number(cap[1]);$('max-price').value=cap[1];markPricePreset();}
 }
}
if(session.final_selection?.item_id)await humanLoader.restore([session.final_selection.item_id]);
cart=new Set(session.cart||[]);if(savedCart){save();sessionStorage.removeItem(restoreKey);}if(['selected','no_selection'].includes(session.status)){renderSceneTabs();renderGroups();showOutcome(session.status);}else render();

stopPresence=window.rsStartPresence?.(event,()=>session?.status==='open',()=>({surface:document.querySelector('dialog[open]')?.id||'catalog',item_id:document.querySelector('#detail-dialog[open]')?currentItem:null,page_view_id:pageViewId}));

if(fxReference){$('exchange-note').innerHTML='价格以人民币展示，美元来源商品按 '+esc(fxReference.rate_date)+' 固定汇率换算；不是当前实际售价。';}

// Read-only observer used by the server recorder; never an Agent action tool.
window.rsPlatformSnapshot=()=>({...displayState(),current_item:$('detail-dialog').open?currentItem:null,compared:[...compared],cart:[...cart],last_pointer:window.rsLastPointer||null,visible_text:document.body.innerText.slice(0,24000),last_event_id:session.last_event_id??session.events.at(-1)?.event_id??0,session_id:session.session_id,scroll_y:scrollY});

})();
