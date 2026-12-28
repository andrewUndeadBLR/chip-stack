const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./calculator.js');
const source=fs.readFileSync(__dirname+'/app.js','utf8');
const start=source.indexOf('let buyAutoAmount=null'),end=source.indexOf("$('rebuy-ledger').addEventListener",start);
const script=source.slice(start,end);
const denoms=[5,10,20,25,50,100],counts=[10,10,10,10,8,0];
const rows=denoms.map((denom,i)=>({denom,count:counts[i],unitCents:denom*2,subtotalCents:denom*2*counts[i]}));
const base={p:5,cents:2000,rate:2,rows,chips:48,key:'fixed'};
const stock=Object.fromEntries(rows.map(r=>[r.denom,Math.max(100,r.count*6)]));
function harness(mode='rebuy',rbase=base,supply=stock){
 const ledger={key:rbase.key,entries:[],names:{}},nodes=new Map();
 const $=id=>{
   if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',innerHTML:'',hidden:false,attributes:{},listeners:{},
     classList:{add(){},remove(){}},setAttribute(k,v){this.attributes[k]=v},addEventListener(k,f){this.listeners[k]=f}});
   return nodes.get(id);
 };
 const c={M,$,currentBase:rbase,ledger,buyMode:mode,recipientId:mode==='rebuy'?2:null,playing:true,buy:{hidden:false},rebuyPreview:null,
   seats:()=>M.accounts(rbase,ledger).people,ledgerEntries:()=>ledger.entries,activeStock:()=>supply,
   money:n=>n/100+' ₾',rateMoney:n=>n/100+' ₾',number:String,chipHTML:d=>'<b>'+d+'</b>',countHTML:r=>'<strong class="quantity">'+r.count+'</strong>',
   changeGame:f=>f(),resetFinals:()=>true,saveLedger(){},view:'roster',document:{querySelector:()=>null},closeBuy(){},redraw(){},nextPlayerName:()=>'Новый'};
 vm.createContext(c);vm.runInContext(script,c);
 return {c,$,ledger,preset(n){$('rebuy-presets').listeners.click({target:{closest:()=>({dataset:{rebuyCents:String(n)}})}})},
  confirm(){$('rebuy-output').listeners.click({target:{closest:()=>({})}})}};
}
test('full repeat returns complete data including omitted denominations and shape',()=>{
 const r=M.issue(rows,2000,2,Object.fromEntries(denoms.map(d=>[d,100])));
 assert.ok(r.ok);assert.equal(r.chips,48);assert.equal(r.total,2000);assert.equal(r.nominal,1000);
 assert.deepEqual(r.omitted,[100]);assert.equal(r.pyramid,'relaxed');
 assert.deepEqual(r.rows,rows.filter(r=>r.count));
 const single=M.issue([{denom:5,count:0},{denom:100,count:10}],2000,2,{5:0,100:10});
 assert.equal(single.pyramid,'single');assert.deepEqual(single.omitted,[5]);
 const inverted=M.issue([{denom:5,count:2},{denom:10,count:99}],2000,2,{5:10,10:99});
 assert.equal(inverted.pyramid,'exact');assert.deepEqual(inverted.omitted,[]);
});
test('click full stack preset renders rows and confirmation before modifying bank',()=>{
 const {c,$,ledger,preset,confirm}=harness();
 c.renderRebuy();
 assert.match($('rebuy-output').innerHTML,/Введи сумму докупки/);
 assert.match($('rebuy-presets').innerHTML,/data-rebuy-cents="2000">Полный стек · 20 ₾/);
 preset(2000);
 assert.equal($('rebuy-amount').value,'20');assert.equal($('buy-stack').value,'1000');
 assert.match($('rebuy-output').innerHTML,/rebuy-table/);
 assert.match($('rebuy-output').innerHTML,/48 шт\./);
 assert.doesNotMatch($('rebuy-output').innerHTML,/Без номиналов/);
 assert.match($('rebuy-output').innerHTML,/id="record-rebuy"/);
 assert.doesNotMatch($('rebuy-output').innerHTML,/Введи сумму докупки/);
 assert.equal(M.gameTotals(base,ledger.entries).bank,10000);
 confirm();assert.equal(ledger.entries.length,1);assert.equal(ledger.entries[0].player,2);
 assert.equal(M.gameTotals(base,ledger.entries).bank,12000);
 assert.deepEqual(Array.from(ledger.entries[0].rows,x=>[x.denom,x.count]),rows.filter(x=>x.count).map(x=>[x.denom,x.count]));
});
test('manual amount, stack edit, partial preset and a new player render without missing metadata',()=>{
 for(const mode of ['rebuy','join']){
   const {c,$,ledger,preset}=harness(mode);
   $('rebuy-amount').value='20';$('rebuy-amount').listeners.input();
   assert.match($('rebuy-output').innerHTML,/id="record-rebuy"/);
   $('buy-stack').value='1000';$('buy-stack').listeners.input();
   assert.match($('rebuy-output').innerHTML,/48 шт\./);
   preset(1000);assert.equal($('rebuy-amount').value,'10');assert.match($('rebuy-output').innerHTML,/id="record-rebuy"/);
   assert.equal(ledger.entries.length,0);
 }
});
test('full stack displays an alternative with limited stock, or a visible error when impossible',()=>{
 const supply=Object.fromEntries(rows.map(r=>[r.denom,r.count*base.p+(r.denom===100?10:0)]));
 const {c,$,preset}=harness('rebuy',base,supply);
 preset(2000);assert.match($('rebuy-output').innerHTML,/id="record-rebuy"/);assert.match($('rebuy-output').innerHTML,/10 шт\./);
 supply[100]=9;preset(2000);assert.doesNotMatch($('rebuy-output').innerHTML,/id="record-rebuy"/);assert.equal(c.rebuyPreview,null);
 assert.match($('rebuy-output').innerHTML,/Проверь сумму/);
});

test('precise issuance without pyramid does not show technical wording',()=>{
 const invertedRows=[{denom:5,count:2,unitCents:10,subtotalCents:20},{denom:10,count:99,unitCents:20,subtotalCents:1980}];
 const {c,$,ledger,preset}=harness('rebuy',{...base,rows:invertedRows,chips:101},{5:100,10:700});
 c.renderRebuy();preset(2000);
 assert.match($('rebuy-output').innerHTML,/101 шт\./);
 assert.doesNotMatch($('rebuy-output').innerHTML,/Точная выдача без пирамиды|Сумму можно выдать одним номиналом/);
 assert.equal(ledger.entries.length,0);
});
