// SPDX-License-Identifier: MIT
// Generate normalized synthetic patches, using the exact inference features.
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('chip-model.js','utf8').replace(/const weights=.*;/,'const weights=null;');
const model=vm.runInThisContext(source+'\nchipModel');
let seed=12457;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(const stack of [false,true])for(let i=0;i<5000;i++){
 const positive=i%2,kind=Math.floor(rand()*5);
 const contrast=10+rand()*95,noise=rand()*(positive?5:14);
 const shading=rand()*85,phase=rand(),pitch=.94+.12*rand();
 const slant=(rand()-.5)*1.6,bend=rand()*2,shift=(rand()-.5)*.09;
 const width=.04+rand()*.16;
 const wave=t=>Math.exp(-((t-Math.round(t))**2)/(2*width**2));
 const offsets=Array.from({length:11},rand);
 const jitter=rand()*.13,angled=rand()*.22;
 const seams=Array.from({length:18},()=>rand()*.36-.18);
 function read(x,y){
   const z=noise*(rand()-.5);
   if(stack){
     const t=x*pitch+phase+slant*y+bend*(y-.5)**2;
     const base=120+z-shading*(2*y-1)**2;
     if(positive){
       if(kind===4){rand();return base-contrast*(x%1===0?1:0)}
       const u=t+jitter*(rand()-.5)+seams[5+Math.round(t)];
       return base-contrast*(.45+rand()*.65)*wave(kind===1?u*2:u);
     }
     switch(kind){
       case 0:return base+rand()*contrast;
       case 1:return base-contrast*wave(t+offsets[Math.round(y*10)]);
       case 2:return base-contrast*(x>3?1:0);
       case 3:return base-contrast*wave(t*1.65)*wave(y*6);
       default:return base-contrast*wave(t*.41);
     }
   }
   const d=Math.hypot(x+shift,y-shift);
   const inside=110+z+shading*x*.35;
   if(positive){
     const rim=d>1+shift+angled*y;
     const print=kind<3&&d<.91&&Math.cos(8*Math.atan2(y,x))>.3;
     return inside+(rim?contrast:0)+(print?85:0)+(kind===2?rand()*28:0)+(kind===0&&x>.45?rand()*90:0);
   }
   switch(kind){
     case 0:return inside+(Math.max(Math.abs(x),Math.abs(y))>1?contrast:0);
     case 1:return inside+rand()*contrast;
     case 2:return inside+(Math.abs(x)+Math.abs(y)>1.27?contrast:0);
     case 3:return inside+(d<.8?contrast:0);
     default:return inside+contrast*wave(x*4);
   }
 }
 console.log([+stack,positive,...model(read,stack)].join(','));
}
