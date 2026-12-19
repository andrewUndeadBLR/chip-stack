const test=require('node:test'),assert=require('node:assert/strict');
const M=require('./calculator.js');
test('parser supports decimal comma and rejects invalid precision',()=>{
 assert.equal(M.parseMoney('20,05'),2005);assert.equal(M.parseMoney('20.5'),2050);
 for(const s of ['0','-3','1.001','abc','5001','1e2',''])assert.equal(M.parseMoney(s),null)
});
test('exact stack and strict pyramid',()=>{
 const r=M.solve([25,5,10,20],2000,5);assert.equal(r.ok,true);
 assert.equal(r.total,2000);assert.equal(r.rows.length,4);
 assert.ok(r.rows.every((x,i)=>x.count>0&&(!i||r.rows[i-1].count>x.count)));
 assert.equal(r.rows.reduce((s,x)=>s+x.count*x.unitCents,0),2000);
 console.log(r.rows)
});
test('all seven denominations and exact amount',()=>{
 const r=M.solve(M.DENOMINATIONS,2000,1); assert.equal(r.ok,true);assert.equal(r.rows.length,7);assert.equal(r.total,2000)
});
test('impossible minimum, gap, empty and single denomination',()=>{
 assert.equal(M.solve([5,10,20,25],100,5).reason,'minimum');
 assert.equal(M.solve([15,25],56,1).reason,'exact');
 assert.equal(M.solve([],2000,5).reason,'denoms');
 assert.equal(M.solve([5],2000,5).rows[0].count,80);
});
test('exhaustive small targets match brute-force for each denomination subset',()=>{
 const all=M.DENOMINATIONS;
 for(let mask=1;mask<(1<<all.length);mask++){
   const ds=all.filter((_,i)=>mask&(1<<i));
   const seen=new Set();
   function visit(i,previous,sum){
     if(i===ds.length){seen.add(sum);return}
     for(let c=1;c<previous&&sum+c*ds[i]<=350;c++)visit(i+1,c,sum+c*ds[i]);
   }
   visit(0,71,0);
   for(let t=5;t<=350;t+=5){
     let r=M.solve(ds,t,1);
     assert.equal(r.ok,seen.has(t),JSON.stringify({ds,t,r}));
     if(r.ok){assert.equal(r.total,t);assert.ok(r.rows.every((x,i)=>x.count>0&&(!i||r.rows[i-1].count>x.count)))}
   }
 }
});
test('seven players: respects inventory and leaves exact remainders',()=>{
 const stock={5:100,10:80,20:60,25:50}, p=7, limits=M.stockLimits(stock,p);
 const r=M.solve([5,10,20,25],2000,5,{limits});
 assert.equal(r.ok,true);assert.equal(r.total,2000);
 assert.ok(r.rows.every((x,i)=>x.count*p<=stock[x.denom]&&(!i||r.rows[i-1].count>x.count)));
 assert.deepEqual(r.rows.map(x=>x.count),[14,9,7,4]);
});
test('reserve stacks respect the same stock constraint',()=>{
 const stock={5:100,10:80,20:60,25:50}, p=7,reserve=1;
 const result=M.alternatives([5,10,20,25],2000,'auto',{limits:M.stockLimits(stock,p,reserve)})[0];
 assert.ok(result);
 assert.ok(result.rows.every(x=>x.count*(p+reserve)<=stock[x.denom]));
 assert.equal(result.total,2000);
});
test('stock parser distinguishes zero from unknown',()=>{
 assert.equal(M.parseStock(''),null);assert.equal(M.parseStock('0'),0);assert.equal(M.parseStock('100'),100);
 for(const s of ['-1','1.5','foo','100000'])assert.ok(Number.isNaN(M.parseStock(s)));
 assert.deepEqual(M.stockLimits({5:'0',10:'100',20:''},7,1),{5:0,10:12});
 assert.equal(M.stockLimits({5:'x'},7),null);
 assert.equal(M.solve([5,10],100,1,{limits:{5:0}}).ok,false);
});
test('relaxed pyramid is explicit and can solve an otherwise impossible stack',()=>{
 assert.equal(M.solve([5,10],15,1,{limits:{5:1,10:1}}).ok,false);
 const r=M.solve([5,10],15,1,{limits:{5:1,10:1},strict:false});
 assert.equal(r.ok,true);assert.equal(r.strict,false);assert.deepEqual(r.rows.map(x=>x.count),[1,1]);
});
test('bounded solver matches brute force for randomized caps and every small target',()=>{
 let seed=42;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let run=0;run<140;run++){
  const ds=M.DENOMINATIONS.filter(()=>random(3)>0);if(!ds.length)continue;
  const caps=Object.fromEntries(ds.map(d=>[d,random(9)]));
  for(const strict of [true,false]){
   const gap=strict?1:0, sums=new Set();
   function enumerate(i,previous,sum){
    if(i===ds.length){sums.add(sum);return}
    for(let c=1;c<=Math.min(caps[ds[i]],previous-gap);c++)enumerate(i+1,c,sum+c*ds[i]);
   }
   enumerate(0,Infinity,0);
   for(let t=5;t<=400;t+=5){
    const r=M.solve(ds,t,1,{limits:caps,strict});
    assert.equal(r.ok,sums.has(t),JSON.stringify({ds,caps,strict,t,r}));
    if(r.ok){
     assert.equal(r.total,t);
     assert.ok(r.rows.every((x,i)=>x.count<=caps[x.denom]&&x.count>=1&&(!i||r.rows[i-1].count-x.count>=gap)));
    }
   }
  }
 }
});
test('nominal stack differs from physical chip count and exact money',()=>{
 const r=M.solve([5,10,20,25,50,100],2000,2);
 assert.equal(r.ok,true);
 assert.equal(M.nominalTotal(r.rows),1000);
 assert.equal(r.total,2000);
 assert.notEqual(r.chips,M.nominalTotal(r.rows));
});
test('partial buy-in keeps the original rate and uses available denominations',()=>{
 const r=M.solveRebuy([5,10,20,25,50,100],700,2,{100:3,50:2});
 assert.equal(r.ok,true);assert.equal(r.nominal,350);assert.equal(r.total,700);assert.equal(r.chips,4);
 assert.deepEqual(r.rows.map(x=>[x.denom,x.count]),[[50,1],[100,3]]);
 assert.equal(M.solveRebuy([5,10],7,2).reason,'step');
 assert.equal(M.solveRebuy([5,10],30,2,{5:1,10:0}).ok,false);
});
test('remaining stock accounts for initial stack and several recorded rebuys',()=>{
 const initial=M.solve([5,10,20,25],2000,5,{limits:M.stockLimits({5:100,10:80,20:60,25:50},7)});
 const stock={5:100,10:80,20:60,25:50};
 const before=M.remainingStock(stock,initial.rows,7);
 assert.deepEqual(before,{5:2,10:17,20:11,25:22});
 const r=M.solveRebuy([5,10,20,25],1000,initial.rate,before);
 assert.ok(r.ok);assert.equal(r.total,1000);assert.equal(r.nominal,200);
 const after=M.remainingStock(stock,initial.rows,7,[{amount:r.total,rows:r.rows}]);
 assert.ok(r.rows.every(row=>after[row.denom]===before[row.denom]-row.count));
 assert.equal(M.remainingStock({5:100},initial.rows,7)[10],undefined);
});
test('rebuy solver finds minimum physical chip count under finite stock',()=>{
 let seed=12; const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let run=0;run<100;run++){
  const ds=M.DENOMINATIONS.filter(()=>rnd(3)>0);if(!ds.length)continue;
  const limits=Object.fromEntries(ds.map(d=>[d,rnd(5)])),best=new Map();
  function enumerate(i,sum,count){
   if(i===ds.length){best.set(sum,Math.min(best.get(sum)??Infinity,count));return}
   for(let n=0;n<=limits[ds[i]];n++)enumerate(i+1,sum+n*ds[i],count+n);
  }
  enumerate(0,0,0);
  for(let t=5;t<=300;t+=5){
   const r=M.solveRebuy(ds,t,1,limits);
   assert.equal(r.ok,best.has(t),JSON.stringify({ds,limits,t,r}));
   if(r.ok){assert.equal(r.chips,best.get(t));assert.equal(r.nominal,t);assert.ok(r.rows.every(x=>x.count<=limits[x.denom]))}
  }
 }
});
