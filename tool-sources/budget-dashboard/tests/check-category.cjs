'use strict';
// 业务分类：柱状图、筛选、下钻返回、分享链接、复制和未打标数据。
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const { once } = require('node:events');
const { resolve } = require('node:path');
const { chromium } = require('playwright');
const file = process.argv[2] || resolve(__dirname, '..', '..', '..', 'public', 'design', 'index.html');
const number = text => Number(text.replace(/[^\d.-]/g, ''));
const cents = value => Math.round(value * 100);
const total = values => values.reduce((sum, value) => sum + cents(value), 0);

function fixture() {
  const s = { asOf: '2026-11-29', currency: 'CNY', department: { id: 'D', name: '测试部' }, years: [2025, 2026],
    groups: [{ id: 'A', name: '甲组' }, { id: 'B', name: '乙组' }],
    projects: [{ id: 'P', name: '父项目', groupId: 'A' }, { id: 'C', name: '子项目', parentId: 'P' }, { id: 'Q', name: '另一项目', groupId: 'B' }],
    categories: ['内饰', '外饰', '停用分类'], items: [], allocations: [], rollingMonths: [], brs: [], contracts: [], acceptances: [] };
  // [id, project, tag, budget, accepted] in 万元. T5 has no tag; T2 carries stray spaces.
  for (const [id, projectId, category, budget, accepted] of [
    ['T1', 'P', '外饰', 10, 4], ['T2', 'C', ' 外饰 ', 20, 25], ['T3', 'C', '内饰', 40, 8], ['T4', 'Q', '外饰', 80, 16], ['T5', 'Q', undefined, 160, 32]
  ]) {
    const br = 'BR2025010100' + id.slice(1).padStart(2, '0');
    s.items.push({ id, name: '条目' + id, projectId, category });
    s.allocations.push({ id: 'A' + id, itemId: id, year: 2026, amount: budget * 10000 });
    s.brs.push({ id: br, itemId: id, amount: budget * 10000 });
    s.contracts.push({ id: 'C' + id, brId: br, title: '合同' + id, signedAt: '2025-02-01', amount: budget * 10000 });
    s.acceptances.push({ id: 'V' + id, contractId: 'C' + id, date: '2026-03-01', amount: accepted * 10000 });
  }
  return s;
}

const ids = page => page.locator('#itemGrid tr[data-item-id]').evaluateAll(rows => rows.map(row => row.dataset.itemId).sort());
const rail = (page, group) => page.locator('#filters [role=group][aria-label="' + group + '"]');
async function pick(page, group, name) {
  await rail(page, group).locator('.fm-toggle').click();
  await rail(page, group).locator('.fm-list').getByRole('button', { name, exact: true }).click();
}
const options = (page, group) => rail(page, group).locator('.fm-list button').evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label') || n.textContent));
const byCategory = page => page.locator('#trendTabs').getByRole('button', { name: '按分类', exact: true }).click();
// One entry per category: [name, accepted, full-year forecast, budget] as shown under the bars.
const figures = page => page.locator('#categoryView').evaluate(view => {
  const wide = view.querySelector('.month-grid'), text = cell => cell.textContent.trim();
  if (!wide.getClientRects().length) return [...view.querySelectorAll('.month-mobile tbody tr')].map(row => [...row.cells].map(text));
  const names = [...wide.tHead.rows[0].cells].slice(1).map(text);
  return names.map((name, i) => [name, ...[...wide.tBodies[0].rows].map(row => text(row.cells[i + 1]))]);
});
const bar = (page, name) => page.locator('#categoryView [data-category-bar]').filter({ has: page.locator('.cup-month-label', { hasText: name }) });
const headline = async (page, label) => number(await page.locator('#metrics').getByText(label, { exact: true }).locator('..').locator('dd').innerText());
const ready = page => page.locator('#board:visible').waitFor();

