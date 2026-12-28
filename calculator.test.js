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
 const r=M.solve(M.BASIC_DENOMINATIONS,2000,1); assert.equal(r.ok,true);assert.equal(r.rows.length,7);assert.equal(r.total,2000)
});
test('impossible minimum, gap, empty and single denomination',()=>{
 assert.equal(M.solve([5,10,20,25],100,5).reason,'minimum');
 assert.equal(M.solve([15,25],56,1).reason,'exact');
 assert.equal(M.solve([],2000,5).reason,'denoms');
 assert.equal(M.solve([5],2000,5).rows[0].count,80);
});
test('exhaustive small targets match brute-force for each denomination subset',()=>{
 const all=M.BASIC_DENOMINATIONS;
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
 assert.deepEqual(r.rows.map(x=>x.count),[14,11,6,4]);
});
test('opening stacks respect stock for the actual player count',()=>{
 const stock={5:100,10:80,20:60,25:50}, p=8;
 const result=M.alternatives([5,10,20,25],2000,'auto',{limits:M.stockLimits(stock,p)})[0];
 assert.ok(result);
 assert.ok(result.rows.every(x=>x.count*p<=stock[x.denom]));
 assert.equal(result.total,2000);
});
test('stock parser distinguishes zero from unknown',()=>{
 assert.equal(M.parseStock(''),null);assert.equal(M.parseStock('0'),0);assert.equal(M.parseStock('100'),100);
 for(const s of ['-1','1.5','foo','100000'])assert.ok(Number.isNaN(M.parseStock(s)));
 assert.deepEqual(M.stockLimits({5:'0',10:'100',20:''},7),{5:0,10:14});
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
  const ds=M.BASIC_DENOMINATIONS.filter(()=>random(3)>0);if(!ds.length)continue;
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
test('partial buy-in keeps the original rate and forms a strict pyramid',()=>{
 const r=M.solveRebuy([5,10,20,25],1000,2);
 assert.equal(r.ok,true);assert.equal(r.nominal,500);assert.equal(r.total,1000);
 assert.equal(r.pyramid,'strict');assert.deepEqual(r.rows.map(x=>[x.denom,x.count]),[[5,24],[10,12],[20,8],[25,4]]);
 assert.equal(M.solveRebuy([5,10],7,2).reason,'step');
 assert.equal(M.solveRebuy([5,10],30,2,{5:1,10:0}).ok,false);
});
test('rebuy uses fewer denominations if the full pyramid is impossible',()=>{
 const r=M.solveRebuy([5,10,20,25],1000,5,{5:2,10:17,20:11,25:22});
 assert.ok(r.ok);assert.equal(r.pyramid,'strict');assert.deepEqual(r.omitted,[5]);
 assert.deepEqual(r.rows.map(x=>[x.denom,x.count]),[[10,7],[20,4],[25,2]]);
 assert.equal(r.total,1000);
 const zero=M.solveRebuy([5,10,20],100,1,{5:0,10:8,20:4});
 assert.ok(zero.ok);assert.deepEqual(zero.omitted,[5]);assert.equal(zero.pyramid,'strict');
});
test('rebuy explicitly distinguishes relaxed, single-denomination and impossible layouts',()=>{
 assert.equal(M.solveRebuy([5,10],15,1,{5:1,10:1}).ok,false);
 const relaxed=M.solveRebuy([5,10],15,1,{5:1,10:1},true);
 assert.equal(relaxed.pyramid,'relaxed');assert.deepEqual(relaxed.rows.map(x=>x.count),[1,1]);
 const single=M.solveRebuy([5,10],10,1,{5:0,10:1});
 assert.equal(single.pyramid,'single');assert.deepEqual(single.rows.map(x=>x.denom),[10]);
 // An exact but inverted combination is never labeled a pyramid or returned as such.
 assert.equal(M.solveRebuy([5,10],25,1,{5:1,10:2}).ok,false);
 assert.equal(M.solveRebuy([5,10],25,1,{5:1,10:2},true).ok,false);
});
test('remaining stock accounts for initial stack and several recorded rebuys',()=>{
 const initial=M.solve([5,10,20,25],2000,5,{limits:M.stockLimits({5:100,10:80,20:60,25:50},7)});
 const stock={5:100,10:80,20:60,25:50};
 const before=M.remainingStock(stock,initial.rows,7);
 assert.deepEqual(before,{5:2,10:3,20:18,25:22});
 const r=M.solveRebuy([5,10,20,25],1000,initial.rate,before);
 assert.ok(r.ok);assert.equal(r.total,1000);assert.equal(r.nominal,200);
 const after=M.remainingStock(stock,initial.rows,7,[{amount:r.total,rows:r.rows}]);
 assert.ok(r.rows.every(row=>after[row.denom]===before[row.denom]-row.count));
 assert.equal(M.remainingStock({5:100},initial.rows,7)[10],undefined);
});
test('rebuy picks the widest feasible strict pyramid, or authorized relaxed pyramid, or single denomination',()=>{
 let seed=12; const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let run=0;run<120;run++){
  const ds=M.BASIC_DENOMINATIONS.filter(()=>rnd(3)>0);if(!ds.length)continue;
  const limits=Object.fromEntries(ds.map(d=>[d,rnd(5)])),strictBest=new Map(),relaxedBest=new Map(),single=new Set();
  function enumerate(i,sum,counts){
   if(i===ds.length){
    const used=counts.filter(c=>c>0),n=used.length;
    if(n===1)single.add(sum);
    if(n>1&&used.every((c,j)=>!j||used[j-1]>c))strictBest.set(sum,Math.max(strictBest.get(sum)??0,n));
    if(n>1&&used.every((c,j)=>!j||used[j-1]>=c))relaxedBest.set(sum,Math.max(relaxedBest.get(sum)??0,n));
    return
   }
   for(let n=0;n<=limits[ds[i]];n++)enumerate(i+1,sum+n*ds[i],[...counts,n]);
  }
  enumerate(0,0,[]);
  for(const allowEqual of [false,true])for(let t=5;t<=300;t+=5){
   const r=M.solveRebuy(ds,t,1,limits,allowEqual);
   const strict=strictBest.get(t),relaxed=allowEqual&&relaxedBest.get(t);
   const width=strict||relaxed||(single.has(t)?1:0);
   assert.equal(r.ok,!!width,JSON.stringify({ds,limits,t,r,allowEqual}));
   if(r.ok){
    assert.equal(r.rows.length,width);assert.equal(r.nominal,t);assert.equal(r.total,t);
    assert.equal(r.pyramid,strict?'strict':relaxed?'relaxed':'single');
    assert.ok(r.rows.every((x,i)=>x.count<=limits[x.denom]&&x.count>0&&(!i||r.rows[i-1].count-x.count>=(allowEqual?0:1))));
   }
  }
 }
});
test('money input accepts three and four digits, decimal separator, pasted grouping and an unfinished decimal',()=>{
 for(const [s,cents] of [['100',10000],['100,25',10025],['1234.56',123456],['5 000',500000],['1\u202f234,50',123450],['20,',2000],['.5',50]])assert.equal(M.parseMoney(s),cents,s);
 for(const s of ['5000,01','12345678','1,2,3','1,234','0','-100'])assert.equal(M.parseMoney(s),null,s);
});
test('exact fallback is bounded and never represented as a pyramid',()=>{
 const caps={5:1,10:2};
 assert.equal(M.solveRebuy([5,10],25,1,caps).ok,false);
 const r=M.solveExactChange([5,10],25,1,caps);
 assert.equal(r.ok,true);assert.equal(r.pyramid,'exact');assert.equal(r.total,25);
 assert.deepEqual(r.rows.map(x=>[x.denom,x.count]),[[5,1],[10,2]]);
 assert.equal(M.solveExactChange([5,10],30,1,caps).ok,false);
});
test('exact fallback agrees with exhaustive bounded change',()=>{
 let seed=17;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let run=0;run<80;run++){
   const d=M.BASIC_DENOMINATIONS.filter(()=>random(3)>0);if(!d.length)continue;
   const caps=Object.fromEntries(d.map(v=>[v,random(5)])),best=new Map();
   function brute(i,sum,n){if(i===d.length){best.set(sum,Math.min(best.get(sum)??Infinity,n));return}for(let c=0;c<=caps[d[i]];c++)brute(i+1,sum+c*d[i],n+c)}
   brute(0,0,0);
   for(let t=5;t<=300;t+=5){
     const r=M.solveExactChange(d,t,1,caps);assert.equal(r.ok,best.has(t));
     if(r.ok){assert.equal(r.chips,best.get(t));assert.equal(r.total,t);assert.ok(r.rows.every(x=>x.count<=caps[x.denom]))}
   }
 }
});
test('large partial buy-ins preserve exact total at the original rate',()=>{
 for(const amount of [10000,10025,123450,500000]){
  const r=M.solveRebuy([5,10,20,25,50,100],amount,5);
  assert.ok(r.ok);assert.equal(r.total,amount);assert.equal(r.nominal,amount/5);
  assert.ok(r.rows.every((x,i)=>!i||r.rows[i-1].count>x.count));
 }
});
test('production HTML includes the exact current calculation code and stylesheet',()=>{
 const fs=require('node:fs');const {execFileSync}=require('node:child_process');
 execFileSync(process.execPath,['build.cjs','--check'],{cwd:__dirname});
 const html=fs.readFileSync(__dirname+'/index.html','utf8');
 assert.ok(html.includes(fs.readFileSync(__dirname+'/calculator.js','utf8')));
 assert.ok(html.includes(fs.readFileSync(__dirname+'/app.js','utf8')));
 assert.ok(html.includes(fs.readFileSync(__dirname+'/styles.css','utf8')));
 assert.ok(!/<script[^>]+src=|<link[^>]+rel="stylesheet"/i.test(html));
});
test('seven players, 80 each: scale half and reproduce the full stack',()=>{
 const d=[5,10,25,50,100],stock=Object.fromEntries(d.map(v=>[v,80]));
 const base=M.solve(d,2000,2,{limits:M.stockLimits(stock,7)});
 const limits=M.remainingStock(stock,base.rows,7);
 assert.deepEqual(Object.values(limits),[17,24,31,38,52]);
 const half=M.solveRebuy(d,1000,2,limits,false,base.rows);
 assert.deepEqual(half.rows.map(r=>[r.denom,r.count]),[[10,5],[25,4],[50,3],[100,2]]);
 assert.equal(half.nominal,500);assert.equal(half.chips,14);
 assert.deepEqual(M.solveRebuy(d,2000,2,limits,false,base.rows).rows,base.rows);
 const after=M.remainingStock(stock,base.rows,7,[half]);
 assert.equal(after[5],17);
 for(const amount of [1000,2000]){
 const next=M.solveRebuy(d,amount,2,after,false,base.rows);
 assert.ok(next.ok);assert.equal(M.nominalTotal(next.rows)*2,amount);
 assert.ok(next.rows.every((r,i)=>r.count<=after[r.denom]&&(!i||r.count<next.rows[i-1].count)));
 }
});
test('full rebuy honors the original relaxed stack if permitted',()=>{
 const base=M.solve([5,10],15,1,{strict:false,limits:{5:1,10:1}});
 assert.deepEqual(M.solveRebuy([5,10],15,1,{},true,base.rows).rows,base.rows);
});
test('join and rebuy preserve initial rows and affect player count differently',()=>{
 const base={p:7,cents:2000,rate:2,rows:[{denom:5,count:9},{denom:10,count:8},{denom:25,count:7},{denom:50,count:6},{denom:100,count:4}]};
 const stock={5:80,10:80,25:80,50:80,100:80};
 const before=JSON.stringify(base);
 const entries=[];
 for(const kind of ['join','rebuy']){
   const r=M.solveRebuy([5,10,25,50,100],1000,2,M.remainingStock(stock,base.rows,7,entries),false,base.rows);
   assert.ok(r.ok);entries.push({kind,amount:r.total,rows:r.rows});
   const t=M.gameTotals(base,entries);assert.equal(t.players,8);assert.equal(t.bank,14000+entries.length*1000);
   assert.equal(M.stackValue(base,entries,t.issued).cents,t.bank);
   for(const d in stock)assert.equal(t.issued[d]+M.remainingStock(stock,base.rows,7,entries)[d],80);
 }
 entries.pop();assert.equal(M.gameTotals(base,entries).players,8);
 entries.pop();assert.equal(M.gameTotals(base,entries).players,7);
 assert.equal(JSON.stringify(base),before);
});
test('stack value validates physical counts against issued chips and uses game rate',()=>{
 const base={p:2,cents:40,rate:2,rows:[{denom:5,count:2},{denom:10,count:1}]};
 assert.deepEqual(M.stackValue(base,[],{5:'3',10:'2'}),{ok:true,chips:5,nominal:35,cents:70});
 for(const bad of ['5','1.5','-1','abc'])assert.equal(M.stackValue(base,[],{5:bad}).ok,false);
 assert.equal(M.stackValue(base,[],{}).cents,0);
});

