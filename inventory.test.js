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

function kitHarness(initial=[]){
 const nodes=new Map(),memory=new Map([['chip-stack-kits-v1',JSON.stringify(initial)]]),prompts=[];
 const make=()=>({value:'',textContent:'',children:[],open:false,
  append(...items){this.children.push(...items)},replaceChildren(){this.children=[];this.textContent=''},
  showModal(){this.open=true},close(){this.open=false}});
 const $=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)};
 const config={denoms:[5,10],stock:{5:'80',10:'0',500:'99'},players:'6',buyin:'20',target:'1000',names:{1:'Андрей'}};
 let approved=true,recalcs=0;
 const ctx={M,$,config,playing:false,activeStock:()=>Object.fromEntries(config.denoms.map(d=>[d,config.stock[d]])),
  document:{createElement:make},number:String,localStorage:{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)},
  confirm(msg){prompts.push(msg);return approved},setInputs(){},calc(){recalcs++},setTimeout(){return 1},clearTimeout(){}};
 vm.createContext(ctx);vm.runInContext(app.slice(app.indexOf('// Saved sets are snapshots'),app.indexOf('function status(')),ctx);
 return {$,config,prompts,ctx,recalcs:()=>recalcs,allow:v=>approved=v,stored:()=>JSON.parse(memory.get('chip-stack-kits-v1')),
  click(id){$(id).onclick()},submit(label){$('kit-name').value=label;$('kit-save').onsubmit({preventDefault(){}})},actions(i){return $('kit-list').children[i].children[2].children}};
}
test('save is a separate text action and load restores snapshots without altering game settings',()=>{
 const h=kitHarness([{name:'Старый',denoms:[25,50],stock:{25:'',50:'80'}}]);
 assert.match(template,/id="inventory-fields"[^>]*><\/div>\s*<button id="kit-save-open" class="quiet"/);
 assert.match(template,/id="kits-open">Загрузить набор/);
 assert.doesNotMatch(template.match(/<dialog id="kits"[\s\S]*?<\/dialog>/)[0],/kit-save/);
 h.click('kit-save-open');assert.equal(h.$('kit-editor').open,true);assert.equal(h.$('kits').open,false);
 h.submit(' Дом ');assert.equal(h.$('kit-editor').open,false);
 assert.equal(h.$('kit-saved').textContent,'Набор сохранён.');
 assert.deepEqual(h.stored()[1],{name:'Дом',denoms:[5,10],stock:{5:'80',10:'0'}});
 h.click('kits-open');assert.equal(h.$('kit-list').children.length,2);
 h.actions(0)[0].onclick();assert.deepEqual([...h.config.denoms],[25,50]);
 assert.deepEqual({...h.config.stock},{25:'',50:'80'});assert.equal(h.config.players,'6');assert.equal(h.config.buyin,'20');assert.equal(h.config.target,'1000');assert.equal(h.config.names[1],'Андрей');assert.equal(h.recalcs(),1);
});
test('duplicate save requires confirmation; rename changes only the name and refuses collisions; delete preserves current stock',()=>{
 const h=kitHarness([{name:'Дом',denoms:[25],stock:{25:'40'}},{name:'Клуб',denoms:[100],stock:{100:'50'}}]);
 h.click('kit-save-open');h.allow(false);h.submit('дом');assert.equal(h.$('kit-editor').open,true);assert.equal(h.stored()[0].stock[25],'40');
 h.allow(true);h.submit('дом');assert.equal(h.$('kit-editor').open,false);assert.equal(h.stored().length,2);assert.equal(h.stored()[0].stock[5],'80');
 h.click('kits-open');h.actions(1)[1].onclick();h.submit('ДОМ');assert.equal(h.$('kit-editor').open,true);assert.match(h.$('kit-editor-note').textContent,/уже существует/);
 h.submit('Друзья');assert.equal(h.$('kits').open,true);assert.equal(h.$('kit-editor').open,false);assert.deepEqual(h.stored()[1],{name:'Друзья',denoms:[100],stock:{100:'50'}});
 h.allow(false);h.actions(1)[2].onclick();assert.equal(h.stored().length,2);
 h.allow(true);h.actions(1)[2].onclick();assert.equal(h.stored().length,1);assert.equal(h.config.stock[5],'80');
});
test('invalid stock and blank names cannot be saved; cancelling leaves storage unchanged',()=>{
 const h=kitHarness();h.click('kit-save-open');h.submit('  ');assert.match(h.$('kit-editor-note').textContent,/название/);
 h.config.stock[5]='-1';h.submit('Дом');assert.match(h.$('kit-editor-note').textContent,/запасы/);
 h.click('kit-editor-close');assert.equal(h.$('kit-editor').open,false);assert.equal(h.stored().length,0);
 h.click('kits-open');assert.match(h.$('kit-list').textContent,/пока нет/);
});

