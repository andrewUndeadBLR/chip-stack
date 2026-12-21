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
