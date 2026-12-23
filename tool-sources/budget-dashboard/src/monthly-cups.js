// Monthly bars use recorded amounts for closed months and the current forecast for open months.
(function () {
  'use strict';

  const amount = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
  const ticks = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 6 });
  const format = value => amount.format(value / 10000);

  function scale(rows) {
    const high = rows.reduce((max, row) => {
      if (row.period === 'past') return Math.max(max, row.actual ?? 0);
      if (row.period === 'future') return Math.max(max, row.expected ?? 0);
      return Math.max(max, row.actual ?? 0, row.expected ?? 0);
    }, 0);
    if (high === 0) return { ceiling: 1, tickValues: [0] };
    const rough = high / 3;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].find(multiple => multiple * power >= rough) * power;
    const count = Math.ceil(high / step);
    return { ceiling: step * count, tickValues: Array.from({ length: count + 1 }, (_, i) => step * i) };
  }

  function grid(scale) {
    return scale.tickValues.map(value =>
      '<i class="cup-grid-line" style="bottom:' + (100 * value / scale.ceiling) + '%"></i>'
    ).join('');
  }

  function axis(scale) {
    return '<span class="cup-axis" aria-hidden="true">' + scale.tickValues.map(value =>
      '<span style="bottom:' + (100 * value / scale.ceiling) + '%">' + ticks.format(value / 10000) + '</span>'
    ).join('') + '</span>';
  }

  function cup(row, scale) {
    const { month, period, actual, expected, forecast } = row;
    const pct = value => (value / scale.ceiling * 100) + '%';
    const display = value => value == null ? '未提供' : format(value) + '万元';
    const description = [month + ' 月'];
    if (period !== 'future') description.push('已验收' + display(actual));
    if (period !== 'past') description.push('预计验收' + display(expected));
    if (period === 'current') description.push('其中预计待验收' + display(forecast));
    const label = description.join('，');
    const recorded = period === 'future' || actual == null ? '' : '<i class="actual-bar" style="height:'+pct(actual)+'"></i>';
    const projected = period === 'past' ? null : period === 'current' ? forecast : expected;
    const estimate = projected == null ? '' : '<i class="forecast-bar" style="bottom:'+pct(period === 'current' ? actual ?? 0 : 0)+
      ';height:'+pct(projected)+'"></i>';
    return '<span class="cup-figure" data-period="'+period+'" data-month-number="'+month+
      '" role="img" aria-label="'+label+'" title="'+label+'"><span class="cup-stage" aria-hidden="true">'+
      grid(scale)+recorded+estimate+'</span></span>';
  }

  function render(rows, sharedScale = scale(rows)) {
    return rows.map(row => cup(row, sharedScale));
  }

  window.BudgetCups = Object.freeze({ render, scale, axis, grid });
})();
