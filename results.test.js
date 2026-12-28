const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./calculator.js');
const source=fs.readFileSync(__dirname+'/app.js','utf8');
const template=fs.readFileSync(__dirname+'/template.html','utf8');
const segment=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const base={p:4,cents:2000,rate:2,rows:[{denom:5,count:200}]};
function harness(ledger,gameBase=base){
 const confirmations=[];let approved=true;
 const nodes=new Map();
 const classes=new Set();
 const $=id=>{
   if(!nodes.has(id))nodes.set(id,{hidden:false,innerHTML:'',textContent:'',disabled:false,dataset:{},children:[],classList:{toggle(k,v){v?classes.add(k):classes.delete(k)}},querySelectorAll:()=>[],querySelector:()=>null,setAttribute(){},open:false});
   return nodes.get(id);
 };
 $('game').querySelector=()=>$('live-top');
 let writes=0,newGames=0;
 const context={M,$,currentBase:gameBase,ledger,view:'roster',playing:true,counts:{},money:c=>c/100+' ₾',signed:c=>(c>0?'+':'')+c/100+' ₾',titleOf:p=>p.displayName,optionList:()=>'',document:{body:{classList:{toggle(k,v){v?classes.add(k):classes.delete(k)}}}},deal:$('deal'),closeBuy(){},tick(){},notify(){},saveTab(){},window:{scrollTo(){}},changeGame:f=>f(),writeGame(){writes++},nextGame(){newGames++},activeStock:()=>({}),renderDistribution(){},alert(message){throw Error(message)},confirm(message){confirmations.push(message);return approved}};
 context.renderRebuy=()=>{if(context.view==='results')context.renderResults()};
 context.redraw=context.renderRebuy;
 vm.createContext(context);
 vm.runInContext(segment('function isFinished(', 'function nextPlayerName(')+segment('function rankedResults(', 'function draftFinals(')+segment("$('take-rest').onclick=", 'function renderLedger(')+segment('function showView(', 'function openGame(')+segment("$('finish-review').onclick=", "$('quick-finish').onclick="),context);
 return {context,$,classes,writes:()=>writes,newGames:()=>newGames,confirmations,approval:v=>{approved=v}};
}
const exit=(player,amount=0)=>({kind:'exit',player,amount,rows:[],paid:amount>0,moneyOnly:amount>0});
test('closing only displays active players; remaining stack is calculated and confirmation persists results before starting a new game',()=>{
 const ledger={entries:[exit(1),exit(2,1000)],finals:{3:{money:4500}}};
 const {context:c,$,writes,newGames}=harness(ledger);
 c.showView('results');
 assert.equal($('results-title').textContent,'Расчёт выплат');
 assert.equal($('modes').hidden,true);
 assert.doesNotMatch($('scores').innerHTML,/data-final="[12]"/);
 assert.match($('scores').innerHTML,/data-final="3"/);
 assert.match($('scores').innerHTML,/data-final="4"/);
 assert.equal($('winner-result').hidden,true);
 assert.equal($('finish-review').disabled,true);
 assert.match($('take-rest').textContent,/25 ₾/);
 $('finish-review').onclick();assert.equal(writes(),0);
 $('take-rest').onclick();assert.equal(ledger.finals[4].money,2500);
 assert.equal($('finish-review').disabled,false);
 assert.equal($('winner-result').hidden,true);
 $('finish-review').onclick();
 assert.ok(ledger.endedAt);assert.equal(writes(),2);
 assert.equal($('results-title').textContent,'Итоги игры');
 assert.equal($('balance').hidden,true);assert.equal($('final-balance').hidden,false);
 assert.match($('scores').innerHTML,/final-table/);
 assert.doesNotMatch($('scores').innerHTML,/data-final=/);
 assert.doesNotMatch($('scores').innerHTML,/Выплачено|К выплате/);
 assert.match($('winner-result').innerHTML,/Игрок 3/);
 assert.match($('scores').innerHTML,/id="result-payout-2" data-payout-state="paid">10 ₾<\/td>/);
 assert.match($('scores').innerHTML,/id="result-payout-3" data-payout-state="due">45 ₾<\/td>/);
 assert.doesNotMatch($('scores').innerHTML,/К выплате/);
 assert.doesNotMatch(template,/id="payments"/);
 assert.equal(newGames(),0);
 $('reopen-result').onclick();
 assert.equal(c.view,'results');assert.equal($('roster').hidden,true);assert.equal(ledger.endedAt,undefined);
 assert.match($('scores').innerHTML,/data-final="3"[^>]*value="45"/);
 assert.equal(ledger.entries.length,2);assert.equal(ledger.finals[4].money,2500);
 assert.equal($('winner-result').hidden,true);assert.equal($('reopen-result').hidden,true);
 $('finish-review').onclick();assert.ok(ledger.endedAt);$('finish-review').onclick();assert.equal(newGames(),1);
});
test('automatic completion opens the same compact results and correction remains accessible',()=>{
 const {context:c,$,approval,confirmations,writes}=harness({entries:[exit(1),exit(2),exit(3,1000)]});
 c.showView('roster');
 assert.equal(c.view,'results');
 assert.match($('winner-result').innerHTML,/Игрок 4/);
 assert.match($('scores').innerHTML,/final-table/);
 assert.equal($('modes').hidden,true);
 assert.equal($('resume').hidden,true);
 approval(false);$('reopen-result').onclick();
 assert.equal(c.view,'results');assert.equal(c.ledger.entries.length,3);assert.equal(writes(),0);
 assert.match(confirmations.at(-1),/верни в банк уже выплаченные 10 ₾/);
 approval(true);$('reopen-result').onclick();
 assert.equal(c.view,'roster');assert.equal(c.ledger.entries.length,2);assert.equal(c.ledger.entries[1].player,2);
 assert.equal($('history').open,true);assert.equal($('modes').hidden,false);assert.equal(writes(),1);
});
test('return before confirmation restores navigation and does not finalize the game',()=>{
 const ledger={entries:[],finals:{1:{money:2500}}};
 const {context:c,$,writes}=harness(ledger);
 c.showView('results');$('resume').onclick();
 assert.equal(c.view,'roster');
 assert.equal($('modes').hidden,false);assert.equal($('results').hidden,true);
 assert.equal(ledger.endedAt,undefined);assert.equal(writes(),0);
 c.showView('results');assert.match($('scores').innerHTML,/value="25"/);
});
test('history is a single instance in the players section',()=>{
 assert.equal((template.match(/id="history"/g)||[]).length,1);
 assert.doesNotMatch(template,/id="(?:result-history|result-corrections|back-results)"/);
 assert.match(template,/id="reopen-result"/);
 assert.match(source,/const parent=playing\?\$\('roster'\):\$\('legacy-history'\)/);
});

