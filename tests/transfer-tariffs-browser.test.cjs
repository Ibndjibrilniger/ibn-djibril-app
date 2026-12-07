'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const {fixture}=require('./support/admin-fixture.cjs');

test('existing transfers stay first; live published poster, calculators, PNG and file sharing work on desktop and Android',
  {timeout:240000},async()=>{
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
        let rate=width===1280?'3.5':'4';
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
        const refusal=publicPage.locator('[data-analytics-choice=denied]');
        if(await refusal.isVisible())await refusal.click();
        await publicPage.locator('#ibn-transfer-catalogue-card').click();
        await publicPage.getByRole('heading',{name:/^Tarifs et commissions des transferts$/i}).waitFor();
        await publicPage.waitForFunction(()=>document.querySelector('.ibn-tariffs-status')?.textContent.includes('Tarifs vérifiés'));
        await publicPage.screenshot({path:`generated-artifacts/transfer-tariffs/legacy-first-${width}.png`});
        assert.equal(await publicPage.evaluate(()=>{
          const content=document.querySelector('.ibn-transfer-sheet-content');
          const panel=document.querySelector('#ibn-transfer-tariffs');
          return content.lastElementChild===panel&&
            !!(document.querySelector('#ibn-finance-services').compareDocumentPosition(panel)&Node.DOCUMENT_POSITION_FOLLOWING)&&
            !!content.firstElementChild.querySelector('img[src="/icons/logo-display-v2.webp"]');
        }),true,'legacy country/provider journey remains above the notice');
        const poster=publicPage.locator('#ibn-tariff-poster');
        assert.match(await poster.textContent(),/Ibn Djibril Niger Tech/);
        assert.match(await poster.textContent(),/NIF/);
        assert.equal(await poster.locator('.ibn-poster-service').count(),15);
        assert.equal(await poster.locator('.ibn-poster-mark img').count(),13);
        assert.equal(await poster.locator('table').count(),2);
        if(width===390){
          await publicPage.setViewportSize({width:320,height:844});
          assert.equal(await poster.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'poster fits a small Android viewport');
          await publicPage.setViewportSize({width,height:844});
        }
        await publicPage.locator('#ibn-tariff-calculators summary').click();
        await publicPage.locator('.ibn-transfer-sheet-close').focus();
        await publicPage.keyboard.press('Shift+Tab');
        assert.equal(await publicPage.evaluate(()=>document.activeElement.matches('[data-amount]')),true,'expanded calculators remain in the dialog keyboard loop');
        await publicPage.keyboard.press('Tab');
        assert.equal(await publicPage.locator('.ibn-transfer-sheet-close').evaluate(el=>el===document.activeElement),true);
        const my=publicPage.locator('[data-tariff-id="mynita"]');
        await my.locator('[data-amount]').fill('5000');
        const expected=width===1280?'175':'200';
        await publicPage.waitForFunction(expected=>{
          const text=document.querySelector('[data-tariff-id=mynita] .ibn-tariff-result')?.textContent;
          return text?.startsWith('Frais '+expected+' FCFA');
        },expected);
        await publicPage.screenshot({path:`generated-artifacts/transfer-tariffs/public-${width}.png`});
        const checked=publicPage.waitForResponse(r=>r.url().endsWith('/api/transfer-tariffs'));
        await publicPage.locator('.ibn-tariffs-refresh').click();await checked;
        await publicPage.waitForFunction(()=>!document.querySelector('.ibn-tariffs-refresh').disabled);
        assert.equal(await my.locator('[data-amount]').inputValue(),'5000','unchanged refresh preserves calculator input');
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
        assert.equal(await publicPage.locator('#ibn-tariff-download').isDisabled(),true);
        await my.locator('[data-amount]').fill('100000');
        assert.match(await my.locator('.ibn-tariff-result').textContent(),/hors ligne non validée/);
        await context.setOffline(false);
        try{
          await publicPage.waitForFunction(()=>document.querySelector('.ibn-tariffs-status')?.textContent.includes('Tarifs vérifiés'),null,{timeout:12000});
        }catch(error){
          throw new Error('Reconnect state: '+JSON.stringify(await publicPage.evaluate(()=>({
            url:location.pathname,online:navigator.onLine,open:document.querySelector('#ibn-transfer-sheet-overlay')?.className,
            status:document.querySelector('.ibn-tariffs-status')?.textContent
          })))+' '+error.message);
        }
        // A saved draft must not change the public poster. Publishing notifies
        // the already-open page via the real browser storage event.
        await page.locator('[data-edit="mynita"]').click();
        const changed=width===1280?'3.75':'4.25';
        await page.locator('[data-tier] [data-rate]').first().fill(changed);
        const saveAgain=page.waitForResponse(r=>r.url().endsWith('/mynita/save'));
        await page.locator('#tt-save').click();assert.equal((await saveAgain).status(),200);
        await page.waitForFunction(()=>!document.querySelector('#tt-publish').disabled);
        const posterRate=poster.locator('.ibn-poster-service').filter({has:publicPage.getByRole('heading',{name:'MyNITA',exact:true})}).locator('tbody tr').first().locator('td').last();
        assert.equal((await posterRate.textContent()).trim(),rate.replace('.',',')+' %');
        const publishAgain=page.waitForResponse(r=>r.url().endsWith('/mynita/publish'));
        await page.locator('#tt-publish').click();assert.equal((await publishAgain).status(),200);
        await publicPage.waitForFunction(rate=>document.querySelector('#ibn-tariff-poster tbody tr td:last-child')?.textContent.trim()===rate,changed.replace('.',',')+' %');
        rate=changed;
        await my.locator('[data-amount]').fill('5000');
        await publicPage.waitForFunction(fee=>document.querySelector('[data-tariff-id=mynita] .ibn-tariff-result')?.textContent.startsWith('Frais '+fee+' FCFA'),String(Math.round(5000*Number(rate)/100)));
        const publicDownload=publicPage.waitForEvent('download');
        await publicPage.locator('#ibn-tariff-download').click();
        const publishedFile=await publicDownload;
        await publishedFile.saveAs(`generated-artifacts/transfer-tariffs/public-poster-${width}.png`);
        const publicBytes=fs.readFileSync(`generated-artifacts/transfer-tariffs/public-poster-${width}.png`);
        assert.deepEqual([...publicBytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
        assert.equal(publicBytes.readUInt32BE(16),1800);
        // Unsupported native sharing: actual PNG download, not an empty social URL.
        await publicPage.evaluate(()=>{
          Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
          Object.defineProperty(navigator,'canShare',{configurable:true,value:undefined});
        });
        const fallback=publicPage.waitForEvent('download');
        await publicPage.locator('#ibn-tariff-share-whatsapp').click();
        assert.equal((await fallback).suggestedFilename(),'ibn-djibril-tarifs-transferts.png');
        assert.match(await publicPage.locator('#ibn-tariff-share-status').textContent(),/manuellement/);
        // Test API handoff without claiming to send to an external social account.
        await publicPage.evaluate(()=>{
          Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
          Object.defineProperty(navigator,'share',{configurable:true,value:async({files})=>{
            window.__shared={name:files[0].name,type:files[0].type,size:files[0].size,
              header:[...new Uint8Array(await files[0].arrayBuffer()).subarray(0,8)]};
          }});
        });
        await publicPage.locator('#ibn-tariff-share-facebook').click();
        await publicPage.waitForFunction(()=>!!window.__shared);
        const handed=await publicPage.evaluate(()=>window.__shared);
        assert.equal(handed.type,'image/png');assert.ok(handed.size>1000);
        assert.deepEqual(handed.header,[137,80,78,71,13,10,26,10]);
        await publicPage.waitForFunction(()=>!document.querySelector('#ibn-tariff-share-facebook').disabled);
        await publicPage.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{throw new DOMException('Cancelled','AbortError')}}));
        await publicPage.locator('#ibn-tariff-share-facebook').click();
        await publicPage.waitForFunction(()=>document.querySelector('#ibn-tariff-share-status').textContent.includes('Partage annulé'));
        await publicPage.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{throw new DOMException('Denied','NotAllowedError')}}));
        const refusedShare=publicPage.waitForEvent('download');
        await publicPage.locator('#ibn-tariff-share-whatsapp').click();await refusedShare;
        assert.match(await publicPage.locator('#ibn-tariff-share-status').textContent(),/manuellement/);
        await publicPage.locator('#ibn-tariff-calculators summary').click();
        await poster.evaluate(el=>el.scrollIntoView({block:'start'}));
        await publicPage.screenshot({path:`generated-artifacts/transfer-tariffs/integrated-poster-${width}.png`});
        await publicPage.close();

        await page.locator('#tt-generate-poster').click();
        await page.locator('#tt-poster-output a[download]').waitFor({timeout:15000});
        const text=await page.evaluate(()=>window.__posterText.join('\n'));
        assert.match(text,/TARIFS ET COMMISSIONS/);assert.match(text,/DES TRANSFERTS/);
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
