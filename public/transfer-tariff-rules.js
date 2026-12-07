(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.IbnTariffRules=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX=1000000000;
  const fail=message=>{throw new Error(message)};
  function money(value,label,nullable=true){
    if(nullable&&(value===null||value===undefined||value===''))return null;
    if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>MAX)
      fail(label+' : montant entier entre 0 et 1 000 000 000 FCFA attendu.');
    return value;
  }
  function percent(value,nullable=false){
    if(nullable&&(value===null||value===undefined||value===''))return null;
    if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>100||Math.abs(value*100-Math.round(value*100))>1e-7)
      fail('Pourcentage attendu entre 0 et 100, avec deux décimales maximum.');
    return value;
  }
  function validate(input){
    if(!input||typeof input!=='object'||Array.isArray(input))fail('Service invalide.');
    const name=String(input.name||'').trim(),conditions=String(input.conditions||'').trim();
    if(!name||name.length>100||conditions.length>1500)fail('Nom ou conditions trop longs.');
    if(/al[\s_-]*izza/i.test(name))fail('Ce service est exclu de ce catalogue.');
    if(!['tiered','fixed','variable'].includes(input.kind))fail('Type de tarif invalide.');
    if(typeof input.enabled!=='boolean')fail('Activation du service invalide.');
    const currency=input.currency||'FCFA';
    if(!['FCFA','USDT','NGN'].includes(currency))fail('Devise invalide.');
    const exchangeRate=input.exchangeRate===null||input.exchangeRate===undefined||input.exchangeRate===''?null:input.exchangeRate;
    if(exchangeRate!==null&&(typeof exchangeRate!=='number'||!Number.isFinite(exchangeRate)||exchangeRate<=0||exchangeRate>1000000||
      Math.abs(exchangeRate*1e6-Math.round(exchangeRate*1e6))>1e-5))fail('Taux de change positif attendu, six décimales maximum.');
    const effectiveAt=input.effectiveAt?new Date(input.effectiveAt):null;
    if(effectiveAt&&(!Number.isFinite(effectiveAt.getTime())||!String(input.effectiveAt).includes('T')))fail('Date d’entrée en vigueur invalide.');
    const out={name,conditions,enabled:input.enabled,kind:input.kind,currency,exchangeRate,
      effectiveAt:effectiveAt?effectiveAt.toISOString():null,
      commissionRate:percent(input.commissionRate,true),
      commissionFixed:money(input.commissionFixed,'Commission fixe'),
      depositFee:money(input.depositFee,'Frais de dépôt'),withdrawalFee:money(input.withdrawalFee,'Frais de retrait'),
      depositLimit:money(input.depositLimit,'Limite de dépôt'),withdrawalLimit:money(input.withdrawalLimit,'Limite de retrait'),tiers:[]};
    if(input.kind==='tiered'){
      if(currency!=='FCFA'||!Array.isArray(input.tiers)||!input.tiers.length||input.tiers.length>30)fail('Tranches FCFA requises (1 à 30).');
      out.tiers=input.tiers.map(t=>({min:money(t.min,'Minimum',false),max:money(t.max,'Maximum',false),rate:percent(t.rate)})).sort((a,b)=>a.min-b.min);
      for(let i=0;i<out.tiers.length;i++){
        const t=out.tiers[i];
        if(t.min<1||t.max<t.min||(i&&t.min!==out.tiers[i-1].max+1))fail('Les tranches doivent être continues, sans trou ni chevauchement.');
      }
    }
    if(input.kind==='fixed'&&out.depositFee===null&&out.withdrawalFee===null&&out.commissionFixed===null)
      fail('Renseignez au moins un frais fixe (zéro est accepté).');
    if(out.depositLimit===0||out.withdrawalLimit===0)fail('Une limite doit être positive ou laissée vide.');
    return out;
  }
  function quote(service,amount,operation='transfer'){
    if(!service.enabled)fail('Ce service est désactivé.');
    if(!['transfer','deposit','withdrawal'].includes(operation))fail('Opération invalide.');
    if(!['number','string'].includes(typeof amount))fail('Saisissez un montant positif valide.');
    const text=String(amount);
    if(!/^\d{1,10}(?:\.\d{1,6})?$/.test(text)||Number(text)<=0||Number(text)>MAX)fail('Saisissez un montant positif valide.');
    if(service.currency==='FCFA'&&!/^\d+$/.test(text))fail('Le montant FCFA doit être entier.');
    if(service.currency!=='FCFA'&&service.exchangeRate===null)fail('Tarif à confirmer : taux de change non renseigné.');
    const base=Math.round(Number(text)*(service.currency==='FCFA'?1:service.exchangeRate));
    if(!Number.isSafeInteger(base)||base<1||base>MAX)fail('Montant converti hors des limites autorisées.');
    const limit=operation==='withdrawal'?service.withdrawalLimit:operation==='deposit'?service.depositLimit:null;
    if(limit!==null&&base>limit)fail('Limite de '+limit.toLocaleString('fr-FR')+' FCFA dépassée.');
    let fee,rate=null;
    if(operation==='deposit'||operation==='withdrawal'){
      fee=operation==='deposit'?service.depositFee:service.withdrawalFee;
      if(fee===null)fail('Tarif à confirmer pour cette opération.');
    }else if(service.kind==='tiered'){
      const tier=service.tiers.find(t=>base>=t.min&&base<=t.max);
      if(!tier)fail('Montant hors des tranches publiées.');
      rate=tier.rate;
      fee=Math.round(base*Math.round(rate*100)/10000);
    }else{
      if(service.commissionRate===null&&service.commissionFixed===null)fail('Tarif à confirmer.');
      rate=service.commissionRate;
      fee=Math.round(base*Math.round((rate||0)*100)/10000)+(service.commissionFixed||0);
    }
    return {amount:Number(text),currency:service.currency,amountFcfa:base,operation,rate,fee,total:base+fee,
      rounding:'Commissions et conversion arrondies au franc FCFA le plus proche.'};
  }
  return {validate,quote,MAX};
});
