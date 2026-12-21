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
