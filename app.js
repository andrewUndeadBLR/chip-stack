'use strict';
const M=window.PokerMath, $=id=>document.getElementById(id);
const colors={5:'#d8d7cc',10:'#b8484c',15:'#477fb4',20:'#3f996e',25:'#8e66af',50:'#c4903a',100:'#343838'};
const defaults={players:'7',buyin:'20',rate:'auto',denoms:[5,10,20,25],stock:{},reserve:'0',allowEqual:false};
const storeKey='chip-stack-settings-v1';
let config={...defaults,denoms:[...defaults.denoms],stock:{}};
let actions=[];
let currentBase=null,rebuyPreview=null,allowExactRebuy=false;
const ledgerKey='chip-stack-rebuys-v1';
let ledger={key:null,entries:[]};
try{
 const savedLedger=JSON.parse(localStorage.getItem(ledgerKey));
 if(savedLedger&&typeof savedLedger.key==='string'&&Array.isArray(savedLedger.entries)){
   const entries=savedLedger.entries.filter(e=>Number.isSafeInteger(e?.amount)&&e.amount>0&&e.amount<=500000&&Array.isArray(e.rows)&&e.rows.length>0&&e.rows.every(r=>M.DENOMINATIONS.includes(r.denom)&&Number.isSafeInteger(r.count)&&r.count>0));
   ledger={key:savedLedger.key,entries};
 }
}catch{}
function saveLedger(){if(playing){persistGame();return}try{localStorage.setItem(ledgerKey,JSON.stringify(ledger))}catch{}}

