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