test('standalone counter accepts exchanged chips beyond the issued quantities without changing the game',()=>{
 const base={p:7,cents:2000,rate:2,rows:[5,10,20,25,50,100].map(denom=>({denom,count:5}))};
 const counts={5:'50',10:'55',20:'50',25:'50',50:'50',100:'50'};
 const before=JSON.stringify(base);
 assert.deepEqual(M.countStack(base,counts),{ok:true,chips:305,nominal:10550,cents:21100});
 assert.equal(M.stackValue(base,[],counts).ok,false);
 assert.equal(JSON.stringify(base),before);
 assert.deepEqual(M.countStack(base,{25:'',100:'0'}),{ok:true,chips:0,nominal:0,cents:0});
 for(const bad of ['-1','1.5','abc','1e3','+1','1 0','9007199254740992'])
   assert.equal(M.countStack(base,{25:bad}).ok,false,bad);
 assert.equal(M.countStack(base,{100:'9007199254740991'}).reason,'range');
 assert.equal(M.countStack(base,{25:'1000000'}).cents,50000000);
 assert.deepEqual(M.countStack({rate:0.002,rows:[{denom:500},{denom:1000}]},{500:3,1000:4}),{ok:true,chips:7,nominal:5500,cents:11});
});

test('25 GEL, seven players: spread the extra value across denominations',()=>{
 const d=[5,10,15,20,25,50,100];
 const r=M.solve(d,2500,2);
 assert.equal(r.rate,2);
 assert.equal(r.chips*7,469);
 assert.equal(r.rows.reduce((s,x)=>s+x.denom*x.count,0),1250);
 assert.deepEqual(r.rows.map(x=>x.count),[16,14,12,10,8,5,2]);
 const limited=M.solve(d,2500,2,{limits:{5:14}});
 assert.ok(limited.ok && limited.rows[0].count<=14);
 assert.equal(M.nominalTotal(limited.rows),1250);
});

