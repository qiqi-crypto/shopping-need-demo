/* Advance only after the server has the current round's terminal choice. */
window.showRoundNext=async function(container,reference){
 if(!window.rsIdentity?.get())return;
 const button=document.createElement('button');button.className='outcome-return primary';
 const status=document.createElement('p');status.setAttribute('role','status');
 button.textContent='正在保存本轮…';button.disabled=true;container.append(status,button);
 async function prepare(){
  button.disabled=true;status.textContent='';
  try{
   if(reference.client_id){const pending=await window.rsDrainPlatformEvents?.();if(pending?.pending)throw Error('保存尚未完成，请重试');}
   const a=await window.rsIdentity.request('/api/participant/study/complete',reference);
   sessionStorage.setItem('rs_study_entry',JSON.stringify(a));
   if(a.protocol==='shopping-sequential-v1'){
    button.textContent='继续下一件购物需求 →';status.textContent='这件需求已保存。你可以继续添加下一件，并重新选择购物方式。';
    if(a.visit){
     const finished=a.visit.phase==='finished';
     button.textContent=finished?'领取完成码':a.visit.phase==='waiting'?'查看回访时间和回访码':'继续挑选或结束本次访问';
     status.textContent=finished?'8 个需求都已记录。':a.visit.phase==='waiting'?'今天已完成 3 件，请保存回访信息。':'本次已完成 '+a.visit.count+' 件。你可以今天结束，或继续挑选，最多 3 件。';
    }
    button.disabled=false;button.onclick=()=>{sessionStorage.removeItem('shopping_agent_session');sessionStorage.removeItem('rs_active_catalog_session');location.href='moving.html?v=visit3';};return;
   }
   button.textContent=a.completed?'领取参与码，返回 Credamo →':'继续第二轮：'+(a.arm==='agent_browser'?'购物助手代挑':'自己挑选')+' →';
   status.textContent=a.completed?'两轮购物已完成。下一步复制参与码，填回 Credamo 问卷。':'第一轮已完成。下一轮沿用这次购买需求，请重新挑选。';
   button.disabled=false;button.onclick=()=>{
    sessionStorage.removeItem('shopping_agent_session');sessionStorage.removeItem('rs_active_catalog_session');
    location.href=a.completed?'completed.html?v=20261126-open2':(a.arm==='agent_browser'?'agent.html':'catalog.html')+location.search;
   };
  }catch(e){status.textContent=e.message;button.textContent='重试保存，继续下一步';button.disabled=false;button.onclick=prepare;}
 }
 await prepare();
};