try{
  const saved=JSON.parse(localStorage.getItem(storeKey));
  if(saved && typeof saved==='object'){
    const d=Array.isArray(saved.denoms)?saved.denoms.filter(v=>M.DENOMINATIONS.includes(v)):defaults.denoms;
    const stock={};for(const v of M.DENOMINATIONS)if(saved.stock?.[v]!=null)stock[v]=String(saved.stock[v]);
    config={players:String(saved.players??defaults.players),buyin:String(saved.buyin??defaults.buyin),rate:saved.rate==='auto'||M.RATES.includes(saved.rate)?saved.rate:defaults.rate,denoms:d,stock,reserve:String(saved.reserve??defaults.reserve),allowEqual:saved.allowEqual===true};
  }
}catch{}
const money=c=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100)+'\u00a0₾';
const number=n=>new Intl.NumberFormat('ru-RU').format(n);
function chipHTML(d){return '<span class="chip" style="--chip-color:'+colors[d]+';--chip-text:'+(d===5?'#1a2824':'#fff')+'">'+d+'</span>'}
function save(){try{localStorage.setItem(storeKey,JSON.stringify(config))}catch{}}
function setInputs(){$('players').value=config.players;$('buyin').value=config.buyin;$('rate').value=String(config.rate);$('reserve').value=config.reserve;$('allow-equal').checked=config.allowEqual;renderChips();renderStock()}
function renderChips(){
  $('denoms').innerHTML=M.DENOMINATIONS.map(d=>'<button type="button" class="chip-select" data-denom="'+d+'" aria-label="Номинал '+d+'" aria-pressed="'+config.denoms.includes(d)+'">'+chipHTML(d)+'<span class="checkmark" aria-hidden="true">'+(config.denoms.includes(d)?'✓':'—')+'</span></button>').join('');
}
function renderStock(){
  $('inventory-fields').innerHTML=M.DENOMINATIONS.map(d=>'<div class="stock-field" data-stock-field="'+d+'"><label for="stock-'+d+'">'+chipHTML(d)+'</label><input id="stock-'+d+'" aria-label="Запас фишек '+d+'" data-stock="'+d+'" type="text" maxlength="5" inputmode="numeric" placeholder="—" autocomplete="off"><span class="stock-unit">шт.</span></div>').join('');
  for(const d of M.DENOMINATIONS)$('stock-'+d).value=config.stock[d]??'';
  syncStock();
}
function syncStock(){
  let filled=0,total=0;
  for(const d of M.DENOMINATIONS){
    const box=$('inventory-fields').querySelector('[data-stock-field="'+d+'"]');
    if(!box)continue;
    box.classList.toggle('unselected',!config.denoms.includes(d));
    const qty=M.parseStock(config.stock[d]);
    box.classList.toggle('invalid',Number.isNaN(qty));
    if(qty!==null&&!Number.isNaN(qty)){filled++;total+=qty}
  }
  $('inventory-summary').textContent=filled?number(total)+' шт. указано':'запасы не заданы';
}
$('inventory-fields').addEventListener('input',e=>{
  const field=e.target.closest('[data-stock]');if(!field)return;
  config.stock[Number(field.dataset.stock)]=field.value;syncStock();calc();
});
$('denoms').addEventListener('click',e=>{
  const btn=e.target.closest('button[data-denom]');if(!btn)return;
  const d=Number(btn.dataset.denom);
  config.denoms=config.denoms.includes(d)?config.denoms.filter(x=>x!==d):[...config.denoms,d].sort((a,b)=>a-b);
  renderChips();syncStock();calc();$('denoms').querySelector('[data-denom="'+d+'"]').focus();
});
function status(ok,msg){$('status').textContent=msg;$('status').classList.toggle('bad',!ok)}
function error(title,message,options=[]){
  status(false,'Нужна корректировка');
  $('nominal-stack').textContent='—';$('per-player-count').textContent='—';$('all-count').textContent='—';currentBase=null;renderRebuy();
  actions=options;
  $('output').innerHTML='<div class="error"><strong>'+title+'</strong><p>'+message+'</p></div>'+
    options.map((o,i)=>'<button type="button" class="suggest" data-action="'+i+'">'+o.label+'</button>').join('');
}
function compute(denoms,cents,rate,limits,allowEqual){
  const options={limits,strict:true};
  const find=(o)=>rate==='auto'?M.alternatives(denoms,cents,'auto',o)[0]??{ok:false,reason:'stock'}:M.solve(denoms,cents,rate,o);
  const r=find(options);
  if(r.ok||!allowEqual)return r;
  return find({limits,strict:false});
}
function calc(){
  if(playing)return;
  save();actions=[];allowExactRebuy=false;
  const p=Number(config.players), cents=M.parseMoney(config.buyin), rate=config.rate;
  const reserve=Number(config.reserve);
  $('rate-help').textContent=rate==='auto'?'Калькулятор выбирает из доступных масштабов тот, который даёт точную сумму и раскладку, близкую к 45 фишкам на игрока.':'Номинал 5 = '+money(5*rate)+', номинал 100 = '+money(100*rate)+'.';
  const playerValid=Number.isInteger(p)&&p>=1&&p<=30;
  $('bank').textContent=playerValid&&cents?money(cents*p):'—';
  $('minus').disabled=!playerValid||p<=1;$('plus').disabled=!playerValid||p>=30;
  if(!playerValid)return error('Проверь число игроков','Введи целое число от 1 до 30.');
  if(!cents)return error('Проверь взнос','Введи сумму от 0,01 до 5 000 лари, не более двух десятичных знаков.');
  if(!config.denoms.length)return error('Выбери номиналы','Выбери хотя бы один номинал фишек.');
  if(config.reserve.trim()===''||!Number.isInteger(reserve)||reserve<0||reserve>10)return error('Проверь резерв','Введи целое число от 0 до 10 резервных стеков.');
  const limits=M.stockLimits(config.stock,p,reserve);
  if(!limits)return error('Проверь запасы','Укажи целое число от 0 до 99 999 или оставь поле пустым.');
  const specified=config.denoms.some(d=>limits[d]!=null);
  const r=compute(config.denoms,cents,rate,limits,config.allowEqual);
  if(!r.ok){
    const suggestions=[];
    const options={limits,strict:true};
    if(rate!=='auto'){
      for(const alt of M.alternatives(config.denoms,cents,rate,options).slice(0,3))suggestions.push({rate:alt.rate,label:'Цена единицы: '+money(alt.rate)+' · '+alt.chips+' фишек на игрока'});
    }
    // Offer omitting a single denomination only if it really solves the problem.
    if(config.denoms.length>1){
      const removals=config.denoms.map(d=>({d,result:compute(config.denoms.filter(x=>x!==d),cents,rate,limits,false)})).filter(o=>o.result.ok).sort((a,b)=>Math.abs(a.result.chips-45)-Math.abs(b.result.chips-45));
      for(const o of removals.slice(0,2))suggestions.push({remove:o.d,label:'Исключить номинал '+o.d+' · '+o.result.chips+' фишек на игрока'});
    }
    // If several denominations have run out, offer a valid subset in one step.
    if(config.denoms.length>1&&!suggestions.some(o=>o.remove!=null)){
      const usable=config.denoms.filter(d=>limits[d]!==0);
      if(usable.length>0&&usable.length<config.denoms.length){
        const candidate=compute(usable,cents,rate,limits,config.allowEqual);
        if(candidate.ok)suggestions.push({denoms:usable,label:'Использовать доступные номиналы: '+usable.join(', ')+' · '+candidate.chips+' фишек на игрока'});
      }
    }
    if(!config.allowEqual){
      const relaxed=compute(config.denoms,cents,rate,limits,true);
      if(relaxed.ok)suggestions.push({equal:true,label:'Допустить равное количество соседних номиналов · '+relaxed.chips+' фишек'});
    }
    if(reserve>0&&compute(config.denoms,cents,rate,M.stockLimits(config.stock,p,0),config.allowEqual).ok)suggestions.push({reserve:0,label:'Убрать резервные стеки'});
    const detail=r.reason==='minimum'?'Для такой пирамиды требуется минимум '+money(r.minimum)+' на игрока при выбранной цене единицы.':specified?'Точная раскладка невозможна с выбранными номиналами, запасами и резервом. Попробуй один из вариантов ниже или скорректируй запасы.':'Невозможно набрать точную сумму с выбранными номиналами. Измени масштаб или набор номиналов.';
    return error('Нет точного распределения',detail,suggestions);
  }
  status(true,'✓ Сумма точная');
  const nominal=M.nominalTotal(r.rows);
  $('nominal-stack').textContent=number(nominal);
  $('per-player-count').textContent=number(r.chips)+' шт.';
  $('all-count').textContent=number(r.chips*p)+' шт.';
  currentBase={p,cents,rate:r.rate,rows:r.rows,nominal,reserve,chips:r.chips,strict:r.strict,key:JSON.stringify([p,cents,r.rate,r.rows.map(row=>[row.denom,row.count])])};
  if(rate==='auto')$('rate-help').textContent='Подобрано: 1 единица = '+money(r.rate)+' (фишка 5 = '+money(r.rate*5)+').';
  renderDistribution();
  renderRebuy();
}
function countHTML(row,max,amount){
  return '<strong class="quantity">'+number(row.count)+'</strong><div class="bar" aria-hidden="true"><div class="bar-fill" style="width:'+row.count/max*100+'%;--chip-color:'+colors[row.denom]+'"></div></div>'+(amount?'<span class="cell-money">'+money(row.subtotalCents)+'</span>':'');
}
function renderDistribution(){
  const b=currentBase;if(!b)return;
  const {p,cents,rows,reserve,chips}=b;
  const entries=ledgerEntries(),limits=M.remainingStock(config.stock,rows,p,entries)||{};
  const allKnown=rows.every(row=>limits[row.denom]!=null);
  const remainingTotal=allKnown?number(rows.reduce((sum,row)=>sum+limits[row.denom],0)):"—";
  const negative=rows.some(row=>limits[row.denom]<0);
  const max=rows[0].count;
  $('output').innerHTML='<table class="result-table distribution-table with-stock"><thead><tr><th scope="col">Фишка</th><th scope="col">На игрока<span class="th-unit">шт. / сумма</span></th><th scope="col">На всех<span class="th-unit">шт.</span></th><th scope="col">Остаток<span class="th-unit">шт.</span></th></tr></thead><tbody>'+
    rows.map(row=>'<tr><td><div class="denom-cell">'+chipHTML(row.denom)+'<span class="denom-value">'+money(row.unitCents)+'</span></div></td>'+
      '<td>'+countHTML(row,max,true)+'</td><td class="all-quantity"><strong class="quantity">'+number(row.count*p)+'</strong></td>'+
      '<td class="stock-remaining'+(limits[row.denom]<0?' negative':'')+'">'+(limits[row.denom]==null?'—':number(limits[row.denom]))+'</td></tr>').join('')+
    '</tbody><tfoot><tr><td>Итого</td><td><strong class="quantity">'+number(chips)+'</strong><span class="cell-money">'+money(cents)+'</span></td><td class="all-quantity">'+number(chips*p)+'</td><td class="stock-remaining">'+remainingTotal+'</td></tr></tfoot></table>'+
    '<p class="result-note">'+(rows.length===1?'Используется один номинал.':b.strict!==false?'Строгая пирамида.':'Мягкая пирамида: соседние номиналы могут иметь одинаковое количество.')+(entries.length?' Остаток учитывает все выдачи.':reserve?' В остаток входит резерв '+number(chips*reserve)+' шт.':'')+'</p>'+
    (negative?'<p class="inventory-alert">Запаса недостаточно для уже учтённых выдач. Проверь количество фишек.</p>':'')+
    (allKnown?'':'<p class="inventory-alert">Прочерк означает, что запас не указан.</p>');
}
function ledgerEntries(){
  return currentBase&&ledger.key===currentBase.key?ledger.entries:[];
}
function renderLedger(){
  const el=$('rebuy-ledger');
  $('history').hidden=!ledger.entries.length;
  $('start').disabled=!currentBase||!!(ledger.entries.length&&ledger.key!==currentBase.key)||!!(currentBase&&Object.values(M.remainingStock(config.stock,currentBase.rows,currentBase.p,ledgerEntries())||{}).some(n=>n<0));
  updateGame();
  if(!ledger.entries.length){el.innerHTML='';return}
  if(!currentBase||ledger.key!==currentBase.key){
    el.innerHTML='<div class="rebuy-ledger"><h3>Есть учтённые докупки предыдущей раскладки</h3><p class="muted small">Верни прежние настройки игры, чтобы увидеть их, или начни новый учёт.</p><div class="ledger-actions"><button type="button" data-ledger="clear">Очистить учёт докупок</button></div></div>';
    return;
  }
  const entries=ledgerEntries(),sum=entries.reduce((n,e)=>n+e.amount,0),totalNominal=entries.reduce((n,e)=>n+M.nominalTotal(e.rows),0);
  el.innerHTML='<div class="rebuy-ledger"><h3>История выдач ('+entries.length+')</h3>'+
    entries.map((e,i)=>'<div class="ledger-item"><strong>'+(e.kind==='join'?'Вход':'Докупка')+' +'+money(e.amount)+'</strong><span>'+number(M.nominalTotal(e.rows))+' ном. · '+e.rows.map(r=>r.count+'×'+r.denom).join(', ')+'</span></div>').join('')+
    (playing?'':'<div class="game-bank"><div>Банк с докупками<br><span class="muted small">'+number(currentBase.nominal*currentBase.p+totalNominal)+' суммарный номинал</span></div><strong>'+money(currentBase.cents*currentBase.p+sum)+'</strong></div>')+
    '<div class="ledger-actions"><button type="button" data-ledger="undo">Отменить последнюю</button>'+(playing?'':'<button type="button" data-ledger="clear">Очистить учёт</button>')+'</div></div>';
}
function renderRebuy(){
  rebuyPreview=null;
  const input=$('rebuy-amount'),output=$('rebuy-output'),statusEl=$('rebuy-status'),presets=$('rebuy-presets');
  statusEl.textContent='';statusEl.classList.remove('bad');
  renderLedger();
  if(!playing||buy.hidden){presets.innerHTML=output.innerHTML="";return}
  if(!currentBase){
    $('rebuy-context').textContent='Сначала рассчитай точную основную раздачу.';
    presets.innerHTML='';output.innerHTML=input.value.trim()?'<p class="inventory-alert">Сумма сохранена. Расчёт появится после исправления начальной раздачи.</p>':'';return;
  }
  const b=currentBase,entries=ledgerEntries();
  $('rebuy-context').textContent='Курс основной игры: 1 единица = '+money(b.rate)+'. Подбор пирамиды из оставшихся фишек.';
  const half=Math.floor(b.cents/2);
  const choices=[...new Set([half,b.cents].filter(v=>v>0))];
  presets.innerHTML=choices.map(c=>'<button type="button" data-rebuy-cents="'+c+'">'+money(c)+(c===b.cents?' · полный стек':'')+'</button>').join('');
  if(!input.value.trim()){
    output.innerHTML='<p class="rebuy-note">Введи сумму докупки.</p>';return;
  }
  const amount=M.parseMoney(input.value);
  if(amount===null){
    statusEl.textContent='Проверь сумму';statusEl.classList.add('bad');
    output.innerHTML='<div class="error"><strong>Некорректная сумма</strong><p>Введи от 0,01 до 5 000 лари, не более двух десятичных знаков.</p></div>';return;
  }
  const limits=M.remainingStock(config.stock,b.rows,b.p,entries);
  if(!limits){output.innerHTML='<div class="error">Проверь запасы фишек.</div>';return}
  const denoms=b.rows.map(row=>row.denom);
  const r=allowExactRebuy?M.solveExactChange(denoms,amount,b.rate,limits):M.solveRebuy(denoms,amount,b.rate,limits,config.allowEqual,b.rows);
  if(!r.ok){
    statusEl.textContent='Нет точной суммы';statusEl.classList.add('bad');
    const msg=r.reason==='step'?'При текущем курсе сумма должна быть кратна '+money(r.step)+'.':r.reason==='stock'?'Проверь количество уже выданных фишек и запасы набора.':'Не удалось набрать эту сумму пирамидой из оставшихся фишек. Попробуй другую сумму'+(!config.allowEqual?' или разреши равное количество соседних номиналов в настройках.':'.')+' Курс игры не изменяется.';
    const exact=!allowExactRebuy&&M.solveExactChange(denoms,amount,b.rate,limits).ok;
    output.innerHTML='<div class="error"><strong>Нет подходящей пирамиды</strong><p>'+msg+'</p></div>'+
      (exact?'<button type="button" class="suggest" id="exact-rebuy">Показать точную докупку без пирамиды</button>':'');return;
  }
  rebuyPreview=r;
  statusEl.textContent='✓ Сумма точная';
  const mismatch=ledger.entries.length&&ledger.key!==b.key;
  const allKnown=b.rows.every(row=>limits[row.denom]!=null);
  const stockColumn=b.rows.some(row=>limits[row.denom]!=null);
  const max=Math.max(...r.rows.map(row=>row.count));
  output.innerHTML='<div class="nominal-line"><span>'+(view==='join'?'Номинал стека':'Номинал докупки')+'</span><strong>'+number(r.nominal)+'</strong></div>'+
    '<table class="result-table rebuy-table'+(stockColumn?' with-stock':'')+'"><thead><tr><th scope="col">Фишка</th><th scope="col">Выдать<span class="th-unit">шт.</span></th><th scope="col">Сумма</th>'+(stockColumn?'<th scope="col">Остаток<span class="th-unit">шт.</span></th>':'')+'</tr></thead><tbody>'+
    r.rows.map(row=>'<tr><td><div class="denom-cell">'+chipHTML(row.denom)+'<span class="denom-value">'+money(row.unitCents)+'</span></div></td><td>'+countHTML(row,max,false)+'</td><td class="cell-amount">'+money(row.subtotalCents)+'</td>'+(stockColumn?'<td class="stock-remaining">'+(limits[row.denom]==null?'—':number(limits[row.denom]-row.count))+'</td>':'')+'</tr>').join('')+
    '</tbody><tfoot><tr><td>Итого</td><td>'+number(r.chips)+' шт.</td><td class="cell-amount">'+money(r.total)+'</td>'+(stockColumn?'<td>—</td>':'')+'</tr></tfoot></table>' +
    '<p class="rebuy-note">'+(r.pyramid==='exact'?'Точная выдача без пирамиды — выбрана вручную.':r.pyramid==='single'?'Точная сумма доступна одним номиналом; пирамиду составить не удалось.':r.pyramid==='relaxed'?'Мягкая пирамида: соседние номиналы могут иметь одинаковое количество.':'Строгая пирамида.')+(r.omitted.length?' Без номиналов: '+r.omitted.join(', ')+'.':'')+(b.reserve?' Для докупки можно использовать резерв.':'')+'</p>'+
    (!allKnown?'<p class="inventory-alert">Не все запасы указаны. Проверь наличие фишек перед выдачей.</p>':'')+
    (mismatch?'<p class="inventory-alert">Для учёта этой докупки сначала верни прежнюю раскладку или очисти учёт предыдущей игры.</p>':'')+
    '<button type="button" class="primary-action" id="record-rebuy"'+(mismatch?' disabled':'')+'>'+(view==='join'?'Добавить игрока за '+money(r.total):'Учесть докупку в банке')+'</button>';
}

