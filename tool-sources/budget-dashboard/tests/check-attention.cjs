'use strict';
// 计划进度、年末余量、签约后结余、排序、搜索合计、返回键和分享链接。
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const { once } = require('node:events');
const { resolve } = require('node:path');
const { chromium } = require('playwright');
const file = process.argv[2] || resolve(__dirname, '..', '..', '..', 'public', 'design', 'index.html');
const number = text => Number(text.replace(/[^\d.-]/g, ''));
const cents = value => Math.round(value * 100);

async function figures(p) {
  return p.evaluate(async () => {
    const s = await BudgetData.fetchSnapshot(), sum = BudgetData.sumMoney;
    const year = Number(s.asOf.slice(0, 4)), month = Number(s.asOf.slice(5, 7));
    const outlook = BudgetData.yearOutlook(s, year);
    // Compare the shared outlook with the independent monthly report, per item and in total.
    const mismatched = s.items.filter(i => {
      const total = BudgetData.monthlyReport(BudgetData.rollingYear(s, { year, itemIds: [i.id] }), year, s.asOf).total;
      return Math.round(total * 100) !== outlook.get(i.id);
    }).map(i => i.id);
    const all = BudgetData.monthlyReport(BudgetData.rollingYear(s, { year }), year, s.asOf).total;
    const t = BudgetData.summarize(s, { year });
    const plan = sum(s.rollingMonths.filter(r => r.year === year && r.month <= month).map(r => r.budgetAmount));
    // Net commitment = accepted + open contracts still to accept + BRs without a contract + idle.
    const accepted = sum(s.acceptances.map(a => a.amount));
    const open = sum(s.contracts.filter(c => !c.closedAt).map(c => sum([c.amount, ...s.acceptances.filter(a => a.contractId === c.id).map(a => -a.amount)])));
    const signed = new Set(s.contracts.map(c => c.brId));
    const unsigned = sum(s.brs.filter(b => !signed.has(b.id)).map(b => b.amount));
    const idle = [...BudgetData.brIdleBalances(s).values()].filter(v => v > 0);
    return { mismatched, all, t, plan, idle: sum(idle), idleCount: idle.length, rest: sum([t.lifeCommitted, -accepted, -open, -unsigned]),
      historicOutlook: BudgetData.yearOutlook(s, year - 1).size };
  });
}

