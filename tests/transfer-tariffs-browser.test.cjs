'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {fixture}=require('./support/admin-fixture.cjs');

test('real authenticated tariffs UI, publication, mobile calculator, stale fallback and PNG download',
  {timeout:180000},async()=>{
    const app=await fixture();
    const browser=await chromium.launch({executablePath:'/repl/tools/bin/chromium',headless:true,args:['--no-sandbox']});
    fs.mkdirSync('generated-artifacts/transfer-tariffs',{recursive:true});
    try{
      for(const width of [1280,390]){
        const context=await browser.newContext({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,extraHTTPHeaders:{DNT:'1'}});
        await context.addInitScript(()=>{
          localStorage.setItem('ibn_pwa_installed','1');
          window.__posterText=[];
          const draw=CanvasRenderingContext2D.prototype.fillText;
          CanvasRenderingContext2D.prototype.fillText=function(text,...args){window.__posterText.push(String(text));return draw.call(this,text,...args)};
        });
        const page=await context.newPage(),errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(app.base+'/admin/login');
        await page.locator('[name=username]').fill(app.username);
        await page.locator('[name=password]').fill(app.password);
        await Promise.all([page.waitForURL(app.base+'/admin'),page.locator('button[type=submit]').click()]);
        await page.locator('a[href="/admin/transfer-tariffs"]').click();
        await page.locator('[data-edit="mynita"]').waitFor();
        await page.locator('[data-edit="mynita"]').click();
        const rate=width===1280?'3.5':'4';
        await page.locator('[data-tier] [data-rate]').first().fill(rate);
        const saved=page.waitForResponse(r=>r.url().endsWith('/mynita/save')&&r.request().method()==='POST');
        await page.locator('#tt-save').click();
        assert.equal((await saved).status(),200);
        await page.waitForFunction(()=>document.querySelector('#tt-load-state').textContent.includes('rechargé'));
        // Form readiness follows the asynchronous list reload, not just POST receipt.
        await page.waitForFunction(()=>!document.querySelector('#tt-publish').disabled);
        const published=page.waitForResponse(r=>r.url().endsWith('/mynita/publish')&&r.request().method()==='POST');
        await page.locator('#tt-publish').click();
        assert.equal((await published).status(),200);
        await page.locator('#tt-editor').waitFor({state:'hidden'});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        await page.screenshot({path:`generated-artifacts/transfer-tariffs/admin-${width}.png`});

        const publicPage=await context.newPage();
        publicPage.on('pageerror',e=>errors.push(e.message));
        await publicPage.goto(app.base);
        await publicPage.waitForFunction(()=>window.IbnLaunch?.status==='ready');
        await publicPage.locator('#ibn-transfer-catalogue-card').click();
        await publicPage.getByRole('heading',{name:'TARIFS ET COMMISSIONS DES TRANSFERTS'}).waitFor();
        await publicPage.waitForFunction(()=>document.querySelector('.ibn-tariffs-status')?.textContent.includes('Tarifs actualisés'));
        const my=publicPage.locator('[data-tariff-id="mynita"]');
        await my.locator('[data-amount]').fill('5000');
        const expected=width===1280?'175':'200';
        await publicPage.waitForFunction(expected=>{
          const text=document.querySelector('[data-tariff-id=mynita] .ibn-tariff-result')?.textContent;
          return text?.startsWith('Frais '+expected+' FCFA');
        },expected);
        await publicPage.screenshot({path:`generated-artifacts/transfer-tariffs/public-${width}.png`});
        assert.equal(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        const wave=publicPage.locator('[data-tariff-id="wave"]');
        await wave.locator('[data-operation]').selectOption('withdrawal');
        await wave.locator('[data-amount]').fill('25000');
        await publicPage.waitForFunction(()=>document.querySelector('[data-tariff-id=wave] .ibn-tariff-result')?.textContent.startsWith('Frais 0 FCFA'));
        await wave.locator('[data-amount]').fill('25001');
        assert.match(await wave.locator('.ibn-tariff-result').textContent(),/Limite/);
        await context.setOffline(true);
        await publicPage.locator('.ibn-tariffs-refresh').click();
        await publicPage.locator('.ibn-tariffs-status.is-stale').waitFor();
        await my.locator('[data-amount]').fill('100000');
        assert.match(await my.locator('.ibn-tariff-result').textContent(),/hors ligne non validée/);
        await context.setOffline(false);
        try{
          await publicPage.waitForFunction(()=>document.querySelector('.ibn-tariffs-status')?.textContent.includes('Tarifs actualisés'),null,{timeout:12000});
        }catch(error){
          throw new Error('Reconnect state: '+JSON.stringify(await publicPage.evaluate(()=>({
            url:location.pathname,online:navigator.onLine,open:document.querySelector('#ibn-transfer-sheet-overlay')?.className,
            status:document.querySelector('.ibn-tariffs-status')?.textContent
          })))+' '+error.message);
        }
        await publicPage.close();

        await page.locator('#tt-generate-poster').click();
        await page.locator('#tt-poster-output a[download]').waitFor({timeout:15000});
        const text=await page.evaluate(()=>window.__posterText.join('\n'));
        assert.match(text,/TARIFS DES TRANSFERTS/);assert.match(text,/ARGENT/);
        assert.match(text,/Ibn Djibril Niger Tech/);assert.match(text,/NIF/);
        assert.ok(text.includes(rate+' %')||text.includes(rate+'%')||text.includes(rate.replace('.',',')+' %'),text.slice(0,1500));
        assert.match(text,/MoneyFusion/);assert.match(text,/25[\s\u202f\u00a0]?000/);
        const download=page.waitForEvent('download');
        await page.locator('#tt-poster-output a[download]').click();
        const file=await download;
        const destination=`generated-artifacts/transfer-tariffs/poster-${width}.png`;
        await file.saveAs(destination);
        const bytes=fs.readFileSync(destination);
        assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
        assert.ok(bytes.readUInt32BE(16)>=1800);
        assert.ok(bytes.readUInt32BE(20)>1000);
        await page.locator('#tt-poster-output button').filter({hasText:'WhatsApp'}).waitFor();
        await page.locator('#tt-poster-output button').filter({hasText:'Facebook'}).waitFor();
        assert.deepEqual(errors,[]);
        await context.close();
      }
    }finally{await browser.close();await app.close()}
  });