test('fixed 2 tetri rate scales opening stacks and rebuys proportionally',()=>{
 for(const d of [M.BASIC_DENOMINATIONS,[5,10,20,25],[5,10,25,50,100]]){
  for(const gel of [20,25,30,35,40,50,100]){
   const base=M.solve(d,gel*100,2);
   assert.equal(M.nominalTotal(base.rows),gel*50);
   const half=M.solveRebuy(d,gel*50,base.rate,{},false,base.rows);
   assert.equal(half.nominal,gel*25);
  }
 }
 assert.equal(M.solve(M.BASIC_DENOMINATIONS,3500,2,{limits:{5:10}}).ok,false);
 assert.equal(M.nominalTotal(M.solve(M.BASIC_DENOMINATIONS,3500,5).rows),700);
});
test('auto rate balances stacks and prices each chip proportionally',()=>{
 for(const [cents,rate,counts] of [[2000,2,[13,11,9,7,6,4,2]],[2500,2,[16,14,12,10,8,5,2]],[3500,5,[9,8,7,6,4,3,1]]]){
  const r=M.autoStack(M.BASIC_DENOMINATIONS,cents);
  assert.equal(r.rate,rate);
  assert.deepEqual(r.rows.map(x=>x.count),counts);
  assert.ok(r.rows.every(x=>x.unitCents===x.denom*rate));
  assert.equal(r.rows.reduce((s,x)=>s+x.subtotalCents,0),cents);
  const half=M.solveRebuy(M.BASIC_DENOMINATIONS,cents/2,r.rate,{},false,r.rows);
  assert.equal(half.nominal*rate,cents/2);
 }
});
test('automatic selection changes rate to respect inventory before relaxing',()=>{
 const d=[5,10,15,25,50,100],limits=M.stockLimits(Object.fromEntries(d.map(x=>[x,80])),7);
 assert.equal(M.solve(d,3500,1,{limits}).ok,false);
 const r=M.autoStack(d,3500,limits,true);
 assert.equal(r.rate,5);assert.equal(r.chips,35);assert.ok(r.strict);
 assert.ok(r.rows.every(x=>x.count*7<=80));
 assert.equal(M.autoStack(d,3500,{5:0}).ok,false);
 assert.equal(M.autoStack([5,10],15,{5:1,10:1}).ok,false);
 assert.equal(M.autoStack([5,10],15,{5:1,10:1},true).strict,false);
});
test('reject misplaced spaces while keeping valid pasted currency groups',()=>{
 for(const s of ['2 0','1 2','2 0 0','1 0,5 0','1  000','10,2 5'])assert.equal(M.parseMoney(s),null);
 for(const s of ['1 000,25','1\u00a0000,25','1\u202f000,25'])assert.equal(M.parseMoney(s),100025);
});
test('rebuy compares subsets including larger denominations',()=>{
 const d=[5,15,20,100],b=M.autoStack(d,3500,{5:11,15:11,20:11,100:11},true);
 const r=M.issue(b.rows,1750,b.rate,{5:38,15:52,20:59,100:66});
 assert.equal(r.chips,10);assert.equal(r.total,1750);
 assert.deepEqual(r.rows.map(x=>[x.denom,x.count]),[[5,6],[15,3],[100,1]]);
});
test('exact non-pyramid issue is available without a second calculation',()=>{
 const b=M.autoStack([5,15],1000,{5:13,15:13},true);
 const r=M.issue(b.rows,500,b.rate,{5:2,15:26});
 assert.equal(r.pyramid,'exact');assert.equal(r.total,500);
 assert.deepEqual(r.rows.map(x=>x.count),[2,6]);
});
test('presets use nearest reachable values and disappear for depleted stock',()=>{
 const b=M.autoStack(M.BASIC_DENOMINATIONS,2025,{},true);
 const presets=M.rebuyPresets(b.rows,2025,b.rate,{});
 assert.deepEqual(presets,[505,1010,1520,2025]);
 for(const amount of presets)assert.equal(M.issue(b.rows,amount,b.rate,{}).total,amount);
 assert.deepEqual(M.rebuyPresets([{denom:5}],2000,2,{5:0}),[]);
});
test('bounded presets match independent enumeration for every denomination set',()=>{
 for(let mask=1;mask<128;mask++){
  const d=M.BASIC_DENOMINATIONS.filter((_,i)=>mask>>i&1),limits={},sums=new Set([0]);
  for(const x of d){
   limits[x]=(x+mask)%4;
   for(const s of [...sums])for(let k=1;k<=limits[x];k++)if(s+x*k*5<=2000)sums.add(s+x*k*5);
  }
  const values=[...sums].filter(Boolean).sort((a,b)=>a-b);
  const expected=[...new Set([500,1000,1500,2000].map(c=>values.reduce((a,b)=>Math.abs(b-c)<Math.abs(a-c)?b:a,Infinity)).filter(Number.isFinite))];
  assert.deepEqual(M.rebuyPresets(d.map(denom=>({denom})),2000,5,limits),expected);
 }
});

test('additional denominations are opt-in and exactly valued',()=>{
 assert.deepEqual(M.EXTRA_DENOMINATIONS,[1,500,1000,5000,10000]);
 assert.equal(M.DENOMINATIONS.length,12);
 for(const d of M.EXTRA_DENOMINATIONS){
  const r=M.autoStack([d],2000,{},true);
  assert.ok(r.ok);assert.equal(r.total,2000);
  assert.equal(r.rows[0].denom,d);assert.ok(Number.isInteger(r.rows[0].unitCents));
 }
 assert.equal(M.solve([1,10000],2000,0.02).ok,false);
 assert.equal(M.autoStack([1,10000],2000,{},true).ok,false);
});

test('tournament denominations support fractional rate with exact integer chip values and rebuys',()=>{
 const d=[500,1000,5000,10000],r=M.autoStack(d,2000,{},true);
 assert.ok(r.ok);assert.equal(r.rate,0.02);
 assert.deepEqual(r.rows.map(x=>x.count),[16,12,8,4]);
 assert.deepEqual(r.rows.map(x=>x.unitCents),[10,20,100,200]);
 const half=M.issue(r.rows,1000,r.rate,{});
 assert.equal(half.total,1000);assert.deepEqual(half.rows.map(x=>x.count),[8,6,4,2]);
 assert.deepEqual(M.issue(r.rows,2000,r.rate,{}).rows,r.rows);
 const stock=Object.fromEntries(r.rows.map(x=>[x.denom,x.count*8]));
 const base={p:7,cents:2000,rate:r.rate,rows:r.rows};
 const limits=M.remainingStock(stock,r.rows,7);
 const result=M.issue(r.rows,1000,r.rate,limits);
 assert.ok(result.ok);assert.ok(result.rows.every(x=>x.count<=limits[x.denom]));
 const entries=[{kind:'rebuy',amount:1000,rows:result.rows}];
 assert.equal(M.gameTotals(base,entries).bank,15000);
 assert.equal(M.stackValue(base,entries,Object.fromEntries(result.rows.map(x=>[x.denom,x.count]))).cents,1000);
 assert.ok(M.rebuyPresets(r.rows,2000,r.rate,limits).every(c=>M.issue(r.rows,c,r.rate,limits).total===c));
});

test('mixed extra denominations honor finite inventory and cents across multiple buy-ins',()=>{
 for(const d of [[1,5,10,25,100],[25,100,500,1000],[500,1000,5000,10000],[1000,5000,10000]]){
  for(const amount of [1000,2000,2500,3500,10000]){
   const stock=Object.fromEntries(d.map(v=>[v,140]));const caps=M.stockLimits(stock,7);
   const r=M.autoStack(d,amount,caps,true);
   if(!r.ok)continue;
   assert.equal(r.rows.length,d.length);assert.equal(r.total,amount);
   assert.ok(r.rows.every((x,i)=>x.count<=caps[x.denom]&&x.count>0&&Number.isInteger(x.unitCents)&&(!i||r.rows[i-1].count>=x.count)));
   const remaining=M.remainingStock(stock,r.rows,7);
   for(const cents of M.rebuyPresets(r.rows,amount,r.rate,remaining)){
    const b=M.issue(r.rows,cents,r.rate,remaining);
    assert.ok(b.ok);assert.equal(b.total,cents);
    assert.ok(b.rows.every(x=>x.count<=remaining[x.denom]&&Number.isInteger(x.subtotalCents)));
   }
  }
 }
});

