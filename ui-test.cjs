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
  await context.addInitScript(()=>{
    const key='chip-stack-settings-v1';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({rate:1}));
  });
  await page.goto('http://127.0.0.1:8765/');
  const val=async(selector,expected)=>assert.equal(norm(await (selector==='#nominal-stack'?page.locator(selector).inputValue():page.locator(selector).innerText())),expected);
  const input=async(selector,value)=>page.locator(selector).fill(value);
  const checkStock=async expected=>assert.deepEqual(await page.locator('.distribution-table .stock-remaining').allTextContents(),expected);
  const checkClean=async()=>{
    assert.equal(await page.locator('#allow-equal').count(),0);
    assert.equal(await page.getByText(/Строгая пирамида/i).count(),0);
  };
  await checkClean();
  assert.equal(await page.locator('#install,#install-dialog').count(),0);
  assert.equal(await page.locator('link[rel="manifest"]').count(),1);
  const focusStyle=async(id)=>{
    await page.locator(id).focus();
    return page.locator(id).evaluate(input=>{
      const wrapper=getComputedStyle(input.parentElement),field=getComputedStyle(input);
      return {focused:input===document.activeElement,border:wrapper.borderColor,shadow:wrapper.boxShadow,outline:field.outlineStyle};
    });
  };
  const playerFocus=await focusStyle('#players');
  assert.equal(playerFocus.focused,true);
  assert.equal(playerFocus.outline,'none');
  assert.notEqual(playerFocus.shadow,'none');
  assert.deepEqual(await focusStyle('#buyin'),playerFocus);
  assert.notEqual(await page.locator('.stepper').evaluate(el=>getComputedStyle(el).borderColor),playerFocus.border);
  assert.equal(await page.locator('#extra-denoms').getAttribute('open'),null);
  assert.equal(await page.locator('#main-denoms button').count(),7);
  assert.equal(await page.locator('#extra-chips button').count(),5);
  await page.locator('#extra-denoms summary').click();
  await page.locator('[data-denom="500"]').click();
  await input('#stock-500','120');
  await page.locator('[data-denom="500"]').click();
  assert.equal(await page.locator('#stock-500').count(),0);
  await page.locator('[data-denom="500"]').click();
  assert.equal(await page.locator('#stock-500').inputValue(),'120');
  await page.locator('[data-denom="500"]').click();
  await page.locator('#extra-denoms summary').click();
  await checkStock(['—','—','—','—','—']);
  const valid=async()=>{await page.locator('.distribution-table').waitFor({state:'attached'});assert.equal(await page.locator('#status').textContent(),'');};
  const rebuyValid=async()=>{await page.locator('#record-rebuy').waitFor();assert.equal(await page.locator('#rebuy-status').textContent(),'');};
  await valid();await val('#bank','140 ₾');await val('#nominal-stack','400');
  await val('.distribution-table tfoot .quantity','35');await val('.distribution-table tfoot .all-quantity','245');
  assert.deepEqual(await page.locator('.distribution-table tbody .all-quantity strong').allTextContents(),['98','77','42','28']);
  assert.equal(await page.locator('#copy').count(),0);
  await input('#buyin','25');
  for(const d of [15,50,100])await page.locator('[data-denom="'+d+'"]').click();
  await valid();await val('.distribution-table tfoot .quantity','67');await val('.distribution-table tfoot .all-quantity','469');
  await input('#buyin','35');await val('#nominal-stack','700');
  await page.reload();await val('#nominal-stack','700');
  await input('#buyin','20');await val('#nominal-stack','1 000');
  await page.locator('[data-denom="15"]').click();await input('#players','10');
  await val('#rate-help','1 единица = 0,02 ₾');
  await val('#nominal-stack','1 000');
  assert.equal(await page.locator('#per-player-count,#all-count,.count-line').count(),0);
  await val('.distribution-table tfoot .quantity','48');
  await val('.distribution-table tfoot .all-quantity','480');
  await page.locator('#reset').click();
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
    await page.locator('#roster').waitFor();
    // Real user activation is required for focus in cross-origin sandbox frames.
    await page.locator('[data-seat="1"][data-op="name"]').click();
    assert.ok(await page.locator('#person-name').evaluate(el=>el===document.activeElement));
    await page.locator('#person-back').click();
    
    await page.locator('[data-op="rebuy"][data-seat="1"]').click();
  };
  const endGame=async()=>{
    if(await page.locator('#buy-sheet').isVisible())await page.locator('#buy-close').click();
    await page.locator('[data-view=roster]').click();await page.locator('#end').click();await page.locator('#quick-finish:visible, #finish-review:visible').click();await page.locator('#confirm-end').click();
    await page.locator('#start').waitFor({state:'visible'});
    assert.equal(await page.locator('.rebuy').isVisible(),false);
  };
  await input('#buyin','2 0');assert.ok(await page.locator('#start').isDisabled());
  await input('#buyin','20');await startBuy();
  const other=await context.newPage();await other.goto(page.url());
  assert.deepEqual(await focusStyle('#rebuy-amount'),playerFocus);
  await input('#rebuy-amount','10');await page.locator('#record-rebuy').click();
  await other.locator('#live-bank').filter({hasText:/150\s*₾/}).waitFor();
  await other.locator('[data-view="count"]').click();await other.locator('#qty-5').fill('1');
  await page.reload();await val('#live-bank','150 ₾');
  await other.close();await endGame();
  await input('#players','29');await page.locator('#start').click();await page.locator('[data-view="join"]').click();
  assert.deepEqual(await focusStyle('#rebuy-amount'),playerFocus);
  await page.locator('#record-rebuy').click();await page.locator('#live-players').filter({hasText:/^30$/}).waitFor();
  assert.ok(await page.locator('[data-view="join"]').isDisabled());
  await page.locator('[data-view="roster"]').click();if(!await page.locator('#history[open]').count())await page.locator('#history-title').click();await page.getByText('Отменить последнюю').click();
  await page.locator('#live-players').filter({hasText:/^29$/}).waitFor();
  assert.ok(await page.locator('[data-view="join"]').isEnabled());
  await endGame();await input('#players','7');await startBuy();
  await input('#rebuy-amount','');await page.locator('#rebuy-amount').pressSequentially('100,25');await rebuyValid();await checkClean();
  assert.equal(await page.locator('#rebuy-amount').inputValue(),'100,25');
  await val('.rebuy-table tfoot .cell-amount','100,25 ₾');
  await input('#rebuy-amount','1234,50');await rebuyValid();await val('.rebuy-table tfoot .cell-amount','1 234,50 ₾');
  await input('#rebuy-amount','5000,01');await val('#rebuy-status','Проверь сумму');
  await endGame();await input('#buyin','0');assert.equal(await page.locator('#start').isDisabled(),true);await input('#buyin','20');
  await page.getByRole('button',{name:'Увеличить число игроков'}).click();await val('#bank','160 ₾');
  await input('#buyin','20,25');await valid();await val('.distribution-table tfoot .cell-money','20,25 ₾');
  await input('#buyin','20');await page.reload();assert.equal(await page.locator('#players').inputValue(),'8');
  await page.locator('#reset').click();await valid();await val('#bank','140 ₾');
  await input('#stock-5','0');await page.getByText('Нет точного распределения').waitFor();await page.locator('.suggest').first().click();await valid();
  await page.locator('#reset').click();
  for(const [d,n] of [[5,100],[10,80],[20,60],[25,50]])await input('#stock-'+d,String(n));
  await valid();await val('.distribution-table tfoot .all-quantity','245');assert.equal(await page.locator('.distribution-table th').count(),4);await checkStock(['2','3','18','22','45']);
  await startBuy();await input('#rebuy-amount','10');await rebuyValid();assert.deepEqual(await page.locator('.rebuy-table tbody .quantity').allTextContents(),['5','4']);
  assert.deepEqual(await page.locator('.rebuy-table tbody .stock-remaining').allTextContents(),['13','18']);
  await page.locator('#record-rebuy').click();await page.locator('#live-bank').filter({hasText:/150\s*₾/}).waitFor();await val('#live-bank','150 ₾');await page.locator('[data-view="deal"]').click();
  await val('.distribution-table tfoot .all-quantity','245');
  await checkStock(['2','3','13','18','36']);
  await page.reload();await val('#live-bank','150 ₾');await checkStock(['2','3','13','18','36']);
  await page.locator('[data-view="roster"]').click();if(!await page.locator('#history[open]').count())await page.locator('#history-title').click();await page.getByRole('button',{name:'Отменить последнюю'}).click();await page.locator('[data-view="deal"]').click();assert.equal(await page.locator('.distribution-table th').count(),4);await checkStock(['2','3','18','22','45']);
  await endGame();await page.evaluate(()=>{
    const key='chip-stack-settings-v1';
    localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),reserve:'10'}));
  });
  await page.reload();await valid();assert.equal(await page.locator('#reserve').count(),0);
  await val('.distribution-table tfoot .all-quantity','245');
  await input('#stock-5','0');await page.getByText('Нет точного распределения').waitFor();await input('#stock-5','100');await valid();
  await page.locator('[data-denom="20"]').click();
  for(const d of [50,100])await page.locator('[data-denom="'+d+'"]').click();
  for(const d of [5,10,25,50,100])await input('#stock-'+d,'80');
  assert.equal(await page.locator('#rate').count(),0);
  await startBuy();await input('#rebuy-amount','10');await rebuyValid();
  assert.deepEqual(await page.locator('.rebuy-table tbody .quantity').allTextContents(),['5','4','3','2']);
  await input('#rebuy-amount','20');await rebuyValid();
  assert.deepEqual(await page.locator('.rebuy-table tbody .quantity').allTextContents(),['9','8','7','6','4']);
  assert.equal(await page.locator('#bank-nominal').count(),0);
  await endGame();await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}))});
  await context.setOffline(true);await page.reload();await valid();await input('#players','8');await val('#bank','160 ₾');
  assert.deepEqual(errors,[]);console.log('PASS: responsive widths, counts, keyboard input, amount limits, inventory, rebuys, undo, persistence, offline.');
 }finally{await browser?.close();server.kill()}
})().catch(e=>{console.error(e);process.exitCode=1});
