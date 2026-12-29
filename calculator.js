(function(root){
  'use strict';
  const BASIC_DENOMINATIONS = [5,10,15,20,25,50,100];
  const EXTRA_DENOMINATIONS = [1,500,1000,5000,10000];
  const DENOMINATIONS = [...BASIC_DENOMINATIONS,...EXTRA_DENOMINATIONS].sort((a,b)=>a-b);
  const RATES = [1,2,5,10,20,50,100];
  // Fractional tetri per nominal unit are allowed only when every selected
  // physical chip is still worth a positive whole number of tetri.
  const EXTRA_RATES = [0.0001,0.0002,0.0005,0.001,0.002,0.004,0.005,0.01,0.02,0.04,0.05,0.1,0.2,0.4,0.5];
  const unitCents = (d,rate)=>Math.round(d*rate);
  const validRate = (d,rate)=>(Number.isFinite(rate)&&rate>0&&rate<=500000)&&d.every(v=>unitCents(v,rate)>0&&Math.abs(v*rate-unitCents(v,rate))<1e-8);
  const rowsValue = (rows,rate)=>rows.reduce((sum,r)=>sum+unitCents(r.denom,rate)*r.count,0);
  const gcd = (a,b) => b ? gcd(b,a%b) : a;
  function parseMoney(s,max=500000){
    const raw=String(s).trim();
    if(/[ \u00a0\u202f]/.test(raw)&&!/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{0,2})?$/.test(raw))return null;
    const v=raw.replace(/[ \u00a0\u202f]/g,'').replace(',', '.');
    if(!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(v)) return null;
    const [whole,frac='']=v.split('.');
    const cents=Number(whole)*100+Number(frac.padEnd(2,'0'));
    return Number.isSafeInteger(cents)&&cents>0&&cents<=max ? cents : null;
  }
  function parseNominal(s){
    const raw=String(s).trim();
    if(!/^\d+$|^\d{1,3}(?:[ \u00a0\u202f]\d{3})+$/.test(raw))return null;
    const n=Number(raw.replace(/[ \u00a0\u202f]/g,''));
    return Number.isSafeInteger(n)&&n>0&&n<=9999999999?n:null;
  }
  // Fractional games are solved in integer multiples of the denomination gcd.
  // Only the saved ratio and printed counts are authoritative for payments.
  function convertExact(n,a,b){
    if(!Number.isSafeInteger(n)||n<1)return null;
    const x=BigInt(n)*BigInt(a),y=BigInt(b);
    return x%y||x/y>BigInt(Number.MAX_SAFE_INTEGER)?null:Number(x/y);
  }
  function fractionalOpening(d,amounts,standard,stock,anchor,target){
    const step=d.reduce(gcd),ratio={anchor,target,step};
    const units=amounts.map(c=>convertExact(c,target,anchor*step));
    if(units.some(n=>!n||n>500000))return {ok:false,limited:units.some(n=>n>500000)};
    const r=adaptiveOpening(d,units,convertExact(standard,target,anchor*step)||0,stock,1/step);
    if(!r.ok)return r;
    return priceDeal(r,ratio);
  }
  function priceDeal(r,ratio){
    const {anchor,target,step}=ratio;
    const price=n=>n*anchor/target;
    const out={...r,rate:anchor/target,ratio};
    for(const key of ['total','cents'])if(r[key]!=null)out[key]=convertExact(r[key],step*anchor,target);
    if(r.rows)out.rows=r.rows.map(x=>({...x,unitCents:price(x.denom),subtotalCents:price(x.denom*x.count)}));
    for(const key of ['groups','variants','bundles'])if(r[key])out[key]=r[key].map(g=>priceDeal(g,ratio));
    return out;
  }
  function exitAmount(base,entries,stack){
    if(!base.ratio)return stack.cents;
    const {anchor,target}=base.ratio;
    const value=BigInt(stack.nominal)*BigInt(anchor)+exitCarry(base,entries);
    return Math.max(0,Number((2n*value+BigInt(target))/(2n*BigInt(target))));
  }
  function exitCarry(base,entries){
    const {anchor,target}=base.ratio;
    let value=0n;
    for(const e of entries)if(e.kind==='exit'&&!e.moneyOnly)
      value+=BigInt(nominalTotal(e.rows))*BigInt(anchor)-BigInt(e.amount)*BigInt(target);
    return value;
  }
  function nominalFromCents(cents,rate,denom,ratio){
    if(ratio)return convertExact(cents,ratio.target,ratio.anchor);
    if(!Number.isSafeInteger(cents)||cents<1||cents>500000||!validRate([denom],rate))return null;
    const n=cents*denom/unitCents(denom,rate);
    return Number.isSafeInteger(n)&&n>0?n:null;
  }
  function centsFromNominal(n,rate,denom,ratio){
    if(ratio){const c=convertExact(n,ratio.anchor,ratio.target);return c<=500000?c:null}
    if(!Number.isSafeInteger(n)||n<1||!validRate([denom],rate))return null;
    const product=n*unitCents(denom,rate);
    const cents=product/denom;
    return Number.isSafeInteger(product)&&Number.isSafeInteger(cents)&&cents>0&&cents<=500000?cents:null;
  }
  // Each chosen denomination must appear. Strictly decreasing chip counts.
  // counts[i] = (n-i) + sum(q[j], j>=i), where every q[j] is a nonnegative integer.
  // The exact residual value is a sum of prefix denominations. Reachability DP
  // guarantees that no feasible strict pyramid is missed within supported bounds.
  function solveUnbounded(denoms, amountCents, rate){
    const d=[...new Set(denoms)].sort((a,b)=>a-b);
    if(!d.length || !d.every(v=>DENOMINATIONS.includes(v))) return {ok:false,reason:'denoms'};
    if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>500000) return {ok:false,reason:'amount'};
    if(!validRate(d,rate)) return {ok:false,reason:'rate'};
    const n=d.length, values=d.map(v=>unitCents(v,rate));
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
  function solve(denoms, amountCents, rate, options={}){
    const result=solveFeasible(denoms,amountCents,rate,options);
    if(!result.ok||result.rows.length<2)return result;
    // Scale a linear pyramid to the buy-in, then fit whole chips to it.
    const target=result.rows.map(({denom},i)=>({denom,count:result.rows.length-i}));
    return fitStack(result,target,options.limits??{},options.strict!==false&&result.strict!==false);
  }
  // Exact bounded pyramid. Process denominations largest to smallest.
  // For each subtotal keep the minimum count of the last denomination:
  // any larger count is dominated when adding the next smaller denomination.
  // A residue scan activates each predecessor once, avoiding combinatorial search.
  function solveFeasible(denoms, amountCents, rate, options={}){
    const standard=solveUnbounded(denoms,amountCents,rate);
    const d=[...new Set(denoms)].sort((a,b)=>a-b);
    const strict=options.strict!==false, gap=strict?1:0;
    if(['denoms','amount','rate'].includes(standard.reason)) return standard;
    if(strict&&!standard.ok) return standard;
    const caps=d.map(v=>Math.min(Math.floor(amountCents/unitCents(v,rate)),options.limits?.[v]??Infinity));
    if(caps.some(v=>!Number.isSafeInteger(v)||v<0))return {ok:false,reason:'stock'};
    if(standard.ok&&standard.rows.every((r,i)=>r.count<=caps[i]))return {...standard,strict:true};
    const n=d.length, raw=d.map(v=>unitCents(v,rate)), minValue=raw.reduce((s,v,i)=>s+v*(1+gap*(n-1-i)),0);
    if(amountCents<minValue)return {ok:false,reason:'minimum',minimum:minValue};
    for(let i=0;i<n;i++)if(caps[i]<1+gap*(n-1-i))return {ok:false,reason:'stock'};
    // Upper bounds tightened by monotonicity.
    const maxCounts=caps.slice();
    for(let i=1;i<n;i++)maxCounts[i]=Math.min(maxCounts[i],maxCounts[i-1]-gap);
    if(maxCounts.some(v=>v<1)||raw.reduce((s,v,i)=>s+v*maxCounts[i],0)<amountCents)return {ok:false,reason:'stock'};
    const g=raw.reduce(gcd);
    if(amountCents%g)return {ok:false,reason:'exact',minimum:minValue};
    const target=amountCents/g, values=raw.map(v=>v/g);
    const states=Array(n);
    let previous=new Int32Array(target+1).fill(-1);previous[0]=0;
    for(let i=n-1;i>=0;i--){
      const v=values[i],cap=maxCounts[i],current=new Int32Array(target+1).fill(-1);
      for(let residue=0;residue<v&&residue<=target;residue++){
        const len=Math.floor((target-residue)/v)+1;
        const activates=new Int32Array(len).fill(-1);
        let best=-1;
        for(let k=0;k<len;k++){
          const s=residue+k*v;
          if(previous[s]>=0){
            const need=Math.max(1,previous[s]+gap);
            if(need<=cap&&k+need<len)activates[k+need]=Math.max(activates[k+need],k);
          }
          best=Math.max(best,activates[k]);
          if(best>=0&&k-best<=cap)current[s]=k-best;
        }
      }
      states[i]=current;previous=current;
    }
    if(states[0][target]<0)return {ok:false,reason:'stock'};
    // Reconstruct a feasible result nearest to the unbounded pyramid where possible,
    // rather than greedily consuming every available small chip.
    const ideal=standard.ok?standard.rows.map(r=>r.count):d.map((_,i)=>Math.max(1,Math.round((n-i)*amountCents/raw.reduce((s,v,j)=>s+v*(n-j),0))));
    let left=target,upper=Infinity;
    const counts=[];
    for(let i=0;i<n;i++){
      const v=values[i],hi=Math.min(maxCounts[i],upper,Math.floor(left/v));
      const center=Math.max(1,Math.min(hi,ideal[i]));
      let chosen=-1;
      for(let step=0;step<hi&&chosen<0;step++){
        for(const c of step===0?[center]:[center-step,center+step]){
          if(c<1||c>hi)continue;
          const rem=left-c*v;
          if(i===n-1?rem===0:states[i+1][rem]>=1&&states[i+1][rem]+gap<=c){chosen=c;break}
        }
      }
      if(chosen<0)throw new Error('Internal bounded reconstruction error');
      counts.push(chosen);left-=chosen*v;upper=chosen-gap;
    }
    const rows=d.map((denom,i)=>({denom,count:counts[i],unitCents:raw[i],subtotalCents:counts[i]*raw[i]}));
    const total=rows.reduce((sum,r)=>sum+r.subtotalCents,0);
    const chips=rows.reduce((sum,r)=>sum+r.count,0);
    if(total!==amountCents||rows.some((r,i)=>r.count>caps[i]||r.count<1||(i&&rows[i-1].count-r.count<gap)))throw new Error('Internal bounded validation error');
    return {ok:true,rows,total,chips,rate,strict:rows.every((r,i)=>!i||rows[i-1].count>r.count)};
  }
  // Compare the proportions independently of the total physical stack size.
  function stackScore({chips,rows}){
    const n=rows.length, weight=n*(n+1)/2;
    const deviation=rows.reduce((sum,row,i)=>sum+Math.abs(row.count/chips-(n-i)/weight),0);
    return Math.abs(chips-45)+50*deviation;
  }
  function autoStack(denoms,cents,limits={},allowEqual=false,fixed=null){
    for(const strict of allowEqual?[true,false]:[true]){
      if(fixed!==null){
        const exact=solve(denoms,cents,fixed,{limits,strict});
        if(exact.ok)return exact;
        continue;
      }
      const best=alternatives(denoms,cents,null,{limits,strict})[0];
      if(best)return best;
    }
    return {ok:false};
  }
  function alternatives(denoms,cents,rate,options={}){
    const rates=denoms.some(d=>d>=500)?[...EXTRA_RATES,...RATES]:RATES;
    return rates.filter(r=>r!==rate&&validRate(denoms,r)).map(r=>solve(denoms,cents,r,options)).filter(r=>r.ok)
      .sort((a,b)=>stackScore(a)-stackScore(b)||a.rate-b.rate);
  }
  function parseStock(s){
    if(s==null||String(s).trim()==='')return null;
    if(!/^\d+$/.test(String(s).trim()))return NaN;
    const n=Number(s);
    return Number.isSafeInteger(n)&&n>=0&&n<=99999?n:NaN;
  }
  function stockLimits(stock,players){
    const limits={};
    for(const d of DENOMINATIONS){
      const available=parseStock(stock?.[d]);
      if(Number.isNaN(available))return null;
      if(available!==null)limits[d]=Math.floor(available/players);
    }
    return limits;
  }
  // The stock limit is an upper bound by total nominal value, before checking
  // denomination proportions, exact change or a reserve. Unknown stock is not zero.
  function manualStackStock(denoms,stock,buyins,anchor,target){
    if(!denoms.length||denoms.some(d=>!DENOMINATIONS.includes(d))||
       !buyins.length||buyins.some(c=>!Number.isSafeInteger(c)||c<=0)||
       !Number.isSafeInteger(anchor)||anchor<=0||!Number.isSafeInteger(target)||target<=0)return null;
    const total=buyins.reduce((n,c)=>n+BigInt(c),0n);
    const divisor=BigInt(anchor),numerator=BigInt(target)*total;
    const whole=buyins.every(c=>BigInt(c)*BigInt(target)%divisor===0n);
    const limits=stockLimits(stock,1);
    if(!limits)return null;
    const d=[...new Set(denoms)];
    const available=d.every(v=>limits[v]!=null)?d.reduce((n,v)=>n+BigInt(v)*BigInt(limits[v]),0n):null;
    return {required:whole?numerator/divisor:null,available,
      maxNominal:available===null?null:available*divisor/total,
      insufficient:available!==null&&numerator>available*divisor};
  }
  // Sum of printed denominations; this is NOT the number of physical chips.
  function nominalTotal(rows){
    return rows.reduce((sum,row)=>sum+row.denom*row.count,0);
  }
  // Remaining bank chips after the initial stacks and optional recorded buy-ins.
  // Unspecified stock remains unknown, rather than being treated as zero.
  function remainingStock(stock,baseRows,players,entries=[]){
    const limits={};
    for(const d of DENOMINATIONS){
      const available=parseStock(stock?.[d]);
      if(available===null)continue;
      if(Number.isNaN(available))return null;
      const row=baseRows.find(row=>row.denom===d);
      const initial=row?.issued??(row?.count??0)*players;
      const added=entries.reduce((sum,e)=>sum+(e.kind==='exit'?-1:1)*(e.rows.find(row=>row.denom===d)?.count??0),0);
      limits[d]=Math.min(available,available-initial-added);
    }
    return limits;
  }
  // Start with an exact, inventory-safe solution. Search near the initial
  // proportions, minimizing squared count deviations. Bound work on large inputs.
  function fitStack(result,baseRows,limits,strict){
    const {rows,total,rate}=result,n=rows.length;
    const original=new Map(baseRows.map(r=>[r.denom,r.count]));
    const baseValue=rowsValue(baseRows,rate);
    if(!baseValue||!rows.every(r=>original.has(r.denom)))return result;
    const ideal=rows.map(r=>original.get(r.denom)*total/baseValue);
    const gap=strict?1:0;
    let best=rows.map(r=>r.count),score=best.reduce((s,x,i)=>s+(x-ideal[i])**2,0);
    let budget=60000;
    const counts=[];
    function visit(i,left,upper,cost){
      if(cost>=score||budget<=0)return;
      const {denom,unitCents:v}=rows[i];
      const lo=i===n-1?left/v:1+gap*(n-i-1);
      const hi=Math.min(upper,limits[denom]??Infinity,Math.floor(left/v));
      if(!Number.isInteger(lo)||lo>hi||lo<1)return;
      const center=Math.max(lo,Math.min(hi,Math.round(ideal[i])));
      for(let k=0;center-k>=lo||center+k<=hi;k++){
        if(k>Math.sqrt(score-cost)+1||budget<=0)return;
        for(const x of k?[center-k,center+k]:[center]){
          if(x<lo||x>hi)continue;
          budget--;
          const next=cost+(x-ideal[i])**2;
          if(next>=score)continue;
          counts[i]=x;
          if(i===n-1){score=next;best=counts.slice()}
          else visit(i+1,left-x*v,x-gap,next);
        }
      }
    }
    visit(0,total,Infinity,0);
    return {...result,rows:rows.map((r,i)=>({...r,count:best[i],subtotalCents:r.unitCents*best[i]})),
      chips:best.reduce((s,c)=>s+c,0),strict:best.every((x,i)=>!i||best[i-1]>x)};
  }
  // Rebuys use the same exact pyramid solver as the initial stack.
  // Try strict pyramids using as many active denominations as possible first.
  // Smaller subsets are allowed when the amount or remaining inventory is too small.
  function solveRebuy(denoms,amountCents,rate,limits={},allowEqual=false,baseRows=[]){
    const d=[...new Set(denoms)].sort((a,b)=>a-b);
    if(!d.length||!d.every(v=>DENOMINATIONS.includes(v)))return {ok:false,reason:'denoms'};
    if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>500000)return {ok:false,reason:'amount'};
    if(!validRate(d,rate))return {ok:false,reason:'rate'};
    const caps=Object.fromEntries(d.map(v=>[v,Math.min(Math.floor(amountCents/unitCents(v,rate)),limits[v]??Infinity)]));
    if(Object.values(caps).some(v=>!Number.isSafeInteger(v)||v<0))return {ok:false,reason:'stock'};
    const stocked=d.filter(v=>(limits[v]??Infinity)>0);
    if(!stocked.length)return {ok:false,reason:'stock'};
    const step=stocked.map(v=>unitCents(v,rate)).reduce(gcd);
    if(amountCents%step)return {ok:false,reason:'step',step};
    const available=stocked.filter(v=>caps[v]>0);
    const subsets=[];
    for(let mask=1;mask<(1<<available.length);mask++){
      const subset=available.filter((_,i)=>mask&(1<<i));
      if(subset.length>1)subsets.push(subset);
    }
    // Prefer wider pyramids; among equally wide sets, prefer lower denominations.
    subsets.sort((a,b)=>b.length-a.length||a.reduce((s,v)=>s+v,0)-b.reduce((s,v)=>s+v,0));
    const finish=r=>({...r,nominal:nominalTotal(r.rows),omitted:d.filter(v=>!r.rows.some(row=>row.denom===v)),
      pyramid:r.rows.length>1?(r.strict===false?'relaxed':'strict'):'single'});
    const usedBase=baseRows.filter(r=>r.count>0);
    if(baseRows.length===d.length&&baseRows.every((r,i)=>r.denom===d[i]&&r.count>=0)&&rowsValue(baseRows,rate)===amountCents&&
       usedBase.every((r,i)=>r.count<=caps[r.denom]&&(!i||usedBase[i-1].count-r.count>=(allowEqual?0:1)))){
      return finish({ok:true,rate,total:amountCents,chips:usedBase.reduce((s,r)=>s+r.count,0),
        strict:usedBase.every((r,i)=>!i||usedBase[i-1].count>r.count),
        rows:usedBase.map(({denom,count})=>({denom,count,unitCents:unitCents(denom,rate),subtotalCents:unitCents(denom,rate)*count}))});
    }
    // Include omitted denominations in the error against the scaled opening stack.
    const baseChips=baseRows.reduce((n,r)=>n+r.count,0);
    const ratio=baseChips?amountCents/(rowsValue(baseRows,rate)):0;
    const target=baseChips*ratio;
    let best=null,bestScore=Infinity;
    const consider=r=>{
      const error=baseRows.reduce((sum,row)=>{
        const count=r.rows.find(x=>x.denom===row.denom)?.count??0;
        return sum+(count-ratio*row.count)**2;
      },0);
      const score=error+0.5*(r.chips-target)**2;
      if(score<bestScore){best=r;bestScore=score}
    };
    for(const strict of allowEqual?[true,false]:[true]){
      for(const subset of subsets){
        if(best&&baseRows.reduce((sum,x)=>sum+(subset.includes(x.denom)?0:(x.count*ratio)**2),0)>=bestScore)continue;
        const gap=strict?1:0;
        let upper=Infinity,min=0,max=0,minChips=0,maxChips=0,clampError=0,idealValue=0,weights=0;
        const opening=new Map(baseRows.map(r=>[r.denom,r.count*ratio]));
        for(let i=0;i<subset.length;i++){
          const v=subset[i],value=unitCents(v,rate),lo=1+gap*(subset.length-1-i);
          min+=value*lo;minChips+=lo;
          upper=Math.min(upper-gap,caps[v]);
          if(upper<lo){max=-1;break}
          max+=upper*value;maxChips+=upper;
          const ideal=opening.get(v)??0;
          clampError+=(ideal-Math.max(lo,Math.min(upper,ideal)))**2;
          idealValue+=ideal*value;weights+=value**2;
        }
        if(min>amountCents||max<amountCents||amountCents%subset.map(v=>unitCents(v,rate)).reduce(gcd))continue;
        if(best){
          const omitted=baseRows.reduce((sum,x)=>sum+(subset.includes(x.denom)?0:(x.count*ratio)**2),0);
          const lower=omitted+Math.max(clampError,(amountCents-idealValue)**2/weights)+0.5*(target-Math.max(minChips,Math.min(maxChips,target)))**2;
          if(lower>bestScore+1e-8)continue;
        }
        const r=solveFeasible(subset,amountCents,rate,{limits:caps,strict});
        if(!r.ok)continue;
        if(!baseChips)return finish(r);
        consider(fitStack(r,baseRows,caps,strict));
      }
      if(best&&(ratio>=1||best.chips<=baseChips))return finish(best);
    }
    for(const denom of available){
      const r=solve([denom],amountCents,rate,{limits:caps});
      if(!r.ok)continue;
      if(!baseChips)return finish(r);
      consider(r);
    }
    if(best&&ratio<1&&best.chips>baseChips){
      // Prove whether a smaller exact issue exists before exceeding the opening count.
      const compact=solveExactChange(d,amountCents,rate,caps);
      if(compact.ok&&compact.chips<best.chips){
        if(compact.rows.every((x,i)=>!i||compact.rows[i-1].count-x.count>=(allowEqual?0:1)))
          return finish({...compact,strict:compact.rows.every((x,i)=>!i||compact.rows[i-1].count>x.count)});
        if(allowEqual)return compact;
      }
    }
    return best?finish(best):{ok:false,reason:'pyramid'};
  }
  // Bounded reachability, in multiples of the smallest monetary step.
  function rebuyPresets(rows,cents,rate,limits,ratio,filter){
    if(ratio){
      const n=convertExact(cents,ratio.target,ratio.anchor*ratio.step);
      if(!n||n>500000)return [];
      return rebuyPresets(rows,n,1/ratio.step,limits,null,ratio.target/gcd(ratio.target,ratio.step*ratio.anchor))
        .map(x=>convertExact(x,ratio.step*ratio.anchor,ratio.target));
    }
    const step=rows.map(x=>unitCents(x.denom,rate)).reduce(gcd);
    const max=Math.floor(cents/step);
    const left=new Int32Array(max+1).fill(-1);
    left[0]=0;
    for(const {denom} of rows){
      const value=unitCents(denom,rate)/step,cap=limits[denom]??max;
      for(let i=0;i<=max;i++){
        if(left[i]>=0)left[i]=cap;
        else if(i>=value&&left[i-value]>0)left[i]=left[i-value]-1;
      }
    }
    const choices=new Set();
    for(const quarter of [1,2,3,4]){
      let nearest=0,distance=Infinity;
      for(let i=1;i<=max;i++){
        if(left[i]<0||filter&&i%filter!==0)continue;
        const gap=Math.abs(4*i*step-quarter*cents);
        if(gap<distance){nearest=i*step;distance=gap}
      }
      if(nearest)choices.add(nearest);
    }
    return [...choices];
  }
  function issue(rows,cents,rate,limits,ratio){
    if(ratio){
      const units=convertExact(cents,ratio.target,ratio.anchor*ratio.step);
      if(!units||units>500000)return {ok:false,reason:'amount'};
      const r=issue(rows,units,1/ratio.step,limits);
      return r.ok?priceDeal(r,ratio):{ok:false,reason:'stock'};
    }
    const d=rows.map(x=>x.denom);
    // Match the opening composition for a full rebuy when stock permits,
    // including a deliberately non-pyramidal starting deal.
    if(Number.isSafeInteger(cents)&&cents>0&&cents<=500000&&validRate(d,rate)&&rowsValue(rows,rate)===cents&&
       rows.every(r=>Number.isSafeInteger(r.count)&&r.count>=0&&r.count<=(limits[r.denom]??Infinity))){
      const exact=rows.filter(r=>r.count>0).map(({denom,count})=>({denom,count,unitCents:unitCents(denom,rate),subtotalCents:count*unitCents(denom,rate)}));
      const strict=exact.every((r,i)=>!i||r.count<exact[i-1].count);
      return {ok:true,rows:exact,total:cents,rate,chips:exact.reduce((s,r)=>s+r.count,0),nominal:nominalTotal(exact),strict,
        omitted:d.filter(v=>!exact.some(r=>r.denom===v)),
        pyramid:exact.length===1?'single':strict?'strict':exact.every((r,i)=>!i||r.count<=exact[i-1].count)?'relaxed':'exact'};
    }
    const r=solveRebuy(d,cents,rate,limits,true,rows);
    // Prefer playable denominations on partial purchases and late entries.
    // Keep the unrestricted solver for scarce stock or unwieldy small-chip stacks.
    const normal=d.filter(v=>4*unitCents(v,rate)<=cents);
    if(r.ok&&r.rows.length<3&&normal.length>=2&&normal.length<d.length&&r.rows.some(x=>!normal.includes(x.denom))){
      const candidate=solveRebuy(normal,cents,rate,limits,true,rows.filter(r=>normal.includes(r.denom)));
      if(candidate.ok&&candidate.chips<=50&&candidate.rows.length>=2)
        return {...candidate,omitted:d.filter(v=>!candidate.rows.some(r=>r.denom===v))};
    }
    if(r.ok||r.reason!=='pyramid')return r;
    const exact=solveExactChange(d,cents,rate,limits);
    return exact.ok?exact:r;
  }
  // Exact change with the fewest possible chips.
  function solveExactChange(denoms,amountCents,rate,limits={}){
    const d=[...new Set(denoms)].sort((a,b)=>a-b);
    if(!d.length||!d.every(v=>DENOMINATIONS.includes(v))||!validRate(d,rate)||!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>500000)return {ok:false};
    const raw=d.map(v=>unitCents(v,rate)),caps=d.map((v,i)=>Math.min(Math.floor(amountCents/raw[i]),limits[v]??Infinity));
    if(caps.some(v=>!Number.isSafeInteger(v)||v<0))return {ok:false};
    const g=raw.reduce(gcd);
    if(amountCents%g)return {ok:false};
    const target=amountCents/g,values=raw.map(v=>v/g),INF=2147483647;
    let prev=new Int32Array(target+1).fill(INF);prev[0]=0;
    const takes=[];
    for(let i=0;i<d.length;i++){
      const v=values[i],cap=caps[i],next=new Int32Array(target+1).fill(INF),take=new Int32Array(target+1).fill(-1);
      for(let r=0;r<v&&r<=target;r++){
        const len=Math.floor((target-r)/v)+1,queue=new Int32Array(len);
        let head=0,tail=0;
        for(let k=0;k<len;k++){
          while(head<tail&&queue[head]<k-cap)head++;
          const a=r+k*v;
          if(prev[a]!==INF){
            const score=prev[a]-k;
            while(head<tail&&prev[r+queue[tail-1]*v]-queue[tail-1]>score)tail--;
            queue[tail++]=k;
          }
          if(head<tail){const j=queue[head];next[a]=prev[r+j*v]+k-j;take[a]=k-j;}
        }
      }
      prev=next;takes.push(take);
    }
    if(prev[target]===INF)return {ok:false};
    let left=target;const rows=[];
    for(let i=d.length-1;i>=0;i--){
      const count=takes[i][left];
      if(count<0||count>caps[i])throw new Error('Invalid exact change reconstruction');
      if(count)rows.push({denom:d[i],count,unitCents:raw[i],subtotalCents:count*raw[i]});
      left-=count*values[i];
    }
    rows.reverse();
    const total=rows.reduce((sum,r)=>sum+r.subtotalCents,0),chips=rows.reduce((sum,r)=>sum+r.count,0);
    if(left!==0||total!==amountCents||chips!==prev[target])throw new Error('Invalid exact change total');
    return {ok:true,rows,total,chips,rate,nominal:nominalTotal(rows),pyramid:'exact',omitted:d.filter(v=>!rows.some(r=>r.denom===v))};
  }
  // Joint exact fallback. Allocate all seats against the same inventory,
  // not a sequence of independent greedy group choices. Equal stacks remain
  // preferred by the fast paths; this search permits arbitrary compositions.
  function jointStacks(denoms,buyins,standard,stock,rate,mixed=false){
    const d=[...new Set(denoms)].sort((a,b)=>a-b),supply=stockLimits(stock,1);
    if(!supply||!d.length||!d.every(v=>DENOMINATIONS.includes(v))||!validRate(d,rate)||
       !buyins.length||buyins.length>30||!buyins.every(v=>Number.isSafeInteger(v)&&v>0&&v<=500000))return {ok:false};
    const raw=d.map(v=>unitCents(v,rate)),g=raw.reduce(gcd);
    if(buyins.some(v=>v%g))return {ok:false};
    const units=raw.map(v=>v/g),seats=buyins.map((v,i)=>({id:i+1,cents:v,target:v/g})).sort((a,b)=>b.target-a.target);
    const total=seats.reduce((n,p)=>n+p.target,0),n=d.length;
    const caps=d.map((v,i)=>Math.min(supply[v]??Infinity,Math.floor(total/units[i])));
    const remaining=Array(seats.length+1).fill(0);
    for(let i=seats.length-1;i>=0;i--)remaining[i]=remaining[i+1]+seats[i].target;
    const failed=new Set(),allocations=[];
    let budget=250000,limited=false;
    function spend(){if(--budget<0){limited=true;return false}return true}
    function seat(i){
      if(i===seats.length)return true;
      if(!spend())return false;
      const key=i+':'+caps.join(',');
      if(failed.has(key))return false;
      if(caps.reduce((s,v,j)=>s+v*units[j],0)<remaining[i])return false;
      const counts=Array(n).fill(0),target=seats[i].target;
      function pick(j,left){
        if(!spend())return false;
        if(left===0){
          allocations[i]=counts.slice();
          if(seat(i+1))return true;
          return false;
        }
        if(j<0)return false;
        let capacity=0,divisor=0;
        for(let k=0;k<=j;k++)if(caps[k]){capacity+=caps[k]*units[k];divisor=gcd(divisor,units[k])}
        if(left>capacity||!divisor||left%divisor)return false;
        const u=units[j],max=Math.min(caps[j],Math.floor(left/u)),min=Math.max(0,Math.ceil((left-capacity+caps[j]*u)/u));
        // Favor roughly equal shares; explore every remaining count if needed.
        const mid=Math.max(min,Math.min(max,Math.round(caps[j]*target/remaining[i])));
        for(let z=0;z<=2*Math.max(mid-min,max-mid)&&!limited;z++){
          const c=mid+(z%2?-(z+1)/2:z/2);
          if(c<min||c>max)continue;
          if(!spend())break;
          counts[j]=c;caps[j]-=c;
          if(pick(j-1,left-c*u))return true;
          caps[j]+=c;counts[j]=0;
        }
        return false;
      }
      if(pick(n-1,target))return true;
      if(!limited)failed.add(key);
      return false;
    }
    if(!seat(0))return {ok:false,limited};
    const variants=[];
    for(let i=0;i<seats.length;i++){
      const p=seats[i],counts=allocations[i],key=p.cents+':'+counts.join(',');
      let v=variants.find(v=>v.key===key);
      if(!v){
        const rows=d.map((denom,j)=>({denom,count:counts[j],unitCents:raw[j],subtotalCents:counts[j]*raw[j]}));
        v={key,cents:p.cents,ids:[],players:0,rows,chips:counts.reduce((a,b)=>a+b,0),nominal:nominalTotal(rows)};
        variants.push(v);
      }
      v.ids.push(p.id);v.players++;
    }
    variants.sort((a,b)=>Number(b.cents===standard)-Number(a.cents===standard)||b.cents-a.cents||b.players-a.players||a.ids[0]-b.ids[0]);
    const rows=variants[0].rows.map((row,j)=>({...row,issued:variants.reduce((sum,v)=>sum+v.players*v.rows[j].count,0)}));
    if(!mixed&&buyins.every(v=>v===buyins[0]))return {ok:true,rate,total:buyins[0],rows,groups:variants.length>1?variants:undefined,chips:variants[0].chips,pyramid:'exact'};
    const bundles=[...new Set(variants.map(v=>v.cents))].map(cents=>{
      const groups=variants.filter(v=>v.cents===cents);
      return {...groups[0],ids:groups.flatMap(v=>v.ids).sort((a,b)=>a-b),variants:groups};
    });
    return {ok:true,rate,rows,bundles,chips:bundles[0].chips,pyramid:'exact'};
  }
  // A common integer-tetri rate must be k/gcd(denominations), where k
  // divides every contribution. Enumerate those finite candidates by distance.
  function nearestStack(denoms,buyins,standard,stock,anchor,target){
    if(!Number.isSafeInteger(target)||target<1||!Number.isSafeInteger(anchor)||anchor<1||
       !denoms.length||!buyins.length||!buyins.every(v=>Number.isSafeInteger(v)&&v>0))return null;
    const dg=denoms.reduce(gcd),cg=buyins.reduce(gcd),candidates=[];
    const capacity=manualStackStock(denoms,stock,buyins,anchor,target);
    if(!capacity)return null;
    function add(k){
      const nominal=anchor*dg/k;
      if(Number.isSafeInteger(nominal)&&nominal>0&&nominal<=9999999999&&nominal!==target&&
         (capacity.maxNominal===null||BigInt(nominal)<=capacity.maxNominal))candidates.push({nominal,rate:k/dg});
    }
    for(let k=1;k*k<=cg;k++)if(cg%k===0){add(k);if(k*k!==cg)add(cg/k)}
    candidates.sort((a,b)=>Math.abs(a.nominal-target)-Math.abs(b.nominal-target)||a.nominal-b.nominal);
    let limited=false;
    for(const candidate of candidates){
      const r=buyins.every(v=>v===buyins[0])?openingStack(denoms,buyins[0],buyins.length,stock,candidate.rate):
        mixedStacks(denoms,buyins,standard,stock,candidate.rate);
      if(r.ok)return {...candidate,nearest:!limited};
      limited||=!!r.limited;
    }
    return null;
  }
  const countDistance=n=>Math.max(40-n,0,n-50);
  // Evaluate the actual composition, not the label produced by a solver.
  // Adequate small chips and a decreasing shape matter more than a target
  // physical count. Equal adjacent counts are perfectly acceptable.
  function dealQuality(r,limits,denoms=r.rows.map(x=>x.denom)){
    const used=r.rows.filter(v=>v.count>0),nominal=nominalTotal(used);
    const hint=blinds({p:2,nominal,rows:used});
    const counts=new Map(used.map(v=>[v.denom,v.count]));
    const available=[...new Set(denoms)].sort((a,b)=>a-b).filter(v=>(limits[v]??Infinity)>0&&unitCents(v,r.rate)<=r.total);
    const low=available.filter(v=>v<=available[0]*5).slice(0,2);
    const smallShortage=low.reduce((sum,v,i)=>{
      const desired=Math.min(8,limits[v]??Infinity,Math.floor(r.total/(4*unitCents(v,r.rate))));
      return sum+Math.max(0,desired-(counts.get(v)??0));
    },0);
    const exhaustedSmall=low.filter(v=>Number.isFinite(limits[v])&&(counts.get(v)??0)===limits[v]&&limits[v]>=4).length;
    const rise=used.reduce((s,v,i)=>s+(i?Math.max(0,v.count-used[i-1].count):0),0);
    const taper=used.length>1?stackScore({...r,rows:used})-Math.abs(r.chips-45):0;
    const stockPressure=used.reduce((sum,x)=>sum+(Number.isFinite(limits[x.denom])?
      Math.max(0,x.count/Math.max(1,limits[x.denom])-.65)*28:0),0);
    const bigShare=used.reduce((sum,x)=>sum+(x.denom>=500?x.subtotalCents:0),0)/r.total;
    const concentration=Math.max(...used.map(x=>x.count/r.chips));
    return (!hint?100:0)+smallShortage*18+exhaustedSmall*8+(rise?35+rise*4:0)+taper*.35+
      countDistance(r.chips)*1.2+Math.abs(r.chips-45)*.2+Math.max(0,25-r.chips)*3+
      Math.max(0,3-used.length)*8+Math.max(0,concentration-.5)*25+
      (hint?Math.abs(Math.log(hint.depth/100))*3+Math.max(0,Math.log(50/hint.depth))*15:0)+stockPressure+bigShare*15;
  }
  function preferredOpeningStack(denoms,cents,limits,fixed=null){
    const d=[...new Set(denoms)].sort((a,b)=>a-b);
    if(!d.length||!d.every(v=>DENOMINATIONS.includes(v)))return {ok:false};
    const rates=(fixed!==null?[fixed]:d.some(v=>v>=500)?[...EXTRA_RATES,...RATES]:RATES).filter(rate=>validRate(d,rate));
    let best=null,loss=Infinity;
    function consider(r){
      if(!r.ok||!validRate(d,r.rate)||r.total!==cents)return;
      const score=dealQuality(r,limits,d);
      if(score<loss){best=r;loss=score}
    }
    // Try all usable prefixes, not only those with extra-large chips.
    // The unused tail remains available in the bank for future color-ups.
    for(const rate of rates){
      const available=d.filter(v=>(limits[v]??Infinity)>0&&unitCents(v,rate)<=cents);
      for(let k=available.length;k>0;k--){
        const subset=available.slice(0,k);
        if(subset.reduce((s,v)=>s+unitCents(v,rate),0)>cents)continue;
        for(const strict of [true,false]){
          const r=solve(subset,cents,rate,{limits,strict});
          consider(r);
          // A second taper keeps the two betting colours plentiful, then
          // reduces counts in pairs. Equal quantities are allowed.
          if(!strict&&r.ok&&subset.length>=3&&r.chips<=80){
            const profile=subset.map((denom,i)=>({denom,count:i<2?8:i===subset.length-1?1:Math.max(1,Math.round(8*.5**Math.floor(i/2)))}));
            consider(fitStack(r,profile,limits,false));
          }
          // Try a reserve-friendly alternative without making reserve mandatory.
          if(r.ok&&r.rows.some(x=>Number.isFinite(limits[x.denom])&&x.count>limits[x.denom]*.8)){
            const reserve=Object.fromEntries(subset.filter(v=>Number.isFinite(limits[v])).map(v=>[v,Math.floor(limits[v]*.8)]));
            consider(solve(subset,cents,rate,{limits:reserve,strict}));
          }
        }
      }
    }
    if(!best)return {ok:false};
    return {...best,omitted:d.filter(v=>!best.rows.some(r=>r.denom===v)),rows:d.map(denom=>
      best.rows.find(r=>r.denom===denom)||{denom,count:0,unitCents:unitCents(denom,best.rate),subtotalCents:0})};
  }
  // Exact bounded subset-sum with chip-count bitsets. Bit c at amount a
  // means a can be made with c chips. Binary chunks enforce each stock cap.
  // Two 32-bit words encode counts 0..60; retain denomination boundaries
  // to reconstruct a balanced composition without an exponential search.
  // Extending above 50 allows a better shape and reserve when necessary.
  function comfortableStack(denoms,cents,rate,limits,minimum){
    if(!minimum.ok||minimum.chips>60)return minimum;
    const d=[...new Set(denoms)].sort((a,b)=>b-a);
    const raw=d.map(v=>unitCents(v,rate)),g=raw.reduce(gcd),target=cents/g;
    const units=raw.map(v=>v/g),caps=d.map((v,i)=>Math.min(60,Math.floor(target/units[i]),limits[v]??Infinity));
    let prevLo=new Uint32Array(target+1),prevHi=new Uint32Array(target+1),max=0;
    prevLo[0]=1;
    const states=[[prevLo,prevHi]];
    for(let i=0;i<d.length;i++){
      const lo=prevLo.slice(),hi=prevHi.slice(),u=units[i];
      for(let left=caps[i],chunk=1;left>0;chunk*=2){
        const k=Math.min(chunk,left),v=k*u;left-=k;
        const upper=Math.min(target,max+v);
        for(let a=upper;a>=v;a--){
          const l=lo[a-v],h=hi[a-v];
          if(l||h){
            lo[a]|=l<<k;
            hi[a]|=((h<<k)|(l>>>(32-k)))&0x1fffffff;
          }
        }
        max=upper;
      }
      states.push([lo,hi]);prevLo=lo;prevHi=hi;
    }
    function has(i,amount,count){
      return count>=0&&count<=60&&amount>=0&&amount<=target&&
        !!(states[i][count<32?0:1][amount]&(1<<(count%32)));
    }
    let best=null,score=Infinity;
    const possible=Array.from({length:60},(_,i)=>i+1).filter(c=>has(d.length,target,c));
    // Below-band compositions may be much more playable and pyramid-like.
    for(const count of possible)for(const bias of [1,1.6,2.3]){
      if(count==null)continue;
      let left=target,n=count;
      const rows=[];
      // Recover low denominations first, choosing useful small quantities
      // while retaining stock and guaranteeing exact completion.
      for(let i=d.length-1;i>=0;i--){
        const cap=Math.min(caps[i],n,Math.floor(left/units[i]));
        const known=limits[d[i]];
        const ideal=Math.min(n/(i+1)*bias,Number.isFinite(known)?Math.max(1,known*.65):Infinity);
        let take=-1,loss=Infinity;
        for(let k=0;k<=cap;k++){
          if(!has(i,left-k*units[i],n-k))continue;
          const cost=Math.abs(k-ideal)+(k===0&&cap>0?5:0);
          if(cost<loss){take=k;loss=cost}
        }
        if(take<0)throw new Error('Invalid comfortable stack reconstruction');
        rows.push({denom:d[i],count:take,unitCents:raw[i],subtotalCents:take*raw[i]});
        left-=take*units[i];n-=take;
      }
      if(left||n)throw new Error('Invalid comfortable stack total');
      const used=rows.filter(r=>r.count>0);
      const r={ok:true,rows,total:cents,chips:count,rate,
        pyramid:used.every((r,i)=>!i||r.count<=used[i-1].count)?'relaxed':'exact'};
      const loss=dealQuality(r,limits,denoms);
      if(loss<score){best=r;score=loss}
    }
    return best||minimum;
  }
  function sameStack(denoms,cents,limits,fixed=null){
    const d=[...new Set(denoms)].sort((a,b)=>a-b);
    if(!d.length||!d.every(v=>DENOMINATIONS.includes(v)))return {ok:false};
    const preferred=preferredOpeningStack(d,cents,limits,fixed);
    let best=preferred.ok?preferred:null,score=best?dealQuality(best,limits,d):Infinity;
    // A practical pyramid is preferred, even with fewer than 40 chips.
    // If it is poor (e.g. just one colour), compare unrestricted exact solutions.
    if(best&&score<34)return best;
    const rates=fixed!==null?[fixed]:d.some(v=>v>=500)?[...EXTRA_RATES,...RATES]:RATES;
    for(const rate of rates){
      const minimum=solveExactChange(d,cents,rate,limits);
      if(!minimum.ok)continue;
      const r=comfortableStack(d,cents,rate,limits,minimum);
      const loss=dealQuality(r,limits,d);
      if(loss<score){best=r;score=loss}
      if(r.chips<=60&&r.rows.some(x=>Number.isFinite(limits[x.denom])&&x.count>limits[x.denom]*.8)){
        const reserve=Object.fromEntries(d.filter(v=>Number.isFinite(limits[v])).map(v=>[v,Math.floor(limits[v]*.8)]));
        const compact=solveExactChange(d,cents,rate,reserve);
        if(compact.ok&&compact.chips<=60){
          const candidate=comfortableStack(d,cents,rate,reserve,compact);
          const reserveLoss=dealQuality(candidate,limits,d);
          if(reserveLoss<score){best=candidate;score=reserveLoss}
        }
      }
    }
    if(!best)return {ok:false};
    return {...best,rows:d.map(denom=>best.rows.find(r=>r.denom===denom)||
      {denom,count:0,unitCents:unitCents(denom,best.rate),subtotalCents:0})};
  }
  function openingStack(denoms,cents,players,stock={},fixed=null){
    if(!Number.isInteger(players)||players<1||players>30||!Number.isSafeInteger(cents)||cents<1||cents>500000)return {ok:false};
    const limits=stockLimits(stock,players);
    if(!limits)return {ok:false};
    // Prove that no identical exact composition exists at any supported
    // rate before even attempting an unequal deal.
    let r=sameStack(denoms,cents,limits,fixed);
    if(!r.ok&&denoms.some(d=>limits[d]!=null))r=splitStack(denoms,cents,players,stock,fixed);
    if(!r.ok&&denoms.some(d=>limits[d]!=null)){
      let limited=false;
      for(const rate of fixed!==null?[fixed]:denoms.some(d=>d>=500)?[...EXTRA_RATES,...RATES]:RATES){
        const joint=jointStacks(denoms,Array(players).fill(cents),cents,stock,rate);
        if(joint.ok)return joint;
        limited||=!!joint.limited;
      }
      return {ok:false,limited};
    }
    return r;
  }
  // Mixed buy-ins are cash-equivalent at one rate, but betting colours
  // need not scale with the money. Refit the two smallest usable colours
  // jointly; leave existing exact allocation intact if the preference
  // cannot be satisfied within the shared stock or bounded search.
  function balanceMixedOpening(result,d,supply){
    const groups=result.bundles,rate=result.rate;
    if(groups.length<2||groups.some(g=>g.variants))return result;
    const players=groups.reduce((s,g)=>s+g.ids.length,0);
    const smallest=Math.min(...groups.map(g=>g.cents));
    const values=d.map(v=>unitCents(v,rate));
    const low=d.map((v,i)=>i).filter(i=>(supply[d[i]]??Infinity)>0&&values[i]<=smallest).slice(0,2);
    if(!low.length)return result;
    const count=(g,i)=>g.rows[i].count;
    const uneven=bundles=>low.reduce((sum,i)=>sum+Math.max(...bundles.map(g=>count(g,i)))-Math.min(...bundles.map(g=>count(g,i))),0);
    const originalGap=uneven(groups);
    if(!originalGap)return result;
    const priority=[...groups].sort((a,b)=>b.ids.length-a.ids.length||b.cents-a.cents);
    const desired=low.map(i=>Math.min(8,Math.floor((supply[d[i]]??Infinity)/players),Math.floor(smallest/(4*values[i]))));
    const candidates=[];
    const seen=new Set();
    function add(xs){
      if(xs.some((x,j)=>!Number.isInteger(x)||x<desired[j]||x>Math.floor((supply[d[low[j]]]??Infinity)/players))||
         xs.reduce((s,x,j)=>s+x*values[low[j]],0)>smallest||
         xs.some((x,j)=>j&&x>xs[j-1]))return;
      const key=xs.join(',');
      if(!seen.has(key)){seen.add(key);candidates.push(xs)}
    }
    // Preserve the most common starting stack when possible, then try
    // common counts near the existing distribution and practical minimum.
    for(const g of priority)add(low.map(i=>count(g,i)));
    const centers=low.map(i=>Math.round(groups.reduce((s,g)=>s+g.ids.length*count(g,i),0)/players));
    const variations=low.map((i,j)=>[...new Set([centers[j],...priority.map(g=>count(g,i)),desired[j],centers[j]-1,centers[j]+1,centers[j]-2,centers[j]+2])].filter(x=>x>=desired[j]));
    if(low.length===1)for(const a of variations[0])add([a]);
    else for(const a of variations[0])for(const b of variations[1])add([a,b]);
    let budget=30000;
    function fit(group,limits,shared){
      const n=d.length,original=group.rows.map(r=>r.count),counts=Array(n).fill(0);
      const fixed=new Map(low.slice(0,shared.length).map((i,j)=>[i,shared[j]]));
      const caps=d.map((v,i)=>Math.min(v>=500&&!result.rows[i].issued?0:Infinity,limits[v]??Infinity,Math.floor(group.cents/values[i])));
      const divisors=Array(n+1).fill(0);
      for(let i=n-1;i>=0;i--)divisors[i]=gcd(divisors[i+1],caps[i]>0?values[i]:0);
      let best=null,loss=Infinity;
      function visit(i,left,upper,cost){
        if(--budget<0||cost>=loss)return;
        if(i===n){
          if(left===0){best=counts.slice();loss=cost}
          return;
        }
        if(left<0||(left&&(!divisors[i]||left%divisors[i])))return;
        let capacity=0;
        for(let j=i;j<n;j++)capacity+=Math.min(caps[j],upper)*values[j];
        if(left>capacity)return;
        const hi=Math.min(caps[i],upper,Math.floor(left/values[i]));
        const exact=fixed.get(i);
        const lo=exact??(i===n-1?left/values[i]:0);
        const max=exact??hi;
        if(!Number.isInteger(lo)||lo<0||lo>hi||max>hi)return;
        const center=Math.max(lo,Math.min(max,original[i]));
        for(let z=0;z<=2*Math.max(center-lo,max-center)&&budget>0;z++){
          const x=center+(z%2?-(z+1)/2:z/2);
          if(z/2>Math.sqrt(loss-cost)+Math.abs(center-original[i])+1)break;
          if(x<lo||x>max)continue;
          const next=cost+(x-original[i])**2;
          if(next>=loss)continue;
          counts[i]=x;
          // A missing colour is fine when the stock or amount requires it.
          visit(i+1,left-x*values[i],x||upper,next);
        }
      }
      visit(0,group.cents,Infinity,0);
      if(!best)return null;
      const rows=d.map((denom,i)=>({denom,count:best[i],unitCents:values[i],subtotalCents:best[i]*values[i]}));
      return {...group,rows,chips:best.reduce((s,x)=>s+x,0),nominal:nominalTotal(rows)};
    }
    const plans=[candidates];
    if(low.length===2)plans.push([...new Set([...candidates.map(x=>x[0]),...variations[0]])].filter(x=>x>=desired[0]&&x*values[low[0]]<=smallest&&x<=Math.floor((supply[d[low[0]]]??Infinity)/players)).map(x=>[x]));
    for(const plan of plans){
      budget=30000;
      for(const shared of plan){
        if(budget<=0)break;
        const locked=low.slice(0,shared.length);
        for(const order of [priority,[...priority].reverse()]){
          const remaining={...supply},fitted=new Map();
          // Reserve all shared colours before fitting any group's larger chips.
          for(const [j,i] of locked.entries())if(remaining[d[i]]!=null)remaining[d[i]]-=players*shared[j];
          for(const g of order){
            const limits=stockLimits(remaining,g.ids.length);
            if(!limits)break;
            for(const [j,i] of locked.entries())limits[d[i]]=shared[j];
            const next=fit(g,limits,shared);
            if(!next)break;
            for(const [i,row] of next.rows.entries())if(!locked.includes(i)&&remaining[row.denom]!=null)remaining[row.denom]-=g.ids.length*row.count;
            fitted.set(g.cents,next);
          }
          if(fitted.size!==groups.length)continue;
          const bundles=groups.map(g=>fitted.get(g.cents));
          const rows=bundles[0].rows.map((row,i)=>({...row,issued:bundles.reduce((s,g)=>s+g.ids.length*g.rows[i].count,0)}));
          const spread=(gs,i)=>Math.max(...gs.map(g=>count(g,i)))-Math.min(...gs.map(g=>count(g,i)));
          if(rows.some(r=>r.issued>(supply[r.denom]??Infinity))||uneven(bundles)>=originalGap||
            low.some((i,j)=>spread(bundles,i)>spread(groups,i)||Math.min(...bundles.map(g=>count(g,i)))<Math.min(desired[j],...groups.map(g=>count(g,i)))))continue;
          return {...result,bundles,rows,chips:bundles[0].chips};
        }
      }
    }
    return result;
  }
  // All seats share a rate. Reserve actual chips after each group of equal entries.
  function mixedStacks(denoms,buyins,standard,stock={},fixed=null){
    const d=[...new Set(denoms)].sort((a,b)=>a-b),supply=stockLimits(stock,1);
    if(!supply||!d.length||!d.every(v=>DENOMINATIONS.includes(v))||!buyins.length||buyins.length>30||
       !buyins.every(v=>Number.isSafeInteger(v)&&v>=1&&v<=500000))return {ok:false};
    const groups=[...new Set(buyins)].map(cents=>({
      cents,ids:buyins.flatMap((v,i)=>v===cents?[i+1]:[])
    })).sort((a,b)=>Number(b.cents===standard)-Number(a.cents===standard)||b.ids.length-a.ids.length||b.cents-a.cents);
    const rates=(fixed!==null?[fixed]:d.some(v=>v>=500)?[...EXTRA_RATES,...RATES]:RATES).filter(rate=>
      validRate(d,rate)&&buyins.every(c=>c%d.map(v=>unitCents(v,rate)).reduce(gcd)===0));
    const orders=[groups];
    if(d.some(v=>supply[v]!=null))orders.push([...groups].reverse());
    const bank=buyins.reduce((s,x)=>s+x,0);
    let best=null,loss=Infinity;
    for(const fallback of [false,true]){
      for(const rate of rates){
        const capacity=d.reduce((s,v)=>s+(supply[v]??Infinity)*unitCents(v,rate),0);
        if(capacity<bank)continue;
        for(const order of orders){
          const left={...supply},deals=new Map();
          let score=0;
          for(const group of order){
            const {ids,cents}=group,n=ids.length,limits=stockLimits(left,n);
            let r=preferredOpeningStack(d,cents,limits,rate);
            if(!r.ok)r=solve(d,cents,rate,{limits,strict:true});
            if(!r.ok)r=solve(d,cents,rate,{limits,strict:false});
            if(fallback&&!r.ok)r=sameStack(d,cents,limits,rate);
            if(!r.ok||r.total!==cents)break;
            const rows=d.map(denom=>r.rows.find(x=>x.denom===denom)||
              {denom,count:0,unitCents:unitCents(denom,rate),subtotalCents:0});
            for(const row of rows)if(left[row.denom]!=null)left[row.denom]-=n*row.count;
            score+=n*dealQuality(r,limits,d);
            deals.set(cents,{cents,ids,rows,chips:r.chips,nominal:nominalTotal(rows)});
          }
          if(deals.size!==groups.length||score>=loss)continue;
          const bundles=groups.map(g=>deals.get(g.cents));
          const rows=bundles[0].rows.map((row,i)=>({...row,issued:bundles.reduce((s,g)=>s+g.ids.length*g.rows[i].count,0)}));
          if(rows.some(r=>r.issued>(supply[r.denom]??Infinity)))continue;
          loss=score;best={ok:true,rate,bundles,rows,chips:bundles[0].chips};
        }
      }
      if(best)return balanceMixedOpening(best,d,supply);
    }
    let limited=false;
    for(const rate of rates){
      const joint=jointStacks(d,buyins,standard,stock,rate,true);
      if(joint.ok)return joint;
      limited||=!!joint.limited;
    }
    return {ok:false,limited};
  }
  function gameTotals(base,entries){
    const players=base.p+entries.reduce((n,e)=>n+(e.kind==='join'?1:e.kind==='exit'?-1:0),0);
    const bank=(base.buyins?.reduce((s,n)=>s+n,0)??base.p*base.cents)+entries.reduce((s,e)=>s+(e.kind==='exit'?0:e.amount),0);
    const issued={};
    for(const r of base.rows)issued[r.denom]=r.issued??r.count*base.p;
    for(const e of entries)for(const r of e.rows)issued[r.denom]+=(e.kind==='exit'?-1:1)*r.count;
    return {players,bank,issued};
  }
  // The standalone counter is not an inventory operation. Only cash/settlement
  // calculations pass issued quantities to enforce the recorded chip balance.
  function countStack(base,counts,issued=null){
    let nominal=0,chips=0,cents=0;
    for(const {denom} of base.rows){
      const raw=String(counts[denom]??'').trim(),n=Number(raw);
      if(!/^\d*$/.test(raw))return {ok:false,denom,...(issued?{max:issued[denom]}:{reason:'count'})};
      if(!Number.isSafeInteger(n)||(issued&&n>issued[denom]))
        return {ok:false,denom,...(issued?{max:issued[denom]}:{reason:'range'})};
      nominal+=denom*n;chips+=n;if(!base.ratio)cents+=unitCents(denom,base.rate)*n;
      if(![nominal,chips,cents].every(Number.isSafeInteger))return {ok:false,denom,reason:'range',...(issued?{max:issued[denom]}:{})};
    }
    if(base.ratio){
      const {anchor,target}=base.ratio;
      const x=BigInt(nominal)*BigInt(anchor),y=BigInt(target);
      if(x/y>BigInt(Number.MAX_SAFE_INTEGER))return {ok:false,reason:'range'};
      cents=Number(x/y)+Number(x%y)/target;
    }
    return {ok:true,nominal,chips,cents};
  }
  // Exchange confirmation belongs to the recorded operation. Removing it
  // restores strict denomination checks unless another exchange remains.
  function needsExchange(base,ledger,id,values,early){
    const left=gameTotals(base,ledger.entries).issued;
    if(!early)for(const [seat,stack] of Object.entries(ledger.finals||{})){
      if(+seat===+id||stack.money!=null)continue;
      for(const d in left)left[d]-=Number(stack[d]||0);
    }
    return Object.keys(left).some(d=>Number(values[d]||0)>left[d]);
  }
  function stackValue(base,entries,counts){
    return countStack(base,counts,gameTotals(base,entries).issued);
  }
  // Fallback only. Search two group sizes jointly, from high denominations
  // down. An omitted denomination doesn't relax the order of the others.
  function splitStack(denoms,cents,players,stock,fixed=null){
    const d=[...new Set(denoms)].sort((a,b)=>a-b),n=d.length;
    const supply=stockLimits(stock,1);
    if(!supply||!Number.isInteger(players)||players<2||players>30||!Number.isSafeInteger(cents)||cents<1||cents>500000||
       n<2||d.some(v=>!DENOMINATIONS.includes(v)||supply[v]===0)||!d.some(v=>supply[v]!=null))return {ok:false};
    const rates=fixed!==null?[fixed]:d.some(v=>v>=500)?[...EXTRA_RATES,...RATES]:RATES;
    let best=null,score=Infinity;
    for(const rate of rates){
      if(!validRate(d,rate))continue;
      const units=d.map(v=>unitCents(v,rate));
      const caps=d.map((v,i)=>supply[v]??players*Math.floor(cents/units[i]));
      const capacity=[],divisor=[];
      for(let i=0;i<n;i++){
        capacity[i]=(capacity[i-1]||0)+caps[i]*units[i];
        divisor[i]=gcd(divisor[i-1]||0,units[i]);
      }
      if(capacity[n-1]<players*cents||cents%divisor[n-1]||units[n-1]>cents)continue;
      const weight=units.reduce((s,u,i)=>s+u*(n-i),0);
      const a=Array(n),b=Array(n);
      for(let q=1;q<=players/2;q++){
        const p=players-q;
        if(caps.some(c=>c<q))break;
        // Bound synchronous work on large or unsatisfiable inventories.
        let budget=Math.floor(14000/Math.floor(players/2));
        function visit(i,x,y,loA,loB){
          if(--budget<0||x*p+y*q>capacity[i]||x%divisor[i]||y%divisor[i])return;
          const u=units[i];
          // If only the smaller group can use a scarce colour, reserve it.
          if(i>0){
            let ga=0,gb=0,ma=0,mb=0;
            for(let k=0;k<=i;k++){
              const ca=Math.floor(caps[k]/p),cb=Math.floor(caps[k]/q);
              const canA=ca>=loA&&x>=loA*units[k],canB=cb>=loB&&y>=loB*units[k];
              if(!canA&&!canB)return;
              if(canA){ga=gcd(ga,units[k]);ma+=ca*units[k]}
              if(canB){gb=gcd(gb,units[k]);mb+=cb*units[k]}
            }
            if(x>ma||y>mb||x%ga||y%gb)return;
          }
          if(i===0){
            a[0]=x/u;b[0]=y/u;
            if(!x&&!y||x&&a[0]<loA||y&&b[0]<loB||a.every((v,j)=>v===b[j]))return;
            const groups=[a,b].map((counts,k)=>{
              const rows=d.map((denom,j)=>({denom,count:counts[j],unitCents:units[j],subtotalCents:counts[j]*units[j]}));
              return {players:k?q:p,rows,chips:counts.reduce((s,v)=>s+v,0)};
            });
            const loss=groups.reduce((s,g)=>s+stackScore(g)+15*g.rows.filter(r=>!r.count).length,0)+
              Math.abs(groups[0].chips-groups[1].chips)+a.reduce((s,v,j)=>s+Math.abs(v-b[j]),0);
            if(loss<score){
              score=loss;
              const rows=groups[0].rows.map((row,j)=>({...row,issued:a[j]*p+b[j]*q}));
              best={ok:true,rate,total:cents,rows,groups,chips:groups[0].chips};
            }
            return;
          }
          // Try quantities near a smooth pyramid first, then fan out.
          const ideal=Math.round(cents*(n-i)/weight);
          const maxA=Math.min(Math.floor(x/u),Math.floor(caps[i]/p)),midA=Math.min(maxA,ideal);
          for(let j=0;j<=2*maxA&&budget>0;j++){
            const ca=midA+(j%2?-(j+1)/2:j/2);
            if(--budget<0)return;
            if(ca<0||ca>maxA||ca&&ca<loA||(x-ca*u)%divisor[i-1])continue;
            const maxB=Math.min(Math.floor(y/u),Math.floor((caps[i]-p*ca)/q)),midB=Math.min(maxB,ideal);
            for(let k=0;k<=2*maxB&&budget>0;k++){
              if(--budget<0)return;
              const cb=midB+(k%2?-(k+1)/2:k/2);
              if(cb<0||cb>maxB||cb&&cb<loB||!ca&&!cb)continue;
              a[i]=ca;b[i]=cb;
              visit(i-1,x-ca*u,y-cb*u,ca||loA,cb||loB);
            }
          }
        }
        visit(n-1,cents,cents,1,1);
      }
    }
    return best||{ok:false};
  }
  // Both blinds must be payable without change by every starting stack.
  function blinds(base){
    if(base.p<2)return null;
    const stacks=base.bundles?.flatMap(b=>b.variants||[b])||base.groups||[base];
    const nominal=base.bundles?Math.min(...stacks.map(g=>g.nominal)):base.nominal;
    const possible=stacks.map(({rows})=>{
      let values=new Map([[0,0]]);
      for(const {denom,count} of rows){
        const previous=[...values];
        for(const [v,n] of previous)for(let k=1;k<=Math.min(4-n,count);k++){
          const amount=v+k*denom;
          if(amount<nominal&&n+k<(values.get(amount)??Infinity))values.set(amount,n+k);
        }
      }
      return values;
    });
    let best=null,score=Infinity;
    for(const small of possible[0].keys()){
      const big=2*small;
      if(!small||!possible.every(m=>m.has(small)&&m.has(big)))continue;
      const depth=nominal/big;
      const loss=Math.abs(Math.log(depth/100))+.06*Math.max(...possible.map(m=>m.get(small)+m.get(big)));
      if(loss<score){score=loss;best={small,big,depth}}
    }
    return best;
  }
  // Exact small payments using up to four physical chips. Prefer fewer
  // chips and then repeatability, not merely the printed denomination.
  function blindPayment(rows,amount){
    if(!Number.isSafeInteger(amount)||amount<1)return null;
    const usable=rows.filter(r=>r.count>0&&r.denom<=amount),counts=Array(usable.length).fill(0);
    let best=null;
    function visit(i,left,pieces,copies){
      if(!left){
        if(!best||pieces<best.pieces||(pieces===best.pieces&&copies>best.copies))
          best={pieces,copies,rows:usable.flatMap((r,j)=>counts[j]?[{denom:r.denom,count:counts[j]}]:[])};
        return;
      }
      if(i===usable.length||pieces>=4||pieces>=(best?.pieces??5))return;
      const r=usable[i],max=Math.min(r.count,4-pieces,Math.floor(left/r.denom));
      for(let n=max;n>=0;n--){
        counts[i]=n;visit(i+1,left-n*r.denom,pieces+n,n?Math.min(copies,Math.floor(r.count/n)):copies);
      }
      counts[i]=0;
    }
    visit(0,amount,0,Infinity);return best;
  }
  function blindPlanFor(base,pair){
    if(!pair||base.p<2||!Number.isSafeInteger(pair.small)||!Number.isSafeInteger(pair.big)||pair.small<1||pair.big<=pair.small)return null;
    const stacks=base.bundles?.flatMap(b=>b.variants||[b])||base.groups||[base];
    const nominal=Math.min(...stacks.map(g=>g.nominal??nominalTotal(g.rows)));
    if(pair.big>=nominal||!stacks.every(g=>blindPayment(g.rows,pair.small)&&blindPayment(g.rows,pair.big)))return null;
    return {small:pair.small,big:pair.big,depth:nominal/pair.big};
  }
  // Keep the original exact allocator as a guaranteed fallback. Refit
  // around the actual blind payment combinations rather than enforcing
  // decreasing counts independently of the stakes.
  function adaptiveOpening(denoms,buyins,standard,stock={},fixed=null,manual=null){
    const mixed=buyins.some(c=>c!==standard),p=buyins.length,d=[...new Set(denoms)].sort((a,b)=>a-b);
    const allocate=rate=>mixed?mixedStacks(d,buyins,standard,stock,rate):openingStack(d,standard,p,stock,rate);
    let original=allocate(fixed);
    const supplies=stockLimits(stock,1);
    // The usual rates cover common sets. If they miss an exact deal (for
    // example only denomination 15), try all compatible whole-tetri rates.
    // A manual rate never changes.
    const hasAutomaticBlinds=r=>r.ok&&!!blinds({...r,p,nominal:nominalTotal(r.rows)});
    const needsPlayableRate=()=>!original.ok||(!manual&&p>1&&!hasAutomaticBlinds(original));
    if(needsPlayableRate()&&fixed===null&&supplies&&d.length&&d.every(v=>DENOMINATIONS.includes(v))&&
       p>=1&&p<=30&&buyins.every(c=>Number.isSafeInteger(c)&&c>0&&c<=500000)&&
       Number.isSafeInteger(standard)&&standard>0&&standard<=500000){
      const usable=d.filter(v=>(supplies[v]??Infinity)>0);
      if(usable.length){
        const dg=d.reduce(gcd),cg=buyins.reduce(gcd),rates=[];
        for(let k=1;k*k<=cg;k++)if(cg%k===0){
          rates.push(k/dg);if(k*k!==cg)rates.push(cg/k/dg);
        }
        const ideal=standard/(45*usable[0]);
        rates.sort((a,b)=>Math.abs(Math.log(a/ideal))-Math.abs(Math.log(b/ideal)));
        for(const rate of rates){
          if(original.ok&&rate===original.rate)continue;
          const candidate=allocate(rate);
          if(candidate.ok&&(!original.ok||hasAutomaticBlinds(candidate)))original=candidate;
          if(!needsPlayableRate())break;
        }
        // If unavailable colours restrict the integer-tetri course, a
        // single usable colour can still fund exact whole nominal stacks.
        // Use the existing exact fractional-rate accounting in that case.
        if(needsPlayableRate()&&!manual){
          const divisor=buyins.reduce(gcd,standard);
          const totalUnits=buyins.reduce((sum,c)=>sum+c/divisor,0);
          for(const v of usable){
            const cap=Math.floor((supplies[v]??Infinity)/totalUnits);
            const perUnit=Math.min(cap,Math.max(1,Math.round(45/(standard/divisor))));
            if(perUnit<1)continue;
            const target=(standard/divisor)*perUnit*v;
            if(!Number.isSafeInteger(target)||target>9999999999)continue;
            const r=fractionalOpening(d,buyins,standard,stock,standard,target);
            if(r.ok&&(p<2||r.blindPlan||!original.ok))return r;
          }
        }
      }
    }
    if(!original.ok||p<2)return original;
    function apply(result,pair){
      const base={...result,p,nominal:nominalTotal(result.rows)};
      if(!pair)return {...result,blindPlan:null};
      const valid=blindPlanFor(base,pair);
      if(result.groups||result.bundles?.some(g=>g.variants))return {...result,blindPlan:valid};
      const groups=result.bundles||[{cents:standard,ids:buyins.map((_,i)=>i+1),rows:result.rows,chips:result.chips,nominal:base.nominal}];
      const rate=result.rate,values=d.map(v=>unitCents(v,rate)),smallest=Math.min(...groups.map(g=>g.nominal));
      if(pair.big>=smallest)return {...result,blindPlan:null};
      const nominalRows=d.map(denom=>({denom,count:Math.floor((supplies[denom]??Infinity)/p)}));
      // Infinite unknown stock must not constrain payments.
      for(const r of nominalRows)if(!Number.isFinite(r.count))r.count=4*Math.max(8,p);
      const a=blindPayment(nominalRows,pair.small),b=blindPayment(nominalRows,pair.big);
      if(!a||!b)return {...result,blindPlan:valid};
      const wanted=new Map();
      for(const pay of [a,b])for(const r of pay.rows){
        const supply=supplies[r.denom]??Infinity;
        // Leave roughly 10% of known working colours in the bank, but
        // never sacrifice the ability to post a blind just to keep reserve.
        const available=Math.floor(supply/p);
        const reserve=Math.floor(supply*.9/p);
        // Prefer about twelve physical chips for a directly payable blind.
        // Multi-chip payments need more pieces, but should not multiply
        // that target by the full number of pieces in the payment.
        const workingTarget=Math.min(20,12+3*(r.count-1));
        const desired=Math.min(available,Math.max(r.count,reserve),Math.max(r.count,Math.floor(smallest/(4*r.denom))),workingTarget);
        wanted.set(r.denom,Math.max(wanted.get(r.denom)||0,desired));
      }
      // With a fixed rate all exact layouts leave the same bank value.
      // Protect more physical change when less than a fifth of value is left.
      const known=d.every(v=>supplies[v]!=null);
      const stockCount=known?d.reduce((s,v)=>s+supplies[v],0):Infinity;
      const stockValue=known?d.reduce((s,v,i)=>s+supplies[v]*values[i],0):Infinity;
      const reserve=buyins.reduce((s,n)=>s+n,0) > .8*stockValue ? .3 : .2;
      function quality(g){
        const rows=g.rows,sp=blindPayment(rows,pair.small),bp=blindPayment(rows,pair.big);
        if(!sp||!bp)return Infinity;
        const shortage=[...wanted].reduce((sum,[v,n])=>sum+Math.max(0,n-(rows.find(r=>r.denom===v)?.count??0)),0);
        const excess=rows.reduce((sum,r)=>{
          if(!wanted.has(r.denom))return sum;
          const over=Math.max(0,r.count-wanted.get(r.denom)-2);
          return sum+over*over;
        },0);
        const working=rows.filter(r=>wanted.has(r.denom));
        const floor=Math.min(...working.map(r=>r.count));
        const workingMax=Math.max(...wanted.keys());
        // Larger denominations may exceed the working colours if needed,
        // but prefer a gentler taper rather than an inverted opening stack.
        const inversion=rows.reduce((sum,r)=>sum+(r.denom>workingMax?Math.max(0,r.count-floor):0),0);
        const tiny=rows.reduce((s,r)=>s+(r.denom<pair.small&&!wanted.has(r.denom)?r.count:0),0);
        const rise=rows.filter(r=>r.count&&!wanted.has(r.denom)&&r.denom>=pair.small);
        const taper=rise.reduce((s,r,i)=>s+(i?Math.max(0,r.count-rise[i-1].count):0),0);
        const nominal=g.nominal??nominalTotal(rows);
        const large=rows.reduce((n,r)=>n+(4*r.denom>nominal?r.count:0),0);
        const missing=rows.filter(r=>!r.count&&r.denom>=pair.small&&4*r.denom<=nominal&&(supplies[r.denom]??Infinity)>=p).length;
        const baseRise=working.reduce((n,r,i)=>n+(i?Math.max(0,r.count-working[i-1].count):0),0);
        return 45*Math.max(0,g.chips*p/stockCount-(1-reserve))+shortage*24+excess*.8+inversion*10+(sp.pieces+bp.pieces)*2+tiny*1.5+taper*6+
          baseRise*3+large*85+missing*19+countDistance(g.chips)*1.8+Math.abs(g.chips-45)*.25;
      }
      // Preserve established layouts that already meet the working-colour
      // target and have a balanced shape.
      if(valid&&groups.every(g=>quality(g)<=10))return {...result,blindPlan:valid};
      let budget=24000;
      function fit(g,limits,lock=true){
        const old=d.map(v=>g.rows.find(r=>r.denom===v)?.count??0),caps=d.map((v,i)=>Math.min(limits[v]??Infinity,Math.floor(g.cents/values[i]),4*v>g.nominal?old[i]:Infinity));
        const ideal=d.map((v,i)=>Math.min(caps[i],wanted.has(v)?wanted.get(v):v<pair.small?Math.min(2,old[i]):4*v>g.nominal?0:Math.max(1,Math.min(old[i],Math.floor(g.nominal/(4*v))))));
        const counts=Array(d.length).fill(0),div=Array(d.length+1).fill(0);
        for(let i=d.length-1;i>=0;i--)div[i]=gcd(div[i+1],caps[i]?values[i]:0);
        let best=null,loss=Infinity;
        function visit(i,left,cost){
          if(--budget<0||cost>=loss)return;
          if(i===d.length){
            if(left)return;
            const rows=d.map((denom,j)=>({denom,count:counts[j],unitCents:values[j],subtotalCents:counts[j]*values[j]}));
            const candidate={...g,rows,chips:counts.reduce((s,x)=>s+x,0),nominal:nominalTotal(rows)};
            const score=cost+quality(candidate);
            if(score<loss){best=candidate;loss=score}
            return;
          }
          if(left&&(!div[i]||left%div[i]))return;
          const hi=Math.min(caps[i],Math.floor(left/values[i]));
          const tail=values.slice(i+1).reduce((s,v,j)=>s+v*caps[i+j+1],0);
          const fixedCount=lock&&groups.length>1?wanted.get(d[i]):undefined;
          const lo=Math.max(fixedCount??0,Math.ceil((left-tail)/values[i]));
          const top=Math.min(hi,fixedCount??hi);
          if(lo>top)return;
          const center=Math.max(lo,Math.min(top,ideal[i]));
          for(let z=0;z<=2*Math.max(center-lo,top-center)&&budget>0;z++){
            const x=center+(z%2?-(z+1)/2:z/2);
            if(z/2>Math.sqrt(loss-cost)+Math.abs(center-ideal[i])+1)break;
            if(x<lo||x>top)continue;
            counts[i]=x;visit(i+1,left-x*values[i],cost+(x-ideal[i])**2);
          }
        }
        visit(0,g.cents,0);
        return best;
      }
      const ordered=[...groups].sort((a,b)=>a.cents-b.cents);
      const left={...supplies},fitted=new Map();
      for(const g of ordered){
        // Keep the other groups' existing allocation available while refitting.
        const reserved=Object.fromEntries(d.map((v,i)=>[v,ordered.filter(o=>o!==g&&!fitted.has(o.cents)).reduce((s,o)=>s+o.ids.length*(wanted.get(v)??o.rows.find(r=>r.denom===v)?.count??0),0)]));
        const limits=Object.fromEntries(d.filter(v=>left[v]!=null).map(v=>[v,Math.floor((left[v]-reserved[v])/g.ids.length)]));
        if(Object.values(limits).some(v=>v<0))return {...result,blindPlan:valid};
        const next=fit(g,limits)||fit(g,limits,false);
        if(!next)return {...result,blindPlan:valid};
        const chosen=groups.length>1||quality(next)<quality(g)?next:g;
        for(const r of chosen.rows)if(left[r.denom]!=null)left[r.denom]-=g.ids.length*r.count;
        fitted.set(g.cents,chosen);
      }
      const bundles=groups.map(g=>fitted.get(g.cents));
      // Preserve balanced betting colours in mixed games, unless a manual
      // selection could not be paid by the original stacks.
      const gap=gs=>[...wanted.keys()].reduce((sum,v)=>sum+Math.max(...gs.map(g=>g.rows.find(r=>r.denom===v)?.count??0))-Math.min(...gs.map(g=>g.rows.find(r=>r.denom===v)?.count??0)),0);
      if(valid&&(gap(bundles)>gap(groups)+2||bundles.reduce((sum,g)=>sum+g.ids.length*quality(g),0)>=groups.reduce((sum,g)=>sum+g.ids.length*quality(g),0)))return {...result,blindPlan:valid};
      const rows=result.bundles?bundles[0].rows.map((r,i)=>({...r,issued:bundles.reduce((s,g)=>s+g.ids.length*g.rows[i].count,0)})):bundles[0].rows;
      if(rows.some(r=>(r.issued??r.count*p)>(supplies[r.denom]??Infinity)))return {...result,blindPlan:valid};
      const used=rows.filter(r=>r.count>0);
      const adapted={...result,rows,chips:bundles[0].chips,strict:used.every((r,i)=>!i||used[i-1].count>r.count),pyramid:used.every((r,i)=>!i||used[i-1].count>=r.count)?'relaxed':'exact',...(result.bundles?{bundles}:{})};
      const plan=blindPlanFor({...adapted,p,nominal:nominalTotal(rows)},pair);
      return plan?{...adapted,blindPlan:plan}:{...result,blindPlan:valid};
    }
    const automatic=blinds({...original,p,nominal:nominalTotal(original.rows)});
    let result=apply(original,manual||automatic);
    if(manual&&!result.blindPlan&&fixed===null){
      for(const rate of (d.some(v=>v>=500)?[...EXTRA_RATES,...RATES]:RATES)){
        if(rate===original.rate)continue;
        const candidate=allocate(rate);
        if(!candidate.ok)continue;
        const adapted=apply(candidate,manual);
        if(adapted.blindPlan){result=adapted;break}
      }
    }
    return {...result,blindUnavailable:!!manual&&!result.blindPlan};
  }
  // Replay entries in order. Seat numbers are never recycled while a game is open.
  function labelSeats(people){
    const keys=people.map(p=>p.name.trim().normalize().toLocaleLowerCase('ru'));
    const counts=new Map();
    for(const key of keys)counts.set(key,(counts.get(key)||0)+1);
    return people.map((p,i)=>({...p,displayName:p.name+(counts.get(keys[i])>1?' · №'+p.id:'')}));
  }
  function accounts(base,ledger){
    const people=[],unassigned=[];
    function seat(amount){
      const id=people.length+1;
      people.push({id,name:ledger.names?.[id]||'Игрок '+id,initial:amount,bought:amount,history:[],exit:null});
    }
    for(let i=0;i<base.p;i++)seat(base.buyins?.[i]??base.cents);
    ledger.entries.forEach((e,index)=>{
      if(e.kind==='join'){seat(e.amount);return}
      const person=people[e.player-1];
      if(!person||person.exit){
        unassigned.push({index,amount:e.amount,last:people.length});
        return;
      }
      if(e.kind==='exit')person.exit=e;
      else person.bought+=e.amount;
      person.history.push(e);
    });
    return {people:labelSeats(people),unassigned};
  }
  // Reverse exactly one recorded operation. Replay all surviving operations
  // in chronological order: a valid final balance alone is not sufficient.
  // Return a new ledger so a rejected correction never changes the saved game.
  function cancelOperation(base,ledger,index,stock={}){
    const entries=ledger.entries,removed=entries[index];
    if(!Number.isInteger(index)||index<0||!removed)return {ok:false,reason:'missing'};
    let joined=base.p,removedSeat=null;
    for(let i=0;i<=index;i++)if(entries[i].kind==='join'){
      joined++;
      if(i===index)removedSeat=joined;
    }
    if(removedSeat!==null&&entries.slice(index+1).some(e=>e.kind!=='join'&&(e.player===removedSeat||!e.player)))
      return {ok:false,reason:'dependent'};
    const nextEntries=entries.filter((_,i)=>i!==index).map(e=>
      removedSeat!==null&&e.player>removedSeat?{...e,player:e.player-1}:{...e});
    const names={...ledger.names};
    if(removedSeat!==null){
      const people=accounts(base,ledger).people;
      for(let id=removedSeat;id<=people.length;id++)delete names[id];
      // Preserve even a generated name for other players when their seat IDs shift.
      for(const p of people)if(p.id>removedSeat)names[p.id-1]=p.name;
    }
    const next={...ledger,entries:nextEntries,names};
    delete next.finals;delete next.endedAt;
    let seatCount=base.p,active=new Set(Array.from({length:base.p},(_,i)=>i+1));
    let remaining=gameTotals(base,[]).bank;
    const issued=gameTotals(base,[]).issued;
    const limits=remainingStock(stock,base.rows,base.p,[]);
    if(!limits)return {ok:false,reason:'stock'};
    let exchanged=false;
    for(const e of nextEntries){
      exchanged ||= !!e.exchanged;
      if(e.kind==='join'){
        active.add(++seatCount);
        if(active.size>30)return {ok:false,reason:'players'};
      }else if(e.player&&!active.has(e.player))return {ok:false,reason:'dependent'};
      else if(e.kind==='exit'){
        if(!e.player)return {ok:false,reason:'dependent'};
        active.delete(e.player);
      }
      // Old unassigned rebuys may still be assigned on the results screen.
      const sign=e.kind==='exit'?-1:1;
      remaining+=sign*e.amount;
      if(remaining<0)return {ok:false,reason:'bank'};
      for(const row of e.rows){
        if(!Object.hasOwn(issued,row.denom))return {ok:false,reason:'stock'};
        issued[row.denom]+=sign*row.count;
        if(!exchanged&&issued[row.denom]<0)return {ok:false,reason:'chips'};
        if(Object.hasOwn(limits,row.denom)){
          limits[row.denom]-=sign*row.count;
          if(limits[row.denom]<0)return {ok:false,reason:'stock'};
        }
      }
    }
    if(!active.size&&remaining>0)return {ok:false,reason:'players'};
    return {ok:true,ledger:next,removed};
  }
  function settlement(base,ledger){
    const {people,unassigned}=accounts(base,ledger);
    const totals=gameTotals(base,ledger.entries);
    const diff={...totals.issued};
    // Derive the last stack on each read. Undo and late entry must not leave a saved winner.
    const survivor=people.length>1 && totals.players===1 && !unassigned.length
      ? people.find(p=>!p.exit) : null;
    const remaining=totals.bank-people.reduce((sum,p)=>sum+(p.exit?.amount||0),0);
    // A valid cash-out of the entire remaining bank leaves every other
    // active seat with a zero stack. Derive this result without fake exits,
    // so undoing the cash-out restores the original seats automatically.
    const exhausted=remaining===0&&!unassigned.length&&people.some(p=>p.exit);
    let moneyOnly=people.some(p=>p.exit?.moneyOnly);
    const exchanged=ledger.entries.some(e=>e.exchanged)||Object.values(ledger.finals||{}).some(s=>s?.exchanged);
    const fractions=[];
    let pending=0,returned=0,paid=0;
    for(const person of people){
      const exit=person.exit,counts=ledger.finals?.[person.id];
      if(exit){
        person.value=exit.amount;
        if(exit.paid)paid+=exit.amount;
      }else if(exhausted){
        person.value=0;
      }else if(person===survivor && remaining>=0){
        person.value=remaining;
        for(const d of Object.keys(diff))diff[d]=0;
      }else{
        if(!counts){pending++;continue}
        if(Number.isSafeInteger(counts.money)&&counts.money>=0){
          moneyOnly=true;
          person.value=counts.money;
          person.net=person.value-person.bought;
          returned+=person.value;
          continue;
        }
        const stack=exchanged?countStack(base,counts):stackValue(base,ledger.entries,counts);
        if(!stack.ok){pending++;continue}
        person.value=stack.cents;
        if(base.ratio){
          const x=BigInt(stack.nominal)*BigInt(base.ratio.anchor),y=BigInt(base.ratio.target);
          person.value=Number(x/y);
          fractions.push({person,remainder:Number(x%y)});
        }
        for(const d of Object.keys(diff))diff[d]-=Number(counts[d]||0);
      }
      person.net=person.value-person.bought;
      returned+=person.value;
    }
    // Preserve exact nominal conservation even when two different totals
    // would round to the same number of tetri.
    const nominalGap=Object.entries(diff).reduce((sum,[d,n])=>sum+Number(d)*n,0);
    const balanced=exchanged?(moneyOnly||exhausted||nominalGap===0):Object.values(diff).every(v=>moneyOnly?v>=0:v===0);
    if(fractions.length){
      const target=base.ratio.target;
      const complete=!pending&&!moneyOnly&&balanced;
      const sum=fractions.reduce((n,f)=>n+f.remainder,0);
      const carry=exitCarry(base,ledger.entries);
      const rounded=Number((2n*(BigInt(sum)+carry)+BigInt(target))/(2n*BigInt(target)));
      let extra=complete?totals.bank-returned:rounded;
      fractions.sort((a,b)=>b.remainder-a.remainder||a.person.id-b.person.id);
      for(const {person,remainder} of fractions){
        if(extra<=0||!remainder)break;
        person.value++;person.net++;returned++;extra--;
      }
    }
    const gap=totals.bank-returned;
    const ok=remaining>=0&&!unassigned.length&&!pending&&!gap&&balanced&&people.reduce((s,x)=>s+x.net,0)===0;
    const transfers=[];
    const mode=paid||ledger.mode!=='net'?'bank':'net';
    if(ok&&mode==='bank'){
      for(const p of people)if(p.value&&!p.exit?.paid)transfers.push({from:0,to:p.id,amount:p.value});
    }else if(ok){
      const side=sign=>people.filter(p=>p.net*sign>0).map(p=>({id:p.id,left:Math.abs(p.net)})).sort((a,b)=>b.left-a.left);
      const winners=side(1),losers=side(-1);
      let i=0,j=0;
      while(i<losers.length&&j<winners.length){
        const a=losers[i],b=winners[j],amount=Math.min(a.left,b.left);
        transfers.push({from:a.id,to:b.id,amount});
        a.left-=amount;b.left-=amount;
        if(!a.left)i++;
        if(!b.left)j++;
      }
    }
    const completed=!!(ok&&(survivor||exhausted));
    const bestNet=ok?Math.max(...people.map(p=>p.net)):null;
    const leaders=ok?people.filter(p=>p.net===bestNet).map(p=>p.id):[];
    return {people,unassigned,paid,mode,pending,returned,moneyOnly,exchanged,nominalGap,bank:totals.bank,gap,diff,ok,transfers,
      completed,exhausted,leaders,winner:completed&&leaders.length===1?leaders[0]:null};
  }
  const api={needsExchange,fractionalOpening,exitAmount,adaptiveOpening,blindPayment,nearestStack,manualStackStock,openingStack,cancelOperation,labelSeats,mixedStacks,accounts,settlement,splitStack,blinds,issue,rebuyPresets,gameTotals,stackValue,countStack,BASIC_DENOMINATIONS,EXTRA_DENOMINATIONS,DENOMINATIONS,RATES,parseMoney,parseNominal,nominalFromCents,centsFromNominal,parseStock,stockLimits,solve,autoStack,alternatives,nominalTotal,remainingStock,solveRebuy,solveExactChange};
  if(typeof module!=='undefined')module.exports=api; else root.PokerMath=api;
})(typeof window!=='undefined'?window:globalThis);