async function open(browser, base, width, data) {
  const context = await browser.newContext({ viewport: { width, height: 880 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.errors = []; page.on('pageerror', error => page.errors.push(error.message));
  await context.addInitScript(snapshot => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.copied = text; } } });
    if (snapshot) document.addEventListener('budget-reader-ready', () => {
      window.CircleBudgetReader = BudgetData.createCircleAdapter(() => snapshot, '接口回归');
    }, { once: true });
  }, data ?? null);
  await page.goto(base); await ready(page);
  return page;
}
async function copy(page, name) {
  await page.evaluate(() => { window.copied = null; });
  await page.getByRole('button', { name: '复制' + name + '到 Excel', exact: true }).click();
  await page.waitForFunction(() => window.copied);
  return (await page.evaluate(() => window.copied)).split(/\r?\n/).map(line => line.split('\t'));
}

async function sample(browser, base, width) {
  const page = await open(browser, base, width);
  // Expected figures come straight from the snapshot rows.
  const facts = await page.evaluate(async () => {
    const s = await BudgetData.fetchSnapshot(), out = {};
    const root = id => { let p = s.projects.find(x => x.id === id); while (p.parentId) p = s.projects.find(x => x.id === p.parentId); return p.name; };
    const br = new Map(s.brs.map(b => [b.id, b])), contract = new Map(s.contracts.map(c => [c.id, c]));
    for (const item of s.items) {
      const cell = (out[item.category] ??= {})[root(item.projectId)] ??= { items: 0, budget: 0, accepted: 0 };
      cell.items++;
      cell.budget += Math.round(s.allocations.find(a => a.itemId === item.id && a.year === 2026).amount * 100);
      for (const a of s.acceptances) if (a.date >= '2026' && br.get(contract.get(a.contractId).brId).itemId === item.id) cell.accepted += Math.round(a.amount * 100);
    }
    return { out, order: s.categories };
  });
  const sum = (tag, key) => Object.values(facts.out[tag]).reduce((n, cell) => n + cell[key], 0);
  const wan = value => Math.round(value / 10000) / 100;

  assert.deepEqual(await options(page, '业务分类'), ['全部', ...facts.order]);
  await byCategory(page);
  const shown = await figures(page);
  assert.deepEqual(shown.map(row => row[0]), facts.order);
  shown.forEach(([tag, accepted, , budget]) => {
    assert.equal(number(accepted), wan(sum(tag, 'accepted')), tag + ' accepted');
    assert.equal(number(budget), wan(sum(tag, 'budget')), tag + ' budget');
  });
  assert.equal(total(shown.map(row => number(row[2]))), cents(1040.28), 'category forecasts add up to the department');
  // Bar heights follow the figures: the outline is the budget, solid plus hatched the forecast.
  const heights = await page.locator('#categoryView [data-category-bar]').evaluateAll(nodes => nodes.map(node =>
    ['.actual-bar', '.forecast-bar', '.budget-outline'].map(part => parseFloat(node.querySelector(part)?.style.height ?? 0))));
  const unit = heights[0][2] / number(shown[0][3]);
  heights.forEach(([solid, hatched, outline], i) => {
    assert(Math.abs(outline - number(shown[i][3]) * unit) < 0.02);
    assert(Math.abs(solid + hatched - number(shown[i][2]) * unit) < 0.02);
  });
  const sheet = await copy(page, '业务分类预算执行');
  assert.deepEqual(sheet.slice(1).map(row => row[0]), facts.order);
  assert.equal(total(sheet.slice(1).map(row => Number(row[3]))), cents(1265));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

  // A bar opens that category's items, and the way back lands on the bar.
  await bar(page, '外饰').click();
  assert.equal((await ids(page)).length, sum('外饰', 'items'));
  assert.match(page.url(), /category=/);
  const shared = await page.context().newPage();
  await shared.goto(page.url()); await ready(shared);
  assert.deepEqual(await ids(shared), await ids(page), 'a copied link keeps the category');
  await shared.close();
  await page.locator('#backToSource').click();
  assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /^外饰/, 'returns to the category tab');
  assert.equal(await headline(page, '年度验收预算'), 1265);

  // Within one project the figure compares the categories it holds.
  await pick(page, '项目', '远川27C');
  assert.deepEqual((await figures(page)).map(row => row[0]), facts.order.filter(tag => facts.out[tag].远川27C));
  await pick(page, '项目', '全部');

  // Filtering narrows everything on the board, including records.
  await pick(page, '业务分类', '外饰');
  assert.equal(await headline(page, '年度验收预算'), wan(sum('外饰', 'budget')));
  assert.equal(await headline(page, '本年已验收'), wan(sum('外饰', 'accepted')));
  assert.deepEqual(await figures(page), shown, 'other categories stay comparable');
  assert.match(await page.locator('#categoryView [aria-current]').getAttribute('aria-label'), /^外饰/);
  assert.deepEqual(await rail(page, '项目').locator('.fm-list button').evaluateAll(nodes => nodes.slice(1).filter(n => n.style.getPropertyValue('--depth') === '0').map(n => n.getAttribute('aria-label')).sort()), Object.keys(facts.out.外饰).sort());
  const items = await copy(page, '预算条目');
  const tagAt = items[0].indexOf('业务分类');
  assert(tagAt > 0 && items.slice(1).every(row => row[tagAt] === '外饰'));
  await page.locator('#openReference').click();
  const records = await copy(page, 'BR 履约明细');
  assert(records.slice(1).every(row => row[records[0].indexOf('业务分类')] === '外饰'));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !history.state?.overlay);
  // Moving to a group without this category drops the filter instead of showing an empty board.
  await pick(page, '专业组', '平台与基础设施');
  assert.equal(await rail(page, '业务分类').locator('.fm-toggle b').innerText(), '全部');
  await pick(page, '专业组', '全部');
  await page.locator('#itemGrid .ig-search').fill('热管理');
  assert.match(await page.locator('#itemRollup').innerText(), new RegExp('（' + sum('热管理', 'items') + ' 条）'));
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

