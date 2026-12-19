'use strict';
const M=window.PokerMath, $=id=>document.getElementById(id);
const colors={5:'#d8d7cc',10:'#b8484c',15:'#477fb4',20:'#3f996e',25:'#8e66af',50:'#c4903a',100:'#343838'};
const defaults={players:'5',buyin:'20',rate:5,denoms:[5,10,20,25]};
const storeKey='chip-stack-settings-v1';
let config={...defaults,denoms:[...defaults.denoms]};
try{
  const saved=JSON.parse(localStorage.getItem(storeKey));
  if(saved && typeof saved==='object'){
    const d=Array.isArray(saved.denoms)?saved.denoms.filter(v=>M.DENOMINATIONS.includes(v)):defaults.denoms;
    config={players:String(saved.players??defaults.players),buyin:String(saved.buyin??defaults.buyin),rate:M.RATES.includes(saved.rate)?saved.rate:defaults.rate,denoms:d};
  }
}catch{}
const money=c=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100)+' ₾';
const number=n=>new Intl.NumberFormat('ru-RU').format(n);
function chipHTML(d){return '<span class="chip" style="--chip-color:'+colors[d]+';--chip-text:'+(d===5?'#1a2824':'#fff')+'">'+d+'</span>'}
function save(){try{localStorage.setItem(storeKey,JSON.stringify(config))}catch{}}
function setInputs(){$('players').value=config.players;$('buyin').value=config.buyin;$('rate').value=String(config.rate);renderChips()}
function renderChips(){
  $('denoms').innerHTML=M.DENOMINATIONS.map(d=>'<button type="button" class="chip-select" data-denom="'+d+'" aria-label="Номинал '+d+'" aria-pressed="'+config.denoms.includes(d)+'">'+chipHTML(d)+'<span class="checkmark" aria-hidden="true">'+(config.denoms.includes(d)?'✓':'—')+'</span></button>').join('');
}
$('denoms').addEventListener('click',e=>{
  const btn=e.target.closest('button[data-denom]');if(!btn)return;
  const d=Number(btn.dataset.denom);
  config.denoms=config.denoms.includes(d)?config.denoms.filter(x=>x!==d):[...config.denoms,d].sort((a,b)=>a-b);
  renderChips();calc();$('denoms').querySelector('[data-denom="'+d+'"]').focus();
});
function status(ok,msg){$('status').textContent=msg;$('status').classList.toggle('bad',!ok)}
function error(title,message,options=[]){
  status(false,'Нужна корректировка');
  $('stack').textContent='—';$('chips-total').textContent='—';
  $('output').innerHTML='<div class="error"><strong>'+title+'</strong><p>'+message+'</p></div>'+
    options.map(o=>'<button type="button" class="suggest" data-rate="'+o.rate+'">Использовать '+o.rate+' '+(o.rate===100?'тетри':'тетри')+' · '+o.chips+' фишек на игрока</button>').join('');
}
function calc(){
  save();
  const p=Number(config.players), cents=M.parseMoney(config.buyin), rate=config.rate;
  $('rate-help').textContent='Номинал 5 = '+money(5*rate)+', номинал 100 = '+money(100*rate)+'. Изменяй цену единицы, если фишек получается слишком много или мало.';
  const playerValid=Number.isInteger(p)&&p>=1&&p<=30;
  $('bank').textContent=playerValid&&cents?money(cents*p):'—';
  $('minus').disabled=!playerValid||p<=1;$('plus').disabled=!playerValid||p>=30;
  if(!playerValid)return error('Проверь число игроков','Введи целое число от 1 до 30.');
  if(!cents)return error('Проверь взнос','Введи сумму от 0,01 до 5 000 лари, не более двух десятичных знаков.');
  if(!config.denoms.length)return error('Выбери номиналы','Выбери хотя бы один номинал фишек.');
  const r=M.solve(config.denoms,cents,rate);
  if(!r.ok){
    const alternatives=M.alternatives(config.denoms,cents,rate).slice(0,3);
    const detail=r.reason==='minimum'?'Для строгой пирамиды с этими номиналами нужно минимум '+money(r.minimum)+' на игрока. Уменьши цену единицы или набор номиналов.':'Невозможно набрать точную сумму со строгим уменьшением количества фишек. Измени цену единицы, взнос или номиналы.';
    return error('Нет точного распределения',detail,alternatives);
  }
  status(true,'✓ Сумма точная');$('stack').textContent=money(r.total);$('chips-total').textContent=number(r.chips*p);
  const max=r.rows[0].count;
  $('output').innerHTML='<table class="result-table"><thead><tr><th>Фишка</th><th>На игрока</th><th>Сумма</th><th>На всех</th></tr></thead><tbody>'+
  r.rows.map(row=>'<tr><td><div class="denom-cell">'+chipHTML(row.denom)+'<span class="denom-value">'+money(row.unitCents)+'</span></div></td><td><strong>'+number(row.count)+' шт.</strong><div class="bar"><div class="bar-fill" style="width:'+row.count/max*100+'%;--chip-color:'+colors[row.denom]+'"></div></div></td><td>'+money(row.subtotalCents)+'</td><td>'+number(row.count*p)+'</td></tr>').join('')+
  '</tbody><tfoot><tr><td>Итого</td><td>'+number(r.chips)+' шт.</td><td>'+money(r.total)+'</td><td>'+number(r.chips*p)+'</td></tr></tfoot></table>'+
  '<p class="result-note">'+(r.rows.length>1?'Количество фишек строго уменьшается с ростом номинала.':'Выбран один номинал: пирамиду сформировать нельзя, но сумма точная.')+' Расчёт одинаков для каждого игрока.</p><button class="copy" type="button" id="copy">Скопировать раскладку</button>';
  $('copy').addEventListener('click',async()=>{
    const text=['Chip Stack',p+' игроков · Взнос '+money(cents)+' · Банк '+money(cents*p),'На игрока / на всех:',...r.rows.map(x=>x.denom+' ('+money(x.unitCents)+'): '+x.count+' / '+x.count*p+' шт.'),'Итого '+r.chips+' / '+r.chips*p+' фишек'].join('\n');
    try{await navigator.clipboard.writeText(text);$('copy').textContent='✓ Скопировано'}catch{
      const el=document.createElement('textarea');el.value=text;el.style.position='fixed';el.style.opacity='0';document.body.append(el);el.select();const copied=document.execCommand('copy');el.remove();$('copy').textContent=copied?'✓ Скопировано':'Не удалось скопировать';
    }
  });
}
$('output').addEventListener('click',e=>{const b=e.target.closest('[data-rate]');if(b){config.rate=Number(b.dataset.rate);$('rate').value=String(config.rate);calc()}});
$('players').addEventListener('input',()=>{config.players=$('players').value;calc()});
$('buyin').addEventListener('input',()=>{config.buyin=$('buyin').value;calc()});
$('rate').addEventListener('change',()=>{config.rate=Number($('rate').value);calc()});
for(const [id,delta] of [['minus',-1],['plus',1]])$(id).addEventListener('click',()=>{config.players=String(Math.min(30,Math.max(1,(Number(config.players)||1)+delta)));$('players').value=config.players;calc()});
$('reset').addEventListener('click',()=>{config={...defaults,denoms:[...defaults.denoms]};setInputs();calc()});
let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e});
$('install').addEventListener('click',async()=>{if(deferredInstall){await deferredInstall.prompt();deferredInstall=null}else $('install-dialog').showModal()});
setInputs();calc();
