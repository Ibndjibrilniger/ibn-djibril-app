'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {validate,quote}=require('../public/transfer-tariff-rules');
const defaults=require('../transfer-tariff-defaults');
const store=require('../transfer-tariff-store');
const {fixture}=require('./support/admin-fixture.cjs');
const base=defaults.find(s=>s.id==='mynita');

test('transfer commissions cover boundaries, the 200001 gap, exact examples and validation',()=>{
  for(const [amount,fee] of [[1000,30],[5000,150],[100000,3000],[200000,6000],[200001,4000],
    [200500,4010],[201000,4020],[500000,10000],[1000000,20000],[1000001,15000],[2000000,30000],[3000000,45000]]){
    for(const id of ['mynita','amanata']){
      const q=quote(defaults.find(s=>s.id===id),String(amount));
      assert.equal(q.fee,fee);assert.equal(q.total,amount+fee);
    }
  }
  for(const amount of [0,999,3000001,-1,NaN,Infinity,'1e5','1000.5','1 000','',{},'1<script>'])assert.throws(()=>quote(base,amount),String(amount));
  assert.throws(()=>validate({...base,tiers:[{min:1000,max:200000,rate:3},{min:201000,max:1000000,rate:2}]}),/continues/);
  assert.throws(()=>validate({...base,tiers:[{min:1000,max:200000,rate:3},{min:200000,max:1000000,rate:2}]}),/continues/);
  assert.throws(()=>validate({...base,commissionRate:101}));
  assert.throws(()=>validate({...base,commissionRate:1.555}));
  assert.throws(()=>validate({...base,effectiveAt:'invalid'}));
  assert.throws(()=>validate({...base,name:'Al Izza'}));
  assert.equal(validate({...base,secret:'not saved'}).secret,undefined);
});

test('Wave zero fees and withdrawal limit, manual variable rates and FCFA rounding',()=>{
  const wave=defaults.find(s=>s.id==='wave');
  assert.equal(quote(wave,'25000','withdrawal').fee,0);
  assert.equal(quote(wave,'5000','deposit').total,5000);
  assert.throws(()=>quote(wave,'25001','withdrawal'),/Limite/);
  assert.equal(quote(wave,'25001','deposit').fee,0);
  const usdt=defaults.find(s=>s.id==='usdt-binance');
  assert.throws(()=>quote(usdt,'10'),/confirmer/);
  const manual=validate({...usdt,exchangeRate:600.25,commissionRate:2});
  const q=quote(manual,'10.5');
  assert.equal(q.amountFcfa,6303);assert.equal(q.fee,126);assert.equal(q.total,6429);
  assert.throws(()=>validate({...manual,exchangeRate:0}));
  assert.throws(()=>quote({...manual,enabled:false},'10'));
  assert.equal(quote(validate({...wave,depositFee:0,withdrawalFee:0}),'25000','withdrawal').fee,0);
});

