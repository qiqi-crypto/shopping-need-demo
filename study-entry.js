(async()=>{
 const go=document.getElementById('start'),status=document.getElementById('entry-status');
 const proceed=()=>location.replace('index.html');
 go.onclick=proceed;
 document.getElementById('restore-entry').onclick=()=>document.getElementById('identity-connect').click();
 async function route(){
  if(!window.rsIdentity.get()){proceed();return;}
  try{
   const study=await window.rsIdentity.request('/api/participant/study');
   if(study.completed){location.replace('completed.html');return;}
   if(study.protocol==='shopping-sequential-v1'){location.replace('moving.html?resume=1');return;}
   sessionStorage.setItem('rs_study_entry',JSON.stringify(study));
   sessionStorage.setItem('rs_need_handoff_v1',JSON.stringify(study.context));
   const scene=study.context?.confirmedNeed?.lifeContext?.id||'baby';
   location.replace((study.arm==='agent_browser'?'agent.html':'catalog.html')+'?scene='+encodeURIComponent(scene));
  }catch(e){
   if(e.status===404){proceed();return;}
   status.textContent='暂时无法读取购物进度，请重试。';go.onclick=route;go.textContent='重新连接';
  }
 }
 window.addEventListener('rs-identity-changed',route);
 await route();
})();