test('finish without calculation keeps a safe cancel action and clearly names preserved settings',()=>{
 const dialog=template.match(/<dialog id="finish"[\s\S]*?<\/dialog>/)[0];
 assert.match(dialog,/Имена игроков, начальные взносы и настройки набора фишек сохранятся для следующей игры\./);
 assert.match(dialog,/<button id="cancel-end"[^>]*autofocus>Отменить<\/button>/);
 assert.match(dialog,/id="confirm-end"[^>]*>Завершить без расчёта<\/button>/);
 assert.doesNotMatch(dialog,/Вернуться к итогам/);
 const ledger={entries:[],finals:{}};
 const {context:c,$,newGames}=harness(ledger);
 c.ledgerEntries=()=>ledger.entries;c.seats=()=>M.accounts(base,ledger).people;
 $('finish').showModal=()=>{$('finish').open=true};
 $('finish').close=()=>{$('finish').open=false};
 vm.runInContext(segment("$('quick-finish').onclick=", 'function nextGame('),c);
 c.showView('results');$('quick-finish').onclick();
 assert.equal($('finish').open,true);assert.equal($('final-bank').textContent,'Игроков 4 · Всего внесено 80 ₾');
 $('cancel-end').onclick();assert.equal($('finish').open,false);assert.equal(newGames(),0);
 $('quick-finish').onclick();$('finish-close').onclick();assert.equal($('finish').open,false);assert.equal(newGames(),0);
 $('quick-finish').onclick();$('confirm-end').onclick();assert.equal($('finish').open,false);assert.equal(newGames(),1);
});

