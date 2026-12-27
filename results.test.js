const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./calculator.js');
const source=fs.readFileSync(__dirname+'/app.js','utf8');
const template=fs.readFileSync(__dirname+'/template.html','utf8');
const segment=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const base={p:4,cents:2000,rate:2,rows:[{denom:5,count:200}]};
function harness(ledger){
 const confirmations=[];let approved=true;
 const nodes=new Map();
 const classes=new Set();
 const $=id=>{
   if(!nodes.has(id))nodes.set(id,{hidden:false,innerHTML:'',textContent:'',disabled:false,dataset:{},children:[],classList:{toggle(k,v){v?classes.add(k):classes.delete(k)}},querySelectorAll:()=>[],querySelector:()=>null,setAttribute(){},open:false});
   return nodes.get(id);
 };
 $('game').querySelector=()=>$('live-top');
 let writes=0,newGames=0;
 const context={M,$,currentBase:base,ledger,view:'roster',playing:true,counts:{},money:c=>c/100+' ₾',signed:c=>(c>0?'+':'')+c/100+' ₾',titleOf:p=>p.displayName,optionList:()=>'',document:{body:{classList:{toggle(k,v){v?classes.add(k):classes.delete(k)}}}},deal:$('deal'),closeBuy(){},tick(){},notify(){},saveTab(){},window:{scrollTo(){}},changeGame:f=>f(),writeGame(){writes++},nextGame(){newGames++},activeStock:()=>({}),renderDistribution(){},alert(message){throw Error(message)},confirm(message){confirmations.push(message);return approved}};
 context.renderRebuy=()=>{if(context.view==='results')context.renderResults()};
 context.redraw=context.renderRebuy;
 vm.createContext(context);
 vm.runInContext(segment('function isFinished(', 'function nextPlayerName(')+segment('function renderResults(', 'function draftFinals(')+segment("$('take-rest').onclick=", 'function renderLedger(')+segment('function showView(', 'function openGame(')+segment("$('finish-review').onclick=", "$('quick-finish').onclick="),context);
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
 assert.match($('scores').innerHTML,/Выплачено/);
 assert.match($('winner-result').innerHTML,/Игрок 3/);
 assert.match($('scores').innerHTML,/id="result-payout-2" data-payout-state="paid">10 ₾<small class="payout-paid">Выплачено/);
 assert.match($('scores').innerHTML,/id="result-payout-3" data-payout-state="due">45 ₾<small class="payout-due">К выплате/);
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
 assert.match($('scores').innerHTML,/id="result-payout-1" data-payout-state="paid">60 ₾/);
 assert.match($('scores').innerHTML,/id="result-payout-2" data-payout-state="paid">20 ₾/);
 assert.doesNotMatch($('scores').innerHTML,/data-payout-state="due"/);
 assert.match($('final-balance').textContent,/Все рассчитались/);
 assert.doesNotMatch(template,/id="payments"/);
});