async function run(b, base, width) {
  const context = await b.newContext({ viewport: { width, height: 850 } });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  const ready = page => page.locator('#board:visible').waitFor();
  await p.goto(base + 'before'); await p.goto(base); await ready(p);
  const f = await figures(p);
  assert.deepEqual(f.mismatched, []);
  assert.equal(f.historicOutlook, 0);
  assert.equal(cents(f.idle), cents(f.rest), 'idle balances close the lifetime commitment');

  // Cards state the plan and the idle balance.
  const annual = p.locator('#metrics .annual .metric-note b'), lead = p.locator('#statement'), life = p.locator('#metrics .lifetime .metric-note');
  assert.equal(number(await annual.nth(0).innerText()), Math.round(f.plan / 100) / 100);
  // The headline answers pace and year-end; only the shortfall is marked as a warning.
  const answers = (await lead.locator('b').allInnerTexts()).map(number);
  assert.deepEqual(answers, [Math.round((f.plan - f.t.annualAccepted) / 100) / 100, Math.round((f.t.annualBudget - f.all) / 100) / 100]);
  assert.match(await lead.innerText(), /^已验收比计划少 .*，年末预计剩余 /);
  assert.equal(await lead.locator('.alert').count(), 1);
  assert.equal(number(await life.locator('b').innerText()), Math.round(f.idle / 100) / 100);
  await life.locator('[data-idle-br]').click();
  const ref = p.locator('#reference');
  assert.equal(await ref.locator('[data-status="有结余"]').getAttribute('aria-pressed'), 'true');
  assert.equal(number(await ref.locator('tfoot [data-amount=idle]').innerText()), f.idle);
  const idle = (await ref.locator('tbody [data-amount=idle]').allTextContents()).map(number);
  assert.deepEqual(idle, [...idle].sort((x, y) => y - x));

  // Back closes one dialog at a time and never moves the board.
  const url = p.url();
  await ref.locator('[data-record-link]').first().click();
  const drawer = p.locator('#budget-history-drawer');
  await drawer.waitFor();
  await p.goBack(); await drawer.waitFor({ state: 'hidden' });
  assert(await ref.isVisible(), 'the first Back closes only the drawer');
  await p.goBack(); await ref.waitFor({ state: 'hidden' });
  assert.equal(p.url(), url); assert(await p.locator('#board').isVisible());
  // Closing by button leaves no extra history entry, even if followed at once by navigation.
  await p.locator('#openReference').click();
  await p.evaluate(() => {
    document.getElementById('closeReference').click();
    setTimeout(() => document.querySelector('#filters [aria-label="项目"] .fm-list button:nth-child(2)').click());
  });
  await p.waitForURL(/project=/);
  await p.locator('#metrics [data-card-items=life]').click();
  await p.waitForURL(/mode=life/);
  await p.goBack(); await p.waitForURL(u => !u.searchParams.has('mode'));
  assert.match(p.url(), /project=/);
  await p.goBack(); await p.waitForURL(/before/);

  // Year-end columns agree with the headline and can be sorted both ways.
  await p.goto(base); await ready(p);
  const compare = p.locator('#compareTable');
  const column = async (root, name) => {
    const heads = await root.locator('thead th').allTextContents();
    const at = heads.findIndex(h => h.trim().startsWith(name));
    return (await root.locator('tbody tr').evaluateAll((rows, i) => rows.map(r => r.cells[i].textContent), at)).map(number);
  };
  assert.equal(cents((await column(compare, '年末余量')).reduce((x, y) => x + y, 0)), cents((f.t.annualBudget - f.all) / 10000));
  for (const [name, key] of [['年末余量', 'surplus'], ['执行率', 'rate']]) {
    const sort = compare.locator('[data-pc-order=' + key + ']');
    await sort.click(); let values = await column(compare, name);
    assert.deepEqual(values, [...values].sort((x, y) => y - x));
    await sort.click(); values = await column(compare, name);
    assert.deepEqual(values, [...values].sort((x, y) => x - y));
    assert.equal(await compare.locator('th[aria-sort=ascending]').count(), 1);
  }
  const grid = p.locator('#itemGrid');
  const names = await grid.locator('.ig-item-link').allTextContents();
  await grid.locator('[data-sort=yearSurplus]').click();
  const surplus = await column(grid, '年末余量');
  assert.equal(surplus.length, 8);
  assert.deepEqual(surplus, [...surplus].sort((x, y) => y - x));
  assert.equal(await grid.locator('.ig-item-link').first().innerText(), '环境耐久试验');
  await grid.getByRole('button', { name: '下一页预算条目' }).click();
  assert(Math.max(...await column(grid, '年末余量')) <= surplus.at(-1), 'sorting covers every page');
  await grid.locator('[data-sort=""]').click();
  assert.deepEqual(await grid.locator('.ig-item-link').allTextContents(), names);

  // The roll-up follows the search and survives opening an item.
  const rollup = p.locator('#itemRollup');
  await grid.locator('.ig-search').fill('服务器');
  await p.waitForFunction(() => /搜索结果合计（2 条）/.test(document.getElementById('itemRollup').textContent));
  const budgets = await column(grid, '年度验收预算');
  assert.equal(cents(number(await rollup.locator('b').first().innerText())), cents(budgets.reduce((x, y) => x + y, 0)));
  await grid.locator('.ig-item-link').first().click();
  const title = await p.locator('#dashboardTitle').innerText();

  // A copied link opens the same item.
  const shared = await context.newPage();
  await shared.goto(p.url()); await ready(shared);
  assert.equal(await shared.locator('#dashboardTitle').innerText(), title);
  await shared.goto(base + '?mode=month&month=3#items'); await ready(shared);
  assert.match(await shared.locator('#gridCaption').innerText(), /3 月/);
  await shared.goto(base + '?item=missing&mode=x&month=99'); await ready(shared);
  assert.equal(await shared.locator('#dashboardTitle').innerText(), '部门预算看板');
  await shared.close();
  await p.locator('#returnItems').click();
  assert.match(await rollup.innerText(), /搜索结果合计（2 条）/);
  await grid.locator('.ig-search').fill('');
  assert.equal(await rollup.isVisible(), false, 'the full-scope total stays on the cards');

  // Panels keep their order whichever way the items are opened.
  const order = () => p.locator('#dashboardSurface > *').evaluateAll(nodes => nodes.map(n => n.id));
  const before = await order();
  await p.locator('.roll-month[data-item-month="3"]').click();
  assert.deepEqual(await order(), before);
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS ' + width + 'px: plan, outlook, idle BR, sorting, search roll-up, Back and shared links');
}

(async () => {
  const html = await fs.readFile(file);
  const server = http.createServer((req, res) => {
    if (req.url === '/model-nav.js') return void res.writeHead(200, { 'Content-Type': 'text/javascript' }).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/before' ? '<!doctype html><title>before</title>' : html);
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const b = await chromium.launch({ channel: 'chrome' });
  try { for (const width of [1440, 375]) await run(b, 'http://127.0.0.1:' + server.address().port + '/', width); }
  finally { await b.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
