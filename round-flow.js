/* Advance only after the server has the current round's terminal choice. */
window.showRoundNext=async function(container,reference){
 if(!window.rsIdentity?.get())return;
 const dialog=document.createElement('dialog');
 dialog.className='round-complete';
 dialog.setAttribute('aria-labelledby','round-complete-title');
 const heading=document.createElement('h2');
 heading.id='round-complete-title';
 heading.textContent='正在保存你的选择…';
 const actions=document.createElement('div');
 const close=document.createElement('button');
 close.type='button';close.textContent='返回查看';close.className='round-close';
 close.onclick=()=>dialog.close();
 const reopen=document.createElement('button');
 reopen.type='button';reopen.className='primary';reopen.textContent='查看下一步';
 reopen.onclick=()=>dialog.showModal();
 container.replaceChildren(reopen);
 dialog.append(heading,actions,close);document.body.append(dialog);
 container=actions;
 dialog.showModal();
 const button=document.createElement('button');button.className='outcome-return primary';
 const status=document.createElement('p');status.setAttribute('role','status');
 button.textContent='正在保存本轮…';button.disabled=true;container.append(status,button);
 async function prepare(){
  button.disabled=true;status.textContent='';
  try{
   if(reference.client_id){
    for(let attempt=0;;attempt++){
     try{
      const pending=await window.rsDrainPlatformEvents?.();
      if(pending?.pending)throw Error('保存尚未完成，请重试');
      break;
     }catch(error){
      if(attempt>=1)throw error;
      status.textContent='正在重新同步本轮浏览记录…';
      await new Promise(resolve=>setTimeout(resolve,1000));
     }
    }
   }
   const a=await window.rsIdentity.request('/api/participant/study/complete',reference);
   heading.textContent=a.visit?.phase==='open'?'还想再挑一件吗？':'本轮已完成';
   sessionStorage.setItem('rs_study_entry',JSON.stringify(a));
   if(a.protocol==='shopping-sequential-v1'){
    button.textContent='继续下一件购物需求 →';status.textContent='这件需求已保存。你可以继续添加下一件，并重新选择购物方式。';
    if(a.visit){
     const finished=a.visit.phase==='finished';
     button.textContent=finished?'查看订单':a.visit.phase==='waiting'?'查看订单或开始回访':'继续挑选或结束本次访问';
     status.textContent=finished?'8 个需求都已记录。':a.visit.phase==='waiting'?'本次订单已保存。下次打开商城即可回访。':'本次已完成 '+a.visit.count+' 件。你可以今天结束，或继续挑选，最多 3 件。';
    }
    function goToPlan(){
     sessionStorage.removeItem('trialsh1_shopping_agent_session');
     sessionStorage.removeItem('rs_active_catalog_session');
     location.href='moving.html?v=instant1'+(a.visit?.phase==='open'?'#task-form':'');
    }
    if(a.visit?.phase==='open'){
     const stop=document.createElement('button');
     stop.type='button'; stop.className='round-stop'; stop.textContent='提前结束本次访问';
     const left=Math.min(3-a.visit.count,8-a.task_count);
     heading.textContent='本次已完成 '+a.visit.count+' 个需求';
     status.textContent='本次还可以完成 '+left+' 个不同的需求。已保存的订单和剩余预算会保留。';
     button.textContent='继续填写本次第 '+(a.visit.count+1)+' 个需求 →';
     container.append(stop);
     stop.onclick=async()=>{
      if(!window.confirm('本次还可以完成 '+left+' 个需求。确认提前结束本次访问吗？下次打开商城即可回访。'))return;
      stop.disabled=button.disabled=true;
      try{
       await window.rsIdentity.request('/api/participant/sequential/end-visit',{study_id:a.assigned_at,first_round:a.visit.first_round,last_round:a.task_count});
       goToPlan();
      }catch(e){status.textContent=e.message;stop.disabled=button.disabled=false;}
     };
    }
    button.disabled=false;button.onclick=goToPlan;button.focus();return;
   }
   button.textContent=a.completed?'领取参与码，返回 Credamo →':'继续第二轮：'+(a.arm==='agent_browser'?'购物助手代挑':'自己挑选')+' →';
   status.textContent=a.completed?'两轮购物已完成。下一步复制参与码，填回 Credamo 问卷。':'第一轮已完成。下一轮沿用这次购买需求，请重新挑选。';
   button.disabled=false;button.onclick=()=>{
    sessionStorage.removeItem('trialsh1_shopping_agent_session');sessionStorage.removeItem('rs_active_catalog_session');
    location.href=a.completed?'completed.html?v=20261126-open2':(a.arm==='agent_browser'?'agent.html':'catalog.html')+location.search;
   };
  }catch(e){heading.textContent='记录尚未保存';status.textContent=e.message;button.textContent='重试保存，继续下一步';button.disabled=false;button.onclick=prepare;}
 }
 await prepare();
};
