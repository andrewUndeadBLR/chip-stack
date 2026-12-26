const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./calculator.js');
const source=fs.readFileSync(__dirname+'/app.js','utf8');
const template=fs.readFileSync(__dirname+'/template.html','utf8');
const segment=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const base={p:4,cents:2000,rate:2,rows:[{denom:5,count:200}]};
function harness(ledger){
 const nodes=new Map();
 const classes=new Set();
 const $=id=>{
   if(!nodes.has(id))nodes.set(id,{hidden:false,innerHTML:'',textContent:'',disabled:false,dataset:{},children:[],classList:{toggle(k,v){v?classes.add(k):classes.delete(k)}},querySelectorAll:()=>[],querySelector:()=>null,setAttribute(){},open:false});
   return nodes.get(id);
 };
 $('game').querySelector=()=>$('live-top');
 let writes=0,newGames=0;
 const context={M,$,currentBase:base,ledger,view:'roster',playing:true,counts:{},money:c=>c/100+' ₾',signed:c=>(c>0?'+':'')+c/100+' ₾',titleOf:p=>p.displayName,optionList:()=>'',document:{body:{classList:{toggle(k,v){v?classes.add(k):classes.delete(k)}}}},deal:$('deal'),closeBuy(){},tick(){},notify(){},saveTab(){},window:{scrollTo(){}},changeGame:f=>f(),writeGame(){writes++},nextGame(){newGames++}};
 context.renderRebuy=()=>{if(context.view==='results')context.renderResults()};
 context.redraw=context.renderRebuy;
 vm.createContext(context);
 vm.runInContext(segment('function isFinished(', 'function nextPlayerName(')+segment('function renderResults(', 'function draftFinals(')+segment("$('take-rest').onclick=", 'function renderLedger(')+segment('function showView(', 'function openGame(')+segment("$('finish-review').onclick=", "$('quick-finish').onclick="),context);
 return {context,$,classes,writes:()=>writes,newGames:()=>newGames};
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
 assert.doesNotMatch($('payments').innerHTML,/Игрок 2/);
 assert.equal(newGames(),0);
 $('result-corrections').onclick();assert.equal(c.view,'corrections');assert.equal($('roster').hidden,false);assert.equal($('history').open,true);assert.equal($('end').hidden,true);
 $('back-results').onclick();assert.equal(c.view,'results');
 $('finish-review').onclick();assert.equal(newGames(),1);
});
test('automatic completion opens the same compact results and correction remains accessible',()=>{
 const {context:c,$}=harness({entries:[exit(1),exit(2),exit(3)]});
 c.showView('roster');
 assert.equal(c.view,'results');
 assert.match($('winner-result').innerHTML,/Игрок 4/);
 assert.match($('scores').innerHTML,/final-table/);
 assert.equal($('modes').hidden,true);
 assert.equal($('resume').hidden,true);
 $('result-corrections').onclick();
 assert.equal(c.view,'corrections');
 assert.equal($('history').open,true);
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
 assert.doesNotMatch(template,/id="result-history"/);
 assert.match(source,/const parent=playing\?\$\('roster'\):\$\('legacy-history'\)/);
});
