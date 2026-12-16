/* Show only server-ranked products from this participant's confirmed history. */
window.mountShoppingRecommendations=function({loader,open,record,active}){
 const panel=document.getElementById('personal-recommendations'),grid=document.getElementById('recommendation-items');
 let serial=0,timer,observer;
 function clear(){
   ++serial;clearTimeout(timer);observer?.disconnect();panel.hidden=true;grid.replaceChildren();
 }
 async function update(filters){
   clear();const ticket=serial;
   panel.hidden=false;
   panel.querySelector('[role=status]').textContent='正在读取你的推荐…';
   async function fetchList(){
     if(ticket!==serial||!active())return;
     try{
       const params=new URLSearchParams({query:filters.query||''});
       for(const key of ['min_price','max_price'])if(filters[key]!=null)params.set(key,filters[key]);
       const result=await window.rsIdentity.request('/api/participant/shopping/recommendations?'+params);
       if(ticket!==serial||!active())return;
       if(result.status==='no_history'){
         panel.querySelector('[role=status]').textContent='还没有已确认的历史商品。';
         return;
       }
       panel.hidden=false;
       const message=panel.querySelector('[role=status]');
       if(result.status==='preparing'){
         message.textContent='正在根据你勾选的历史商品准备推荐。';timer=setTimeout(fetchList,4000);return;
       }
       if(!result.items?.length){message.textContent='当前需求和预算下，暂时没有匹配的个性化推荐。';return;}
       const ids=result.items.map(row=>row.item_id);
       const data=await loader.restore(ids);
       if(ticket!==serial||!active())return;
       grid.replaceChildren();
       message.textContent=result.history_only?'当前搜索没有匹配的个人推荐，以下是价格范围内的历史偏好推荐。':'';

       const source={entry_source:'recommendation',source:'amazon_review_cf',model_version:result.model_version,history_hash:result.history_hash,
         history_only:!!result.history_only,query:result.query,max_price:result.max_price,catalog_revision:result.catalog_revision,available_item_ids:ids};
       const positions=new Map(result.items.map((row,i)=>[row.item_id,{item_id:row.item_id,result_position:i+1,page_position:i+1,candidate_rank:row.candidate_rank}]));
       const exposed=new Set();
       observer=new IntersectionObserver(entries=>{
         if(ticket!==serial||!active())return;
         for(const e of entries)if(e.isIntersecting&&e.intersectionRatio>=.5){
           const id=e.target.dataset.item;if(exposed.has(id))continue;exposed.add(id);
           record('recommendation_exposure',{...source,...positions.get(id)});
         }
       },{threshold:.5});
       for(const p of data){
         const card=document.createElement('button');card.type='button';card.className='recommendation-card';card.dataset.item=p.id;
         const img=document.createElement('img');img.alt='';img.loading='lazy';img.src=p.images[0].src;
         const name=document.createElement('span');name.textContent=p.title;
         const price=document.createElement('strong');price.textContent='¥'+p.display_price.toFixed(2);
         card.append(img,name,price);grid.append(card);observer.observe(card);
         card.onclick=()=>{
           const context={...source,positions:[...positions.values()],viewport_item_ids:[...exposed]};
           record('recommendation_click',{...source,...positions.get(p.id)});open(p.id,context);
         };
       }
     }catch(e){
       if(ticket!==serial||!active())return;
       panel.hidden=false;const msg=panel.querySelector('[role=status]');msg.textContent='暂时无法加载推荐。';
       const retry=document.createElement('button');retry.type='button';retry.textContent='重试';retry.onclick=()=>update(filters);msg.append(retry);
     }
   }
   await fetchList();
 }
 return {update,clear};
};
