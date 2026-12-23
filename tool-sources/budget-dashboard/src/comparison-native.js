(function () {
  'use strict';

  const metrics = {
    annual: [
      {key:'limit', field:'annualBudget', label:'验收预算'},
      {key:'used', field:'annualAccepted', label:'已验收'},
      {key:'balance', field:'annualRemaining', label:'可验收余额'},
      {key:'rate', field:'annualRate', label:'执行率'}
    ],
    outlook: [
      {key:'limit', field:'annualBudget', label:'验收预算'},
      {key:'used', field:'annualAccepted', label:'已验收'},
      {key:'rate', field:'annualRate', label:'执行率'},
      {key:'balance', field:'annualRemaining', label:'可验收余额'},
      {key:'forecast', field:'yearForecast', label:'全年预计'},
      {key:'surplus', field:'yearSurplus', label:'年末余量'}
    ],
    historical: [{key:'used', field:'annualAccepted', label:'实际验收'}],
    life: [
      {key:'limit', field:'lifeBrLimit', label:'生命周期额度'},
      {key:'used', field:'lifeCommitted', label:'累计净占用'},
      {key:'balance', field:'lifeAvailable', label:'可打 BR 余额'},
      {key:'rate', field:'lifeBrRate', label:'占用率'}
    ]
  };
  const amount = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const exact = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 2 });
  const mounted = new WeakMap();
  let lastMode = 'annual';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]
  );

  function ceilingFor(rows, fields) {
    const bars = fields.filter(({key})=>key==='used'||key==='limit');
    const maximum = rows.reduce((max,{totals})=>Math.max(max,...bars.map(({field})=>totals[field] ?? 0)),0);
    if (maximum === 0) return 0;
    const division = 10 ** Math.floor(Math.log10(maximum / 4));
    const step = [1, 2, 5, 10].find(n => n * division >= maximum / 4) * division;
    return Math.ceil(maximum / step) * step;
  }

  function numberCell(label, value, options = {}) {
    const known = Number.isFinite(value);
    const formatted = !known ? '—' : options.rate ? percent.format(value) : amount.format(value / 10000);
    const title = known ? (options.rate ? formatted : exact.format(value) + ' 元') : '未提供';
    const fill = known && options.ceiling > 0 ? Math.min(100, Math.max(0, value / options.ceiling * 100)) : 0;
    const bar = options.bar && known ? `<span class="pc-track" aria-hidden="true"><i class="pc-${options.bar}-bar" style="width:${fill}%"></i></span>` : '';
    return `<td class="pc-number${options.alert && known ? ' pc-alert' : ''}" title="${esc(label + ' ' + title)}">
      <span class="pc-amount">${formatted}</span>${bar}</td>`;
  }
  function headerSort(key, label, active, descending, subject) {
    const selected = key === active;
    const mark = !selected || key === 'source' ? '↕' : descending ? '↓' : '↑';
    const accessibleName = key === 'source' ? '按' + subject + '顺序排列' : '按' + label + (selected && descending ? '从低到高' : '从高到低') + '排列';
    return `<th scope="col"${selected && key !== 'source' ? ` aria-sort="${descending ? 'descending' : 'ascending'}"` : ''}>
      <button type="button" data-pc-order="${key}" aria-pressed="${selected}" aria-label="${esc(accessibleName)}" title="${esc(accessibleName)}">
      ${esc(label)}<i aria-hidden="true">${mark}</i></button></th>`;
  }
  function option(type, key, label, active) {
    return `<button type="button" data-pc-${type}="${key}" aria-pressed="${active === key}">${esc(label)}</button>`;
  }
  function displayName(name) {
    const parts = /^(.+?)(\d{2}[A-Z](?:-G\d+)?)$/.exec(name);
    return parts ? esc(parts[1]) + '<span class="pc-sop">' + esc(parts[2]) + '</span>' : esc(name);
  }
  function sortedRows(rows, field, descending) {
    if (!field) return rows;
    return [...rows].sort((a,b) => {
      const left = a.totals[field], right = b.totals[field];
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      return descending ? right - left : left - right;
    });
  }

  function draw(container, state) {
    const { mode, options } = state;
    const { snapshot, year, rows = [], onProject, onItems, subject = '项目' } = options;
    const asOf = snapshot?.asOf || '';
    const historical = mode === 'annual' && Number(year) < Number(asOf.slice(0,4));
    const outlook = mode === 'annual' && !historical && rows.some(({totals})=>totals.yearForecast != null);
    const layout = historical ? 'historical' : outlook ? 'outlook' : mode;
    const fields = metrics[layout];
    const ceiling = ceilingFor(rows, fields);
    const orderMetric = fields.find(m=>m.key===state.order);
    const order = orderMetric?.key || 'source';
    const period = mode === 'annual' ? year + ' 年度' : '截至 ' + asOf.replaceAll('-', '.');
    const annualLabel = Number(asOf.slice(0,4)) === Number(year) ? '今年验收' : year + ' 年验收';
    const sorted = sortedRows(rows, orderMetric?.field, state.descending);
    state.displayRows = sorted;
    const sortable = sorted.length > 1;
    const th = (key, label) => sortable ? headerSort(key, label, order, state.descending, subject) : `<th scope="col">${esc(label)}</th>`;
    const scaleDescription = (historical ? '实际验收金额条的刻度' : '两列金额条的共同刻度') + '为 0 至 ' + exact.format(ceiling / 10000) + ' 万元';
    const table = rows.length ? `
      <table class="pc-table" aria-label="${esc(period)}${subject}对比，金额单位万元" aria-description="${esc(scaleDescription)}">
        <colgroup><col class="pc-name-col"><col class="pc-count-col">${fields.map(({key})=>key==='rate'?'<col class="pc-rate-col">':'<col>').join('')}</colgroup>
        <thead><tr>${th('source',subject)}<th scope="col">预算条目</th>
          ${fields.map(({key,label})=>th(key,label)).join('')}</tr></thead>
        <tbody>${sorted.map((row,i) => {
          const t = row.totals;
          const link = Boolean(row.project && typeof onProject === 'function');
          const rawName = row.label || row.project?.name || '';
          const name = esc(rawName);
          const count = Number.isInteger(row.itemCount) && row.itemCount >= 0 ? row.itemCount : null;
          const entryLabel = '查看' + name + '的' + count + '个预算条目';
          const entry = count == null ? '—' : count > 0 && typeof onItems === 'function'
            ? `<button type="button" class="pc-count-link" data-pc-items="${i}" ${row.project?'data-project-id="'+esc(row.project.id)+'"':'data-direct'} aria-label="${entryLabel}" title="${entryLabel}">${count} 项<span aria-hidden="true">↓</span></button>`
            : `${count} 项`;
          const context = [row.pathLabel, row.childCount > 0 ? row.childCount + ' 个子项目' : ''].filter(Boolean).join(' · ');
          return `<tr class="${link ? 'pc-linked' : ''}${row.selected ? ' pc-current' : ''}"${link ? ` data-pc-row="${i}"` : ''}>
            <th scope="row" class="pc-row-title">${link ? `<button type="button" class="pc-project-link" data-pc-project="${i}" aria-label="查看${subject} ${name}"${row.selected ? ' aria-current="true"' : ''}>${displayName(rawName)}</button>` : displayName(rawName)}
              ${context ? `<small class="pc-context">${esc(context)}</small>` : ''}</th>
            <td class="pc-count-cell">${entry}</td>
            ${fields.map(({key,field,label})=>numberCell(label,t[field],{
              bar:key==='limit'||key==='used'?key:null, ceiling, rate:key==='rate',
              alert:(key==='balance'||key==='surplus')&&t[field]<0 || key==='rate'&&t[field]>1
            })).join('')}</tr>`;
        }).join('')}</tbody></table>` : `<p class="pc-empty">当前范围暂无${subject}</p>`;
    container.innerHTML = `<section class="pc-compare pc-${mode==='life'?'life':historical?'historical':'annual'} pc-${layout}" aria-label="${subject}对比">
      <div class="pc-toolbar"><div class="pc-switch" role="group" aria-label="对比口径">
        ${option('mode','annual',annualLabel,mode)}${option('mode','life','生命周期 BR',mode)}</div>
        <div class="pc-table-tools"><span class="pc-period">${esc(period)}</span></div></div>${table}</section>`;
    if (sorted.length) {
      const amountInWan = value => value == null ? null : Math.round(value * 100) / 1000000;
      container.querySelector('.pc-table-tools').append(BudgetCopy.button({label:subject+'对比',getRows:()=>[
        [mode==='annual'?'年度':'截至日期',subject,'预算条目数',...fields.map(({key,label})=>label+(key==='rate'?'（%）':'（万元）'))],
        ...sorted.map(row=>[mode==='annual'?year:asOf,row.projectPath||row.label,row.itemCount,...fields.map(({key,field})=>{
          const value=row.totals[field];
          return key==='rate' && value!=null ? Number((value*100).toFixed(6)) : amountInWan(value);
        })])
      ]}));
    }
  }

  function handleClick(event) {
    const container = event.currentTarget, state = mounted.get(container);
    const target = event.target.closest('button,[data-pc-row]');
    if (!target || !container.contains(target)) return;
    const { pcMode, pcOrder, pcProject, pcRow, pcItems } = target.dataset;
    if (pcItems !== undefined) {
      const row = state.displayRows[pcItems];
      if (row) state.options.onItems?.(row,state.mode);
      return;
    }
    if (pcMode || pcOrder) {
      if (pcMode) state.mode = lastMode = pcMode;
      if (pcOrder) {
        state.descending = pcOrder !== state.order || !state.descending;
        state.order = pcOrder;
      }
      draw(container, state);
      const selector = pcMode ? '[data-pc-mode][aria-pressed=true]' : '[data-pc-order][aria-pressed=true]';
      container.querySelector(selector)?.focus({ preventScroll: true });
      return;
    }
    if (pcRow !== undefined && window.getSelection()?.type === 'Range') return;
    const row = state.displayRows[pcProject ?? pcRow];
    if (row?.project) state.options.onProject?.(row.project.id);
  }

  function render(container, options) {
    let state = mounted.get(container);
    if (!state) {
      state = { mode: lastMode, order: 'source', descending: true };
      mounted.set(container, state);
      container.addEventListener('click', handleClick);
    }
    if (options.mode === 'annual' || options.mode === 'life') state.mode = options.mode;
    state.options = options;
    draw(container, state);
  }
  window.BudgetComparison = Object.freeze({ render });
})();
