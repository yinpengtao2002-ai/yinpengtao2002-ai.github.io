/** 单车归因的界面。数字都由 engine.js 的 analyze 算好，这里只管显示和操作。 */
(() => {
const $=id=>document.getElementById(id), E=globalThis.MarginEngine;
const S={rows:[],cols:null,source:'',raw:null,over:{},metric:'',base:'',curr:'',dim:'',path:[],view:'self',anchor:0,mode:'layered',unit:'车',fmt:'number',hide:{},all:false,sort:null};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
// 屏幕上用真正的减号，和加号一样宽；复制和下载用的是原值
const minus=s=>String(s).replace(/-(?=[\d.])/g,'−');
const num=v=>minus(E.formatMetricValue(v,S.fmt)), sgn=v=>minus(E.formatContributionLabel(v,S.fmt)), qty=v=>minus(E.formatMetricNumber(v));
// 引擎会去掉末尾的 0。同一张图里补齐，小数点才对得上；补到引擎自己的精度为止
const places=s=>(/\.(\d+)/.exec(s)?.[1]||'').length, digits=v=>(v=Math.abs(v))>=100?0:v>=10?1:v>=1?2:3;
const pad=(s,v,n)=>{const has=places(s),need=Math.min(n,digits(v));return !v||/[%≈-]/.test(s)||has>=need?s:s+(has?'':'.')+'0'.repeat(need-has)};
let dec={unit:0,eff:0};
const per=v=>pad(num(v),v,dec.unit), eff=v=>pad(sgn(v),v,dec.eff);
const abs=v=>pad(num(Math.abs(v)),v,dec.eff), pct=v=>(v*100).toFixed(0)+'%';
const dimName=d=>S.cols.dimNames[d]||d;
const metricCfg=()=>S.cols.metricColumns.find(m=>m.key===S.metric);
const metricName=(m=metricCfg())=>E.buildMetricDisplayLabel(m.metricType,S.unit,m.denominatorLabel,S.fmt);
const den=()=>S.cols.denominatorLabel||'销量';
// 标题里的数字略放大，才和汉字一样高；名称里的数字不动
const headline=s=>{const t=$('title'),html=s.split(/((?<![\w-])[-−]?\d[\d,.]*%?(?![\w-]))/).map((x,i)=>i%2?`<b>${x}</b>`:esc(x)).join('');
  t.classList.toggle('long',s.length>20);if(t.dataset.text===s)return;t.dataset.text=s;t.innerHTML=html;if(painted)rise(t)};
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
const pre=s=>/^[\w(]/.test(s)?' ':'', post=s=>/[\w)]$/.test(s)?' ':'', spaced=s=>pre(s)+s+post(s); // 英文名和中文之间留空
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

// 柱子的上下限。数字要占的地方另外用像素留（--over、--under）
function scale(start,list,end){
  let c=start;const pts=[start,end];list.forEach(r=>pts.push(c+=r.Total_Contribution));
  const lo=Math.min(...pts),hi=Math.max(...pts),span=(hi-lo)||Math.abs(hi)*.1||1;
  if(lo>span*1.5) return{min:lo-span*.75,max:hi,cut:1};
  if(-hi>span*1.5) return{min:lo,max:hi+span*.75,cut:-1};
  const a=Math.min(0,lo),b=Math.max(0,hi);
  return{min:a,max:b>a?b:a+1,cut:0};
}

const nextDim=()=>{const used=new Set([...S.path.map(p=>p.dim),S.dim]);return S.cols.dimCols.find(d=>!used.has(d))};

let from=null, painted=false, count=0;
// 手机，或者每根柱子分到的宽度太小时，改用横排列表
const narrow=n=>matchMedia('(max-width:760px)').matches||($('chart').clientWidth-150)/n<68;
const still=()=>document.hidden||matchMedia('(prefers-reduced-motion:reduce)').matches, EASE='cubic-bezier(.22,.8,.24,1)';
const rise=el=>still()||el.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:420,easing:EASE});
const slide=box=>{const on=box.querySelector('[aria-selected=true],[aria-pressed=true]');if(on){box.style.setProperty('--x',on.offsetLeft+'px');box.style.setProperty('--w',on.offsetWidth+'px')}edges(box)};
// 维度多、放不下时，两端淡出，提示还能滑
const edges=box=>{const end=box.lastElementChild,more=end?end.offsetLeft+end.offsetWidth-box.clientWidth-box.scrollLeft:0;box.style.setProperty('--l',box.scrollLeft>4?'32px':'0px');box.style.setProperty('--r',more>4?'32px':'0px')};