test('split deal uses actual quantities through rebuy, join, undo and reload',()=>{
 const stock={5:10,10:2},d=[5,10],p=3,cents=20;
 assert.equal(M.autoStack(d,cents,M.stockLimits(stock,p),true).ok,false);
 const base=JSON.parse(JSON.stringify({...M.splitStack(d,cents,p,stock),p,cents}));
 assert.deepEqual(base.groups.map(g=>g.players),[2,1]);
 assert.deepEqual(M.gameTotals(base,[]).issued,{5:8,10:2});
 const limits=M.remainingStock(stock,base.rows,p);
 assert.deepEqual(limits,{5:2,10:0});
 assert.equal(M.issue(base.rows,15,base.rate,limits).ok,false);
 const issue=M.issue(base.rows,5,base.rate,limits);
 assert.ok(issue.ok);
 const ledger=['join','rebuy'].map(kind=>({kind,amount:5,rows:issue.rows}));
 assert.deepEqual(M.gameTotals(base,ledger),{players:4,bank:70,issued:{5:10,10:2}});
 assert.deepEqual(M.remainingStock(stock,base.rows,p,ledger),{5:0,10:0});
 ledger.pop();
 assert.deepEqual(M.remainingStock(stock,base.rows,p,ledger),{5:1,10:0});
 assert.equal(M.stackValue(base,ledger,{5:10}).ok,false);
 assert.equal(M.stackValue(base,ledger,{5:9,10:2}).cents,65);
});
test('split deal refuses invalid inputs, unavailable values and impossible supplies',()=>{
 for(const s of [{5:0,10:50},{5:2,10:1},{5:-1},{5:'1.5'},{}])assert.ok(!M.splitStack([5,10],20,3,s).ok);
 for(const p of [1,0,2.5,31])assert.ok(!M.splitStack([5,10],20,p,{5:10,10:2}).ok);
 assert.ok(!M.splitStack([5,10],23,3,{5:10,10:2}).ok);
});
test('split deals conserve money and chips for different group sizes, unknown stocks and rates',()=>{
 let found=0;
 for(const p of [2,3,6,7,10,30])for(const cents of [20,500,2000,3500])for(const d of [[5,10],[5,10,20,25],[5,10,25,50,100],[500,1000]]){
   const stock={[d.at(-1)]:p-1,[d[0]]:p*25};
   const r=M.splitStack(d,cents,p,stock);
   if(!r.ok)continue;
   found++;
   assert.equal(r.groups.reduce((s,g)=>s+g.players,0),p);
   for(const g of r.groups){
     assert.equal(g.rows.reduce((s,x)=>s+x.count*x.unitCents,0),cents);
     const used=g.rows.filter(x=>x.count);
     assert.ok(used.every((x,i)=>Number.isInteger(x.count)&&x.count>0&&(!i||x.count<=used[i-1].count)));
   }
   const remaining=M.remainingStock(stock,r.rows,p);
   for(const [i,v] of d.entries()){
     const n=r.groups.reduce((s,g)=>s+g.players*g.rows[i].count,0);
     assert.ok(n>0&&n<=(stock[v]??Infinity));
     assert.equal(remaining[v],stock[v]==null?undefined:stock[v]-n);
   }
 }
 assert.ok(found>25);
});
test('blinds target 100 BB, respect stack contents and skip unpayable pairs',()=>{
 const rows=[{denom:5,count:10},{denom:10,count:5},{denom:100,count:9}];
 assert.deepEqual(M.blinds({p:7,nominal:1000,rows}),{small:5,big:10,depth:100});
 assert.equal(M.blinds({p:1,nominal:1000,rows}),null);
 assert.equal(M.blinds({p:7,nominal:100,rows:[{denom:100,count:1}]}),null);
 const groups=[{rows},{rows:[{denom:10,count:10},{denom:100,count:9}]}];
 assert.deepEqual(M.blinds({p:7,nominal:1000,groups}),{small:10,big:20,depth:50});
});

test('fixed stack keeps the same rate for all entries and never silently reprices',()=>{
 const d=[5,10,20,25];
 const mixed=M.mixedStacks(d,[...Array(7).fill(2000),1000],2000,{},2);
 assert.deepEqual(mixed.bundles.map(b=>b.nominal),[1000,500]);
 assert.equal(M.autoStack(d,3500,{},true,3.5).ok,false);
 assert.equal(M.nominalTotal(M.autoStack(d,3000,{},true,3).rows),1000);
 assert.equal(M.autoStack(d,2000,{5:1,10:1,20:1,25:1},true,2).ok,false);
 assert.equal(M.autoStack(d,2000,{},true,2000/999).ok,false);
});

test('editable nominal conversion respects a fixed integer-tetri chip rate',()=>{
 assert.equal(M.parseNominal('1\u202f000'),1000);
 assert.equal(M.parseNominal('1 000'),1000);
 for(const invalid of ['','0','-1','1 00','5.2','10000000000'])assert.equal(M.parseNominal(invalid),null);
 for(const [cents,rate,denom,nominal] of [[2000,2,5,1000],[1500,1,5,1500],[125,0.25,20,500],[100,1/3,15,300],[500000,0.0001,10000,5000000000]]){
   assert.equal(M.nominalFromCents(cents,rate,denom),nominal);
   assert.equal(M.centsFromNominal(nominal,rate,denom),cents);
 }
 assert.equal(M.centsFromNominal(501,.25,20),null);
 assert.equal(M.nominalFromCents(500,3,5),null);
 assert.equal(M.centsFromNominal(9999999999,2,5),null);
 assert.equal(M.centsFromNominal(null,2,5),null);
});

test('manual stack capacity explains live stock shortages without treating unknown counts as zero',()=>{
 const d=[5,10,20,25],buyins=Array(5).fill(2000);
 const stock=qty=>Object.fromEntries(d.map(v=>[v,qty]));
 assert.deepEqual(M.manualStackStock(d,stock(60),buyins,2000,1000),
   {required:5000n,available:3600n,maxNominal:720n,insufficient:true});
 assert.deepEqual(M.manualStackStock(d,stock(80),buyins,2000,1000),
   {required:5000n,available:4800n,maxNominal:960n,insufficient:true});
 assert.deepEqual(M.manualStackStock(d,{...stock(80),5:''},buyins,2000,1000),
   {required:5000n,available:null,maxNominal:null,insufficient:false});
 assert.deepEqual(M.manualStackStock(d,{...stock(80),100:99999},[2000,2000,2000,2000,1000],2000,1000),
   {required:4500n,available:4800n,maxNominal:1066n,insufficient:false});
 assert.deepEqual(M.manualStackStock(d,stock(60),[2000,2000,1000,1000,1000],1000,500),
   {required:3500n,available:3600n,maxNominal:514n,insufficient:false});
 assert.equal(M.manualStackStock(d,stock(60),[100,101],100,5).required,null);
 assert.equal(M.manualStackStock(d,stock(60),Array(30).fill(500000),1,9999999999).required,149999999985000000n);
});
test('increasing stock to fit a manual stack recovers even when the pyramid search misses it',()=>{
 const d=[5,10,20,25],p=5,cents=2000,rate=2;
 const stock=qty=>Object.fromEntries(d.map(v=>[v,qty]));
 for(const qty of [60,80])assert.equal(M.openingStack(d,cents,p,stock(qty),rate).ok,false);
 for(const qty of [84,85,86,87,88,89,90,100]){
   const r=M.openingStack(d,cents,p,stock(qty),rate);
   assert.ok(r.ok,'stock '+qty);
   assert.equal(M.nominalTotal(r.rows),1000);
   assert.ok(Object.values(M.remainingStock(stock(qty),r.rows,p)).every(v=>v>=0));
   if(r.groups)assert.ok(r.groups.every(g=>M.nominalTotal(g.rows)===1000));
   if(qty===85)assert.equal(r.pyramid,'exact');
   if(qty===90){assert.equal(r.groups,undefined);assert.ok(r.rows.every((x,i)=>!i||x.count<=r.rows[i-1].count))}
 }
 const r=M.openingStack([5,10,20,25,100],2000,1,{},100);
 assert.ok(r.ok);assert.equal(r.rows.length,5);
 assert.equal(r.rows.find(x=>x.denom===100).count,0);
 assert.equal(M.nominalTotal(r.rows),20);
});