test('final results mark only remaining unpaid bank transfers, without duplicating a payment list',()=>{
 const ledger={entries:[exit(1,6000),exit(2,2000),exit(3)],finals:{}};
 const {context:c,$}=harness(ledger);c.showView('results');
 assert.match($('scores').innerHTML,/id="result-payout-1" data-payout-state="paid">60 ₾<\/td>/);
 assert.match($('scores').innerHTML,/id="result-payout-2" data-payout-state="paid">20 ₾<\/td>/);
 assert.doesNotMatch($('scores').innerHTML,/Выплачено|К выплате/);
 assert.ok(ledger.entries[0].paid&&ledger.entries[1].paid);
 assert.doesNotMatch($('scores').innerHTML,/data-payout-state="due"/);
 assert.match($('final-balance').textContent,/Все рассчитались/);
 assert.doesNotMatch(template,/id="payments"/);
});

test('final standings show remaining players first and eliminated players newest first, not by loss',()=>{
 const gameBase={p:5,cents:2000,rate:2,buyins:[2000,2000,2000,2000,1000],rows:[{denom:5,count:200,issued:900}]};
 const ledger={entries:[{kind:'rebuy',player:2,amount:2000,rows:[{denom:5,count:200}]},exit(5),exit(3),exit(4),exit(2)]};
 const {context:c,$}=harness(ledger,gameBase);
 c.showView('results');
 assert.match($('winner-result').innerHTML,/Игрок 1/);
 assert.match($('winner-result').innerHTML,/\+90 ₾/);
 assert.deepEqual([...$('scores').innerHTML.matchAll(/class="final-person" data-op="profile" data-seat="(\d+)"/g)].map(m=>+m[1]),[1,2,4,3,5]);
 assert.doesNotMatch($('scores').innerHTML,/К выплате/);
});
test('history puts all events newest first and preserves operation cancellation indexes',()=>{
 const gameBase={...base,key:'game'};
 const ledger={key:'game',entries:[exit(3),{kind:'rebuy',player:2,amount:2000,rows:[{denom:5,count:200}]},exit(1),{kind:'rebuy',player:4,amount:1000,rows:[{denom:5,count:100}]}]};
 const {context:c,$}=harness(ledger,gameBase);
 $('history').parentElement=$('roster');
 c.ledgerEntries=()=>ledger.entries;c.seats=()=>M.accounts(gameBase,ledger).people;
 c.updateGame=()=>{};c.number=String;
 vm.runInContext(segment('function renderLedger(){','let buyAutoAmount'),c);
 c.renderLedger();
 assert.deepEqual([...$('rebuy-ledger').innerHTML.matchAll(/data-operation="(\d+)"/g)].map(m=>+m[1]),[3,2,1,0]);
 assert.deepEqual([...$('rebuy-ledger').innerHTML.matchAll(/data-index="(\d+)"/g)].map(m=>+m[1]),[3,2,1,0]);
 assert.equal(ledger.entries[0].player,3);
 assert.equal($('history').hidden,false);
 assert.doesNotMatch($('rebuy-ledger').innerHTML,/op-chips|op-toggle|data-chips|ном\.|200×5/);
 assert.deepEqual(ledger.entries[1].rows,[{denom:5,count:200}]);
 // Simulate undo of the newest departure and verify its return to active players.
 const corrected=M.cancelOperation(gameBase,ledger,2);
 assert.equal(corrected.ok,true);
 c.ledger=corrected.ledger;c.ledgerEntries=()=>c.ledger.entries;c.seats=()=>M.accounts(gameBase,c.ledger).people;
 c.renderLedger();
 assert.deepEqual([...$('rebuy-ledger').innerHTML.matchAll(/data-operation="(\d+)"/g)].map(m=>+m[1]),[2,1,0]);
 c.ledger.entries=[];$('history').open=true;c.renderLedger();
 assert.equal($('history').hidden,true);assert.equal($('history').open,false);assert.equal($('rebuy-ledger').innerHTML,'');
});