function render(){
  const m=compute(),name=metricName(),where=S.path.map(p=>p.value).join(' · '),who=S.path.length?where+post(where)+'的':'';
  // 路径
  const root=Object.values(S.hide).some(s=>s.size)?'全部（已筛选）':'全部';
  $('path').innerHTML=`<span>${esc(S.source)}</span><i aria-hidden="true">|</i>`+(S.path.length?`<button data-i="-1">${root}</button>`+S.path.map((p,i)=>`<i aria-hidden="true">/</i>`+(i<S.path.length-1?`<button data-i="${i}">${esc(p.value)}</button>`:`<span>${esc(p.value)}</span>`)).join(''):`<span>${root}</span>`);
  $('path').querySelectorAll('button').forEach(b=>b.onclick=()=>{const i=+b.dataset.i;S.dim=S.path[i+1].dim;S.path=S.path.slice(0,i+1);if(!S.path.length)S.view='self';S.anchor=Math.max(0,Math.min(S.anchor,i));render()});
  // 结论
  const b=m.self.base.avgMargin,c=m.self.curr.avgMargin,d=c-b,most=(f,list)=>Math.max(0,...list.map(v=>places(f(v))));
  dec={unit:most(num,[b,c,...m.items.flatMap(r=>[r.Vol_Base?r.Margin_Unit_Base:0,r.Vol_Curr?r.Margin_Unit_Curr:0])]),eff:most(sgn,[m.mix,m.rate,m.total,...m.items.flatMap(r=>[r.Mix_Effect,r.Rate_Effect,r.Total_Contribution])])};
  const of=m.depth?spaced(anchorName(m.depth))+'的':'整体',dim=dimName(S.dim);
  if(!m.ok) headline(`所选期间没有${den()}，算不出${name}`);
  else if(m.impact){const v=m.total;headline(Math.abs(v)<1e-9?`${who.slice(0,-1)}对${of}${name}没有影响`:`${who.slice(0,-1)}把${of}${name}拉${v>0?'高':'低'}了 ${abs(v)}`)}
  else headline(Math.abs(d)<1e-9?`${who}${name}持平，仍是 ${per(c)}`:`${who}${name}从 ${per(b)} ${d>0?'升':'降'}到 ${per(c)}`);
  const top=m.items[0],strong=s=>`<strong>${esc(s)}</strong>`;
  $('lead').innerHTML=!m.ok||!top?'换一个期间，或者放宽筛选。':`按${esc(dim)}看，`+(m.items.length<2?`只有${pre(top.name)}${strong(top.name)}${post(top.name)}一项。`:Math.abs(top.Total_Contribution)<1e-9?'各项都没有变化。':`影响最大的是${pre(top.name)}${strong(top.name)}，<span>拉${top.Total_Contribution>0?'高':'低'} ${strong(abs(top.Total_Contribution))}。</span>`);
  effects(m,dim,b);
  // 维度
  const used=new Set(S.path.map(p=>p.dim));
  $('tabs').innerHTML=S.cols.dimCols.filter(x=>!used.has(x)).map(x=>`<button role="tab" data-d="${x}" aria-selected="${x===S.dim}" tabindex="${x===S.dim?0:-1}">${esc(dimName(x))}</button>`).join('');
  const tabs=[...$('tabs').children];
  tabs.forEach((t,i)=>{t.onclick=()=>{S.dim=t.dataset.d;render()};t.onkeydown=e=>{const k={ArrowRight:1,ArrowLeft:-1}[e.key];if(!k)return;S.dim=tabs[(i+k+tabs.length)%tabs.length].dataset.d;render();$('tabs').querySelector('[aria-selected=true]').focus()}});
  const at=tabs.find(t=>t.dataset.d===S.dim);if(at)$('tabs').scrollLeft=Math.max(0,at.offsetLeft-60);
  $('view').hidden=!S.path.length;
  $('modes').innerHTML=S.path.length?`<button data-v="self" aria-pressed="${!m.impact}" ${m.missing?'disabled':''}>看自身变动</button><button data-v="impact" aria-pressed="${m.impact}">看对${m.depth?'基准':'整体'}的影响</button>`:'';
  $('modes').querySelectorAll('button').forEach(x=>x.onclick=()=>{S.view=x.dataset.v;render()});
  $('anchorBox').hidden=!(m.impact&&S.path.length>1);
  $('anchor').innerHTML=S.path.map((_,i)=>`<option value="${i}" ${i===m.depth?'selected':''}>${esc(anchorName(i))}</option>`).join('');
  slide($('tabs'));slide($('modes'));
  $('note').hidden=!(m.missing&&S.path.length&&m.ok);
  $('note').textContent=`${S.path.at(-1)?.value||''}${m.missing}${den()}，没有自身变动可拆，这里看它对${anchorName(m.depth)}的影响。`;
  draw(m); table(m);
  const n=Object.values(S.hide).filter(s=>s.size).length;$('filterBtn').innerHTML=`筛选<b>${n?`${n} 个维度`:'全部'}</b>`;$('filterBtn').classList.toggle('on',n>0);
}

