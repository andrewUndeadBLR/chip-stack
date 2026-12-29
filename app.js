'use strict';
const M=window.PokerMath, $=id=>document.getElementById(id);
const colors={1:'#73818d',500:'#6555bc',1000:'#a97127',5000:'#b34581',10000:'#168c9a',5:'#d8d7cc',10:'#b8484c',15:'#477fb4',20:'#3f996e',25:'#8e66af',50:'#c4903a',100:'#343838'};
// Preserve the denomination's colored rim; use a darker center when white digits need more contrast.
const chipFaces={1:'#56616b',15:'#365e86',20:'#2e7454',25:'#6e4e89',1000:'#86591f',10000:'#116b76'};
const defaults={players:'7',buyin:'20',denoms:[5,10,20,25],stock:{}};
const storeKey='chip-stack-settings-v1';
let config={...defaults,denoms:[...defaults.denoms],stock:{}};
let actions=[];
let currentBase=null,rebuyPreview=null;
const ledgerKey='chip-stack-rebuys-v1';
let ledger={key:null,entries:[]};
try{
 const savedLedger=JSON.parse(localStorage.getItem(ledgerKey));
 if(savedLedger&&typeof savedLedger.key==='string'&&Array.isArray(savedLedger.entries)){
   const entries=savedLedger.entries.filter(e=>Number.isSafeInteger(e?.amount)&&e.amount>0&&e.amount<=500000&&Array.isArray(e.rows)&&e.rows.length>0&&e.rows.every(r=>M.DENOMINATIONS.includes(r.denom)&&Number.isSafeInteger(r.count)&&r.count>0));
   ledger={key:savedLedger.key,entries};
 }
}catch{}
function saveLedger(){
 if(playing){writeGame();return}
 try{localStorage.setItem(ledgerKey,JSON.stringify(ledger))}catch{storageWarning()}
}