test('final stack calculator is chips-only, updates the inline amount and preserves early-exit modes',()=>{
 const ledger={entries:[],finals:{2:{money:1500}}};
 const {context:c,$,writes}=harness(ledger);
 c.seats=()=>M.accounts(base,ledger).people;
 c.chipHTML=d=>String(d);c.cashId=undefined;c.early=undefined;
 const fields=[{dataset:{return:'5'},value:''}];
 $('cash-fields').querySelectorAll=()=>fields;
 Object.defineProperty($('cash-fields'),'innerHTML',{set(){for(const f of fields)f.value=''}});
 $('cash').showModal=()=>{$('cash').open=true};
 $('cash').close=()=>{$('cash').open=false};
 vm.runInContext(segment('function openCash(', 'function seatClick('),c);
 c.showView('results');
 c.openCash(c.seats()[1],false);
 assert.equal($('exit-choice').hidden,true);
 assert.equal($('cash-money').hidden,true);
 assert.equal($('cash-fields').hidden,false);
 assert.match($('cash-title').textContent,/Подсчёт стека/);
 assert.equal($('cash-sum').textContent,'Стоимость стека 0 ₾');
 assert.equal($('cash-save').disabled,true);
 // The old money value remains saved until a chip count is actually committed.
 assert.equal(ledger.finals[2].money,1500);
 $('by-money').onclick();
 assert.equal($('cash-money').hidden,true);
 assert.equal($('cash-fields').hidden,false);
 fields[0].value='200';c.cashPreview();
 assert.equal($('cash-sum').textContent,'Стоимость стека 20 ₾');
 assert.equal($('cash-save').disabled,false);
 $('cash-save').onclick();
 assert.equal(writes(),1);assert.equal(ledger.finals[2]['5'],'200');
 assert.match($('scores').innerHTML,/data-final="2"[^>]*value="20"/);
 assert.equal($('cash').open,false);
 c.openCash(c.seats()[1],false);
 assert.equal(fields[0].value,'200');
 assert.equal($('cash-sum').textContent,'Стоимость стека 20 ₾');
 $('cash-back').onclick();
 c.openCash(c.seats()[0],true);
 assert.equal($('exit-choice').hidden,false);
 assert.equal($('cash-money').hidden,false);
 assert.equal($('cash-fields').hidden,true);
 $('exit-amount').value='12,50';c.cashPreview();
 assert.equal(c.cashPreview().amount,1250);
 $('by-chips').onclick();assert.equal($('cash-fields').hidden,false);
 fields[0].value='100';assert.equal(c.cashPreview().amount,1000);
 $('by-money').onclick();assert.equal($('cash-money').hidden,false);
});