test('joint opening fixes mixed compositions even when no pyramid fits',()=>{
 const d=[10,20,50],stock={10:3,20:6,50:1},r=M.openingStack(d,2000,4,stock,40);
 assert.ok(r.ok);assert.equal(r.rate,40);
 assert.equal(r.groups.reduce((n,g)=>n+g.players,0),4);
 assert.deepEqual(r.rows.map(v=>v.issued),[3,6,1]);
 assert.ok(r.groups.every(g=>M.nominalTotal(g.rows)===50));
 assert.deepEqual(r.groups.flatMap(g=>g.ids).sort((a,b)=>a-b),[1,2,3,4]);
});
test('joint search fixes greedy mixed buy-ins and conserves limited stock',()=>{
 const d=[5,20,25],stock={5:7,20:2,25:5},amounts=[7000,4000,2000];
 const r=M.mixedStacks(d,amounts,7000,stock,100);
 assert.ok(r.ok);assert.equal(r.rate,100);
 for(const g of r.bundles)for(const v of g.variants||[g]){
   assert.equal(v.rows.reduce((n,x)=>n+x.subtotalCents,0),g.cents);
   assert.ok(v.ids.every(id=>amounts[id-1]===g.cents));
 }
 assert.ok(r.rows.every(x=>x.issued<=stock[x.denom]));
});
test('nearest nominal validates currency and actual distribution, including a mixed anchor',()=>{
 const d=[5,10,20,25],stock={5:80,10:80,20:80,25:80},amounts=Array(5).fill(2000);
 const r=M.nearestStack(d,amounts,2000,stock,2000,1000);
 assert.equal(r.nominal,625);assert.equal(r.nearest,true);
 assert.ok(M.openingStack(d,2000,5,stock,r.rate).ok);
 assert.equal(M.nearestStack(d,amounts,2000,{5:0,10:0,20:0,25:0},2000,1000),null);
 const m=M.nearestStack(d,[2000,2000,1000],2000,{5:15,10:15,20:15,25:15},1000,999);
 assert.ok(m);assert.ok(M.mixedStacks(d,[2000,2000,1000],2000,{5:15,10:15,20:15,25:15},m.rate).ok);
});
test('3,600 independently enumerated small inventories agree with joint exact allocation',()=>{
 let seed=74129;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)};
 function can(d,s,ts){
   const targets=[...ts].sort((a,b)=>b-a),patterns=new Map(targets.map(t=>[t,[]]));
   function enumerate(i,rem,vec,arr){
     if(i===d.length){if(rem===0)arr.push(vec);return}
     for(let k=0;k<=Math.min(s[i],Math.floor(rem/d[i]));k++)enumerate(i+1,rem-k*d[i],[...vec,k],arr);
   }
   for(const [t,arr] of patterns)enumerate(0,t,[],arr);
   const memo=new Set();
   function rec(i,stock){
     if(i===targets.length)return true;
     const key=i+':'+stock;if(memo.has(key))return false;
     for(const v of patterns.get(targets[i]))if(v.every((x,j)=>x<=stock[j])&&rec(i+1,stock.map((x,j)=>x-v[j])))return true;
     memo.add(key);return false;
   }
   return rec(0,s);
 }
 for(const mixed of [false,true])for(let k=0;k<1800;k++){
   const d=[5,10,15,20,25,50].filter(()=>rand(3)===0);if(d.length<2){k--;continue}
   const p=2+rand(4),s=d.map(()=>rand(8)),stock=Object.fromEntries(d.map((v,i)=>[v,s[i]])),t=5*(1+rand(15)),ts=Array.from({length:p},()=>mixed?5*(1+rand(15)):t);
   const expected=can(d,s,ts),r=mixed?M.mixedStacks(d,ts,ts[0],stock,1):M.openingStack(d,t,p,stock,1);
   assert.equal(r.ok,expected,JSON.stringify({d,stock,ts}));
   if(!mixed&&can(d,s.map(q=>Math.floor(q/p)),[t]))assert.equal(r.groups,undefined,JSON.stringify({d,stock,ts}));
   if(!r.ok)continue;
   const groups=r.bundles?.flatMap(g=>(g.variants||[g]).map(v=>({n:v.ids.length,t:g.cents,rows:v.rows})))??r.groups?.map(g=>({n:g.players,t,rows:g.rows}))??[{n:p,t,rows:r.rows}];
   assert.equal(groups.reduce((n,g)=>n+g.n,0),p);
   for(const g of groups)assert.equal(M.nominalTotal(g.rows),g.t);
   for(const v of d)assert.ok(groups.reduce((n,g)=>n+g.n*(g.rows.find(r=>r.denom===v)?.count??0),0)<=stock[v]);
 }
});

test('three distinct equal stacks and split mixed bundles expose every seat',()=>{
 const r=M.openingStack([5,15,20],35,5,{5:6,15:7,20:2},1);
 assert.ok(r.ok);assert.equal(r.groups.length,3);assert.deepEqual(r.groups.flatMap(g=>g.ids).sort((a,b)=>a-b),[1,2,3,4,5]);
 const m=M.mixedStacks([5,10,20,25],[25,70,70,70],70,{5:5,10:6,20:7,25:1},1);
 assert.ok(m.ok);assert.equal(m.bundles.find(g=>g.cents===70).variants.length,2);
 assert.deepEqual(m.bundles.flatMap(g=>g.variants.flatMap(v=>v.ids)).sort((a,b)=>a-b),[1,2,3,4]);
});

test('large selected chips are optional: four 1000 stacks use playable small denominations',()=>{
 const d=[5,10,20,25,50,100,500,1000,5000,10000],stock={5:45,10:46,20:80,25:24,50:24,100:70,500:100,1000:1000,5000:1000,10000:1000};
 const r=M.openingStack(d,2000,4,stock,2);
 assert.ok(r.ok);assert.equal(r.rate,2);assert.equal(M.nominalTotal(r.rows),1000);
 assert.ok(r.chips>=40&&r.chips<=50);assert.deepEqual(r.rows.map(x=>x.denom),d);
 assert.ok(r.rows.filter(x=>x.denom>=500).every(x=>x.count===0));
 assert.ok(r.rows.every((x,i)=>x.count*4<=stock[x.denom]&&(!i||x.count<=r.rows[i-1].count)));
 assert.equal(M.remainingStock(stock,r.rows,4)[1000],1000);
 const repeat=M.issue(r.rows,2000,2,Object.fromEntries(d.map(x=>[x,1000])));
 assert.deepEqual(repeat.rows.map(x=>[x.denom,x.count]),r.rows.filter(x=>x.count).map(x=>[x.denom,x.count]));
 const automatic=M.openingStack(d,2000,4,stock);
 assert.ok(automatic.ok);assert.ok(automatic.chips>=35&&automatic.chips<=55);assert.equal(automatic.rows.reduce((n,x)=>n+x.subtotalCents,0),2000);
});
test('large chips remain usable when required and for later issues',()=>{
 const d=[5,1000],stock={5:0,1000:4};
 const r=M.openingStack(d,2000,4,stock,2);
 assert.ok(r.ok);assert.equal(r.chips,1);assert.equal(r.rows[1].count,1);
 assert.equal(M.openingStack(d,2000,5,stock,2).ok,false);
 const later=M.issue([{denom:5,count:40},{denom:1000,count:0}],2000,2,{5:0,1000:1});
 assert.ok(later.ok);assert.equal(later.rows[0].denom,1000);
});
test('mixed buy-ins with extra denominations honor a common rate and the shared inventory',()=>{
 const d=[5,10,20,25,50,100,500,1000,5000,10000],stock={5:45,10:46,20:80,25:24,50:24,100:70,500:100,1000:1000,5000:1000,10000:1000};
 const amounts=[2000,2000,2000,1000],r=M.mixedStacks(d,amounts,2000,stock,2);
 assert.ok(r.ok);assert.equal(r.rate,2);
 assert.ok(r.bundles.every(g=>g.rows.reduce((n,x)=>n+x.subtotalCents,0)===g.cents&&g.rows.filter(x=>x.denom>=500).every(x=>!x.count)));
 assert.ok(r.rows.every(x=>x.issued<=stock[x.denom]));
 assert.equal(r.rows.reduce((n,x)=>n+x.issued*x.unitCents,0),7000);
});