// 右上角：变动 = 结构 + 费率，三根条共用一条零线
function effects(m,dim,base){
  const box=$('effects'),v=[m.mix,m.rate,m.total];box.hidden=!m.ok||!m.items.length;
  if(box.hidden)return;
  const lo=Math.min(0,...v),w=(Math.max(0,...v)-lo)||1,P=x=>(x-lo)/w*100;
  box.style.setProperty('--zero',P(0)+'%');
  [...box.children].forEach((row,i)=>{const bar=row.querySelector('i');bar.className=tone(v[i]);bar.style.left=Math.min(P(0),P(v[i]))+'%';bar.style.width=Math.abs(P(v[i])-P(0))+'%';row.querySelector('.n').textContent=eff(v[i])});
  $('mixNote').textContent=den()+'占比变化';$('rateNote').textContent=`各${dim}自身变化`;
  $('netNote').textContent=m.impact?`对${anchorName(m.depth)}`:S.fmt==='number'&&base?Math.abs(m.total)<1e-9?'和基期一样':`比基期 ${minus((m.total/Math.abs(base)*100).toFixed(1)).replace(/^(?=[\d])/,'+')}%`:'';
}

// 结构、费率两行的底色深浅跟着数值走，一眼看出是谁在起作用
const tint=(v,max)=>/^≈?0$/.test(sgn(v))||!max?'':` style="--t:var(--${tone(v)}) ${(8+32*Math.abs(v)/max).toFixed(1)}%"`;

