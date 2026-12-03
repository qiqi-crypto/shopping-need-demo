(() => {
  const yuan = new Intl.NumberFormat('zh-CN', {style: 'currency', currency: 'CNY'});
  function amount(value) {
    return Number.isFinite(value) ? yuan.format(value) : '待确认';
  }
  function render(container, tasks, budget) {
    let balance = Number.isFinite(budget) ? Math.round(budget * 100) : null;
    const rows = [...tasks].sort((a, b) => a.round_index - b.round_index)
      .filter(task => task.completed_at).map(task => {
        const skipped = task.selection_status === 'no_selection';
        const cost = skipped ? 0 : task.displayed_price;
        balance = balance !== null && Number.isFinite(cost) ? balance - Math.round(cost * 100) : null;
        const row = document.createElement(container.tagName === 'OL' ? 'li' : 'div');
        row.className = 'task';
        const title = document.createElement('strong');
        title.textContent = '第 ' + task.round_index + ' 次需求 · ' + (task.need || '需求未记录');
        const item = document.createElement('p');
        item.textContent = skipped ? '本次未选购商品' : '选购商品 · ' + (task.item_title || task.item_id || '商品待确认');
        const totals = document.createElement('p');
        totals.textContent = '本次模拟花费 ' + amount(cost) + '　·　选后剩余 ' +
          (Number.isFinite(budget) ? amount(balance === null ? null : balance / 100) : '预算未记录');
        row.append(title, item, totals);
        return row;
      });
    container.replaceChildren(...rows.reverse());
    return rows.length;
  }
  window.rsOrders = {render, amount};
})();