async function tagged(browser, base, width) {
  const page = await open(browser, base, width, fixture());
  assert.deepEqual(await options(page, '业务分类'), ['全部', '内饰', '外饰', '未分类']);
  await pick(page, '业务分类', '外饰');
  assert.deepEqual(await ids(page), ['T1', 'T2', 'T4']);
  assert.equal(await headline(page, '年度验收预算'), 110);
  assert.equal(await page.locator('#metrics .lifetime .metric-balance dd').innerText(), '—', 'missing item limits stay unknown');
  await pick(page, '项目', '父项目');
  assert.deepEqual(await ids(page), ['T1', 'T2']);
  const direct = page.locator('#compareTable tbody tr', { hasText: '本级直属条目' });
  assert.match(await direct.innerText(), /10\.00/);
  await byCategory(page);
  // Accepted beyond budget, and no monthly forecast in this source.
  assert.deepEqual(await figures(page), [['内饰', '8.00', '—', '40.00'], ['外饰', '29.00', '—', '30.00']]);
  await pick(page, '业务分类', '全部');
  await pick(page, '项目', '全部');
  await pick(page, '业务分类', '未分类');
  assert.deepEqual(await ids(page), ['T5']);
  await page.reload(); await ready(page);
  assert.deepEqual(await ids(page), ['T5']);
  await page.locator('#yearChoices').getByRole('button', { name: '2025', exact: true }).click();
  await pick(page, '业务分类', '全部');
  assert.equal(await page.locator('#categoryTitle').innerText(), '业务分类实际验收');
  assert.doesNotMatch(await page.locator('#categories').innerText(), /预算|预计/, 'history shows recorded amounts only');
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

async function untagged(browser, base) {
  const data = fixture();
  for (const item of data.items) delete item.category;
  const page = await open(browser, base, 1440, data);
  assert.equal(await rail(page, '业务分类').count(), 0);
  assert.equal(await page.locator('#categories').isVisible(), false);
  assert.equal(await page.locator('#trendTabs').isVisible(), false);
  assert.doesNotMatch(await page.locator('#board').innerText(), /分类/);
  assert.equal((await copy(page, '预算条目'))[0].includes('业务分类'), false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

(async () => {
  const html = await fs.readFile(file);
  const server = http.createServer((req, res) => {
    if (req.url === '/model-nav.js') return void res.writeHead(200, { 'Content-Type': 'text/javascript' }).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [1440, 375]) {
      await sample(browser, base, width);
      await tagged(browser, base, width);
      console.log('PASS ' + width + 'px: category bars, filter, drill, link, copy');
    }
    await untagged(browser, base);
    console.log('PASS source without categories keeps the previous board');
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
