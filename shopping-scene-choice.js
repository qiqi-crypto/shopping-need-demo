/* Catalog-based shopping history belongs to the participant, apart from the orders they place here. */
(() => {
 const el=id=>document.getElementById(id);
 let owner, assigned, history, revision, loader, page=1, pages=1, query='', serial=0;
 let selected=new Map(), results=[], submitting=false;
 let sceneConfirmed=false, offerTime='', choosing=false;
 const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
 const draftKey=()=>'rs101-history:'+owner;
 const sameOwner=()=>owner && owner===window.rsIdentity.get()?.participant_id;
 function saveDraft(){
   if(!sameOwner() || history?.status==='confirmed')return;
   sessionStorage.setItem(draftKey(),JSON.stringify({revision,items:[...selected.values()]}));
 }
 function displayScene(result){
   if(!Number.isFinite(result.study_budget_cny)||!result.scene?.story){
     throw Error('场景暂未载入，请稍后重试。');
   }
   assigned=result.scene;history=result.history;revision=result.revision;
   sceneConfirmed=result.scene_confirmed;offerTime=result.offer_time;
   el('assigned-title').textContent=assigned.label;
   el('assigned-story').textContent=assigned.story;
   el('assigned-examples').textContent='不知道从哪开始？可以想想'+assigned.suggestions.slice(0,3).join('、')+'，也可以说说你自己想买的东西。';
   el('plan-budget').textContent=result.study_budget_cny.toLocaleString('zh-CN')+' 元';
   el('assigned-card').hidden=false;el('claim-scene').hidden=true;
   el('budget-section').hidden=false;el('life-next').hidden=false;
   el('life-next').textContent=sceneConfirmed?'下一步：勾选买过的商品 →':'符合，继续 →';
   el('scene-reroll').hidden=sceneConfirmed;
 }
 async function chooseScene(action){
   if(choosing)return;
   choosing=true;el('life-error').hidden=true;
   const controls=['claim-scene','life-next','scene-reroll','jump-scenes'].map(el);
   controls.forEach(control=>control.disabled=true);
   try{
     const identity=await window.rsIdentity.ensure();
     const result=await window.rsIdentity.request('/api/participant/shopping/scenario',
       {action,scenario_id:assigned?.scenario_id||'',offer_time:offerTime});
     if(identity.participant_id!==window.rsIdentity.get()?.participant_id)return;
     if(action==='offer'){
       owner=identity.participant_id;
       const draft=JSON.parse(sessionStorage.getItem(draftKey())||'null');
       const items=result.history?.items?.map(i=>({id:i.item_id,title:i.title_snapshot,relation:i.relation})) ||
         (draft?.revision===result.revision?draft.items:[]) || [];
       selected=new Map(items.map(i=>[i.id,i]));
     }
     const previous=assigned?.scenario_id;
     displayScene(result);
     if(action==='confirm'&&sceneConfirmed&&assigned.scenario_id===previous){
       openHistory();
     }else{
       el('assigned-title').focus();
     }
   }catch(e){
     el('life-error').textContent=e.message||'暂时无法读取场景，请重试。';
     el('life-error').hidden=false;
   }finally{
     controls.forEach(control=>control.disabled=false);
     choosing=false;
   }
 }
 function openHistory(){
   el('order-image-error').hidden=true;setStep('history');drawSelection();browse();
 }
 function drawSelection(){
   const locked=history?.status==='confirmed';
   el('history-count').textContent='已选 '+selected.size+' 件'+(locked?' · 已确认':' · 至少选择 5 件');
   el('history-next').disabled=selected.size<5 || submitting;
   el('picked-list').replaceChildren(...[...selected.values()].map(item=>{
     const li=document.createElement('li');li.append(text('span',item.title));
     if(locked){li.append(text('small',item.relation==='same'?'买过这款':'买过相似款'));return li;}
     const label=document.createElement('label'),choice=document.createElement('select');
     choice.append(new Option('买过相似款','similar'),new Option('买过这款','same'));choice.value=item.relation;
     choice.setAttribute('aria-label',item.title+' 的购买情况');
     choice.onchange=()=>{item.relation=choice.value;saveDraft();};label.append(choice);
     const remove=text('button','移除');remove.type='button';remove.onclick=()=>toggle(item);
     li.append(label,remove);return li;
   }));
   for(const check of el('history-products').querySelectorAll('input')){
     check.checked=selected.has(check.value);check.disabled=locked;
   }
 }
 function toggle(item){
   if(submitting||history?.status==='confirmed')return;
   if(selected.has(item.id))selected.delete(item.id);
   else if(selected.size<100)selected.set(item.id,{id:item.id,title:item.title,relation:'similar'});
   saveDraft();drawSelection();
 }
 function drawResults(items){
   el('history-products').replaceChildren(...items.map(item=>{
     const label=document.createElement('label');label.className='history-product';
     const check=document.createElement('input');check.type='checkbox';check.value=item.id;
     check.checked=selected.has(item.id);check.disabled=history?.status==='confirmed';check.onchange=()=>toggle(item);
     const image=document.createElement('img');image.alt='';image.loading='lazy';image.src=item.images[0].src;
     label.append(check,image,text('span',item.title),text('strong','¥'+item.display_price.toFixed(2)));
     return label;
   }));
 }
 async function browse(){
   const ticket=++serial;el('history-products').replaceChildren();el('history-pages').hidden=true;
   el('history-search-status').textContent='正在读取商品…';
   try{
     if(!loader){loader=createHumanCatalogLoader({baseUrl:window.SHOPPING_AGENT_API,revision,items:[],itemMap:new Map()});}
     if(!loader.isLoaded(assigned.id))await loader.initialize();
     let count;
     if(!query && page===1){
       const seeds=assigned.example_ids;
       const data=await window.rsIdentity.request('/api/catalog/items?'+new URLSearchParams({revision,ids:seeds.join(',')}));
       const first=await loader.search({scene:assigned.id,scope:'all',query:'',page:1,sort:'default'});
       if(ticket!==serial)return;
       const examples=new Map(data.items.map(i=>[i.id,{...i,images:i.images.map(im=>({...im,src:new URL(im.src,window.SHOPPING_AGENT_API+'/').href}))}]));
       results=[...new Map([...examples.values(),...first.items].map(i=>[i.id,i])).values()];
       pages=first.pages;count=first.total;
     }else{
       const res=await loader.search({scene:assigned.id,scope:'all',query,page,sort:'default'});
       if(ticket!==serial)return;
       results=res.items;pages=res.pages;count=res.total;
     }
     drawResults(results);el('history-search-status').textContent=query?(count?'找到 '+count+' 件商品':'没有找到商品，试试其他关键词。'):'可直接勾选，也可以搜索全库。';
     el('history-pages').hidden=pages<=1;el('history-prev').disabled=page<=1;el('history-more').disabled=page>=pages;
     el('history-page-number').textContent=page+' / '+pages;
   }catch(e){if(ticket===serial)el('history-search-status').textContent='暂时无法读取商品，请点击搜索重试。';}
 }
 el('claim-scene').onclick=()=>chooseScene('offer');
 el('jump-scenes').onclick=()=>{if(assigned)el('assigned-title').focus();else chooseScene('offer');};
 el('scene-reroll').onclick=()=>{if(sameOwner()&&!sceneConfirmed)chooseScene('reroll');};
 el('life-next').onclick=()=>{
   if(!assigned||!sameOwner()||choosing)return;
   if(sceneConfirmed)openHistory();
   else chooseScene('confirm');
 };
 el('history-back').onclick=()=>setStep('life');
 el('history-search').onsubmit=e=>{e.preventDefault();query=el('history-query').value.trim();page=1;browse();};
 el('history-prev').onclick=()=>{if(page>1){page--;browse();}};
 el('history-more').onclick=()=>{if(page<pages){page++;browse();}};
 el('history-next').onclick=async()=>{
   if(submitting||selected.size<5||!sameOwner())return;
   submitting=true;el('history-panel').inert=true;drawSelection();el('order-image-error').hidden=true;
   try{
     history=await window.rsIdentity.request('/api/participant/shopping/history',{revision,generation:history?.generation||0,items:[...selected.values()].map(i=>({item_id:i.id,relation:i.relation}))});
     if(!sameOwner())return;
     const items=history.items.map(i=>({name:i.title_snapshot,catalogItemId:i.item_id,productMatch:{kind:i.relation==='same'?'exact':'similar',itemId:i.item_id,title:i.title_snapshot,revision}}));
     const draft={id:crypto.randomUUID(),owner,history:{context:assigned,method:'catalog_selection',items,capturedAt:new Date().toISOString()}};
     sessionStorage.setItem('rs_plan_draft_v1',JSON.stringify(draft));sessionStorage.removeItem(draftKey());
     location.href='moving.html?v=team-budget1&entry='+encodeURIComponent(draft.id);
   }catch(e){el('order-image-error').textContent=e.message || '保存失败，请重试。';el('order-image-error').hidden=false;}
   finally{submitting=false;el('history-panel').inert=false;drawSelection();}
 };
 window.addEventListener('rs-identity-changed',()=>{if(owner&&!sameOwner())location.reload();});
})();
