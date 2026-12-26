const test=require('node:test'),assert=require('node:assert/strict'),scan=require('./scanner');
function sample(draw){
 const width=480,height=320,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const rgb=draw(x,y);if(rgb)data.set(rgb,(y*width+x)*4);
 }
 return scan({width,height,data});
}
test('blank photo has no chips',()=>assert.deepEqual(sample(()=>null),[]));
test('separate chips grouped by color',()=>{
 const found=sample((x,y)=>[90,240,390].some(cx=>(x-cx)**2+(y-160)**2<50**2)?x<300?[170,35,35]:[30,60,150]:null);
 assert.deepEqual(found.map(g=>[g.color,g.count]),[['Красный',1],['Красный',1],['Синий',1]]);
});
test('regular row yields a stack, not a single disc',()=>{
 const found=sample((x,y)=>x>=120&&x<280&&y>=100&&y<220?[x%8===3?100:180,30,30]:null);
 assert.ok(found.some(g=>g.color==='Красный'&&Math.abs(g.count-20)<=1));
});
const {suggestChipValues}=scan;
const allowed=require('./calculator').DENOMINATIONS;
const kit=['Красный','Зелёный','Синий','Чёрный'];
test('case photo is ready for confirmation without manual selection',()=>{
 const values=suggestChipValues(kit,{},allowed);
 assert.deepEqual(kit.map(c=>values[c]),[5,10,25,50]);
});
test('five-color kit has its own suggestions',()=>{
 const colors=['Белый',...kit],values=suggestChipValues(colors,{},allowed);
 assert.deepEqual(colors.map(c=>values[c]),[5,10,20,50,100]);
});
test('confirmed color values take precedence and invalid values do not block a scan',()=>{
 const values=suggestChipValues(kit,{'Красный':'10','Синий':'999'},allowed);
 assert.equal(values['Красный'],10);
 assert.equal(values['Синий'],25);
 assert.equal(new Set(Object.values(values)).size,4);
 assert.ok(kit.every(c=>allowed.includes(values[c])));
});
test('solid red square is not a chip',()=>assert.equal(sample((x,y)=>x>160&&x<300&&y>80&&y<220?[180,45,45]:null).length,0));
test('two touching red discs are counted separately',()=>assert.equal(sample((x,y)=>[180,298].some(cx=>(x-cx)**2+(y-150)**2<3600)?[180,45,45]:null).length,2));
test('a few white reflections do not reprice the four-color kit',()=>{
 const values=suggestChipValues([...kit,'Белый'],{},allowed,{'Белый':2,'Красный':47});
 assert.deepEqual(kit.map(c=>values[c]),[5,10,25,50]);
});
test('confirmed colors survive changes to the set',()=>{
 const values=suggestChipValues(['Синий','Белый'],{'Синий':25,'Красный':5},allowed);
 assert.equal(values['Синий'],25);
});
test('quarter turn preserves stack count and frame coordinates',()=>{
 const draw=(x,y)=>x>=120&&x<280&&y>=100&&y<220?[x%8===3?100:180,30,30]:null;
 const [a]=sample(draw),[b]=sample((x,y)=>draw(y,319-x));
 assert.equal(a.count,b.count);
 assert.ok(b.x<=160&&b.x+b.dx>=160&&b.y<=200&&b.y+b.dy>=200);
});
test('keyboard, palm rest and curved cable are not chips',()=>{
 const result=sample((x,y)=>{
   if(x<285&&y<265){
     if(y<145&&x%42<37&&y%30<25)return [40,40,42];
     return [176,174,172];
   }
   if(Math.abs(Math.hypot(x-351,y-126)-95)<5)return [26,25,26];
   if(y>240&&x>310)return [20,20,20];
   return null;
 });
 assert.deepEqual(result,[]);
});
test('flat black ventilation slats and white grille are rejected',()=>{
 for(const level of [45,190]){
   assert.deepEqual(sample((x,y)=>{
     if(x<120||x>=280||y<100||y>=220)return null;
     const a=level-(x%8===3?30:0);
     return [a,a,a];
   }),[]);
 }
});
test('a single unmarked round object is ambiguous',()=>{
 assert.deepEqual(sample((x,y)=>(x-220)**2+(y-160)**2<75**2?[25,25,25]:null),[]);
});
test('a single marked chip has a circular edge, inlays and contrasting centre',()=>{
 const result=sample((x,y)=>{
   const dx=x-240,dy=y-160,d=Math.hypot(dx,dy);
   if(d>100||d>85&&Math.cos(8*Math.atan2(dy,dx))>.7||Math.abs(dx)<8&&Math.abs(dy)<38)return null;
   return [160,35,35];
 });
 assert.equal(result.length,1);assert.equal(result[0].count,1);
});
test('two real monochrome discs and a curved dark stack remain eligible',()=>{
 const pair=sample((x,y)=>[130,320].some(cx=>(x-cx)**2+(y-150)**2<60**2)?[32,32,32]:null);
 assert.equal(pair.length,2);
 const stack=sample((x,y)=>{
   if(x<120||x>=280||y<100||y>=220)return null;
   const v=66-Math.abs(y-160)*.4-(x%8===3?25:0);
   return [v,v,v];
 });
 assert.ok(stack.some(g=>g.count>=19&&g.color==='Чёрный'));
});
test('repeated texture with offset edges between neighbouring strips is not a stack',()=>{
 assert.deepEqual(sample((x,y)=>{
   if(x<120||x>=280||y<100||y>=220)return null;
   const phase=Math.floor((y+4)/8)*3;
   const noise=(x+phase)%8===3?18:0;
   return [190-noise,88-noise,66-noise];
 }),[]);
});
test('weak periodic surface texture alone is insufficient',()=>{
 assert.deepEqual(sample((x,y)=>{
   if(x<120||x>=280||y<100||y>=220)return null;
   const noise=x%8===3?4:0;
   return [190-noise,88-noise,66-noise];
 }),[]);
});
test('offline neural classifiers evaluate pixels and reject blank regions',()=>{
 const model=require('./chip-model');
 for(const stack of [true,false]){
   assert.ok(model(()=>125,stack)<.5);
 }
 assert.ok(model((x,y)=>Math.hypot(x,y)<1?45:220,false)>.5);
 assert.ok(model(x=>x%1===0?52:110,true)>.5);
});
test('bundled scanner worker runs without a network or external model files',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const page=fs.readFileSync(__dirname+'/index.html','utf8');
 const start=page.indexOf('function chipModel(');
 const end=page.indexOf('if(typeof module',page.indexOf('function scanChips('));
 assert.ok(start>=0&&end>start);
 const script=vm.runInNewContext(page.slice(start,end)+"\nchipModel.toString()+'\\n'+scanChips.toString()+'\\nonmessage=e=>postMessage(scanChips(e.data))'");
 const width=480,height=320,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=100;y<220;y++)for(let x=120;x<280;x++)data.set([x%8===3?100:180,30,30],4*(y*width+x));
 let result;
 vm.runInNewContext(script+'\nonmessage({data:frame})',{frame:{width,height,data},postMessage:groups=>result=groups});
 assert.ok(result.some(g=>Math.abs(g.count-20)<=1));
});

test('packed channels separate adjacent colours and ignore the untextured centre',()=>{
 const shades=[[60,65,125],[65,125,70],[170,170,170],[175,45,45],[40,40,40]];
 const result=sample((x,y)=>{
   if(y<80||y>=240)return [12,12,12];
   const i=Math.floor(x/40);
   if((i===5||i===6)&&x%40>=4)return [195,190,170];
   if(x%40<4)return [15,15,15];
   return y%3===0?[245,245,245]:shades[i<5?i:i-7];
 });
 assert.equal(result.length,10);
 assert.equal(new Set(result.map(g=>g.color)).size,5);
 assert.ok(result.every(g=>g.tray&&g.uncertain&&Math.abs(g.count-53)<=2));
});
