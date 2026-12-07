(() => {
  "use strict";
  const $=s=>document.querySelector(s);
  const fmt=v=>Number(v).toLocaleString("fr-FR");
  const date=v=>v?new Date(v).toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"}):"Non précisée";
  const wrap=(ctx,text,x,y,maxWidth,lineHeight,font,maxLines=Infinity)=>{
    ctx.font=font;const words=String(text||"").split(/\s+/);let line="",lines=[];
    for(const word of words){const test=line?`${line} ${word}`:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word}else line=test}
    if(line)lines.push(line);
    lines.slice(0,maxLines).forEach((row,i)=>ctx.fillText(row,x,y+i*lineHeight));
    return lines.length*lineHeight;
  };
  const lineCount=(ctx,text,maxWidth,font)=>{
    ctx.font=font;const words=String(text||"").split(/\s+/);let line="",count=0;
    for(const word of words){const next=line?`${line} ${word}`:word;if(ctx.measureText(next).width>maxWidth&&line){count++;line=word}else line=next}
    return count+(line?1:0);
  };
  function details(service){
    const out=[];
    if(service.kind==="tiered"&&service.tiers?.length)service.tiers.forEach(t=>out.push(`${fmt(t.min)} à ${fmt(t.max)} FCFA : ${t.rate}%`));
    if(service.commissionRate!==null&&service.commissionRate!==undefined)out.push(`Commission : ${service.commissionRate}%`);
    if(service.commissionFixed!==null&&service.commissionFixed!==undefined)out.push(`Frais fixes : ${fmt(service.commissionFixed)} FCFA`);
    if(service.depositFee!==null&&service.depositFee!==undefined)out.push(`Dépôt : ${fmt(service.depositFee)} FCFA`);
    if(service.withdrawalFee!==null&&service.withdrawalFee!==undefined)out.push(`Retrait : ${fmt(service.withdrawalFee)} FCFA`);
    if(service.depositLimit!==null&&service.depositLimit!==undefined)out.push(`Limite de dépôt : ${fmt(service.depositLimit)} FCFA`);
    if(service.withdrawalLimit!==null&&service.withdrawalLimit!==undefined)out.push(`Limite de retrait : ${fmt(service.withdrawalLimit)} FCFA`);
    if(service.currency!=="FCFA")out.push(`Taux manuel : ${service.exchangeRate===null?"à confirmer":`${service.exchangeRate} FCFA pour 1 ${service.currency}`}`);
    return out.length?out:["Tarif à confirmer avant opération."];
  }
  async function generate(){
    const message=$("#tt-poster-message"),output=$("#tt-poster-output"),button=$("#tt-generate-poster");
    button.disabled=true;message.textContent="Lecture des tarifs publics actuellement publiés…";output.replaceChildren();
    try{
      const response=await fetch("/api/transfer-tariffs",{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||"Impossible de charger les tarifs publiés.");
      if(!data.services?.length)throw new Error("Aucun tarif publié : aucune affiche ne peut être générée.");
      const company=data.company||{},logo=new Image();logo.src=company.logo||"/icons/logo.png";logo.crossOrigin="same-origin";
      await new Promise((resolve,reject)=>{logo.onload=resolve;logo.onerror=()=>reject(new Error("Le logo officiel n’a pas pu être chargé."));if(logo.complete&&logo.naturalWidth)resolve()});
      const width=1800,scale=1,pad=92,content=width-2*pad;
      const scratch=document.createElement("canvas").getContext("2d");
      let height=445+300;
      data.services.forEach(s=>{
        const nameLines=lineCount(scratch,s.name,content-55,"800 30px Arial");
        const detailLines=details(s).reduce((sum,line)=>sum+lineCount(scratch,line,content-75,"600 24px Arial"),0);
        const conditionLines=s.conditions?lineCount(scratch,`Conditions : ${s.conditions}`,content-75,"500 20px Arial"):0;
        height+=nameLines*40+detailLines*43+conditionLines*34+46+14;
      });
      const canvas=document.createElement("canvas");canvas.width=width*scale;canvas.height=Math.ceil(height*scale);
      const ctx=canvas.getContext("2d");ctx.scale(scale,scale);
      ctx.fillStyle="#fffefa";ctx.fillRect(0,0,width,height);
      ctx.fillStyle="#07553a";ctx.fillRect(0,0,width,22);ctx.fillStyle="#f4c542";ctx.fillRect(0,22,width,12);ctx.fillStyle="#174f91";ctx.fillRect(0,34,width,8);
      ctx.fillStyle="#f2f7f2";ctx.fillRect(0,42,width,370);
      ctx.drawImage(logo,pad,78,142,142);
      ctx.fillStyle="#07553a";ctx.font="800 23px Arial";ctx.fillText(company.name||"Ibn Djibril Niger Tech",pad+170,111);
      ctx.fillStyle="#163a2d";ctx.font="800 48px Arial";ctx.fillText("TARIFS DES TRANSFERTS",pad+170,174);
      ctx.fillStyle="#52675b";ctx.font="500 23px Arial";ctx.fillText("Frais avant opération · informations publiées par notre établissement",pad+170,220);
      ctx.fillStyle="#174f91";ctx.font="700 20px Arial";ctx.fillText("Tarifs de notre établissement, à confirmer avant opération",pad+170,266);
      ctx.fillStyle="#53675d";ctx.font="600 17px Arial";ctx.fillText(`Affiche générée le ${date(data.fetchedAt)}`,pad+170,302);
      let y=445;
      data.services.forEach((service,index)=>{
        const nameHeight=wrap(ctx,service.name,pad,y,content-42,40,"800 30px Arial");
        const rows=details(service);
        const conditionsHeight=service.conditions?Math.max(34,Math.ceil(scratch.measureText(service.conditions).width/(content-50))*36):0;
        const boxHeight=nameHeight+rows.reduce((sum,row)=>sum+Math.max(40,Math.ceil(scratch.measureText(row).width/(content-50))*38),0)+conditionsHeight+46;
        ctx.fillStyle=index%2?"#f1f6f2":"#f7f9ef";ctx.fillRect(pad,y-30,content,boxHeight);
        ctx.fillStyle=index%2?"#174f91":"#087747";ctx.fillRect(pad,y-30,8,boxHeight);
        let yy=y;ctx.fillStyle="#163a2d";yy+=wrap(ctx,service.name,pad+28,yy,content-55,40,"800 30px Arial");
        ctx.fillStyle="#174f91";rows.forEach(row=>{yy+=wrap(ctx,row,pad+36,yy+2,content-75,38,"600 24px Arial")+5});
        if(service.conditions){ctx.fillStyle="#68776e";yy+=wrap(ctx,`Conditions : ${service.conditions}`,pad+36,yy+4,content-75,34,"500 20px Arial")+4}
        ctx.fillStyle="#8b958e";ctx.font="500 16px Arial";ctx.fillText(`En vigueur : ${date(service.effectiveAt)}  ·  Publié : ${date(service.publishedAt)}  ·  Mis à jour : ${date(service.updatedAt)}`,pad+36,yy+8);
        y+=boxHeight+14;
      });
      y+=20;ctx.fillStyle="#07553a";ctx.fillRect(pad,y,content,2);y+=35;
      ctx.fillStyle="#163a2d";ctx.font="700 22px Arial";ctx.fillText("CONTACT",pad,y);y+=38;
      ctx.fillStyle="#40574a";ctx.font="600 20px Arial";
      (company.phones||[]).forEach(phone=>{ctx.fillText(phone,pad,y);y+=31});
      if(company.website){ctx.fillText(company.website,pad,y);y+=31}
      if(company.taxId){ctx.fillText(`NIF : ${company.taxId}`,pad,y);y+=31}
      y+=20;ctx.fillStyle="#e77d25";ctx.fillRect(pad,y,120,7);ctx.fillStyle="#52675b";ctx.font="500 17px Arial";wrap(ctx,"Estimation indicative. Les frais peuvent évoluer. Confirmez le montant final avec l’équipe avant toute opération.",pad,y+38,content,28,"500 17px Arial");
      canvas.toBlob(blob=>{
        if(!blob){message.textContent="Le navigateur n’a pas pu produire l’image PNG.";button.disabled=false;return}
        const url=URL.createObjectURL(blob),file=new File([blob],"ibn-djibril-tarifs-transferts.png",{type:"image/png"});
        const preview=document.createElement("img");preview.src=url;preview.alt="Affiche PNG des tarifs publiés d’Ibn Djibril Niger Tech";
        const actions=document.createElement("div");actions.className="tt-poster-actions";
        const download=document.createElement("a");download.href=url;download.download="ibn-djibril-tarifs-transferts.png";download.textContent="Télécharger le PNG";download.className="tt-button";
        const share=document.createElement("button");share.type="button";share.textContent="Partager l’image";share.addEventListener("click",async()=>{
          try{if(navigator.canShare?.({files:[file]})&&navigator.share)await navigator.share({files:[file],title:"Tarifs des transferts — Ibn Djibril Niger Tech"});else{message.textContent="Le partage direct de fichier n’est pas disponible ici. Téléchargez le PNG puis joignez-le manuellement à votre publication."}}
          catch(e){if(e.name!=="AbortError")message.textContent="Partage indisponible. Téléchargez le PNG puis joignez-le manuellement."}
        });
        const manual=document.createElement("span");manual.textContent="WhatsApp et Facebook : téléchargez le PNG puis joignez-le manuellement.";
        actions.append(download,share);output.append(preview,actions,manual);
        message.textContent=`Affiche générée depuis ${data.services.length} tarif(s) publié(s), relus le ${date(data.fetchedAt)}.`;
        button.disabled=false;
      },"image/png");
    }catch(error){message.textContent=error.message||"La génération de l’affiche a échoué.";button.disabled=false}
  }
  window.IbnTransferPoster={generate};
})();
