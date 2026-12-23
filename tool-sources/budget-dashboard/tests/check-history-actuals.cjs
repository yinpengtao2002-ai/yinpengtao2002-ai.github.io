'use strict';
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const { chromium } = require('playwright');
const url = pathToFileURL(process.argv[2] || resolve(__dirname, '..', '..', '..', 'public', 'design', 'index.html')).href;
const forbidden = /预算执行|执行率|验收预算|年度预算|可验收余额|目标|预测|预计|待验收|超预算/;
const amount = num => Number(num.replace(/[,\s元]/g,''));
const fixture = {
  asOf:'2026-11-29',currency:'CNY',department:{id:'D',name:'测试部门'},years:[2022,2025,2026],
  projects:[{id:'p1',name:'山原26B',brLifetimeLimit:2000000},{id:'p2',name:'山原26B-G1',brLifetimeLimit:300000}],
  items:[{id:'i',projectId:'p1',name:'整车验证'},{id:'j',projectId:'p2',name:'材料测试'}],
  allocations:[{id:'only-current',year:2026,itemId:'i',amount:300000}],
  brs:[{id:'BR202205170085',itemId:'i',amount:729000},{id:'BR202512010073',itemId:'j',amount:41000}],
  contracts:[{id:'c1',brId:'BR202205170085',signedAt:'2022-06-01',title:'整车验证',amount:690000},
    {id:'c2',brId:'BR202512010073',signedAt:'2025-12-01',title:'材料测试',amount:41000}],
  acceptances:[{id:'a',contractId:'c1',date:'2025-02-13',amount:200000.25},
    {id:'b',contractId:'c1',date:'2025-12-01',amount:56789.13},{id:'c',contractId:'c2',date:'2025-12-11',amount:10000.1},
    {id:'d',contractId:'c1',date:'2026-08-01',amount:10000}],
  rollingMonths:[]
};
async function copy(panel) {
  const p = panel.page();
  await p.evaluate(()=>window.historyTSV=null);
  await panel.locator('button.bc-copy:visible').first().click();
  await p.waitForFunction(()=>typeof window.historyTSV==='string');
  return (await p.evaluate(()=>window.historyTSV)).split(/\r?\n/u).map(line=>line.split('\t'));
}
async function monthlyAmounts(p) {
  const rows=await copy(p.locator('#monthlyView'));
  assert.doesNotMatch(rows.flat().join(' '),forbidden);
  const values=rows[0].length===13 ? rows[1].slice(1) : rows.slice(1).map(r=>r[1]);
  assert.equal(values.length,12);
  return values.map(Number);
}
async function checkOverview(p) {
  await p.locator('#comparison .pc-table').waitFor();
  await p.locator('#itemGrid .ig-table').waitFor();
  assert.equal(await p.locator('#itemGrid .bc-copy:visible').count(),1);
}
async function run(browser,width,legacyBudget){
  const raw=structuredClone(fixture);
  if(legacyBudget){
    raw.allocations.push({id:'old-limit',itemId:'i',year:2025,amount:99999999});
    raw.rollingMonths.push({id:'old-plan',itemId:'i',year:2025,month:12,budgetAmount:999999,forecastRemaining:999999});
  }else{
    delete raw.allocations;
    delete raw.rollingMonths;
  }
  const p=await browser.newPage({viewport:{width,height:850},offline:true});
  p.setDefaultTimeout(5500);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  try{
    await p.addInitScript(raw=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.historyTSV=text;}}});
      document.addEventListener('budget-reader-ready',()=>{window.CircleBudgetReader=BudgetData.createCircleAdapter(async()=>raw,'测试数据');},{once:true});
    },raw);
    await p.goto(url+'?year=2025');await p.locator('#board').waitFor();
    await checkOverview(p);
    const sections=['#statement','#metrics .annual','#rolling','#comparison .pc-table','#itemGrid .ig-table','#itemRollup'];
    for(const selector of sections)assert.doesNotMatch(await p.locator(selector).innerText(),forbidden,selector);
    const byYear=y=>p.locator('#yearChoices').getByRole('button',{name:String(y),exact:true});
    const first=p.locator('#metrics .annual dd').first();
    assert.equal(amount(await first.getAttribute('title')),266789.48);
    assert.match(await p.locator('#metrics .annual').innerText(),/3 笔/);
    const lifecycle = await p.locator('#metrics .lifetime').innerText();
    const allMonths=await monthlyAmounts(p);
    assert.equal(allMonths[1],20.000025);assert.equal(allMonths[11],6.678923);
    const comp=await copy(p.locator('#compareTable'));
    assert.doesNotMatch(comp.flat().join(' '),forbidden);
    assert.deepEqual(comp.slice(1).map(r=>+r.at(-1)).sort((a,b)=>a-b),[1.00001,25.678938]);
    const departmentItems=await copy(p.locator('#itemGrid'));
    assert.doesNotMatch(departmentItems[0].join(' '),forbidden);
    assert.deepEqual(departmentItems.slice(1).map(row=>[row[0],Number(row.at(-1))]),[['i',25.678938],['j',1.00001]]);
    await p.locator('#rolling button.roll-month[data-item-month="12"]').click();
    const departmentMonthItems=await copy(p.locator('#itemGrid'));
    assert.doesNotMatch(departmentMonthItems[0].join(' '),forbidden);
    assert.deepEqual(departmentMonthItems.slice(1).map(row=>[row[0],Number(row.at(-1))]),[['i',5.678913],['j',1.00001]]);
    await p.locator('#itemMode').getByRole('button',{name:'年度验收',exact:true}).click();
    const projects=p.locator('#filters').getByRole('group',{name:'项目',exact:true});
    const pick=async name=>{await projects.locator('.fm-toggle').click();await projects.locator('.fm-list').getByRole('button',{name,exact:true}).click();};
    await pick('山原26B');
    await p.locator('#itemGrid .ig-table').waitFor();
    assert.equal(amount(await first.getAttribute('title')),256789.38);
    for(const selector of ['#itemGrid .ig-table','#itemRollup'])assert.doesNotMatch(await p.locator(selector).innerText(),forbidden);
    const projectMonths=await monthlyAmounts(p);
    assert.equal(projectMonths[1],20.000025);assert.equal(projectMonths[11],5.678913);
    const items=await copy(p.locator('#itemGrid'));
    assert.doesNotMatch(items[0].join(' '),forbidden);
    assert.equal(items.length,2);assert(items[1].includes('i'));assert(items[1].includes('25.678938'));
    assert(!items.flat().includes('1.00001'));
    const s = await p.evaluate(async()=>{
      const data=await CircleBudgetReader.fetchSnapshot(), opts={year:2025};
      const js=BudgetData.summarize(data,opts), sql=await BudgetSQL.open(data);
      try {
        const total=sql.annualTotals(opts),one=sql.listItems(opts).rows[0];
        return {annual:[js.annualBudget,js.annualRemaining,js.annualRate,total.annualBudget,total.annualRemaining,total.annualRate,one.annualBudget,one.annualRemaining],
          actual:[js.annualAccepted,total.annualAccepted,total.acceptedCount],plans:[BudgetData.rollingYear(data,opts),sql.rollingYear(opts)].map(rows=>rows.every(r=>r.budget==null&&r.forecast==null&&r.expected==null))};
      }finally{sql.close();}
    });
    assert.deepEqual(s,{annual:Array(8).fill(null),actual:[266789.48,266789.48,3],plans:[true,true]});
    await p.locator('#rolling button.roll-month[data-item-month="12"]').click();
    assert.doesNotMatch(await p.locator('#itemRollup').innerText(),forbidden);
    // The item page carries the figures and the records of that item, opened on the month in view.
    await p.locator('#items tr[data-item-id="i"] .ig-item-link').click();
    const records=p.locator('#records');
    assert.match(await records.locator('.note-strong').innerText(),/1 笔实际验收 · 合计 56,789.13 元/);
    assert.doesNotMatch(await p.locator('#dashboardSurface').innerText(),forbidden);
    assert.equal(amount(await first.getAttribute('title')),256789.38);
    await byYear(2026).click();assert.match(await p.locator('#metrics .annual').innerText(),/验收预算/);
    await byYear(2025).click();assert.doesNotMatch(await p.locator('#dashboardSurface').innerText(),forbidden);
    await p.locator('#returnItems').click();
    await pick('全部');
    await checkOverview(p);
    await p.locator('#itemMode').getByRole('button',{name:'年度验收',exact:true}).click();
    assert.deepEqual(await copy(p.locator('#itemGrid')),departmentItems,'Department item scope restored');
    assert.equal(amount(await first.getAttribute('title')),266789.48);
    assert.deepEqual(await monthlyAmounts(p),allMonths,'Department monthly amounts restored');
    await p.locator('#openReference').click();
    const ref=p.locator('#reference');await ref.locator('[data-ref-tab=history]').click();
    const history=await copy(ref.locator('#refContent'));
    assert.doesNotMatch(history.flat().join(' '),forbidden);
    assert.deepEqual(history.slice(1),[['2026','1','1'],['2025','26.678948','3'],['2022','0','0']]);
    await ref.locator('[data-ref-tab=records]').click();
    const entries=await copy(ref.locator('#refContent'));
    assert.equal(entries.length-1,3);
    await ref.locator('#closeReference').click();
    await byYear(2022).click();assert.equal(amount(await first.getAttribute('title')),0);
    await byYear(2026).click();assert.match(await p.locator('#metrics .annual').innerText(),/预算执行率/);
    assert.equal(await p.locator('#metrics .lifetime').innerText(),lifecycle);
    assert.deepEqual(errors,[]);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log('PASS history actuals, source '+(legacyBudget?'with archived plans':'without funding or plans')+', '+width+'px');
  }finally{await p.close();}
}
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
  await run(b,1280,true);await run(b,360,false);
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
