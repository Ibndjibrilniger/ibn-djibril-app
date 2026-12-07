'use strict';
const path=require('node:path');
const crypto=require('node:crypto');
const store=require('./transfer-tariff-store');
const {quote}=require('./public/transfer-tariff-rules');
const company=Object.freeze({
  // Public business reference transcribed from the unchanged official logo.
  name:'Ibn Djibril Niger Tech',logo:'/icons/logo.png',taxId:'15 6026/P',
  phones:['+227 96 78 48 70','+227 91 44 51 87'],
  website:'https://ibndjibrilnigertech.com'
});
module.exports=function registerTariffs(app,requireAdmin,pool){
  let initialization;
  function start(){
    if(!initialization)initialization=store.initialize(pool).catch(e=>{initialization=null;throw e});
    return initialization;
  }
  const run=fn=>async(req,res)=>{
    res.set('Cache-Control','no-store, private');
    try{
      // The database-free preview must never open an implicit PG* connection.
      // Integration fixtures explicitly initialize this module in their
      // rollback-only schema, just as production startup does.
      if(!initialization&&!process.env.DATABASE_URL)
        return res.status(503).json({ok:false,error:'Tarifs indisponibles : PostgreSQL non configuré dans cet aperçu.'});
      await start();await fn(req,res);
    }catch(e){
      const known=e.status||(/tranche|montant|pourcentage|tarif|service|révision|opération|date|devise|taux|commission|frais|limite|activation|conditions/i.test(e.message)&&!e.code);
      const status=e.status||(known?400:503);
      res.status(status).json({ok:false,error:known?e.message:'Tarifs temporairement indisponibles. Réessayez plus tard.'});
    }
  };
  function protect(req,res,next){
    const origin=req.get('origin'),token=req.get('x-csrf-token');
    let sameOrigin=false;
    try{sameOrigin=!!origin&&new URL(origin).host===req.get('host')&&/^https?:$/.test(new URL(origin).protocol)}catch(_){}
    if(!sameOrigin||!token||token!==req.session.tariffCsrf)return res.status(403).json({ok:false,error:'Autorisation de modification invalide. Actualisez la page.'});
    next();
  }
  app.get('/admin/transfer-tariffs',requireAdmin,(_req,res)=>{
    res.set('Cache-Control','no-store, private').sendFile(path.join(__dirname,'admin/transfer-tariffs.html'));
  });
  for(const file of ['transfer-tariffs.js','transfer-tariffs.css','transfer-poster.js']){
    app.get('/admin/'+file,requireAdmin,(_req,res)=>{
      res.set('Cache-Control','no-store, private').sendFile(path.join(__dirname,'admin',file));
    });
  }
  app.get('/api/transfer-tariffs',run(async(_req,res)=>{
    const services=await store.published(pool);
    res.json({ok:true,services,company,fetchedAt:new Date().toISOString(),
      updatedAt:services.reduce((date,s)=>!date||new Date(s.updatedAt)>new Date(date)?s.updatedAt:date,null)});
  }));
  app.post('/api/transfer-tariffs/quote',run(async(req,res)=>{
    const services=await store.published(pool),service=services.find(s=>s.id===req.body.serviceId);
    if(!service)return res.status(404).json({ok:false,error:'Tarif non publié ou service indisponible.'});
    res.json({ok:true,serviceId:service.id,publishedAt:service.publishedAt,
      ...quote(service,req.body.amount,req.body.operation)});
  }));
  app.get('/api/admin/transfer-tariffs',requireAdmin,run(async(req,res)=>{
    req.session.tariffCsrf ||= crypto.randomBytes(24).toString('hex');
    const history=await pool.query(`SELECT id,service_id,action,actor,snapshot,occurred_at FROM transfer_tariff_history ORDER BY id DESC LIMIT 100`);
    res.json({ok:true,services:await store.adminList(pool),history:history.rows,company,csrfToken:req.session.tariffCsrf});
  }));
  app.get('/api/admin/transfer-tariffs/history',requireAdmin,run(async(req,res)=>{
    const before=req.query.before;
    if(before!==undefined&&!/^[1-9]\d{0,17}$/.test(String(before)))
      return res.status(400).json({ok:false,error:'Curseur d’historique invalide.'});
    const result=await pool.query(`SELECT id,service_id,action,actor,snapshot,occurred_at
      FROM transfer_tariff_history WHERE ($1::bigint IS NULL OR id<$1::bigint)
      ORDER BY id DESC LIMIT 100`,[before||null]);
    res.json({ok:true,history:result.rows});
  }));
  app.post('/api/admin/transfer-tariffs/:id/:action',requireAdmin,protect,run(async(req,res)=>{
    if(!['save','publish','unpublish','disable'].includes(req.params.action))
      return res.status(400).json({ok:false,error:'Action invalide.'});
    await store.mutate(pool,req.params.id,req.params.action,req.body,req.session.adminActor||'Administrateur autorisé');
    res.json({ok:true});
  }));
  return {start};
};
