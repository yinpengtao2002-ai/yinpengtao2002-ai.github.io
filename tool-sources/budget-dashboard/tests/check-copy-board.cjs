const { chromium } = require('playwright');
const {pathToFileURL} = require('node:url'), {resolve} = require('node:path'), assert = require('node:assert/strict');
const url=pathToFileURL(process.argv[2] || resolve(__dirname, '..', '..', '..', 'public', 'design', 'index.html')).href;
function matrix(text){return text.split(/\r?\n/).map(row=>row.split('\t'));}
async function run(b,w){
 const p=await b.newPage({viewport:{width:w,height:900},offline:true});
 try{
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedSheet=text;}}}));
  await p.goto(url);await p.locator('#board:visible').waitFor();p.setDefaultTimeout(4000);
  async function copy(name){
    const button=p.getByRole('button',{name:'复制'+name+'到 Excel',exact:true});
    await p.evaluate(()=>{window.copiedSheet=null;});await button.click();
    await p.waitForFunction(()=>typeof window.copiedSheet==='string');
    const text=await p.evaluate(()=>window.copiedSheet);assert.ok(text,'clipboard updated: '+name);
    const rows=matrix(text);assert.ok(rows.length>1);assert.ok(rows.every(r=>r.length===rows[0].length),'equal column counts '+name);
    return rows;
  }
  const desktop=w>680;
  let m=await copy('月度滚动预算');
  if(desktop){
    assert.equal(m[0].length,13);assert.deepEqual(m[1].slice(-2),['67.24','']);assert.deepEqual(m[2].slice(-2),['101.76','102.76']);
  }else{
    assert.equal(m.length,13);assert.deepEqual(m[11],['11','67.24','101.76']);assert.deepEqual(m[12],['12','','102.76']);
  }
  let c=await copy('项目对比');assert.match(c[0][3],/验收预算/);assert.equal(c.length,5);
  await p.locator('#comparison [data-pc-mode=life]').click();
  await p.locator('#comparison [data-pc-order=used]').click();c=await copy('项目对比');
  assert.match(c[0][3],/生命周期/);assert.equal(c[1][0],'2026-11-29');
  assert.deepEqual(c.slice(1).map(row=>Number(row[4])),c.slice(1).map(row=>Number(row[4])).sort((a,b)=>b-a));
  const items=await copy('预算条目');assert.equal(items.length,89);
  const expectedItems=await p.evaluate(async()=>{const s=await BudgetData.fetchSnapshot();return s.items.map(i=>i.id).sort();});
  assert.deepEqual(items.slice(1).map(row=>row[0]).sort(),expectedItems);
  await p.locator('#openReference').click();const r=p.locator('#reference');
  const br=await copy('BR 履约明细');assert.equal(br.length,164);
  await r.getByRole('button',{name:'合同明细',exact:true}).click();assert.equal((await copy('合同履约明细')).length,170);
  await r.getByRole('button',{name:'验收记录',exact:true}).click();
  const reference=await p.evaluate(async()=>{const s=await BudgetData.fetchSnapshot();const a=s.acceptances.filter(r=>r.date.startsWith('2026'));return a.map(x=>[x.id,x.amount]);});
  let receipts=await copy('实际验收记录');assert.equal(receipts.length,reference.length+1);
  const expected=new Map(reference);
  for (const line of receipts.slice(1))assert.equal(Number(line.at(-1)),expected.get(line[0]));
  await r.getByRole('button',{name:'11 月',exact:true}).click();receipts=await copy('实际验收记录');
  assert.ok(receipts.slice(1).every(x=>x.at(-2).startsWith('2026-11')));assert.equal(Math.round(receipts.slice(1).reduce((v,x)=>v+Number(x.at(-1)),0)),672400);
  await r.getByRole('button',{name:'年度对照',exact:true}).click();const years=await copy('年度对照');
  assert.deepEqual(years[0],['年度','实际验收金额（万元）','验收笔数']);
  assert.equal(years.length,7);assert.deepEqual(years.find(x=>x[0]==='2026'),['2026','903',String(reference.length)]);
  await r.locator('#closeReference').click();
  // An item page lists its own records; the drawer is only for one BR or contract.
  await p.locator('#itemGrid tr[data-item-id="I-01"] .ig-item-link').click();
  await p.locator('#refNav').getByRole('button',{name:'BR 明细',exact:true}).click();
  assert.equal((await copy('BR 履约明细')).length,35);
  assert.equal(await p.locator('#records tbody tr').count(),20);
  await p.locator('#records button.bd-br-code').first().click();
  const d=p.locator('#budget-history-drawer');await d.waitFor();
  assert.ok((await copy('BR 合同明细')).length>1);
  await d.locator('.bd-crumb button').first().click();await d.waitFor({state:'hidden'});
  assert.ok(await p.locator('#records').isVisible());
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  assert.deepEqual(errors,[]);console.log('PASS offline',w,'px copied filtered, ordered, numeric tables');
 }finally{await p.close();}
}
(async()=>{const b=await chromium.launch({channel:'chrome'});try{for(const w of [1440,375,320])await run(b,w);}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