function draw(m){
  const box=$('chart');box.innerHTML='';$('cutNote').textContent='';hideTip();
  if(!m.ok||!m.items.length){box.innerHTML='<p class="empty">这个范围里没有可以比较的数据。</p>';return}
  const list=shown(m),start=m.impact?0:m.ref.base.avgMargin,end=m.impact?m.total:m.ref.curr.avgMargin,k=scale(start,list,end),nd=nextDim();
  if(k.cut)$('cutNote').textContent='首尾两根只画了末段，没有从 0 画起';
  const P=v=>(v-k.min)/(k.max-k.min)*100;
  const tot=v=>k.cut?[k.cut>0?0:P(v),k.cut>0?P(v):100]:[Math.min(P(0),P(v)),Math.max(P(0),P(v))];
  const cols=[];let cum=start;
  if(!m.impact)cols.push({t:1,label:E.formatPeriodLabel(S.base),v:start,r:tot(start),lv:P(start)});
  list.forEach(r=>{const a=cum;cum+=r.Total_Contribution;cols.push({r:[Math.min(P(a),P(cum)),Math.max(P(a),P(cum))],row:r,label:r.name,v:r.Total_Contribution,lv:P(cum)})});
  cols.push({t:1,label:m.impact?'合计影响':E.formatPeriodLabel(S.curr),v:end,r:tot(end),lv:P(end)});
  const phone=narrow(count=cols.length);
  const neg=c=>c.t&&(k.cut<0||(!k.cut&&c.v<0));
  const cls=c=>c.t?`total ${k.cut?'cut':''} ${neg(c)?'neg':''}`:tone(c.v);
  const can=c=>c.row&&!c.row.other&&nd, txt=c=>c.t&&!m.impact?per(c.v):eff(c.v);
  const say=c=>c.t?`${c.label} ${txt(c)}`:`${c.label}，贡献 ${eff(c.v)}，结构 ${eff(c.row.Mix_Effect)}，费率 ${eff(c.row.Rate_Effect)}${can(c)?`。点开看${dimName(nd)}`:''}`;
  const go=(c,el)=>{from=el.querySelector('.block').getBoundingClientRect();S.path=[...S.path,{dim:S.dim,value:c.row.name}];S.dim=nd;render();$('title').scrollIntoView({block:'nearest'})};
  const u=(r,x)=>r['Vol_'+x]?per(r['Margin_Unit_'+x]):'—';
  const big=Math.max(...list.flatMap(r=>[Math.abs(r.Mix_Effect),Math.abs(r.Rate_Effect)]));
  const more='<svg viewBox="0 0 6 10" aria-hidden="true"><path d="m1 1 4 4-4 4"/></svg>';

  if(phone){
    const w=document.createElement('div');w.className='list';
    cols.forEach(c=>{const el=document.createElement(can(c)?'button':'div');el.className='item'+(c.t?' t':'');el.innerHTML=`<b>${esc(c.label)}</b><div class="track"><div class="block ${cls(c)}" style="left:${c.r[0]}%;width:${c.r[1]-c.r[0]}%"></div></div><em>${txt(c)}</em>`+(c.t?'':`<small><span${tint(c.row.Mix_Effect,big)}>结构 ${eff(c.row.Mix_Effect)}</span><span${tint(c.row.Rate_Effect,big)}>费率 ${eff(c.row.Rate_Effect)}</span><span>占比 ${pct(c.row.shareBase)} → ${pct(c.row.shareCurr)}</span></small>`);
      if(can(c)){el.setAttribute('aria-label',say(c));el.onclick=()=>go(c,el)}w.append(el)});
    box.append(w);
  }else{
    const move=end-start,said=eff(move),tail=m.impact?0:Math.max(60,22+said.length*8);
    const g=document.createElement('div');g.className='stage';g.style.gridTemplateColumns=`88px repeat(${cols.length},minmax(0,1fr)) ${tail}px`;g.style.setProperty('--tail',tail+'px');g.style.gridTemplateRows='auto repeat(5,auto)';
    g.style.setProperty('--n',cols.length);g.style.setProperty('--bar',`clamp(28px,${(90/cols.length*.6).toFixed(2)}cqw,104px)`);
    g.style.setProperty('--over',k.cut<0?'0px':'38px');g.style.setProperty('--under',k.cut<0||(!k.cut&&k.min<0)?(neg(cols.at(-1))||neg(cols[0])?'46px':'34px'):'0px');
    g.innerHTML=(m.impact?'':`<div class="plot ref" aria-hidden="true"><div class="area"><i style="bottom:${P(start)}%"></i>${Math.abs(move)<1e-9?'':`<div class="gap ${move<0?'fall':'rise'} ${Math.abs(P(end)-P(start))<7?'tiny':''}" style="bottom:${Math.min(P(start),P(end))}%;height:${Math.abs(P(end)-P(start))}%"><b>${said}</b></div>`}</div></div><div class="tail" aria-hidden="true"><div class="plot"></div><div class="cell name"></div><div class="cell"></div><div class="cell"></div><div class="cell rule"></div><div class="cell"></div></div>`)+
      `<div class="heads" aria-hidden="true"><div class="plot"></div><div class="cell name">&nbsp;</div><div class="cell">结构</div><div class="cell">费率</div><div class="cell rule">${esc(den())}占比</div><div class="cell">${esc(metricName())}</div></div>`;
    const last=cols.length-1,pair=(a,b)=>`<span><span>${a} →</span> <b>${b}</b></span>`,tile=v=>`<div class="cell tile"><span${tint(v,big)}>${eff(v)}</span></div>`;
    cols.forEach((c,i)=>{const el=document.createElement(can(c)?'button':'div');el.className='col';el.style.gridColumn=i+2;
      const lab=(!c.t&&c.v<0)||neg(c)?`top:calc(${100-c.r[0]}% + 7px)`:`bottom:calc(${c.r[1]}% + 7px)`;
      el.innerHTML=`<div class="plot"><div class="area">${k.cut||k.min>=0?'':`<div class="zero" style="bottom:${P(0)}%"></div>`}${i<last?`<div class="link ${!c.t&&c.v<0&&!cols[i+1].t&&cols[i+1].v>0?'hi':''}" style="bottom:${c.lv}%"></div>`:''}<div class="block ${cls(c)}" style="top:${100-c.r[1]}%;height:${c.r[1]-c.r[0]}%"></div><div class="val" style="${lab}">${txt(c)}</div></div></div>`+
       `<div class="cell name" title="${esc(c.label)}"><span>${esc(c.label)}${can(c)?more:''}</span></div>`+(c.t?`<div class="cell sum">${i===last?eff(m.mix):'&nbsp;'}</div><div class="cell sum">${i===last?eff(m.rate):'&nbsp;'}</div><div class="cell rule">&nbsp;</div><div class="cell sum">${m.impact?'&nbsp;':per(c.v)}</div>`
       :`${tile(c.row.Mix_Effect)}${tile(c.row.Rate_Effect)}<div class="cell rule pair">${pair(pct(c.row.shareBase),pct(c.row.shareCurr))}</div><div class="cell pair">${pair(u(c.row,'Base'),u(c.row,'Curr'))}</div>`);
      if(can(c)){el.setAttribute('aria-label',say(c));el.onclick=()=>go(c,el)}
      if(c.row){el.onpointermove=e=>e.pointerType==='mouse'&&tip(e,el.querySelector('.block'),`<b>${esc(c.label)}</b><br>${esc(den())} <strong>${qty(c.row.Vol_Base)} → ${qty(c.row.Vol_Curr)}</strong><br>${esc(metricCfg().metricType)}总额 <strong>${qty(c.row.Total_Margin_Base)} → ${qty(c.row.Total_Margin_Curr)}</strong>${can(c)?`<br><em>点开看${esc(dimName(nd))}</em>`:c.row.other?'<br><em>在“全部明细”里看每一项</em>':''}`);el.onpointerleave=hideTip}
      g.append(el)});
    box.append(g);
  }
  if(!still())play(box,cols,phone,neg);
  from=null;painted=true;
}

