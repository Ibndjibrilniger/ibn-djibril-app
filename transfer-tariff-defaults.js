'use strict';
const {validate}=require('./public/transfer-tariff-rules');
const tiers=[{min:1000,max:200000,rate:3},{min:200001,max:1000000,rate:2},{min:1000001,max:3000000,rate:1.5}];
const entries=[
  ['mynita','MyNITA','tiered'],['amanata','Amanata','tiered'],['wave','Wave','fixed'],
  ['usdt-binance','USDT / Binance','variable','USDT'],['pos-nigeria','POS Nigeria (Naira vers FCFA)','variable','NGN'],
  ['ria','Ria Money Transfer','variable'],['western-union','Western Union','variable'],['moneygram','MoneyGram','variable'],
  ['moneyfusion','MoneyFusion','variable'],['nita-international','NITA (international)','variable'],
  ['airtel-money','Airtel Money','variable'],['moov-flooz','Moov Flooz','variable'],['orange-money','Orange Money','variable'],
  ['coris-money','Coris Money','variable'],['zamani-cash','Zamani Cash','variable']
];
module.exports=entries.map(([id,name,kind,currency='FCFA'])=>({id,...validate({
  name,kind,currency,enabled:true,tiers:kind==='tiered'?tiers:[],
  depositFee:id==='wave'?0:null,withdrawalFee:id==='wave'?0:null,withdrawalLimit:id==='wave'?25000:null,
  conditions:id==='wave'?'Dépôt et retrait sans frais. Retrait proposé dans la limite indiquée.':
    kind==='variable'?'Tarifs variables selon le marché, le partenaire et le montant. Confirmation requise avant toute opération.':
    'Commission appliquée au montant total de l’opération selon la tranche. Hors tranches : nous contacter.'
})}));
