// Project × category matrix. Each cell holds the items one project has in one category.
(function () {
  'use strict';

  const amount = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const exact = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const all = {
    limit: { label: '验收预算', field: 'annualBudget', mode: 'annual' },
    used: { label: '已验收', field: 'annualAccepted', mode: 'annual' },
    rate: { label: '执行率', mode: 'annual' },
    surplus: { label: '年末余量', field: 'yearSurplus', mode: 'annual' },
    committed: { label: 'BR 净占用', field: 'lifeCommitted', mode: 'life' }
  };
  const mounted = new WeakMap();

  function measure(ids, key, figures) {
    if (!ids.length) return null;
    const total = field => {
      const values = ids.map(id => figures.get(id)[field]);
      return values.some(value => value == null) ? null : window.BudgetData.sumMoney(values);
    };
    if (key !== 'rate') return total(all[key].field);
    const limit = total('annualBudget');
    return limit > 0 ? total('annualAccepted') / limit : null;
  }
  const show = (key, value) => value == null ? '—' : key === 'rate' ? (value * 100).toFixed(1) + '%' : amount.format(value / 10000);

  function draw(state) {
    const { container, options } = state;
    const { rows, columns, figures, categoryOf, historical, hasOutlook, period, asOf } = options;
    const keys = historical ? ['used', 'committed'] : ['limit', 'used', 'rate', ...(hasOutlook ? ['surplus'] : []), 'committed'];
    if (!keys.includes(state.key)) state.key = keys[0];
    const key = state.key;
    const label = key === 'used' && historical ? '实际验收' : all[key].label;
    const when = all[key].mode === 'life' ? '截至 ' + asOf.replaceAll('-', '.') : period;
    const lines = rows.map(row => ({ ...row, groups: columns.map(column => row.itemIds.filter(id => categoryOf(id) === column.key)) }));
    const everything = lines.flatMap(row => row.itemIds);
    const peak = Math.max(0, ...lines.flatMap(row => row.groups.map(ids => measure(ids, key, figures) ?? 0)));
    const value = ids => measure(ids, key, figures);
    const plain = (ids, cls) => {
      const result = value(ids);
      return `<td class="${cls}${result < 0 ? ' ct-alert' : ''}"${result == null || key === 'rate' ? '' : ` title="${exact.format(result)} 元"`}>${ids.length ? show(key, result) : ''}</td>`;
    };
    const cell = (row, r, c) => {
      const ids = row.groups[c], column = columns[c];
      const mark = column.selected ? ' ct-selected' : '';
      if (!ids.length) return `<td class="ct-none${mark}"><span class="ct-sr">无条目</span></td>`;
      const result = value(ids);
      const tint = key !== 'rate' && result > 0 ? (0.03 + 0.15 * result / peak).toFixed(3) : 0;
      const detail = `${row.label} · ${column.label}，${label} ${result == null ? '未提供' : key === 'rate' ? show(key, result) : exact.format(result) + ' 元'}，${ids.length} 个条目`;
      return `<td class="${result < 0 || key === 'rate' && result > 1 ? 'ct-alert' : ''}${mark}" style="--tint:${tint}"><button type="button" data-row="${r}" data-column="${c}" aria-label="查看 ${esc(detail)}" title="${esc(detail)}">${show(key, result)}</button></td>`;
    };
    container.innerHTML = `<div class="ct-toolbar"><div class="switch" role="group" aria-label="交叉指标">${keys.map(k =>
      `<button type="button" data-measure="${k}" aria-pressed="${k === key}">${k === 'used' && historical ? '实际验收' : all[k].label}</button>`).join('')}</div>
      <div class="ct-tools"><span>${esc(when)}</span></div></div>
      <div class="ct-scroll" tabindex="0" role="region" aria-label="项目与业务分类交叉表"><table class="ct-table" aria-label="${esc(when + ' ' + label)}，项目与业务分类交叉${key === 'rate' ? '' : '，单位万元'}">
      <thead><tr><th scope="col">项目</th>${columns.map((column, c) => `<th scope="col"${column.selected ? ' class="ct-selected"' : ''}><button type="button" data-pick="${c}" title="只看${esc(column.label)}">${esc(column.label)}</button></th>`).join('')}<th scope="col" class="ct-total">合计</th></tr></thead>
      <tbody>${lines.map((row, r) => `<tr${row.selected ? ' class="ct-current"' : ''}><th scope="row">${row.project ? `<button type="button" data-open="${r}">${esc(row.label)}</button>` : esc(row.label)}</th>${columns.map((_, c) => cell(row, r, c)).join('')}${plain(row.itemIds, 'ct-total')}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">合计</th>${columns.map((column, c) => plain(lines.flatMap(row => row.groups[c]), column.selected ? 'ct-selected' : '')).join('')}${plain(everything, 'ct-total')}</tr></tfoot></table></div>`;
    const raw = ids => {
      const result = value(ids);
      return result == null ? null : key === 'rate' ? Number((result * 100).toFixed(6)) : Math.round(result * 100) / 1000000;
    };
    container.querySelector('.ct-tools').append(window.BudgetCopy.button({ label: '项目与业务分类交叉', getRows: () => [
      [`${when} · ${label}（${key === 'rate' ? '%' : '万元'}）`, ...columns.map(column => column.label), '合计'],
      ...lines.map(row => [row.projectPath, ...row.groups.map(raw), raw(row.itemIds)]),
      ['合计', ...columns.map((_, c) => raw(lines.flatMap(row => row.groups[c]))), raw(everything)]
    ] }));
  }

  function click(event) {
    const state = mounted.get(event.currentTarget), button = event.target.closest('button');
    if (!button) return;
    const { measure: key, row, column, pick, open } = button.dataset;
    const { rows, columns, onCell, onCategory, onProject } = state.options;
    if (key) {
      state.key = key;
      draw(state);
      state.container.querySelector('[data-measure="' + key + '"]').focus({ preventScroll: true });
    } else if (row !== undefined) onCell(rows[row], columns[column].key, all[state.key].mode);
    else if (pick !== undefined) onCategory(columns[pick].key);
    else if (open !== undefined) onProject(rows[open].project.id);
  }

  function render(container, options) {
    let state = mounted.get(container);
    if (!state) {
      state = { container, key: 'limit' };
      mounted.set(container, state);
      container.addEventListener('click', click);
    }
    state.options = options;
    draw(state);
  }

  function cellButton(container, projectId, category) {
    const state = mounted.get(container);
    if (!state) return null;
    const row = state.options.rows.findIndex(item => (item.project?.id ?? null) === projectId);
    const column = state.options.columns.findIndex(item => item.key === category);
    return container.querySelector(`[data-row="${row}"][data-column="${column}"]`);
  }

  window.BudgetCross = Object.freeze({ render, cellButton });
})();
