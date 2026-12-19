'use strict';
const M=window.PokerMath, $=id=>document.getElementById(id);
const colors={5:'#d8d7cc',10:'#b8484c',15:'#477fb4',20:'#3f996e',25:'#8e66af',50:'#c4903a',100:'#343838'};
const defaults={players:'7',buyin:'20',rate:'auto',denoms:[5,10,20,25],stock:{},reserve:'0',allowEqual:false};
const storeKey='chip-stack-settings-v1';
let config={...defaults,denoms:[...defaults.denoms],stock:{}};
let actions=[];
try{
  const saved=JSON.parse(localStorage.getItem(storeKey));
  if(saved && typeof saved==='object'){
    const d=Array.isArray(saved.denoms)?saved.denoms.filter(v=>M.DENOMINATIONS.includes(v)):defaults.denoms;
    const stock={};for(const v of M.DENOMINATIONS)if(saved.stock?.[v]!=null)stock[v]=String(saved.stock[v]);
    config={players:String(saved.players??defaults.players),buyin:String(saved.buyin??defaults.buyin),rate:saved.rate==='auto'||M.RATES.includes(saved.rate)?saved.rate:defaults.rate,denoms:d,stock,reserve:String(saved.reserve??defaults.reserve),allowEqual:saved.allowEqual===true};
  }
}catch{}
const money=c=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100)+' ₾';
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
  $('stack').textContent='—';$('chips-total').textContent='—';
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
  save();actions=[];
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
  const allKnown=config.denoms.every(d=>limits[d]!=null);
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
    if(!config.allowEqual){
      const relaxed=compute(config.denoms,cents,rate,limits,true);
      if(relaxed.ok)suggestions.push({equal:true,label:'Допустить равное количество соседних номиналов · '+relaxed.chips+' фишек'});
    }
    if(reserve>0&&compute(config.denoms,cents,rate,M.stockLimits(config.stock,p,0),config.allowEqual).ok)suggestions.push({reserve:0,label:'Убрать резервные стеки'});
    const detail=r.reason==='minimum'?'Для такой пирамиды требуется минимум '+money(r.minimum)+' на игрока при выбранной цене единицы.':specified?'Точная раскладка невозможна с выбранными номиналами, запасами и резервом. Попробуй один из вариантов ниже или скорректируй запасы.':'Невозможно набрать точную сумму с выбранными номиналами. Измени масштаб или набор номиналов.';
    return error('Нет точного распределения',detail,suggestions);
  }
  status(true,'✓ Сумма точная');$('stack').textContent=money(r.total);$('chips-total').textContent=number(r.chips*p);
  if(rate==='auto')$('rate-help').textContent='Подобрано: 1 единица = '+money(r.rate)+' (фишка 5 = '+money(r.rate*5)+').';
  const max=r.rows[0].count, stockColumn=specified||reserve>0;
  const knownRemaining=r.rows.reduce((s,row)=>s+(M.parseStock(config.stock[row.denom])??0)-row.count*p,0);
  $('output').innerHTML='<p class="rate-note">Цена одной единицы номинала: <strong>'+money(r.rate)+'</strong></p><table class="result-table'+(stockColumn?' with-stock':'')+'"><thead><tr><th>Фишка</th><th>На игрока</th><th>Сумма</th><th>На всех</th>'+(stockColumn?'<th>Остаток</th>':'')+'</tr></thead><tbody>'+
  r.rows.map(row=>{
    const available=M.parseStock(config.stock[row.denom]),remaining=available===null?'—':number(available-row.count*p);
    return '<tr><td><div class="denom-cell">'+chipHTML(row.denom)+'<span class="denom-value">'+money(row.unitCents)+'</span></div></td><td><strong>'+number(row.count)+' шт.</strong><div class="bar"><div class="bar-fill" style="width:'+row.count/max*100+'%;--chip-color:'+colors[row.denom]+'"></div></div></td><td>'+money(row.subtotalCents)+'</td><td>'+number(row.count*p)+'</td>'+(stockColumn?'<td class="stock-remaining">'+remaining+(reserve?'<span class="reserve-label">рез. '+number(row.count*reserve)+'</span>':'')+'</td>':'')+'</tr>';
  }).join('')+
  '</tbody><tfoot><tr><td>Итого</td><td>'+number(r.chips)+' шт.</td><td>'+money(r.total)+'</td><td>'+number(r.chips*p)+'</td>'+(stockColumn?'<td>'+ (allKnown?number(knownRemaining):'—')+(reserve?'<span class="reserve-label">рез. '+number(r.chips*reserve)+'</span>':'')+'</td>':'')+'</tr></tfoot></table>'+
  '<p class="result-note">'+(r.rows.length===1?'Выбран один номинал: пирамиду сформировать нельзя, но сумма точная.':r.strict!==false?'Количество фишек строго уменьшается с ростом номинала.':'Использована мягкая пирамида: соседние номиналы могут иметь одинаковое количество.')+' Расчёт одинаков для каждого игрока.'+(reserve?' Остаток указан до использования '+reserve+' резервных стеков.':'')+'</p>'+
  (allKnown?'':'<p class="inventory-alert">Запас некоторых выбранных номиналов не задан. Проверь их количество перед раздачей.</p>')+
  '<button class="copy" type="button" id="copy">Скопировать раскладку</button>';
  $('copy').addEventListener('click',async()=>{
    const text=['Chip Stack',p+' игроков · Взнос '+money(cents)+' · Банк '+money(cents*p),'На игрока / на всех / остаток:',...r.rows.map(x=>x.denom+' ('+money(x.unitCents)+'): '+x.count+' / '+x.count*p+' / '+(M.parseStock(config.stock[x.denom])===null?'—':M.parseStock(config.stock[x.denom])-x.count*p)+' шт.'),'Итого '+r.chips+' / '+r.chips*p+' фишек',...(reserve?['Резерв: '+reserve+' стеков ('+r.chips*reserve+' фишек)']:[])].join('\n');
    try{await navigator.clipboard.writeText(text);$('copy').textContent='✓ Скопировано'}catch{
      const el=document.createElement('textarea');el.value=text;el.style.position='fixed';el.style.opacity='0';document.body.append(el);el.select();const copied=document.execCommand('copy');el.remove();$('copy').textContent=copied?'✓ Скопировано':'Не удалось скопировать';
    }
  });
}
$('output').addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');if(!b)return;
  const a=actions[Number(b.dataset.action)];if(!a)return;
  if(a.rate!=null)config.rate=a.rate;
  if(a.remove!=null)config.denoms=config.denoms.filter(d=>d!==a.remove);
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
setInputs();calc();