try{
  const saved=JSON.parse(localStorage.getItem(storeKey));
  if(saved && typeof saved==='object'){
    const d=Array.isArray(saved.denoms)?saved.denoms.filter(v=>M.DENOMINATIONS.includes(v)):defaults.denoms;
    const stock={};for(const v of M.DENOMINATIONS)if(saved.stock?.[v]!=null)stock[v]=String(saved.stock[v]);
    config={target:typeof saved.target==="string"?saved.target:"",targetCents:Number.isSafeInteger(saved.targetCents)&&saved.targetCents>0&&saved.targetCents<=500000?saved.targetCents:null,names:Object.fromEntries(Object.entries(saved.names||{}).filter(([k,v])=>/^[1-9]\d?$/.test(k)&&+k<=30&&typeof v==='string'&&v.length<=30)),players:String(saved.players??defaults.players),buyin:String(saved.buyin??defaults.buyin),denoms:d,stock,overrides:Object.fromEntries(Object.entries(saved.overrides||{}).filter(([k,v])=>/^[1-9]\d?$/.test(k)&&+k<=30&&typeof v==="string"))};
  }
}catch{}
const currencyFormats=[0,2].map(minimumFractionDigits=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits,maximumFractionDigits:3}));
const money=c=>currencyFormats[c%100?1:0].format(c/100)+'\u00a0₾';
const rateMoney=c=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:6}).format(c/100)+'\u00a0₾';
const activeStock=()=>Object.fromEntries(config.denoms.map(d=>[d,config.stock[d]]));
const number=new Intl.NumberFormat('ru-RU').format;
function chipHTML(d){return '<span class="chip'+(d>=10000?' chip-five':d>=1000?' chip-four':'')+'" style="--chip-color:'+colors[d]+';--chip-face:'+(chipFaces[d]||colors[d])+';--chip-text:'+(d===5||d===50?'#101a16':'#fff')+'">'+d+'</span>'}
function save(){try{localStorage.setItem(storeKey,JSON.stringify(config))}catch{storageWarning()}}
function formatStackField(input){
 const n=M.parseNominal(input.value);
 if(n!==null)input.value=number(n);
}
for(const id of ['nominal-stack','buy-stack']){
 const field=$(id);
 field.addEventListener('focus',()=>{
   if(field.readOnly)return;
   const n=M.parseNominal(field.value);
   if(n!==null)field.value=String(n);
   field.select();
 });
 field.addEventListener('blur',()=>formatStackField(field));
}
$('nominal-stack').oninput=e=>{
 if(playing)return;
 config.target=e.target.value.trim();
 const standard=M.parseMoney(config.buyin);
 // Editing a different buy-in group anchors the rate to that group's amount.
 if(selectedBuyin&&selectedBuyin!==standard)config.targetCents=selectedBuyin;
 else delete config.targetCents;
 if(!config.target)delete config.targetCents;
 calc(true,true);
};
$('nominal-stack').addEventListener('blur',()=>{
 if(!playing&&!config.target&&currentBase)renderStackValue(currentBase.bundles?.find(g=>g.cents===selectedBuyin)?.nominal??currentBase.nominal);
});
$('stack-auto').onclick=()=>{
 if(playing)return;
 config.target='';delete config.targetCents;calc();
};
function renderStackValue(nominal,preserve=false){
 const input=$('nominal-stack');
 input.readOnly=playing;
 input.setAttribute('aria-invalid',String(!playing&&nominal==null&&!!config.target));
 if(!preserve)input.value=nominal==null?(playing?'':config.target||''):number(nominal);
 $('stack-auto').hidden=playing||!config.target;
}
function panelHasPreference(){try{return localStorage.getItem('chip-stack-panel-extra-denoms')!==null}catch{return false}}
function setInputs(){if(!playing&&selectedBuyin===null&&config.targetCents)selectedBuyin=config.targetCents;$('players').value=config.players;$('buyin').value=config.buyin;renderChips();renderStock();if(!panelHasPreference())$('extra-denoms').open=config.denoms.some(d=>M.EXTRA_DENOMINATIONS.includes(d))}
function renderChips(){
  const buttons=denoms=>denoms.map(d=>'<button type="button" class="chip-select" data-denom="'+d+'" aria-label="Номинал '+d+'" aria-pressed="'+config.denoms.includes(d)+'">'+chipHTML(d)+'<span class="checkmark" aria-hidden="true">'+(config.denoms.includes(d)?'✓':'—')+'</span></button>').join('');
  $('main-denoms').innerHTML=buttons(M.BASIC_DENOMINATIONS);
  $('extra-chips').innerHTML=buttons(M.EXTRA_DENOMINATIONS);
  const selected=M.EXTRA_DENOMINATIONS.filter(d=>config.denoms.includes(d)).length;
  $('extra-summary').textContent=selected?'Выбрано: '+selected:'';
}
function renderStock(){
  $('inventory-fields').innerHTML=config.denoms.map(d=>'<div class="stock-field" data-stock-field="'+d+'"><label for="stock-'+d+'">'+chipHTML(d)+'</label><input id="stock-'+d+'" aria-label="Запас фишек '+d+'" data-stock="'+d+'" type="text" maxlength="5" inputmode="numeric" placeholder="—" autocomplete="off"><span class="stock-unit">шт.</span></div>').join('');
  for(const d of config.denoms)$('stock-'+d).value=config.stock[d]??'';
  syncStock();
}
function syncStock(){
  for(const d of M.DENOMINATIONS){
    const box=$('inventory-fields').querySelector('[data-stock-field="'+d+'"]');
    if(!box)continue;
    box.classList.toggle('unselected',!config.denoms.includes(d));
    const qty=M.parseStock(config.stock[d]);
    const field=$('stock-'+d);if(field)field.setAttribute('aria-invalid',String(Number.isNaN(qty)));
    box.classList.toggle('invalid',config.denoms.includes(d)&&Number.isNaN(qty));
  }
}
$('inventory-fields').addEventListener('input',e=>{
  const field=e.target.closest('[data-stock]');if(!field)return;
  config.stock[Number(field.dataset.stock)]=field.value;syncStock();calc(false,true);
});
$('denoms').addEventListener('click',e=>{
  const btn=e.target.closest('button[data-denom]');if(!btn)return;
  const d=Number(btn.dataset.denom);
  config.denoms=config.denoms.includes(d)?config.denoms.filter(x=>x!==d):[...config.denoms,d].sort((a,b)=>a-b);
  renderChips();renderStock();calc();$('denoms').querySelector('[data-denom="'+d+'"]').focus();
});
// Saved sets are snapshots, independent of the active game's stock.
(()=>{
 const key='chip-stack-kits-v1',dialog=$('kits'),editor=$('kit-editor'),name=$('kit-name'),note=$('kit-note'),editorNote=$('kit-editor-note');
 let renaming=null,savedTimer;
 const read=()=>JSON.parse(localStorage.getItem(key)||'[]').filter(k=>
   typeof k?.name==='string'&&Array.isArray(k.denoms)&&k.denoms.length&&k.stock&&
   k.denoms.every(d=>M.DENOMINATIONS.includes(d)&&!Number.isNaN(M.parseStock(k.stock[d]))));
 const write=kits=>{localStorage.setItem(key,JSON.stringify(kits));displayKit()};
 const unavailable=target=>target.textContent='Не удалось открыть или сохранить наборы. Проверь хранилище браузера.';
 const sameName=(a,b)=>a.toLowerCase()===b.toLowerCase();
 function edit(kit=null){
   if(playing)return;
   renaming=kit?.name??null;
   $('kit-saved').textContent='';clearTimeout(savedTimer);
   $('kit-editor-title').textContent=kit?'Переименовать набор':'Сохранить набор';
   name.value=kit?.name??'';editorNote.textContent='';editor.showModal();
 }
 function draw(){
   const list=$('kit-list');list.replaceChildren();
   try{
     for(const kit of read()){
       const item=document.createElement('div'),title=document.createElement('strong'),info=document.createElement('p');
       const load=document.createElement('button'),rename=document.createElement('button'),del=document.createElement('button'),actions=document.createElement('div');
       item.className='kit-item';title.textContent=kit.name;
       info.textContent=kit.denoms.map(d=>number(d)+' × '+(M.parseStock(kit.stock[d])??'—')).join(' · ');
       actions.className='kit-actions';load.className='scan-action';rename.className=del.className='quiet';
       load.textContent='Загрузить';rename.textContent='Переименовать';del.textContent='Удалить';
       load.onclick=()=>{
         if(playing)return;
         config.denoms=[...kit.denoms];config.stock={...kit.stock};
         setInputs();calc();dialog.close();
       };
       rename.onclick=()=>edit(kit);
       del.onclick=()=>{
         if(!confirm('Удалить набор «'+kit.name+'»? Текущие запасы останутся.'))return;
         try{
           write(read().filter(k=>k.name!==kit.name));
           note.textContent='Набор удалён.';draw();
         }catch{unavailable(note)}
       };
       actions.append(load,rename,del);item.append(title,info,actions);list.append(item);
     }
     if(!list.children.length)list.textContent='Сохранённых наборов пока нет.';
   }catch{unavailable(note)}
 }
 $('kits-open').onclick=()=>{if(playing)return;note.textContent='';draw();dialog.showModal()};
 $('kits-close').onclick=()=>dialog.close();
 $('kit-save-open').onclick=()=>edit();
 $('kit-editor-close').onclick=()=>editor.close();
 $('kit-save').onsubmit=e=>{
   e.preventDefault();
   if(playing)return;
   const label=name.value.trim();
   if(!label||label.length>40){editorNote.textContent='Введи название набора.';return}
   try{
     const kits=read();
     if(renaming!==null){
       const index=kits.findIndex(k=>k.name===renaming);
       if(index<0){editorNote.textContent='Набор больше не найден.';return}
       if(kits.some((k,i)=>i!==index&&sameName(k.name,label))){editorNote.textContent='Набор с таким названием уже существует.';return}
       kits[index]={...kits[index],name:label};
       write(kits);editor.close();note.textContent='Набор переименован.';draw();
       return;
     }
     if(!config.denoms.length||!M.stockLimits(activeStock(),1)){editorNote.textContent='Выбери номиналы и проверь запасы.';return}
     const index=kits.findIndex(k=>sameName(k.name,label));
     if(index>=0&&!confirm('Обновить запасы и номиналы набора «'+kits[index].name+'»?'))return;
     kits[index<0?kits.length:index]={name:label,denoms:[...config.denoms],stock:activeStock()};
     write(kits);editor.close();$('kit-saved').textContent='Набор сохранён.';
     savedTimer=setTimeout(()=>{$('kit-saved').textContent=''},4000);
   }catch{unavailable(editorNote)}
 };
})();
function displayKit(){
  const label=$('kit-active');
  label.textContent='';
  try{
    const match=JSON.parse(localStorage.getItem('chip-stack-kits-v1')||'[]').find(k=>
      k.denoms.length===config.denoms.length&&config.denoms.every(d=>k.denoms.includes(d)&&M.parseStock(k.stock[d])===M.parseStock(config.stock[d])));
    if(match)label.textContent=match.name;
  }catch{}
}
function status(ok,msg){$('status').textContent=ok?'':msg;$('status').classList.toggle('bad',!ok)}
function error(title,message,options=[]){
  $('blinds').textContent='';status(false,'Нужна корректировка');
  renderStackValue(null,document.activeElement===$('nominal-stack'));currentBase=null;renderRebuy();
  actions=options;
  $('output').innerHTML='<div class="error"><strong>'+title+'</strong><p>'+message+'</p></div>'+
    options.map((o,i)=>'<button type="button" class="suggest" data-action="'+i+'">'+o.label+'</button>').join('');
}
let selectedBuyin=null;
function seatBuyins(p,cents){
  const overrides=config.overrides??{};
  const list=$('entry-fields');
  if(list.childElementCount!==p){
    list.replaceChildren();
    for(let i=1;i<=p;i++){
      const label=document.createElement('div');
      label.innerHTML='<span class="money-input"><input id="name-'+i+'" data-name="'+i+'" placeholder="Игрок '+i+'" aria-label="Имя игрока '+i+'" maxlength="30" autocomplete="off"></span><span class="money-input"><input id="entry-'+i+'" data-entry="'+i+'" inputmode="decimal" autocomplete="off" aria-label="Взнос игрока '+i+'"><span>₾</span></span>';
      list.append(label);
    }
  }
  for(const field of list.querySelectorAll('[data-name]')){
    const name=config.names?.[field.dataset.name]??'';
    if(field.value!==name)field.value=name;
  }
  let custom=0;
  const amounts=Array.from(list.querySelectorAll('[data-entry]'),field=>{
    const raw=String(overrides[field.dataset.entry]??'');
    if(field.value!==raw)field.value=raw;
    field.placeholder=config.buyin||'—';
    field.classList.toggle("personal",!!raw.trim()&&M.parseMoney(raw)!==cents);
    if(raw.trim())custom++;
    const value=raw.trim()?M.parseMoney(raw):cents;
    field.setAttribute('aria-invalid',String(!value));
    return value;
  });

  $('entry-clear').hidden=!custom;
  return amounts;
}
$('entry-fields').oninput=e=>{
  if(playing)return;
  const seat=e.target.dataset.name;
  if(seat){
    config.names??={};
    if(e.target.value.trim())config.names[seat]=e.target.value;
    else delete config.names[seat];
    save();
    if(currentBase?.bundles||currentBase?.groups?.some(g=>g.ids))renderDistribution();
    return;
  }
  const id=e.target.dataset.entry;if(!id)return;
  config.overrides??={};
  if(e.target.value.trim())config.overrides[id]=e.target.value;
  else delete config.overrides[id];
  calc(false,true);
};
$('entry-clear').onclick=()=>{delete config.overrides;calc()};
const solutions=new Map();
let task=0,delay,worker;
function cacheResult(key,result){
  if(solutions.size>=12)solutions.delete(solutions.keys().next().value);
  solutions.set(key,result);
}
function queueOpening(key,job,preserveStack,token){
  currentBase=null;
  $('start').disabled=true;
  $('blinds').textContent='';
  $('output').textContent='Подбираем фишки…';
  status(true,'');
  delay=setTimeout(()=>{
    const done=result=>{
      if(task!==token||playing)return;
      if(result)cacheResult(key,result);
      calc(preserveStack&&document.activeElement===$('nominal-stack'));
    };
    try{
      const script=Array.from(document.scripts).find(el=>el.textContent.includes('const BASIC_DENOMINATIONS ='));
      const url=URL.createObjectURL(new Blob([script.textContent,'\nself.onmessage=({data})=>self.postMessage(self.PokerMath[data.method](...data.args));'],{type:'text/javascript'}));
      try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
      worker.onmessage=e=>done(e.data);
      worker.onerror=e=>{e.preventDefault();done()};
      worker.postMessage(job);
    }catch{done()}
  },180);
}
function calc(preserveStack=false,delayed=false){
  if(playing)return;
  task++;clearTimeout(delay);worker?.terminate();worker=null;
  displayKit();
  actions=[];$('bundle-list').hidden=true;
  const p=Number(config.players), cents=M.parseMoney(config.buyin);
  const playerValid=Number.isInteger(p)&&p>=1&&p<=30;
  if(playerValid&&document.activeElement!==$('players'))trimSeats(p);
  save();
  const amounts=playerValid?seatBuyins(p,cents):[];
  const bad=amounts.findIndex(v=>!v);
  $('bank').textContent=playerValid&&cents&&bad===-1?money(amounts.reduce((s,x)=>s+x,0)):'—';
  $('minus').disabled=!playerValid||p<=1;$('plus').disabled=!playerValid||p>=30;
  if(!playerValid)return error('Проверь число игроков','Введи целое число от 1 до 30.');
  if(!cents)return error('Проверь взнос','Введи сумму от 0,01 до 5 000 лари, не более двух десятичных знаков.');
  $('personal-summary').textContent=amounts.some(v=>v!==cents)?'Разные взносы':'';
  if(bad>=0)$('custom-entries').open=true;
  if(bad>=0)return error('Игрок '+(bad+1)+' · проверь взнос','Введи от 0,01 до 5 000 ₾ или очисти поле для стандартного взноса.');
  if(!config.denoms.length)return error('Выбери номиналы','Выбери хотя бы один номинал фишек.');
  const limits=M.stockLimits(activeStock(),p);
  if(!limits)document.querySelector('.inventory').open=true;
  if(!limits)return error('Проверь запасы','Укажи целое число от 0 до 99 999 или оставь поле пустым.');
  const specified=config.denoms.some(d=>limits[d]!=null);
  const target=M.parseNominal(config.target||'');
  const anchor=config.targetCents||cents;
  const fixed=config.target?anchor/target:null;
  if(config.target&&target===null)
    return error('Проверь стек','Введи целый номинал больше нуля или верни автоматический стек.');
  const capacity=fixed!==null?M.manualStackStock(config.denoms,activeStock(),amounts,anchor,target):null;
  const stockDetail=capacity?.available!=null&&capacity.required!=null?
    'Необходимо '+number(capacity.required)+', доступно '+number(capacity.available)+'. ':'';
  const maxDetail=capacity?.maxNominal!=null?
    'Максимальный номинал стека'+(amounts.some(x=>x!==anchor)?' при взносе '+money(anchor):'')+
    ' — '+number(capacity.maxNominal)+' без резерва (по общему запасу). ':'';
  const suggestion=()=>{
    const candidate=M.nearestStack(config.denoms,amounts,cents,activeStock(),anchor,target);
    return candidate?[{target:candidate.nominal,anchor,label:(candidate.nearest?'Ближайший доступный стек':'Доступный стек')+' · '+number(candidate.nominal)+' — применить'}]:[];
  };
  const impossible=(r)=>error('Стек недоступен',stockDetail+
    'Не удалось собрать точные стеки из выбранных номиналов и запасов.'+
    (capacity?.available==null?' Указаны не все запасы.':'')+' Измени стек, набор или верни автоматический стек.'+(r?.limited?' Поиск сложной раскладки достиг лимита.':''),suggestion());
  if(fixed!==null){
    if(capacity?.required===null)return error('Стек недоступен','При таком курсе не все взносы переводятся в целые номиналы стеков. Измени стек или индивидуальные взносы.',suggestion());
    if(capacity?.insufficient)return error('Не хватает фишек',stockDetail+maxDetail+'Увеличь запас фишек или уменьши стек.',suggestion());
  }
  const fractional=fixed!==null&&config.denoms.some(d=>anchor*d%target!==0);
  const job={method:fractional?'fractionalOpening':'adaptiveOpening',
    args:[config.denoms,amounts,cents,activeStock(),...(fractional?[anchor,target]:[fixed])]};
  const key=JSON.stringify(job);
  let r=solutions.get(key);
  if(!r){
    if(delayed)return queueOpening(key,job,preserveStack,task);
    r=fractional?M.fractionalOpening(config.denoms,amounts,cents,activeStock(),anchor,target):M.adaptiveOpening(config.denoms,amounts,cents,activeStock(),fixed);
    cacheResult(key,r);
  }
  const individual=amounts.some(x=>x!==cents);
  if(individual){

    if(!r.ok&&fixed!==null)return impossible(r);
    if(!r.ok)return error('Нет общей раскладки','Не удалось подобрать единый курс и точные стеки. Проверь взносы, номиналы и запас фишек.');
    status(true,'✓ Суммы точные');
    currentBase={...r,p,cents,buyins:amounts,nominal:r.bundles[0].nominal,key:JSON.stringify([p,cents,r.rate,amounts,r.rows])};
    renderDistribution(preserveStack);renderRebuy();return;
  }

  if(!r.ok&&fixed!==null)return impossible(r);
  if(!r.ok){
    const suggestions=[];
    // Offer omitting a single denomination only if it really solves the problem.
    if(config.denoms.length>1){
      const removals=config.denoms.map(d=>({d,result:M.autoStack(config.denoms.filter(x=>x!==d),cents,limits,true)})).filter(o=>o.result.ok).sort((a,b)=>Math.abs(a.result.chips-45)-Math.abs(b.result.chips-45));
      for(const o of removals.slice(0,2))suggestions.push({remove:o.d,label:'Исключить номинал '+o.d+' · '+o.result.chips+' фишек на игрока'});
    }
    // If several denominations have run out, offer a valid subset in one step.
    if(config.denoms.length>1&&!suggestions.some(o=>o.remove!=null)){
      const usable=config.denoms.filter(d=>limits[d]!==0);
      if(usable.length>0&&usable.length<config.denoms.length){
        const candidate=M.autoStack(usable,cents,limits,true);
        if(candidate.ok)suggestions.push({denoms:usable,label:'Использовать доступные номиналы: '+usable.join(', ')+' · '+candidate.chips+' фишек на игрока'});
      }
    }
    const detail=specified?'Не удалось подобрать раздачу на точную сумму из имеющихся запасов. Проверь запасы или измени набор номиналов.':'Для этой суммы не нашлось точного распределения. Измени набор номиналов или взнос.';
    return error('Нет точного распределения',detail,suggestions);
  }
  status(true,'✓ Сумма точная');
  const nominal=M.nominalTotal(r.rows);
  currentBase={p,cents,ratio:r.ratio,rate:r.rate,rows:r.rows,groups:r.groups,nominal,chips:r.chips,strict:r.strict,pyramid:r.pyramid,blindPlan:r.blindPlan,key:JSON.stringify([p,cents,r.rate,r.groups||r.rows.map(row=>[row.denom,row.count])])};
  renderDistribution(preserveStack);
  renderRebuy();
}
function countHTML(row,max,amount){
  return '<strong class="quantity">'+number(row.count)+'</strong><div class="bar" aria-hidden="true"><div class="bar-fill" style="width:'+row.count/max*100+'%;--chip-color:'+(row.denom===100?'#929b99':colors[row.denom])+'"></div></div>'+(amount?'<span class="cell-money">'+money(row.subtotalCents)+'</span>':'');
}
function blindLabel(hint,playing,group){
  return hint?(playing?'Стартовые блайнды ':'Рекомендуемые блайнды ')+number(hint.small)+' / '+number(hint.big)+' · '+Number(hint.depth.toFixed(1)).toLocaleString('ru-RU')+' BB'+(group?' · по меньшему стеку':''):'';
}
function renderDistribution(preserveStack=false){
  if(!currentBase)return;
  renderDistributionRows(preserveStack);
  const output=$('output'),table=output.querySelector('table');
  if(!table)return;
  if(currentBase.rows.every(r=>M.parseStock(config.stock[r.denom])===null)){
    for(const tr of table.rows)tr.lastElementChild.remove();
    table.classList.remove('with-stock');
    table.classList.add('no-stock');
    output.querySelectorAll('.result-note').forEach(n=>{if(n.textContent.startsWith('Остаток'))n.remove()});
  }
  const unused=Array.from(table.tBodies[0].rows).filter((tr,i)=>{
    const r=currentBase.rows[i];return (r.issued??r.count)===0&&!tr.querySelector('.negative');
  });
  if(unused.length){
    const button=document.createElement('button');
    button.type='button';button.className='quiet';
    function toggle(open){
      unused.forEach(tr=>tr.hidden=!open);
      button.setAttribute('aria-expanded',String(open));
      button.textContent=open?'Скрыть неиспользованные':'Не использованы · '+unused.length+' ▾';
    }
    toggle(false);button.onclick=()=>toggle(unused[0].hidden);(table.parentElement?.classList?.contains('table-scroll')?table.parentElement:table).after(button);
  }
  if(ledgerEntries().some(e=>e.exchanged))output.insertAdjacentHTML('afterbegin','<p class="inventory-alert">После размена остатки по номиналам приблизительные.</p>');
}
function renderDistributionRows(preserveStack=false){
  const b=currentBase;if(!b)return;
  const {p,rows}=b;
  const group=b.bundles?.find(g=>g.cents===selectedBuyin)||b.bundles?.[0];
  const {cents,chips}=group||b;
  const menu=$('bundle-list');menu.hidden=!group;
  selectedBuyin=group?.cents??null;
  renderStackValue(group?.nominal??b.nominal,preserveStack);
  if(group){
    const labels=playing?seats():M.labelSeats(Array.from({length:p},(_,i)=>({id:i+1,name:config.names?.[i+1]?.trim()||'Игрок '+(i+1)})));
    menu.innerHTML='<div class="bundle-picks">'+b.bundles.map(g=>'<button type="button" aria-pressed="'+(g===group)+'" data-bundle="'+g.cents+'">'+money(g.cents)+' · '+g.ids.length+' чел.</button>').join('')+'</div><p class="small muted">'+group.ids.map(i=>titleOf(labels[i-1])).join(', ')+'</p>';
  }
  const entries=ledgerEntries(),limits=M.remainingStock(activeStock(),rows,p,entries)||{};
  const allKnown=rows.every(row=>limits[row.denom]!=null);
  const remainingTotal=allKnown?number(rows.reduce((sum,row)=>sum+limits[row.denom],0)):"—";
  const negative=rows.some(row=>limits[row.denom]<0);
  const hint=b.blindPlan??M.blinds(b);
  $('blinds').textContent=blindLabel(hint,playing,!!group);
  const variants=group?.variants?.length>1?group.variants:b.groups?.length>2?b.groups:null;
  if(variants){
    const labels=playing?seats():M.labelSeats(Array.from({length:p},(_,i)=>({id:i+1,name:config.names?.[i+1]?.trim()||'Игрок '+(i+1)})));
    $('output').innerHTML='<p class="result-note">Точные стеки с разным составом фишек. Раздай по группам:</p>'+
      variants.map((v,i)=>'<div class="deal-variant"><strong>'+v.ids.map(id=>titleOf(labels[id-1])).join(', ')+'</strong><span class="muted small">'+number(v.chips)+' шт. на человека · '+money(cents)+'</span><div class="variant-chips">'+v.rows.filter(r=>r.count).map(r=>'<span>'+chipHTML(r.denom)+' × '+number(r.count)+'</span>').join('')+'</div></div>').join('')+
      '<div class="table-scroll" role="region" aria-label="Распределение фишек" tabindex="0"><table class="result-table distribution-table"><thead><tr><th>Фишка</th><th>На всех</th><th>Остаток</th></tr></thead><tbody>'+
      rows.map(r=>'<tr><td>'+chipHTML(r.denom)+'</td><td>'+number(r.issued)+'</td><td class="stock-remaining">'+(limits[r.denom]==null?'—':number(limits[r.denom]))+'</td></tr>').join('')+'</tbody></table></div>';
    return;
  }
  if(b.groups){
    const [a,z]=b.groups;
    const qty=n=>n?number(n):'0';
    $('output').innerHTML='<p class="result-note">Одинаковых стеков не хватает. Раздай по столбцам А и Б. Каждый получит по '+money(cents)+'.</p>'+
      '<div class="table-scroll" role="region" aria-label="Распределение фишек" tabindex="0"><table class="result-table distribution-table split"><thead><tr><th>Фишка</th><th>А<span class="th-unit">'+a.players+' чел.</span></th><th>Б<span class="th-unit">'+z.players+' чел.</span></th><th>На всех</th><th>Остаток</th></tr></thead><tbody>'+
      rows.map((r,i)=>'<tr><td>'+chipHTML(r.denom)+'<span class="denom-value">'+money(r.unitCents)+'</span></td><td>'+qty(a.rows[i].count)+'</td><td>'+qty(z.rows[i].count)+'</td><td class="all-quantity">'+number(r.issued)+'</td><td class="stock-remaining">'+(limits[r.denom]??'—')+'</td></tr>').join('')+
      '</tbody><tfoot><tr><td>Итого</td><td>'+number(a.chips)+'</td><td>'+number(z.chips)+'</td><td>'+number(a.chips*a.players+z.chips*z.players)+'</td><td class="stock-remaining">'+remainingTotal+'</td></tr></tfoot></table></div>'+
      '<p class="result-note">В столбцах А и Б указаны фишки на одного игрока каждой группы.</p>'+
      (a.ids&&z.ids?'<p class="result-note">А: '+a.ids.map(id=>titleOf(playing?seats()[id-1]:{displayName:config.names?.[id]||'Игрок '+id})).join(', ')+' · Б: '+z.ids.map(id=>titleOf(playing?seats()[id-1]:{displayName:config.names?.[id]||'Игрок '+id})).join(', ')+'</p>':'')+
      (entries.length?'<p class="result-note">Остаток учитывает все выдачи.</p>':'');
    return;
  }
  const displayRows=group?.rows||rows;
  const max=Math.max(1,...displayRows.map(r=>r.count));
  const totalChips=rows.reduce((sum,r)=>sum+(r.issued??r.count*p),0);
  $('output').innerHTML='<div class="table-scroll" role="region" aria-label="Распределение фишек" tabindex="0"><table class="result-table distribution-table with-stock"><thead><tr><th scope="col">Фишка</th><th scope="col">На игрока<span class="th-unit">шт. / сумма</span></th><th scope="col">На всех<span class="th-unit">шт.</span></th><th scope="col">Остаток<span class="th-unit">шт.</span></th></tr></thead><tbody>'+
    rows.map((row,i)=>'<tr><td><div class="denom-cell">'+chipHTML(row.denom)+'<span class="denom-value">'+money(row.unitCents)+'</span></div></td>'+
      '<td>'+countHTML(displayRows[i],max,true)+'</td><td class="all-quantity"><strong class="quantity">'+number(row.issued??row.count*p)+'</strong></td>'+
      '<td class="stock-remaining'+(limits[row.denom]<0?' negative':'')+'">'+(limits[row.denom]==null?'—':number(limits[row.denom]))+'</td></tr>').join('')+
    '</tbody><tfoot><tr><td>Итого</td><td><strong class="quantity">'+number(chips)+'</strong><span class="cell-money">'+money(cents)+'</span></td><td class="all-quantity">'+number(totalChips)+'</td><td class="stock-remaining">'+remainingTotal+'</td></tr></tfoot></table></div>'+
    (rows.length===1?'<p class="result-note">Используется один номинал.</p>':'')+
    (entries.length?'<p class="result-note">Остаток учитывает все выдачи.</p>':'')+
    (negative?'<p class="inventory-alert">Запаса недостаточно для уже учтённых выдач. Проверь количество фишек.</p>':'');
}
function ledgerEntries(){
  return currentBase&&ledger.key===currentBase.key?ledger.entries:[];
}
const escapeName=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const seats=()=>M.accounts(currentBase,ledger).people;
const titleOf=p=>escapeName(p.displayName);
const signed=c=>(c>0?'+':'')+money(c);
const optionList=people=>people.map(p=>'<option value="'+p.id+'">'+titleOf(p)+'</option>').join('');
const action=(name,id,label)=>'<button data-seat="'+id+'" data-op="'+name+'">'+label+'</button>';
function redraw(){
 renderDistribution();renderRebuy();
}
function resetFinals(){
 if(!Object.keys(ledger.finals||{}).length)return true;
 if(!confirm('Выдача или возврат фишек изменит баланс. Очистить введённые итоговые стеки?'))return false;
 delete ledger.finals;return true;
}
function resultBreakdown(p,winner=false){
 const rebuys=p.history.filter(e=>e.kind!=='exit').length,extra=p.bought-p.initial;
 const cell=(label,value,id='')=>'<div><span>'+label+'</span><strong'+(id?' id="'+id+'"':'')+'>'+value+'</strong></div>';
 return '<div class="result-breakdown'+(winner?' winner-breakdown':'')+'">'+
   cell('Начальный взнос',money(p.initial))+
   cell('Докупки'+(rebuys?' · '+rebuys:''),money(extra))+
   cell('Всего внесено',money(p.bought))+
   cell('Выплата',p.value==null?'—':money(p.value),winner?'':'result-payout-'+p.id)+'</div>';
}
function isFinished(r=M.settlement(currentBase,ledger)){return r.ok&&(r.completed||!!ledger.endedAt)}
function winnerPanel(id,result){
 const panel=$(id),leaders=result?.ok?result.leaders||[]:[];
 panel.hidden=!leaders.length;
 if(!leaders.length){panel.innerHTML='';return}
 const players=leaders.map(id=>result.people[id-1]),winner=players[0];
 if(players.length>1){
   panel.innerHTML='<strong>'+ (winner.net===0?'Ничья · все без прибыли':'🏆 Победители · '+players.map(titleOf).join(', '))+'</strong><div class="prize '+(winner.net>0?'positive':'')+'">'+signed(winner.net)+'</div>';
   return;
 }
 panel.innerHTML='<strong>🏆 Победитель · '+titleOf(winner)+'</strong><span class="prize-label">'+(winner.net>0?'Чистый выигрыш':'Чистый результат')+'</span><div class="prize '+(winner.net<0?'negative':winner.net>0?'positive':'')+'">'+signed(winner.net)+'</div>'+ (id==='winner-result'?'':resultBreakdown(winner,true));
}
function nextPlayerName(){
 const people=seats(),existing=new Set(people.map(p=>p.name));
 let id=people.length+1;
 while(existing.has('Игрок '+id))id++;
 return 'Игрок '+id;
}
function renderPeople(){
 const people=seats(),active=people.filter(p=>!p.exit);
 $('new-name').placeholder=nextPlayerName();
 const outcome=active.length===1?M.settlement(currentBase,ledger):null;
 winnerPanel('champion',outcome);

 function card(p){
   const exit=p.exit,net=exit?exit.amount-p.bought:0;
   const status=exit?.amount?'Вышел':'Вылетел';
   return `<article class="seat-card ${exit?'inactive':''}">
     <div class="seat-main">
       <div class="who"><button class="person-link" data-op="profile" data-seat="${p.id}" aria-label="История · ${titleOf(p)}">${titleOf(p)}</button>
       ${exit?'':`<button class="pencil" data-seat="${p.id}" data-op="name" aria-label="Изменить имя · ${titleOf(p)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16L16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/></svg></button>`}</div>
       <div class="seat-sum"><strong class="${exit?(net<0?'negative':'positive'):''}">${exit?signed(net):money(p.bought)}</strong></div>
       ${exit?`<div class="badges"><span class="state">${status}</span>${exit?.paid?'<span class="state paid">Выплачено</span>':''}</div>`:''}
     </div>
     ${exit&&!exit.amount?'':exit?'<div class="seat-details">Внесено '+money(p.bought)+' · '+(exit.paid?'Получено':'Стек')+' '+money(exit.amount)+'</div>':''}
     ${exit?'':'<div class="seat-buttons">'+action('rebuy',p.id,'Докупка')+action('exit',p.id,'Выход')+action('bust',p.id,'Вылет')+'</div>'}
   </article>`;
 }
 $('people').innerHTML=active.map(card).join('');
 if(view==='results')renderResults();
}
let editId,cashId,early;
function editPlayer(p,focus){
 editId=p.id;
 $('person-title').textContent=p.displayName;
 $('person-name').value=p.name;
 const result=isFinished()?M.settlement(currentBase,ledger).people[p.id-1]:null;
 $('rename').hidden=!!result;
 $('person-log').innerHTML=(result?resultBreakdown(result,true):'<div class="settle-row">Взнос<strong>'+money(p.initial)+'</strong></div>')+
 p.history.slice().reverse().map(e=>'<div class="settle-row"><span>'+(e.kind==='exit'?(e.amount?'Выход':'Вылет'):'Докупка')+'</span><strong>'+money(e.amount)+'</strong></div>').join('');
 $('person-dialog').showModal();
 if(focus){$('person-name').focus();$('person-name').select()}
}
$('rename').onsubmit=e=>{
 e.preventDefault();
 const id=editId,value=$('person-name').value.trim();
 changeGame(()=>{
   ledger.names??={};ledger.names[id]=value||'Игрок '+id;
   writeGame();$('person-dialog').close();redraw();
 });
};
$('person-back').onclick=()=>$('person-dialog').close();
function openCash(p,isEarly){
 early=isEarly;cashId=p.id;
 $('cash-title').textContent=(early?'Выход · ':'Подсчёт стека · ')+p.displayName;
 $('exit-amount').value='';
 $('busted').hidden=early;
 $('exit-choice').hidden=!early;
 $('cash-fields').innerHTML=currentBase.rows.map(({denom:d})=>'<label>'+chipHTML(d)+'<input class="session-field" aria-label="Фишек '+d+'" inputmode="numeric" placeholder="0" data-return="'+d+'"> шт.</label>').join('');
 const existing=ledger.finals?.[p.id];
 setCashMode(early);
 if(!early&&existing)fillCash(existing);
 $('cash').showModal();
}
function setCashMode(byMoney){
 byMoney=early&&byMoney;
 $('cash-money').hidden=!byMoney;
 $('cash-fields').hidden=byMoney;
 $('by-money').setAttribute('aria-pressed',String(byMoney));
 $('by-chips').setAttribute('aria-pressed',String(!byMoney));
 $('copy-stack').hidden=byMoney||!Object.values(counts).some(x=>Number(x)>0);
 $('cash-note').textContent=early?(byMoney?'Сумма вычитается из банка. Для возврата фишек в запас выбери «Фишками».':'Указанные фишки вернутся в запас.'):'';
 $('cash-note').hidden=!early;
 $('cash-save').textContent=early?(ledger.mode==='net'?'Подтвердить выход':'Выплатить и выйти'):'Сохранить';
 cashPreview();
}
$('by-money').onclick=()=>setCashMode(true);
$('by-chips').onclick=()=>setCashMode(false);
$('exit-amount').oninput=cashPreview;
function availableBank(){
 if(!early){
   const r=M.settlement(currentBase,ledger);
   return Math.max(0,r.gap+(r.people[cashId-1].value||0));
 }
 return M.gameTotals(currentBase,ledger.entries).bank-ledger.entries.reduce((v,e)=>v+(e.kind==='exit'?e.amount:0),0);
}
function fillCash(values){
 for(const field of $('cash-fields').querySelectorAll('input'))field.value=values[field.dataset.return]??'';
 cashPreview();
}
function markCashError(message){
 $('cash-sum').classList.toggle('over',!!message);
 $('exit-amount').setAttribute('aria-invalid',String(!!message&&!$('cash-money').hidden));
 if(message)$('cash-sum').textContent=message;
}
function cashPreview(){
 const max=availableBank();
 if(!$('cash-money').hidden){
   const raw=$('exit-amount').value.trim();
   const amount=M.parseMoney(raw,Number.MAX_SAFE_INTEGER);
   const valid=amount&&amount<=max;
   $('cash-save').disabled=!valid;
   $('cash-sum').textContent=raw&&!amount?'Введи положительную сумму с точностью до тетри.':amount>max?'В игре только '+money(max):amount?'Результат '+signed(amount-seats()[cashId-1].bought):'В игре '+money(max);
   markCashError(amount>max?'Превышение на '+money(amount-max)+'. Доступно '+money(max):raw&&!valid?$('cash-sum').textContent:'');
   return valid?{amount,values:{money:amount},moneyOnly:true}:null;
 }
 const values={};
 for(const field of $('cash-fields').querySelectorAll('input'))values[field.dataset.return]=field.value.trim();
 const result=M.countStack(currentBase,values);
 const exchange=result.ok&&M.needsExchange(currentBase,ledger,cashId,values,early);
 if(exchange)values.exchanged=true;
 const preview=result.ok&&currentBase.ratio&&!early?M.settlement(currentBase,{...ledger,finals:{...ledger.finals,[cashId]:values}}):null;
 const amount=preview?preview.people[cashId-1].value:result.ok&&currentBase.ratio?M.exitAmount(currentBase,ledger.entries,result):result.cents;
 const over=preview?preview.gap<0:amount>max;
 if(result.ok&&early&&currentBase.ratio&&!ledger.entries.some(e=>e.moneyOnly)){
   const issued=M.gameTotals(currentBase,ledger.entries).issued;
   const left=Object.entries(issued).reduce((v,[d,n])=>v+Number(d)*n,0);
   if(result.nominal>left){
     $('cash-sum').textContent='В игре осталось '+number(left)+' ед.';
     markCashError('Стек превышает оставшийся номинал.');$('cash-save').disabled=true;return null;
   }
 }
 $('cash-sum').textContent=result.ok?'Стоимость стека '+money(result.cents)+(early&&amount!==result.cents?' · Выплата '+money(amount):''):'Введи целое неотрицательное количество фишек.';
 markCashError(!result.ok?$('cash-sum').textContent:over?'Превышение на '+money(preview?-preview.gap:amount-max)+'. Доступно '+money(max):'');
 $('cash-save').disabled=!result.ok||!result.chips||over;
 return result.ok&&!over?{values,amount}:null;
}
$('cash-fields').oninput=cashPreview;
$('cash-back').onclick=()=>$('cash').close();
$('copy-stack').onclick=()=>fillCash(counts);
function recordCash(zero,id=cashId,exit=early){
 const data=zero?{values:{},amount:0}:cashPreview();
 if(!data||(!zero&&!data.amount&&!currentBase.ratio))return;
 if(data.values.exchanged&&!ledger.entries.some(e=>e.exchanged)&&(exit||!Object.values(ledger.finals||{}).some(v=>v.exchanged))&&!confirm('Фишек этого номинала больше, чем учтено в раздаче. Был размен? После подтверждения проверим общую стоимость стека.'))return;
 const paid=exit&&data.amount>0&&ledger.mode!=='net';
 changeGame(()=>{
   const p=seats()[id-1];if(!p||p.exit)return;
   if(exit){
     const active=seats().filter(p=>!p.exit);
     const outstanding=M.gameTotals(currentBase,ledger.entries).bank-seats().reduce((sum,p)=>sum+(p.exit?.amount||0),0);
     if(active.length===1&&data.amount!==outstanding){alert('Последний игрок должен получить оставшийся банк: '+money(outstanding)+'.');return}
     if(!resetFinals())return;
     const rows=currentBase.rows.map(({denom})=>({denom,count:Number(data.values[denom]||0)})).filter(r=>r.count);
     ledger.entries.push({kind:'exit',player:id,rows,amount:data.amount,paid,exchanged:!!data.values.exchanged,moneyOnly:!!data.moneyOnly});
     if(M.settlement(currentBase,ledger).completed)ledger.endedAt=Date.now();
   }else{
     ledger.finals??={};ledger.finals[id]=data.values;
   }
   writeGame();if($('cash').open)$('cash').close();redraw();
   if(ledger.endedAt){showView('results');return}

 });
}
$('cash-save').onclick=()=>recordCash(false);
$('busted').onclick=()=>recordCash(true);
function seatClick(e){
 const btn=e.target.closest('[data-seat]');if(!btn)return;
 const p=seats()[Number(btn.dataset.seat)-1];
 if(!p)return;
 const op=btn.dataset.op;
 if(isFinished()&&op!=='profile')return;
 if(op==='final'&&$('scores').querySelector('[data-dirty]')){ $('fix-stack').click();return }
 if(op==='name'||op==='profile')return editPlayer(p,op==='name');
 if(p.exit)return;
 if(op==='bust')return recordCash(true,p.id,true);
 if(op==='rebuy'){
   openBuy('rebuy',p);
 }else openCash(p,op==='exit');
}
$('people').onclick=$('scores').onclick=seatClick;
$('rebuy-ledger').onclick=e=>{if(e.target.closest('[data-seat]')){e.preventDefault();seatClick(e)}};

function rankedResults(r,entries){
 const exits=new Map();
 entries.forEach((e,i)=>{if(e.kind==='exit')exits.set(e.player,i)});
 return [...r.people].sort((a,b)=>(r.exhausted?Number(r.leaders.includes(b.id))-Number(r.leaders.includes(a.id)):0)||
   Number(!!a.exit)-Number(!!b.exit)||
   (a.exit&&b.exit?(exits.get(b.id)??-1)-(exits.get(a.id)??-1):b.net-a.net)||a.id-b.id);
}
function resultShareText(r,entries,duration){
 const name=p=>p.displayName.replace(/\s+/g,' ').trim();
 const lines=['Итоги игры · Chip Stack'];
 if(/^\d{2,}:\d{2}:\d{2}$/.test(duration))lines.push('Длительность: '+duration);
 lines.push('Всего внесено: '+money(r.bank));
 const leaders=(r.leaders||[]).map(id=>r.people[id-1]);
 if(leaders.length===1)lines.push('🏆 Победитель: '+name(leaders[0])+' · '+signed(leaders[0].net));
 else if(leaders.length>1)lines.push(leaders[0].net===0?'Ничья · все без прибыли':'🏆 Победители: '+leaders.map(name).join(', ')+' · '+signed(leaders[0].net));
 lines.push('',...rankedResults(r,entries).map(p=>name(p)+': '+signed(p.net)+' (внесено '+money(p.bought)+', выплата '+money(p.value)+')'));
 return lines.join('\n');
}
function shareFeedback(message){
 $('share-status').textContent=message;
 $('share-status').hidden=!message;
}
async function copyShareText(value){
 try{
   if(!navigator.clipboard?.writeText)return false;
   await navigator.clipboard.writeText(value);return true;
 }catch{return false}
}
async function shareResults(){
 if(!playing||view!=='results'||!currentBase||$('share-results').disabled)return;
 const r=M.settlement(currentBase,ledger);
 if(!isFinished(r))return;
 const snapshot=ledger, text=resultShareText(r,ledger.entries,$('final-duration').textContent);
 const button=$('share-results');
 button.disabled=true;shareFeedback('');
 try{
   if(typeof navigator.share==='function'){
     try{await navigator.share({title:'Итоги игры · Chip Stack',text});return}
     catch(error){if(error?.name==='AbortError')return}
   }
   if(!playing||view!=='results'||ledger!==snapshot||!isFinished())return;
   if(await copyShareText(text)){if(playing&&view==='results'&&ledger===snapshot&&isFinished())shareFeedback('Итоги скопированы');return}
   if(!playing||view!=='results'||ledger!==snapshot||!isFinished())return;
   $('share-text').value=text;
   $('share-copy-status').hidden=true;
   $('share-dialog').showModal();
 }finally{button.disabled=false}
}
$('share-results').onclick=shareResults;
$('share-close').onclick=()=>$('share-dialog').close();
$('share-copy').onclick=async()=>{
 if(!$('share-dialog').open||$('share-copy').disabled)return;
 const field=$('share-text'),button=$('share-copy');
 button.disabled=true;
 try{
   if(await copyShareText(field.value)){
     if($('share-dialog').open)$('share-dialog').close();
     shareFeedback('Итоги скопированы');
   }else{
     if(!$('share-dialog').open)return;
     field.focus();field.select();
     if(field.setSelectionRange)field.setSelectionRange(0,field.value.length);
     $('share-copy-status').textContent='Скопируй выделенный текст вручную.';
     $('share-copy-status').hidden=false;
   }
 }finally{button.disabled=false}
};
function renderResults(){
 const r=M.settlement(currentBase,ledger),finished=isFinished(r);
 $('results-title').textContent=finished?'Итоги игры':'Расчёт выплат';
 $('resume').hidden=finished;
 $('reopen-result').hidden=!finished;
 $('share-results').hidden=!finished;
 shareFeedback('');
 if(!finished&&$('share-dialog').open)$('share-dialog').close();
 $('final-balance').hidden=!finished;
 $('unassigned').innerHTML=r.unassigned.map(u=>'<div>Уточни докупку из прошлой версии · '+money(u.amount)+'<select class="session-field" aria-label="Получатель докупки"><option value="">Выбери игрока</option>'+optionList(r.people.slice(0,u.last))+'</select><button data-assign="'+u.index+'">Привязать докупку</button></div>').join('');
 if(finished){
   const ranked=rankedResults(r,ledger.entries);
   const due=new Set(r.mode==='bank'?r.transfers.map(t=>t.to):[]);
   const payoutState=p=>p.exit?.paid?'paid':due.has(p.id)?'due':'';
   $('scores').innerHTML='<div class="table-scroll" role="region" aria-label="Итоги по игрокам" tabindex="0"><table class="final-table"><thead><tr><th scope="col">Игрок</th><th scope="col">Внесено</th><th scope="col">Выплата</th><th scope="col">Результат</th></tr></thead><tbody>'+
     ranked.map(p=>'<tr><th scope="row"><button type="button" class="final-person" data-op="profile" data-seat="'+p.id+'">'+titleOf(p)+'</button>'+
       (p.exit||(r.exhausted&&p.value===0)?'<small>'+(p.exit?.amount?'Вышел':'Вылетел')+'</small>':'')+'</th><td>'+money(p.bought)+'</td><td id="result-payout-'+p.id+'" data-payout-state="'+payoutState(p)+'">'+money(p.value)+'</td><td class="'+(p.net<0?'negative':p.net>0?'positive':'')+'"><strong>'+signed(p.net)+'</strong></td></tr>').join('')+'</tbody></table></div>';
 }else{
   $('scores').innerHTML=r.people.filter(p=>!p.exit).map(p=>{
     const amount=p.value==null?'':String(p.value/100).replace('.',',');
     return `<div class="settlement-player"><div class="seat-row"><b>${titleOf(p)}</b><span class="small muted">Внесено ${money(p.bought)}</span></div><div class="inline-stack">
       <label class="money-input"><input data-final="${p.id}" inputmode="decimal" autocomplete="off" aria-label="Итоговая сумма · ${titleOf(p)}" placeholder="Стоимость стека" value="${amount}" aria-describedby="issue-${p.id}"><span>₾</span></label>
       <button type="button" data-op="final" data-seat="${p.id}" aria-label="Калькулятор · ${titleOf(p)}"><svg aria-hidden="true" viewBox="0 0 24 24"><rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 7h8M8 12h.2M12 12h.2M16 12h.2M8 17h.2M12 17h.2M16 17h.2"/></svg></button>
     </div><div class="stack-issue" id="issue-${p.id}"></div></div>`;
   }).join('');
 }
 updateSummary(r);
 $('game').hidden=finished;
 $('final-duration').hidden=!finished;
 if(finished)$('final-duration').textContent=$('elapsed').textContent;
}
function updateSummary(r,invalid=false,edited=0){
 const finished=isFinished(r),ready=r.ok&&!invalid;
 winnerPanel('winner-result',finished?r:null);
 const rest=$('take-rest'),balance=$('balance');
 const last=r.people.find(p=>p.value==null);
 const active=r.people.filter(p=>!p.exit);
 const entered=active.length-r.pending;
 const bank=r.bank-r.people.reduce((sum,p)=>sum+(p.exit?.amount||0),0);
 const excess=r.gap<0;
 const badChips=r.exchanged?(!r.pending&&!r.moneyOnly&&!r.ok&&!!r.nominalGap):Object.values(r.diff).some(n=>n<0||(!r.pending&&!r.moneyOnly&&n>0));
 const error=invalid||excess||badChips||(!r.pending&&!r.ok&&!r.unassigned.length);
 rest.hidden=finished||error||!(r.pending===1&&last&&r.gap>=0&&!r.unassigned.length&&(r.exchanged||Object.values(r.diff).every(v=>v>=0)));
 if(!rest.hidden)rest.textContent='Подтвердить остаток · '+last.displayName+' · '+money(r.gap);
 const target=active.find(p=>p.id===edited&&p.value>0)?.id||active.find(p=>p.value>0)?.id;
 for(const field of $('scores').querySelectorAll('[data-final]')){
   const id=+field.dataset.final;
   const issue=field.dataset.invalid?'Укажи сумму с точностью до тетри.':excess&&id===target?'Превышение на '+money(-r.gap)+'. Доступно '+money(Math.max(0,(r.people[id-1].value||0)+r.gap)):'';
   field.setAttribute('aria-invalid',String(!!issue));
   $('issue-'+id).textContent=issue;
 }
 $('fix-stack').hidden=finished||!error;
 $('finish-review').textContent=finished?'Новая игра':'Подтвердить расчёт';
 $('skip-stacks').hidden=finished;
 $('finish-review').hidden=false;
 $('finish-review').disabled=!ready;
 balance.dataset.state=error?'error':ready?'ok':'pending';
 const delta=r.exchanged?'Разница в номинале стеков · '+number(Math.abs(r.nominalGap)):Object.entries(r.diff).filter(([,v])=>v<0||(!r.pending&&!r.moneyOnly&&v>0)).map(([d,n])=>d+' · '+(n>0?'не хватает ':'лишних ')+Math.abs(n)+' шт.').join(', ');
 const status=excess?'Превышение банка на '+money(-r.gap):invalid?'Проверь сумму':ready?'✓ Баланс сходится':r.unassigned.length?'Уточни докупки':!r.pending&&r.gap?'Не хватает '+money(r.gap):badChips?'Проверь фишки':'Расчёт выплат';
 balance.innerHTML='<div class="summary-cols"><div>Банк<b>'+money(bank)+'</b></div><div>Учтено<b>'+money(bank-r.gap)+'</b></div><div>'+(excess?'Превышение':'Осталось')+'<b>'+money(Math.abs(r.gap))+'</b></div></div>'+
 '<div class="summary-status"><b>'+status+'</b><span>Стеки '+entered+' из '+active.length+'</span></div>'+
 '<progress aria-label="Заполнено стеков" max="'+(active.length||1)+'" value="'+entered+'"></progress>'+
 (badChips?'<div class="chip-warning">'+delta+'</div>':'');
 balance.hidden=finished;
 $('final-balance').textContent='✓ Баланс сходится'+(finished&&r.mode==='bank'&&!r.transfers.length?' · Все рассчитались':'');
}
function draftFinals(){
 const finals={...ledger.finals};
 let invalid=false;
 for(const field of $('scores').querySelectorAll('[data-dirty]')){
   const raw=field.value.trim(),id=field.dataset.final;
   const cents=/^0+([.,]0{0,2})?$/.test(raw)?0:M.parseMoney(raw,Number.MAX_SAFE_INTEGER);
   delete field.dataset.invalid;
   if(!raw)delete finals[id];
   else if(cents==null){field.dataset.invalid='1';invalid=true;delete finals[id]}
   else finals[id]={money:cents};
 }
 return {finals,invalid,r:M.settlement(currentBase,{...ledger,finals})};
}

$('scores').oninput=e=>{
 const field=e.target;
 if(!field.dataset.final)return;
 field.dataset.dirty='1';
 const preview=draftFinals();
 updateSummary(preview.r,preview.invalid,+field.dataset.final);
 if(preview.invalid||preview.r.gap<0)return;

 changeGame(()=>{
   if(!playing||!$('scores').contains(field))return;
   const {finals,invalid,r}=draftFinals();
   if(invalid||r.gap<0)return;
   ledger.finals=finals;writeGame();
   for(const input of $('scores').querySelectorAll('[data-dirty]'))delete input.dataset.dirty;
 });
};
$('fix-stack').onclick=()=>{
 const field=$('scores').querySelector('[aria-invalid=true]')||$('scores').querySelector('[data-final]');
 if(field){field.focus();field.select();field.scrollIntoView({block:'center'})}
};
$('unassigned').onclick=e=>{
 const btn=e.target.closest('[data-assign]');if(!btn)return;
 const id=Number(btn.previousElementSibling.value),index=Number(btn.dataset.assign);
 if(!id)return;
 changeGame(()=>{ledger.entries[index].player=id;writeGame();renderRebuy()});
};
$('take-rest').onclick=()=>changeGame(()=>{
 const r=M.settlement(currentBase,ledger),last=r.people.find(p=>p.value==null);
 if(r.pending!==1||!last||r.gap<0||r.unassigned.length||(!r.exchanged&&Object.values(r.diff).some(v=>v<0)))return;
 ledger.finals??={};
 ledger.finals[last.id]=r.moneyOnly||r.exchanged?{money:r.gap}:r.diff;
 writeGame();redraw();
});
$('resume').onclick=()=>showView('roster');

function renderLedger(){
  const el=$('rebuy-ledger');
  const parent=playing?$('roster'):$('legacy-history');
  if($('history').parentElement!==parent)parent.append($('history'));
  $('history').hidden=!ledger.entries.length;
  if(!ledger.entries.length)$('history').open=false;
  $('history-title').textContent='История игры · '+ledger.entries.length;
  $('start').textContent=currentBase?.p===1?'Для игры нужны минимум 2 игрока':'Начать игру';
  $('start').disabled=!currentBase||currentBase.p<2||!!(ledger.entries.length&&ledger.key!==currentBase.key)||!!(currentBase&&Object.values(M.remainingStock(activeStock(),currentBase.rows,currentBase.p,ledgerEntries())||{}).some(n=>n<0));
  updateGame();
  if(!ledger.entries.length){el.innerHTML='';return}
  if(!currentBase||ledger.key!==currentBase.key){
    el.innerHTML='<div class="rebuy-ledger"><h3>Есть учтённые докупки предыдущей раскладки</h3><p class="muted small">Верни прежние настройки игры, чтобы увидеть их, или начни новый учёт.</p><div class="ledger-actions"><button type="button" data-ledger="clear">Очистить учёт докупок</button></div></div>';
    return;
  }
  const entries=ledgerEntries(),totals=M.gameTotals(currentBase,entries);
  const persons=seats();
  let seat=currentBase.p;
  const operations=entries.map((e,index)=>{
    const who=e.kind==='join'?++seat:e.player;
    const person=persons[who-1];
    const name=person?titleOf(person):'Не указан';
    const type=e.kind==='exit'?(e.amount?'Вышел':'Вылетел'):e.kind==='join'?'Присоединился':'Докупка';
    const net=e.kind==='exit'&&person?e.amount-person.bought:null;
    const amount=net!==null?signed(net):money(e.amount);
    const profile=person?'<button class="op-person" type="button" data-op="profile" data-seat="'+who+'" aria-label="История · '+name+'">'+name+'</button>':'<strong>'+name+'</strong>';
    const note=e.kind==='exit'&&e.amount?'<p class="op-note">Стек '+money(e.amount)+(e.paid?' · Выплачено':'')+'</p>':'';
    return '<div class="op-row '+(e.kind==='exit'?(e.amount?'out cash-out':'out'):'in')+'" data-operation="'+index+'"><span class="op-title">'+profile+'<span class="op-type">'+type+'</span></span><b class="op-amount '+(net===null?'':net<0?'negative':net>0?'positive':'')+'">'+amount+'</b>'+
      '<button class="icon-button op-cancel" type="button" data-ledger="cancel" data-index="'+index+'" aria-label="Отменить операцию · '+name+' · '+type+'" title="Отменить операцию"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>'+note+'</div>';
  });
  const ordered=entries.map((e,i)=>({e,i})).reverse();
  el.innerHTML='<div class="rebuy-ledger">'+ordered.map(({i})=>operations[i]).join('')+
    (playing?'':'<div class="game-bank"><div>Банк с докупками</div><strong>'+money(totals.bank)+'</strong></div>')+
    (playing?'':'<div class="ledger-actions"><button type="button" data-ledger="clear">Очистить учёт</button></div>')+'</div>';
}
let buyAutoAmount=null,buyStackEdited=false;
function buyInitialAmount(){return buyMode==='rebuy'&&recipientId?seats()[recipientId-1]?.initial??currentBase.cents:currentBase.cents}
function renderRebuy(source="amount"){
  rebuyPreview=null;
  const input=$('rebuy-amount'),stack=$('buy-stack'),output=$('rebuy-output'),statusEl=$('rebuy-status'),presets=$('rebuy-presets');
  statusEl.textContent='';statusEl.classList.remove('bad');stack.setAttribute('aria-invalid','false');
  $('buy-stack-auto').hidden=!buyStackEdited;
  if(buy.hidden)renderLedger();
  if(!playing||buy.hidden){presets.innerHTML=output.innerHTML="";return}
  if(!currentBase){
    $('rebuy-context').textContent='Сначала рассчитай точную основную раздачу.';
    presets.innerHTML='';output.innerHTML=input.value.trim()?'<p class="inventory-alert">Сумма сохранена. Расчёт появится после исправления начальной раздачи.</p>':'';return;
  }
  const b=currentBase,entries=ledgerEntries();
  const reference=b.rows[0].denom;
  const requested=source==='stack'?M.parseNominal(stack.value):null;
  const converted=source==='stack'?M.centsFromNominal(requested,b.rate,reference,b.ratio):null;
  if(source==='stack')input.value=converted===null?'':String(converted/100).replace('.',',');
  else {
    const nominal=M.nominalFromCents(M.parseMoney(input.value),b.rate,reference,b.ratio);
    stack.value=nominal===null?'':number(nominal);
  }
  $('rebuy-context').textContent='Курс: 1 единица = '+rateMoney(b.rate);
  const limits=M.remainingStock(activeStock(),b.rows,b.p,entries);
  if(!limits){presets.innerHTML='';output.innerHTML='<div class="error">Проверь запасы фишек.</div>';return}
  const initial=buyInitialAmount();
  const original=b.bundles?.find(g=>g.cents===initial)||b;
  const choices=M.rebuyPresets(b.rows,initial,b.rate,limits,b.ratio);
  presets.innerHTML=choices.map(c=>'<button type="button" data-rebuy-cents="'+c+'">'+(c===initial?'Полный стек · '+money(c):money(c))+'</button>').join('');
  if(!choices.length&&b.rows.every(x=>limits[x.denom]===0)){
    statusEl.textContent='Фишки закончились';
    output.innerHTML='<p class="inventory-alert">В наборе не осталось фишек выбранных номиналов.</p>';return;
  }
  if(source==='stack'&&stack.value.trim()&&converted===null){
    stack.setAttribute('aria-invalid','true');statusEl.textContent='Проверь стек';statusEl.classList.add('bad');
    output.innerHTML='<div class="error"><strong>Стек недоступен</strong><p>Введи целый номинал, соответствующий точной сумме от 0,01 до 5 000 ₾ при текущем курсе.</p></div>';return;
  }
  if(!input.value.trim()){
    output.innerHTML='<p class="rebuy-note">'+(buyMode==='join'?'Введи взнос нового игрока.':'Введи сумму докупки.')+'</p>';return;
  }
  const amount=M.parseMoney(input.value);
  if(amount===null){
    statusEl.textContent='Проверь сумму';statusEl.classList.add('bad');
    output.innerHTML='<div class="error"><strong>Некорректная сумма</strong><p>Введи от 0,01 до 5 000 лари, не более двух десятичных знаков.</p></div>';return;
  }
  const r=M.issue(original.rows,amount,b.rate,limits,b.ratio);
  if(!r.ok){
    statusEl.textContent='Нет точной суммы';statusEl.classList.add('bad');stack.setAttribute('aria-invalid','true');
    const msg=r.reason==='step'?'Сумма должна быть кратна '+money(r.step)+'.':'Из оставшихся фишек эту сумму собрать нельзя.';
    output.innerHTML='<div class="error"><strong>Проверь сумму</strong><p>'+msg+' Выбери другую сумму.</p></div>';return;
  }
  rebuyPreview=r;
  const mismatch=ledger.entries.length&&ledger.key!==b.key;
  const needPlayer=buyMode==='rebuy'&&!recipientId;
  const allKnown=b.rows.every(row=>limits[row.denom]!=null);
  const stockColumn=b.rows.some(row=>limits[row.denom]!=null);
  const max=Math.max(...r.rows.map(row=>row.count));
  output.innerHTML='<div class="table-scroll" role="region" aria-label="Выдача фишек" tabindex="0"><table class="result-table rebuy-table'+(stockColumn?' with-stock':'')+'"><thead><tr><th scope="col">Фишка</th><th scope="col">Выдать<span class="th-unit">шт.</span></th><th scope="col">Сумма</th>'+(stockColumn?'<th scope="col">Остаток<span class="th-unit">шт.</span></th>':'')+'</tr></thead><tbody>'+
    r.rows.map(row=>'<tr><td><div class="denom-cell">'+chipHTML(row.denom)+'<span class="denom-value">'+money(row.unitCents)+'</span></div></td><td>'+countHTML(row,max,false)+'</td><td class="cell-amount">'+money(row.subtotalCents)+'</td>'+(stockColumn?'<td class="stock-remaining">'+(limits[row.denom]==null?'—':number(limits[row.denom]-row.count))+'</td>':'')+'</tr>').join('')+
    '</tbody><tfoot><tr><td>Итого</td><td>'+number(r.chips)+' шт.</td><td class="cell-amount">'+money(r.total)+'</td>'+(stockColumn?'<td>—</td>':'')+'</tr></tfoot></table></div>' +
    (amount<initial&&r.chips>original.chips?'<p class="inventory-alert">При этом курсе и запасе для точной суммы потребуется больше фишек, чем в стартовом стеке.</p>':'')+
    (entries.some(e=>e.exchanged)?'<p class="inventory-alert">После размена остатки расчётные. Проверь фишки перед выдачей.</p>':!allKnown?'<p class="inventory-alert">Не все запасы указаны. Проверь наличие фишек перед выдачей.</p>':'')+
    (mismatch?'<p class="inventory-alert">Для учёта этой докупки сначала верни прежнюю раскладку или очисти учёт предыдущей игры.</p>':'')+
    '<button type="button" class="primary-action" id="record-rebuy"'+(mismatch||needPlayer?' disabled':'')+'>'+(buyMode==='join'?'Добавить игрока за '+money(r.total):needPlayer?'Сначала выбери игрока':'Выдать фишки за '+money(r.total))+'</button>';
}

function selectBuyAmount(){
 buyStackEdited=false;
 buyAutoAmount=M.parseMoney($('rebuy-amount').value)||buyInitialAmount();
 renderRebuy();
}
$('rebuy-amount').addEventListener('input',selectBuyAmount);
$('buy-stack').addEventListener('input',()=>{
 buyStackEdited=true;renderRebuy('stack');
});
$('buy-stack-auto').onclick=()=>{
 $('rebuy-amount').value=String((buyAutoAmount??buyInitialAmount())/100).replace('.',',');
 selectBuyAmount();
};
$('rebuy-presets').addEventListener('click',e=>{
 const button=e.target.closest('[data-rebuy-cents]');if(!button)return;
 $('rebuy-amount').value=(Number(button.dataset.rebuyCents)/100).toFixed(2).replace(/\.00$/,'').replace('.',',');selectBuyAmount();
});
$('rebuy-output').addEventListener('click',e=>{
 if(!playing||buy.hidden)return;
 if(!e.target.closest('#record-rebuy')||!currentBase||!rebuyPreview)return;
 if(ledger.entries.length&&ledger.key!==currentBase.key)return;
 const r=rebuyPreview,mode=buyMode,id=recipientId,name=$('new-name').value.trim();
 changeGame(()=>{
   if(r!==rebuyPreview||mode!==buyMode||!playing||buy.hidden)return;
   if(mode==='join'&&M.gameTotals(currentBase,ledgerEntries()).players>=30)return;
   if(mode==='rebuy'&&(!id||!seats()[id-1]||seats()[id-1].exit))return;
   if(!resetFinals())return;
   ledger.key=currentBase.key;
   if(mode==='join'){ledger.names??={};ledger.names[seats().length+1]=name||nextPlayerName()}
   ledger.entries.push({player:mode==='rebuy'?id:undefined,kind:buyMode==='join'?'join':'rebuy',amount:r.total,rows:r.rows.map(row=>({denom:row.denom,count:row.count}))});
   saveLedger();
   const anchor=mode==='rebuy'&&view==='roster'?'[data-op="rebuy"][data-seat="'+id+'"]':null;
   const top=anchor&&document.querySelector(anchor)?.getBoundingClientRect().top;
   closeBuy();redraw();
   if(Number.isFinite(top)){
     const button=document.querySelector(anchor);
     if(button)window.scrollBy(0,button.getBoundingClientRect().top-top);
   }
 });
});
$('rebuy-ledger').addEventListener('click',e=>{
 const button=e.target.closest('[data-ledger]');if(!button)return;
 const index=Number(button.dataset.index),entry=ledger.entries[index];
 changeGame(()=>{
   if(button.dataset.ledger==='cancel'&&currentBase&&ledger.key===currentBase.key){
     if(ledger.entries[index]!==entry)return;
     const result=M.cancelOperation(currentBase,ledger,index,activeStock());
     if(!result.ok){
       const messages={dependent:'Сначала отмени связанные операции этого игрока.',bank:'После отмены не хватит денег для последующих выплат.',chips:'Для последующих выходов не хватит фишек в игре.',stock:'Последующие выдачи используют фишки этой операции. Сначала отмени связанные выдачи.',players:'После отмены число игроков или распределение банка станет недопустимым.',missing:'Операция больше не существует.'};
       alert(messages[result.reason]||'Эту операцию нельзя отменить.');return;
     }
     if(entry.paid&&!confirm('Выплата уже отмечена. Отмени выход только после возврата денег в банк. Продолжить?'))return;
     if(Object.keys(ledger.finals||{}).length&&!confirm('Отмена изменит баланс. Очистить введённые итоговые стеки?'))return;
     const endedAt=ledger.endedAt;
     ledger=result.ledger;
     if(M.settlement(currentBase,ledger).completed)ledger.endedAt=endedAt||Date.now();
     if(!ledger.entries.length&&!playing)ledger.key=null;
   }else if(button.dataset.ledger==='clear'){
     if(!window.confirm('Очистить учёт всех докупок? Начальная раскладка и запасы сохранятся.'))return;
     ledger={key:null,entries:[]};
   }else return;
   saveLedger();
   if(playing){
     if(view==='results'||ledger.endedAt){renderDistribution();showView(ledger.endedAt?'results':'roster')}
     else redraw();
     $('history').open=!!ledger.entries.length;
   }else redraw();
 });
});
$('output').addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');if(!b)return;
  const a=actions[Number(b.dataset.action)];if(!a)return;
  if(a.remove!=null)config.denoms=config.denoms.filter(d=>d!==a.remove);
  if(a.denoms)config.denoms=a.denoms;
  if(a.target!=null){config.target=String(a.target);selectedBuyin=a.anchor;if(a.anchor!==M.parseMoney(config.buyin))config.targetCents=a.anchor;else delete config.targetCents;}
  setInputs();calc();
});
$('bundle-list').onclick=e=>{
 const button=e.target.closest('[data-bundle]');if(!button)return;
 selectedBuyin=Number(button.dataset.bundle);renderDistribution();
 $('bundle-list').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
};
function trimSeats(p){
  for(const fields of [config.names,config.overrides]){
    for(const id of Object.keys(fields||{}))if(Number(id)>p)delete fields[id];
  }
}
$('players').addEventListener('change',()=>{
  const p=Number(config.players);
  if(Number.isInteger(p)&&p>=1&&p<=30){trimSeats(p);save()}
});
$('players').addEventListener('input',()=>{config.players=$('players').value;calc(false,true)});
$('buyin').addEventListener('input',()=>{config.buyin=$('buyin').value;calc(false,true)});
for(const [id,delta] of [['minus',-1],['plus',1]])$(id).addEventListener('click',()=>{config.players=String(Math.min(30,Math.max(1,(Number(config.players)||1)+delta)));$('players').value=config.players;calc()});
// Keep saved chip inventory even when resetting game settings.
$('reset').addEventListener('click',()=>{if(!confirm('Сбросить число игроков, имена, взносы, выбранные номиналы и настройки стека? Запас фишек и сохранённые наборы останутся.'))return;config={...defaults,denoms:[...defaults.denoms],stock:config.stock};setInputs();calc()});
const sessionKey='chip-stack-game-v7';
let playing=false,view='deal',counts={};
const setup=document.querySelector('.setup'),deal=document.querySelector('.result'),buy=document.querySelector('.rebuy');
// The ledger is shared. Navigation and the chip counter belong to this tab only.
const tabKey=sessionKey+'-tab';
let snapshot=null,gameId='',revision=0,pending=false;
function saveTab(){
 try{sessionStorage.setItem(tabKey,JSON.stringify({gameId,view,counts}))}catch{}
}
const backupKey=sessionKey+'-previous';
function storageWarning(message='Не удалось сохранить данные на устройстве. Проверь свободное место и настройки браузера.'){
 const box=$('storage-warning');box.hidden=false;box.textContent=message;
}
function readGame(raw){
 try{
   const g=JSON.parse(raw),{config:c,base:b,ledger:l}=g;
   const integer=n=>Number.isSafeInteger(n)&&n>=0;
   const validRows=rows=>Array.isArray(rows)&&rows.every(r=>c.denoms.includes(r.denom)&&
     integer(r.count??r.issued)&&(r.issued==null||integer(r.issued)));
   if((g.gameId!=null&&typeof g.gameId!=='string')||typeof c.stock!=='object'||
     !Array.isArray(c.denoms)||!c.denoms.every(d=>M.DENOMINATIONS.includes(d))||!c.stock||
     !integer(b.p)||b.p<2||b.p>30||!integer(b.cents)||!b.cents||!Number.isFinite(b.rate)||b.rate<=0||
     !validRows(b.rows)||!b.rows.length||!Array.isArray(l.entries)||!l.entries.every(e=>integer(e.amount)&&validRows(e.rows))||
     !Object.values(l.names||{}).every(n=>typeof n==='string')||!Object.values(c.names||{}).every(n=>typeof n==='string')||
     (b.buyins&&(!Array.isArray(b.buyins)||b.buyins.length!==b.p||!b.buyins.every(integer)))||
     (b.ratio&&(!integer(b.ratio.anchor)||!integer(b.ratio.target)||!b.ratio.target))||
     (g.revision!=null&&!integer(g.revision)))return null;
   for(const item of [...(b.groups||[]),...(b.bundles||[]),...(b.bundles||[]).flatMap(x=>x.variants||[])]){
     if(!validRows(item.rows)||item.rows.length!==b.rows.length||!integer(item.chips)||
       (item.ids&&!item.ids.every(id=>integer(id)&&id>0&&id<=b.p)))return null;
   }
   if(b.blindPlan&&!Number.isFinite(b.blindPlan.depth))return null;
   if(b.bundles&&(!b.bundles.length||!b.bundles.every(item=>Array.isArray(item.ids))))return null;
   if(b.groups&&b.groups.length<2)return null;
   if(Object.values(c.overrides||{}).some(v=>typeof v!=='string'))return null;
   if(JSON.stringify([b,l.entries,l.finals]).includes('<'))return null;
   if(!Object.values(l.finals||{}).every(v=>v.money!=null?integer(v.money):M.countStack(b,v).ok))return null;
   const result=M.settlement(b,l);
   if(!integer(result.bank)||result.paid>result.bank)return null;
   return g;
 }catch{return null}
}
function persistGame(next,previous){
 if(!previous)localStorage.setItem(sessionKey,next);
 try{localStorage.setItem(backupKey,previous||next)}
 catch{storageWarning('Не удалось обновить резервную копию. Скачай игру перед закрытием страницы.')}
 if(previous)localStorage.setItem(sessionKey,next);
}
function writeGame(){
 const next=JSON.stringify({gameId,revision:revision+1,config,base:currentBase,ledger});
 persistGame(next,revision?snapshot:null);
 snapshot=next;revision++;
}
function syncGame(){
 let raw;
 try{raw=localStorage.getItem(sessionKey)}catch{return}
 if(raw===snapshot)return;
 // A different game, start or end needs a fresh setup. No writes on restoration.
 const saved=readGame(raw);
 if(raw&&!saved){storageWarning('Повреждено сохранение игры. Скачай текущую копию перед перезагрузкой.');return}
 if(!playing||!saved||(saved.gameId||'legacy')!==gameId){location.reload();return}
 snapshot=raw;revision=saved.revision||0;ledger=saved.ledger;
 closeBuy();
 for(const id of ['finish','cash','person-dialog'])if($(id).open)$(id).close();
 $('rebuy-amount').value='';
 renderDistribution();showView(ledger.endedAt?'results':view,true);
 notify('Игра обновлена в другой вкладке. Проверь банк и остатки.');
}
window.addEventListener('storage',event=>{if(event.key===sessionKey||event.key===null)syncGame()});
window.addEventListener('pageshow',syncGame);
async function changeGame(commit){
 if(pending)return;
 pending=true;
 const expected=snapshot;
 function apply(){
   if(expected!==snapshot||localStorage.getItem(sessionKey)!==expected){
     syncGame();
     if(playing)notify('Игра изменилась в другой вкладке. Проверь историю и повтори действие.');
     return;
   }
   commit();
 }
 try{
   if(navigator.locks)await navigator.locks.request(sessionKey,apply);
   else apply();
 }catch(error){
   console.error(error);
   if(readGame(snapshot)){
     const previous=JSON.parse(snapshot);
     ledger=previous.ledger;renderDistribution();renderRebuy();
   }
   window.alert('Не удалось сохранить действие. Проверь доступ к хранилищу браузера и повтори попытку.');
 }finally{pending=false}
}
function updateGame(){
 if(!playing)return;
 const totals=M.gameTotals(currentBase,ledgerEntries());
 const joinButton=$('modes').querySelector('[data-view="join"]');
 joinButton.disabled=totals.players>=30;
 joinButton.title=joinButton.disabled?'За столом уже 30 игроков':'Новый игрок';
 renderPeople();
 const exits=ledger.entries.filter(e=>e.kind==='exit');
 const returned=exits.reduce((n,e)=>n+e.amount,0);
 const paid=exits.reduce((n,e)=>n+(e.paid?e.amount:0),0);
 $('live-players').textContent=number(totals.players);
 $('all-players').textContent=' из '+(totals.players+exits.length);
 $('live-bank').textContent=money(totals.bank-paid);
 $('live-rate').textContent='Взносы с докупками '+money(totals.bank)+' · Выплачено '+money(paid)+'\nФишки в игре '+money(totals.bank-returned)+'\n'+(currentBase.buyins?'Базовый взнос ':'Стартовый взнос ')+money(currentBase.cents)+' · 1 единица = '+rateMoney(currentBase.rate);
 renderCount();
}
function renderCount(){
 if(!playing)return;
 const values=M.countStack(currentBase,counts);
 for(const {denom:d} of currentBase.rows){
   const input=$('qty-'+d),part=M.countStack(currentBase,{[d]:input.value});
   input.setAttribute('aria-invalid',String(!part.ok));
   $('part-'+d).textContent=part.ok?(input.value.trim()&&Number(input.value)>0?money(part.cents):''):'—';
 }
 $('value').textContent=values.ok?money(values.cents):'—';
 $('count-details').textContent=values.ok?number(values.chips)+' шт. · Номинал '+number(values.nominal):values.reason==='range'?'Слишком большое количество фишек для точного расчёта.':'Для номинала '+values.denom+' введи целое неотрицательное число.';
}
let buyMode='',recipientId=null,clock,toast;
function tick(){
 const start=parseInt(gameId.split('-')[0],36);
 if(!gameId.includes('-')||!Number.isFinite(start)){ $('elapsed').textContent='—';return }
 const t=Math.max(0,Math.floor(((ledger.endedAt||Date.now())-start)/1000));
 $('elapsed').textContent=[Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function notify(message){
 clearTimeout(toast);
 $('notice').textContent=message;
 if(message)toast=setTimeout(()=>notify(''),5500);
}
function closeBuy(){
 if($('buy-sheet').open)$('buy-sheet').close();
 buy.hidden=true;buyMode='';rebuyPreview=null;
 recipientId=null;buyAutoAmount=null;buyStackEdited=false;$('buy-stack-auto').hidden=true;$('new-name').value='';$('rebuy-amount').value='';$('buy-stack').value='';
}
function openBuy(mode,p){
 if(mode==='rebuy'&&!p)return;
 buyMode=mode;buy.hidden=false;
 const joining=mode==='join';
 recipientId=p?.id??null;
 $('new-name-label').hidden=!joining;
 $('rebuy-title').textContent=joining?'Новый игрок':'Докупка'+(p?' · '+p.displayName:'');
 $('buy-stack-label').textContent='Номинал стека';
 document.querySelector('[for="rebuy-amount"]').textContent=joining?'Взнос нового игрока':'Сумма докупки';
 buyAutoAmount=buyInitialAmount();buyStackEdited=false;
 $('rebuy-amount').value=joining?String(currentBase.cents/100).replace('.',','):'';
 renderRebuy();$('buy-sheet').showModal();$('buy-sheet').scrollTop=0;
}
$('buy-close').onclick=closeBuy;
$('buy-sheet').oncancel=closeBuy;
function showView(next,restore=false){
 if(!playing)return;
 closeBuy();$('game-info').open=false;
 const completed=isFinished();
 view=completed?'results':(next==='corrections'?'roster':next);notify('');
 $('modes').hidden=completed||view==='results';
 document.body.classList.toggle('settlement-view',completed||view==='results');
 $('game').hidden=completed;
 tick();
 const reviewing=view==='results';
 $('balance').hidden=!reviewing||completed;
 $('game-info').hidden=reviewing;
 $('game').querySelector('.live-top').hidden=reviewing;
 $('game-stage').textContent=completed?'Игра завершена':reviewing?'Расчёт выплат':'Игра идёт';

 $('end').setAttribute('aria-controls','results');
 $('roster').hidden=view!=='roster';$('results').hidden=view!=='results';
 deal.hidden=view!=='deal';$('counter').hidden=view!=='count';
 for(const button of $('modes').children)button.setAttribute('aria-pressed',String(button.dataset.view===view));
 renderRebuy();saveTab();
 if(!restore)window.scrollTo(0,0);
}
function openGame(mode){
 document.body.classList.add("playing");tick();clock=setInterval(tick,1000);
 playing=true;ledger.key=currentBase.key;$('history').open=false;
 setup.hidden=true;setup.inert=true;$('game').hidden=false;$('reset').hidden=true;$('start').hidden=true;
 $('result-title').textContent='Стартовая раздача';
 status(true,'Зафиксировано');
 $('count-fields').innerHTML=currentBase.rows.map(({denom:d})=>'<div class="count-row"><label for="qty-'+d+'">'+chipHTML(d)+'</label><input id="qty-'+d+'" aria-label="Фишек по '+d+'" data-qty="'+d+'" type="text" inputmode="numeric" placeholder="0" autocomplete="off"><output id="part-'+d+'"></output></div>').join('');
 for(const {denom:d} of currentBase.rows)$('qty-'+d).value=counts[d]??'';
 renderDistribution();showView(mode,true);
}
$('start').onclick=()=>{
 if(!currentBase||currentBase.p<2||playing||$('start').disabled)return;
 changeGame(()=>{
     if(!currentBase||currentBase.p<2||playing||$('start').disabled)return;
     gameId=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
     trimSeats(currentBase.p);
     ledger.names=Object.fromEntries(Object.entries(config.names||{}).map(([id,name])=>[id,name.trim()]));
     ledger.key=currentBase.key;revision=0;writeGame();
     openGame('roster');window.scrollTo(0,0);
 });
};
$('modes').onclick=e=>{const next=e.target.closest('button')?.dataset.view;if(next==='join')openBuy('join');else if(next)showView(next)};
$('count-fields').oninput=e=>{if(e.target.dataset.qty){counts[e.target.dataset.qty]=e.target.value;renderCount();saveTab()}};
$('end').onclick=()=>{
 showView('results');
};
$('finish-review').onclick=()=>{
 if(!playing||view!=='results')return;
 if(isFinished()){nextGame(false);return}
 if($('scores').querySelector('[data-dirty]'))return;
 changeGame(()=>{
   const r=M.settlement(currentBase,ledger);if(!r.ok)return;
   ledger.endedAt=Date.now();writeGame();showView('results');
 });
};
// A manual finish can be reopened without changing any recorded operations.
 // An automatic finish means one player remains or the bank is exhausted.
 // Revoke the last exit to return to the ordinary game. Never undo a payout
 // without explicit confirmation that the paid money has been returned.
$('reopen-result').onclick=()=>{
 if(!playing||view!=='results'||!isFinished())return;
 changeGame(()=>{
   const r=M.settlement(currentBase,ledger);
   if(!isFinished(r))return;
   if(!r.completed){
     delete ledger.endedAt;
     writeGame();showView('results');
     return;
   }
   const index=ledger.entries.findLastIndex(e=>e.kind==='exit');
   if(index<0)return;
   const entry=ledger.entries[index],person=r.people[entry.player-1];
   const result=M.cancelOperation(currentBase,ledger,index,activeStock());
   if(!result.ok){alert('Не удалось безопасно отменить последний выход. Текущий расчёт сохранён.');return}
   const message='Игра завершилась автоматически. Чтобы исправить расчёт, нужно возобновить игру и отменить '+(entry.amount?'выход':'вылет')+' игрока '+person.displayName+'.'+
     (entry.paid?' Сначала верни в банк уже выплаченные '+money(entry.amount)+'.':'')+
     ' Продолжить?';
   if(!confirm(message))return;
   ledger=result.ledger;writeGame();renderDistribution();showView('roster');$('history').open=!!ledger.entries.length;
 });
};
$('quick-finish').onclick=()=>{
 if(!playing||view!=='results'||isFinished()||$('finish').open)return;
 const t=M.gameTotals(currentBase,ledgerEntries());
 $('final-bank').textContent='Игроков '+seats().length+' · Всего внесено '+money(t.bank);
 $('finish').showModal();
};
$('cancel-end').onclick=$('finish-close').onclick=()=>$('finish').close();
$('confirm-end').onclick=()=>{
 if(!$('finish').open)return;
 $('finish').close();nextGame(true);
};
function nextGame(discard){
 if(!playing||view!=='results')return;
 changeGame(()=>{
   const r=M.settlement(currentBase,ledger);
   if(!isFinished(r)&&!discard)return;
   const names={};
   for(const p of r.people.slice(0,currentBase.p)){
     if(p.name!=='Игрок '+p.id)names[p.id]=p.name;
   }
   const next={...config,names};
   localStorage.setItem(storeKey,JSON.stringify(next));
   localStorage.removeItem(backupKey);localStorage.removeItem(sessionKey);snapshot=null;gameId='';revision=0;
   try{sessionStorage.removeItem(tabKey)}catch{}
   clearInterval(clock);notify('');document.body.classList.remove('playing','settlement-view');$('game-info').open=false;
   config=next;
   playing=false;view='deal';counts={};ledger={key:null,entries:[]};saveLedger();
   $('results').hidden=true;$('roster').hidden=true;$('new-name').value='';recipientId=null;
   setup.hidden=false;setup.inert=false;$('game').hidden=true;$('counter').hidden=true;
   $('reset').hidden=false;$('start').hidden=false;deal.hidden=false;buy.hidden=true;
   $('result-title').textContent='Распределение';
   $('rebuy-title').textContent='Докупка';document.querySelector('[for="rebuy-amount"]').textContent='Сумма докупки';
   $('rebuy-amount').value='';notify('');setInputs();calc();window.scrollTo(0,0);
 });
};
for(const panel of [$('extra-denoms'),$('custom-entries'),document.querySelector('.inventory')]){
 const key='chip-stack-panel-'+(panel.id||'inventory');
 const restorePanel=()=>{
   try{
     const state=localStorage.getItem(key);
     if(state!==null)panel.open=state==='1';
     else if(panel.id==='custom-entries')panel.open=!!(Object.keys(config.names||{}).length||Object.keys(config.overrides||{}).length);
   }catch{}
 };
 restorePanel();
 panel.addEventListener('toggle',()=>{try{localStorage.setItem(key,panel.open?'1':'0')}catch{}});
}
let saved=null;
try{
 snapshot=localStorage.getItem(sessionKey);
 saved=readGame(snapshot);
 if(!saved){
   const previous=localStorage.getItem(backupKey),fallback=readGame(previous);
   if(fallback){
     localStorage.setItem(sessionKey,previous);
     snapshot=previous;saved=fallback;
     storageWarning('Игра восстановлена из резервной копии. Проверь последнее действие в истории.');
   }else if(snapshot)storageWarning('Сохранение повреждено. Загрузи копию игры до начала новой партии.');
 }
}catch{storageWarning()}
$('backup').onclick=()=>{
 if(!playing||!snapshot)return;
 const url=URL.createObjectURL(new Blob([snapshot],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download='chip-stack-'+Date.now()+'.json';
 link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
$('restore').onclick=()=>{if(!playing)$('restore-file').click()};
$('restore-file').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';
 if(!file||playing)return;
 try{
   if(file.size>10000000)throw Error();
   const data=readGame(await file.text());
   if(!data)throw Error();
   if(playing||!confirm('Восстановить игру? Игроков в начале — '+data.base.p+', банк с докупками — '+money(M.gameTotals(data.base,data.ledger.entries).bank)+'.'))return;
   await changeGame(()=>{
     if(playing||readGame(localStorage.getItem(sessionKey)))return;
     data.gameId=(data.gameId?.split('-')[0]||Date.now().toString(36))+'-'+Date.now();delete data.view;delete data.counts;
     persistGame(JSON.stringify(data),null);location.reload();
   });
 }catch{alert('Не удалось открыть копию. Выбери файл игры Chip Stack в формате JSON до 10 МБ.')}
};
if(saved?.base?.rows?.length&&saved.config&&Array.isArray(saved.ledger?.entries)){
 config=saved.config;delete config.reserve;delete config.rate;delete config.allowEqual;delete config.blinds;
 currentBase=saved.base;ledger=saved.ledger;
 gameId=saved.gameId||'legacy';revision=saved.revision||0;
 try{
   const tab=JSON.parse(sessionStorage.getItem(tabKey));
   if(tab?.gameId===gameId){saved.view=tab.view;saved.counts=tab.counts}
 }catch{}
 counts=saved.counts||{};
 setInputs();openGame(['deal','count','roster','results','corrections'].includes(saved.view)?saved.view:'roster');
}else{setInputs();calc()}

// A scan is a draft until the player explicitly replaces the active stock.
(()=>{
 const dialog=$('scanner'),canvas=$('scan-preview'),rows=$('scan-rows'),mappingKey='chip-stack-photo-colors-v1';
 const palette=['Красный','Зелёный','Синий','Чёрный','Белый','Жёлтый','Фиолетовый','Другой'];
 let mapping={},job=0,worker=null,suggestions={};
 const profilesKey='chip-stack-photo-profiles-v1';
 let profiles={};
 try{const saved=JSON.parse(localStorage.getItem(profilesKey));if(saved&&typeof saved==='object')profiles=saved}catch{}
 try{
   for(const profile of Object.values(profiles))Object.assign(mapping,profile);
   Object.assign(mapping,JSON.parse(localStorage.getItem(mappingKey))||{});
 }catch{}
 function clear(){
   expand(false);groups=[];suggestions={};skipTap=false;photo.width=photo.height=0;job++;worker?.terminate();worker=null;canvas.width=canvas.height=0;
   rows.replaceChildren();$('scan-review').hidden=true;$('scan-apply').disabled=true;
   $('scan-status').textContent='Фото обрабатывается на устройстве и не сохраняется.';
 }
 $('scan-open').onclick=()=>{if(!playing){clear();dialog.showModal()}};
 $('scan-close').onclick=()=>dialog.close();
 dialog.onclose=clear;
 function validate(){
   const stock={},links={};let total=0,invalid=!!groups[0]?.tray&&!M.parseStock($('tray-size').value);
   for(const row of rows.children){
     const [color,d,qty]=row.children,n=M.parseStock(qty.value);
     if(n===0)continue;
     if(!Number.isInteger(n)){invalid=true;continue}
     total+=n;
     if(!M.DENOMINATIONS.includes(+d.value)){invalid=true;continue}
     stock[d.value]=(stock[d.value]||0)+n;
     if(stock[d.value]>99999)invalid=true;
     if(color.value!=='Другой')links[color.value]=links[color.value]&&links[color.value]!==d.value?'mixed':d.value;
   }
   const players=Number(config.players);
   const scarce=Object.keys(stock).filter(d=>stock[d]<players);
   const rare=[];
   for(const row of rows.children){
     const [color,d,qty]=row.children;
     const small=+qty.value>0&&(+qty.value<=2||+qty.value<total*.035);
     if(small)rare.push(color.value);
     row.classList.toggle('suspect',+qty.value>0&&(small||scarce.includes(d.value)));
   }
   $('scan-warning').textContent=[rare.length?'Мало фишек. Проверь цвета — '+rare.join(', ')+'.':'',scarce.length?'На '+players+' игроков не хватит фишек номиналом '+scarce.join(', ')+'.':''].filter(Boolean).join(' ');
   $('scan-skip').hidden=invalid||!scarce.length||scarce.length===Object.keys(stock).length;
   $('scan-skip').onclick=()=>{for(const row of rows.children)if(scarce.includes(row.children[1].value)){
     row.children[2].value='0';
     for(const g of groups)if(g.row===row&&!g.off){g.off=true;g.removed=g.count}
   }draw();validate()};
   $('scan-total').textContent='Всего '+number(total)+' шт.'+(invalid?' · Проверь номиналы и количество':'');
   $('scan-apply').disabled=invalid||!total;
   $('scan-live').textContent='В подсчёте '+total+' шт.';
   return {stock,links};
 }
 function add(color,count){
   const row=document.createElement('div');row.className='scan-row';
   const make=(tag,label)=>{const el=document.createElement(tag);el.setAttribute('aria-label',label+' · '+(rows.children.length+1));row.append(el);return el};
   const shade=make('select','Цвет'),denom=make('select','Номинал'),qty=make('input','Количество');
   for(const c of palette)shade.add(new Option(c,c));
   shade.value=color;denom.add(new Option('Выбери',''));
   for(const d of M.DENOMINATIONS)denom.add(new Option(number(d),String(d)));
   shade.onchange=()=>{
     const colors=Array.from(rows.children,r=>r.firstElementChild.value);
     const value=suggestions[shade.value]??suggestChipValues(colors,mapping,M.DENOMINATIONS)[shade.value];
     denom.value=value?String(value):'';validate();
   };
   qty.inputMode='numeric';qty.maxLength=5;qty.value=count;
   rows.append(row);shade.onchange();
 }
 rows.oninput=validate;rows.onchange=validate;
 $('scan-add').onclick=()=>{add('Другой',1);rows.lastElementChild.firstElementChild.focus()};
 $('scan-apply').onclick=()=>{
   const {stock,links}=validate();if(playing||$('scan-apply').disabled)return;
   const confirmed=Object.fromEntries(Object.entries(links).filter(([,d])=>d!=='mixed'));
   profiles[Object.keys(confirmed).sort().join('|')]=confirmed;
   try{localStorage.setItem(profilesKey,JSON.stringify(profiles))}catch{}
   Object.assign(mapping,confirmed);
   try{localStorage.setItem(mappingKey,JSON.stringify(mapping))}catch{}
   config.denoms=Object.keys(stock).map(Number).sort((a,b)=>a-b);
   for(const d of config.denoms)config.stock[d]=String(stock[d]);
   dialog.close();setInputs();calc();
 };
 const stage=$('scan-stage'),zoom=$('scan-zoom'),photo=document.createElement('canvas');
 let groups=[],factor=1,tx=0,ty=0,gesture=null,skipTap=false;
 const pointers=new Map();
 function position(){
   const fit=Math.min(stage.clientWidth/canvas.width,stage.clientHeight/canvas.height);
   const w=canvas.width*fit*factor,h=canvas.height*fit*factor;
   const bound=(x,max)=>Math.max(-max,Math.min(max,x));
   tx=bound(tx,Math.max(0,(w-stage.clientWidth)/2));
   ty=bound(ty,Math.max(0,(h-stage.clientHeight)/2));
   canvas.style.width=w+'px';canvas.style.height=h+'px';
   canvas.style.transform='translate('+tx+'px,'+ty+'px)';
 }
 function scale(next,x=0,y=0){
   const old=factor;factor=Math.max(1,Math.min(6,next));
   tx=x+(tx-x)*factor/old;ty=y+(ty-y)*factor/old;position();
 }
 function expand(open){
   dialog.classList.toggle('expanded',open);
   zoom.textContent=open?'Готово':'На весь экран';
   zoom.setAttribute('aria-expanded',String(open));
   pointers.clear();gesture=null;factor=1;tx=ty=0;
   if(canvas.width)position();
 }
 zoom.onclick=()=>expand(!dialog.classList.contains('expanded'));
 $('scan-plus').onclick=()=>scale(factor*1.5);
 $('scan-minus').onclick=()=>scale(factor/1.5);
 dialog.oncancel=e=>{if(dialog.classList.contains('expanded')){e.preventDefault();expand(false)}};
 new ResizeObserver(()=>{if(stage.clientWidth&&canvas.width)position()}).observe(stage);
 function measure(){
   const [a,b=a]=pointers.values(),rect=stage.getBoundingClientRect();
   return {x:(a.x+b.x-rect.left-rect.right)/2,y:(a.y+b.y-rect.top-rect.bottom)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
 }
 stage.onpointerdown=e=>{
   if(!dialog.classList.contains('expanded'))return;
   if(!pointers.size)skipTap=false;else skipTap=true;
   stage.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);gesture=measure();
 };
 stage.onpointermove=e=>{
   if(!pointers.has(e.pointerId))return;
   pointers.set(e.pointerId,e);const next=measure();
   if(!skipTap&&Math.hypot(next.x-gesture.x,next.y-gesture.y)<5)return;
   skipTap=true;tx+=next.x-gesture.x;ty+=next.y-gesture.y;
   if(gesture.d&&next.d)scale(factor*next.d/gesture.d,next.x,next.y);else position();
   gesture=next;
 };
 stage.onpointercancel=stage.onpointerup=e=>{
   if(!pointers.delete(e.pointerId))return;
   gesture=pointers.size?measure():null;
 };
 function draw(){
   const ctx=canvas.getContext('2d'),size=Math.max(14,Math.round(canvas.width/31));
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(photo,0,0);
   ctx.font='bold '+size+'px system-ui';ctx.lineWidth=Math.max(2,size/10);ctx.textBaseline='top';
   for(const g of groups){
     ctx.strokeStyle=g.off?'#ff9282':'#ffcf55';ctx.strokeRect(g.x,g.y,g.dx,g.dy);
     if(g.off){
       ctx.fillStyle='#102a2499';ctx.fillRect(g.x,g.y,g.dx,g.dy);ctx.beginPath();
       ctx.moveTo(g.x,g.y);ctx.lineTo(g.x+g.dx,g.y+g.dy);ctx.stroke();
     }
     if(g.dx<size)continue;
     const label=g.off?'×':String(g.count);
     ctx.fillStyle='#102a24';ctx.fillRect(g.x,g.y,ctx.measureText(label).width+10,size+8);
     ctx.fillStyle='#fff';ctx.fillText(label,g.x+5,g.y+2);
   }
 }
 stage.onclick=e=>{
   if(skipTap){skipTap=false;return}
   const rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*canvas.width/rect.width,y=(e.clientY-rect.top)*canvas.height/rect.height;
   const g=groups.filter(a=>x>=a.x&&x<=a.x+a.dx&&y>=a.y&&y<=a.y+a.dy).sort((a,b)=>a.dx*a.dy-b.dx*b.dy)[0];
   if(!g)return;
   const row=g.row,qty=row.children[2];
   if(!g.off){g.removed=Math.min(+qty.value||0,g.count);qty.value=Math.max(0,(+qty.value||0)-g.removed)}
   else qty.value=(+qty.value||0)+g.removed;
   g.off=!g.off;draw();validate();
 };
 $('tray-size').oninput=e=>{
   const size=M.parseStock(e.target.value);
   if(!size){$('scan-apply').disabled=true;return}
   const totals=new Map();
   for(const g of groups){
     g.count=size;g.removed=size;
     totals.set(g.row,(totals.get(g.row)||0)+(g.off?0:size));
   }
   for(const [row,count] of totals)row.children[2].value=count;
   draw();validate();
 };
 function review(found){
   if(!found.length){
     $('scan-status').textContent='Не удалось уверенно распознать фишки. Сними их крупнее, без посторонних предметов, или введи запасы вручную в разделе «Мой набор фишек».';
     $('scan-review').hidden=true;
     $('scan-apply').disabled=true;
     return;
   }
   groups=found;photo.width=canvas.width;photo.height=canvas.height;
   photo.getContext('2d').drawImage(canvas,0,0);
   const totals=new Map();
   for(const g of groups)totals.set(g.color,(totals.get(g.color)||0)+g.count);
   const colors=[...totals.keys()];
   suggestions=suggestChipValues(colors,mapping,M.DENOMINATIONS,Object.fromEntries(totals));
   $('tray-control').hidden=!groups[0].tray;
   $('tray-size').value=groups[0].tray?groups[0].count:'';
   $('scan-status').textContent=groups[0].tray?'Найдено рядов — '+groups.length+'. Оценка для одинаковых полных рядов. Уточни размер ряда, затем поправь неполные ряды и отдельные фишки в таблице.':groups.some(g=>g.uncertain)?'Оценки расходятся. Проверь рамки и количество.':'Проверь предложенные номиналы и количество.';
   $('scan-review').hidden=false;
   for(const color of colors.sort((a,b)=>suggestions[a]-suggestions[b])){
     add(color,totals.get(color));
     for(const g of groups)if(g.color===color)g.row=rows.lastElementChild;
   }
   draw();position();validate();
 }
 async function analyze(file){
   if(!file)return;clear();const id=job;
   $('scan-status').textContent='Ищу фишки…';
   const url=URL.createObjectURL(file);
   try{
     const img=new Image();img.src=url;await img.decode();if(id!==job)return;
     const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));
     canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);
     if(Math.min(canvas.width,canvas.height)<120)throw Error();
     const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
     const src=URL.createObjectURL(new Blob([chipModel.toString(),'\n',scanChips.toString(),'\nonmessage=e=>postMessage(scanChips(e.data))'],{type:'text/javascript'}));
     try{
       worker=new Worker(src);
       worker.onmessage=e=>{if(id!==job)return;worker.terminate();worker=null;review(e.data)};
       worker.onerror=()=>{if(id!==job)return;clear();$('scan-status').textContent='Ошибка обработки. Попробуй другое фото.'};
       worker.postMessage(pixels,[pixels.data.buffer]);
     }finally{URL.revokeObjectURL(src)}
   }catch{
     if(id===job){clear();$('scan-status').textContent='Не удалось открыть фото. Выбери более крупный снимок в JPEG или PNG.'}
   }finally{URL.revokeObjectURL(url)}
 }
 for(const kind of ['camera','gallery']){
   const picker=$(kind+'-file');
   $('scan-'+kind).onclick=()=>picker.click();
   picker.onchange=()=>{const file=picker.files[0];picker.value='';analyze(file)};
 }
})();

// Navigation may grow with system text size. Keep bottom actions and feedback above it.
if(typeof ResizeObserver==='function'){
  const nav=$('modes');
  if(nav)new ResizeObserver(()=>{
    const height=nav.getBoundingClientRect().height;
    if(height>0)document.documentElement.style.setProperty('--nav-height',Math.ceil(height)+'px');
  }).observe(nav);
}
