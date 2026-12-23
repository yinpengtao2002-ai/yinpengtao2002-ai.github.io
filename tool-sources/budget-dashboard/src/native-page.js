(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const format = new Intl.NumberFormat('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2});
  const fullYuan = new Intl.NumberFormat('zh-CN', {maximumFractionDigits:2});
  const money = value => value == null ? '—' : format.format(value / 10000);
  const exact = value => value == null ? '源表未提供' : value.toLocaleString('zh-CN',{maximumFractionDigits:2}) + ' 元';
  const amountCell = value => '<span title="' + exact(value) + '">' + money(value) + '</span>';
  const wan = value => value == null ? null : Math.round(value * 100) / 1000000;
  const percent = value => value == null ? '—' : (value * 100).toFixed(1) + '%';
  let snapshot, hierarchy, year, projectId = null, groupId = null, onlyUngrouped = false;
  let category = null, categories = [];
  let compareAllLeaves = false, refTab = 'br', refMonth = null, refPage = 0;
  const referenceLedgers = {br: document.createElement('div'), contracts: document.createElement('div')};
  const params = new URLSearchParams(location.search);
  let sqlReader, yearOptions, model, receipts = [], reportIds = [], outlook = new Map(), outlookYear, idleBalances = new Map();
  const projectIndex = new Map(), itemIndex = new Map();
  let focusedItem = null, itemMode = 'annual', itemMonth = 1, directOnly = false;
  let section = 'dashboard', itemOrigin = null, trendView = 'month';

  function button(label, selected, action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed',String(selected)); b.addEventListener('click',action);
    return b;
  }
  function choices(label, options, selected, onChange, compact = false) {
    const row = document.createElement('div'); row.className = compact ? 'switch' : 'choice';
    row.setAttribute('role','group'); row.setAttribute('aria-label',label);
    let list = row;
    if (!compact) {
      const text = document.createElement('span'); text.className='choice-label'; text.textContent=label;
      list = document.createElement('div'); list.className='choices'; row.append(text,list);
    }
    for (const [value,text,count] of options) {
      const option=button(text,value===selected,()=>onChange(value));
      if(count!=null){
        const size=document.createElement('small');
        size.className='scope-count';size.textContent=count+' 项';
        option.setAttribute('aria-label',text);
        option.setAttribute('aria-description',count+' 个预算条目');
        option.append(size);
      }
      list.append(option);
    }
    return row;
  }

  // A filtered group may cut across a project tree. Keep ancestors for navigation while
  // using only the explicitly included members for all financial calculations.
  function scopeModel(id=projectId,group=groupId,ungrouped=onlyUngrouped,tag=category) {
    const members = new Set(snapshot.projects.filter(p => {
      const g=hierarchy.groupIdOf(p.id);
      return ungrouped ? g == null : group == null || g === group;
    }).map(p=>p.id));
    const inScope=item=>members.has(item.projectId)&&(tag==null||categoryOf(item.id)===tag);
    // A category narrows the tree to the projects that hold it.
    const holders=tag==null?members:new Set(snapshot.items.filter(inScope).map(item=>item.projectId));
    const navIds = new Set(tag==null||id==null?[]:hierarchy.pathOf(id).map(p=>p.id));
    for (const id of holders) for (const p of hierarchy.pathOf(id)) navIds.add(p.id);
    const children = id => (id == null ? hierarchy.roots : hierarchy.childrenOf(id)).filter(p=>navIds.has(p.id));
    const branch = id => (id == null ? snapshot.projects : hierarchy.subtreeOf(id)).map(p=>p.id).filter(id=>members.has(id));
    const projectIds=branch(id);
    const itemProjects = new Set(projectIds);
    const itemIds=snapshot.items.filter(i=>itemProjects.has(i.projectId)&&inScope(i)).map(i=>i.id);
    // Count direct ownership once, then roll up through the source hierarchy.
    const counts=new Map();
    for(const item of snapshot.items)if(inScope(item))counts.set(item.projectId,(counts.get(item.projectId)||0)+1);
    for(let i=hierarchy.ordered.length-1;i>=0;i--){
      const p=hierarchy.ordered[i];
      if(p.parentId!=null)counts.set(p.parentId,(counts.get(p.parentId)||0)+(counts.get(p.id)||0));
    }
    const itemCount=id=>counts.get(id)||0;
    return {members,navIds,children,branch,projectIds,itemIds,itemCount,
      options:tag==null?{year,projectIds,projectScope:'exact'}:{year,itemIds,scope:'items'}};
  }
  const categoryOf = id => BudgetData.categoryOf(itemIndex.get(id));
  const categoryName = tag => tag || '未分类';
  function renderFilters() {
    BudgetYearPicker.render($('yearChoices'),{years:yearOptions.years,recentYears:yearOptions.recentYears,year,asOf:snapshot.asOf,onChange:y=>{
      year=y; refMonth=null; refPage=0; itemOrigin=null; render(); saveView('replaceState');
    }});
    const item=itemIndex.get(focusedItem);
    const owner=item?.projectId ?? projectId;
    const ownerGroup=item?hierarchy.groupIdOf(owner):groupId;
    const ungrouped=item?ownerGroup==null:onlyUngrouped;
    const navigation=item?scopeModel(owner,ownerGroup,ungrouped):model;
    const keepItemScope=()=>{
      if(item){projectId=owner;groupId=ownerGroup;onlyUngrouped=ungrouped && snapshot.groups.length>0;}
    };
    const menus = [];
    if (snapshot.groups.length) {
      const noGroup = Symbol('ungrouped');
      const options = [{value:null,label:'全部'},...snapshot.groups.map(g=>({value:g.id,label:g.name}))];
      if(snapshot.projects.some(p=>hierarchy.groupIdOf(p.id)==null))options.push({value:noGroup,label:'未分组'});
      menus.push({label:'专业组',options,selected:ungrouped?noGroup:ownerGroup,onChange:g=>{
        onlyUngrouped=g===noGroup;groupId=onlyUngrouped?null:g;selectProject(null);
      }});
    }
    const tree=[{value:null,label:'全部'}];
    const walk=(parent,depth)=>{
      for(const p of navigation.children(parent)){
        tree.push({value:p.id,label:p.name,count:navigation.itemCount(p.id),depth});
        walk(p.id,depth+1);
      }
    };
    walk(null,0);
    menus.push({label:'项目',options:tree,selected:owner??null,onChange:id=>{keepItemScope();selectProject(id);}});
    if(categories.length) {
      const counts=new Map();
      for(const id of scopeModel(owner,ownerGroup,ungrouped,null).itemIds)counts.set(categoryOf(id),(counts.get(categoryOf(id))||0)+1);
      menus.push({label:'业务分类',selected:category,onChange:tag=>{keepItemScope();selectCategory(tag);},
        options:[{value:null,label:'全部'},...categories.filter(tag=>counts.has(tag)||tag===category).map(tag=>({value:tag,label:categoryName(tag),count:counts.get(tag)||0}))]});
    }
    BudgetFilterMenu.render($('filters'),menus);
  }
  function selectCategory(tag) {
    category=tag; selectProject(projectId);
  }
  function selectProject(id) {
    projectId=id;
    if(category!=null && !scopeModel().itemIds.length)category=null; focusedItem=null; directOnly=false; itemOrigin=null;
    refMonth=null; refPage=0; render(); saveView('replaceState');
  }
  function viewState() {
    return {section,projectId,groupId,onlyUngrouped,year,focusedItem,itemMode,itemMonth,directOnly,compareAllLeaves,category,trendView};
  }
  function restoreView(state) {
    section=state.section || 'dashboard';
    year=yearOptions.years.includes(state.year)?state.year:year;
    groupId=state.groupId ?? null; onlyUngrouped=Boolean(state.onlyUngrouped);
    projectId=projectIndex.has(state.projectId)?state.projectId:null;
    focusedItem=itemIndex.has(state.focusedItem)?state.focusedItem:null;
    itemMode=['annual','life','month'].includes(state.itemMode)?state.itemMode:'annual';
    if(Number.isInteger(state.itemMonth)&&state.itemMonth>=1&&state.itemMonth<=12)itemMonth=state.itemMonth;
    directOnly=Boolean(state.directOnly && projectId!=null); compareAllLeaves=Boolean(state.compareAllLeaves);
    category=categories.includes(state.category)?state.category:null;
    trendView=state.trendView==='category'?'category':'month';
    itemOrigin=state.itemOrigin || null; refMonth=null; refPage=0;
  }
  function saveView(method) {
    const url=new URL(location.href);
    url.hash=section==='dashboard'?'':section;
    if(url.protocol!=='file:') {
      url.searchParams.delete('view');
      if(groupId!=null)url.searchParams.set('group',groupId);else url.searchParams.delete('group');
      if(onlyUngrouped)url.searchParams.set('ungrouped','1');else url.searchParams.delete('ungrouped');
      if(projectId!=null)url.searchParams.set('project',projectId);else url.searchParams.delete('project');
      if(category!=null)url.searchParams.set('category',category);else url.searchParams.delete('category');
      if(year===yearOptions.defaultYear)url.searchParams.delete('year');else url.searchParams.set('year',String(year));
      if(focusedItem!=null)url.searchParams.set('item',focusedItem);else url.searchParams.delete('item');
      if(itemMode!=='annual')url.searchParams.set('mode',itemMode);else url.searchParams.delete('mode');
      if(itemMode==='month')url.searchParams.set('month',String(itemMonth));else url.searchParams.delete('month');
      if(directOnly)url.searchParams.set('direct','1');else url.searchParams.delete('direct');
    }
    const state={budgetBoard:true,...viewState(),itemOrigin,y:window.scrollY};
    BudgetOverlay.write(()=>{
      try { history[method](state,'',url.href); }
      catch(error){if(error.name!=='SecurityError')throw error;}
    });
  }
  function jump(target,focus) {
    section=target;
    const headings={dashboard:'dashboardTitle',records:'recordsTitle',items:'gridTitle',rolling:'rollingTitle',categories:'categoryTitle',comparison:'comparisonTitle'};
    const block=target==='dashboard'?$('dashboardSurface'):$(target);
    const control=focus || $(headings[target]);
    if(control) {
      if(!control.matches('button,a,input,[tabindex]'))control.tabIndex=-1;
      control.focus({preventScroll:true});
    }
    if(target==='dashboard')window.scrollTo(0,0);
    else block?.scrollIntoView({block:'start'});
    if(focus)focus.scrollIntoView({block:'nearest'});
  }
  function openItems(mode, options={}) {
    saveView('replaceState');
    const from=options.from || 'dashboard';
    itemOrigin={from,state:{...viewState(),section:from},label:options.label || '返回看板',selector:options.selector};
    if(options.project!=null)projectId=options.project;
    if(options.category!=null)category=options.category;
    focusedItem=null; directOnly=Boolean(options.direct);
    itemMode=mode; if(options.month)itemMonth=options.month;
    refMonth=null; refPage=0;
    render(true); jump('items'); saveView('pushState');
  }
  function openItem(id) {
    if(!model.itemIds.includes(id))return;
    saveView('replaceState'); focusedItem=id; refPage=0;
    // The records below the figures open on what the register was showing.
    refTab=itemMode==='month'?'records':'br'; refMonth=itemMode==='month'?itemMonth:null;
    render(); jump('dashboard'); saveView('pushState');
  }
  function returnToItems() {
    const id=focusedItem; saveView('replaceState');
    focusedItem=null; refMonth=null; refPage=0; render();
    const name=[...$('itemGrid').querySelectorAll('tr[data-item-id]')].find(tr=>tr.dataset.itemId===id)?.querySelector('.ig-item-link');
    jump('items',name); saveView('pushState');
  }
  function showRecords(tab,month=null) {
    refTab=tab; refMonth=month; refPage=0; renderReference();
    jump('records');
  }
  function scopeName(id=projectId) {
    return id == null ? (snapshot.groups.find(g=>g.id===groupId)?.name || (onlyUngrouped?'未分组':snapshot.department.name))
      : hierarchy.pathOf(id).map(p=>p.name).join(' / ');
  }
  function scopeTitle() {
    return scopeName()+(category==null?'':' · '+categoryName(category));
  }
  // The source month plan, accumulated through the business month. Shown only when
  // every month so far has a complete plan for the current scope.
  function planProgress(t) {
    const month=Number(snapshot.asOf.slice(5,7));
    const planned=sqlReader.rollingYear({year,itemIds:reportIds}).slice(0,month).map(row=>row.budget);
    if(year!==Number(snapshot.asOf.slice(0,4)) || planned.some(value=>value==null))return null;
    const plan=BudgetData.sumMoney(planned);
    return plan?{plan,gap:BudgetData.sumMoney([t.annualAccepted,-plan]),label:month>1?'1–'+month+' 月累计计划':'1 月计划'}:null;
  }
  // The two answers people open the board for: pace against plan, and where the year ends.
  function renderStatement(t,progress) {
    const amount=value=>value<100?'<b>'+exact(value)+'</b>':'<b>'+amountCell(value)+'</b> 万元';
    const parts=[];
    if(year<Number(snapshot.asOf.slice(0,4)))parts.push(year+' 年实际验收 '+amount(t.annualAccepted));
    else {
      if(progress)parts.push(progress.gap===0?'已验收与计划持平':
        '<span'+(progress.gap<0?' class="alert"':'')+'>已验收比计划'+(progress.gap<0?'少 ':'多 ')+amount(Math.abs(progress.gap))+'</span>');
      const left=t.yearSurplus;
      parts.push(left==null?'全年预计待补全':left===0?'全年预计与预算持平':
        '<span'+(left<0?' class="alert"':'')+'>'+(left<0?'全年预计超出预算 ':'年末预计剩余 ')+amount(Math.abs(left))+'</span>');
    }
    $('statement').innerHTML=parts.join('，');
  }
  function idleNote() {
    const ids=new Set(reportIds);
    const amounts=snapshot.brs.filter(br=>ids.has(br.itemId)&&idleBalances.get(br.id)>0).map(br=>idleBalances.get(br.id));
    return '<p class="metric-note"><span title="BR 净占用减去累计已验收，再减去未关闭合同的待验收额。仅含已签合同的 BR。">签约后结余 <b>'+amountCell(BudgetData.sumMoney(amounts))+'</b></span>'+
      (amounts.length?'<button type="button" data-idle-br>'+amounts.length+' 笔 BR <span aria-hidden="true">↘</span></button>':'')+'</p>';
  }
  function withOutlook(totals,itemIds) {
    const cents=itemIds.map(id=>outlook.get(id));
    const forecast=!itemIds.length||cents.some(value=>value==null)?null:cents.reduce((sum,value)=>sum+value,0)/100;
    return {...totals,yearForecast:forecast,
      yearSurplus:forecast==null||totals.annualBudget==null?null:BudgetData.sumMoney([totals.annualBudget,-forecast])};
  }
  function renderSummary(t) {
    const item=itemIndex.get(focusedItem);
    $('dashboardTitle').textContent=item?item.name:'部门预算看板';
    $('returnItems').hidden=!item;
    $('items').hidden=Boolean(item);
    $('comparison').hidden=Boolean(item);
    $('records').hidden=!item;
    $('openReference').hidden=Boolean(item);
    // An item shows its records on the page; a wider scope keeps them in the dialog.
    const home=item?$('recordsMount'):$('referenceShell');
    if($('refNav').parentNode!==home)home.append($('refNav'),$('refContent'));
    const itemGroup=item?snapshot.groups.find(g=>g.id===hierarchy.groupIdOf(item.projectId))?.name:'';
    const path=item?[itemGroup,scopeName(item.projectId)].filter(Boolean).join(' / ')+(categoryOf(item.id)?' · '+categoryOf(item.id):''):scopeTitle();
    $('dashboardScope').innerHTML='<span>'+esc(path)+'</span><span>'+year+' 年度</span>'+
      (item?'':'<span><button type="button" class="scope-directory">'+model.itemIds.length+' 个预算条目 <i aria-hidden="true">↓</i></button></span>');
    const historical=year<Number(snapshot.asOf.slice(0,4));
    const progress=historical?null:planProgress(t);
    renderStatement(t,progress);
    const width=value=>Math.max(0,Math.min(100,value*100))+'%';
    const rateLine=(label,rate,track)=>'<div class="metric-rate"><span>'+label+'</span><span class="track" aria-hidden="true">'+track+'</span><strong>'+percent(rate)+'</strong></div>';
    function card(type,title,date,values,rate,foot,note='') {
      const figures=values.map(([label,value,key],index)=>{
        const name=(key?'<i class="'+key+'"></i>':'')+label;
        if(index>0)return '<div class="metric-detail"><dt>'+name+'</dt><dd>'+amountCell(value)+'</dd></div>';
        const [whole,fraction]=money(value).split('.');
        return '<div class="metric-balance"><dt>'+name+'</dt><dd title="'+exact(value)+'">'+whole+(fraction?'<small>.'+fraction+'</small>':'')+'</dd></div>';
      }).join('');
      return '<section class="scope-card '+type+'"><header class="scope-header"><h2>'+title+'</h2><small>'+date+' · 万元</small></header>'+
        '<dl class="metric-values">'+figures+'</dl>'+rate+note+'<p class="scope-foot"><span>'+foot+'</span><button type="button" data-card-items="'+(type==='annual'?'annual':'life')+'">'+(item?'查看明细':'查看条目')+' <span aria-hidden="true">↓</span></button></p></section>';
    }
    let annualCard;
    if(historical)annualCard=card('annual','年度实际验收',year+' 年',[['累计验收金额',t.annualAccepted]],'',t.acceptedCount+' 笔实际验收');
    else {
      // One bar for the year: accepted, still expected, and the plan to date as a mark.
      const span=Math.max(t.annualBudget||0,t.yearForecast??0,t.annualAccepted);
      const pending=t.yearForecast==null?0:Math.max(0,BudgetData.sumMoney([t.yearForecast,-t.annualAccepted]));
      const track=span?'<i style="width:'+width(t.annualAccepted/span)+'"></i>'+(pending?'<em style="width:'+width(pending/span)+'"></em>':'')+
        (progress?'<b style="left:'+width(progress.plan/span)+'"></b>':'')+(span>t.annualBudget?'<u style="left:'+width(t.annualBudget/span)+'"></u>':''):'';
      annualCard=card('annual','年度预算执行',year+' 年',[['可验收余额',t.annualRemaining],['年度验收预算',t.annualBudget],['本年已验收',t.annualAccepted,'key-actual'],['全年预计',t.yearForecast,'key-forecast']],
        rateLine('预算执行率',t.annualRate,track),t.acceptedCount+' 笔实际验收',progress?'<p class="metric-note"><span class="key-plan">'+progress.label+' <b>'+amountCell(progress.plan)+'</b></span></p>':'');
    }
    $('metrics').innerHTML=annualCard+
      card('lifetime',item?'条目生命周期 BR':'项目生命周期 BR','截至 '+snapshot.asOf.replaceAll('-','.'),[['可打 BR 余额',t.lifeAvailable],['生命周期额度',t.lifeBrLimit],['累计净占用',t.lifeCommitted]],
        rateLine('BR 占用率',t.lifeBrRate,t.lifeBrRate==null?'':'<i style="width:'+width(t.lifeBrRate)+'"></i>'),
        '累计 '+t.lifeBrCount+' 笔 BR · 登记 '+money(t.lifeBrAmount)+(t.lifeReleased?' · 已释放 '+money(t.lifeReleased):'')+(item && t.lifeBrLimit==null?' · 条目额度未单列':''),idleNote());
  }
  function monthlyBoard() {
    const raw = sqlReader.rollingYear({year,itemIds:reportIds});
    const {months:rows,total,historical} = BudgetData.monthlyReport(raw,year,snapshot.asOf);
    const fields = [];
    if (rows.some(row=>row.period!=='future')) fields.push(['actual','已验收']);
    if (!historical) fields.push(['expected','预计验收']);
    const applicable = (row,field) => field==='actual' ? row.period!=='future' : row.period!=='past';
    const current = rows.find(row=>row.period==='current');
    const title=historical?'月度实际验收':'月度滚动预算';
    $('rollingTitle').textContent=title;
    $('rollingCaption').textContent = (focusedItem?itemIndex.get(focusedItem).name:scopeTitle())+' · '+year+' 年 1–12 月 · '+(historical?'全年已验收 ':'全年预计验收 ')+(total==null?'待补全':money(total)+' 万元');

    const scale = BudgetCups.scale(rows);
    const bars = BudgetCups.render(rows,scale);
    const recordLabel = row => '查看 '+year+' 年 '+row.month+' 月实际验收记录';
    const monthColumns = rows.map((row,i)=>{
      const month = '<span class="cup-month-label"'+(row===current?' aria-current="date" title="数据截至月"':'')+'>'+row.month+'<span class="roll-month-unit"> 月</span></span>';
      const label=year+' 年 '+row.month+' 月 · 查看'+(focusedItem?'条目明细':'预算条目')+'，'+
        [row.period!=='future'?'已验收 '+money(row.actual)+' 万元':'',row.period!=='past'?'预计验收 '+money(row.expected)+' 万元':''].filter(Boolean).join('，');
      return '<button type="button" class="roll-month" data-item-month="'+row.month+'" aria-label="'+label+'" title="'+label+'">'+bars[i]+month+'</button>';
    }).join('');
    const legend = '<div class="legend cup-legend">'+
      (fields.some(([key])=>key==='actual')?'<span><i class="actual-key"></i>已验收</span>':'')+
      (!historical?'<span><i class="forecast-key"></i>'+(current?'预计待验收（'+current.month+' 月 '+money(current.forecast)+'）':'预计验收')+'</span>':'')+'</div>';
    const chart = '<div class="roll-plot"><div class="roll-keyline">'+legend+'<div class="roll-tools"><span class="roll-axis-unit">万元</span></div></div>'+
      '<div class="roll-bars"><div class="roll-axis-column">'+BudgetCups.axis(scale)+'<span class="cup-month-label">月</span></div>'+monthColumns+'</div></div>';

    const cell = (row,field) => {
      if (!applicable(row,field)) return '';
      if (field==='actual' && row.actual>0) return '<button type="button" class="monthly-actual" data-month="'+row.month+'" aria-label="'+recordLabel(row)+'">'+amountCell(row.actual)+'</button>';
      if (field==='expected') return '<button type="button" class="monthly-expected" data-item-month="'+row.month+'" aria-label="查看 '+year+' 年 '+row.month+' 月预计验收条目">'+amountCell(row[field])+'</button>';
      return amountCell(row[field]);
    };
    const header = rows.map(row=>'<th scope="col"><span class="roll-sr">'+row.month+' 月</span></th>').join('');
    const body = fields.map(([key,label])=>'<tr class="cup-row-'+key+'"><th scope="row">'+label+'</th>'+rows.map(row=>'<td'+(row===current?' class="now"':'')+'>'+cell(row,key)+'</td>').join('')+'</tr>').join('');
    const mobileBody = rows.map(row=>'<tr'+(row===current?' class="current"':'')+'><th scope="row">'+row.month+' 月</th>'+fields.map(([key])=>'<td>'+cell(row,key)+'</td>').join('')+'</tr>').join('');
    const tableLabel = esc(year+' 年逐月'+fields.map(([,label])=>label).join('与')+'，万元');
    $('monthlyView').innerHTML = chart+
      '<table class="month-grid" aria-label="'+tableLabel+'"><colgroup><col class="roll-label-column"><col span="12"></colgroup><thead><tr><th scope="col"><span class="roll-sr">月份</span></th>'+header+'</tr></thead><tbody>'+body+'</tbody></table>'+
      '<table class="simple-table month-mobile" aria-label="'+tableLabel+'"><thead><tr><th scope="col">月份</th>'+fields.map(([,label])=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+mobileBody+'</tbody></table>'+
      (rows.some(row=>fields.some(([key])=>applicable(row,key)&&row[key]==null))?'<p class="unknown-note">— 表示该月金额待补全。</p>':'');
    const monthly=$('monthlyView');
    monthly.querySelector('.roll-tools').append(BudgetCopy.button({label:title,getRows:()=>{
      const value=(row,field)=>applicable(row,field)?wan(row[field]):null;
      const period=year+' 年 · '+(focusedItem?itemIndex.get(focusedItem).name:scopeTitle());
      if(monthly.querySelector('.month-grid').getClientRects().length){
        return [[period+'（万元）',...rows.map(r=>r.month+' 月')],
          ...fields.map(([key,label])=>[label,...rows.map(r=>value(r,key))])];
      }
      return [[period+' · 月份',...fields.map(([,label])=>label+'（万元）')],
        ...rows.map(r=>[r.month,...fields.map(([key])=>value(r,key))])];
    }}));
  }
  // Same figure as the monthly report, one bar per category. The bars always cover every
  // category in the project scope; a chosen category is marked rather than isolated.
  function renderCategories() {
    const ids=categories.length&&!focusedItem?(category==null?model:scopeModel(projectId,groupId,onlyUngrouped,null)).itemIds:[];
    const historical=year<Number(snapshot.asOf.slice(0,4));
    const rows=categories.map(tag=>{
      const itemIds=ids.filter(id=>categoryOf(id)===tag);
      if(!itemIds.length)return null;
      const t=withOutlook(sqlReader.annualTotals({year,itemIds}),itemIds);
      return {tag,name:categoryName(tag),count:itemIds.length,actual:t.annualAccepted,forecast:t.yearForecast,budget:t.annualBudget};
    }).filter(Boolean);
    const available=rows.length>1, shown=available&&trendView==='category';
    $('categories').hidden=!shown; $('rolling').hidden=shown;
    $('trendTabs').hidden=!available;
    $('trendTabs').replaceChildren(...(available?[choices('图表口径',[['month','按月'],['category','按分类']],trendView,next=>{
      trendView=next; renderCategories(); saveView('replaceState');
      $('trendTabs').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    },true)]:[]));
    if(!available)return;
    const title=historical?'业务分类实际验收':'业务分类预算执行';
    $('categoryTitle').textContent=title;
    $('categoryCaption').textContent=scopeName()+' · '+year+' 年 · '+rows.length+' 个分类';
    const fields=[['actual','已验收'],...(historical?[]:[['forecast','全年预计'],['budget','年度预算']])];
    const scale=BudgetCups.scale(rows.map(row=>({period:'future',expected:Math.max(row.actual,row.forecast??0,row.budget??0)})));
    const pct=value=>100*value/scale.ceiling+'%';
    const bars=rows.map((row,i)=>{
      const label=row.name+'，'+fields.map(([key,name])=>name+' '+(row[key]==null?'未提供':money(row[key])+' 万元')).join('，')+' · 查看 '+row.count+' 个预算条目';
      const pending=row.forecast==null?0:BudgetData.sumMoney([row.forecast,-row.actual]);
      return '<button type="button" class="roll-month" data-category-bar="'+i+'"'+(row.tag===category?' aria-current="true"':'')+' aria-label="'+esc(label)+'" title="'+esc(label)+'">'+
        '<span class="cup-figure"><span class="cup-stage" aria-hidden="true">'+BudgetCups.grid(scale)+
        '<i class="actual-bar" style="height:'+pct(row.actual)+'"></i>'+
        (pending>0?'<i class="forecast-bar" style="bottom:'+pct(row.actual)+';height:'+pct(pending)+'"></i>':'')+
        (row.budget>0?'<i class="budget-outline" style="height:'+pct(row.budget)+'"></i>':'')+
        '</span></span><span class="cup-month-label">'+esc(row.name)+'</span></button>';
    }).join('');
    const legend='<div class="legend cup-legend"><span><i class="actual-key"></i>已验收</span>'+
      (historical?'':'<span><i class="forecast-key"></i>预计待验收</span><span><i class="budget-key"></i>年度预算</span>')+'</div>';
    const tableLabel=esc(year+' 年各业务分类'+fields.map(([,name])=>name).join('、')+'，万元');
    const view=$('categoryView');
    view.innerHTML='<div class="roll-plot" style="--bars:'+rows.length+'"><div class="roll-keyline">'+legend+'<div class="roll-tools"><span class="roll-axis-unit">万元</span></div></div>'+
      '<div class="roll-bars"><div class="roll-axis-column">'+BudgetCups.axis(scale)+'</div>'+bars+'</div></div>'+
      '<table class="month-grid" aria-label="'+tableLabel+'"><colgroup><col class="roll-label-column"><col span="'+rows.length+'"></colgroup><thead><tr><th scope="col"><span class="roll-sr">指标</span></th>'+
      rows.map(row=>'<th scope="col"><span class="roll-sr">'+esc(row.name)+'</span></th>').join('')+'</tr></thead><tbody>'+
      fields.map(([key,name])=>'<tr class="cup-row-'+key+'"><th scope="row">'+name+'</th>'+rows.map(row=>'<td>'+amountCell(row[key])+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
      '<table class="simple-table month-mobile" aria-label="'+tableLabel+'"><thead><tr><th scope="col">分类</th>'+fields.map(([,name])=>'<th scope="col">'+name+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr'+(row.tag===category?' class="current"':'')+'><th scope="row">'+esc(row.name)+'</th>'+fields.map(([key])=>'<td>'+amountCell(row[key])+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
    view.querySelector('.roll-tools').append(BudgetCopy.button({label:title,getRows:()=>[
      [scopeName()+' · '+year+' 年 · 业务分类',...fields.map(([,name])=>name+'（万元）')],
      ...rows.map(row=>[row.name,...fields.map(([key])=>wan(row[key]))])
    ]}));
    view.onclick=event=>{
      const row=rows[event.target.closest('[data-category-bar]')?.dataset.categoryBar];
      if(row)openItems('annual',{category:row.tag,from:'categories',label:'返回业务分类',selector:{category:row.tag}});
    };
  }
  function renderComparison() {
    const {children,branch} = model;
    const hasTree = snapshot.projects.some(p=>p.parentId!=null);
    const useLeaves = compareAllLeaves && hasTree;
    let basis = projectId;
    if (basis!=null && !children(basis).length) basis=hierarchy.parentOf(basis)?.id??null;
    const peers = useLeaves ? snapshot.projects.filter(p=>model.members.has(p.id)&&model.navIds.has(p.id)&&!children(p.id).length) : children(basis);
    const owned=projectIds=>{
      const projects=new Set(projectIds);
      return snapshot.items.filter(item=>projects.has(item.projectId)&&(category==null||categoryOf(item.id)===category)).map(item=>item.id);
    };
    const rows = peers.map(p=>{
      const projectIds=branch(p.id), itemIds=owned(projectIds);
      const options=category==null?{year,projectScope:'exact',projectIds}:{year,itemIds,scope:'items'};
      return {key:p.id,label:p.name,project:p,projectPath:scopeName(p.id),selected:p.id===projectId,childCount:children(p.id).length,itemCount:model.itemCount(p.id),
        pathLabel:useLeaves?hierarchy.pathOf(p.id).slice(0,-1).map(p=>p.name).join(' / '):'',
        totals:withOutlook({...BudgetData.summarize(snapshot,options),...sqlReader.annualTotals({year,itemIds})},itemIds)};
    });
    if (!useLeaves && basis!=null && model.members.has(basis)) {
      const direct=owned([basis]);
      if(direct.length)rows.push({key:Symbol('direct'),label:'本级直属条目',project:null,projectPath:scopeName(basis)+' / 本级直属条目',childCount:0,itemCount:direct.length,totals:withOutlook(BudgetData.summarize(snapshot,{year,itemIds:direct,scope:'items'}),direct)});
    }
    const caption=useLeaves?'全部末级项目':(basis==null?'一级项目':scopeName(basis)+' · 直属子项目');
    $('compareCaption').textContent=[caption,category==null?'':categoryName(category),peers.length+' 个项目','万元'].filter(Boolean).join(' · ');
    $('compareScope').replaceChildren(...(hasTree?[choices('对比范围',[[false,'同级项目'],[true,'全部末级项目']],useLeaves,v=>{
      compareAllLeaves=v;renderComparison();
      $('compareScope').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    },true)]:[]));
    BudgetComparison.render($('compareTable'),{snapshot,year,rows,onProject:selectProject,onItems:(row,mode)=>{
      openItems(mode,{project:row.project?.id ?? basis,direct:!row.project,from:'comparison',label:'返回项目对比',
        selector:row.project?.id!=null?{project:row.project.id}:{direct:true}});
    }});
  }
  function commonLedger(kind,status) {
    return {kind,status,snapshot,year,embedded:true,itemIds:reportIds,projectIds:model.projectIds,onItem:(id,br,receipt,contract)=>BudgetDetail.open(id,year,br,receipt,contract,{fromItem:id===focusedItem})};
  }
  function renderItems(reset=false) {
    for(const bar of $('monthlyView').querySelectorAll('.roll-month')) {
      const selected=itemMode==='month' && (focusedItem || itemOrigin?.from==='rolling') && Number(bar.dataset.itemMonth)===itemMonth;
      if(selected)bar.dataset.selectedMonth='true';else delete bar.dataset.selectedMonth;
    }
    const ids=directOnly?model.itemIds.filter(id=>itemIndex.get(id).projectId===projectId):model.itemIds;
    const period=itemMode==='life'?'截至 '+snapshot.asOf.replaceAll('-','.'):year+' 年'+(itemMode==='month'?' '+itemMonth+' 月':'');
    $('gridCaption').textContent=[scopeTitle(),directOnly?'本级直属条目':'',period,ids.length+' 个条目','万元'].filter(Boolean).join(' · ');
    $('itemMode').replaceChildren(choices('条目口径',[['annual','年度验收'],['month','月度验收'],['life','生命周期 BR']],itemMode,next=>{
      itemMode=next; renderItems(); saveView('replaceState');
      $('itemMode').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    },true));
    $('itemMonths').hidden=itemMode!=='month';
    if(itemMode==='month') {
      BudgetMonthPicker.render($('itemMonths'),{year,month:itemMonth,onChange:m=>{
        itemMonth=m; renderItems(); saveView('replaceState');
      }});
    }
    $('backToSource').hidden=!itemOrigin; if(itemOrigin)$('backToSource').textContent='↑ '+itemOrigin.label;
    const owners=new Set(ids.map(id=>itemIndex.get(id).projectId));
    const annualOutlook=ids.some(id=>outlook.get(id)!=null)?row=>{
      const {yearForecast,yearSurplus}=withOutlook(row,[row.id]);
      return {yearForecast,yearSurplus};
    }:null;
    BudgetItemGrid.render($('itemGrid'),{reader:sqlReader,year,itemIds:ids,scopeLabel:scopeTitle(),categoryOf:categories.length?id=>categoryName(categoryOf(id)):null,showCategory:categories.length>0&&category==null,
      singleProject:owners.size===1&&owners.has(projectId),
      mode:itemMode,month:itemMonth,asOf:snapshot.asOf,selectedId:focusedItem,reset,outlook:annualOutlook,
      onSearch:()=>renderRollup(ids),onItem:openItem});
    renderRollup(ids);
  }
  function renderRollup(scopeIds) {
    const searched=BudgetItemGrid.searchedIds($('itemGrid'));
    const ids=searched ?? scopeIds;
    const scope={year,itemIds:ids};
    let metrics;
    if(itemMode==='month'){
      const r=BudgetData.monthlyReport(sqlReader.rollingYear(scope),year,snapshot.asOf).months[itemMonth-1];
      metrics=[...(r.period==='future'?[]:[['已验收',r.actual]]),...(r.period==='past'?[]:[['预计验收',r.expected]]),...(r.period==='current'?[['其中待验收',r.forecast]]:[])];
    }else if(itemMode==='life'){
      const t=BudgetData.summarize(snapshot,directOnly||searched?{...scope,scope:'items'}:model.options);
      metrics=[['累计净占用',t.lifeCommitted]];
    }else{
      const t=withOutlook(sqlReader.annualTotals(scope),ids);
      metrics=year<Number(snapshot.asOf.slice(0,4))
        ? [['全年已验收',t.annualAccepted]]
        : [['年度验收预算',t.annualBudget],['本年已验收',t.annualAccepted],...(t.yearForecast==null?[]:[['全年预计',t.yearForecast],['年末余量',t.yearSurplus]])];
    }
    $('itemRollup').hidden=itemMode==='annual'&&!searched&&!directOnly;
    $('itemRollup').innerHTML='<span class="rollup-label">'+(searched?'搜索结果合计（'+ids.length+' 条）':'范围合计')+'</span>'+metrics.map(([name,val])=>'<span>'+name+' <b>'+amountCell(val)+'</b></span>').join('');
  }
  function render(resetItems=false) {
    const focused=document.activeElement, groupName=focused?.closest('[role=group]')?.getAttribute('aria-label'), label=focused?.textContent;
    model=scopeModel();
    if(focusedItem && !model.itemIds.includes(focusedItem))focusedItem=null;
    reportIds=focusedItem?[focusedItem]:model.itemIds;
    if(outlookYear!==year){outlook=BudgetData.yearOutlook(snapshot,year);outlookYear=year;}
    renderFilters();
    const totals=BudgetData.summarize(snapshot,focusedItem?{year,itemIds:reportIds,scope:'items'}:model.options);
    const annual=sqlReader.annualTotals({year,itemIds:reportIds});
    renderSummary(withOutlook({...totals,...annual},reportIds)); monthlyBoard();
    renderCategories();
    if(!focusedItem)renderComparison();
    renderItems(resetItems);
    if($('reference').open||focusedItem)renderReference();
    if(groupName && !focused.isConnected) {
      const next=[...$('dashboardSurface').querySelectorAll('[role=group]')].find(node=>node.getAttribute('aria-label')===groupName);
      [...next?.querySelectorAll('button')||[]].find(b=>b.textContent===label)?.focus({preventScroll:true});
    }
  }
  function buildReceipts() {
    const index=rows=>new Map(rows.map(r=>[r.id,r]));
    const brs=index(snapshot.brs),contracts=index(snapshot.contracts),items=index(snapshot.items);
    receipts=snapshot.acceptances.map(e=>{
      const c=contracts.get(e.contractId),br=brs.get(c.brId),item=items.get(br.itemId);
      return {...e,contract:c,br,item,project:projectIndex.get(item.projectId)};
    }).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  }
  function renderReceipts() {
    const box=$('refContent'), ids=new Set(reportIds);
    const matches=receipts.filter(r=>ids.has(r.item.id)&&Number(r.date.slice(0,4))===year&&(refMonth==null||Number(r.date.slice(5,7))===refMonth));
    const pageSize=12, pages=Math.max(1,Math.ceil(matches.length/pageSize));refPage=Math.min(refPage,pages-1);
    const part=matches.slice(refPage*pageSize,(refPage+1)*pageSize);
    const selector=choices('验收月份',[[null,'全年'],...Array.from({length:12},(_,i)=>[i+1,(i+1)+' 月'])],refMonth,v=>{
      refMonth=v;refPage=0;renderReceipts();
      box.querySelector('[role="group"] [aria-pressed="true"]').focus({preventScroll:true});
    });
    const result=document.createElement('div');
    result.innerHTML='<p class="note-strong">'+matches.length+' 笔实际验收 · 合计 '+fullYuan.format(BudgetData.sumMoney(matches.map(r=>r.amount)))+' 元</p>'+(part.length?
      '<table class="simple-table ref-receipts"><thead><tr><th>验收记录 / 条目</th><th class="extra-col">BR 编号</th><th>验收日期</th><th>金额（元）</th></tr></thead><tbody>'+part.map((r,i)=>'<tr><td><button class="text-link" type="button" data-receipt-index="'+i+'">'+esc(r.id)+'</button><small class="subline">'+esc(r.project.name)+' / '+esc(r.item.name)+'</small></td><td class="extra-col">'+esc(r.br.id)+'</td><td class="date-cell">'+esc(r.date)+'</td><td class="numeric">'+fullYuan.format(r.amount)+'</td></tr>').join('')+'</tbody></table>':'<p class="empty">该期间暂无验收记录</p>');
    for(const b of result.querySelectorAll('[data-receipt-index]'))b.onclick=()=>{const r=part[Number(b.dataset.receiptIndex)];BudgetDetail.open(r.item.id,year,r.br.id,r.id,r.contract.id,{fromItem:r.item.id===focusedItem})};
    if(matches.length){
      const summary=result.querySelector('.note-strong');
      summary.classList.add('table-actions');
      summary.append(BudgetCopy.button({label:'实际验收记录',getRows:()=>[
        ['验收记录编号','所属项目','预算条目',...(categories.length?['业务分类']:[]),'BR 编号','合同编号','验收日期','验收金额（元）'],
        ...matches.map(r=>[r.id,scopeName(r.project.id),r.item.name,...(categories.length?[categoryOf(r.item.id)]:[]),r.br.id,r.contract.id,r.date,r.amount])
      ]}));
    }
    if(pages>1){
      const pager=document.createElement('div');pager.className='ref-pager';pager.append('第 '+(refPage+1)+' / '+pages+' 页');
      for(const [label,n] of [['上一页',-1],['下一页',1]]){
        const b=document.createElement('button');b.type='button';b.className='plain-button';b.textContent=label;
        b.disabled=refPage+n<0||refPage+n>=pages;
        b.onclick=()=>{
          refPage+=n;renderReceipts();
          box.scrollTop=0;
          box.querySelector('[data-receipt-index]')?.focus({preventScroll:true});
        };
        pager.append(b);
      }
      result.append(pager);
    }
    box.replaceChildren(selector,result);
  }
  function renderReference(status) {
    const period=refTab==='records'?year+' 年':refTab==='history'?'历年':'全生命周期';
    const scope=focusedItem?itemIndex.get(focusedItem).name:scopeTitle();
    const unit=refTab==='history'?'万元':'元';
    $('referencePath').innerHTML=esc(scope)+' · '+period+' <span>· 截至 '+esc(snapshot.asOf)+' · '+unit+'</span>';
    for(const tab of $('refNav').querySelectorAll('[data-ref-tab]')){
      tab.setAttribute('aria-pressed',String(tab.dataset.refTab===refTab));
    }
    const box=$('refContent');
    if(refTab==='br'||refTab==='contracts'){
      const mount=referenceLedgers[refTab];
      box.replaceChildren(mount);
      BudgetLedger.render(mount,commonLedger(refTab,status));
    } else if(refTab==='records')renderReceipts();
    else {
      const periods=[...yearOptions.years].sort((a,b)=>b-a).map(y=>[y,sqlReader.annualTotals({year:y,itemIds:reportIds})]);
      const body=periods.map(([y,t])=>'<tr><th scope="row">'+y+'</th><td>'+amountCell(t.annualAccepted)+'</td><td>'+t.acceptedCount+'</td></tr>').join('');
      box.innerHTML='<p class="note-strong">'+periods.length+' 个年度</p><table class="simple-table"><thead><tr><th scope="col">年度</th><th scope="col">实际验收金额（万元）</th><th scope="col">验收笔数</th></tr></thead><tbody>'+body+'</tbody></table>';
      const summary=box.querySelector('.note-strong');
      summary.classList.add('table-actions');
      summary.append(BudgetCopy.button({label:'年度对照',getRows:()=>[
        ['年度','实际验收金额（万元）','验收笔数'],
        ...periods.map(([y,t])=>[y,wan(t.annualAccepted),t.acceptedCount])
      ]}));
    }
    box.scrollTop=0;
  }
  $('refNav').onclick=event=>{
    const tab=event.target.closest('button[data-ref-tab]');
    if(!tab||tab.dataset.refTab===refTab)return;
    refTab=tab.dataset.refTab;
    renderReference();
  };
  $('monthlyView').addEventListener('click',event=>{
    const mark=event.target.closest('button[data-item-month]');
    if(mark) {
      const month=Number(mark.dataset.itemMonth);
      if(focusedItem){itemMode='month';itemMonth=month;renderItems();showRecords('records',month);}
      else openItems('month',{month,from:'rolling',label:'返回 '+month+' 月图表',selector:{month}});
      return;
    }
    const b=event.target.closest('button[data-month]');
    if(!b)return;
    if(focusedItem){showRecords('records',Number(b.dataset.month));return;}
    refTab='records';refMonth=Number(b.dataset.month);refPage=0;
    renderReference();BudgetOverlay.open($('reference'));
  });
  $('metrics').onclick=event=>{
    if(event.target.closest('[data-idle-br]')){
      refTab='br';renderReference('有结余');
      if(focusedItem)jump('records');else BudgetOverlay.open($('reference'));
      return;
    }
    const mode=event.target.closest('[data-card-items]')?.dataset.cardItems;
    if(!mode)return;
    if(focusedItem)showRecords(mode==='life'?'br':'records');
    else openItems(mode,{label:mode==='life'?'返回生命周期 BR':'返回年度验收',selector:{card:mode}});
  };
  $('dashboardScope').onclick=event=>{if(event.target.closest('button'))openItems('annual');};
  $('returnItems').onclick=returnToItems;
  $('backToSource').onclick=()=>{
    if(!itemOrigin)return;
    const {from,state,selector}=itemOrigin;
    saveView('replaceState'); restoreView(state); render();
    let target;
    if(selector?.month)target=document.querySelector('.roll-month[data-item-month="'+selector.month+'"]');
    else if(selector?.card)target=document.querySelector('[data-card-items="'+selector.card+'"]');
    else if(from==='categories')target=[...$('categoryView').querySelectorAll('[data-category-bar]')].find(bar=>bar.querySelector('.cup-month-label').textContent===categoryName(selector.category));
    else if(from==='comparison'){
      target=[...$('compareTable').querySelectorAll('[data-pc-items]')].find(el=>selector?.direct?el.hasAttribute('data-direct'):el.dataset.projectId===selector?.project);
    }
    jump(from,target); saveView('pushState');
  };
  $('openReference').onclick=()=>{
    renderReference();BudgetOverlay.open($('reference'));
  };
  $('closeReference').onclick=()=>$('reference').close();
  $('reference').addEventListener('click',e=>{if(e.target===$('reference'))$('reference').close()});
  async function start() {
    $('loadStatus').textContent='正在读取预算数据…';
    try{
      const reader=window.CircleBudgetReader||window.BudgetData;
      snapshot=await reader.fetchSnapshot();
      sqlReader?.close();
      sqlReader=await BudgetSQL.open(snapshot);outlookYear=undefined;
      yearOptions=sqlReader.yearOptions();
      hierarchy=BudgetData.projectHierarchy(snapshot);projectIndex.clear();for(const p of snapshot.projects)projectIndex.set(p.id,p);
      itemIndex.clear();for(const item of snapshot.items)itemIndex.set(item.id,item);
      categories=BudgetData.categoryList(snapshot);
      BudgetDetail.configure(snapshot);buildReceipts();idleBalances=BudgetData.brIdleBalances(snapshot);
      year=yearOptions.defaultYear;itemMonth=Number(snapshot.asOf.slice(5,7));
      const preset=params.get('project');
      const initialGroup=params.get('group');
      groupId=snapshot.groups.some(g=>g.id===initialGroup)?initialGroup:null;
      onlyUngrouped=groupId==null&&params.get('ungrouped')==='1';
      projectId=projectIndex.has(preset)?preset:null;
      category=categories.includes(params.get('category'))?params.get('category'):null;
      const requestedYear=Number(params.get('year'));
      if(yearOptions.years.includes(requestedYear))year=requestedYear;
      $('source').textContent=window.CircleBudgetReader?reader.source?.name||'Circle':'模拟数据';
      $('asOf').textContent='截至 '+snapshot.asOf.replaceAll('-','.');
      const anchor=location.hash.slice(1);
      section=['rolling','categories','comparison','items'].includes(anchor)?anchor:params.get('view')==='items'?'items':'dashboard';
      if(section==='categories')trendView='category';
      if(['life','month'].includes(params.get('mode')))itemMode=params.get('mode');
      const requestedMonth=Number(params.get('month'));
      if(Number.isInteger(requestedMonth)&&requestedMonth>=1&&requestedMonth<=12)itemMonth=requestedMonth;
      directOnly=projectId!=null&&params.get('direct')==='1';
      focusedItem=itemIndex.has(params.get('item'))?params.get('item'):null;
      if(focusedItem&&itemMode==='month'){refTab='records';refMonth=itemMonth;}
      if(history.state?.budgetBoard)restoreView(history.state);
      $('board').hidden=false;render();$('loadStatus').hidden=true;
      if(section!=='dashboard')jump(section);
      saveView('replaceState');
    }catch(err){
      console.error(err);$('board').hidden=true;$('loadStatus').hidden=false;$('loadStatus').textContent='预算数据暂时无法读取。 ';
      const b=document.createElement('button');b.type='button';b.className='plain-button';b.textContent='重新读取';b.onclick=start;$('loadStatus').append(b);
    }
  }
  window.addEventListener('popstate',event=>{
    if(BudgetOverlay.handlePop(event.state) || !snapshot || !event.state?.budgetBoard)return;
    restoreView(event.state); render(); jump(section);
    if(Number.isFinite(event.state.y))window.scrollTo(0,event.state.y);
  });
  start();
})();
