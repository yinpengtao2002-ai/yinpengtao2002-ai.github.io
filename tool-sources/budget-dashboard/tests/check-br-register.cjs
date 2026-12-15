'use strict';
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(process.argv[2] || resolve(__dirname, '..', '..', '..', 'public', 'design', 'index.html')).href;
const id = 'BR202611230109';
const legacy = 'BR-旧台账';
const sample = {
  department:{id:'D',name:'测试部门'}, currency:'CNY', asOf:'2027-02-28', years:[2026,2027],
  projects:[{id:'P',name:'勒芒26B',brLifetimeLimit:1000000}],
  items:[{id:'I',projectId:'P',name:'设计验证'}],
  allocations:[{id:'A26',year:2026,itemId:'I',amount:400000},{id:'A27',year:2027,itemId:'I',amount:400000}],
  brs:[{id,itemId:'I',amount:700000.71},{id:legacy,itemId:'I',amount:11000.23},{id:'BR202703010001',itemId:'I',amount:900}],
  contracts:[
    {id:'C1',brId:id,title:'样件制作',amount:400000.4,signedAt:'2026-12-01'},
    {id:'C2',brId:id,title:'耐久测试',amount:200000.02,signedAt:'2027-01-05',closedAt:'2027-02-20'},
    {id:'C3',brId:legacy,title:'历史合同',amount:10000,signedAt:'2026-01-03'}
  ],
  acceptances:[
    {id:'R1',contractId:'C1',date:'2026-12-28',amount:110000.05},
    {id:'R2',contractId:'C1',date:'2027-02-08',amount:30000.01},
    {id:'R3',contractId:'C2',date:'2027-02-15',amount:20000},
    {id:'R4',contractId:'C3',date:'2027-01-10',amount:7200}
  ]
};
const columns = ['BR 编号','合同数','BR 金额','合同签约总额','累计已验收'];
const numbers = [700000.71,600000.42,160000.06];
async function tableCheck(table) {
  assert.deepEqual(await table.locator('thead th').allTextContents(),columns);
  const row = table.locator('tbody tr').filter({has:table.page().getByRole('button',{name:new RegExp(id)})});
  assert.equal(await row.locator('td.bd-count-col').textContent(),'2');
  assert.deepEqual((await row.locator('td:not(.bd-count-col)').allTextContents()).map(t=>Number(t.replaceAll(',','').trim())),numbers);
}
async function copyCheck(p,root,label) {
  await p.evaluate(()=>{window.testCopy='';});
  await root.getByRole('button',{name:'复制'+label+'到 Excel',exact:true}).click();
  const [header, ...rows]=(await p.evaluate(()=>window.testCopy)).split(/\r?\n/).map(x=>x.split('\t'));
  const record=rows.find(row=>row.includes(id));
  assert(record);
  assert.doesNotMatch(header.join(' '),/审批|批准日期|通过时间/);
  const fields = columns.map((h,i)=>i<2?h:h+'（元）');
  assert.deepEqual(fields.map(h=>record[header.indexOf(h)]),[id,'2',...numbers.map(String)]);
  const dateCol=header.findIndex(h=>h.includes('提报日期'));
  assert.equal(record[dateCol],'2026-11-23');
  return rows;
}
async function check(browser,width) {
  const p=await browser.newPage({viewport:{width,height:800}});
  const errors=[]; p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000);
  await p.addInitScript(data=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.testCopy=text;}}});
    document.addEventListener('budget-reader-ready',()=>{window.CircleBudgetReader=BudgetData.createCircleAdapter(async()=>data,'模拟台账')},{once:true});
  },sample);
  await p.goto(url);
  await p.locator('#board').waitFor();
  const asOf=await p.evaluate(async()=>{
    const source=await CircleBudgetReader.fetchSnapshot();
    const t=BudgetData.summarize(source,{year:2027});
    const historical=await CircleBudgetReader.fetchSnapshot({cutoff:'2026-02-01'});
    const old=BudgetData.summarize(source,{year:2026,cutoff:'2026-02-01'});
    return [source.brs.map(b=>b.id),t.lifeBrAmount,t.annualAccepted,BudgetData.rollingYear(source,{year:2027}).map(m=>m.actual).slice(0,2),historical.brs.map(b=>b.id),old.lifeBrAmount];
  });
  assert.deepEqual(asOf,[[id,legacy],711000.94,57200.01,[7200,50000.01],[legacy],11000.23]);
  const r=p.locator('#reference'),d=p.locator('#budget-history-drawer');
  await p.locator('#openReference').click();await r.waitFor();
  assert.match(await r.locator('#referencePath').innerText(),/ · 元$/);
  assert.doesNotMatch(await r.innerText(),/审批/);
  const table=r.locator('table.bd-br-table');
  await tableCheck(table);
  await copyCheck(p,r,'BR 履约明细');
  await table.getByRole('button',{name:new RegExp(id)}).click();
  assert.doesNotMatch(await d.innerText(),/审批/);
  assert.match(await d.locator('.bd-note').innerText(),/2026[.\-/]11[.\-/]23/);
  assert.deepEqual((await d.locator('.bd-br-figures dd').allTextContents()).map(t=>Number(t.replaceAll(',',''))),numbers);
  await d.locator('[data-go=item]').click();await d.locator('[data-tab=brs]').click();
  await tableCheck(d.locator('table.bd-br-table'));const copied=await copyCheck(p,d,'BR 明细');
  assert(copied.some(row=>row.includes(legacy)));
  await d.getByRole('button',{name:new RegExp(legacy)}).click();
  const text=await d.innerText();
  assert.doesNotMatch(text,/undefined|Invalid Date|审批/);
  assert.equal(await d.locator('button[data-contract]').count(),1);
  await d.locator('.bd-close').click();
  await r.getByRole('button',{name:'合同明细',exact:true}).click();
  assert.match(await r.locator('#referencePath').innerText(),/ · 万元$/);
  assert.deepEqual(errors,[]);await p.close();
  console.log('PASS '+width+'px: minimal BR input, cutoff, two contracts, cross-year receipts, shared table / TSV and legacy IDs');
}
(async()=>{const browser=await chromium.launch({channel:'chrome'});try{for(const width of [1440,360])await check(browser,width);}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
