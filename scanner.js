'use strict';
if(typeof module!=='undefined')var chipModel=require('./chip-model');
function scanChips({width,height,data}){
 // In a packed tray the white edge markings break each colour into many
 // disconnected pieces. Look for parallel channels before labelling blobs.
 function tray(w,h,rgba){
   if(w<240||h<120)return [];
   const light=(x,y)=>rgba[(y*w+x)*4+1];
   const step=Math.max(1,Math.round(w/500));
   let start=-1,top=0,end=0;
   for(let y=0;y+step*4<h;y+=step*4){
     let edges=0;
     for(let x=0;x<w;x+=step)for(let j=0;j<4;j++)
       if(Math.abs(light(x,y+j*step)-light(x,y+(j+1)*step))>30)edges++;
     if(edges*step>w*.48){if(start<0)start=y}
     else start=-1;
     if(start>=0&&y-start>end-top){top=start;end=y}
   }
   let len=end-top;
   if(len<w*.15||len>w*.85)return [];
   for(let y=top+Math.floor(len*.65);y<end;y++){let dark=0;for(let x=0;x<w;x++)if(light(x,y)<50)dark++;if(dark>w*.6){len=y-top;break}}
   const profile=new Float64Array(w);
   for(let x=0;x<w;x++){
     for(let y=top+Math.round(len*.08);y<top+len*.68;y++)profile[x]+=light(x,y);
     profile[x]/=len*.6;
   }
   const valleys=[],rad=Math.max(3,Math.round(len*.05));
   for(let x=rad;x<w-rad;x++){
     let min=true;
     for(let i=x-rad;i<=x+rad;i++)if(profile[i]<profile[x]){min=false;break}
     if(min&&profile[x]<108&&Math.min(profile[x-rad],profile[x+rad])-profile[x]>22&&x-(valleys.at(-1)??-w)>rad)valleys.push(x);
   }
   const gaps=valleys.slice(1).map((x,i)=>x-valleys[i]).filter(v=>v>len*.14&&v<len*.45).sort((a,b)=>a-b);
   if(gaps.length<5)return [];
   const pitch=gaps[Math.floor(gaps.length/2)],rows=[];
   if(w-valleys.at(-1)<pitch*1.2)valleys.push(w);
   if(valleys[0]>pitch*.8&&valleys[0]<pitch*1.2)valleys.unshift(0);
   for(let i=1;i<valleys.length;i++){
     const x=valleys[i-1],dx=valleys[i]-x;
     if(Math.abs(dx-pitch)>pitch*.23)continue;
     let r=0,g=0,b=0,n=0,edges=0;
     for(let y=top+Math.round(len*.08);y<top+len*.68;y++)
       for(let u=x+Math.ceil(dx*.2);u<x+dx*.8;u++){
         const k=(y*w+u)*4;
         r+=rgba[k];g+=rgba[k+1];b+=rgba[k+2];n++;
         if(Math.abs(light(u,y)-light(u,y+step))>27)edges++;
       }
     if(edges<n*.09)continue;
     const color=r>g*1.32?'Красный':g>r*1.055&&g>b*1.05?'Зелёный':b>g*1.045&&b>r*1.015?'Синий':g/n>158?'Белый':'Чёрный';
     rows.push({x,y:top,dx,dy:len,color,uncertain:true,tray:true});
   }
   if(rows.length<6||rows.length*pitch<w*.46||new Set(rows.map(r=>r.color)).size<3)return [];
   // Find the common period of the rim edges. Vote across channels so
   // a reflection, a loose disc or a label cannot set the scale alone.
   const periods=[];
   for(const row of rows){
     const signal=[];
     for(let y=top+step*2;y<top+len*.8;y++){
       let delta=0;
       for(let x=row.x+Math.ceil(row.dx*.2);x<row.x+row.dx*.8;x++)delta+=light(x,y)-light(x,y+step);
       signal.push(delta);
     }
     let best=0,period=0;
     for(let i=60;i<=115;i++){
       const p=i*pitch/1000;
       if(p<2.2)continue;
       let a=0,b=0;
       for(let j=0;j<signal.length;j++){
         a+=signal[j]*Math.cos(j*2*Math.PI/p);
         b+=signal[j]*Math.sin(j*2*Math.PI/p);
       }
       const power=a*a+b*b;
       if(power>best){best=power;period=p}
     }
     if(period)periods.push(period);
   }
   const period=periods.sort((a,b)=>a-b)[Math.floor(periods.length/2)];
   if(!period||periods.filter(p=>Math.abs(p-period)<period*.055).length<rows.length*.55)return [];
   // Exclude the outer lip at the end of the channel.
   for(const row of rows)row.count=Math.max(1,Math.round(len/period)-1);
   return rows;
 }

 // Estimate illuminant from the lightest pixels, with bounded correction for colored backgrounds.
 const hist=[0,1,2].map(()=>new Uint32Array(256));
 for(let i=0;i<data.length;i+=4)for(let c=0;c<3;c++)hist[c][data[i+c]]++;
 const white=hist.map(h=>{let n=0;for(let i=255;i>=0;i--)if((n+=h[i])>=width*height*.025)return i});
 const level=white.reduce((a,b)=>a+b)/3;
 const gain=white.map(v=>Math.min(1.6,Math.max(.9,(Math.max(...white)-Math.min(...white)<10?255:230)/Math.max(1,level)))*Math.min(1.1,Math.max(.9,level/Math.max(1,v))));
 let pixels=new Uint8ClampedArray(data.length);
 for(let i=0;i<data.length;i+=4)for(let c=0;c<3;c++)pixels[i+c]=data[i+c]*gain[c];
 const passes=[];
 let frame=data,bestTray=[];
 for(let turn=0;turn<4;turn++){
   const w=turn%2?height:width,h=turn%2?width:height;
   const packed=tray(w,h,frame);
   if(packed.length){
     for(const g of packed)for(let j=0;j<turn;j++)
       [g.x,g.y,g.dx,g.dy]=[g.y,(j%2?h:w)-g.x-g.dx,g.dy,g.dx];
     if(packed.length>bestTray.length)bestTray=packed;
   }
   if(turn===3)break;
   const next=new Uint8ClampedArray(frame.length);
   const src=new Uint32Array(frame.buffer,frame.byteOffset,w*h),dst=new Uint32Array(next.buffer);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++)dst[x*h+h-1-y]=src[y*w+x];
   frame=next;
 }
 if(bestTray.length)return bestTray;
 let w=width,h=height;
 for(let turn=0;turn<4;turn++){
   const groups=detect(w,h,pixels);
   for(const g of groups){
     for(let j=0;j<turn;j++){
       const span=j%2?h:w;
       [g.x,g.y,g.dx,g.dy]=[g.y,span-g.x-g.dx,g.dy,g.dx];
     }
     g.dx=Math.min(width,g.x+g.dx)-Math.max(0,g.x);
     g.dy=Math.min(height,g.y+g.dy)-Math.max(0,g.y);
     g.x=Math.max(0,g.x);g.y=Math.max(0,g.y);
   }
   const total=groups.reduce((a,g)=>a+g.count,0);
   const coverage=groups.reduce((a,g)=>a+g.dx*g.dy*(g.count>1?1:.35),0);
   passes.push({groups,total,coverage});
   if(turn===3)break;
   const next=new Uint8ClampedArray(pixels.length);
   const src=new Uint32Array(pixels.buffer),dst=new Uint32Array(next.buffer);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++)dst[x*h+h-1-y]=src[y*w+x];
   pixels=next;[w,h]=[h,w];
 }
 const totals=passes.map(p=>p.total).sort((a,b)=>a-b);
 
 const score=p=>p.total*Math.sqrt(p.coverage)*(1+Math.min(1,p.groups.filter(g=>g.count>4&&g.dx>g.dy).length/6));
 passes.sort((a,b)=>score(b)-score(a)||b.total-a.total||JSON.stringify(a.groups.map(g=>[g.color,g.count])).localeCompare(JSON.stringify(b.groups.map(g=>[g.color,g.count]))));
 const best=passes[0];
 if(totals[3]-totals[0]>Math.max(2,.12*best.total))for(const g of best.groups)g.uncertain=true;
 return best.groups.sort((a,b)=>a.y-b.y||a.x-b.x);

 function detect(w,h,data){

 const s=4,W=Math.floor(w/s),H=Math.floor(h/s),N=W*H;
 const labels=new Uint8Array(N),seen=new Uint8Array(N),queue=new Int32Array(N);
 const names=['','Красный','Зелёный','Синий','Чёрный','Белый','Жёлтый','Фиолетовый'];
 function classify(r,g,b){
   const hi=Math.max(r,g,b),lo=Math.min(r,g,b),sat=(hi-lo)/hi;
   if(hi<28)return 4;
   if(sat>.23 || level>245&&hi===g&&sat>.14&&g>r*1.04){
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
 // A repeating texture on one scanline is weak evidence. Check how many
 // adjacent lines independently follow the same pitch over the whole row.
 function seamEvidence(g){
   // Check that each seam continues on both sides of the scanline.
   // Equal spacing alone also occurs in noise and compression artefacts.
   const light=(u,v)=>{
     const i=4*(g.vertical?u*w+v:v*w+u);
     return (data[i]+data[i+1]+data[i+2])/3;
   };
   function matches(u,v,sign){
     for(let x=u-1;x<=u+1;x++){
       const mid=light(x,v);
       const l=sign*(mid-light(x-2,v)),r=sign*(mid-light(x+2,v));
       if(l>=2&&r>=2&&l+r>=10)return true;
     }
     return false;
   }
   const strong=new Set();
   for(const a of g.lines){
     if(a.hi-a.lo<g.len*.68||Math.abs(a.step-g.step)>g.step*.12)continue;
     if(strong.has(a.v))continue;
     let aligned=0;
     for(const u of a.edges){
       if(matches(u,a.v-5,a.sign)&&matches(u,a.v+5,a.sign))aligned++;
     }
     if(aligned>=Math.max(4,a.n*.5))strong.add(a.v);
   }
   return strong.size;
 }
 // Verify the outline against the original pixels, before erosion and splitting.
 function discEvidence(g){
   const {x,y,dx,dy}=g;
   const at=(u,v)=>{
     const i=Math.floor(x+dx*(.5+u*.5)),j=Math.floor(y+dy*(.5+v*.5));
     if(i<0||j<0||i>=w||j>=h)return -1;
     const k=4*(j*w+i);
     return classify(data[k],data[k+1],data[k+2]);
   };
   const c=names.indexOf(g.color);
   let rim=0,inside=0,marks=0,transitions=0,previous;
   for(let i=0;i<48;i++){
     const u=Math.cos(i*Math.PI/24),v=Math.sin(i*Math.PI/24);
     const edge=at(.84*u,.84*v),outside=at(1.11*u,1.11*v);
     if(edge===c&&outside>=0&&outside!==c)rim++;
     if(at(.58*u,.58*v)===c)inside++;
     if(at(.32*u,.32*v)!==c)marks++;
     const inset=at(.90*u,.90*v)===c;
     if(i&&inset!==previous)transitions++;
     previous=inset;
   }
   return {rim,inside,marked:marks>=3&&transitions>=6};
 }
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
         const edges=[p.i,q.i];
         for(let m=k+1;m<peaks.length;m++){
           const z=peaks[m],step=(last-p.i)/(n-1);
           if(z.i-last>step*1.13+0.8)break;
           if(z.sign===p.sign&&Math.abs(z.i-last-step)<step*.13+.8){last=z.i;n++;edges.push(z.i)}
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
         group.lines.push({lo:p.i,hi:last,n,v,step,edges,sign:p.sign});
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
   candidates.push({...g,step,lo,hi,seams:median(lines.map(l=>l.n)),score:support*span/(step*step)*Math.min(1,lines.length/8)});
 }
 function light(x,y){
   const i=4*(Math.min(h-1,Math.max(0,Math.round(y)))*w+Math.min(w-1,Math.max(0,Math.round(x))));
   return (data[i]+data[i+1]+data[i+2])/3;
 }
 const accepted=[];
 for(const g of candidates.sort((a,b)=>b.score-a.score)){
   const {vertical,lo,hi,start,end,c,step}=g;
   if(accepted.some(a=>a.vertical===vertical&&Math.min(end,a.end)>Math.max(start,a.start)&&Math.min(hi,a.hi)-Math.max(lo,a.lo)>.25*Math.min(hi-lo,a.hi-a.lo)))continue;
   const strength=seamEvidence(g);
   const neutral=c===4||c===5;
   if(strength<Math.max(neutral?4:3,(end-start)/8*(neutral ? .42 : .25)))continue;
   if(neutral&&(end-start<step*5||g.seams<8))continue;
   // Flat textures extending off the frame have no distinct stack boundary.
   const cross=vertical?w:h;
   if(start<=8&&end>=cross-16)continue;
   if(neutral){
     // A flat grayscale grille can have perfectly regular seams. A stack
     // normally has a brightness gradient across its curved side.
     const bands=[];
     for(let v=start;v<=end;v+=8){
       let sum=0;
       for(let u=lo;u<=hi;u++){
         const k=4*(vertical?u*w+v:v*w+u);
         sum+=data[k]+data[k+1]+data[k+2];
       }
       bands.push(sum/(3*(hi-lo+1)));
     }
     if(Math.max(...bands)-Math.min(...bands)<9)continue;
   }
   const scoreAt=offset=>chipModel((x,y)=>{
     const u=(lo+hi)/2+(x-3+offset)*step,v=start+y*(end-start);
     return vertical?light(v,u):light(u,v);
   },true);
   // A scratch or reflection can obscure the middle of a long stack.
   if(scoreAt(0)<.5&&(hi-lo<10*step||Math.max(scoreAt(-2),scoreAt(2))<.5))continue;
   accepted.push(g);
   if(vertical)continue;
   const n=Math.round((hi-lo)/step)+1;
   const uncertain=Math.abs(n-g.seams)>Math.max(2,n*.15);
   let prev;
   for(let i=0;i<n;i++){
     const votes=Array(8).fill(0),u=Math.floor((lo+step*i)/s);
     for(let v=Math.ceil(start/s);v<=Math.floor(end/s);v++)for(let a=-1;a<=1;a++)votes[labels[v*W+u+a]]++;
     const color=votes.indexOf(Math.max(...votes));
     const name=names[!color||color===4&&c!==4&&votes[4]<.9*(end-start)/s*3?c:color];
     if(!prev||prev.color!==name){prev={row:true,uncertain,color:name,x:Math.round(lo+step*(i-.5)),y:start,dx:0,dy:end-start,count:0};out.push(prev)}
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
   // Split a joined pair at the narrow neck between two round lobes.
   const across=dx>=dy,major=across?r-l+1:b-t+1,minor=across?b-t+1:r-l+1;
   if(!pad&&major/minor>1.42&&major/minor<2.35){
     const profile=new Uint16Array(major);
     for(let i=0;i<n;i++)profile[across?queue[i]%W-l:Math.floor(queue[i]/W)-t]++;
     let cut=Math.floor(major*.4);
     for(let i=cut;i<major*.6;i++)if(profile[i]<profile[cut])cut=i;
     const bulge=i=>profile[Math.floor(major*i)]>.73*minor;
     if(profile[cut]<minor*.7&&bulge(.25)&&bulge(.75)&&profile[0]<minor*.65&&profile[major-1]<minor*.65){
       for(const [offset,length] of [[0,cut],[cut,major-cut]]){
         out.push({color:names[c],x:x+(across?offset*s:0),y:y+(across?0:offset*s),dx:across?length*s:dx,dy:across?dy:length*s,count:1});
       }
       continue;
     }
   }
   if(fill<.45||Math.min(dx,dy)<Math.min(w,h)*.065||dx/dy>1.85||dy/dx>2.5)continue;
   if(out.some(a=>Math.abs(a.x+a.dx/2-x-dx/2)<dx*.4&&Math.abs(a.y+a.dy/2-y-dy/2)<dy*.4))continue;
   if((x<=0||x+dx>=w-4)&&(y<=0||y+dy>=h-16))continue;
   const g=accepted.find(a=>a.vertical&&a.c===c&&a.start<x+dx&&a.end>x&&a.lo<y+dy&&a.hi>y);
   const peers=accepted.filter(a=>a.vertical&&a.lo<y+dy&&a.hi>y);
   if((g||peers.length>=3)&&dy>dx*1.15){
     // Approximate the visible side height by subtracting the projected top face.
     const pitches=peers.map(a=>a.step).sort((a,b)=>a-b);
     const pitch=pitches[Math.floor((pitches.length-1)/2)];
     const count=Math.max(1,Math.round((dy-dx*.70)/pitch));
     out.push({color:names[c],x,y,dx,dy,count,uncertain:!g||Math.abs(count-g.seams)>Math.max(2,count*.2)});
   }else if(dy/dx<1.35||x+dx>=w-4){
     let corners=0;
     for(let i=0;i<n;i++){
       const u=(queue[i]%W-l+.5)/(r-l+1)-.5,v=(Math.floor(queue[i]/W)-t+.5)/(b-t+1)-.5;
       if(u*u+v*v>.30)corners++;
     }
     if(fill>.94||corners/n>.085||out.some(a=>a.count===1&&Math.abs(a.x+a.dx/2-x-dx/2)<dx*.32&&Math.abs(a.y+a.dy/2-y-dy/2)<dy*.32))continue;
     out.push({color:names[c],x,y,dx,dy,count:1});
   }
 }
 }
 components(0);filter(2,'smooth');filter(4,'erode');components(16);
 // Narrow segments belong to an accepted mixed row, not to a standalone disc.
 const strongRows=out.filter(a=>a.row||a.count>1);
 const discs=out.filter(a=>{
   if(a.row||a.count!==1||Math.min(a.dx,a.dy)<.62*Math.max(a.dx,a.dy))return false;
   const {rim,inside,marked}=discEvidence(a);
   if(inside<40||rim<(strongRows.length?28:35))return false;
   const scoreAt=scale=>chipModel((x,y)=>light(a.x+(1+x*scale)*a.dx/2,a.y+(1+y*scale)*a.dy/2),false);
   const confidence=scoreAt(1);
   if(confidence<.5&&(!strongRows.length||Math.max(scoreAt(.94),scoreAt(1.06))<.5))return false;
   if(marked)a.marked=true;
   return true;
 });
 const valid=discs.filter(a=>a.marked||strongRows.length||discs.some(b=>{
   if(a===b)return false;
   const ratio=Math.sqrt(a.dx*a.dy/(b.dx*b.dy));
   return ratio>.75&&ratio<1.34&&Math.hypot(a.x-b.x,a.y-b.y)>.65*Math.min(a.dx,a.dy);
 }));
 for(const g of valid)delete g.marked;
 for(const g of strongRows)delete g.row;
 return strongRows.concat(valid);
 }
}
if(typeof module!=='undefined')module.exports=scanChips;

// Color conventions differ between kits. Only suggest values, never apply a scan here.
function suggestChipValues(colors,saved={},allowed=[],counts={}){
 const whiteCount=counts['Белый'];
 const substantial=whiteCount==null||whiteCount>=Math.max(3,Math.max(...Object.values(counts))*.12);
 const base=colors.includes('Белый')&&substantial
   ?{'Белый':5,'Красный':10,'Зелёный':20,'Синий':50,'Чёрный':100}
   :{'Красный':5,'Зелёный':10,'Синий':25,'Чёрный':50};
 const guesses={...base,'Жёлтый':500,'Фиолетовый':1000};
 // A small, unconfirmed white region must not reprice the rest of the kit.
 if(colors.includes('Белый')&&!substantial)guesses['Белый']=1;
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
