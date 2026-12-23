(function () {
  'use strict';

  const pageSize = 14;
  const yuan = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const icons = {
    next: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>',
    close: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>',
    search: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="m13 13 4 4"/></svg>'
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
  const shortDate = value => String(value || '').replaceAll('-', '.');
  const sum = (rows, field = 'amount') => window.BudgetData.sumMoney(rows.map(row => row[field]));
  const byId = rows => new Map(rows.map(row => [row.id, row]));
  const norm = value => String(value || '').trim().toLocaleLowerCase();
  function groupBy(rows, key) {
    const result = new Map();
    for (const row of rows) {
      if (!result.has(row[key])) result.set(row[key], []);
      result.get(row[key]).push(row);
    }
    return result;
  }

  let snapshot;
  let index;
  let dialog;
  let view;
  let restoreFocus;
  let savedScroll;
  function configure(data) {
    snapshot = data;
    const atCutoff = date => !data.asOf || (date && date <= data.asOf);
    const submitted = new Map((data.brs || []).map(br => [br.id, window.BudgetData.brSubmittedOn(br.id)]));
    index = {
      items: byId(data.items || []),
      groups: byId(data.groups || []),
      hierarchy: window.BudgetData.projectHierarchy(data),
      submitted,
      brs: groupBy((data.brs || []).filter(br => !submitted.get(br.id) || atCutoff(submitted.get(br.id))), 'itemId'),
      contracts: groupBy((data.contracts || []).filter(c => atCutoff(c.signedAt)), 'brId'),
      receipts: groupBy((data.acceptances || []).filter(e => atCutoff(e.date)), 'contractId')
    };
  }
  const contracts = br => index.contracts.get(br.id) || [];
  const receipts = c => index.receipts.get(c.id) || [];

  function setupDialog() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.id = 'budget-history-drawer';
    dialog.setAttribute('aria-labelledby', 'bd-item-title');
    dialog.innerHTML = `<div class="bd-shell">
      <header class="bd-top">
        <nav class="bd-crumb" aria-label="明细导航"></nav>
        <button type="button" class="bd-close" aria-label="关闭预算明细">${icons.close}</button>
      </header>
      <div class="bd-scroll"><div class="bd-page"></div></div></div>`;
    document.body.appendChild(dialog);
    dialog.addEventListener('click', handleClick);
    dialog.addEventListener('input', event => {
      if (!event.target.matches('.bd-search')) return;
      view.query = event.target.value;
      view.page = 0;
      updateBrList();
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.isComposing && event.target.matches('.bd-search')) {
        event.preventDefault();
        close();
      }
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      const active = document.activeElement;
      if (active && active !== restoreFocus && active !== document.body && !dialog.contains(active)) return;
      if (restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
      if (savedScroll) window.scrollTo(savedScroll.x, savedScroll.y);
    });
  }

  function open(itemId, year, brId, acceptanceId, contractId, context) {
    if (!index?.items.has(itemId)) return false;
    setupDialog();
    if (!dialog.open) {
      restoreFocus = document.activeElement;
      savedScroll = { x: window.scrollX, y: window.scrollY };
    }
    const item = index.items.get(itemId);
    const brs = [...(index.brs.get(itemId) || [])].sort((a, b) =>
      (index.submitted.get(b.id) || '').localeCompare(index.submitted.get(a.id) || '') || a.id.localeCompare(b.id));
    const allContracts = brs.flatMap(contracts);
    const hits = [];
    function indexHit(kind, record, br, contract) {
      const text = kind === 'br' ? record.id : record.id + ' ' + (record.title || '');
      hits.push({ key: kind + ':' + record.id, kind, record, br, contract, text: norm(text) });
    }
    for (const br of brs) {
      indexHit('br', br, br);
      for (const c of contracts(br)) {
        indexHit('contract', c, br, c);
        for (const e of receipts(c)) indexHit('receipt', e, br, c);
      }
    }
    const br = brs.find(record => record.id === brId);
    const contract = br && (contracts(br).find(c => c.id === contractId) ||
      (acceptanceId && contracts(br).find(c => receipts(c).some(e => e.id === acceptanceId))));
    const month = context?.mode === 'month' ? context.month : null;
    view = {
      item, year: Number(year), brs, brById: byId(brs), contractById: byId(allContracts),
      years: [...new Set([...(snapshot.years || []), Number(year)])].sort((a,b)=>b-a),
      hits, hitIndex: new Map(hits.map(hit => [hit.key, hit])),
      query: '', budgetYear: '', page: 0, itemHit: null,
      tab: br || context?.mode === 'life' ? 'brs' : 'actuals', screen: contract ? 'contract' : br ? 'br' : 'item',
      entryMonth: Number.isInteger(month) && month >= 1 && month <= 12 ? month : null, entryYear: Number(year),
      brId: br?.id, contractId: contract?.id, receiptId: acceptanceId,
      fromItem: Boolean(context?.fromItem), itemScroll: 0, brScroll: 0
    };
    window.BudgetOverlay.open(dialog);
    render(0, null, view.screen === 'item' && context?.mode === 'life');
    return true;
  }
  function close() { if (dialog?.open) dialog.close(); }

  function handleClick(event) {
    const button = event.target.closest('button');
    if (event.target === dialog || button?.matches('.bd-close,[data-go="board"]')) {
      close();
      return;
    }
    if (!button) {
      const record = event.target.closest('.bd-br-table tbody tr')?.querySelector('button[data-br]');
      if (record && window.getSelection()?.type !== 'Range') { record.focus({preventScroll:true}); record.click(); }
      return;
    }
    const d = button.dataset;
    if (d.go === 'item' && view.fromItem) { close(); return; }
    const scroll = dialog.querySelector('.bd-scroll');
    if (d.go) {
      const childId = d.go === 'item' ? view.brId : view.contractId;
      view.screen = d.go;
      view.receiptId = null;
      render(d.go === 'item' ? view.itemScroll : view.brScroll, childId);
    } else if (d.hit && view.hitIndex.has(d.hit)) {
      const hit = view.hitIndex.get(d.hit);
      Object.assign(view, { itemScroll: scroll.scrollTop, itemHit: hit.key, brScroll: 0, brId: hit.br.id,
        contractId: hit.contract?.id, receiptId: hit.kind === 'receipt' ? hit.record.id : null,
        screen: hit.kind === 'br' ? 'br' : 'contract' });
      render();
    } else if (d.br && view.brById.has(d.br)) {
      view.itemScroll = scroll.scrollTop;
      Object.assign(view, { screen: 'br', brId: d.br, itemHit: null, brScroll: 0, contractId: null, receiptId: null });
      render();
    } else if (d.contract && view.contractById.get(d.contract)?.brId === view.brId) {
      view.brScroll = scroll.scrollTop;
      Object.assign(view, { screen: 'contract', contractId: d.contract, receiptId: null });
      render();
    } else if (d.tab) {
      view.tab = d.tab;
      renderItemBody();
      const active = dialog.querySelector('[data-tab][aria-pressed="true"]');
      active?.focus({ preventScroll: true });
    } else if ('budgetYear' in d) {
      view.budgetYear = d.budgetYear;
      view.page = 0;
      for (const option of dialog.querySelectorAll('[data-budget-year]')) {
        option.setAttribute('aria-pressed', String(option.dataset.budgetYear === view.budgetYear));
      }
      updateBrList();
    } else if (d.actualYear) {
      view.year = Number(d.actualYear);
      renderItem(dialog.querySelector('.bd-page'));
      dialog.querySelector('[data-actual-year][aria-pressed="true"]')?.focus({ preventScroll: true });
    } else if ('page' in d) {
      view.page = Number(d.page);
      updateBrList();
      dialog.querySelector('.bd-list button')?.focus();
    }
  }

  function render(scrollTop = 0, childId, focusBrList = false) {
    const screen = view.screen;
    const crumb = (label, target, current) => current
      ? `<span aria-current="page">${label}</span>`
      : `<button type="button" data-go="${target}">${label}</button>`;
    const crumbs = [...(view.fromItem ? [] : [crumb('看板', 'board')]), crumb('预算条目', 'item', screen === 'item')];
    if (screen !== 'item') crumbs.push(crumb('BR', 'br', screen === 'br'));
    if (screen === 'contract') crumbs.push(crumb('合同', 'contract', true));
    dialog.querySelector('.bd-crumb').innerHTML = crumbs.join('<span aria-hidden="true">/</span>') +
      (screen === 'item' && view.entryMonth ? '<time class="bd-entry-month" hidden></time>' : '');
    const page = dialog.querySelector('.bd-page');
    page.dataset.screen = screen;
    if (screen === 'item') renderItem(page);
    else if (screen === 'br') renderBr(page);
    else renderContract(page);
    const receipt = screen === 'contract' && view.receiptId && [...page.querySelectorAll('[data-receipt]')]
      .find(row => row.dataset.receipt === view.receiptId);
    const hit = screen === 'item' && view.itemHit && [...page.querySelectorAll('[data-hit]')].find(b => b.dataset.hit === view.itemHit);
    const child = hit || (childId && [...page.querySelectorAll('button[data-br],button[data-contract]')]
      .find(button => button.dataset.br === childId || button.dataset.contract === childId));
    const month = screen === 'item' && page.querySelector('.bd-month-table [aria-current="true"]');
    const brTab = focusBrList && page.querySelector('[data-tab="brs"]');
    const focusTarget = receipt || child || month || brTab || page.querySelector('h2');
    focusTarget?.focus({ preventScroll: true });
    dialog.querySelector('.bd-scroll').scrollTop = scrollTop;
    if (receipt || month) (receipt || month).scrollIntoView({ block: 'center' });
    else if (child || brTab) (child || brTab).scrollIntoView({ block: 'nearest' });
  }

  function lineage(...parts) {
    const id = view.item.projectId;
    const group = index.groups.get(index.hierarchy.groupIdOf(id));
    return [group?.name, ...index.hierarchy.pathOf(id).map(p => p.name), ...parts].filter(Boolean).map(esc).join(' / ');
  }
  function cell(label, amount) {
    if (amount == null) return `<div><dt>${label}</dt><dd aria-label="未提供">—</dd></div>`;
    return `<div><dt>${label}</dt><dd title="${yuan.format(amount)} 元">${yuan.format(amount)}</dd></div>`;
  }
  function addCopy(container, location, label, getRows) {
    container.querySelector('[data-copy-slot="'+location+'"]').replaceChildren(window.BudgetCopy.button({label, getRows}));
  }
  function intro(line, title, content = '') {
    return `<section class="bd-intro"><p class="bd-path">${line}</p>
      <h2 id="bd-item-title" tabindex="-1">${esc(title)}</h2>${content}</section>`;
  }
  function renderItem(page) {
    const summary = window.BudgetData.summarize(snapshot, { year: view.year, itemIds: [view.item.id], scope: 'items' });
    const historical = view.year < Number(snapshot.asOf.slice(0,4));
    const annual = historical
      ? `<section class="bd-strip bd-annual"><div class="bd-strip-label"><h3>${view.year} 年实际验收</h3><small>元</small></div>
          <dl class="bd-keyfigures bd-history-figures">${cell('已验收金额', summary.annualAccepted)}
          <div><dt>验收笔数</dt><dd>${summary.acceptedCount} <small>笔</small></dd></div></dl></section>`
      : `<section class="bd-strip bd-annual"><div class="bd-strip-label"><h3>${view.year} 年验收预算执行</h3><small>元</small></div>
          <dl class="bd-keyfigures">${cell('验收预算', summary.annualBudget)}${cell('已验收', summary.annualAccepted)}${cell('可验收余额', summary.annualRemaining)}</dl></section>`;
    page.innerHTML = intro(lineage() + (window.BudgetData.categoryOf(view.item) ? ' · ' + esc(window.BudgetData.categoryOf(view.item)) : ''), view.item.name, `<div class="bd-budget-strips">
      ${annual}
      <section class="bd-strip bd-lifetime"><div class="bd-strip-label"><h3>生命周期 BR 预算</h3><small>截至 ${esc(shortDate(snapshot.asOf))} · 元</small></div>
        <dl class="bd-keyfigures">${cell('BR 额度', summary.lifeBrLimit)}${cell('BR 净占用', summary.lifeCommitted)}${cell('BR 可用余额', summary.lifeAvailable)}</dl></section></div>`) +
      '<section class="bd-section bd-item-body" aria-label="预算条目数据"></section>';
    renderItemBody();
  }
  function renderItemBody() {
    const body = dialog.querySelector('.bd-item-body');
    const entryMonth = dialog.querySelector('.bd-entry-month');
    if (entryMonth) {
      entryMonth.hidden = view.tab !== 'actuals' || view.year !== view.entryYear;
      entryMonth.dateTime = view.entryYear + '-' + String(view.entryMonth).padStart(2,'0');
      entryMonth.textContent = view.entryYear + ' 年 ' + view.entryMonth + ' 月';
    }
    const tab = (id, label) => `<button type="button" data-tab="${id}" aria-pressed="${view.tab === id}">${label}</button>`;
    const monthLabel = view.year < Number(snapshot.asOf.slice(0,4)) ? '月度验收' : '月度验收与预测';
    body.innerHTML = `<nav aria-label="条目视图" class="bd-tabs">${tab('actuals',monthLabel)}${tab('brs','BR 明细')}</nav>`;
    if (view.tab === 'actuals') {
      const raw = window.BudgetData.rollingYear(snapshot, {year: view.year, itemIds: [view.item.id]});
      const report = window.BudgetData.monthlyReport(raw, view.year, snapshot.asOf);
      body.insertAdjacentHTML('beforeend', actuals(report));
      addCopy(body, 'months', '条目月度验收', () => monthRows(report));
      return;
    }
    const years = [...new Set(view.brs.map(br => index.submitted.get(br.id)?.slice(0,4)).filter(Boolean))];
    const yearButton = (value, label) => `<button type="button" data-budget-year="${esc(value)}" aria-pressed="${view.budgetYear === String(value)}">${label}</button>`;
    body.insertAdjacentHTML('beforeend', `<label class="bd-find">${icons.search}
      <input class="bd-search" type="search" value="${esc(view.query)}" placeholder="搜索 BR、合同或验收编号" aria-label="搜索 BR、合同或验收编号"></label>
      ${years.length ? `<div class="bd-filter-row"><span>BR 提报年度</span><div class="bd-options" role="group" aria-label="BR 提报年度">
      ${yearButton('', '全部')}${years.map(y => yearButton(y, esc(y))).join('')}</div></div>` : ''}
      <div class="bd-list-tools"><div class="bd-results" aria-live="polite"></div><span data-copy-slot="directory"></span></div><div class="bd-list"></div><nav class="bd-pager" aria-label="BR 明细分页"></nav>`);
    updateBrList();
  }
  function monthRows(report) {
    const actual = report.months.some(row => row.period !== 'future');
    const expected = !report.historical;
    const current = report.months.some(row => row.period === 'current');
    const head = ['年度','月份'];
    if (actual) head.push('已验收（元）');
    if (expected) head.push('预计总额（元）');
    if (current) head.push('其中预计待验收（元）');
    return [head,...report.months.map(row => {
      const values = [view.year,row.month];
      if (actual) values.push(row.actual);
      if (expected) values.push(row.expected);
      if (current) values.push(row.forecast);
      return values;
    })];
  }
  function actuals(report) {
    const showActual = report.months.some(row => row.period !== 'future');
    const showExpected = !report.historical;
    const heading = report.historical ? '各月已验收' : showActual ? '各月验收与预测' : '各月预计验收';
    const years = view.years.map(year => `<button type="button" data-actual-year="${year}" aria-pressed="${year === view.year}">${year}</button>`).join('');
    const money = value => value == null ? '<span aria-label="未提供">—</span>' : yuan.format(value);
    return `<div class="bd-filter-row"><span>验收年度</span><div class="bd-options" role="group" aria-label="验收年度">${years}</div></div>
      <div class="bd-heading"><h3>${view.year} 年${heading}</h3><div class="bd-head-tools"><small>截至 ${esc(shortDate(snapshot.asOf))} · 元</small><span data-copy-slot="months"></span></div></div>
      <table class="bd-month-table" aria-label="${view.year} 年${heading}，单位元"><thead><tr>
        <th scope="col">月份</th>${showActual ? '<th scope="col">已验收</th>' : ''}${showExpected ? '<th scope="col">预计总额</th>' : ''}</tr></thead>
      <tbody>${report.months.map(row => {
        const actual = row.period === 'future' ? '' : money(row.actual);
        const expected = row.period === 'past' ? '' : money(row.expected);
        const pending = row.period === 'current' ? `<small class="bd-month-pending">其中预计待验收 ${money(row.forecast)}</small>` : '';
        const selected = row.month === view.entryMonth && view.year === view.entryYear;
        return `<tr data-month="${row.month}" data-period="${row.period}"${selected ? ' tabindex="-1" aria-current="true"' : ''}><th scope="row">${row.month} 月</th>
          ${showActual ? `<td data-value="actual">${actual}</td>` : ''}
          ${showExpected ? `<td data-value="expected">${expected}${pending}</td>` : ''}</tr>`;
      }).join('')}</tbody></table>`;
  }
  function updateBrList() {
    const query = norm(view.query);
    const inYear = br => !view.budgetYear || index.submitted.get(br.id)?.slice(0,4) === view.budgetYear;
    const rows = query
      ? view.hits.filter(hit => inYear(hit.br) && hit.text.includes(query))
      : view.brs.filter(inYear);
    const pages = Math.ceil(rows.length / pageSize);
    view.page = Math.min(view.page, Math.max(0,pages-1));
    const start = view.page * pageSize;
    const part = rows.slice(start,start+pageSize);
    const onlyBr = !query || rows.every(hit => hit.kind === 'br');
    dialog.querySelector('.bd-results').textContent = query ? rows.length + ' 条搜索结果' :
      rows.length + ' 笔 BR · ' + rows.reduce((n, br) => n + contracts(br).length, 0) + ' 份合同 · 元';
    const list = dialog.querySelector('.bd-list');
    if (!part.length) {
      list.innerHTML = `<p class="bd-empty">${view.brs.length ? '没有匹配的记录' : '该预算条目暂无 BR 记录'}</p>`;
    } else if (onlyBr) {
      list.innerHTML = brDirectory(part.map(row=>query?row.br:row),Boolean(query));
    } else {
      list.innerHTML = part.map(hitLink).join('');
    }
    addCopy(dialog, 'directory', query && !onlyBr ? 'BR 搜索结果' : 'BR 明细', () =>
      onlyBr ? brRows(rows.map(row => query ? row.br : row)) : mixedRows(rows));
    const pager = dialog.querySelector('.bd-pager');
    pager.hidden = pages <= 1;
    pager.innerHTML = pages > 1 ? `<span>第 ${view.page + 1} / ${pages} 页</span>
      <button type="button" data-page="${view.page - 1}" ${view.page === 0 ? 'disabled' : ''}>上一页</button>
      <button type="button" data-page="${view.page + 1}" ${view.page + 1 === pages ? 'disabled' : ''}>下一页</button>` : '';
  }
  function brDirectory(rows, search) {
    return window.BudgetBrDirectory.table(rows.map(br => directoryRow(br, search)));
  }
  function directoryRow(br, search) {
    const { details, signed, accepted } = brAmounts(br);
    return { id:br.id, itemId:br.itemId, contractCount:details.length, amount:br.amount,
      signed, accepted, hitKey:search ? 'br:' + br.id : null };
  }
  function brRows(rows) {
    const directory = window.BudgetBrDirectory;
    return [[...directory.headers(),'BR 提报日期'], ...rows.map(br => [
      ...directory.values(directoryRow(br)), index.submitted.get(br.id)
    ])];
  }
  function mixedRows(hits) {
    const labels = {br:'BR',contract:'合同',receipt:'验收'};
    return [['记录类型','记录编号','BR 编号','合同编号','合同名称','BR 提报日期','合同签约日期','验收日期','合同数',
      'BR 金额（元）','合同签约总额（元）','合同金额（元）','累计已验收（元）','验收金额（元）'],...hits.map(hit=>{
      const {kind,record,br,contract}=hit;
      const base = [labels[kind],record.id,br.id,contract?.id ?? null,contract?.title ?? null,
        index.submitted.get(br.id),contract?.signedAt ?? null,kind === 'receipt' ? record.date : null];
      if (kind==='br') {
        const {details,signed,accepted}=brAmounts(br);
        return [...base,details.length,br.amount,signed,null,accepted,null];
      }
      if (kind==='contract') return [...base,null,null,null,contract.amount,contractState(contract).accepted,null];
      return [...base,null,null,null,null,null,record.amount];
    })];
  }
  function brDateLabel(br) {
    return '提报日期 ' + (shortDate(index.submitted.get(br.id)) || '—');
  }
  function brAmounts(br) {
    const rows = contracts(br);
    const details = rows.map(contractState);
    const signed = sum(rows);
    const accepted = sum(details, 'accepted');
    const measures = [
      ['BR 金额', br.amount], ['合同签约总额', signed], ['累计已验收', accepted]
    ];
    return { details, signed, accepted, measures };
  }

  function brLink(br, hitKey) {
    const { details, measures } = brAmounts(br);
    return recordLink('br', br, brDateLabel(br), measures, hitKey, details.length + ' 份合同');
  }
  function contractLink(detail, brId, hitKey) {
    const { contract, accepted, label } = detail;
    const dates = [brId, shortDate(contract.signedAt) + ' 签署'].filter(Boolean).join(' · ');
    return recordLink('contract', contract, dates,
      [['合同金额', contract.amount], ['累计已验收', accepted]], hitKey, label);
  }
  function hitLink(hit) {
    const { br, contract, record, key } = hit;
    if (hit.kind === 'br') return brLink(br, key);
    if (hit.kind === 'contract') return contractLink(contractState(contract), br.id, key);
    return recordLink('receipt', { ...record, title: contract.title || contract.id },
      contract.id + ' · ' + shortDate(record.date) + ' 验收', [['验收金额', record.amount]], key);
  }
  function recordLink(type, record, dates, measures, hitKey, status = '') {
    const name = type === 'br'
      ? `<strong class="bd-br-code">${esc(record.id)}</strong>`
      : `<strong>${esc(record.title || record.id)}</strong>${record.title && record.title !== record.id ? `<span class="bd-id">${esc(record.id)}</span>` : ''}`;
    const values = measures.map(([label, value]) =>
      `<span class="bd-row-value"><small>${label}</small><b>${yuan.format(value)} <small>元</small></b></span>`
    ).join('');
    return `<button type="button" class="bd-row" data-${type}="${esc(record.id)}" ${hitKey ? `data-hit="${esc(hitKey)}"` : ''}>
      <span class="bd-row-main">${name}<small>${esc(dates)}${status ? ' · ' + esc(status) : ''}</small></span>
      <span class="bd-row-values" style="--bd-columns:${measures.length}">${values}</span>
      <span class="bd-arrow">${icons.next}</span></button>`;
  }

  function contractState(contract) {
    const accepted = sum(receipts(contract));
    const balance = Math.max(0, window.BudgetData.sumMoney([contract.amount, -accepted]));
    const closed = contract.closedAt && (!snapshot.asOf || contract.closedAt <= snapshot.asOf);
    let label = '待验收', color = 'gray';
    if (closed) {
      label = balance > 0 ? '已关闭 · 未验完' : '已关闭';
      color = balance > 0 ? 'clay' : 'gray';
    } else if (balance <= 0) {
      label = '已验完'; color = 'green';
    } else if (accepted > 0) {
      label = '分批验收中'; color = 'blue';
    }
    return { contract, accepted, balance, closed, label, color };
  }
  function renderBr(page) {
    const br = view.brById.get(view.brId);
    const { details, measures } = brAmounts(br);
    details.sort((a,b) => a.contract.signedAt.localeCompare(b.contract.signedAt) || a.contract.id.localeCompare(b.contract.id));
    const releases = (br.releases || []).filter(r => !snapshot.asOf || r.date <= snapshot.asOf).sort((a,b) => a.date.localeCompare(b.date));
    const balances = [
      ['在履待验', sum(details.filter(s=>!s.closed), 'balance')], ['关闭未验', sum(details.filter(s=>s.closed), 'balance')]
    ];
    const released = sum(releases);
    const net = window.BudgetData.sumMoney([br.amount, -released]);
    page.innerHTML = intro(lineage(view.item.name), br.id,
      `<p class="bd-note">${esc(brDateLabel(br))}</p>
       <div class="bd-meta"><span>BR 与合同执行</span><span>截至 ${esc(shortDate(snapshot.asOf))} · 元</span></div>
       <dl class="bd-keyfigures bd-br-figures">${measures.map(([label,value])=>cell(label,value)).join('')}</dl>`) +
      `<section class="bd-section"><div class="bd-heading"><h3>合同明细</h3><div class="bd-head-tools"><small>${details.length} 份 · 元</small><span data-copy-slot="contracts"></span></div></div>
      ${details.length ? `<dl class="bd-contract-balances">${balances.map(([label,value])=>cell(label,value)).join('')}</dl>` : ''}
      <div class="bd-list">${details.map(detail=>contractLink(detail)).join('') || '<p class="bd-empty">尚无关联合同</p>'}</div>
      ${releases.length ? `<div class="bd-heading"><h3>额度释放记录</h3><div class="bd-head-tools"><small>元</small><span data-copy-slot="releases"></span></div></div>
        <dl class="bd-contract-balances">${cell('BR 已释放',released)}${cell('BR 净占用',net)}</dl>
        <ul class="bd-releases">${releases.map(r=>`<li><time>${shortDate(esc(r.date))}</time><b>${yuan.format(r.amount)}</b></li>`).join('')}</ul>` : ''}</section>`;
    addCopy(page,'contracts','BR 合同明细',()=>[
      ['BR 编号','合同编号','合同名称','签署日期','关闭日期','状态','合同金额（元）','累计已验收（元）','在履待验（元）','关闭未验（元）'],
      ...details.map(({contract,closed,label,accepted,balance})=>[br.id,contract.id,contract.title,contract.signedAt,closed?contract.closedAt:null,
        label,contract.amount,accepted,closed?0:balance,closed?balance:0])
    ]);
    if (releases.length) addCopy(page,'releases','BR 额度释放记录',()=>[
      ['BR 编号','释放日期','释放金额（元）'],...releases.map(r=>[br.id,r.date,r.amount])
    ]);
  }
  function renderContract(page) {
    const contract = view.contractById.get(view.contractId);
    const s = contractState(contract);
    const events = [...receipts(contract)].sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const years = groupBy(events.map(e => ({ ...e, year:e.date.slice(0,4) })), 'year');
    const timeline = [...years].map(([year, rows]) => `<section class="bd-acceptance-year">
      <header><h4>${esc(year)} 年</h4><span>${rows.length} 次 · ${yuan.format(sum(rows))} 元</span></header>
      <ul>${rows.map(e=>`<li class="bd-event" data-receipt="${esc(e.id)}" ${e.id===view.receiptId ? 'tabindex="-1" aria-current="true"' : ''}>
        <span><time datetime="${esc(e.date)}">${shortDate(esc(e.date))}</time><small class="bd-id">${esc(e.id)}</small></span>
        <b>${yuan.format(e.amount)} <small>元</small></b></li>`).join('')}</ul></section>`).join('');
    page.innerHTML = intro(lineage(view.item.name, view.brId, contract.id), contract.title || contract.id,
      `<p class="bd-note"><span class="bd-state bd-${s.color}">${s.label}</span><span>${shortDate(esc(contract.signedAt))} 签署</span>
       ${s.closed ? `<span>${shortDate(esc(contract.closedAt))} 关闭</span>` : ''}</p>
       <div class="bd-meta"><span>合同金额与验收</span><span>元</span></div><dl class="bd-keyfigures">
       ${cell('合同金额',contract.amount)}${cell('累计已验收',s.accepted)}${cell(s.closed ? '关闭未验' : '在履待验',s.balance)}</dl>`) +
      `<section class="bd-section"><div class="bd-heading"><h3>验收记录</h3><div class="bd-head-tools"><small>${events.length} 次</small><span data-copy-slot="receipts"></span></div></div>
      ${timeline || '<p class="bd-empty">暂无验收记录</p>'}</section>`;
    addCopy(page,'receipts','合同验收记录',()=>[
      ['BR 编号','合同编号','合同名称','验收年度','验收编号','验收日期','验收金额（元）'],
      ...events.map(e=>[view.brId,contract.id,contract.title,Number(e.date.slice(0,4)),e.id,e.date,e.amount])
    ]);
  }

  window.BudgetDetail = Object.freeze({ configure, open, close });
})();
