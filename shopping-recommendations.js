/* Show only server-ranked products from this participant's confirmed history. */
window.mountShoppingRecommendations=function({loader,open,record,active}){
 const panel=document.getElementById('personal-recommendations'),grid=document.getElementById('recommendation-items');
 const controls=panel.querySelector('.rec-controls'),prev=document.getElementById('rec-prev'),next=document.getElementById('rec-next');
 let serial=0,timer,observer,started=false;
 function sync(){
   const count=grid.children.length;
   controls.hidden=!count;
   if(!count)return;
   const step=grid.firstElementChild.offsetWidth+12;
   const first=Math.round(grid.scrollLeft/step)+1;
   prev.disabled=grid.scrollLeft<=1;
   next.disabled=grid.scrollLeft+grid.clientWidth>=grid.scrollWidth-1;
   const last=next.disabled?count:Math.min(count,first+Math.max(1,Math.floor((grid.clientWidth+12)/step))-1);
   document.getElementById('rec-range').textContent=(first===last?first:first+'–'+last)+' / '+count;
 }
 function move(dir){
   const step=grid.firstElementChild.offsetWidth+12;
   grid.scrollBy({left:dir*step*Math.max(1,Math.floor((grid.clientWidth+12)/step)),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 }
 prev.onclick=()=>move(-1);next.onclick=()=>move(1);
 grid.addEventListener('scroll',sync,{passive:true});
 // Native touch and trackpad scrolling stay in the browser.
 let drag=null,suppressClick=false;
 grid.addEventListener('dragstart',e=>e.preventDefault());
 grid.addEventListener('pointerdown',e=>{
   if(e.pointerType!=='mouse'||e.button!==0||!e.target.closest('.recommendation-card'))return;
   suppressClick=false;
   drag={id:e.pointerId,x:e.clientX,start:grid.scrollLeft,moved:false};
 });
 grid.addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId)return;
   if(!(e.buttons&1)){finishDrag(e);return;}
   const dx=e.clientX-drag.x;
   if(!drag.moved){
     if(Math.abs(dx)<6)return;
     grid.setPointerCapture(e.pointerId);
     drag.moved=true;
     grid.classList.add('dragging');
   }
   grid.scrollLeft=drag.start-dx;
 });
 function finishDrag(e){
   if(drag?.id!==e.pointerId)return;
   suppressClick=drag.moved;
   drag=null;
   grid.classList.remove('dragging');
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])grid.addEventListener(type,finishDrag);
 grid.addEventListener('pointerleave',e=>{if(!drag?.moved)finishDrag(e);});
 grid.addEventListener('click',e=>{
   if(suppressClick&&e.detail){e.preventDefault();e.stopPropagation();}
   suppressClick=false;
 },true);
 new ResizeObserver(sync).observe(grid);
 function clear(){
   document.getElementById('show-recommendations').hidden=true;
   started=false;controls.hidden=true;++serial;clearTimeout(timer);observer?.disconnect();panel.hidden=true;grid.replaceChildren();
 }
 async function update(){
   if(started)return;
   clear();started=true;const ticket=serial;
   const first=window.rsStudyAssignment?.visit?.first_round;
   if(!(first>1))return;
   async function fetchList(){
     if(ticket!==serial||!active())return;
     try{
       const result=await window.rsIdentity.request('/api/participant/shopping/recommendations?history_top10=true');
       if(ticket!==serial||!active())return;
       if(result.ranking_mode!=='item_cosine_visit_v1'||result.first_round!==first||!result.items?.length)return;
       panel.hidden=false;
       const message=panel.querySelector('[role=status]');
       const ids=result.items.map(row=>row.item_id);
       const data=await loader.restore(ids);
       if(ticket!==serial||!active())return;
       grid.replaceChildren();
       message.textContent='';

       const source={entry_source:'recommendation',source:'amazon_review_cf',model_version:result.model_version,history_hash:result.history_hash,
         ranking_mode:result.ranking_mode,history_only:!!result.history_only,query:result.query,max_price:result.max_price,catalog_revision:result.catalog_revision,available_item_ids:ids};
       const positions=new Map(result.items.map((row,i)=>[row.item_id,{item_id:row.item_id,result_position:i+1,page_position:i+1,candidate_rank:row.candidate_rank}]));
       const exposed=new Set(),visible=new Set();
       observer=new IntersectionObserver(entries=>{
         if(ticket!==serial||!active())return;
         for(const e of entries){
           const id=e.target.dataset.item;
           if(!e.isIntersecting||e.intersectionRatio<.5){visible.delete(id);continue;}
           visible.add(id);
           if(exposed.has(id))continue;exposed.add(id);
           record('recommendation_exposure',{...source,...positions.get(id)});
         }
       },{threshold:.5});
       const byId=new Map(data.map(p=>[p.id,p]));
       for(const id of ids){
         const p=byId.get(id);if(!p)continue;
         const rank=positions.get(p.id).result_position;
         const card=document.createElement('button');card.type='button';card.className='recommendation-card';card.dataset.item=p.id;card.dataset.rank=rank;card.setAttribute('aria-label','推荐第'+rank+'名，'+p.title+'，'+p.display_price.toFixed(2)+'元');
         const img=document.createElement('img');img.alt='暂无商品图';img.loading='lazy';img.src=p.images[0].src;
         const name=document.createElement('span');name.textContent=p.title;
         const price=document.createElement('strong');price.textContent='¥'+p.display_price.toFixed(2);
         card.append(img,name,price);grid.append(card);observer.observe(card);
         card.onclick=()=>{
           const context={...source,positions:[...positions.values()],viewport_item_ids:ids.filter(id=>visible.has(id))};
           record('recommendation_click',{...source,...positions.get(p.id)});open(p.id,context);
         };
       }
       panel.hidden=!grid.children.length;
       document.getElementById('show-recommendations').hidden=panel.hidden;
       sync();
     }catch(e){
       if(ticket!==serial||!active())return;
       panel.hidden=false;const msg=panel.querySelector('[role=status]');msg.textContent='暂时无法加载推荐。';
       const retry=document.createElement('button');retry.type='button';retry.textContent='重试';retry.onclick=()=>{clear();update();};msg.append(retry);
     }
   }
   await fetchList();
 }
 return {update,clear};
};