test('2500 screenshot: equal stacks with small betting chips, reserve and repeatable rebuy',()=>{
 const d=[5,10,20,25,50,100],stock={5:45,10:46,20:80,25:24,50:24,100:70},p=3;
 const r=M.openingStack(d,2000,p,stock,.8);
 assert.ok(r.ok);assert.equal(r.groups,undefined);assert.equal(r.rate,.8);
 assert.equal(M.nominalTotal(r.rows),2500);assert.equal(r.total,2000);
 assert.ok(r.chips>=40&&r.chips<=60);
 assert.ok(r.rows.slice(0,2).every(x=>x.count>=8));
 assert.ok(r.rows.every(x=>x.count*p<=stock[x.denom]));
 const left=M.remainingStock(stock,r.rows,p);
 assert.ok(Object.values(left).reduce((s,x)=>s+x,0)>=109);
 assert.ok(left[100]>=10);
 assert.ok(M.blinds({...r,p,nominal:2500}));
 const repeat=M.issue(r.rows,2000,.8,Object.fromEntries(d.map(v=>[v,100])));
 assert.deepEqual(repeat.rows.map(x=>[x.denom,x.count]),r.rows.filter(x=>x.count).map(x=>[x.denom,x.count]));
});
test('opening solver retains equal exact stacks even when the chip-count target is relaxed',()=>{
 let seed=54321;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)};
 for(let k=0;k<150;k++){
   const d=[5,10,20,25,50,100].filter(()=>rand(3)!==0);
   if(d.length<2){k--;continue}
   const p=2+rand(6),caps=d.map(()=>rand(26)),stock=Object.fromEntries(d.map((v,i)=>[v,caps[i]*p+rand(p)]));
   const t=d.reduce((s,v,i)=>s+v*rand(caps[i]+1),0);
   if(!t){k--;continue}
   // All generated targets have an independently constructed feasible equal
   // allocation. The shape/count preferences cannot defeat exact equality.
   const r=M.openingStack(d,t,p,stock,1);
   assert.ok(r.ok);assert.equal(r.groups,undefined);
   assert.equal(M.nominalTotal(r.rows),t);assert.ok(r.rows.every(x=>x.count*p<=stock[x.denom]));
 }
});
test('automatic mode tries exact equal stacks at all supported rates before using groups',()=>{
 const d=[5,10,20,25],stock={5:10,10:3,20:24,25:12},p=4,cents=2000;
 const caps=M.stockLimits(stock,p);
 const feasible=M.RATES.some(rate=>M.solveExactChange(d,cents,rate,caps).ok);
 assert.ok(feasible);
 const r=M.openingStack(d,cents,p,stock);
 assert.ok(r.ok);assert.equal(r.groups,undefined);assert.equal(r.total,cents);
 assert.ok(r.rows.every(x=>x.count*p<=stock[x.denom]));
});

test('500 screenshot: a flexible pyramid beats a larger inverted distribution',()=>{
 const d=[5,10,20,25,50,100],stock={5:45,10:46,20:80,25:24,50:24,100:70},p=5;
 const r=M.openingStack(d,2000,p,stock,4);
 assert.ok(r.ok);assert.equal(r.groups,undefined);assert.equal(r.rate,4);
 assert.deepEqual(r.rows.map(x=>x.count),[8,8,4,4,2,1]);
 assert.equal(r.chips,27);assert.equal(M.nominalTotal(r.rows),500);
 assert.deepEqual(M.blinds({...r,p,nominal:500}),{small:5,big:10,depth:50});
 const left=M.remainingStock(stock,r.rows,p);
 assert.ok(Object.values(left).every(n=>n>0));
 assert.equal(Object.values(left).reduce((s,x)=>s+x,0),154);
 const r2=M.openingStack(d,2000,p,stock);
 assert.ok(r2.ok&&!r2.groups);
 const used=r2.rows.filter(x=>x.count);
 assert.ok(used.every((x,i)=>!i||x.count<=used[i-1].count));
});

test('mixed 20/10 screenshot: equal betting colours and exact pyramid stacks at a common rate',()=>{
 const d=[5,10,20,25,50,100],stock={5:80,10:80,20:80,25:80,50:80,100:70};
 const buyins=[2000,2000,2000,2000,2000,1000];
 for(const fixed of [2,null]){
   const r=M.mixedStacks(d,buyins,2000,stock,fixed);
   assert.ok(r.ok);assert.equal(r.rate,2);
   assert.deepEqual(r.bundles.map(g=>g.nominal),[1000,500]);
   assert.deepEqual(r.bundles.map(g=>g.rows.map(x=>x.count)),[[12,11,9,8,5,2],[12,11,9,4,1,0]]);
   assert.deepEqual(r.bundles.map(g=>g.chips),[47,37]);
   assert.ok(r.rows.every(x=>x.issued<=stock[x.denom]));
   assert.equal(r.rows.reduce((s,x)=>s+x.issued*x.unitCents,0),11000);
 }
});
test('mixed opening handles three buy-in levels with balanced small colours and inventory limits',()=>{
 const d=[5,10,20,25,50,100],stock={5:45,10:46,20:80,25:24,50:24,100:70},buyins=[2000,1500,1000];
 const r=M.mixedStacks(d,buyins,2000,stock,2);
 assert.ok(r.ok);
 assert.ok(r.bundles.every(g=>g.rows[0].count===r.bundles[0].rows[0].count&&g.rows[1].count===r.bundles[0].rows[1].count));
 assert.ok(r.bundles.every(g=>g.rows.every((x,i)=>!i||x.count<=g.rows[i-1].count)));
 assert.ok(r.bundles.every(g=>g.rows.reduce((s,x)=>s+x.subtotalCents,0)===g.cents));
 assert.ok(r.rows.every(x=>x.issued<=stock[x.denom]));
});
test('mixed opening preserves exact amounts when a very small buy-in cannot share the same betting colours',()=>{
 const d=[5,10,20,25,50,100],stock={5:80,10:80,20:80,25:80,50:80,100:70};
 const r=M.mixedStacks(d,[2000,2000,100],2000,stock,2);
 assert.ok(r.ok);
 assert.ok(r.bundles.every(g=>g.rows.reduce((s,x)=>s+x.subtotalCents,0)===g.cents));
 assert.ok(r.rows.every(x=>x.issued<=stock[x.denom]));
 assert.equal(r.rows.reduce((s,x)=>s+x.issued*x.unitCents,0),4100);
});

