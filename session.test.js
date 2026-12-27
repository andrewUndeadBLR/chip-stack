const test=require('node:test'),assert=require('node:assert/strict'),M=require('./calculator');
const base={p:2,cents:20,rate:1,rows:[{denom:5,count:2},{denom:10,count:1}]};
const play=(finals,entries=[],mode='net')=>M.settlement(base,{finals,entries,mode});
const event=(kind,player,n,paid=false)=>({kind,player,amount:n*5,paid,rows:n?[{denom:5,count:n}]:[]});
const all={5:4,10:2};
test('direct payments and cash bank are mutually exclusive',()=>{
 const scores={1:all,2:{}};
 assert.deepEqual(play(scores).transfers,[{from:2,to:1,amount:20}]);
 assert.deepEqual(play(scores,[],'bank').transfers,[{from:0,to:1,amount:40}]);
 assert.deepEqual(play({1:{5:2,10:1},2:{5:2,10:1}}).transfers,[]);
});
test('incomplete or invalid stacks never generate payments',()=>{
 for(const count of [-1,1.2,'1e0','-0',5,'oops']){
   const r=play({1:all,2:{5:count}});
   assert.ok(!r.ok);assert.equal(r.transfers.length,0);
 }
 assert.equal(play({1:all}).pending,1);
 assert.ok(play({1:all,2:{}}).ok);
});
test('equal monetary totals with incorrect physical denominations are blocked',()=>{
 const result=play({1:{5:3,10:1},2:{5:3}});
 assert.equal(result.gap,0);assert.deepEqual(result.diff,{5:-2,10:1});assert.ok(!result.ok);
 assert.deepEqual(result.transfers,[]);
});
test('shortage and excess are reported separately',()=>{
 assert.equal(play({1:{5:3,10:2},2:{}}).gap,5);
 assert.equal(play({1:all,2:{5:3}}).gap,-15);
});
test('paid early exit can never receive another transfer',()=>{
 const r=play({2:{5:2,10:2}},[event('exit',1,2,true)]);
 assert.equal(r.paid,10);assert.equal(r.mode,'bank');assert.equal(r.bank,40);
 assert.deepEqual(r.transfers,[{from:0,to:2,amount:30}]);
});
test('unpaid early exit participates in final settlements',()=>{
 const e=[event('exit',1,2)];
 assert.deepEqual(play({2:{5:2,10:2}},e).transfers,[{from:1,to:2,amount:10}]);
 assert.equal(play({2:{5:2,10:2}},e,'bank').transfers.length,2);
});
test('redeal returned chips and undo with idempotent replay',()=>{
 const s={5:4,10:2},entries=[event('exit',1,3,true)];
 assert.deepEqual(M.remainingStock(s,base.rows,2,entries),{5:3,10:0});
 entries.push(event('join',null,2),event('rebuy',3,1));
 assert.deepEqual(M.remainingStock(s,base.rows,2,entries),{5:0,10:0});
 assert.deepEqual(M.gameTotals(base,entries),{bank:55,players:2,issued:all});
 const finals={2:all,3:{}};
 assert.equal(play(finals,entries).people[2].bought,15);
 assert.deepEqual(play(finals,entries),play(finals,JSON.parse(JSON.stringify(entries))));
 entries.pop();entries.pop();entries.pop();
 assert.deepEqual(M.gameTotals(base,entries),{players:2,bank:40,issued:all});
});
test('unknown old rebuys block settlement until assigned',()=>{
 const entries=[event('rebuy',undefined,1)],finals={1:all,2:{5:1}};
 assert.equal(play(finals,entries).unassigned.length,1);
 assert.equal(play(finals,entries).transfers.length,0);
 entries[0].player=2;assert.ok(play(finals,entries).ok);
});
test('a player cannot receive a rebuy after exit',()=>{
 const r=play({2:{5:5,10:2}},[event('exit',1,0),event('rebuy',1,1)]);
 assert.ok(!r.ok);
});
test('one player, all exited, split stacks, fractional rates',()=>{
 const r=M.settlement({...base,p:1},{entries:[{kind:'exit',player:1,paid:true,amount:20,rows:base.rows}]});
 assert.ok(r.ok);assert.deepEqual(r.transfers,[]);
 const b={...M.splitStack([5,10],20,3,{5:10,10:2}),p:3,cents:20};
 assert.ok(M.settlement(b,{entries:[],finals:{1:{5:8,10:2},2:{},3:{}}}).ok);
 assert.ok(M.settlement({p:2,cents:1,rate:.0001,rows:[{denom:10000,count:1}]},{entries:[],finals:{1:{10000:2},2:{}}}).ok);
});
test('10,000 deterministic games preserve chip stocks, personal balances and transfers',()=>{
 let seed=594;
 const rnd=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
 for(let k=0;k<10000;k++){
   const p=2+rnd(28),b={...base,p},entries=[],costs=Array(p).fill(20);
   const mode=k%2?'bank':'net';
   let count=p*2,paid=0;
   for(let j=0;j<k%9;j++){
     const n=1+rnd(8),player=1+rnd(p);
     entries.push(event('rebuy',player,n));count+=n;costs[player-1]+=5*n;
   }
   if(k%3===0){entries.push(event('join',null,2));count+=2;costs.push(10)}
   const early=k%4!==0,n=early?rnd(count+1):0;
   if(early){if(mode==='bank'&&k%3)paid=n*5;entries.push(event('exit',1,n,paid>0));count-=n}
   const finals={},expected=Array(costs.length).fill(0);
   if(early)expected[0]=n*5;
   let tens=p;
   for(let i=early?1:0;i<costs.length;i++){
     const last=i===costs.length-1,f=last?count:rnd(count+1),t=last?tens:rnd(tens+1);
     finals[i+1]={5:f,10:t};count-=f;tens-=t;expected[i]=f*5+t*10;
   }
   const r=M.settlement(b,{entries,mode,finals,names:{1:'А',2:'А'}});
   assert.ok(r.ok);assert.equal(r.paid,paid);
   const cash=Array(costs.length).fill(0);
   for(const t of r.transfers){
     assert.ok(Number.isSafeInteger(t.amount)&&t.amount>0&&t.from!==t.to);
     if(t.from)cash[t.from-1]-=t.amount;
     cash[t.to-1]+=t.amount;
   }
   for(let i=0;i<costs.length;i++){
     assert.equal(r.people[i].net,expected[i]-costs[i]);
     assert.equal(cash[i],expected[i]-(mode==='net'?costs[i]:i===0?paid:0));
   }
 }
});
test('last survivor takes 100 GEL with 80 GEL profit without entering a stack',()=>{
 const b={...base,p:5,cents:2000,rate:100};
 const ledger={entries:[1,2,3,4].map(i=>event('exit',i,0))};
 const r=M.settlement(b,ledger);
 assert.equal(r.winner,5);assert.equal(r.people[4].net,8000);
 assert.deepEqual(r.transfers,[{from:0,to:5,amount:10000}]);
 assert.equal(ledger.finals,undefined);
 ledger.mode='net';
 assert.deepEqual(M.settlement(b,ledger).transfers,[1,2,3,4].map(from=>({from,to:5,amount:2000})));
 ledger.entries.pop();assert.equal(M.settlement(b,ledger).winner,null);
});
test('survivor includes rebuys, and adding another player cancels automatic payout',()=>{
 const entries=[event('rebuy',1,3),event('rebuy',2,1),event('exit',1,0)];
 const r=play({},entries,'bank');
 assert.equal(r.winner,2);assert.equal(r.people[1].value,60);assert.equal(r.people[1].net,35);
 entries.push(event('join',null,2));assert.equal(play({},entries).winner,null);
 entries.push(event('exit',2,0));assert.equal(play({},entries).winner,3);
 entries.push(event('exit',3,0));assert.equal(play({},entries).winner,null);
});
test('solo start and unassigned rebuys do not award an automatic win',()=>{
 assert.equal(M.settlement({...base,p:1},{entries:[]}).winner,null);
 for(const entries of [[event('rebuy',null,2),event('exit',1,0)]]){
   const r=play({},entries);assert.equal(r.winner,null);assert.deepEqual(r.transfers,[]);
 }
});
function mixed(buyins,stock={}){
 const r=M.mixedStacks([5,10,20,25],buyins,2000,stock);
 assert.ok(r.ok);
 return {...r,p:buyins.length,buyins,cents:2000,nominal:r.bundles[0].nominal};
}
test('six full stacks and a half buy-in share a rate, conserve stock and settle for the short player',()=>{
 const stock={5:100,10:80,20:60,25:50};
 const b=mixed([2000,2000,2000,2000,2000,2000,1000],stock);
 assert.equal(M.gameTotals(b,[]).bank,13000);
 assert.equal(b.bundles.length,2);
 for(const g of b.bundles){
   assert.equal(g.rows.reduce((s,r)=>s+r.subtotalCents,0),g.cents);
   assert.equal(g.nominal*b.rate,g.cents);
   assert.ok(g.rows.every((r,i)=>!i||r.count<=g.rows[i-1].count));
 }
 const left=M.remainingStock(stock,b.rows,b.p);
 b.rows.forEach((r,i)=>assert.equal(stock[r.denom]-left[r.denom],b.bundles[0].rows[i].count*6+b.bundles[1].rows[i].count));
 const entries=[1,2,3,4,5,6].map(id=>event('exit',id,0));
 const a=M.settlement(JSON.parse(JSON.stringify(b)),{entries});
 assert.equal(a.winner,7);assert.equal(a.people[6].net,12000);assert.equal(a.transfers[0].amount,13000);
});
test('custom initial amounts, join, rebuy, paid exit and undo',()=>{
 const b=mixed([1000,2000,3500]),entries=[];
 const add=(kind,player,amount)=>{
   const r=M.issue(b.rows,amount,b.rate,{});assert.ok(r.ok);
   entries.push({kind,player,amount,rows:r.rows});
 };
 add('join',null,1500);add('rebuy',1,1000);
 assert.deepEqual(M.accounts(b,{entries}).people.map(p=>p.bought),[2000,2000,3500,1500]);
 assert.equal(M.gameTotals(b,entries).bank,9000);
 entries.pop();
 const first=b.bundles.find(g=>g.cents===1000);
 entries.push({kind:'exit',player:1,amount:1000,paid:true,rows:first.rows});
 const finals={2:M.gameTotals(b,entries).issued,3:{},4:{}};
 const r=M.settlement(b,{entries,finals});
 assert.ok(r.ok);assert.equal(r.people[0].net,0);assert.equal(r.winner,null);
 assert.deepEqual(r.transfers,[{from:0,to:2,amount:7000}]);
});
test('mixed entries reject invalid and unreachable money, and exhausted stock',()=>{
 for(const v of [0,-1,500001,NaN,1,0.1])assert.equal(M.mixedStacks([5,10],[2000,v],2000).ok,false);
 assert.equal(M.mixedStacks([5,10],[2000,1000],2000,{5:1,10:0}).ok,false);
});
test('many seats including decimal and repeated amounts have exact chip values',()=>{
 for(const amounts of [[1050,2000,3525,1050],[10,2000],Array.from({length:30},(_,i)=>[1000,1500,2500][i%3])]){
  const b=mixed(amounts);
  const finals={};
  for(const g of b.bundles)for(const id of g.ids){
    finals[id]=Object.fromEntries(g.rows.map(r=>[r.denom,r.count]));
    assert.equal(M.stackValue(b,[],finals[id]).cents,amounts[id-1]);
  }
  const r=M.settlement(b,{entries:[],finals});
  assert.ok(r.ok);assert.ok(r.people.every(p=>p.net===0));
 }
});

