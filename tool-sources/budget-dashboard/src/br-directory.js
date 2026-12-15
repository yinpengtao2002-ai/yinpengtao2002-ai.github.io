(function () {
  'use strict';

  const amount = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const measures = [['amount', 'BR 金额'], ['signed', '合同签约总额'], ['accepted', '累计已验收']];
  const headers = Object.freeze(['BR 编号', '合同数', ...measures.map(([, label]) => label + '（元）')]);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

  function values(row) {
    return [row.id, row.contractCount, ...measures.map(([key]) => row[key])];
  }

  function moneyCells(row) {
    return measures.map(([key, label]) => {
      const value = row[key] == null ? '—' : amount.format(row[key]);
      return '<td data-amount="' + key + '" title="' + label + ' ' + value + ' 元">' + value + '</td>';
    }).join('');
  }

  function table(rows, { label = 'BR 明细，金额单位元', projectContext = false, totals } = {}) {
    const body = rows.map(row => {
      const id = escape(row.id);
      const attributes = ' data-br="' + id + '" data-item="' + escape(row.itemId) + '"';
      const hit = row.hitKey ? ' data-hit="' + escape(row.hitKey) + '"' : '';
      const date = window.BudgetData.brSubmittedOn(row.id);
      const title = '提报日期 ' + (date || '—');
      const count = escape(row.contractCount);
      const scope = projectContext ? escape(row.context) : '';
      const context = scope ? '<small class="bd-br-secondary" title="' + scope + '">' + scope + '</small>' : '';
      return '<tr class="record-link-row"' + attributes + '><th scope="row">' +
        '<button type="button" class="bd-br-code" data-record-link' + attributes + hit +
        ' title="' + title + '" aria-label="查看 ' + id + '">' + id + '</button>' + context +
        '<small class="bd-count-mobile">' + count + ' 份合同</small></th><td class="bd-count-col">' + count + '</td>' +
        moneyCells(row) + '</tr>';
    }).join('');
    const footer = totals ? '<tfoot><tr><th scope="row">合计<small class="bd-count-mobile">' + escape(totals.contractCount) +
      ' 份合同</small></th><td class="bd-count-col">' + escape(totals.contractCount) + '</td>' + moneyCells(totals) + '</tr></tfoot>' : '';
    return '<table class="bd-br-table" aria-label="' + escape(label) + '"><colgroup>' +
      '<col class="bd-code-col"><col class="bd-count-col"><col><col><col></colgroup><thead><tr>' +
      '<th scope="col">BR 编号</th><th scope="col" class="bd-count-col">合同数</th>' +
      measures.map(([, name]) => '<th scope="col">' + name + '</th>').join('') +
      '</tr></thead><tbody>' + body + '</tbody>' + footer + '</table>';
  }

  window.BudgetBrDirectory = Object.freeze({ table, headers, values });
})();