$('rebuy-amount').addEventListener('input',()=>{allowExactRebuy=false;renderRebuy()});
$('rebuy-presets').addEventListener('click',e=>{
 const button=e.target.closest('[data-rebuy-cents]');if(!button)return;
 allowExactRebuy=false;$('rebuy-amount').value=(Number(button.dataset.rebuyCents)/100).toFixed(2).replace(/\.00$/,'').replace('.',',');renderRebuy();
});
$('rebuy-output').addEventListener('click',e=>{
 if(!playing||buy.hidden)return;
 if(e.target.closest('#exact-rebuy')){allowExactRebuy=true;renderRebuy();return}
 if(!e.target.closest('#record-rebuy')||!currentBase||!rebuyPreview)return;
 if(ledger.entries.length&&ledger.key!==currentBase.key)return;
 const r=rebuyPreview;
 if(!ledger.entries.length)ledger={key:currentBase.key,entries:[]};
 ledger.entries.push({kind:view==='join'?'join':'rebuy',amount:r.total,rows:r.rows.map(row=>({denom:row.denom,count:row.count}))});
 if(playing)$('notice').textContent=(view==='join'?'Игрок добавлен':'Докупка учтена')+' · +'+money(r.total);
 saveLedger();$('rebuy-amount').value='';allowExactRebuy=false;renderDistribution();renderRebuy();
});
$('rebuy-ledger').addEventListener('click',e=>{
 const button=e.target.closest('[data-ledger]');if(!button)return;
 if(button.dataset.ledger==='undo'&&currentBase&&ledger.key===currentBase.key){ledger.entries.pop();if(!ledger.entries.length)ledger.key=null}
 else if(button.dataset.ledger==='clear'){if(!window.confirm('Очистить учёт всех докупок? Начальная раскладка и запасы сохранятся.'))return;ledger={key:null,entries:[]}}
 else return;
 if(playing)$('notice').textContent='Последняя выдача отменена.';
 saveLedger();allowExactRebuy=false;renderDistribution();renderRebuy();
});
$('output').addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');if(!b)return;
  const a=actions[Number(b.dataset.action)];if(!a)return;
  if(a.rate!=null)config.rate=a.rate;
  if(a.remove!=null)config.denoms=config.denoms.filter(d=>d!==a.remove);
  if(a.denoms)config.denoms=a.denoms;
  if(a.equal)config.allowEqual=true;
  if(a.reserve!=null)config.reserve=String(a.reserve);
  setInputs();calc();
});
$('players').addEventListener('input',()=>{config.players=$('players').value;calc()});
$('buyin').addEventListener('input',()=>{config.buyin=$('buyin').value;calc()});
$('rate').addEventListener('change',()=>{config.rate=$('rate').value==='auto'?'auto':Number($('rate').value);calc()});
$('reserve').addEventListener('input',()=>{config.reserve=$('reserve').value;calc()});
$('allow-equal').addEventListener('change',()=>{config.allowEqual=$('allow-equal').checked;calc()});
for(const [id,delta] of [['minus',-1],['plus',1]])$(id).addEventListener('click',()=>{config.players=String(Math.min(30,Math.max(1,(Number(config.players)||1)+delta)));$('players').value=config.players;calc()});
// Keep saved chip inventory even when resetting game settings.
$('reset').addEventListener('click',()=>{config={...defaults,denoms:[...defaults.denoms],stock:config.stock};setInputs();calc()});
let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e});
$('install').addEventListener('click',async()=>{if(deferredInstall){await deferredInstall.prompt();deferredInstall=null}else $('install-dialog').showModal()});
const sessionKey='chip-stack-game-v7';
let playing=false,view='deal',counts={};
const setup=document.querySelector('.setup'),deal=document.querySelector('.result'),buy=document.querySelector('.rebuy');
function persistGame(){
 try{
  localStorage.setItem(sessionKey,JSON.stringify({config,base:currentBase,ledger,view,counts}));
 }catch{$('notice').textContent='Хранилище недоступно. При закрытии страницы игра потеряется.'}
}
function updateGame(){
 if(!playing)return;
 const totals=M.gameTotals(currentBase,ledgerEntries());
 $('live-players').textContent=number(totals.players);
 $('live-bank').textContent=money(totals.bank);
 $('live-rate').textContent='Стартовый взнос '+money(currentBase.cents)+' · 1 единица = '+money(currentBase.rate);
 renderCount();
}
function renderCount(){
 if(!playing)return;
 const values=M.stackValue(currentBase,ledgerEntries(),counts);
 const issued=M.gameTotals(currentBase,ledgerEntries()).issued;
 for(const {denom:d} of currentBase.rows){
   const input=$('qty-'+d),raw=input.value.trim();
   const valid=/^\d*$/.test(raw)&&Number(raw)<=issued[d];
   input.setAttribute('aria-invalid',String(!valid));
   $('part-'+d).textContent=valid?money(Number(raw)*d*currentBase.rate):'—';
 }
 $('value').textContent=values.ok?money(values.cents):'—';
 $('count-details').textContent=values.ok?number(values.chips)+' шт. · Номинал '+number(values.nominal):'Для номинала '+values.denom+' введи целое число от 0 до '+number(values.max)+'.';
}
function showView(next,restore=false){
 if(!playing)return;
 const change=next!==view;view=next;
 deal.hidden=view!=='deal';buy.hidden=!['join','rebuy'].includes(view);$('counter').hidden=view!=='count';
 for(const button of $('modes').children)button.setAttribute('aria-pressed',String(button.dataset.view===view));
 const joining=view==='join';
 $('rebuy-title').textContent=joining?'Новый игрок':'Докупка';
 document.querySelector('[for="rebuy-amount"]').textContent=joining?'Взнос нового игрока':'Сумма дополнительного взноса';
 if(change||restore){
   allowExactRebuy=false;
   $('rebuy-amount').value=joining?String(currentBase.cents/100).replace('.',','):'';
   $('notice').textContent='';
 }
 renderRebuy();persistGame();
}
function openGame(mode){
 playing=true;
 setup.hidden=true;setup.inert=true;$('game').hidden=false;$('reset').hidden=true;$('start').hidden=true;
 $('result-title').textContent='Стартовая раздача';
 $('all-count').previousElementSibling.textContent='На старте ('+currentBase.p+' чел.)';
 $('nominal-stack').textContent=number(currentBase.nominal);
 $('per-player-count').textContent=number(currentBase.chips)+' шт.';
 $('all-count').textContent=number(currentBase.chips*currentBase.p)+' шт.';
 status(true,'Зафиксировано');
 $('count-fields').innerHTML=currentBase.rows.map(({denom:d})=>'<div class="count-row"><label for="qty-'+d+'">'+chipHTML(d)+'</label><input id="qty-'+d+'" aria-label="Фишек по '+d+'" data-qty="'+d+'" type="text" inputmode="numeric" placeholder="0" autocomplete="off"><output id="part-'+d+'"></output></div>').join('');
 for(const {denom:d} of currentBase.rows)$('qty-'+d).value=counts[d]??'';
 renderDistribution();showView(mode,true);
}
$('start').onclick=()=>{
 if(!currentBase||playing||$('start').disabled)return;
 openGame('deal');window.scrollTo(0,0);
};
$('modes').onclick=e=>{if(e.target.dataset.view)showView(e.target.dataset.view)};
$('count-fields').oninput=e=>{if(e.target.dataset.qty){counts[e.target.dataset.qty]=e.target.value;renderCount();persistGame()}};
$('clear-count').onclick=()=>{counts={};for(const el of $('count-fields').querySelectorAll('input'))el.value='';renderCount();persistGame()};
$('end').onclick=()=>{
 const t=M.gameTotals(currentBase,ledgerEntries());
 $('final-bank').textContent='Игроков '+t.players+' · Банк '+money(t.bank);
 $('finish').showModal();
};
$('cancel-end').onclick=()=>$('finish').close();
$('confirm-end').onclick=()=>{
 $('finish').close();
 try{localStorage.removeItem(sessionKey)}catch{}
 playing=false;view='deal';counts={};ledger={key:null,entries:[]};saveLedger();
 setup.hidden=false;setup.inert=false;$('game').hidden=true;$('counter').hidden=true;
 $('reset').hidden=false;$('start').hidden=false;deal.hidden=false;buy.hidden=true;
 $('result-title').textContent='Распределение';$('all-count').previousElementSibling.textContent='На всех игроков';
 $('rebuy-title').textContent='Докупка';document.querySelector('[for="rebuy-amount"]').textContent='Сумма дополнительного взноса';
 $('rebuy-amount').value='';$('notice').textContent='';setInputs();calc();window.scrollTo(0,0);
};
let saved=null;
try{saved=JSON.parse(localStorage.getItem(sessionKey))}catch{}
if(saved?.base?.rows?.length&&saved.config&&Array.isArray(saved.ledger?.entries)){
 config=saved.config;currentBase=saved.base;ledger=saved.ledger;counts=saved.counts||{};
 setInputs();openGame(['join','rebuy','count'].includes(saved.view)?saved.view:'deal');
}else{setInputs();calc()}