test('PostgreSQL tariff lifecycle, persistence, audit, CSRF, scheduled publications and server quotes',
  {timeout:180000},async()=>{
    const app=await fixture();
    try{
      assert.equal((await fetch(app.base+'/api/admin/transfer-tariffs')).status,401);
      assert.equal((await fetch(app.base+'/admin/transfer-tariffs',{redirect:'manual'})).status,302);
      const cookie=await app.login();
      const admin=async()=>{const r=await fetch(app.base+'/api/admin/transfer-tariffs',{headers:{cookie}});assert.equal(r.status,200);return r.json()};
      let state=await admin();
      const pub=async()=>{const r=await fetch(app.base+'/api/transfer-tariffs');assert.equal(r.status,200);return r.json()};
      const initial=await pub();
      assert.equal((await fetch(app.base+'/api/admin/transfer-tariffs/history')).status,401);
      const historyPage=await fetch(app.base+'/api/admin/transfer-tariffs/history',{headers:{cookie}});
      assert.equal(historyPage.status,200);
      assert.ok((await historyPage.json()).history.length>0);
      assert.equal((await fetch(app.base+'/api/admin/transfer-tariffs/history?before=invalid',{headers:{cookie}})).status,400);
      assert.equal(initial.services.find(s=>s.id==='wave').withdrawalFee,0);
      assert.equal(JSON.stringify(initial).includes('csrfToken'),false);
      assert.equal(JSON.stringify(initial).includes('actor'),false);
      const mutate=async(id,action,body,token=state.csrfToken,origin=app.base)=>fetch(app.base+'/api/admin/transfer-tariffs/'+id+'/'+action,{
        method:'POST',headers:{cookie,Origin:origin,'Content-Type':'application/json','X-CSRF-Token':token},body:JSON.stringify(body)
      });
      let item=state.services.find(s=>s.id==='mynita');
      const config={...item.draft,tiers:item.draft.tiers.map(t=>({...t,rate:4}))};
      assert.equal((await mutate(item.id,'save',{revision:item.revision,config},'bad')).status,403);
      assert.equal((await mutate(item.id,'save',{revision:item.revision,config},state.csrfToken,'https://attacker.example')).status,403);
      assert.equal((await mutate(item.id,'save',{revision:item.revision,config})).status,200);
      assert.equal((await pub()).services.find(s=>s.id==='mynita').tiers[0].rate,3,'draft not public');
      assert.equal((await mutate(item.id,'save',{revision:item.revision,config})).status,409,'stale editor rejected');
      state=await admin();item=state.services.find(s=>s.id==='mynita');
      assert.equal((await mutate(item.id,'publish',{revision:item.revision})).status,200);
      assert.equal((await pub()).services.find(s=>s.id==='mynita').tiers[0].rate,4);
      const quoteResponse=await fetch(app.base+'/api/transfer-tariffs/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({serviceId:'mynita',amount:'5000',operation:'transfer',fee:0})});
      assert.equal((await quoteResponse.json()).fee,200,'client cannot override server fee');
      state=await admin();item=state.services.find(s=>s.id==='mynita');
      const future={...config,effectiveAt:'2099-01-01T00:00:00.000Z',tiers:config.tiers.map(t=>({...t,rate:5}))};
      assert.equal((await mutate(item.id,'save',{revision:item.revision,config:future})).status,200);
      state=await admin();item=state.services.find(s=>s.id==='mynita');
      assert.equal((await mutate(item.id,'publish',{revision:item.revision})).status,200);
      assert.equal((await pub()).services.find(s=>s.id==='mynita').tiers[0].rate,4,'current price stays until scheduled date');
      assert.equal((await store.published({query:(...args)=>app.client.query(...args)},new Date('2100-01-01'))).find(s=>s.id==='mynita').tiers[0].rate,5);
      await store.initialize({query:(...args)=>app.client.query(...args)});
      assert.equal((await pub()).services.find(s=>s.id==='mynita').tiers[0].rate,4,'restart initialization never overwrites existing prices');
      state=await admin();item=state.services.find(s=>s.id==='mynita');
      assert.equal((await mutate(item.id,'unpublish',{revision:item.revision})).status,200);
      assert.equal((await pub()).services.some(s=>s.id==='mynita'),false);
      assert.equal((await fetch(app.base+'/api/transfer-tariffs/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({serviceId:'mynita',amount:'5000'})})).status,404);
      assert.equal((await mutate('test-service','save',{revision:0,config:{...base,name:'Service test'}})).status,200);
      state=await admin();item=state.services.find(s=>s.id==='test-service');
      assert.equal((await mutate(item.id,'publish',{revision:item.revision})).status,200);
      state=await admin();item=state.services.find(s=>s.id==='test-service');
      assert.equal((await mutate(item.id,'disable',{revision:item.revision})).status,200);
      assert.equal((await pub()).services.some(s=>s.id==='test-service'),false);
      state=await admin();
      assert.ok(state.history.some(h=>h.action==='publish'&&h.actor===app.username));
      assert.ok(state.history.some(h=>h.action==='disable'&&h.snapshot));
      assert.equal((await app.client.query('SELECT COUNT(*) AS count FROM prices')).rows[0].count,String(Object.keys(app.prices).length));
      fs.mkdirSync('generated-artifacts/transfer-tariffs',{recursive:true});
    }finally{await app.close()}
  });
