(function(root){
  'use strict';
  const DENOMINATIONS = [5,10,15,20,25,50,100];
  const RATES = [1,2,5,10,20,50,100];
  const gcd = (a,b) => b ? gcd(b,a%b) : a;
  function parseMoney(s){
    const v=String(s).trim().replace(',', '.');
    if(!/^\d+(?:\.\d{1,2})?$/.test(v)) return null;
    const [whole,frac='']=v.split('.');
    const cents=Number(whole)*100+Number(frac.padEnd(2,'0'));
    return Number.isSafeInteger(cents)&&cents>0&&cents<=500000 ? cents : null;
  }
  // Each chosen denomination must appear. Strictly decreasing chip counts.
  // counts[i] = (n-i) + sum(q[j], j>=i), where every q[j] is a nonnegative integer.
  // The exact residual value is a sum of prefix denominations. Reachability DP
  // guarantees that no feasible strict pyramid is missed within supported bounds.
  function solve(denoms, amountCents, rate){
    const d=[...new Set(denoms)].sort((a,b)=>a-b);
    if(!d.length || !d.every(v=>DENOMINATIONS.includes(v))) return {ok:false,reason:'denoms'};
    if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>500000) return {ok:false,reason:'amount'};
    if(!RATES.includes(rate)) return {ok:false,reason:'rate'};
    const n=d.length, values=d.map(v=>v*rate);
    const base=values.reduce((s,v,i)=>s+v*(n-i),0);
    if(amountCents<base) return {ok:false,reason:'minimum',minimum:base};
    const prefixes=values.map((v,i)=>values.slice(0,i+1).reduce((a,b)=>a+b,0));
    const g=prefixes.reduce(gcd), remaining=amountCents-base;
    if(remaining%g) return {ok:false,reason:'exact',minimum:base};
    const target=remaining/g, coins=prefixes.map(v=>v/g);
    const possible=[];
    let prev=new Uint8Array(target+1); prev[0]=1;
    for(const v of coins){
      const row=prev.slice();
      for(let a=v;a<=target;a++) if(row[a-v]) row[a]=1;
      possible.push(row); prev=row;
    }
    if(!prev[target]) return {ok:false,reason:'exact',minimum:base};
    let left=target;
    const q=Array(n).fill(0);
    const ideal=target/coins.reduce((a,b)=>a+b,0);
    // Keep the pyramid near a linear taper; adjust exactly using reachability.
    for(let j=n-1;j>=0;j--){
      let best=-1,bestDiff=Infinity;
      const max=Math.floor(left/coins[j]);
      if(j===0){q[j]=left/coins[j];left=0;break}
      for(let k=0;k<=max;k++){
        const rest=left-k*coins[j];
        if(possible[j-1][rest] && Math.abs(k-ideal)<bestDiff){
          best=k;bestDiff=Math.abs(k-ideal);
        }
      }
      if(best<0) throw new Error('Internal reachability error');
      q[j]=best; left-=best*coins[j];
    }
    const rows=d.map((denom,i)=>{
      const count=n-i+q.slice(i).reduce((a,b)=>a+b,0);
      return {denom,count,unitCents:values[i],subtotalCents:count*values[i]};
    });
    const total=rows.reduce((s,r)=>s+r.subtotalCents,0);
    const chips=rows.reduce((s,r)=>s+r.count,0);
    if(total!==amountCents||rows.some((r,i)=>i>0&&rows[i-1].count<=r.count)) throw new Error('Internal validation error');
    return {ok:true,rows,total, chips,rate};
  }
  function alternatives(denoms, cents, rate){
    return RATES.filter(r=>r!==rate).map(r=>solve(denoms,cents,r)).filter(r=>r.ok)
      .sort((a,b)=>Math.abs(a.chips-45)-Math.abs(b.chips-45));
  }
  const api={DENOMINATIONS,RATES,parseMoney,solve,alternatives};
  if(typeof module!=='undefined')module.exports=api; else root.PokerMath=api;
})(typeof window!=='undefined'?window:globalThis);