test('share results only after completed calculation; native payload matches amounts and order',async()=>{
 const ledger={entries:[exit(1),exit(2,1000)],finals:{3:{money:4500},4:{money:2500}}};
 const {context:c,$,writes}=harness(ledger);
 const shared=[];c.navigator={share:async data=>shared.push(data)};
 c.showView('results');
 assert.equal($('share-results').hidden,true);
 await $('share-results').onclick();assert.equal(shared.length,0);
 $('finish-review').onclick();assert.equal($('share-results').hidden,false);
 $('final-duration').textContent='01:23:45';
 const snapshot=JSON.stringify(ledger),count=writes();
 await $('share-results').onclick();
 assert.equal(shared.length,1);
 assert.equal(shared[0].title,'Итоги игры · Chip Stack');
 assert.equal(shared[0].text,[
   'Итоги игры · Chip Stack','Длительность: 01:23:45','Всего внесено: 80 ₾','🏆 Победитель: Игрок 3 · +25 ₾','',
   'Игрок 3: +25 ₾ (внесено 20 ₾, выплата 45 ₾)',
   'Игрок 4: +5 ₾ (внесено 20 ₾, выплата 25 ₾)',
   'Игрок 2: -10 ₾ (внесено 20 ₾, выплата 10 ₾)',
   'Игрок 1: -20 ₾ (внесено 20 ₾, выплата 0 ₾)'
 ].join('\n'));
 assert.equal(JSON.stringify(ledger),snapshot);assert.equal(writes(),count);
 assert.equal($('share-results').disabled,false);
 $('reopen-result').onclick();assert.equal($('share-results').hidden,true);
 await $('share-results').onclick();assert.equal(shared.length,1);
});

test('share supports clipboard-only browsers and cancellation never copies',async()=>{
 const ledger={entries:[exit(1),exit(2),exit(3,1000)]};
 const {context:c,$,writes}=harness(ledger);
 c.showView('results');
 const copied=[];c.navigator={clipboard:{writeText:async value=>copied.push(value)}};
 await $('share-results').onclick();assert.equal(copied.length,1);
 assert.match(copied[0],/Игрок 4: \+50 ₾/);
 assert.equal($('share-status').textContent,'Итоги скопированы');
 c.navigator.share=async()=>{throw Object.assign(Error('cancel'),{name:'AbortError'})};
 await $('share-results').onclick();
 assert.equal(copied.length,1);assert.equal($('share-status').hidden,true);
 c.navigator.share=async()=>{throw Error('unavailable')};
 await $('share-results').onclick();assert.equal(copied.length,2);
 assert.equal(writes(),0);
});

test('manual copying fallback preserves text if both native sharing and clipboard fail',async()=>{
 const ledger={entries:[exit(1,2000),exit(2,2000),exit(3,2000)]};
 const {context:c,$}=harness(ledger);
 c.showView('results');
 c.navigator={clipboard:{writeText:async()=>{throw Error('denied')}}};
 $('share-dialog').showModal=()=>{$('share-dialog').open=true};
 $('share-dialog').close=()=>{$('share-dialog').open=false};
 let selected=false;$('share-text').focus=()=>{};$('share-text').select=()=>{selected=true};
 await $('share-results').onclick();
 assert.equal($('share-dialog').open,true);
 assert.match($('share-text').value,/Ничья · все без прибыли/);
 assert.doesNotMatch($('share-text').value,/Длительность:|Выплачено/);
 await $('share-copy').onclick();assert.equal(selected,true);
 assert.match($('share-copy-status').textContent,/вручную/);
 c.navigator.clipboard.writeText=async()=>{};
 await $('share-copy').onclick();
 assert.equal($('share-dialog').open,false);assert.equal($('share-status').hidden,false);
});

