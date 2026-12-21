'use strict';
function scanChips({width:w,height:h,data}){
 const s=4,W=Math.floor(w/s),H=Math.floor(h/s),N=W*H;
 const labels=new Uint8Array(N),seen=new Uint8Array(N),queue=new Int32Array(N);
 const names=['','Красный','Зелёный','Синий','Чёрный','Белый','Жёлтый','Фиолетовый'];
 function classify(r,g,b){
   const hi=Math.max(r,g,b),lo=Math.min(r,g,b),sat=(hi-lo)/hi;
   if(hi<28)return 4;
   if(sat>.23){
     if(hi===g&&g>r*1.04)return 2;
     if(hi===b)return r>g*1.06?7:3;
     if(hi===r&&r>g*1.27)return 1;
     if(hi===r&&g>b*1.6&&sat>.55)return 6;
   }
   if(hi<82)return 4;
   if(hi>135&&hi<241&&sat<.16)return 5;
   return 0;
 }
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   let r=0,g=0,b=0;
   for(let j=0;j<s;j++)for(let i=0;i<s;i++){
     const k=((y*s+j)*w+x*s+i)*4;r+=data[k];g+=data[k+1];b+=data[k+2];
   }
   labels[y*W+x]=classify(r/16,g/16,b/16);
 }
 // Find repeating light or dark seams on adjacent scan lines, in both directions.
 const stacks=[];let runs=0;
 for(const vertical of [false,true]){
   const length=vertical?h:w,cross=vertical?w:h;
   for(let v=8;v<cross-8;v+=8){
     const a=new Float32Array(length);
     for(let u=0;u<length;u++){
       for(let z=-2;z<=2;z++){
         const k=4*(vertical?u*w+v+z:(v+z)*w+u);
         a[u]+=(data[k]+data[k+1]+data[k+2])/15;
       }
     }
     const peaks=[];
     for(let i=3;i<length-3;i++){
       const left=a[i]-a[i-2],right=a[i]-a[i+2];
       if((a[i]-a[i-1])*(a[i]-a[i+1])>=0&&left*right>0&&Math.abs(left+right)>5)
         peaks.push({i,sign:Math.sign(left),power:Math.abs(left+right)});
     }
     for(let j=0;j<peaks.length;j++){
       const p=peaks[j];
       for(let k=j+1;k<peaks.length;k++){
         const q=peaks[k],gap=q.i-p.i;
         if(gap>Math.max(12,Math.min(w,h)/42))break;
         if(gap<4||q.sign!==p.sign)continue;
         let last=q.i,n=2;
         for(let m=k+1;m<peaks.length;m++){
           const z=peaks[m],step=(last-p.i)/(n-1);
           if(z.i-last>step*1.13+0.8)break;
           if(z.sign===p.sign&&Math.abs(z.i-last-step)<step*.13+.8){last=z.i;n++}
         }
         if(n<7||last-p.i<Math.min(w,h)*.054)continue;
         const step=(last-p.i)/(n-1);
         const votes=Array(8).fill(0);
         for(let u=p.i;u<=last;u++){
           const i=vertical?Math.floor(u/s)*W+Math.floor(v/s):Math.floor(v/s)*W+Math.floor(u/s);
           votes[labels[i]]++;
         }
         const c=votes.indexOf(Math.max(...votes));
         if(!c||votes[c]<(last-p.i)* .83)continue;
         if(++runs>30000||stacks.length>2000)return [];
         const mid=(last+p.i)/2;
         let group=stacks.find(g=>g.c===c&&g.vertical===vertical&&v-g.end<=32&&Math.abs(g.step-step)<step*.15&&Math.abs(g.mid-mid)<(g.len+last-p.i)*.36);
         if(!group){group={vertical,c,start:v,mid,step,len:last-p.i,lines:[]};stacks.push(group)}
         group.end=v;
         if(last-p.i>group.len){group.mid=mid;group.len=last-p.i;group.step=step}
         group.lines.push({lo:p.i,hi:last,n,v,step});
       }
     }
   }
 }
 const median=arr=>arr.sort((a,b)=>a-b)[Math.floor(arr.length/2)];
 const candidates=[],out=[];
 for(const g of stacks){
   const support=new Set(g.lines.map(a=>a.v)).size;
   if(g.end-g.start<Math.max(24,g.step*4)||support<5)continue;
   const longest=new Map();
   for(const line of g.lines){
     const old=longest.get(line.v);
     if(!old||line.hi-line.lo>old.hi-old.lo)longest.set(line.v,line);
   }
   const lines=[...longest.values()].filter(a=>a.hi-a.lo>=g.len*.84);
   const step=median(lines.map(a=>a.step)),lo=median(lines.map(a=>a.lo)),hi=median(lines.map(a=>a.hi));
   const span=hi-lo,wide=g.end-g.start;
   if(span>wide*4||wide<step*(g.vertical?3:5)||step<wide/22)continue;
   candidates.push({...g,step,lo,hi,score:support*span/(step*step)*Math.min(1,lines.length/8)});
 }
 const accepted=[];
 for(const g of candidates.sort((a,b)=>b.score-a.score)){
   const {vertical,lo,hi,start,end,c,step}=g;
   if(accepted.some(a=>a.vertical===vertical&&Math.min(end,a.end)>Math.max(start,a.start)&&Math.min(hi,a.hi)-Math.max(lo,a.lo)>.25*Math.min(hi-lo,a.hi-a.lo)))continue;
   accepted.push(g);
   if(vertical)continue;
   const n=Math.round((hi-lo)/step)+1;
   let prev;
   for(let i=0;i<n;i++){
     const votes=Array(8).fill(0),u=Math.floor((lo+step*i)/s);
     for(let v=Math.ceil(start/s);v<=Math.floor(end/s);v++)for(let a=-1;a<=1;a++)votes[labels[v*W+u+a]]++;
     const color=votes.indexOf(Math.max(...votes));
     const name=names[!color||color===4&&c!==4&&votes[4]<.9*(end-start)/s*3?c:color];
     if(!prev||prev.color!==name){prev={color:name,x:Math.round(lo+step*(i-.5)),y:start,dx:0,dy:end-start,count:0};out.push(prev)}
     prev.count++;prev.dx=Math.round(prev.count*step);
   }
   for(let j=Math.max(0,Math.floor((start-step*2)/s));j<=Math.min(H-1,Math.ceil((end+step*2)/s));j++)
     labels.fill(0,j*W+Math.max(0,Math.floor((lo-step)/s)),j*W+Math.min(W,Math.ceil((hi+step)/s)));
 }
 function filter(radius,mode){
   const prev=labels.slice(),votes=new Int32Array(8);
   for(let i=0;i<N;i++){
     votes.fill(0);const x=i%W,y=Math.floor(i/W);
     let total=0;
     for(let j=Math.max(0,y-radius);j<=Math.min(y+radius,H-1);j++)
       for(let a=Math.max(0,x-radius);a<=Math.min(W-1,x+radius);a++){votes[prev[j*W+a]]++;total++}
     const top=Math.max(...votes.subarray(1));
     labels[i]=mode==='erode'?(votes[prev[i]]>=total*.94?prev[i]:0):top>=total*.44?votes.indexOf(top,1):0;
   }
 }
 

 function components(pad){seen.fill(0); for(let k=0;k<N;k++){
   if(!labels[k]||seen[k])continue;
   const c=labels[k];let l=W,t=H,r=0,b=0,n=1;queue[0]=k;seen[k]=1;
   for(let j=0;j<n;j++){
     const a=queue[j],x=a%W,y=Math.floor(a/W);
     l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
     for(const z of [a-W,a+W,x?a-1:-1,x<W-1?a+1:-1])if(labels[z]===c&&!seen[z]){seen[z]=1;queue[n++]=z}
   }
   const x=l*s-pad,y=t*s-pad,dx=(r-l+1)*s+2*pad,dy=(b-t+1)*s+2*pad,fill=n/(r-l+1)/(b-t+1);
   if(n>N*.6)continue;
   if(n<N*.002||Math.min(dx,dy)<24)continue;
   if(fill<.45||Math.min(dx,dy)<Math.min(w,h)*.065||dx/dy>1.85||dy/dx>2.5)continue;
   if(out.some(a=>Math.abs(a.x+a.dx/2-x-dx/2)<dx*.4&&Math.abs(a.y+a.dy/2-y-dy/2)<dy*.4))continue;
   if((x<=0||x+dx>=w-4)&&(y<=0||y+dy>=h-16))continue;
   const g=accepted.find(a=>a.vertical&&a.c===c&&a.start<x+dx&&a.end>x&&a.lo<y+dy&&a.hi>y);
   const peers=accepted.filter(a=>a.vertical&&a.lo<y+dy&&a.hi>y);
   if((g||peers.length>=3)&&dy>dx*1.15){
     // Approximate the visible side height by subtracting the projected top face.
     const pitches=peers.map(a=>a.step).sort((a,b)=>a-b);
     const pitch=pitches[Math.floor((pitches.length-1)/2)];
     out.push({color:names[c],x,y,dx,dy,count:Math.max(1,Math.round((dy-dx*.70)/pitch))});
   }else if(dy/dx<1.35||x+dx>=w-4)out.push({color:names[c],x,y,dx,dy,count:1});
 }
 }
 components(0);filter(2,'smooth');filter(4,'erode');components(16);return out;
}
if(typeof module!=='undefined')module.exports=scanChips;

// Color conventions differ between kits. Only suggest values, never apply a scan here.
function suggestChipValues(colors,saved={},allowed=[]){
 const base=colors.includes('Белый')
   ?{'Белый':5,'Красный':10,'Зелёный':20,'Синий':50,'Чёрный':100}
   :{'Красный':5,'Зелёный':10,'Синий':25,'Чёрный':50};
 const guesses={...base,'Жёлтый':500,'Фиолетовый':1000};
 const values={};
 const used=new Set();
 for(const color of colors){
   const value=Number(saved?.[color]);
   if(color!=='Другой'&&allowed.includes(value)){values[color]=value;used.add(value)}
 }
 for(const color of [...new Set(colors)].sort()){
   if(values[color]||!guesses[color])continue;
   const d=[guesses[color],...Object.values(guesses),...allowed].find(n=>allowed.includes(n)&&!used.has(n));
   if(d){values[color]=d;used.add(d)}
 }
 return values;
}
if(typeof module!=='undefined')module.exports.suggestChipValues=suggestChipValues;