// 柱子依次从上一根停下的高度长出来；点开时，新柱子从被点的那根里分出来
function play(box,cols,phone,neg){
  const first=!painted,step=from?0:first?80:26,time=first?620:from?520:420,base=phone?'':'translateX(-50%) ',axis=phone?'X':'Y';
  const run=(el,frames,delay,duration=time)=>el.animate(frames,{duration,delay,easing:EASE,fill:'backwards'});
  box.querySelectorAll('.block').forEach((b,i)=>{
    const c=cols[i],down=c.t?neg(c):c.v<0,origin=phone?(down?'100% 50%':'0 50%'):(down?'50% 0':'50% 100%');
    if(from){const r=b.getBoundingClientRect();run(b,[{transformOrigin:'0 0',transform:`translate(${from.x-r.x-(phone?0:r.width/2)}px,${from.y-r.y}px) scale(${from.width/(r.width||1)},${from.height/(r.height||1)})`,opacity:.25},{transformOrigin:'0 0',transform:base||'none',opacity:1}],i*22)}
    else run(b,[{transformOrigin:origin,transform:`${base}scale${axis}(0)`},{transformOrigin:origin,transform:base||'none'}],i*step);
  });
  if(first)document.querySelectorAll('.effects .way i').forEach((b,i)=>run(b,[{transformOrigin:b.className==='down'?'100% 50%':'0 50%',transform:'scaleX(0)'},{transformOrigin:b.className==='down'?'100% 50%':'0 50%',transform:'none'}],160+i*120));
  const late=from?260:time*.45;
  box.querySelectorAll('.val,.item em').forEach((v,i)=>run(v,[{opacity:0},{opacity:1}],late+i*step,260));
  box.querySelectorAll('.link').forEach((l,i)=>run(l,[{transformOrigin:'0 0',transform:'scaleX(0)'},{transformOrigin:'0 0',transform:'none'}],late+i*step,240));
  box.querySelectorAll('.ref').forEach(l=>run(l,[{opacity:0},{opacity:1}],late+cols.length*step,400));
}