test('distribution removes redundant copy and keeps concise automatic blind labels',()=>{
 assert.doesNotMatch(template,/id="rate-help"|Чтобы изменить взнос игрока/);
 assert.doesNotMatch(app,/\$\('rate-help'\)/);
 const ctx={number:String};vm.createContext(ctx);
 vm.runInContext(app.slice(app.indexOf('function blindLabel('),app.indexOf('function renderDistribution(')),ctx);
 const hint={small:5,big:10,depth:100};
 assert.equal(ctx.blindLabel(hint,false,false),'Рекомендуемые блайнды 5 / 10 · 100 BB');
 assert.equal(ctx.blindLabel(hint,true,true),'Стартовые блайнды 5 / 10 · 100 BB · по меньшему стеку');
 assert.equal(ctx.blindLabel({...hint,depth:62.5},false,false),'Рекомендуемые блайнды 5 / 10 · 62,5 BB');
 assert.equal(ctx.blindLabel(null,false,false),'');
});

test('black denomination has a more visible bar without changing the chip color',()=>{
 const ctx={number:String,money:String,colors:{100:'#343838',5:'#d8d7cc'}};vm.createContext(ctx);
 vm.runInContext(app.slice(app.indexOf('function countHTML('),app.indexOf('function blindLabel(')),ctx);
 assert.match(ctx.countHTML({denom:100,count:2},10,false),/width:20%;--chip-color:#929b99/);
 assert.match(ctx.countHTML({denom:5,count:5},10,false),/width:50%;--chip-color:#d8d7cc/);
 assert.match(app,/100:'#343838'/);
 assert.match(fs.readFileSync(__dirname+'/styles.css','utf8'),/\.result-table \.bar\{height:5px/);
});

test('reset confirmation preserves settings on cancel and stock on accept',()=>{
 const defaults={players:'7',buyin:'20',denoms:[5,10,20,25],stock:{}};
 const stock={5:'80',100:'60'}, config={players:'5',buyin:'50',names:{1:'A'},target:'1000',overrides:{1:'10'},denoms:[5,100],stock};
 let handler,approved=false,sets=0,calcs=0,prompt='';
 const ctx={defaults,config,$:()=>({addEventListener(event,fn){handler=fn}}),confirm(msg){prompt=msg;return approved},setInputs(){sets++},calc(){calcs++}};
 vm.createContext(ctx);vm.runInContext(app.split('\n').find(l=>l.startsWith("$('reset').addEventListener")),ctx);
 handler();assert.equal(ctx.config,config);assert.equal(sets,0);assert.equal(calcs,0);assert.match(prompt,/Запас фишек и сохранённые наборы останутся/);
 approved=true;handler();assert.equal(ctx.config.stock,stock);assert.equal(ctx.config.players,'7');assert.equal(ctx.config.buyin,'20');assert.equal(ctx.config.names,undefined);assert.equal(ctx.config.target,undefined);assert.equal(ctx.config.overrides,undefined);assert.deepEqual(Array.from(ctx.config.denoms),defaults.denoms);assert.equal(sets,1);assert.equal(calcs,1);
});