test('paid or deferred exits leave only the residual bank to the last player',()=>{
 for(const paid of [true,false]){
   const r=play({},[event('exit',1,1,paid)],'bank');
   assert.equal(r.winner,2);assert.equal(r.people[1].value,35);
   assert.equal(r.transfers.length,paid?1:2);
 }
});
test('eight seats, 150 GEL, 20.50 paid by amount, six busts, undo and reload',()=>{
 const b=mixed([...Array(7).fill(2000),1000]);
 const entries=[{kind:'exit',player:1,amount:2050,paid:true,moneyOnly:true,rows:[]}];
 for(const player of [2,4,5,6,7,8])entries.push(event('exit',player,0));
 const r=M.settlement(b,JSON.parse(JSON.stringify({entries})));
 assert.equal(r.winner,3);assert.equal(r.people[2].net,10950);
 assert.deepEqual(r.transfers,[{from:0,to:3,amount:12950}]);
 assert.deepEqual(M.gameTotals(b,entries).issued,M.gameTotals(b,[]).issued);
 entries.pop();assert.equal(M.settlement(b,{entries}).winner,null);
 entries.push(event('exit',8,0));entries[0].amount=15001;
 assert.ok(!M.settlement(b,{entries}).ok);
});
test('partial amount and chip finals require exact money and no overdrawn denominations',()=>{
 const exit={kind:'exit',player:3,amount:13,paid:true,moneyOnly:true,rows:[]};
 const run=(n,v)=>M.settlement({...base,p:3},{entries:[exit],finals:{1:{5:n},2:{money:v}}});
 assert.ok(run(2,37).ok);assert.ok(!run(2,36).ok);assert.ok(!run(7,12).ok);
 assert.ok(!run(2,-1).ok);assert.ok(!run(2,37.1).ok);
});
test('seat labels distinguish namesakes including departed players without changing IDs',()=>{
 const ledger={entries:[event('join',null,2),event('exit',1,0)],names:{1:'Кирилл',3:'кирилл'}};
 const labels=()=>M.accounts(base,ledger).people.map(p=>p.displayName);
 assert.deepEqual(labels(),['Кирилл · №1','Игрок 2','кирилл · №3']);
 ledger.names[1]='Оля';
 assert.deepEqual(labels(),['Оля','Игрок 2','кирилл']);
 assert.equal(M.accounts(base,ledger).people[0].exit.amount,0);
});