// 明细：数字保留原值，显示时再格式化，这样复制和下载出去能接着算
const head=()=>[dimName(S.dim),'基期'+den(),'当期'+den(),'基期占比','当期占比','基期'+metricName(),'当期'+metricName(),'结构','费率','贡献'];
const SHOW=[String,qty,qty,...Array(2).fill(v=>(v*100).toFixed(1)+'%'),...Array(2).fill(v=>v===null?'—':per(v)),eff,eff,eff];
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

// 提示贴在柱子旁边，不挡它自己的数字
function tip(e,bar,html){
  const t=$('tip'),b=bar.getBoundingClientRect();t.innerHTML=html;t.hidden=false;
  const r=t.getBoundingClientRect(),right=b.right+14;
  t.style.left=(right+r.width<innerWidth-8?right:Math.max(8,b.left-14-r.width))+'px';
  t.style.top=Math.max(8,Math.min(e.clientY-r.height/2,innerHeight-r.height-8))+'px';
}
function hideTip(){$('tip').hidden=true}

function controls(){
  const opt=(v,t,s)=>`<option value="${esc(v)}" ${v===s?'selected':''}>${esc(t)}</option>`;
  $('metric').innerHTML=S.cols.metricColumns.map(x=>opt(x.key,metricName(x),S.metric)).join('');
  ['base','curr'].forEach(k=>$(k).innerHTML=S.months.map(x=>opt(x,E.formatPeriodLabel(x),S[k])).join(''));
  $('format').value=S.fmt;
  $('source').textContent=`正在用：${S.source}，${S.rows.length} 行，${S.months.length} 个月份`;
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

$('anchor').onchange=e=>{S.anchor=+e.target.value;render()};
$('metric').onchange=e=>{S.metric=e.target.value;render()};
$('base').onchange=e=>{S.base=e.target.value;render()};$('curr').onchange=e=>{S.curr=e.target.value;render()};
$('filter').addEventListener('toggle',e=>{if(e.newState!=='open')return;const r=$('filterBtn').getBoundingClientRect(),w=$('filter').offsetWidth;$('filter').style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';$('filter').style.top=r.bottom+8+'px'});
$('upBtn').onclick=()=>$('file').click();$('setBtn').onclick=()=>$('drawer').showModal();$('closeBtn').onclick=()=>$('drawer').close();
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
$('allBtn').onclick=()=>{S.all=!S.all;$('full').hidden=!S.all;$('allBtn').setAttribute('aria-expanded',S.all);$('allBtn').lastElementChild.textContent=S.all?'收起明细':'全部明细'};
$('copyBtn').onclick=async()=>{let ok=true;const t=exportRows().map(r=>r.map(x=>x.replace(/[\t\r\n]+/g,' ')).join('\t')).join('\n');try{await navigator.clipboard.writeText(t)}catch{const a=document.createElement('textarea');a.value=t;document.body.append(a);a.select();ok=document.execCommand('copy');a.remove()}const say=t=>$('copyBtn').lastElementChild.textContent=t;say(ok?'已复制':'没复制成功');setTimeout(()=>say('复制表格'),1600)};
$('csvBtn').onclick=()=>saveCsv(exportRows().map(r=>r.map(E.escapeCsvCell).join(',')).join('\r\n'),`${[...S.path.map(p=>p.value),dimName(S.dim)].join('-').replace(/[\\/:*?"<>|\r\n]+/g,'_')}归因明细.csv`);
addEventListener('resize',()=>{slide($('tabs'));slide($('modes'));if(count&&narrow(count)!==!!$('chart').querySelector('.list'))render()});
$('tabs').addEventListener('scroll',()=>edges($('tabs')),{passive:true});
load(E.generateDemoData(),'示例数据');
requestAnimationFrame(()=>document.body.classList.add('ready'));
})();
