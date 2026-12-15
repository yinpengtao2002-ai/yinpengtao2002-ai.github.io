(function () {
  'use strict';

  const pageSize = 20;
  const instances = new WeakMap();
  const snapshotIndexes = new WeakMap();
  const amount = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const exact = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const books = {
    br: {
      title: 'BR 履约明细', search: '搜索 BR、项目或条目', quantity: '笔 BR',
      states: ['未签合同', '已签合同']
    },
    contracts: {
      title: '合同履约明细', search: '搜索合同、BR 或条目', quantity: '份合同',
      states: ['待验收', '分批验收中', '已验完', '已关闭', '关闭未验'],
      metrics: [['amount', '合同金额'], ['accepted', '累计已验收'], ['outstanding', '在履待验'], ['closedBalance', '关闭未验']]
    }
  };

  function escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, char =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function normalize(value) {
    return String(value ?? '').toLowerCase().replace(/[\s\-_/·]/g, '');
  }
  function includesAny(query, ...fields) {
    return !query || fields.some(field => normalize(field).includes(query));
  }
  function byId(rows) {
    return new Map(rows.map(row => [row.id, row]));
  }
  function groupBy(rows, key) {
    const index = new Map();
    for (const row of rows) {
      if (!index.has(row[key])) index.set(row[key], []);
      index.get(row[key]).push(row);
    }
    return index;
  }
  function getIndex(snapshot) {
    if (snapshotIndexes.has(snapshot)) return snapshotIndexes.get(snapshot);
    const hierarchy = window.BudgetData.projectHierarchy(snapshot);
    const signed = snapshot.contracts.filter(row => row.signedAt <= snapshot.asOf);
    const index = {
      items: byId(snapshot.items),
      brHistoryDates: window.BudgetData.brHistoryDates(snapshot),
      brContracts: groupBy(signed, 'brId'), receipts: groupBy(snapshot.acceptances.filter(e => e.date <= snapshot.asOf), 'contractId'),
      paths: new Map(snapshot.projects.map(p => [p.id, hierarchy.pathOf(p.id).map(node => node.name).join(' / ')]))
    };
    snapshotIndexes.set(snapshot, index);
    return index;
  }
  function attributes(itemId, brId, contractId) {
    return ' data-item="' + escape(itemId) + '"' + (brId ? ' data-br="' + escape(brId) + '"' : '') +
      (contractId ? ' data-contract="' + escape(contractId) + '"' : '');
  }
  function buildRecords(state) {
    const { snapshot, index, allowedItems, allowedProjects } = state;
    const sum = window.BudgetData.sumMoney;
    const rows = [];
    for (const br of snapshot.brs) {
      const item = index.items.get(br.itemId);
      if (!item || index.brHistoryDates.get(br.id) > snapshot.asOf || (allowedItems && !allowedItems.has(item.id)) ||
          (allowedProjects && !allowedProjects.has(item.projectId))) continue;
      const common = { brId: br.id, itemId: item.id, itemName: item.name, projectPath: index.paths.get(item.projectId) };
      const contracts = index.brContracts.get(br.id) ?? [];
      const linked = contracts.map(contract => {
        const accepted = sum((index.receipts.get(contract.id) ?? []).map(event => event.amount));
        const remain = Math.max(0,sum([contract.amount, -accepted]));
        const closed = contract.closedAt && contract.closedAt <= snapshot.asOf;
        const status = closed ? (remain > 0 ? '关闭未验' : '已关闭') :
          (remain <= 0 ? '已验完' : accepted > 0 ? '分批验收中' : '待验收');
        return { ...common, id: contract.id, title: contract.title, date: contract.signedAt, closedOn: closed ? contract.closedAt : null, status,
          amount: contract.amount, accepted, outstanding: closed ? 0 : remain, closedBalance: closed ? remain : 0 };
      });
      if (state.kind === 'contracts') {
        for (const row of linked) rows.push(row);
      } else {
        const submittedOn = window.BudgetData.brSubmittedOn(br.id);
        rows.push({ ...common, id: br.id, date: submittedOn ?? '', submittedOn, amount: br.amount,
          context: [item.name, common.projectPath].filter(Boolean).join(' · '),
          signed: sum(linked.map(c => c.amount)), accepted: sum(linked.map(c => c.accepted)),
          status: linked.length ? '已签合同' : '未签合同', contractCount: linked.length });
      }
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  }
  function moneyCells(row, metrics) {
    return metrics.map(([key, label]) => '<td class="bt-number" data-amount="' + key + '" title="' + label + ' ' + exact.format(row[key]) +
      ' 元"><span class="bt-mobile-label">' + label + '</span>' + amount.format(row[key] / 10000) + '</td>').join('');
  }
  function copyRows(state) {
    if (state.kind === 'br') {
      const directory = window.BudgetBrDirectory;
      return [[...directory.headers,'所属项目','条目编号','条目名称','BR 提报日期','签约状态','数据截至日期'],
        ...state.filtered.map(row=>[...directory.values(row),row.projectPath,row.itemId,row.itemName,
          row.submittedOn,row.status,state.snapshot.asOf])];
    }
    const metrics = books.contracts.metrics;
    const header = ['合同编号','合同名称','BR 编号','所属项目','条目编号','条目名称','合同签约日期','合同关闭日期','验收状态','数据截至日期',
      ...metrics.map(([,label])=>label+'（万元）')];
    return [header,...state.filtered.map(row=>[row.id,row.title,row.brId,row.projectPath,row.itemId,row.itemName,row.date,row.closedOn,row.status,
      state.snapshot.asOf,...metrics.map(([key])=>Math.round(row[key]*100)/1000000)])];
  }
  function recordMarkup(state, rows, sums, start, end) {
    const book = books[state.kind];
    if (!rows.length) return '<p class="bt-empty">当前范围暂无' + (state.kind === 'br' ? ' BR ' : '合同') + '记录</p>';
    const page = rows.slice(start,end);
    if (state.kind === 'br') {
      return window.BudgetBrDirectory.table(page,{label:book.title+'，金额单位元',projectContext:true,totals:sums});
    }
    const body = page.map(row => {
      const attr = attributes(row.itemId, row.brId, row.id);
      const tone = row.status === '关闭未验' ? 'clay' : row.status === '待验收' ? 'sand' : 'neutral';
      return '<tr class="record-link-row"' + attr + '><th scope="row"><button type="button" data-record-link class="bt-open"' + attr +
        '><strong>' + escape(row.title) + '<i aria-hidden="true">↗</i></strong>' +
        '<small>' + escape(row.id) + '<span>·</span>' + escape(row.brId) + '</small>' +
        '<small>' + escape(row.projectPath) + ' / ' + escape(row.itemName) + '</small></button></th>' +
        '<td class="bt-state-cell"><span class="bt-state s-' + tone + '">' + row.status + '</span>' +
        '<small class="bt-date">签约 <time datetime="'+escape(row.date)+'">'+escape(row.date)+'</time></small>' +
        '</td>' + moneyCells(row, book.metrics) + '</tr>';
    }).join('');
    const tableName = book.title + (state.embedded ? '，金额单位万元' : '');
    return '<table class="bt-table bt-contracts" aria-label="' + tableName + '"><thead><tr><th scope="col">合同 / 预算条目</th><th scope="col">签约日期 / 验收状态</th>' +
      book.metrics.map(([,label])=>'<th scope="col">'+label+'</th>').join('') + '</tr></thead><tbody>' + body +
      '</tbody><tfoot><tr><th scope="row" colspan="2">合计 <small>' + rows.length + ' ' + book.quantity + '</small></th>' +
      moneyCells(sums, book.metrics) + '</tr></tfoot></table>';
  }

  function update(state, refreshScope) {
    const box = state.container;
    if (refreshScope || !state.filtered) {
      const query = normalize(state.search);
      const matches = state.records.filter(row => includesAny(query, row.id, row.brId, row.title, row.projectPath, row.itemId, row.itemName));
      const counts = new Map([['全部状态', matches.length]]);
      matches.forEach(row => counts.set(row.status, (counts.get(row.status) || 0) + 1));
      box.querySelectorAll('[data-status]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.status === state.status));
        button.querySelector('span').textContent = counts.get(button.dataset.status) || 0;
      });
      state.filtered = state.status === '全部状态' ? matches : matches.filter(row => row.status === state.status);
      const fields = state.kind === 'br' ? ['amount','signed','accepted'] : books.contracts.metrics.map(([key])=>key);
      state.sums = Object.fromEntries(fields.map(key =>
        [key, window.BudgetData.sumMoney(state.filtered.map(row => row[key]))]));
      if (state.kind==='br') {
        state.sums.contractCount=state.filtered.reduce((total,row)=>total+row.contractCount,0);
      }
    }
    const count = state.filtered.length;
    const pages = Math.max(1, Math.ceil(count / pageSize));
    state.page = Math.max(0, Math.min(pages - 1, state.page));
    const start = state.page * pageSize, end = start + pageSize;
    box.querySelector('.ledger-results').innerHTML = recordMarkup(state, state.filtered, state.sums, start, end);
    const pager = box.querySelector('.bt-pager');
    pager.hidden = pages <= 1;
    pager.querySelector('span').textContent = '第 ' + (state.page + 1) + ' / ' + pages + ' 页';
    pager.querySelector('[data-step="-1"]').disabled = state.page === 0;
    pager.querySelector('[data-step="1"]').disabled = state.page === pages - 1;
  }
  function mount(state) {
    const box = state.container, book = books[state.kind];
    const title = book.title;
    const input = '<input type="search" data-ledger-search autocomplete="off" aria-label="搜索' +
      (state.kind === 'br' ? ' BR ' : '合同') + '明细" placeholder="' + book.search + '" value="' + escape(state.search) + '">';
    const unit = state.kind === 'br' ? '元' : '万元';
    const heading = state.embedded ? '' : '<div><h2 tabindex="-1">' + title + '</h2><p>项目全生命周期<span>·</span>截至 ' + escape(state.snapshot.asOf) + '<span>·</span>'+unit+'</p></div>';
    const header = '<header class="bt-head">' + heading +
      '<div class="bt-tools">' + input + '</div><div class="bt-state-filter" role="group" aria-label="' + (state.kind === 'br' ? 'BR 签约状态' : '合同验收状态') + '">' +
      ['全部状态', ...book.states].map(label => '<button type="button" data-status="' + label + '">' + label + '<span aria-hidden="true"></span></button>').join('') + '</div></header>';
    box.innerHTML = '<section class="bt-card' + (state.embedded ? ' bt-embedded' : '') + '" aria-label="' + title + '">' + header +
      '<div class="ledger-results"></div><nav class="bt-pager" aria-label="' + title + '分页" hidden><span></span>' +
      '<button type="button" data-step="-1">上一页</button><button type="button" data-step="1">下一页</button></nav></section>';
    const section = box.firstElementChild;
    section.querySelector('.bt-tools').append(window.BudgetCopy.button({ label: title, getRows: () => copyRows(state) }));
    section.querySelector('[data-ledger-search]').addEventListener('input', event => {
      state.search = event.target.value;
      state.page = 0;
      update(state, true);
    });
    section.addEventListener('click', event => {
      const target = event.target.closest('[data-status], [data-step], [data-item]');
      if (!target || !section.contains(target)) return;
      if (target.hasAttribute('data-status')) {
        state.status = target.dataset.status;
        state.page = 0;
        update(state, true);
      } else if (target.hasAttribute('data-step')) {
        state.page += Number(target.dataset.step);
        update(state, false);
        if (state.embedded) {
          const firstRecord = section.querySelector('[data-record-link]');
          firstRecord?.focus({preventScroll: true});
          firstRecord?.scrollIntoView({block: 'nearest'});
        } else {
          section.querySelector('h2').focus({preventScroll: true});
          section.scrollIntoView({block: 'start'});
        }
      } else {
        if (window.getSelection()?.type === 'Range' && target.tagName !== 'BUTTON') return;
        if (target.tagName !== 'BUTTON') target.querySelector('[data-record-link]')?.focus({preventScroll: true});
        state.onItem?.(target.dataset.item, target.dataset.br, undefined, target.dataset.contract);
      }
    });
    update(state, true);
  }
  function render(container, options) {
    const { kind, snapshot, onItem, itemIds, projectIds, embedded = false } = options;
    const key = JSON.stringify([kind, itemIds ?? null, projectIds ?? null]);
    const previous = instances.get(container);
    if (!options.reset && previous?.snapshot === snapshot && previous.key === key && container.querySelector('.ledger-results')) {
      previous.onItem = onItem;
      if (previous.embedded !== embedded) {
        previous.embedded = embedded;
        mount(previous);
      }
      return;
    }
    const state = { container, kind, snapshot, onItem, embedded, key, index: getIndex(snapshot),
      allowedItems: itemIds == null ? null : new Set(itemIds), allowedProjects: projectIds == null ? null : new Set(projectIds),
      search: '', status: '全部状态', page: 0 };
    state.records = buildRecords(state);
    instances.set(container, state);
    mount(state);
  }
  window.BudgetLedger = Object.freeze({ render });
})();