test('cancel non-last rebuy and keep later exit, contributions and stock exact',()=>{
 const entries=[event('rebuy',1,2),event('rebuy',2,1),event('exit',1,0)];
 const ledger={entries,names:{1:'Ира'},endedAt:123,finals:{2:{money:55}}};
 const saved=JSON.stringify(ledger);
 const r=M.cancelOperation(base,ledger,0,{5:9,10:2});
 assert.ok(r.ok);
 assert.equal(JSON.stringify(ledger),saved);
 assert.deepEqual(r.ledger.entries,entries.slice(1));
 assert.equal(r.ledger.finals,undefined);assert.equal(r.ledger.endedAt,undefined);
 const result=M.settlement(base,r.ledger);
 assert.equal(result.winner,2);assert.equal(result.people[0].net,-20);assert.equal(result.people[1].net,20);
 assert.deepEqual(M.remainingStock({5:9,10:2},base.rows,2,r.ledger.entries),{5:4,10:0});
});
test('cancel joined seat only if independent, preserving later names and references',()=>{
 const entries=[event('join',null,1),event('join',null,2),event('rebuy',4,1),event('exit',1,0)];
 const ledger={entries,names:{3:'Уходит',4:'Остаётся'}};
 const r=M.cancelOperation(base,ledger,0);
 assert.ok(r.ok);assert.deepEqual(r.ledger.names,{3:'Остаётся'});
 assert.deepEqual(M.accounts(base,r.ledger).people.map(p=>[p.name,p.bought]),[['Игрок 1',20],['Игрок 2',20],['Остаётся',15]]);
 assert.equal(r.ledger.entries[1].player,3);
 const defaults=M.cancelOperation(base,{entries},0);
 assert.equal(M.accounts(base,defaults.ledger).people[2].name,'Игрок 4');
 assert.equal(M.cancelOperation(base,ledger,1).reason,'dependent');
 assert.equal(M.cancelOperation(base,{entries:[entries[0],event('exit',3,0)]},0).reason,'dependent');
 assert.equal(M.cancelOperation(base,{entries:[entries[0],event('rebuy',null,1)]},0).reason,'dependent');
});
test('cancel cannot invalidate intervening payouts or re-use returned chips',()=>{
 const payout={kind:'exit',player:1,amount:45,rows:[],paid:true,moneyOnly:true};
 const a={entries:[event('rebuy',2,2),payout,event('rebuy',2,4)]};
 assert.equal(M.cancelOperation(base,a,0).reason,'bank');
 const b={entries:[event('exit',1,2),event('join',null,2)]};
 assert.equal(M.cancelOperation(base,b,0,{5:4,10:2}).reason,'stock');
 const c={entries:[event('rebuy',2,2),event('exit',1,5),event('rebuy',2,4)]};
 assert.equal(M.cancelOperation(base,c,0).reason,'chips');
 assert.equal(M.cancelOperation(base,{entries:[event('exit',1,0)]},0).ok,true);
});
test('cancel intermediate exit cannot exceed 30 active players',()=>{
 const b={...base,p:30};
 const ledger={entries:[event('exit',1,0),event('join',null,1)]};
 assert.equal(M.cancelOperation(b,ledger,0).reason,'players');
});

