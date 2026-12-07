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
      const priceMatch = description.match(/(?:[¥￥]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|块钱|块))/);
      const price = priceMatch ? Number(priceMatch[1] || priceMatch[2]) : null;
      const details = description.replace(priceMatch?.[0] || '', '').split(/[，,、；;。]/).map(s => s.trim()).filter(Boolean);
      const name = (details[0] || '').replace(/(?:价格|大约|大概|约)$/, '').trim();
      if (!name) { status.textContent='请补充商品名称。'; return; }
      const params = {scene:'moving',scope:'all',sort:'default',page:1};
      const brand = byId('past-brand').value.trim();
      const specific = [name,...details.slice(1),brand].filter(Boolean).join(' ');
      const bottle = /^(?:婴儿|宝宝|新生儿)?奶瓶$/.test(name);
      const terms = [...new Set([specific,name,...(bottle ? ['婴儿奶瓶','宽口径奶瓶'] : [])])];
      const results = await Promise.all(terms.map(term => catalog.search({...params,query:term},controller.signal)));
      const items = [...new Map(results.flatMap(result => result.items).map(item => [item.id,item])).values()];
      const normalize = text => text.toLowerCase().replace(/毫升/g,'ml').replace(/厘米/g,'cm').replace(/\s/g,'');
      const traits = [...new Set([...details.slice(1),brand,...(description.match(/透明|玻璃|不锈钢|陶瓷|硅胶|塑料|黑色|白色|粉色|蓝色/g) || [])].map(normalize).filter(Boolean))];
      function score(item) {
        const text = normalize(item.title + JSON.stringify(item.attributes || {}));
        const matches = traits.filter(trait => text.includes(trait)).length;
        const priceDistance = price > 0 ? Math.abs(item.display_price - price) / Math.max(item.display_price,price) : 0;
        return matches - priceDistance;
      }
      if(request!==sequence)return;
      const relevant = bottle ? items.filter(item => /奶瓶/.test(item.title) && !/储物|储藏|收纳|整理盒|加热器|温奶器|暖奶器|消毒器|奶瓶刷|清洁刷|清洗刷|奶瓶套[，, ]|保护套装饰|晾干架|纪念品|蜡烛|装饰品|清洗剂|奶瓶架|酸奶瓶|酸奶空瓶|奶吧|储奶袋/.test(item.title)) : items;
      const candidates=relevant.sort((a,b)=>score(b)-score(a)).slice(0,3);
      status.textContent=candidates.length?'请比较款式和规格，选最接近的一件。':'没有搜到候选，可以直接保留描述。';
      const ids=candidates.map(p=>p.id);
      function choose(kind,p,shared=''){
        const dialog=byId('match-confirm');
        const note=byId('confirm-note');
        note.value='';
        byId('similar-notes').hidden=kind!=='similar';
        byId('confirm-title').textContent=kind==='none'?'只记下你写的描述？':kind==='exact'?'确认你买过这一款？':'把这款记为最接近的商品？';
        byId('confirm-product').textContent=p?.title || description;
        const count=historyEditId ? pastItems.length : pastItems.length+1;
        byId('confirm-next').textContent=count<5 ? '记下后，再描述 '+(5-count)+' 件买过的商品就能开始购物。' : '记下后就可以填写第一个购物需求，也可以继续补充商品。';
        byId('cancel-match').onclick=()=>dialog.close();
        byId('confirm-match').onclick=()=>{
          selection={kind,itemId:p?.id||null,title:p?.title||'',shared:note.value.trim(),revision:manifest.revision,candidateIds:ids,query};
          dialog.close();
          if(saveHistory()){
            const next=count<5 ? byId('past-item') : byId('history-next');
            next.focus();
          }
        };
        dialog.showModal();
      }
      allowDescription=candidates.length===0;
      for(const p of candidates){
        const card=document.createElement('article');card.className='past-card';
        const img=document.createElement('img');img.src=p.images[0].src;img.width=80;img.height=80;img.style.objectFit='contain';img.alt='';
        const title=document.createElement('strong');title.textContent=p.title;
        const specs=document.createElement('p');specs.textContent=Object.entries(p.attributes||{}).slice(0,5).map(([k,v])=>k+'：'+[].concat(v).join(' / ')).join('　');
        const priceLabel=document.createElement('p');priceLabel.textContent='商城参考价 ¥'+p.display_price.toFixed(2);
        const closest=button('最接近这款',()=>choose('similar',p));
        closest.className='primary';
        card.append(img,title,priceLabel,specs,closest);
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
