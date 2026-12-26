/* Shared identity for self-browsing and Agent. Personal recovery code never enters telemetry. */
(() => {
 const key='trialsh1_rs_participant_v2',API=window.SHOPPING_AGENT_API||location.origin;
 let identity=null;try{identity=JSON.parse(localStorage.getItem(key)||'null');}catch{}
 const authHeaders=()=>({'Content-Type':'application/json',...(identity?{Authorization:'Bearer '+identity.token}:{})});
 async function request(path,body,{signal}={}){const r=await fetch(API+path,{signal,method:body?'POST':'GET',headers:authHeaders(),...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok){const e=Error(typeof d.detail==='string'?d.detail:'服务器暂时不可用');e.status=r.status;throw e;}return d;}
 function remember(d){if(identity&&identity.participant_id!==d.participant_id&&sessionStorage.getItem('trialsh1_shopping_agent_session'))throw Error('请先在 Agent 页结束本轮并点击开始新一轮，再切换参与者。');identity=d;localStorage.setItem(key,JSON.stringify(d));window.dispatchEvent(new CustomEvent('rs-identity-changed'));update();return d;}
 let enrollmentPromise=null;
 async function ensure(invite=''){if(identity){await request('/api/participant');return identity;}if(!enrollmentPromise){enrollmentPromise=request('/api/participants',invite?{invite}:{}).then(remember).finally(()=>{enrollmentPromise=null;});}return enrollmentPromise;}
 window.rsIdentity={get:()=>identity,ensure,request,remember};
 const agentBrowser=!!sessionStorage.getItem('rs_agent_observer')||new URLSearchParams(location.hash.slice(1)).has('agent_run');
 if(agentBrowser)return;
 const box=document.createElement('section');box.className='participant-bar';box.innerHTML=`<div><strong id="identity-label">浏览记录尚未连接服务器</strong> <span id="sync-label">连接后，自己逛和 Agent 代逛会归到同一个人。</span></div><div><button id="identity-connect" type="button">连接我的记录</button><a href="history.html">我的购物历史</a></div>`;
 document.body.insertBefore(box,document.body.firstChild);
 const modal=document.createElement('dialog');modal.className='participant-dialog';modal.innerHTML=`<form method="dialog"><button class="close-account" aria-label="关闭记录设置">×</button></form><h2>同一个人，多次逛</h2><p>搜索、查看和选择会保存到你的参与记录。</p><section id="return-settings" hidden><label>你的回访码<input id="personal-return-code" readonly></label><button id="copy-return-code" type="button">复制回访码</button><label id="mail-setting" hidden><input id="mail-opt-in" type="checkbox" style="width:auto"> 接收本研究的回访邮件</label><p id="mail-status" role="status"></p></section><button id="account-new" type="button">创建我的记录</button><hr><details><summary>使用以前登记的用户名登录</summary><label>邮箱或原用户名<input id="return-login-name" autocomplete="username" maxlength="254"></label><label>回访码或完成码<input id="return-login-code" autocomplete="off" maxlength="80"></label><button id="return-login" type="button">回访登录</button></details><hr><label>已有记录：个人记录码<input id="account-recovery" type="password" autocomplete="off" placeholder="粘贴以前保存的个人记录码"></label><button id="account-restore" type="button">恢复我的记录</button><button id="account-copy" type="button">复制我的个人记录码</button><p>换浏览器或设备时，用个人记录码继续。请勿分享；它可以读取你的记录。</p><button id="account-switch" type="button">切换参与者（保留历史）</button><p id="account-error" role="status"></p>`;document.body.append(modal);
 const q=id=>document.getElementById(id);
 function update(){q('identity-label').textContent=identity?'我的记录 · '+identity.participant_id.slice(-8):'浏览记录尚未连接服务器';q('identity-connect').textContent=identity?'记录设置':'连接我的记录';q('account-new').disabled=!!identity;}
 window.rsSyncStatus=text=>{q('sync-label').textContent=text;};
 q('identity-connect').onclick=async()=>{
  const owner=identity?.participant_id;
  q('return-settings').hidden=true;q('personal-return-code').value='';q('mail-status').textContent='';
  modal.showModal();if(!owner)return;
  try{
   const d=await request('/api/participant/return-settings');
   if(identity?.participant_id!==owner||!d.return_code)return;
   q('personal-return-code').value=d.return_code;q('return-settings').hidden=false;
   q('mail-setting').hidden=!d.username.includes('@');q('mail-opt-in').checked=d.reminder_opt_in;
  }catch(e){q('account-error').textContent=e.message;}
 };
 q('copy-return-code').onclick=async()=>{try{await navigator.clipboard.writeText(q('personal-return-code').value);q('mail-status').textContent='已复制回访码，请私下保存。';}catch{q('personal-return-code').select();}};
 q('mail-opt-in').onchange=async()=>{
  const input=q('mail-opt-in'),desired=input.checked;input.disabled=true;
  try{const d=await request('/api/participant/return-settings',{reminder_opt_in:desired});input.checked=d.reminder_opt_in;q('mail-status').textContent=desired?'已同意接收回访邮件。':'已取消回访邮件。';}
  catch(e){input.checked=!desired;q('mail-status').textContent=e.message;}finally{input.disabled=false;}
 };
 q('account-new').onclick=async()=>{try{await ensure();modal.close();}catch(e){q('account-error').textContent=e.message;}};
 q('return-login').onclick=async()=>{try{
  const data=await request('/api/participant/recover',{username:q('return-login-name').value.trim(),code:q('return-login-code').value.trim()});
  remember(data);q('return-login-code').value='';modal.close();
 }catch(e){q('account-error').textContent=e.message;}};
 q('account-restore').onclick=async()=>{try{const token=q('account-recovery').value.trim();const r=await fetch(API+'/api/participant',{headers:{Authorization:'Bearer '+token}});const d=await r.json();if(!r.ok)throw Error(d.detail||'记录码不正确');remember({participant_id:d.participant_id,token});modal.close();}catch(e){q('account-error').textContent=e.message;}};
 q('account-switch').onclick=()=>{if(sessionStorage.getItem('trialsh1_shopping_agent_session')){q('account-error').textContent='请先在 Agent 页结束本轮并点击开始新一轮，再切换。';return;}identity=null;localStorage.removeItem(key);q('account-recovery').value='';window.dispatchEvent(new CustomEvent('rs-identity-changed'));update();q('account-error').textContent='已退出，服务器历史保留。用原个人记录码可恢复；也可以创建下一位参与者的记录。';};
 q('account-copy').onclick=async()=>{if(!identity){q('account-error').textContent='请先连接记录。';return;}try{await navigator.clipboard.writeText(identity.token);q('account-error').textContent='已复制。请私下保存，不要发给其他参与者。';}catch{q('account-recovery').value=identity.token;q('account-error').textContent='请从个人记录码输入框手动复制。';}};
 update();
 if(identity)request('/api/participant').then(()=>window.rsSyncStatus('已连接；浏览时自动保存。')).catch(e=>window.rsSyncStatus('尚未连通：'+e.message+'。新记录会在本机等待同步。'));
})();