test('last survivor completes the game but the highest net cash result wins',()=>{
 const b={p:2,cents:2000,rate:1,rows:[{denom:5,count:400}]};
 const ledger={entries:[{kind:'exit',player:1,amount:4000,paid:true,moneyOnly:true,rows:[]}],mode:'bank'};
 const r=M.settlement(b,ledger);
 assert.ok(r.completed);assert.equal(r.winner,1);assert.deepEqual(r.leaders,[1]);
 assert.deepEqual(r.people.map(p=>p.net),[2000,-2000]);assert.deepEqual(r.transfers,[]);
 const tie=M.settlement(b,{entries:[{...ledger.entries[0],amount:2000}]});
 assert.ok(tie.completed);assert.equal(tie.winner,null);assert.deepEqual(tie.leaders,[1,2]);
 assert.deepEqual(tie.transfers,[{from:0,to:2,amount:2000}]);
 const manual=M.settlement(b,{entries:[],finals:{1:{money:3000},2:{money:1000}}});
 assert.ok(manual.ok);assert.equal(manual.completed,false);assert.deepEqual(manual.leaders,[1]);
});

test('cash-out of the entire remaining bank completes the game even with several active seats',()=>{
 const b={p:4,cents:2000,rate:2,rows:[{denom:5,count:200}]};
 const entry={kind:'exit',player:4,amount:8000,rows:[],paid:true,moneyOnly:true};
 const ledger={entries:[entry]};
 const r=M.settlement(b,ledger);
 assert.ok(r.ok&&r.completed&&r.exhausted);
 assert.equal(r.winner,4);assert.equal(r.pending,0);assert.equal(r.gap,0);
 assert.deepEqual(r.people.map(p=>[p.value,p.net]),[[0,-2000],[0,-2000],[0,-2000],[8000,6000]]);
 assert.deepEqual(r.transfers,[]);assert.equal(r.paid,8000);
 assert.deepEqual(M.settlement(b,JSON.parse(JSON.stringify(ledger))),r);
 // The zero stacks are derived, not saved as additional exits.
 assert.equal(ledger.entries.length,1);assert.equal(ledger.finals,undefined);
 const undo=M.cancelOperation(b,ledger,0);
 assert.ok(undo.ok);assert.equal(M.settlement(b,undo.ledger).completed,false);
 assert.equal(M.gameTotals(b,undo.ledger.entries).players,4);
 const partial=M.settlement(b,{entries:[{...entry,amount:7999}]});
 assert.equal(partial.completed,false);assert.equal(partial.pending,3);
 const excessive=M.settlement(b,{entries:[{...entry,amount:8001}]});
 assert.equal(excessive.ok,false);assert.equal(excessive.completed,false);
});
test('exhausted bank includes earlier payouts and rebuys and supports chip-based exit',()=>{
 const b={p:5,cents:2000,rate:2,rows:[{denom:5,count:200}]};
 const earlier={kind:'exit',player:1,amount:1500,paid:true,moneyOnly:true,rows:[]};
 const rebuy={kind:'rebuy',player:3,amount:1000,rows:[{denom:5,count:100}]};
 const last={kind:'exit',player:5,amount:9500,paid:true,moneyOnly:true,rows:[]};
 const r=M.settlement(b,{entries:[earlier,rebuy,last]});
 assert.ok(r.ok&&r.completed);assert.equal(r.bank,11000);assert.equal(r.paid,11000);
 assert.deepEqual(r.people.map(p=>p.value),[1500,0,0,0,9500]);assert.equal(r.winner,5);
 assert.equal(r.people[2].net,-3000);assert.deepEqual(r.transfers,[]);
 const chipExit={kind:'exit',player:2,amount:10000,paid:true,rows:[{denom:5,count:1000}]};
 const chips=M.settlement(b,{entries:[chipExit]});
 assert.ok(chips.ok&&chips.completed);assert.equal(chips.winner,2);assert.deepEqual(chips.diff,{5:0});
 assert.deepEqual(chips.transfers,[]);
 const net=M.settlement(b,{mode:'net',entries:[{...chipExit,paid:false}]});
 assert.ok(net.ok&&net.completed);assert.equal(net.transfers.length,4);
 const bad=M.settlement(b,{entries:[{...chipExit,rows:[{denom:5,count:999}]}]});assert.equal(bad.ok,false);
});