test('adaptive opening keeps the 5/10 baseline and prioritizes chips that pay changed blinds',()=>{
 const d=[5,10,20,25,50,100],stock={5:80,10:80,20:80,25:80,50:80,100:70};
 const amounts=[2000,2000,2000,2000,2000,1000];
 const auto=M.adaptiveOpening(d,amounts,2000,stock,2);
 assert.deepEqual(auto.blindPlan,{small:5,big:10,depth:50});
 assert.ok(auto.bundles.every(g=>g.rows[0].count===12&&g.rows[1].count===12));
 const manual=M.adaptiveOpening(d,amounts,2000,stock,2,{small:20,big:40});
 assert.deepEqual(manual.blindPlan,{small:20,big:40,depth:12.5});
 assert.equal(manual.blindUnavailable,false);
 assert.ok(manual.bundles.every(g=>g.rows.find(r=>r.denom===20).count>=6));
 assert.ok(manual.bundles.every(g=>g.rows.find(r=>r.denom===5).count<=2));
 assert.ok(manual.bundles.every(g=>M.blindPayment(g.rows,40).pieces===2));
 assert.ok(manual.bundles.every(g=>g.rows.reduce((s,r)=>s+r.subtotalCents,0)===g.cents));
 assert.ok(manual.rows.every(r=>r.issued<=stock[r.denom]));
 assert.equal(manual.rows.reduce((s,r)=>s+r.unitCents*r.issued,0),11000);
});
test('adaptive opening supports non-2x blinds and rejects impossible manual blinds without silently changing them',()=>{
 const d=[5,10,20,25,50,100],stock={5:80,10:80,20:80,25:80,50:80,100:70},amounts=Array(5).fill(2000);
 const r=M.adaptiveOpening(d,amounts,2000,stock,2,{small:10,big:25});
 assert.deepEqual(r.blindPlan,{small:10,big:25,depth:40});
 assert.ok(M.blindPayment(r.rows,10)&&M.blindPayment(r.rows,25));
 const invalid=M.adaptiveOpening(d,amounts,2000,stock,2,{small:7,big:14});
 assert.equal(invalid.ok,true);assert.equal(invalid.blindUnavailable,true);assert.equal(invalid.blindPlan,null);
 assert.equal(M.nominalTotal(invalid.rows),1000);
 assert.ok(invalid.rows.every(r=>r.count*amounts.length<=stock[r.denom]));
});
test('blind payments can combine denominations and respect physical stock',()=>{
 assert.deepEqual(M.blindPayment([{denom:5,count:12},{denom:10,count:1}],20),{pieces:3,copies:1,rows:[{denom:5,count:2},{denom:10,count:1}]});
 assert.equal(M.blindPayment([{denom:5,count:3}],20),null);
 assert.equal(M.blindPayment([{denom:20,count:8}],40).copies,4);
});
test('adaptive opening conserves exact banks and inventories across varied mixed and equal deals',()=>{
 let seed=35221;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)};
 const d=[5,10,20,25,50,100];
 for(let k=0;k<60;k++){
   const p=2+rand(7),stock=Object.fromEntries(d.map(v=>[v,10+rand(100)]));
   const amounts=Array.from({length:p},()=>k%2?1000+rand(3)*500:2000);
   const manual=k%3?{small:5*(1+rand(4)),big:0}:null;if(manual)manual.big=manual.small*2;
   const r=M.adaptiveOpening(d,amounts,amounts[0],stock,2,manual);
   if(!r.ok)continue;
   const groups=r.bundles?.flatMap(g=>g.variants||[g])||r.groups||[{rows:r.rows,cents:amounts[0]}];
   for(const g of groups){
     if(r.blindPlan)assert.ok(M.blindPayment(g.rows,r.blindPlan.small)&&M.blindPayment(g.rows,r.blindPlan.big));
   }
   assert.ok(r.rows.every(x=>(x.issued??x.count*p)<=stock[x.denom]));
   assert.equal(r.rows.reduce((s,x)=>s+x.unitCents*(x.issued??x.count*p),0),amounts.reduce((s,x)=>s+x,0));
 }
});

test('soft opening pyramid prioritizes both blind colours in the 2000/1000 screenshot',()=>{
 const d=[5,10,20,25,50,100],stock={5:80,10:80,20:80,25:80,50:80,100:70};
 const amounts=[2000,2000,2000,2000,2000,1000];
 const r=M.adaptiveOpening(d,amounts,2000,stock,1);
 assert.ok(r.ok);assert.equal(r.rate,1);
 assert.deepEqual(r.blindPlan,{small:5,big:10,depth:100});
 for(const g of r.bundles){
   assert.equal(g.rows[0].count,12);assert.equal(g.rows[1].count,12);
   assert.ok(g.rows.slice(2).every(x=>x.count<=12));
   assert.equal(g.rows.reduce((sum,x)=>sum+x.subtotalCents,0),g.cents);
 }
 assert.ok(r.rows.every(x=>x.issued<=stock[x.denom]));
 assert.equal(r.rows.reduce((s,x)=>s+x.issued*x.unitCents,0),11000);
 assert.ok(stock[5]-r.rows[0].issued>=8&&stock[10]-r.rows[1].issued>=8);
 // A full/partial rebuy and a new equal buy-in use only the leftover bank.
 const limits=M.remainingStock(stock,r.rows,amounts.length,[]);
 for(const amount of [2000,1000,500]){
   const issue=M.issue(r.bundles[0].rows,amount,r.rate,limits);
   assert.ok(issue.ok);
   assert.equal(issue.rows.reduce((s,x)=>s+x.subtotalCents,0),amount);
   assert.ok(issue.rows.every(x=>x.count<=limits[x.denom]));
 }
});
test('soft pyramid does not invalidate a feasible exact deal with scarce betting chips',()=>{
 const d=[5,10,20,25,50,100],stock={5:6,10:6,20:12,25:12,50:12,100:80};
 const a=Array(6).fill(1000);
 const r=M.adaptiveOpening(d,a,1000,stock,1);
 assert.ok(r.ok);
 assert.ok(r.rows.every(x=>(x.issued??x.count*a.length)<=stock[x.denom]));
 assert.equal(r.rows.reduce((s,x)=>s+x.unitCents*(x.issued??x.count*a.length),0),6000);
 if(r.blindPlan)for(const g of r.groups||[r])assert.ok(M.blindPayment(g.rows,r.blindPlan.small)&&M.blindPayment(g.rows,r.blindPlan.big));
});

test('adaptive pyramid includes useful colours and avoids oversize chips at five depths',()=>{
 const d=[5,10,20,25,50,100,500,1000,5000],stock=Object.fromEntries(d.map(v=>[v,100]));
 for(const n of [500,1000,2000,2500,5000]){
   const r=M.adaptiveOpening(d,Array(5).fill(2000),2000,stock,2000/n);
   assert.equal(M.nominalTotal(r.rows),n);
   assert.ok(r.rows.every(x=>!x.count||x.denom*4<=n));
   for(const v of [r.blindPlan.small,r.blindPlan.big])assert.ok(r.rows.find(x=>x.denom===v).count>=10);
   if(n===500)assert.ok(r.rows.slice(0,6).every(x=>x.count));
 }
});
test('mixed short stack keeps blind chips and useful 50 and 100 chips',()=>{
 const d=[5,10,20,25,50,100],stock=Object.fromEntries(d.map(v=>[v,100]));
 const r=M.adaptiveOpening(d,[2000,2000,2000,2000,2000,1000],2000,stock,2);
 const short=r.bundles.find(g=>g.cents===1000);
 assert.equal(M.nominalTotal(short.rows),500);
 assert.ok(short.rows.every(x=>x.count>0));
 assert.deepEqual(short.rows.slice(0,2).map(x=>x.count),[12,12]);
});
test('adaptive stacks conserve value and inventory for one through thirty seats',()=>{
 const d=[5,10,20,25,50,100],stock=Object.fromEntries(d.map(v=>[v,200]));
 for(let p=1;p<=30;p++){
   const r=M.adaptiveOpening(d,Array(p).fill(2000),2000,stock,2);
   assert.ok(r.ok);assert.equal(M.nominalTotal(r.rows),1000);
   assert.ok(r.rows.every(x=>(x.issued??x.count*p)<=stock[x.denom]));
 }
});

