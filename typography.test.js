'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const app=fs.readFileSync('app.js','utf8');
const css=fs.readFileSync('styles.css','utf8');
const model=require('./calculator.js');
function luminance(hex){
 let h=hex.replace('#','');
 if(h.length===3)h=h.split('').map(c=>c+c).join('');
 return h.match(/../g).map(c=>parseInt(c,16)/255)
   .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
   .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
}
const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
test('All 12 chip labels have at least WCAG AA 4.5:1 contrast against their centers',()=>{
 const c=vm.createContext({});
 vm.runInContext(app.match(/const colors=.*?;/)[0]+app.match(/const chipFaces=.*?;/)[0]+app.match(/function chipHTML\(d\).*?\n/)[0]+'this.chipHTML=chipHTML;',c);
 for(const d of model.DENOMINATIONS){
   const html=c.chipHTML(d);
   const [,face,ink]=html.match(/--chip-face:([^;]+);--chip-text:([^"]+)/);
   assert.ok(contrast(face,ink)>=4.5,`Denomination ${d}: ${contrast(face,ink)}`);
   assert.ok(html.endsWith('>'+d+'</span>'));
 }
});
test('The text palette meets AA on the standard panel and surface',()=>{
 const color=name=>css.match(new RegExp('--'+name+':(#[a-f0-9]{6})'))[1];
 for(const bg of ['bg','panel','surface'])for(const fg of ['text','muted','accent','green','err']){
   assert.ok(contrast(color(bg),color(fg))>=4.5,`${fg} on ${bg}`);
 }
});
test('All rendered distribution, rebuy, and final data tables have a local scroll region',()=>{
 const tables=[...app.matchAll(/<table class="(?:result-table|final-table)/g)];
 assert.equal(tables.length,5);
 for(const t of tables)assert.match(app.slice(Math.max(0,t.index-180),t.index),/<div class="table-scroll" role="region" aria-label="[^"]+" tabindex="0">$/);
 assert.equal([...app.matchAll(/<\/table><\/div>/g)].length,tables.length);
 assert.match(css,/\.table-scroll\{[^}]*overflow-x:auto/);
});
test('Font sizes are relative, and viewport settings permit zoom',()=>{
 for(const m of css.matchAll(/font-size:([^;}]+)/g))assert.doesNotMatch(m[1],/\dpx\b/);
 assert.match(css,/--type-body:1rem/);
 const template=fs.readFileSync('template.html','utf8');
 assert.doesNotMatch(template,/user-scalable\s*=\s*no|maximum-scale\s*=/);
});