test('whole-bank exit automatically persists results and can be corrected without double payment',()=>{
 const {context:c,$,approval,confirmations,writes}=harness({entries:[]});
 c.seats=()=>M.accounts(base,c.ledger).people;
 c.cashPreview=()=>({values:{money:8000},amount:8000,moneyOnly:true});
 c.resetFinals=()=>true;c.cashId=4;c.early=true;
 $('cash').open=true;$('cash').close=()=>{$('cash').open=false};
 vm.runInContext(segment('function recordCash(', 'function seatClick('),c);
 c.recordCash(false);assert.equal(writes(),1);assert.equal(c.ledger.entries.length,1);
 assert.ok(c.ledger.endedAt);assert.equal(c.view,'results');assert.equal($('game').hidden,true);
 assert.equal($('modes').hidden,true);assert.equal($('cash').open,false);
 assert.match($('winner-result').innerHTML,/Игрок 4/);
 assert.match($('scores').innerHTML,/<tbody><tr><th[^>]*><button[^>]*data-seat="4"/);
 assert.equal(($('scores').innerHTML.match(/Вылетел/g)||[]).length,3);
 assert.match($('scores').innerHTML,/id="result-payout-4" data-payout-state="paid">80 ₾/);
 assert.match($('final-balance').textContent,/Баланс сходится/);
 assert.equal($('share-results').hidden,false);assert.equal($('reopen-result').hidden,false);
 approval(false);$('reopen-result').onclick();assert.equal(c.view,'results');assert.equal(c.ledger.entries.length,1);
 assert.match(confirmations.at(-1),/верни в банк уже выплаченные 80 ₾/);
 approval(true);$('reopen-result').onclick();assert.equal(c.view,'roster');assert.equal(c.ledger.entries.length,0);
 assert.equal(c.ledger.endedAt,undefined);assert.equal($('modes').hidden,false);assert.equal(writes(),2);
});
test('final actions prioritize correction above sharing with distinct button styles',()=>{
 assert.match(template,/<button id="finish-review"[\s\S]*?<button id="reopen-result" class="suggest"[^>]*>Исправить расчёт<\/button>\s*<button id="share-results" class="quiet"/);
});

test('live roster shows only the total contribution; individual rebuys remain in personal history',()=>{
 const ledger={entries:[{kind:'rebuy',player:1,amount:1000,rows:[{denom:5,count:100}]},{kind:'rebuy',player:1,amount:500,rows:[{denom:5,count:50}]}]};
 const {context:c,$}=harness(ledger);
 c.seats=()=>M.accounts(base,c.ledger).people;
 c.action=(name,id,label)=>label;
 $('person-dialog').showModal=()=>{};
 vm.runInContext(segment('function nextPlayerName(){', "$('rename').onsubmit"),c);
 c.renderPeople();
 assert.match($('people').innerHTML,/35 ₾/);
 assert.doesNotMatch($('people').innerHTML,/seat-details|Докупки \(/);
 c.editPlayer(c.seats()[0],false);
 assert.doesNotMatch($('person-log').innerHTML,/100×5|50×5/);
 assert.match($('person-log').innerHTML,/10 ₾/);
 assert.match($('person-log').innerHTML,/5 ₾/);
 c.ledger.entries=[];
 c.renderPeople();
 assert.doesNotMatch($('people').innerHTML,/seat-details/);
});

test('history distinguishes voluntary exits from busts independently of monetary results',()=>{
 const gameBase={...base,p:5,key:'game'};
 const ledger={key:'game',entries:[exit(1,1000),exit(2,2000),exit(3,3000),exit(4),{kind:'rebuy',player:5,amount:1000,rows:[{denom:5,count:100}]}]};
 const {context:c,$}=harness(ledger,gameBase);
 $('history').parentElement=$('roster');
 c.ledgerEntries=()=>ledger.entries;c.seats=()=>M.accounts(gameBase,ledger).people;
 c.updateGame=()=>{};c.number=String;
 vm.runInContext(segment('function renderLedger(){','let buyAutoAmount'),c);
 c.renderLedger();
 const rows=$('rebuy-ledger').innerHTML.split('<div class="op-row ').slice(1).reverse();
 for(const row of rows.slice(0,3)){assert.match(row,/^out cash-out/);assert.match(row,/>Вышел</);}
 assert.match(rows[0],/op-amount negative">-10 ₾/);
 assert.match(rows[1],/op-amount ">0 ₾/);
 assert.match(rows[2],/op-amount positive">\+10 ₾/);
 assert.match(rows[3],/^out"/);assert.match(rows[3],/>Вылетел</);
 assert.match(rows[4],/^in"/);assert.match(rows[4],/>Докупка</);
 const css=fs.readFileSync(__dirname+'/styles.css','utf8');
 assert.match(css,/\.op-row\.cash-out \.op-type\{color:var\(--text\)\}/);
 assert.match(css,/\.op-row\.out \.op-type\{color:var\(--err\)\}/);
});
