const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const { once } = require('node:events');
const { resolve } = require('node:path');
const { fileURLToPath } = require('node:url');
const playwright = require('playwright');

// Use a private local origin so location.search, back and forward exercise the hosted
// dashboard's normal history behavior, even when testing a downloaded single HTML.
async function openTarget(input) {
  if (/^https?:/.test(input)) return { url: input, close: async () => {} };
  const html = await fs.readFile(input.startsWith('file:') ? fileURLToPath(input) : resolve(input));
  const server = http.createServer((req, res) => {
    // 网站的模型导航不在这里测，给它一个空脚本
    if (req.url === '/model-nav.js') return void res.writeHead(200, { 'Content-Type': 'text/javascript' }).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { url: 'http://127.0.0.1:' + server.address().port + '/',
    close: () => new Promise(resolve => server.close(resolve)) };
}

function fixture() {
  const projects = [
    { id: 'R', name: '平台总项目', groupId: 'A' },
    { id: 'M', name: '平台验证', parentId: 'R' },
    { id: 'L', name: '道路验证', parentId: 'M', groupId: 'B' },
    { id: 'S', name: '可靠性验证', parentId: 'R', groupId: 'B' },
    { id: 'F', name: '独立采购', groupId: 'A' }
  ];
  const definitions = [
    ['R1', '平台统筹服务', 'R'], ['M1', '验证方案评审', 'M'],
    ['L1', '道路数据采集', 'L'], ['L2', '道路软件授权', 'L'],
    ['S1', '耐久样件', 'S'], ['F1', '独立采购材料', 'F']
  ];
  const snapshot = { asOf: '2026-11-29', currency: 'CNY', department: { id: 'D', name: '集成测试部' },
    years: [2025, 2026], groups: [{ id: 'A', name: '基础组' }, { id: 'B', name: '试验组' }], projects,
    items: [], allocations: [], rollingMonths: [], brs: [], contracts: [], acceptances: [] };
  definitions.forEach(([id, name, projectId], index) => {
    const factor = index + 1;
    const brId = 'BR20250101000' + factor;
    snapshot.items.push({ id, name, projectId, brLifetimeLimit: 120000 * factor });
    snapshot.allocations.push({ id: 'A-' + id, year: 2026, itemId: id, amount: 100000 * factor });
    snapshot.brs.push({ id: brId, itemId: id, amount: 80000 * factor });
    snapshot.contracts.push({ id: 'C-' + id, brId, title: name + '合同', signedAt: '2025-01-15', amount: 60000 * factor });
    snapshot.acceptances.push({ id: 'YS25-' + id, contractId: 'C-' + id, date: '2025-02-07', amount: 15000 * factor },
      { id: 'YS26-' + id, contractId: 'C-' + id, date: '2026-03-10', amount: 20000 * factor });
    for (let month = 1; month <= 12; month++) snapshot.rollingMonths.push({
      id: 'RP-' + id + '-' + month, year: 2026, month, itemId: id, forecastRemaining: month >= 11 ? 2000 * factor : 0
    });
  });
  return snapshot;
}

const projectOption = (page, name) => page.locator('#filters [aria-label="项目"] .fm-list button[aria-label="' + name + '"]');
async function pickProject(page, name) {
  await page.locator('#filters [aria-label="项目"] .fm-toggle').click();
  await projectOption(page, name).click();
}
const yearButton = (page, year) => page.locator('#yearChoices').getByRole('button', { name: String(year), exact: true });
const gridIds = page => page.locator('#itemGrid tbody tr[data-item-id]:visible')
  .evaluateAll(nodes => nodes.map(n => n.dataset.itemId).sort());

const weights = { R1:1, M1:2, L1:3, L2:4, S1:5, F1:6 };
const sorted = ids => [...ids].sort();
const sumWeights = ids => ids.reduce((sum,id) => sum + weights[id],0);

async function scope(page, ids, label, year = 2026) {
  for (const selector of ['#metrics','#rolling','#comparison','#items']) {
    assert(await page.locator(selector).isVisible(), label + ': ' + selector);
  }
  assert.deepEqual(await gridIds(page), sorted(ids), label + ': scope of visible item table');
  assert.equal(await page.locator('#dashboardScope .scope-directory').isVisible(), true);
  assert.match(await page.locator('#dashboardScope .scope-directory').innerText(), new RegExp('^'+ids.length+' 个预算条目'));
  assert.equal(await page.locator('#metrics button[data-card-items]:visible').count(), 2);
  assert.equal(await page.locator('#monthlyView button.roll-month[data-item-month]:visible').count(), 12);
  const factor = sumWeights(ids);
  if (year === 2026) {
    assert.equal(await metric(page, '年度验收预算'), 10 * factor, label + ': annual budget, 万元');
    assert.equal(await metric(page, '本年已验收'), 2 * factor, label + ': current receipts, 万元');
  } else {
    assert.equal(await metric(page, '累计验收金额'), 1.5 * factor, label + ': historical receipts, 万元');
    assert.doesNotMatch(await page.locator('#metrics .annual').innerText(), /余额|验收预算|执行率/);
  }
  assert.equal(await metric(page, '累计净占用'), 8 * factor, label + ': lifecycle commitments, 万元');
}

async function metric(page, label) {
  const amount = page.locator('#metrics').getByText(label, { exact: true }).locator('..').locator('dd');
  return Number((await amount.innerText()).replace(/[,\s]/g, ''));
}

async function drillActions(page, ids) {
  const back = page.locator('#backToSource');
  const links = [
    [page.locator('#dashboardScope .scope-directory'),'年度验收'],
    [page.locator('#metrics [data-card-items=annual]'),'年度验收'],
    [page.locator('#metrics [data-card-items=life]'),'生命周期 BR'],
    [page.locator('#monthlyView .roll-month[data-item-month="3"]'),'月度验收']
  ];
  for (const [link, label] of links) {
    await link.click();
    assert.deepEqual(await gridIds(page), sorted(ids), label + ': item ids after drilling');
    assert.equal(await page.locator('#itemMode [aria-pressed=true]').innerText(), label);
    await back.click();
  }
}

async function reference(page, ids, year) {
  await page.locator('#openReference').click();
  const dialog = page.locator('#reference[open]');
  for (const [tab,selector,attribute,prefix] of [
    ['BR 明细','tbody [data-record-link]','data-item',''],
    ['合同明细','tbody [data-record-link]','data-contract','C-'],
    ['验收记录','[data-receipt-index]',null,year === 2025 ? 'YS25-' : 'YS26-']
  ]) {
    await dialog.locator('#refNav').getByRole('button',{name:tab,exact:true}).click();
    const records = dialog.locator('#refContent').locator(selector);
    const values = await records.evaluateAll((nodes,attr) => nodes.map(n => attr ? n.getAttribute(attr) : n.textContent.trim()),attribute);
    assert.deepEqual(sorted(values), sorted(ids.map(id=>prefix+id)), tab + ': scoped record identities');
  }
  await dialog.locator('#refNav').getByRole('button',{name:'年度对照',exact:true}).click();
  const years = await dialog.locator('#refContent tbody tr').evaluateAll(nodes => nodes.map(row => [...row.cells].map(cell=>Number(cell.textContent.trim().replace(/,/g,'')))));
  assert.deepEqual(years, [[2026,2*sumWeights(ids),ids.length],[2025,1.5*sumWeights(ids),ids.length]],'annual history uses scoped receipts');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  // Closing also steps back over the dialog's history entry; let that finish before navigating.
  await page.waitForFunction(() => !history.state?.overlay);
}

async function viewport(page, stage) {
  const bounds = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
  assert(bounds[1] <= bounds[0] + 1, stage + ': page overflows at ' + bounds.join(' / '));
}

async function run(browser, url, width) {
  const page = await browser.newPage({ viewport: { width, height: 880 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  try {
    await page.addInitScript(data => {
      if (new URLSearchParams(location.search).has('flatFixture')) {
        data.groups = [];
        data.projects = data.projects.map(({id, name}) => ({id, name}));
      }
      document.addEventListener('budget-reader-ready', () => {
        window.CircleBudgetReader = BudgetData.createCircleAdapter(() => data, '层级回归');
      }, { once: true });
    }, fixture());
    async function visit(params = '', hash = '') {
      const location = new URL(url);
      location.search = params;
      location.hash = hash;
      await page.goto(location.href);
      await page.locator('#board:visible').waitFor();
    }
    const everyone = ['R1','M1','L1','L2','S1','F1'];
    const family = ['R1','M1','L1','L2','S1'];
    const middle = ['M1','L1','L2'];
    const leaf = ['L1','L2'];
    const comparison = page.locator('#compareTable');
    const projectRow = name => comparison.getByRole('button', { name:'查看项目 '+name,exact:true }).locator('xpath=ancestor::tr');
    await visit();
    await scope(page,everyone,'department'); await drillActions(page,everyone); await reference(page,everyone,2026);
    await projectRow('平台总项目').locator('td').last().click();
    await scope(page,family,'parent project'); await drillActions(page,family); await reference(page,family,2026);
    const direct = comparison.locator('tbody tr').filter({hasText:'本级直属条目'});
    await direct.locator('[data-pc-items]').click();
    assert.deepEqual(await gridIds(page),['R1'],'parent direct entries do not include children');
    assert.match(await page.locator('#gridCaption').innerText(),/本级直属/);
    assert.match(await page.locator('#itemRollup').innerText(),/10\.00/);
    await page.locator('#backToSource').click();
    await scope(page,family,'returned from direct parent items');

    await projectRow('平台验证').getByRole('button',{name:'查看项目 平台验证',exact:true}).click();
    await scope(page,middle,'intermediate project');
    await pickProject(page,'道路验证');
    await scope(page,leaf,'third-level project'); await drillActions(page,leaf); await reference(page,leaf,2026);
    const entry = page.locator('#itemGrid').getByRole('button',{name:'查看预算条目 道路数据采集',exact:true});
    await entry.click();
    assert.equal(await page.locator('#dashboardTitle').innerText(),'道路数据采集');
    await page.goBack(); await scope(page,leaf,'browser Back restores scope');
    await page.goForward();
    assert.equal(await page.locator('#dashboardTitle').innerText(),'道路数据采集');
    await page.locator('#returnItems').click(); await scope(page,leaf,'return from item');
    await viewport(page,'project');

    await visit('group=A','items');
    await scope(page,['R1','M1','F1'],'professional group'); await drillActions(page,['R1','M1','F1']);
    await reference(page,['R1','M1','F1'],2026);
    await pickProject(page,'平台总项目'); await scope(page,['R1','M1'],'group-filtered root');
    await pickProject(page,'平台验证'); await scope(page,['M1'],'parent with all descendant projects in another group');
    await reference(page,['M1'],2026);
    assert.equal(await projectOption(page,'道路验证').count(),0,'group filter still bounds the navigation');
    await visit('group=B&project=R','items'); await scope(page,['L1','L2','S1'],'group-filtered descendants');
    await visit('project=F&year=2025','items'); await scope(page,['F1'],'independent project in a historical year',2025);
    assert.doesNotMatch(await page.locator('#itemGrid thead').innerText(),/余额|执行率/);
    await reference(page,['F1'],2025);
    await yearButton(page,2026).click(); await scope(page,['F1'],'current year restored');
    await visit('project=missing','items'); await scope(page,everyone,'unknown project resolves to department');
    await visit('flatFixture=1'); await scope(page,everyone,'department without groups or nesting');
    assert.equal(await page.locator('#filters').getByRole('group',{name:'专业组'}).count(),0);
    await pickProject(page,'平台总项目'); await scope(page,['R1'],'standalone project in flat source');
    await viewport(page,'ungrouped project');
    assert.deepEqual(errors, []);
    console.log('PASS', width + 'px', 'uniform department/group/project views, direct entries, cards, month, reference tabs, years and history');
  } finally { await page.close(); }
}

(async () => {
  const app = await openTarget(process.argv[2] || resolve(__dirname, '..', '..', '..', 'public', 'design', 'index.html'));
  let browser;
  try {
    browser = await playwright.chromium.launch({ channel:'chrome' });
    for (const width of [1440,375,320]) await run(browser, app.url, width);
  } finally {
    await browser?.close();
    await app.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
