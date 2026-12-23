(function () {
  'use strict';

  const states = new WeakMap();
  const pageSize = 8;
  const money = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const yuan = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const columns = {
    annual: [['annualBudget', '年度验收预算'], ['annualAccepted', '本年已验收'], ['annualRemaining', '可验收余额']],
    outlook: [['annualBudget', '年度验收预算'], ['annualAccepted', '本年已验收'], ['annualRemaining', '可验收余额'],
      ['yearForecast', '全年预计'], ['yearSurplus', '年末余量']],
    historical: [['annualAccepted', '实际验收']],
    life: [['lifeBrLimit', '生命周期额度'], ['lifeCommitted', '累计净占用'], ['lifeAvailable', '可打 BR 余额']],
    past: [['actual', '已验收']],
    current: [['actual', '已验收'], ['expected', '预计验收'], ['forecast', '其中待验收']],
    future: [['expected', '预计验收']]
  };

  function element(tag, cls, value) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value != null) node.textContent = value;
    return node;
  }

  function makeButton(cls, text, label) {
    const node = element('button', cls, text);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    return node;
  }

  function mount(container, view) {
    const root = element('section', 'ig-grid');
    root.setAttribute('aria-label', '预算条目');
    const toolbar = element('header', 'ig-toolbar');
    const controls = element('div', 'ig-tools');
    const search = element('input', 'ig-search');
    search.type = 'search';
    search.autocomplete = 'off';
    search.placeholder = view.categoryOf ? '搜索条目、项目或分类' : '搜索条目、编号或项目';
    search.setAttribute('aria-label', view.categoryOf ? '搜索条目名称、编号、项目或业务分类' : '搜索条目名称、编号或项目');
    const pager = element('nav', 'ig-pager');
    pager.setAttribute('aria-label', '预算条目分页');
    const range = element('span', 'ig-range');
    range.setAttribute('role', 'status');
    const prev = makeButton('ig-page-btn', '‹', '上一页预算条目');
    const next = makeButton('ig-page-btn', '›', '下一页预算条目');
    pager.append(range, prev, next);
    const copy = window.BudgetCopy.button({ label: '预算条目', getRows: () => copyRows(view) });
    controls.append(search, copy, pager);
    toolbar.append(controls);
    const table = element('table', 'ig-table');
    const colgroup = element('colgroup');
    const head = element('thead');
    const body = element('tbody');
    table.append(colgroup, head, body);
    root.append(toolbar, table);
    container.replaceChildren(root);
    Object.assign(view, { root, table, colgroup, head, body, range, prev, next });

    function updateSearch() {
      if (view.searchText === search.value) return;
      view.searchText = search.value;
      view.page = 0;
      loadPage(view);
      view.onSearch?.();
    }
    search.addEventListener('input', event => { if (!event.isComposing) updateSearch(); });
    search.addEventListener('compositionend', updateSearch);

    function turnPage(by, origin) {
      view.page += by;
      loadPage(view);
      if (origin.disabled) (by > 0 ? prev : next).focus({ preventScroll: true });
    }
    prev.addEventListener('click', () => turnPage(-1, prev));
    next.addEventListener('click', () => turnPage(1, next));

    head.addEventListener('click', event => {
      const key = event.target.closest('button[data-sort]')?.dataset.sort;
      if (key === undefined) return;
      const shown = shownSort(view);
      view.sort = key ? { key, descending: shown?.key !== key || !shown.descending } : null;
      view.page = 0;
      loadPage(view);
      head.querySelector('button[data-sort="' + key + '"]').focus({ preventScroll: true });
    });
    body.addEventListener('click', event => {
      const row = event.target.closest('tr[data-item-id]');
      if (!row || !body.contains(row)) return;
      if (event.target.closest('.ig-detail-link')) {
        event.stopPropagation();
        view.onDetail?.(row.dataset.itemId);
        return;
      }
      if (!view.onItem) return;
      if (!event.target.closest('button')) {
        if (window.getSelection()?.type === 'Range') return;
        row.querySelector('.ig-item-link').focus({ preventScroll: true });
      }
      view.onItem(row.dataset.itemId);
    });
  }

  // Monthly rows arrive from the reader by amount; everything else in source order.
  function shownSort(view) {
    if (view.sort) return view.sort;
    return view.mode === 'month' ? { key: view.columnKey === 'past' ? 'actual' : 'expected', descending: true } : null;
  }

  function columnKey(view, firstRow) {
    if (view.mode === 'annual' && view.year < Number(String(view.asOf || '').slice(0,4))) return 'historical';
    if (view.mode === 'annual' && view.outlook) return 'outlook';
    if (view.mode !== 'month') return view.mode;
    if (firstRow?.period) return firstRow.period;
    if (view.columnKey) return view.columnKey;
    const selected = view.year * 100 + view.month;
    const asOf = String(view.asOf || '');
    const cutoff = Number(asOf.slice(0, 4)) * 100 + Number(asOf.slice(5, 7));
    if (!cutoff || selected === cutoff) return 'current';
    return selected < cutoff ? 'past' : 'future';
  }

  function updateColumns(view, key) {
    if (view.columnKey === key) return drawSort(view);
    view.columnKey = key;
    view.fields = columns[key];
    if (view.sort && !view.fields.some(([field]) => field === view.sort.key)) view.sort = null;
    const names = [['ig-name-col', 'ig-name-head', '条目名称', '']];
    if (!view.singleProject) names.push(['ig-project-col', 'ig-project-head', '所属项目']);
    if (view.showCategory) names.push(['ig-category-col', 'ig-category-head', '业务分类']);
    for (const [field, label] of view.fields) names.push(['ig-money-col', 'ig-number-head', label, field]);
    const headers = element('tr');
    const cols = document.createDocumentFragment();
    for (const [colClass, headerClass, label, field] of names) {
      const col = element('col', colClass);
      const th = element('th', headerClass, field === undefined ? label : null);
      th.scope = 'col';
      if (field !== undefined) {
        const sort = element('button', 'ig-sort', label);
        sort.type = 'button';
        sort.dataset.sort = field;
        sort.append(element('i'));
        sort.lastChild.setAttribute('aria-hidden', 'true');
        th.append(sort);
        if (field) col.dataset.field = th.dataset.field = field;
      }
      cols.append(col);
      headers.append(th);
    }
    const label = view.mode === 'life' ? '生命周期 BR' :
      view.year + ' 年' + (view.mode === 'month' ? view.month + ' 月验收' : key === 'historical' ? '实际验收' : '验收预算');
    view.table.setAttribute('aria-label', label + '条目，单位万元');
    view.table.classList.toggle('ig-with-category', Boolean(view.showCategory));
    view.table.dataset.measureCount = String(view.fields.length);
    view.colgroup.replaceChildren(cols);
    view.head.replaceChildren(headers);
    view.columnCount = names.length;
    drawSort(view);
  }

  function drawSort(view) {
    const shown = shownSort(view);
    for (const button of view.head.querySelectorAll('button[data-sort]')) {
      const { sort: key } = button.dataset;
      const active = Boolean(key) && shown?.key === key;
      const th = button.closest('th');
      if (active) th.setAttribute('aria-sort', shown.descending ? 'descending' : 'ascending');
      else th.removeAttribute('aria-sort');
      button.lastChild.textContent = active ? (shown.descending ? '↓' : '↑') : '↕';
      button.title = key ? '按' + button.firstChild.data + (active && shown.descending ? '从低到高' : '从高到低') + '排列'
        : view.mode === 'month' ? '恢复按金额排列' : '恢复条目顺序';
    }
  }

  function projectLabel(node, item) {
    const name = item.projectName ?? '';
    const parts = /^(.+?)(\d{2}[A-Z](?:-G\d+)?)$/.exec(name);
    if (parts) node.append(parts[1], element('span', 'ig-sop', parts[2]));
    else node.textContent = name;
    node.title = name;
    return node;
  }

  function drawItem(view, item) {
    const row = element('tr');
    row.dataset.itemId = item.id;
    row.classList.toggle('ig-clickable', Boolean(view.onItem));
    const name = element('th', 'ig-item');
    name.scope = 'row';
    const nameWrap = element('div', 'ig-name-wrap');
    const text = element('div', 'ig-name-text');
    const nameNode = view.onItem ? makeButton('ig-item-link', item.name, '查看预算条目 ' + item.name)
      : element('span', 'ig-item-name', item.name);
    nameNode.title = item.name + ' · ' + item.id;
    text.append(nameNode);
    if (!view.singleProject || view.showCategory) {
      const line = element('small', 'ig-mobile-project');
      if (!view.singleProject) line.append(projectLabel(element('span', 'ig-line-project'), item));
      if (view.showCategory) line.append(element('span', 'ig-line-category', view.categoryOf(item.id)));
      text.append(line);
    }
    nameWrap.append(text);
    if (view.onDetail) {
      const label = '查看' + item.name + '的明细';
      const detail = makeButton('ig-detail-link', '明细', label);
      detail.title = label;
      nameWrap.append(detail);
    }
    name.append(nameWrap);
    row.append(name);
    if (!view.singleProject) row.append(projectLabel(element('td', 'ig-project'), item));
    if (view.showCategory) row.append(element('td', 'ig-category', view.categoryOf(item.id)));
    for (const [key, label] of view.fields) {
      const value = item[key];
      const td = element('td', 'ig-money', value == null ? '—' : money.format(value / 10000));
      td.dataset.field = key;
      if (['annualRemaining', 'lifeAvailable', 'yearSurplus'].includes(key) && value < 0) td.classList.add('ig-negative');
      td.title = value == null ? label + '未提供' : label + ' ' + yuan.format(value) + ' 元';
      row.append(td);
    }
    return row;
  }

  function markSelected(view) {
    for (const row of view.body.querySelectorAll('tr[data-item-id]')) {
      const selected = row.dataset.itemId === view.selectedId;
      row.classList.toggle('ig-selected', selected);
      const name = row.querySelector('.ig-item-link,.ig-item-name');
      if (selected) name.setAttribute('aria-current', 'true');
      else name.removeAttribute('aria-current');
    }
  }

  function itemQuery(view) {
    const query = { year: view.year, itemIds: view.itemIds, mode: view.mode, search: view.searchText.trim() };
    if (view.mode === 'month') query.month = view.month;
    if (view.asOf) query.asOf = view.asOf;
    return query;
  }

  function withOutlook(view, rows) {
    if (view.outlook && view.mode === 'annual') for (const row of rows) Object.assign(row, view.outlook(row));
    return rows;
  }

  function allRows(view) {
    const { total } = view.reader.listItems({ ...itemQuery(view), offset: 0, limit: 0 });
    const rows = withOutlook(view, view.reader.listItems({ ...itemQuery(view), offset: 0, limit: total }).rows);
    if (!view.sort) return rows;
    const { key, descending } = view.sort;
    return rows.sort((a, b) => a[key] == null || b[key] == null ? (a[key] == null) - (b[key] == null)
      : descending ? b[key] - a[key] : a[key] - b[key]);
  }

  function readPage(view, offset) {
    if (view.sort) {
      const rows = allRows(view);
      return { total: rows.length, rows: rows.slice(offset, offset + pageSize) };
    }
    const data = view.reader.listItems({ ...itemQuery(view), limit: pageSize, offset });
    withOutlook(view, data.rows);
    return data;
  }

  function copyRows(view) {
    const rows = allRows(view);
    const period = [];
    if (view.mode !== 'life') period.push(['年度', view.year]);
    if (view.mode === 'month') period.push(['月份', view.month]);
    if (view.asOf) period.push(['数据截至日期', view.asOf]);
    const tag = value => view.categoryOf ? [value] : [];
    const header = ['条目编号', '条目名称', '所属项目', ...tag('业务分类'), ...period.map(([label]) => label),
      ...view.fields.map(([, label]) => label + '（万元）')];
    return [header, ...rows.map(item => [
      item.id, item.name, item.projectName, ...tag(view.categoryOf?.(item.id)), ...period.map(([, value]) => value),
      ...view.fields.map(([key]) => item[key] == null ? null : Math.round(item[key] * 100) / 1000000)
    ])];
  }

  function loadPage(view) {
    let offset = view.page * pageSize;
    let data = readPage(view, offset);
    if (offset && offset >= data.total) {
      view.page = Math.max(0, Math.ceil(data.total / pageSize) - 1);
      offset = view.page * pageSize;
      data = readPage(view, offset);
    }
    updateColumns(view, columnKey(view, data.rows[0]));
    view.total = data.total;
    const page = document.createDocumentFragment();
    for (const item of data.rows) page.append(drawItem(view, item));
    if (!data.rows.length) {
      const row = element('tr');
      const td = element('td', 'ig-empty', view.searchText ? '未找到匹配的预算条目' : '当前范围暂无预算条目');
      td.colSpan = view.columnCount;
      row.append(td);
      page.append(row);
    }
    view.body.replaceChildren(page);
    markSelected(view);
    view.range.textContent = data.total ? (offset + 1) + '–' + (offset + data.rows.length) + ' / ' + data.total + ' 条' : '0 条';
    view.prev.disabled = view.page === 0;
    view.next.disabled = offset + pageSize >= data.total;
    view.prev.hidden = view.next.hidden = data.total <= pageSize;
  }

  function render(container, options) {
    const { reader, year, itemIds, onItem, onDetail, selectedId, reset, singleProject, asOf, month, outlook, onSearch, categoryOf, showCategory } = options;
    const mode = options.mode || 'annual';
    const scopeKey = JSON.stringify([year, itemIds ?? null, Boolean(singleProject), Boolean(showCategory)]);
    const measureKey = JSON.stringify([mode, mode === 'month' ? month : null, asOf ?? null, Boolean(onItem), Boolean(onDetail), Boolean(outlook)]);
    const previous = states.get(container);
    if (!reset && previous?.reader === reader && previous.scopeKey === scopeKey && container.contains(previous.root)) {
      const reload = previous.measureKey !== measureKey;
      Object.assign(previous, { mode, month, asOf, onItem, onDetail, selectedId, measureKey, outlook, onSearch });
      if (reload) {
        previous.columnKey = null;
        loadPage(previous);
      } else {
        markSelected(previous);
      }
      return;
    }
    const view = { reader, year, itemIds, singleProject, onItem, onDetail, selectedId, asOf,
      month, mode, outlook, onSearch, categoryOf, showCategory, scopeKey, measureKey, page: 0, searchText: '', sort: null };
    states.set(container, view);
    mount(container, view);
    loadPage(view);
  }

  // The ids matching the current search, or null when nothing is being searched.
  function searchedIds(container) {
    const view = states.get(container);
    if (!view?.searchText.trim()) return null;
    const query = { ...itemQuery(view), mode: 'annual', month: undefined };
    const { total } = view.reader.listItems({ ...query, limit: 0 });
    return view.reader.listItems({ ...query, limit: total }).rows.map(row => row.id);
  }

  window.BudgetItemGrid = Object.freeze({ render, searchedIds });
})();
