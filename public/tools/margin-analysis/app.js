/** 单车归因的界面。数字都由 engine.js 的 analyze 算好，这里只管显示和操作。 */
(() => {
const $=id=>document.getElementById(id), E=globalThis.MarginEngine;
const S={rows:[],cols:null,source:'',raw:null,over:{},metric:'',base:'',curr:'',dim:'',path:[],view:'self',anchor:0,mode:'layered',unit:'车',fmt:'number',hide:{},all:false,sort:null};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const num=v=>E.formatMetricValue(v,S.fmt), sgn=v=>E.formatContributionLabel(v,S.fmt), qty=v=>E.formatMetricNumber(v);
const abs=v=>num(Math.abs(v)), pct=v=>(v*100).toFixed(0)+'%';
const dimName=d=>S.cols.dimNames[d]||d;
const metricCfg=()=>S.cols.metricColumns.find(m=>m.key===S.metric);
const metricName=(m=metricCfg())=>E.buildMetricDisplayLabel(m.metricType,S.unit,m.denominatorLabel,S.fmt);
const den=()=>S.cols.denominatorLabel||'销量';
// 标题是宋体，数字换成无衬线，和预算看板一致；名称里的数字不动
const headline=s=>$('title').innerHTML=s.split(/( · |(?<![\w-])-?\d[\d,.]*%?(?![\w-]))/).map((x,i)=>i%2?`<b>${x}</b>`:esc(x)).join('');
const tone=v=>v>1e-9?'up':v<-1e-9?'down':'flat';

// 全部检查通过才替换现有数据；keep 为真时（只改字段用途）保留当前的期间、指标和格式
function load(raw,source,over={},keep=false){
  if(!raw?.length) throw Error('文件里没有数据。');
  let c=E.normalizeUploadedRows(raw,over);
  const unsure=c.ambiguousColumns;
  if(unsure.length){over={...over};unsure.forEach(h=>over[h]='ignore');c=E.normalizeUploadedRows(raw,over)}
  const rates=c.ignoredRateColumns.join('、');
  if(!c.metricColumns.length&&rates) throw Error(`「${rates}」是比率或单位值，不能直接相加。请上传对应的总额列，例如“边际”和“净收入”。`);
  if(c.missingCols.length) throw Error(`缺少必要列：${c.missingCols.join('、')}。\n现在的列：${c.sourceHeaders.join('、')}`);
  if(!c.dimCols.length) throw Error('至少需要一个维度列，例如“国家”或“车型”。');
  const v=E.validateMarginNumericRows(c.rows,c.metricColumns,c.dimCols,{sheet:source,denominatorLabel:c.denominatorLabel,dimNames:c.dimNames});
  if(v.issues.length) throw Error(E.formatMarginDataIssues(v.issues));
  const p=E.selectDefaultComparisonPeriods(v.rows.map(r=>r.Month));
  if(p.months.length<2) throw Error('至少需要两个有效月份，才能比较基期和当期。');
  const was=keep&&metricCfg(), stay=k=>keep&&p.months.includes(S[k]);
  const pref=(was&&c.metricColumns.find(m=>m.sourceHeader===was.sourceHeader))||c.metricColumns.find(m=>m.metricType==='边际')||c.metricColumns[0];
  Object.assign(S,{raw,source,over,cols:c,rows:E.expandPerUnitMetrics(v.rows,c.metricColumns),months:p.months,base:stay('base')?S.base:p.baseMonth,curr:stay('curr')?S.curr:p.currMonth,metric:pref.key,
    path:[],hide:{},view:'self',anchor:0,sort:null,fmt:keep?S.fmt:E.isRatioDenominator(c.denominatorLabel)?'percent':'number',
    dim:c.dimCols.find(d=>c.dimNames[d]==='车型')||c.dimCols[0]});
  const said=[unsure.length&&`「${unsure.join('、')}」整列是空的，没有使用。`,rates&&`「${rates}」是比率或重复的单位值，不能相加，没有使用。`].filter(Boolean).join('');
  $('notice').hidden=!said;$('notice').textContent=said&&said+'可以在“数据与设置”的字段用途里改。';
  controls(); render();
}

const compute=()=>E.analyze(S.rows,{metric:S.metric,base:S.base,curr:S.curr,dim:S.dim,dims:S.cols.dimCols,path:S.path,view:S.view,anchor:S.anchor,mode:S.mode,hidden:S.hide});
const spaced=s=>s.replace(/^(?=[\w(])/,' ').replace(/([\w)])$/,'$1 '); // 英文名和中文之间留空
const anchorName=i=>i?S.path[i-1].value:'整体';

function shown(m){
  const max=8; let list=m.items;
  if(list.length>max+1){
    const rest=list.slice(max),t=k=>rest.reduce((s,r)=>s+r[k],0);
    const o={name:`其他 ${rest.length} 项`,other:true};
    ['Vol_Base','Vol_Curr','Total_Margin_Base','Total_Margin_Curr','Mix_Effect','Rate_Effect','Total_Contribution','shareBase','shareCurr'].forEach(k=>o[k]=t(k));
    o.Margin_Unit_Base=o.Vol_Base?o.Total_Margin_Base/o.Vol_Base:0;o.Margin_Unit_Curr=o.Vol_Curr?o.Total_Margin_Curr/o.Vol_Curr:0;
    return [...list.slice(0,max).sort((a,b)=>a.Total_Contribution-b.Total_Contribution),o];
  }
  return [...list].sort((a,b)=>a.Total_Contribution-b.Total_Contribution);
}

function scale(start,list,end){
  let c=start;const pts=[start,end];list.forEach(r=>pts.push(c+=r.Total_Contribution));
  const lo=Math.min(...pts),hi=Math.max(...pts),span=(hi-lo)||Math.abs(hi)*.1||1;
  if(lo>span*1.5) return{min:lo-span*.7,max:hi+span*.16,cut:1,zero:null};
  if(-hi>span*1.5) return{min:lo-span*.16,max:hi+span*.7,cut:-1,zero:null};
  const a=Math.min(0,lo),b=Math.max(0,hi),s=(b-a)||1;
  return{min:a-(a<0?s*.12:0),max:b+s*.12,cut:0,zero:0};
}

const nextDim=()=>{const used=new Set([...S.path.map(p=>p.dim),S.dim]);return S.cols.dimCols.find(d=>!used.has(d))};

let from=null, painted=false;
function render(){
  const m=compute(),name=metricName(),who=S.path.length?S.path.map(p=>p.value).join(' · ').replace(/([\w)])$/,'$1 ')+'的':'';
  // 路径
  const root=Object.values(S.hide).some(s=>s.size)?'全部（已筛选）':'全部';
  $('path').innerHTML=S.path.length?`<button data-i="-1">${root}</button>`+S.path.map((p,i)=>`<span aria-hidden="true">/</span>`+(i<S.path.length-1?`<button data-i="${i}">${esc(p.value)}</button>`:`<span>${esc(p.value)}</span>`)).join(''):`<span>${root}</span>`;
  $('path').querySelectorAll('button').forEach(b=>b.onclick=()=>{const i=+b.dataset.i;S.dim=S.path[i+1].dim;S.path=S.path.slice(0,i+1);if(!S.path.length)S.view='self';S.anchor=Math.max(0,Math.min(S.anchor,i));render()});
  // 结论
  const b=m.self.base.avgMargin,c=m.self.curr.avgMargin,d=c-b,of=m.depth?spaced(anchorName(m.depth))+'的':'整体';
  if(!m.ok) headline(`所选期间没有${den()}，算不出${name}`);
  else if(m.impact){const v=m.total;headline(Math.abs(v)<1e-9?`${who.slice(0,-1)}对${of}${name}没有影响`:`${who.slice(0,-1)}把${of}${name}拉${v>0?'高':'低'}了 ${abs(v)}`)}
  else headline(Math.abs(d)<1e-9?`${who}${name}持平，${num(c)}`:`${who}${name}从 ${num(b)} ${d>0?'升':'降'}到 ${num(c)}`);
  const top=m.items[0],eff=(l,v)=>/^[≈0]/.test(sgn(v))?`${l}基本没有影响`:`${l}拉${v>0?'高':'低'} <strong>${abs(v)}</strong>`;
  $('lead').innerHTML=m.ok&&top?`按${esc(dimName(S.dim))}看，${eff('销量结构',m.mix).replace('销量',esc(den()))}，${eff(esc(name)+'自身变化',m.rate)}。${Math.abs(top.Total_Contribution)>1e-9&&m.items.length>1?`影响最大的是 <strong>${esc(top.name)}</strong>，${top.Total_Contribution>0?'拉高':'拉低'} <strong>${abs(top.Total_Contribution)}</strong>。`:''}`:'换一个期间或放宽筛选。';
  // 维度
  const used=new Set(S.path.map(p=>p.dim));
  $('tabs').innerHTML=S.cols.dimCols.filter(x=>!used.has(x)).map(x=>`<button role="tab" data-d="${x}" aria-selected="${x===S.dim}" tabindex="${x===S.dim?0:-1}">${esc(dimName(x))}</button>`).join('');
  const tabs=[...$('tabs').children];
  tabs.forEach((t,i)=>{t.onclick=()=>{S.dim=t.dataset.d;render()};t.onkeydown=e=>{const k={ArrowRight:1,ArrowLeft:-1}[e.key];if(!k)return;S.dim=tabs[(i+k+tabs.length)%tabs.length].dataset.d;render();$('tabs').querySelector('[aria-selected=true]').focus()}});
  const at=tabs.find(t=>t.dataset.d===S.dim);if(at)$('tabs').scrollLeft=Math.max(0,at.offsetLeft-$('tabs').offsetLeft-60);
  $('view').innerHTML=S.path.length?`<div class="switch"><button data-v="self" aria-pressed="${!m.impact}" ${m.missing?'disabled':''}>看自身变动</button><button data-v="impact" aria-pressed="${m.impact}">看对${m.depth?'基准':'整体'}的影响</button></div>${m.impact&&S.path.length>1?`<label class="pick">影响基准<select id="anchor">${S.path.map((_,i)=>`<option value="${i}" ${i===m.depth?'selected':''}>${esc(anchorName(i))}</option>`).join('')}</select></label>`:''}`:'';
  $('view').querySelectorAll('button').forEach(x=>x.onclick=()=>{S.view=x.dataset.v;render()});
  if($('anchor'))$('anchor').onchange=e=>{S.anchor=+e.target.value;render();$('anchor')?.focus()};
  $('note').hidden=!(m.missing&&S.path.length&&m.ok);
  $('note').textContent=`${S.path.at(-1)?.value||''}${m.missing}${den()}，没有自身变动可拆，这里看它对${anchorName(m.depth)}的影响。`;
  draw(m); table(m);
  const n=Object.values(S.hide).filter(s=>s.size).length;$('filterBtn').innerHTML=`筛选<b>${n?`${n} 个维度`:'全部'}</b>`;$('filterBtn').classList.toggle('on',n>0);
}

function draw(m){
  const box=$('chart');box.innerHTML='';$('cutNote').textContent='';hideTip();
  if(!m.ok||!m.items.length)return;
  const list=shown(m),start=m.impact?0:m.ref.base.avgMargin,end=m.impact?m.total:m.ref.curr.avgMargin,k=scale(start,list,end),phone=matchMedia('(max-width:760px)').matches,nd=nextDim();
  if(k.cut)$('cutNote').textContent='首尾两根只画了末段，没有从 0 画起';
  const P=v=>(v-k.min)/(k.max-k.min)*100;
  const tot=v=>k.cut?[k.cut>0?0:P(v),k.cut>0?P(v):100]:[Math.min(P(0),P(v)),Math.max(P(0),P(v))];
  const cols=[];let cum=start;
  if(!m.impact)cols.push({t:1,name:S.base,label:E.formatPeriodLabel(S.base),v:start,r:tot(start),lv:P(start)});
  list.forEach(r=>{const a=cum;cum+=r.Total_Contribution;cols.push({r:[Math.min(P(a),P(cum)),Math.max(P(a),P(cum))],row:r,label:r.name,v:r.Total_Contribution,lv:P(cum)})});
  cols.push({t:1,label:m.impact?'合计影响':E.formatPeriodLabel(S.curr),v:end,r:tot(end),lv:P(end)});
  const cls=c=>c.t?`total ${k.cut?'cut':''} ${k.cut<0?'neg':''}`:tone(c.v);
  const can=c=>c.row&&!c.row.other&&nd, txt=c=>c.t&&!m.impact?num(c.v):sgn(c.v);
  const say=c=>c.t?`${c.label} ${num(c.v)}`:`${c.label}，贡献 ${sgn(c.v)}，结构 ${sgn(c.row.Mix_Effect)}，费率 ${sgn(c.row.Rate_Effect)}${can(c)?`。点开看${dimName(nd)}`:''}`;
  const go=(c,el)=>{const q=el.querySelector('.block').getBoundingClientRect();from=q;S.path=[...S.path,{dim:S.dim,value:c.row.name}];S.dim=nd;render();$('title').scrollIntoView({block:'nearest'})};
  const u=(r,x)=>r['Vol_'+x]?num(r['Margin_Unit_'+x]):'—';

  if(phone){
    const w=document.createElement('div');w.className='list';
    cols.forEach(c=>{const el=document.createElement(can(c)?'button':'div');el.className='item';el.innerHTML=`<b>${esc(c.label)}</b><div class="track"><div class="block ${cls(c)}" style="left:${c.r[0]}%;width:${c.r[1]-c.r[0]}%"></div></div><em>${txt(c)}</em>`+(c.t?'':`<small>结构 ${sgn(c.row.Mix_Effect)}　费率 ${sgn(c.row.Rate_Effect)}　占比 ${pct(c.row.shareBase)} 到 ${pct(c.row.shareCurr)}</small>`);
      if(can(c)){el.setAttribute('aria-label',say(c));el.onclick=()=>go(c,el)}w.append(el)});
    box.append(w);
  }else{
    const g=document.createElement('div');g.className='stage';g.style.gridTemplateColumns=`88px repeat(${cols.length},minmax(0,1fr))`;g.style.gridTemplateRows='auto repeat(5,auto)';
    g.innerHTML=`<div class="heads" aria-hidden="true"><div class="plot"></div><div class="cell name">&nbsp;</div><div class="cell">结构</div><div class="cell">费率</div><div class="cell">${esc(den())}占比</div><div class="cell">${esc(metricName())}</div></div>`;
    cols.forEach((c,i)=>{const el=document.createElement(can(c)?'button':'div');el.className='col';el.style.gridColumn=i+2;
      const below=!c.t&&c.v<0, top=100-c.r[1], negT=c.t&&(k.cut<0||(!k.cut&&c.v<0));
      const lab=(below||negT)?`top:calc(${100-c.r[0]}% + 6px)`:`bottom:calc(${c.r[1]}% + 6px)`;
      const pair=(a,b)=>`<span>${a} →</span> <span>${b}</span>`;
      el.innerHTML=`<div class="plot">${k.zero===0?`<div class="zero" style="bottom:${P(0)}%"></div>`:''}${i<cols.length-1?`<div class="link" style="bottom:${c.lv}%"></div>`:''}<div class="block ${cls(c)}" style="top:${top}%;height:${c.r[1]-c.r[0]}%"></div><div class="val" style="${lab}">${txt(c)}</div></div>`+
       `<div class="cell name" title="${esc(c.label)}">${esc(c.label)}</div>`+(c.t?`<div class="cell">${i===cols.length-1?sgn(m.mix):'&nbsp;'}</div><div class="cell">${i===cols.length-1?sgn(m.rate):'&nbsp;'}</div><div class="cell">&nbsp;</div><div class="cell">${m.impact?'&nbsp;':num(c.v)}</div>`
       :`<div class="cell">${sgn(c.row.Mix_Effect)}</div><div class="cell">${sgn(c.row.Rate_Effect)}</div><div class="cell pair">${pair(pct(c.row.shareBase),pct(c.row.shareCurr))}</div><div class="cell pair">${pair(u(c.row,'Base'),u(c.row,'Curr'))}</div>`);
      if(can(c)){el.setAttribute('aria-label',say(c));el.onclick=()=>go(c,el)}
      if(c.row){el.onpointermove=e=>e.pointerType==='mouse'&&tip(e,`<b>${esc(c.label)}</b><br>${esc(den())} ${qty(c.row.Vol_Base)} 到 ${qty(c.row.Vol_Curr)}<br>${esc(metricCfg().metricType)}总额 ${qty(c.row.Total_Margin_Base)} 到 ${qty(c.row.Total_Margin_Curr)}${can(c)?`<br>点开看${esc(dimName(nd))}`:c.row.other?'<br>在“全部明细”里看每一项':''}`);el.onpointerleave=hideTip}
      g.append(el)});
    box.append(g);
  }
  // 点开后，新柱子从被点的那根柱子里展开
  if(painted&&!document.hidden&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
    box.querySelectorAll('.block').forEach((b,i)=>{const r=b.getBoundingClientRect(),base=phone?'':'translateX(-50%) ';
      const kf=from?{transform:`translate(${from.x+from.width/2-r.x-r.width/2+(phone?0:-r.width/2)}px,${from.y-r.y}px)`,opacity:.3}:{transform:base+(phone?'scaleX(.2)':'scaleY(.2)'),opacity:1};
      b.animate([kf,{transform:base||'none',opacity:1}],{duration:from?460:320,delay:from?0:i*18,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'})});
    box.querySelectorAll('.val').forEach(v=>v.animate([{opacity:0},{opacity:1}],{duration:200,delay:220,fill:'backwards'}));
  }
  from=null;painted=true;
}

// 明细：数字保留原值，显示时再格式化，这样复制和下载出去能接着算
const head=()=>[dimName(S.dim),'基期'+den(),'当期'+den(),'基期占比','当期占比','基期'+metricName(),'当期'+metricName(),'结构','费率','贡献'];
const SHOW=[String,qty,qty,...Array(2).fill(v=>(v*100).toFixed(1)+'%'),...Array(2).fill(v=>v===null?'—':num(v)),sgn,sgn,sgn];
const cells=r=>[r.name,r.Vol_Base,r.Vol_Curr,r.shareBase,r.shareCurr,r.Vol_Base?r.Margin_Unit_Base:null,r.Vol_Curr?r.Margin_Unit_Curr:null,r.Mix_Effect,r.Rate_Effect,r.Total_Contribution];
let grid={head:[],rows:[],foot:null};
function table(m){
  const sum=k=>m.items.reduce((s,r)=>s+r[k],0), vb=sum('Vol_Base'), vc=sum('Vol_Curr');
  const rows=m.items.map(cells);
  if(S.sort){const {i,dir}=S.sort;rows.sort((a,b)=>a[i]===null?1:b[i]===null?-1:dir*(i?a[i]-b[i]:a[0].localeCompare(b[0],'zh-CN',{numeric:true})))}
  grid={head:head(),rows,foot:m.items.length?['合计',vb,vc,sum('shareBase'),sum('shareCurr'),vb?sum('Total_Margin_Base')/vb:null,vc?sum('Total_Margin_Curr')/vc:null,m.mix,m.rate,m.total]:null};
  const tr=r=>`<tr>${r.map((x,i)=>`<td>${esc(SHOW[i](x))}</td>`).join('')}</tr>`;
  const dir=i=>S.sort?.i===i?` aria-sort="${S.sort.dir>0?'ascending':'descending'}"`:'';
  $('full').innerHTML=`<table><thead><tr>${grid.head.map((x,i)=>`<th scope="col"${dir(i)}><button data-i="${i}">${esc(x)}</button></th>`).join('')}</tr></thead><tbody>${rows.map(tr).join('')}</tbody>${grid.foot?`<tfoot>${tr(grid.foot)}</tfoot>`:''}</table>`;
  $('full').querySelectorAll('th button').forEach(b=>b.onclick=()=>{const i=+b.dataset.i,first=i?-1:1;S.sort=S.sort?.i===i?{i,dir:-S.sort.dir}:{i,dir:first};table(m);$('full').querySelector(`[data-i="${i}"]`).focus()});
}
function exportRows(){
  const plain=(v,i)=>v===null?'':i===0?E.neutralizeSpreadsheetTextCell(v):i===3||i===4?(v*100).toFixed(2)+'%':String(+v.toPrecision(12));
  return [grid.head.map(E.neutralizeSpreadsheetTextCell),...grid.rows.concat(grid.foot?[grid.foot]:[]).map(r=>r.map(plain))];
}

function tip(e,html){const t=$('tip');t.innerHTML=html;t.hidden=false;const r=t.getBoundingClientRect();t.style.left=Math.min(e.clientX+16,innerWidth-r.width-8)+'px';t.style.top=Math.max(8,Math.min(e.clientY-r.height-12,innerHeight-r.height-8))+'px'}
function hideTip(){$('tip').hidden=true}

function controls(){
  const opt=(v,t,s)=>`<option value="${esc(v)}" ${v===s?'selected':''}>${esc(t)}</option>`;
  $('metric').innerHTML=S.cols.metricColumns.map(x=>opt(x.key,metricName(x),S.metric)).join('');
  ['base','curr'].forEach(k=>$(k).innerHTML=S.months.map(x=>opt(x,E.formatPeriodLabel(x),S[k])).join(''));
  $('format').value=S.fmt;
  $('source').textContent=`正在用：${S.source}，${S.rows.length} 行，${S.months.length} 个月份`;
  $('stamp').textContent=S.source;
  const roles=S.cols.columnKeyBySource;
  $('fields').innerHTML='';
  S.cols.sourceHeaders.forEach(h=>{const key=roles[h]||'',fixed=key==='Month'?'月份':key==='Sales Volume'?'分母':'';const l=document.createElement('label');l.className='field';l.innerHTML=`<span>${esc(h)}</span>`+(fixed?`<span style="color:var(--mut);padding:5px 0">${fixed}</span>`:`<select>${opt('dimension','维度',key.startsWith('Dim')?'dimension':'')}${opt('metric','指标',key.startsWith('Metric')?'metric':'')}${opt('ignore','不用',key?'':'ignore')}</select>`);
    const s=l.querySelector('select');if(s)s.onchange=()=>attempt(()=>load(S.raw,S.source,{...S.over,[h]:s.value},true))||controls();$('fields').append(l)});
  filters();
}
function filters(){
  const box=$('filter');box.innerHTML='';
  S.cols.dimCols.forEach(d=>{
    const vals=[...new Set(S.rows.map(r=>r[d]))].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
    const x=document.createElement('details'),title=document.createElement('summary');x.append(title);
    const name=()=>{const n=S.hide[d]?.size||0;title.textContent=dimName(d)+(n?` · 选了 ${vals.length-n}/${vals.length}`:'')};
    const set=(list,on)=>{const h=S.hide[d]??=new Set();list.forEach(v=>on?h.delete(v):h.add(v))};
    const rows=vals.map(v=>{const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.checked=true;i.onchange=()=>{set([v],i.checked);name();render()};l.append(i,v);return{v,l,i}});
    const sync=()=>{rows.forEach(r=>r.i.checked=!S.hide[d]?.has(r.v));name();render()};
    const visible=()=>rows.filter(r=>!r.l.hidden).map(r=>r.v);
    if(vals.length>8){const q=document.createElement('input');q.type='search';q.placeholder='找'+dimName(d);q.setAttribute('aria-label','找'+dimName(d));q.oninput=()=>rows.forEach(r=>r.l.hidden=!r.v.toLowerCase().includes(q.value.trim().toLowerCase()));x.append(q)}
    const acts=document.createElement('div');acts.className='acts';
    [['全选',()=>set(visible(),true)],['全不选',()=>set(visible(),false)],['只留这些',()=>{set(vals,false);set(visible(),true)}]].slice(0,vals.length>8?3:2).forEach(([t,f])=>{const b=document.createElement('button');b.textContent=t;b.onclick=()=>{f();sync()};acts.append(b)});
    x.append(acts,...rows.map(r=>r.l));name();box.append(x)});
  const all=document.createElement('button');all.id='reset';all.className='text';all.textContent='清除全部筛选';all.onclick=()=>{S.hide={};filters();render()};box.append(all);
}
function attempt(f){$('err').textContent='';try{f();return true}catch(e){fail(e);return false}}
// Excel 组件有 1MB，用到时才加载
let xlsx;
const loadXlsx=()=>xlsx??=new Promise((done,fail)=>{const s=document.createElement('script');s.src='../../vendor/xlsx/xlsx.full.min.js';s.onload=()=>done(globalThis.XLSX);s.onerror=()=>{xlsx=null;s.remove();fail(Error('Excel 组件没有加载成功，请检查网络后再试。'))};document.head.append(s)});
function fail(e){$('err').textContent=e.message;if(!$('drawer').open)$('drawer').showModal();$('err').scrollIntoView({block:'center'})}
async function read(file){
  if(!file)return;
  $('err').textContent='';
  try{
    const kind=file.name.toLowerCase().match(/\.(csv|xlsx|xls)$/)?.[1];
    if(!kind) throw Error('只能读 Excel（.xlsx、.xls）和 CSV 文件。');
    const buf=await file.arrayBuffer();
    load(kind==='csv'?E.parseCSV(E.decodeCsvText(buf),file.name):E.parseWorkbook(await loadXlsx(),new Uint8Array(buf)),file.name);
    if($('drawer').open)$('drawer').close();
  }catch(e){fail(e)}
}
function save(data,name,type){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const saveCsv=(text,name)=>save('\uFEFF'+text,name,'text/csv;charset=utf-8');

$('metric').onchange=e=>{S.metric=e.target.value;render()};
$('base').onchange=e=>{S.base=e.target.value;render()};$('curr').onchange=e=>{S.curr=e.target.value;render()};
$('filter').addEventListener('toggle',e=>{if(e.newState!=='open')return;const r=$('filterBtn').getBoundingClientRect(),w=$('filter').offsetWidth;$('filter').style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';$('filter').style.top=r.bottom+8+'px'});
$('setBtn').onclick=()=>$('drawer').showModal();$('closeBtn').onclick=()=>$('drawer').close();
$('drawer').onclick=e=>{if(e.target===$('drawer')&&e.clientX<$('drawer').getBoundingClientRect().left)$('drawer').close()};
$('file').onchange=e=>{read(e.target.files[0]);e.target.value=''};
const hasFile=e=>[...(e.dataTransfer?.types||[])].includes('Files');
document.ondragover=e=>{if(hasFile(e)){e.preventDefault();document.body.classList.add('dropping')}};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('dropping')};
document.ondrop=e=>{if(!hasFile(e))return;e.preventDefault();document.body.classList.remove('dropping');read(e.dataTransfer.files[0])};
document.querySelectorAll('[data-template]').forEach(b=>b.onclick=async()=>{
  const name='单车归因模板';
  if(b.dataset.template==='csv')return saveCsv(E.buildCsvTemplate(),name+'.csv');
  try{const X=await loadXlsx();save(X.write(E.buildXlsxTemplateWorkbook(X),{bookType:'xlsx',type:'array',cellStyles:true}),name+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}catch(e){fail(e)}
});
$('sample').onclick=()=>{attempt(()=>load(E.generateDemoData(),'示例数据'));$('drawer').close()};
document.querySelectorAll('[name=mode]').forEach(r=>r.onchange=()=>{S.mode=r.value;render()});
$('unit').oninput=e=>{S.unit=e.target.value.trim()||'车';controls();render()};
$('format').onchange=e=>{S.fmt=e.target.value;controls();render()};
$('allBtn').onclick=()=>{S.all=!S.all;$('full').hidden=!S.all;$('allBtn').setAttribute('aria-expanded',S.all);$('allBtn').textContent=S.all?'收起明细':'全部明细'};
$('copyBtn').onclick=async()=>{let ok=true;const t=exportRows().map(r=>r.map(x=>x.replace(/[\t\r\n]+/g,' ')).join('\t')).join('\n');try{await navigator.clipboard.writeText(t)}catch{const a=document.createElement('textarea');a.value=t;document.body.append(a);a.select();ok=document.execCommand('copy');a.remove()}$('copyBtn').textContent=ok?'已复制':'没复制成功';setTimeout(()=>$('copyBtn').textContent='复制表格',1600)};
$('csvBtn').onclick=()=>saveCsv(exportRows().map(r=>r.map(E.escapeCsvCell).join(',')).join('\r\n'),`${[...S.path.map(p=>p.value),dimName(S.dim)].join('-').replace(/[\\/:*?"<>|\r\n]+/g,'_')}归因明细.csv`);
matchMedia('(max-width:760px)').onchange=()=>render();
load(E.generateDemoData(),'示例数据');
})();