test('fractional 25 chip supports 455 GEL table, purchases and reload',()=>{
 const d=[20,25,50,100,500,1000,5000,10000],a=[...Array(9).fill(5000),500];
 const r=JSON.parse(JSON.stringify(M.fractionalOpening(d,a,5000,{},5000,10000)));
 assert.ok(r.ok);assert.deepEqual(r.bundles.map(g=>g.nominal),[10000,1000]);
 assert.equal(r.rows[1].unitCents,12.5);
 assert.equal(M.countStack(r,{25:3}).cents,37.5);
 assert.equal(M.gameTotals({...r,buyins:a,p:10},[]).bank,45500);
 assert.equal(M.nominalFromCents(500,r.rate,25,r.ratio),1000);
 assert.equal(M.centsFromNominal(25,r.rate,25,r.ratio),null);
 for(const c of M.rebuyPresets(r.rows,5000,r.rate,{},r.ratio)){
   const x=M.issue(r.rows,c,r.rate,{},r.ratio);
   assert.ok(x.ok);assert.equal(M.nominalTotal(x.rows),2*c);assert.equal(x.total,c);
 }
 assert.equal(M.issue(r.rows,501,r.rate,{},r.ratio).ok,false);
 assert.equal(M.fractionalOpening(d,a,5000,{20:0,25:0,50:0,100:0,500:0,1000:0,5000:0,10000:0},5000,10000).ok,false);
});
test('fractional payouts use largest remainder and stable seat ties',()=>{
 const b={p:2,cents:5000,rows:[{denom:25,count:400}],ratio:{anchor:5000,target:10000,step:25},rate:.5};
 const r=M.settlement(b,{entries:[],finals:{1:{25:521},2:{25:279}}});
 assert.ok(r.ok);assert.deepEqual(r.people.map(p=>p.value),[6513,3487]);
 assert.ok(!M.settlement(b,{entries:[],finals:{1:{25:520},2:{25:279}}}).ok);
});
test('early payments carry fractional remainders without changing paid exits',()=>{
 const b={p:4,cents:100,rows:[{denom:25,count:8}],ratio:{anchor:100,target:200,step:25},rate:.5};
 const entries=[];
 for(const player of [1,2]){
   const amount=M.exitAmount(b,entries,M.stackValue(b,entries,{25:1}));
   entries.push({kind:'exit',player,amount,paid:true,rows:[{denom:25,count:1}]});
 }
 assert.deepEqual(entries.map(x=>x.amount),[13,12]);
 const r=M.settlement(b,{entries,finals:{3:{25:15},4:{25:15}}});
 assert.ok(r.ok);assert.equal(r.returned,400);assert.equal(r.paid,25);
 const undo=M.cancelOperation(b,{entries},0,{});assert.ok(undo.ok);
 const after=M.settlement(b,{...undo.ledger,finals:{1:{25:10},3:{25:10},4:{25:11}}});
 assert.ok(after.ok);assert.equal(after.paid,12);assert.equal(after.returned,400);
});

test('one-unit blind chips do not dominate a feasible opening pyramid',()=>{
 const r=M.adaptiveOpening(M.DENOMINATIONS,Array(6).fill(2000),2000,{});
 assert.ok(r.ok);
 assert.deepEqual(r.blindPlan,{small:2,big:4,depth:100});
 assert.equal(M.nominalTotal(r.rows),400);
 assert.ok(r.rows[0].count>=12&&r.rows[0].count<=22);
 assert.ok(r.chips>=40&&r.chips<=50);
 const used=r.rows.filter(x=>x.count);
 assert.ok(used.length>=5&&used.every((x,i)=>!i||x.count<=used[i-1].count));
 // Where the only colour must make up the entire exact stack, the
 // preferred physical count must not make that stack impossible.
 const single=M.adaptiveOpening([1],Array(6).fill(400),400,{},1);
 assert.ok(single.ok);assert.equal(single.rows[0].count,400);
});
test('automatic course handles unusual single colours and zero-stock alternatives',()=>{
 for(const [d,stock] of [[[15],{}],[[5,15],{5:0,15:300}],[[1,15],{1:0,15:300}]]){
   const r=M.adaptiveOpening(d,Array(6).fill(2000),2000,stock);
   assert.ok(r.ok);assert.ok(r.blindPlan);
   assert.ok(r.rows.every(x=>x.denom===15||!x.count));
   assert.ok(r.chips>=40&&r.chips<=50);
   assert.equal(r.total,2000);
   assert.ok(Math.abs(r.rows.reduce((s,x)=>s+x.subtotalCents,0)-2000)<1e-8);
   const extra=M.issue(r.rows,2000,r.rate,{},r.ratio);
   assert.ok(extra.ok);assert.equal(extra.total,2000);
 }
 assert.equal(M.adaptiveOpening([15],Array(6).fill(2000),2000,{},1).ok,false);
 assert.equal(M.adaptiveOpening([15],Array(6).fill(2000),2000,{15:0}).ok,false);
});
function assertOpening(r,d,amounts,stock){
 assert.ok(r.ok,JSON.stringify({d,amounts,stock}));
 const p=amounts.length;
 assert.deepEqual(r.rows.map(x=>x.denom),d);
 assert.ok(r.rows.every(x=>Number.isSafeInteger(x.count)&&x.count>=0&&
   (x.issued??x.count*p)<=(stock[x.denom]??Infinity)));
 assert.ok(Math.abs(r.rows.reduce((s,x)=>s+(x.issued??x.count*p)*x.unitCents,0)-amounts.reduce((s,x)=>s+x,0))<1e-6);
 const groups=r.bundles?.flatMap(g=>g.variants||[g])||r.groups||[{rows:r.rows,cents:amounts[0]}];
 for(const g of groups){
   assert.ok(Math.abs(g.rows.reduce((s,x)=>s+x.subtotalCents,0)-(g.cents??amounts[0]))<1e-6);
   if(r.blindPlan)assert.ok(M.blindPayment(g.rows,r.blindPlan.small)&&M.blindPayment(g.rows,r.blindPlan.big));
 }
}
test('all 4095 denomination selections support an automatic exact opening and a stock-limited fixed opening',()=>{
 const all=M.DENOMINATIONS;
 for(let mask=1;mask<(1<<all.length);mask++){
   const d=all.filter((_,i)=>mask&(1<<i));
   const automatic=Array(6).fill(2000);
   const auto=M.adaptiveOpening(d,automatic,2000,{});
   assertOpening(auto,d,automatic,{});
   assert.ok(auto.blindPlan,JSON.stringify(d));
   const p=2+mask%29,amount=40*d[0],amounts=Array(p).fill(amount);
   const stock=Object.fromEntries(d.map((v,i)=>[v,i===0?40*p:(mask+i)%3===0?0:(mask+i)%3===1?undefined:20*p]).filter(([,v])=>v!=null));
   const fixed=M.adaptiveOpening(d,amounts,amount,stock,1);
   assertOpening(fixed,d,amounts,stock);
   assert.ok(fixed.blindPlan,JSON.stringify(d));
 }
});
test('generated mixed buy-ins, scarce colours, rebuys and late entries keep exact value and shared stock',()=>{
 const all=M.DENOMINATIONS;let seed=109385;
 const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n)};
 for(let i=0;i<80;i++){
   const d=all.filter((_,j)=>(i%4===0?j<7:true)&&rand(3)!==0);
   if(!d.length)d.push(all[rand(all.length)]);
   const p=2+rand(9),unit=d[0],short=unit*(16+rand(5)),full=2*short;
   const amounts=Array.from({length:p},(_,j)=>j===0||rand(3)?full:short);
   const remainingUnits=amounts.reduce((s,x)=>s+x/unit,0)+2*full/unit;
   const stock=Object.fromEntries(d.map((v,j)=>[v,j===0?remainingUnits:rand(4)===0?0:rand(p*30+1)]));
   const r=M.adaptiveOpening(d,amounts,full,stock,1);
   assertOpening(r,d,amounts,stock);
   const limits=M.remainingStock(stock,r.rows,p,[]);
   const opening=r.bundles?.find(g=>g.cents===full)?.rows||r.rows;
   for(const amount of [short,full]){
     const issue=M.issue(opening,amount,r.rate,limits,r.ratio);
     assert.ok(issue.ok,JSON.stringify({d,stock,amount}));
     assert.equal(issue.rows.reduce((s,x)=>s+x.subtotalCents,0),amount);
     for(const x of issue.rows){
       assert.ok(x.count<=limits[x.denom]);
       limits[x.denom]-=x.count;
     }
   }
 }
});
