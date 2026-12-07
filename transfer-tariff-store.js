'use strict';
const {validate}=require('./public/transfer-tariff-rules');
const defaults=require('./transfer-tariff-defaults');
const ID=/^[a-z0-9][a-z0-9-]{0,79}$/;
function validId(id){if(!ID.test(id))throw new Error('Identifiant du service invalide.');return id;}
async function initialize(pool){
  await pool.query(`
    CREATE TABLE IF NOT EXISTS transfer_tariffs (
      id TEXT PRIMARY KEY, draft JSONB NOT NULL, published JSONB,
      previous_published JSONB, previous_published_at TIMESTAMPTZ,
      published_at TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revision INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS transfer_tariff_history (
      id BIGSERIAL PRIMARY KEY, service_id TEXT NOT NULL,
      action TEXT NOT NULL, actor TEXT NOT NULL, snapshot JSONB NOT NULL,
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS transfer_tariff_history_time ON transfer_tariff_history(occurred_at DESC,id DESC);
  `);
  for(const service of defaults){
    const {id,...config}=service;
    await pool.query(`WITH added AS (
      INSERT INTO transfer_tariffs(id,draft,published,published_at)
      VALUES($1,$2::jsonb,$2::jsonb,NOW()) ON CONFLICT(id) DO NOTHING RETURNING id,draft
    ) INSERT INTO transfer_tariff_history(service_id,action,actor,snapshot)
      SELECT id,'initialisation','configuration initiale',draft FROM added`,[id,JSON.stringify(config)]);
  }
}
async function published(pool,now=new Date()){
  const {rows}=await pool.query(`SELECT id,published,published_at,previous_published,previous_published_at,revision FROM transfer_tariffs
    WHERE published IS NOT NULL ORDER BY CASE id WHEN 'mynita' THEN 0 WHEN 'amanata' THEN 1 WHEN 'wave' THEN 2 ELSE 3 END,id`);
  return rows.map(r=>{
    const scheduled=r.published.effectiveAt&&new Date(r.published.effectiveAt)>now;
    const config=scheduled?r.previous_published:r.published;
    const date=scheduled?r.previous_published_at:r.published_at;
    return config?.enabled?{id:r.id,...config,publishedAt:date,updatedAt:date,revision:r.revision}:null;
  }).filter(Boolean);
}
async function adminList(pool){
  const {rows}=await pool.query('SELECT id,draft,published,published_at,updated_at,revision FROM transfer_tariffs ORDER BY id');
  return rows.map(r=>({id:r.id,draft:r.draft,published:r.published,publishedAt:r.published_at,updatedAt:r.updated_at,revision:r.revision}));
}
async function mutate(pool,id,action,input,actor){
  validId(id);
  const config=action==='save'?validate(input.config):null;
  if(!Number.isInteger(input.revision)||input.revision<0)throw new Error('Révision du service requise.');
  // One data-modifying statement gives atomic update + audit on any pg pool/client,
  // including the existing rollback-only test fixture.
  let sql,values;
  if(action==='save'&&input.revision===0){
    sql=`WITH changed AS (
      INSERT INTO transfer_tariffs(id,draft) VALUES($1,$2::jsonb)
      ON CONFLICT(id) DO NOTHING RETURNING *
    ), audited AS (
      INSERT INTO transfer_tariff_history(service_id,action,actor,snapshot)
      SELECT id,'création',$3,draft FROM changed
    ) SELECT * FROM changed`;
    values=[id,JSON.stringify(config),actor];
  }else{
    const assignment=action==='save'?'draft=$4::jsonb':
      action==='publish'?`previous_published=CASE
        WHEN (draft->>'effectiveAt')::timestamptz>NOW()
        THEN CASE WHEN (published->>'effectiveAt')::timestamptz>NOW() THEN previous_published ELSE published END ELSE NULL END,
        previous_published_at=CASE WHEN (draft->>'effectiveAt')::timestamptz>NOW()
        THEN CASE WHEN (published->>'effectiveAt')::timestamptz>NOW() THEN previous_published_at ELSE published_at END ELSE NULL END,
        published=draft,published_at=NOW()`:
      action==='unpublish'?'published=NULL,published_at=NULL,previous_published=NULL,previous_published_at=NULL':
      action==='disable'?`draft=jsonb_set(draft,'{enabled}','false'::jsonb),published=NULL,published_at=NULL,previous_published=NULL,previous_published_at=NULL`:null;
    if(!assignment)throw new Error('Action invalide.');
    const snapshot="jsonb_build_object('draft',draft,'published',published,'previousPublished',previous_published)";
    sql=`WITH changed AS (
      UPDATE transfer_tariffs SET ${assignment},updated_at=NOW(),revision=revision+1
      WHERE id=$1 AND revision=$2 RETURNING *
    ), audited AS (
      INSERT INTO transfer_tariff_history(service_id,action,actor,snapshot)
      SELECT id,$3,$5,${snapshot} FROM changed
    ) SELECT * FROM changed`;
    // All placeholders have explicit types even when unused by a branch.
    sql=sql.replace('WHERE id=$1 AND revision=$2','WHERE id=$1 AND revision=$2 AND $4::jsonb IS NOT NULL');
    values=[id,input.revision,action,JSON.stringify(config||{}),actor];
  }
  const result=await pool.query(sql,values);
  if(!result.rows.length){const e=new Error('Ce service a été modifié ailleurs. Actualisez avant de réessayer.');e.status=409;throw e;}
  return result.rows[0];
}
module.exports={initialize,published,adminList,mutate,validId};
