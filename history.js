(() => {
  const byId = id => document.getElementById(id);
  const status = byId('history-status');
  const historyList = byId('history-list');
  let generation = 0;
  const roles = {
    self_browser: '我的浏览与比较', agent_browser: 'Agent 的浏览与比较',
    agent_tools: 'Agent 的商品查询', participant_review: '我查看过的候选',
    participant_confirmation: '我的最终决定',
  };
  const actions = {
    detail_open: '查看详情', explicit_comparison: '比较商品', item_considered: '查看商品',
    cart_add: '加入购物车', cart_remove: '移出购物车', selection_confirmed: '最终选中',
    no_selection: '这次没有选商品', product_read: '查阅商品资料',
  };
  const dateFormat = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  function time(value) {
    const d = new Date(value);
    return value && Number.isFinite(d.getTime()) ? dateFormat.format(d) : '';
  }
  function price(value, currency) {
    if (!Number.isFinite(value)) return '';
    if (!currency) return String(value);
    try {
      return new Intl.NumberFormat('zh-CN', {style:'currency', currency}).format(value);
    } catch { return String(value) + ' ' + currency; }
  }
  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function renderAction(action) {
    const li = node('li');
    li.append(node('small', [time(action.at), actions[action.action] || '查看商品'].filter(Boolean).join(' · ')));
    if (action.item_id) {
      li.append(node('span', action.title || action.item_id));
      const amount = price(action.displayed_price, action.displayed_currency);
      if (amount) li.append(node('span', ' · ' + amount, 'history-price'));
    }
    return li;
  }
  function activity(session, version) {
    const details = node('details');
    const summary = node('summary', roles[session.mode] || '商品操作记录');
    const list = node('ol', '', 'history-actions');
    const progress = node('p');
    progress.setAttribute('role', 'status');
    const more = node('button', '显示更多');
    more.type = 'button';
    more.hidden = true;
    let after = 0, loaded = false, busy = false;
    async function load() {
      if (busy || version !== generation) return;
      busy = true;
      more.disabled = true;
      progress.textContent = '正在读取…';
      try {
        const path = '/api/participant/history/' + encodeURIComponent(session.session_id) + '/activity?after=' + after;
        const page = await window.rsIdentity.request(path);
        if (generation !== version) return;
        list.append(...page.activity.map(renderAction));
        after = page.next_after;
        loaded = true;
        more.textContent = '显示更多';
        more.hidden = after == null;
        progress.textContent = !list.children.length && more.hidden ? '本段没有单独的商品详情、比较或加购记录。' : '';
      } catch (error) {
        if (generation !== version) return;
        progress.textContent = '读取失败，' + error.message;
        more.hidden = false;
        more.textContent = '重新加载';
      } finally { busy = false; more.disabled = false; }
    }
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      window.rsVisitEvent?.('ui_click', {control_id:'history_item_open'});
      if (!loaded) load();
    });
    more.addEventListener('click', () => {
      window.rsVisitEvent?.('ui_click', {control_id:'history_show_more'});
      load();
    });
    details.append(summary, list, progress, more);
    return details;
  }
  function taskCard(task, version) {
    const {sessions} = task;
    const s = sessions[0];
    const card = node('article', '', 'history-card');
    const mode = s.task_mode === 'self_browser' ? '自己搜索' : 'Agent 辅助';
    card.append(node('div', [time(s.started_at), mode].filter(Boolean).join(' · '), 'history-meta'));
    const heading = s.round_index ? '需求 ' + s.round_index : '购物需求';
    card.append(node('h3', s.need ? heading + ' · ' + s.need : heading));
    const selected = sessions.slice().reverse().find(x => x.selection &&
      (x.mode === 'self_browser' || x.mode === 'participant_confirmation'));
    if (selected) {
      const choice = selected.selection;
      const amount = price(choice.displayed_price, choice.displayed_currency || choice.currency);
      card.append(node('p', choice.item_id ? '我最后选了：' + (selected.item_title || choice.item_id) +
        (amount ? ' · ' + amount : '') : '我的最终决定：这次没有选商品', 'history-choice'));
    } else {
      card.append(node('p', '尚无最终选择记录', 'history-choice'));
    }
    sessions.forEach(session => card.append(activity(session, version)));
    return card;
  }
  async function refresh() {
    const version = ++generation;
    historyList.replaceChildren();
    const connected = !!window.rsIdentity.get();
    byId('history-login').hidden = connected;
    byId('export-history').disabled = !connected;
    if (!connected) { status.textContent = '请用用户名和回访码登录，查看以前的购物记录。'; return; }
    status.textContent = '正在读取购物记录…';
    try {
      const data = await window.rsIdentity.request('/api/participant/history');
      if (version !== generation) return;
      const tasks = new Map();
      for (const session of data.sessions) {
        const key = session.task_group || session.session_id;
        if (!tasks.has(key)) tasks.set(key, {sessions: []});
        tasks.get(key).sessions.push(session);
      }
      const ordered = [...tasks.values()].reverse();
      status.textContent = ordered.length ? '共 ' + ordered.length + ' 次购物需求，按最近访问排列。' : '还没有购物记录。';
      let lastVisit;
      for (const task of ordered) {
        const s = task.sessions[0];
        if (s.visit_at && s.visit_at !== lastVisit) {
          historyList.append(node('h2', '第 ' + s.visit_number + ' 次访问 · ' + time(s.visit_at), 'history-visit'));
        } else if (!s.visit_at && lastVisit !== null) {
          historyList.append(node('h2', '购物记录', 'history-visit'));
        }
        lastVisit = s.visit_at || null;
        historyList.append(taskCard(task, version));
      }
    } catch (error) {
      if (version !== generation) return;
      status.textContent = '读取失败，' + error.message;
      if (error.status === 403) byId('history-login').hidden = false;
    }
  }
  byId('refresh-history').addEventListener('click', refresh);
  window.addEventListener('rs-identity-changed', refresh);
  byId('export-history').addEventListener('click', async () => {
    const version = generation;
    try {
      const data = await window.rsIdentity.request('/api/participant/export');
      if (version !== generation) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:'application/json'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'my-shopping-history.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (error) { if (version === generation) status.textContent = error.message; }
  });
  refresh();
})();
