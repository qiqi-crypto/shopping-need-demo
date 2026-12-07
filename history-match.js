(() => {
  const byId = id => document.getElementById(id);
  const output = byId('match-output');
  const status = byId('match-status');
  let selection = null, sequence = 0, catalog, timer, controller, allowDescription = false;
  function clear() {
    ++sequence;
    clearTimeout(timer);controller?.abort();allowDescription=false;
    byId('history-error').hidden=true;
    selection = null;
    output.replaceChildren();
    status.textContent = '';
  }
  function restore(match) {
    clear();
    selection = match || null;
    if(!selection && byId('past-item').value.trim()) schedule();
    if (selection) status.textContent = {exact:'已确认同款',similar:'已确认相似之处',none:'已确认没有同款'}[selection.kind] || '';
  }
  function button(label, fn) {
    const b=document.createElement('button');
    b.type='button'; b.className='ghost'; b.textContent=label; b.onclick=fn;
    return b;
  }
  async function search() {
    const request = sequence;
    const description = byId('past-item').value.trim();
    if (!description) {status.textContent='请先描述你买过的商品。';return;}
    status.textContent='正在全库查找…';
    try {
      if (!catalog) catalog=createHumanCatalogLoader({baseUrl:window.SHOPPING_AGENT_API,items:[],itemMap:new Map()});
      const manifest=await catalog.initialize();
      if(request!==sequence)return;
      controller=new AbortController();
      const query=[description,byId('past-brand').value.trim()].filter(Boolean).join(' ').slice(0,300);
      const result=await catalog.search({scene:'moving',scope:'all',query,sort:'default',page:1},controller.signal);
      if(request!==sequence)return;
      const candidates=result.items.slice(0,3);
      status.textContent=candidates.length?'请比较款式和规格，选最接近的一件。':'没有搜到候选，可以直接保留描述。';
      const ids=candidates.map(p=>p.id);
      function choose(kind,p,shared=''){
        selection={kind,itemId:p?.id||null,title:p?.title||'',shared,revision:manifest.revision,candidateIds:ids,query};
        byId('history-error').hidden=true;
        output.replaceChildren();
        status.textContent=kind==='none'?'已保留原始描述':(kind==='exact'?'已确认同款 · ':'已确认相似 · ')+p.title+(shared?'（'+shared+'）':'');
      }
      allowDescription=candidates.length===0;
      for(const p of candidates){
        const card=document.createElement('article');card.className='past-card';
        const img=document.createElement('img');img.src=p.images[0].src;img.width=80;img.height=80;img.style.objectFit='contain';img.alt='';
        const title=document.createElement('strong');title.textContent=p.title;
        const specs=document.createElement('p');specs.textContent=Object.entries(p.attributes||{}).slice(0,5).map(([k,v])=>k+'：'+[].concat(v).join(' / ')).join('　');
        card.append(img,title,specs,button('就是这款',()=>choose('exact',p)),button('最接近这款',()=>{
          choose('similar',p);
          const shared=document.createElement('input');
          shared.maxLength=120;shared.placeholder='哪里相似？（选填）';
          shared.setAttribute('aria-label','相似之处（选填）');
          shared.oninput=()=>{selection.shared=shared.value.trim();};
          output.append(shared);
        }));
        output.append(card);
      }
      if(candidates.length)output.append(button('都不符合，保留我的描述',()=>choose('none',null)));
    }catch(e){
      if(request!==sequence)return;
      allowDescription=true;
      status.textContent='暂时无法读取商品。可以重试，也可以记下描述。';
      output.append(button('重试',schedule));
    }
  }
  function schedule(){
    clear();
    if(!byId('past-item').value.trim())return;
    status.textContent='正在匹配商品…';
    timer=setTimeout(search,550);
  }
  for(const id of ['past-item','past-brand']){
    const field=byId(id);
    field.addEventListener('compositionstart',clear);
    field.addEventListener('input',e=>{if(!e.isComposing)schedule();});
    field.addEventListener('compositionend',schedule);
  }
  window.historyMatch={clear,restore,get:()=>selection,canSave:()=>!!selection||allowDescription};
})();
