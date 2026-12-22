// SPDX-License-Identifier: MIT
// The worker serializes this function, including the learned parameters.
function chipModel(read,stack){
 const weights=[[[[-0.003189,-0.524624,-1.121825,-0.004307,-3.713998,-0.969041,-8.252458,2.292401,-7.595256,-4.624465],[0.000234,0.91446,-2.416985,-0.00208,2.945383,-2.473412,-1.356489,-4.888202,1.29582,1.114616],[0.007056,5.055709,2.145636,0.002973,-1.715555,-3.757557,2.729975,8.599561,4.196299,-7.747515],[0.001523,3.588117,2.403317,0.002296,-0.248282,0.765587,1.05733,-0.716204,-5.941522,-2.230754],[-0.005419,-1.032456,-3.896035,-0.007081,6.122772,-10.003682,-4.053022,-0.013551,-0.508354,0.892574]],[1.661378,-4.09123,1.090287,1.849166,2.248201,3.961259,5.520016,-7.903339,7.781499,9.235938],[0.090745,5.750348,5.885377,0.102315,6.337478,8.533923,-9.360807,8.002179,5.195689,-4.621234],2.985666],[[[4.063609,-0.000706,1.227149,-3.421049,0.000186,0.000297,-4.143765,-0.796017,5.996009,-0.385132],[-3.111551,-0.004584,-6.458427,3.308885,-0.005195,-0.009649,-2.26255,-0.431873,-0.397351,-0.463055],[-0.62998,0.000612,-0.895028,0.564374,0.002801,0.002728,-0.56689,0.268798,0.531823,0.027799],[-0.255851,-0.000501,0.211059,0.099418,0.007944,0.008198,-0.107111,-0.053249,0.136013,0.15214],[-0.178309,0.026194,0.671571,-1.558695,0.026095,0.021192,-0.593205,4.297751,-1.809147,0.383581],[-2.290492,0.011986,3.202113,5.178537,0.014622,0.013402,3.887289,-3.259385,3.582409,0.679367]],[-1.783584,2.140892,0.306296,-0.968617,2.176127,2.270063,4.375244,-0.13434,-4.40557,0.490261],[-6.102748,-0.259407,-5.550285,-7.869787,-0.248696,-0.243134,4.865026,4.833161,5.617736,-0.943279],-14.26903]];
 const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i));
 const abs=Math.abs;
 let features;
 if(stack){
   // x is in chip thicknesses, y is the fraction of the exposed side.
   const rows=seq(9,j=>seq(49,i=>read(i/8,.1+j*.1)));
   const derivatives=rows.map(a=>seq(45,i=>a[i+2]-(a[i]+a[i+4])/2));
   const power=a=>mean(a.map(abs));
   function corr(a,b,offset){
     let aa=1,bb=1,ab=0;
     for(let i=0;i<a.length;i++){
       const v=b[i+offset];if(v===undefined)continue;
       aa+=a[i]*a[i];bb+=v*v;ab+=a[i]*v;
     }
     return ab/Math.sqrt(aa*bb);
   }
   const local=seq(8,i=>Math.max(...seq(5,k=>corr(derivatives[i],derivatives[i+1],k-2))));
   const periodic=derivatives.map(a=>Math.max(...seq(3,k=>corr(a,a,k+7))));
   const energies=derivatives.map(power);
   const bands=rows.map(mean);
   const range=Math.max(...bands)-Math.min(...bands);
   features=[mean(local),mean(periodic),mean(energies.map(x=>Math.min(1,x/5))),
     Math.min(1,range/35),mean(energies)/(1+Math.max(...energies)),
     mean(derivatives.map(a=>power(a)/(1+Math.max(...a.map(abs)))))];
 }else{
   // Probe the rim along 48 rays. Input coordinates are relative to the radii.
   const rays=seq(48,i=>{
     const t=i*Math.PI/24;
     const a=seq(13,j=>read(Math.cos(t)*(.58+j*.05),Math.sin(t)*(.58+j*.05)));
     const diff=seq(11,j=>abs(a[j+2]-a[j]));
     const peak=Math.max(...diff);
     return [peak,Math.abs(diff.indexOf(peak)-7),abs(a[2]-a[12]),mean(diff.slice(0,4))];
   });
   features=[mean(rays.map(a=>Math.min(1,a[0]/45))),mean(rays.map(a=>a[1]/7)),
     mean(rays.map(a=>+(a[1]<=2&&a[0]>12))),mean(rays.map(a=>Math.min(1,a[2]/50))),
     mean(rays.map(a=>Math.min(1,a[3]/35)))];
 }
 if(!weights)return features;
 const [w,b,v,c]=weights[+stack];
 const hidden=b.map((bias,j)=>Math.tanh(features.reduce((sum,x,i)=>sum+x*w[i][j],bias)));
 return 1/(1+Math.exp(-hidden.reduce((sum,x,i)=>sum+x*v[i],c)));
}
if(typeof module!=='undefined')module.exports=chipModel;
