const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./calculator.js');
const app=fs.readFileSync(__dirname+'/app.js','utf8'),template=fs.readFileSync(__dirname+'/template.html','utf8');
const segment=app.slice(app.indexOf('function renderChips(){'),app.indexOf('// Saved sets are snapshots'));
function harness(){
 const config={denoms:[5,10,20,25],stock:{5:'45',10:'46',500:'100'}},nodes=new Map(),boxes=new Map(),fields=new Map();
 const make=()=>({value:'',textContent:'',attributes:{},listeners:{},classes:new Set(),setAttribute(k,v){this.attributes[k]=v},
  addEventListener(k,f){this.listeners[k]=f},classList:{toggle(){}}});
 function $ (id){
   if(id.startsWith('stock-'))return fields.get(+id.slice(6))||null;
   if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);
 }
 let html='';Object.defineProperty($('inventory-fields'),'innerHTML',{get:()=>html,set(v){
   html=v;boxes.clear();fields.clear();
   for(const d of M.DENOMINATIONS){
     if(v.includes('id="stock-'+d+'"')){const box=make();box.classList.toggle=(k,v)=>v?box.classes.add(k):box.classes.delete(k);boxes.set(d,box);
       const input=make();input.dataset={stock:String(d)};fields.set(d,input)}
   }
 }});
 $('inventory-fields').querySelector=s=>boxes.get(+s.match(/"(\d+)"/)[1]);
 $('denoms').querySelector=s=>({focus(){focused=+s.match(/"(\d+)"/)[1]}});
 let recalcs=0,focused=null;
 const c={M,$,config,chipHTML:d=>'<span class="chip">'+d+'</span>',calc(){recalcs++}};
 vm.createContext(c);vm.runInContext(segment,c);c.renderChips();c.renderStock();
 return {config,$,boxes,recalcs:()=>recalcs,focused:()=>focused,toggle(d){$('denoms').listeners.click({target:{closest:()=>({dataset:{denom:String(d)}})}})},
 input(d,v){const field=$('stock-'+d);field.value=v;$('inventory-fields').listeners.input({target:{closest:()=>field}})}};
}
test('denomination buttons and selected stock inputs are in separate blocks',()=>{
 const h=harness();
 assert.match(template,/<fieldset class="denoms">[\s\S]*id="main-denoms"[\s\S]*id="extra-chips"[\s\S]*<\/fieldset>/);
 assert.match(template,/<details class="inventory" open>[\s\S]*id="inventory-fields"/);
 assert.match(h.$('main-denoms').innerHTML,/<button[^>]*data-denom="5"[^>]*aria-pressed="true"/);
 assert.doesNotMatch(h.$('main-denoms').innerHTML,/data-stock=/);
 assert.match(h.$('inventory-fields').innerHTML,/id="stock-5"/);
 assert.equal((h.$('main-denoms').innerHTML.match(/data-denom=/g)||[]).length,7);
 assert.equal((h.$('extra-chips').innerHTML.match(/data-denom=/g)||[]).length,5);
 assert.equal(h.$('stock-5').value,'45');assert.equal(h.$('stock-50'),null);
 assert.equal(h.$('stock-500'),null);
});
test('stock edits, selection and extra denominations preserve quantity and validation',()=>{
 const h=harness();
 h.input(5,'0');assert.equal(h.config.stock[5],'0');assert.equal(h.$('stock-5').attributes['aria-invalid'],'false');
 h.input(5,'');assert.equal(h.config.stock[5],'');assert.equal(h.boxes.get(5).classes.has('invalid'),false);
 h.input(5,'-1');assert.equal(h.$('stock-5').attributes['aria-invalid'],'true');assert.ok(h.boxes.get(5).classes.has('invalid'));
 h.input(5,'52');assert.ok(!h.boxes.get(5).classes.has('invalid'));
 h.toggle(5);assert.ok(!h.config.denoms.includes(5));assert.equal(h.$('stock-5'),null);
 h.toggle(5);assert.equal(h.$('stock-5').value,'52');assert.equal(h.focused(),5);
 h.toggle(500);assert.equal(h.$('stock-500').value,'100');h.input(500,'120');
 h.toggle(500);assert.equal(h.$('stock-500'),null);h.toggle(500);assert.equal(h.$('stock-500').value,'120');
 assert.equal(h.recalcs(),10);
});
test('standalone calculator has no global reset button or handler',()=>{
 assert.doesNotMatch(template,/id="clear-count"/);
 assert.doesNotMatch(app,/\$\('clear-count'\)/);
 assert.match(template,/id="count-fields"/);
});

test('starting blinds are read-only recommendations, and saved manual settings are ignored',()=>{
 assert.match(template,/<p id="blinds"><\/p>/);
 assert.doesNotMatch(template,/id="(?:blinds-edit|blind-dialog|blind-form|blind-small|blind-big|blind-auto|blinds-note)"/);
 assert.doesNotMatch(app,/\$\('(?:blinds-edit|blind-dialog|blind-form|blind-small|blind-big|blind-auto|blinds-note)'\)/);
 const saved={players:'5',buyin:'20',denoms:[5,10,20,25],stock:{5:'80'},target:'1000',blinds:{small:7,big:10}};
 const context={window:{PokerMath:M},localStorage:{getItem:k=>k==='chip-stack-settings-v1'?JSON.stringify(saved):null}};
 vm.createContext(context);
 const init=app.slice(0,app.indexOf('const money='));
 vm.runInContext(init,context);
 const config=vm.runInContext('config',context);
 assert.equal(config.blinds,undefined);
 assert.equal(config.players,'5');assert.equal(config.target,'1000');assert.equal(config.stock[5],'80');
 assert.match(app,/M\.adaptiveOpening\(config\.denoms,amounts,cents,activeStock\(\),fixed\)/);
 assert.doesNotMatch(app,/currentBase\.blindUnavailable/);
 assert.match(app,/config=saved\.config;[^\n]*delete config\.blinds/);
});
