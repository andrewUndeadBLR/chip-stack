const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const norm=s=>s.replace(/[\u00a0\u202f]/g,' ');
(async()=>{
 execFileSync(process.execPath,['build.cjs','--check'],{cwd:__dirname});
 const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{cwd:__dirname,stdio:'ignore'});
 let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}),args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8765/');
  const val=async(selector,expected)=>assert.equal(norm(await page.locator(selector).innerText()),expected);
  const input=async(selector,value)=>page.locator(selector).fill(value);
  const checkStock=async expected=>assert.deepEqual(await page.locator('.distribution-table .stock-remaining').allTextContents(),expected);
  await checkStock(['—','—','—','—','—']);
  const valid=async()=>page.locator('#status').getByText('✓ Сумма точная',{exact:true}).waitFor();
  const rebuyValid=async()=>page.locator('#rebuy-status').getByText('✓ Сумма точная',{exact:true}).waitFor();
  await valid();await val('#bank','140,00 ₾');await val('#nominal-stack','400');
  await val('#per-player-count','41 шт.');await val('#all-count','287 шт.');
  assert.deepEqual(await page.locator('.distribution-table tbody .all-quantity strong').allTextContents(),['161','63','42','21']);
  assert.equal(await page.locator('#copy').count(),0);
  for(const width of [320,360,375,390,430,768]){
    await page.setViewportSize({width,height:844});
    const geometry=await page.evaluate(()=>{
      const rect=(el)=>el.getBoundingClientRect();
      const lines=el=>{const range=document.createRange();range.selectNodeContents(el);return new Set([...range.getClientRects()].map(x=>Math.round(x.top))).size};
      return {overflow:document.documentElement.scrollWidth>innerWidth,bankLines:lines(document.querySelector('#bank')),counts:[...document.querySelectorAll('.distribution-table tbody td')].every(el=>el.scrollWidth<=el.clientWidth+1),bankFit:rect(document.querySelector('#bank')).right<=rect(document.querySelector('.initial-bank')).right};
    });
    assert.deepEqual(geometry,{overflow:false,bankLines:1,counts:true,bankFit:true},'viewport '+width);
  }
  await page.setViewportSize({width:390,height:844});
  const startBuy=async()=>{
    assert.equal(await page.locator('.rebuy').isVisible(),false);
    await page.locator('#start').click();
    await page.locator('[data-view="rebuy"]').click();
  };
  const endGame=async()=>{
    await page.locator('#end').click();await page.locator('#confirm-end').click();
    assert.equal(await page.locator('.rebuy').isVisible(),false);
  };
  await startBuy();
  await input('#rebuy-amount','');await page.locator('#rebuy-amount').pressSequentially('100,25');await rebuyValid();
  assert.equal(await page.locator('#rebuy-amount').inputValue(),'100,25');
  await val('.rebuy-table tfoot .cell-amount','100,25 ₾');
  await input('#rebuy-amount','1234,50');await rebuyValid();await val('.rebuy-table tfoot .cell-amount','1 234,50 ₾');
  await input('#rebuy-amount','5000,01');await val('#rebuy-status','Проверь сумму');
  await endGame();await input('#buyin','0');assert.equal(await page.locator('#start').isDisabled(),true);await input('#buyin','20');
  await page.getByRole('button',{name:'Увеличить число игроков'}).click();await val('#bank','160,00 ₾');
  await input('#buyin','20,25');await valid();await val('.distribution-table tfoot .cell-money','20,25 ₾');
  await input('#buyin','20');await page.reload();assert.equal(await page.locator('#players').inputValue(),'8');
  await page.locator('#reset').click();await valid();await val('#bank','140,00 ₾');
  await page.locator('#rate').selectOption('100');await page.getByText('Нет точного распределения').waitFor();await page.locator('.suggest').first().click();await valid();
  await page.locator('#reset').click();
  for(const [d,n] of [[5,100],[10,80],[20,60],[25,50]])await input('#stock-'+d,String(n));
  await valid();await val('#all-count','238 шт.');assert.equal(await page.locator('.distribution-table th').count(),4);await checkStock(['2','17','11','22','52']);
  await startBuy();await input('#rebuy-amount','10');await rebuyValid();assert.deepEqual(await page.locator('.rebuy-table tbody .quantity').allTextContents(),['7','4','2']);
  assert.deepEqual(await page.locator('.rebuy-table tbody .stock-remaining').allTextContents(),['10','7','20']);
  await page.locator('#record-rebuy').click();await val('#live-bank','150,00 ₾');
  await val('#all-count','238 шт.');
  await checkStock(['2','10','7','20','39']);
  await page.reload();await val('#live-bank','150,00 ₾');await checkStock(['2','10','7','20','39']);
  await page.getByRole('button',{name:'Отменить последнюю'}).click();assert.equal(await page.locator('.distribution-table th').count(),4);await checkStock(['2','17','11','22','52']);
  await endGame();await input('#reserve','1');await valid();await page.reload();assert.equal(await page.locator('#reserve').inputValue(),'1');
  await input('#reserve','0');await input('#stock-5','0');await page.getByText('Нет точного распределения').waitFor();await input('#stock-5','100');await valid();
  await page.locator('[data-denom="20"]').click();
  for(const d of [50,100])await page.locator('[data-denom="'+d+'"]').click();
  for(const d of [5,10,25,50,100])await input('#stock-'+d,'80');
  await page.locator('#rate').selectOption('2');
  await startBuy();await input('#rebuy-amount','10');await rebuyValid();
  assert.deepEqual(await page.locator('.rebuy-table tbody .quantity').allTextContents(),['9','8','5','3','1']);
  await input('#rebuy-amount','20');await rebuyValid();
  assert.deepEqual(await page.locator('.rebuy-table tbody .quantity').allTextContents(),['9','8','7','6','4']);
  assert.equal(await page.locator('#bank-nominal').count(),0);
  await endGame();await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}))});
  await context.setOffline(true);await page.reload();await valid();await input('#players','8');await val('#bank','160,00 ₾');
  assert.deepEqual(errors,[]);console.log('PASS: responsive widths, counts, keyboard input, amount limits, inventory, rebuys, undo, persistence, offline.');
 }finally{await browser?.close();server.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
