const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),M=require('./calculator.js');
const app=fs.readFileSync(__dirname+'/app.js','utf8');
const base={p:2,cents:20,rate:1,rows:[{denom:5,count:2},{denom:10,count:1}]};
const config={stock:{},denoms:[5,10]},ledger={entries:[]};
test('exchange after another final stack preserves value and detects bad totals',()=>{
 const l={entries:[],finals:{2:{5:2}}};
 assert.equal(M.needsExchange(base,l,1,{10:3},false),true);
 l.finals[1]={10:3,exchanged:true};
 assert.equal(M.settlement(base,l).ok,true);
 l.finals[1][10]=4;
 assert.equal(M.settlement(base,l).ok,false);
});
test('early exchange, remaining stacks and undo',()=>{
 const b={...base,p:3},exit={kind:'exit',player:1,amount:40,paid:true,rows:[{denom:10,count:4}],exchanged:true};
 assert.ok(M.needsExchange(b,ledger,1,{10:4},true));
 const l={entries:[exit],finals:{2:{10:1},3:{10:1}}};
 assert.ok(M.settlement(b,l).ok);
 assert.equal(M.remainingStock({10:5},b.rows,b.p,l.entries)[10],5);
 assert.equal(M.settlement(b,M.cancelOperation(b,l,0).ledger).exchanged,false);
});
test('exchange of the entire bank ends the game',()=>{
 const r=M.settlement(base,{entries:[{kind:'exit',player:1,amount:40,paid:true,exchanged:true,rows:[{denom:10,count:4}]}]});
 assert.ok(r.ok&&r.completed&&r.exhausted);
});
test('exchange cannot hide nominal imbalance under fractional rounding',()=>{
 const b={...base,cents:1,rate:0.05,ratio:{anchor:1,target:20}};
 const l={entries:[],finals:{1:{10:3,exchanged:true},2:{5:2}}};
 assert.ok(M.settlement(b,l).ok);
 l.finals[2][5]=1;
 assert.equal(M.settlement(b,l).ok,false);
});
function storage(){
 const data=new Map(),ctx={M,sessionKey:'game',localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},$:()=>({})};
 vm.runInNewContext(app.slice(app.indexOf('const backupKey='),app.indexOf('function writeGame(')),ctx);
 return {ctx,data};
}
test('restore prior revision when current JSON is damaged',()=>{
 const {ctx,data}=storage();
 const raw=JSON.stringify({base,config,ledger,revision:1});
 ctx.persistGame(raw,null);ctx.persistGame(JSON.stringify({base,config,ledger,revision:2}),raw);
 data.set('game','{');
 vm.runInNewContext('let snapshot;'+app.slice(app.indexOf('let saved=null;'),app.indexOf("$('backup').onclick"))+'this.restored=saved;',ctx);
 assert.equal(ctx.restored.revision,1);assert.equal(data.get('game'),raw);
});
test('restore rejects corrupt data and accepts mixed buy-ins',()=>{
 const {ctx}=storage();
 assert.equal(ctx.readGame('{}'),null);
 assert.equal(ctx.readGame(JSON.stringify({base:{...base,p:-1},config,ledger})),null);
 const buyins=[2000,2000,1000],c={denoms:[5,10,20,25,50,100],stock:{}};
 const b={...M.adaptiveOpening(c.denoms,buyins,2000,{},2),p:3,cents:2000,buyins};
 assert.ok(ctx.readGame(JSON.stringify({base:b,config:c,ledger})));
});
test('table collapses unused rows and removes missing stock column',()=>{
 const tr=()=>({lastElementChild:{remove(){this.removed=true}},querySelector(){return null}});
 const rows=[tr(),tr()],button={},table={rows,tBodies:[{rows}],classList:{remove(){},add(){}},after(){}};
 const ctx={M,config,currentBase:{rows:[base.rows[0],{denom:10,count:0}]},ledgerEntries:()=>[],renderDistributionRows(){},
 $:()=>({querySelector:()=>table,querySelectorAll:()=>[]}),document:{createElement:()=>Object.assign(button,{setAttribute(){}})}};
 vm.runInNewContext(app.slice(app.indexOf('function renderDistribution('),app.indexOf('function renderDistributionRows(')),ctx);
 ctx.renderDistribution();assert.ok(rows.every(r=>r.lastElementChild.removed));assert.ok(rows[1].hidden);button.onclick();assert.equal(rows[1].hidden,false);
});
test('calculation cache is bounded and ignores worker responses from stale input',()=>{
 let timer,instance,calls=0;
 const ctx={currentBase:base,$:()=>({}),status(){},playing:false,calc(){calls++},setTimeout:f=>{timer=f},document:{scripts:[{textContent:'const BASIC_DENOMINATIONS ='}]},Blob,URL,Worker:class{constructor(){instance=this} postMessage(){}}};
 vm.runInNewContext(app.slice(app.indexOf('const solutions='),app.indexOf('function calc(')),ctx);
 ctx.queueOpening('old',{},false,0);timer();vm.runInNewContext('task++',ctx);instance.onmessage({data:{ok:true}});
 assert.equal(calls,0);for(let i=0;i<20;i++)ctx.cacheResult(i,{});
 assert.equal(vm.runInNewContext('solutions.size',ctx),12);
});
