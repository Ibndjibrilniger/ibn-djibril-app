(() => {
  "use strict";
  const width = 1800;
  const pad = 92;
  const content = width - pad * 2;
  const serviceLogos = {
    mynita:"nita", amanata:"amana", wave:"wave", "usdt-binance":"binance",
    ria:"ria", moneygram:"moneygram", moneyfusion:"moneyfusion",
    "nita-international":"nita", "airtel-money":"airtel", "moov-flooz":"moov-niger",
    "orange-money":"orange", "coris-money":"coris", "zamani-cash":"zamani"
  };
  const formatted = value => Number(value).toLocaleString("fr-FR");
  const displayDate = value => value ? new Date(value).toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"}) : "Non précisée";
  const font = (weight,size) => `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  function roundedRect(ctx,x,y,w,h,radius) {
    const r=Math.min(radius,w/2,h/2);
    ctx.beginPath();
    if(typeof ctx.roundRect==="function"){ctx.roundRect(x,y,w,h,r);return}
    ctx.moveTo(x+r,y);ctx.lineTo(x+w-r,y);ctx.quadraticCurveTo(x+w,y,x+w,y+r);
    ctx.lineTo(x+w,y+h-r);ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    ctx.lineTo(x+r,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-r);
    ctx.lineTo(x,y+r);ctx.quadraticCurveTo(x,y,x+r,y);ctx.closePath();
  }

  function wrap(ctx,text,maxWidth,face) {
    ctx.font=face;
    const words=String(text??"").trim().split(/\s+/).filter(Boolean);
    const result=[];
    let line="";
    for(const word of words){
      let candidate=line?`${line} ${word}`:word;
      if(line&&ctx.measureText(candidate).width>maxWidth){result.push(line);line=word}
      else line=candidate;
      if(ctx.measureText(line).width>maxWidth){
        let part="";
        for(const char of line){
          if(part&&ctx.measureText(part+char).width>maxWidth){result.push(part);part=char}
          else part+=char;
        }
        line=part;
      }
    }
    if(line)result.push(line);
    return result.length?result:[""];
  }
  function loadImage(url,timeout=6000) {
    return new Promise(resolve=>{
      const image=new Image();
      let settled=false;
      const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);resolve(value)};
      const timer=setTimeout(()=>finish(null),timeout);
      image.onload=()=>finish(image);
      image.onerror=()=>finish(null);
      image.src=url;
      if(image.complete&&image.naturalWidth)finish(image);
    });
  }
  function wrapBlock(ctx,text,face,maxWidth,lineHeight,color) {
    return {lines:wrap(ctx,text,maxWidth,face),face,lineHeight,color};
  }
  function drawBlock(ctx,block,x,y) {
    ctx.font=block.face;ctx.fillStyle=block.color;
    block.lines.forEach((line,index)=>ctx.fillText(line,x,y+index*block.lineHeight));
    return y+block.lines.length*block.lineHeight;
  }
  function serviceInfo(service) {
    const details=[];
    if(service.commissionRate!=null)details.push(["Commission",`${formatted(service.commissionRate)} %`]);
    if(service.commissionFixed!=null)details.push(["Frais fixes",`${formatted(service.commissionFixed)} FCFA`]);
    if(service.depositFee!=null)details.push(["Dépôt",`${formatted(service.depositFee)} FCFA`]);
    if(service.withdrawalFee!=null)details.push(["Retrait",`${formatted(service.withdrawalFee)} FCFA`]);
    if(service.depositLimit!=null)details.push(["Limite de dépôt",`${formatted(service.depositLimit)} FCFA`]);
    if(service.withdrawalLimit!=null)details.push(["Limite de retrait",`${formatted(service.withdrawalLimit)} FCFA`]);
    if(service.currency&&service.currency!=="FCFA")
      details.push(["Taux de change",service.exchangeRate!=null?`${formatted(service.exchangeRate)} FCFA / ${service.currency}`:"À confirmer"]);
    if(service.kind==="variable"&&!details.length)details.push(["Tarif","Variable — à confirmer"]);
    return details;
  }
  function layoutService(ctx,service) {
    const inset=32, textX=pad+inset+112, right=width-pad-inset;
    const blocks=[];
    const title=wrapBlock(ctx,service.name,font(800,34),right-textX,43,"#173f70");
    blocks.push({kind:"title",block:title});
    const sub=wrapBlock(ctx,[service.currency,service.kind==="variable"?"Tarif variable":""].filter(Boolean).join(" · "),font(700,19),right-textX,26,"#5c6f80");
    if(sub.lines[0])blocks.push({kind:"sub",block:sub});
    const tiers=service.kind==="tiered"&&Array.isArray(service.tiers)?service.tiers:[];
    const details=serviceInfo(service).map(([label,value])=>({
      label,value,lines:wrap(ctx,value,(right-textX)*.58,font(800,19))
    }));
    const condition=service.conditions?wrapBlock(ctx,`Conditions : ${service.conditions}`,font(500,20),right-textX,29,"#485c6d"):null;
    const dates=[
      service.publishedAt?`Publié : ${displayDate(service.publishedAt)}`:"",
      service.updatedAt?`Mis à jour : ${displayDate(service.updatedAt)}`:"",
      service.effectiveAt?`En vigueur depuis : ${displayDate(service.effectiveAt)}`:""
    ].filter(Boolean).join("   ·   ");
    const dateBlock=dates?wrapBlock(ctx,dates,font(500,17),right-textX,24,"#70808d"):null;
    let height=inset*2;
    height+=title.lines.length*43+8;
    if(sub?.lines[0])height+=sub.lines.length*26+12;
    if(tiers.length)height+=24+44+tiers.length*47+14;
    if(details.length)height+=details.reduce((sum,row)=>sum+Math.max(37,row.lines.length*23+14),0)+14;
    if(condition)height+=12+condition.lines.length*29;
    if(dateBlock)height+=11+dateBlock.lines.length*24;
    return {service,tiers,details,condition,dateBlock,height,textX,right,title,sub};
  }
  function paintService(ctx,layout,index,logo) {
    const y=layout.y, x=pad, h=layout.height;
    ctx.fillStyle=index%2?"#f5f8fc":"#fffdf7";
    roundedRect(ctx,x,y,content,h,20);ctx.fill();
    ctx.fillStyle=index%2?"#1b5b9b":"#087747";ctx.fillRect(x,y+20,8,h-40);
    const markX=x+32, markY=y+32, markSize=82;
    ctx.fillStyle="#edf3f7";roundedRect(ctx,markX,markY,markSize,markSize,15);ctx.fill();
    if(logo){
      const ratio=Math.min((markSize-12)/logo.naturalWidth,(markSize-12)/logo.naturalHeight);
      const iw=logo.naturalWidth*ratio,ih=logo.naturalHeight*ratio;
      ctx.drawImage(logo,markX+(markSize-iw)/2,markY+(markSize-ih)/2,iw,ih);
    } else {
      const initials=String(layout.service.name||"?").trim().split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase();
      ctx.font=font(800,27);ctx.fillStyle="#1b5b9b";ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.fillText(initials,markX+markSize/2,markY+markSize/2);ctx.textAlign="left";ctx.textBaseline="alphabetic";
    }
    let ty=y+48;
    ty=drawBlock(ctx,{...layout.title,color:"#173f70"},layout.textX,ty);
    ty+=8;
    if(layout.sub?.lines[0]){ty=drawBlock(ctx,layout.sub,layout.textX,ty);ty+=12}
    if(layout.tiers.length){
      const col=[layout.textX,layout.textX+(layout.right-layout.textX)*.38,layout.textX+(layout.right-layout.textX)*.72];
      const widths=[col[1]-col[0],col[2]-col[1],layout.right-col[2]];
      const tableY=ty+2;
      ctx.fillStyle="#e8eff6";roundedRect(ctx,layout.textX,tableY,layout.right-layout.textX,44,8);ctx.fill();
      ["Montant minimum","Montant maximum","Commission"].forEach((label,i)=>{
        ctx.font=font(800,18);ctx.fillStyle="#274f72";ctx.fillText(label,col[i]+12,tableY+28);
      });
      ty=tableY+58;
      layout.tiers.forEach((tier,row)=>{
        if(row%2===0){ctx.fillStyle="rgba(233,240,246,.55)";ctx.fillRect(layout.textX,ty-29,layout.right-layout.textX,39)}
        const values=[`${formatted(tier.min)} FCFA`,`${formatted(tier.max)} FCFA`,`${formatted(tier.rate)} %`];
        values.forEach((value,i)=>{
          ctx.font=font(i===2?800:600,20);ctx.fillStyle=i===2?"#087747":"#233c52";
          ctx.fillText(value,col[i]+12,ty);
        });
        ty+=47;
      });
      ty+=3;
    }
    layout.details.forEach(row=>{
      const rowHeight=Math.max(37,row.lines.length*23+14);
      ctx.fillStyle="#fff";roundedRect(ctx,layout.textX,ty-24,layout.right-layout.textX,rowHeight-4,7);ctx.fill();
      ctx.font=font(700,18);ctx.fillStyle="#596d7d";ctx.fillText(row.label,layout.textX+13,ty);
      ctx.font=font(800,19);ctx.fillStyle="#173f70";
      row.lines.forEach((line,i)=>ctx.fillText(line,layout.textX+(layout.right-layout.textX)*.4,ty+i*23));
      ty+=rowHeight;
    });
    if(layout.condition){ty+=12;ty=drawBlock(ctx,layout.condition,layout.textX,ty)}
    if(layout.dateBlock){ty+=11;drawBlock(ctx,layout.dateBlock,layout.textX,ty)}
  }
  async function render(data) {
    if(!data||!Array.isArray(data.services))throw new Error("Les tarifs publiés sont absents ou invalides.");
    if(!data.services.length)throw new Error("Aucun tarif publié : aucune affiche ne peut être produite.");
    const company=data.company||{};
    const companyLogo=await loadImage(company.logo||"/icons/logo.png");
    if(!companyLogo)throw new Error("Le logo officiel de l’entreprise n’a pas pu être chargé.");
    const serviceImages=await Promise.all(data.services.map(service=>{
      const asset=serviceLogos[service.id];
      return asset?loadImage(`/media/services/${asset}.webp`,3500):Promise.resolve(null);
    }));
    const scratch=document.createElement("canvas");
    scratch.width=width;scratch.height=10;
    const measure=scratch.getContext("2d");
    if(!measure)throw new Error("Le navigateur ne peut pas préparer l’affiche.");
    const title=wrap(measure,company.name||"Ibn Djibril Niger Tech",width-420,font(800,31));
    const titleHeight=title.length*42;
    const layouts=data.services.map(service=>layoutService(measure,service));
    const phoneLines=(company.phones||[]).map(phone=>`Téléphone : ${phone}`);
    const contactLines=[...phoneLines,...(company.website?[company.website]:[]),...(company.taxId?[`NIF : ${company.taxId}`]:[])];
    const contactBlocks=contactLines.map(line=>wrapBlock(measure,line,font(600,21),content-50,30,"#314b60"));
    const notice=wrapBlock(measure,"Les tarifs peuvent évoluer. Confirmez le montant final auprès de l’équipe avant toute opération.",font(500,18),content,27,"#657583");
    const headerH=Math.max(390,330+titleHeight);
    let y=headerH+36;
    layouts.forEach(layout=>{layout.y=y;y+=layout.height+18});
    const footerHeight=88+contactBlocks.reduce((sum,block)=>sum+block.lines.length*block.lineHeight+10,0)+notice.lines.length*notice.lineHeight+35;
    const height=Math.ceil(y+footerHeight);
    if(height>16000)throw new Error("L’affiche est trop longue pour être exportée par ce navigateur.");
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d");
    if(!ctx)throw new Error("Le navigateur ne peut pas dessiner l’affiche.");
    ctx.fillStyle="#fffefa";ctx.fillRect(0,0,width,height);
    ctx.fillStyle="#087747";ctx.fillRect(0,0,width,22);
    ctx.fillStyle="#f2c33c";ctx.fillRect(0,22,width,12);
    ctx.fillStyle="#1b5b9b";ctx.fillRect(0,34,width,8);
    ctx.fillStyle="#f4f7f6";ctx.fillRect(0,42,width,headerH-42);
    const logoSize=150;ctx.drawImage(companyLogo,pad,75,logoSize,logoSize);
    const headingX=pad+190;
    ctx.font=font(800,31);ctx.fillStyle="#087747";
    title.forEach((line,i)=>ctx.fillText(line,headingX,101+i*42));
    ctx.font=font(900,49);ctx.fillStyle="#173f70";
    ctx.fillText("TARIFS ET COMMISSIONS",headingX,101+titleHeight+54);
    ctx.font=font(700,28);ctx.fillStyle="#273e51";
    ctx.fillText("DES TRANSFERTS",headingX,101+titleHeight+99);
    ctx.font=font(500,21);ctx.fillStyle="#526779";
    ctx.fillText("Informations publiées · frais avant opération",headingX,101+titleHeight+143);
    ctx.font=font(700,18);ctx.fillStyle="#526779";
    ctx.fillText(`Affiche générée le ${displayDate(data.fetchedAt)}`,headingX,101+titleHeight+180);
    layouts.forEach((layout,index)=>paintService(ctx,layout,index,serviceImages[index]));
    let fy=y+12;
    ctx.fillStyle="#087747";ctx.fillRect(pad,fy,content,3);fy+=39;
    ctx.fillStyle="#e77d25";ctx.fillRect(pad,fy,128,7);fy+=38;
    ctx.font=font(900,24);ctx.fillStyle="#173f70";ctx.fillText("CONTACT PROFESSIONNEL",pad,fy);fy+=39;
    contactBlocks.forEach(block=>{fy=drawBlock(ctx,block,pad,fy);fy+=10});
    fy+=8;drawBlock(ctx,notice,pad,fy);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("L’export PNG a dépassé le délai. Réessayez.")),12000);
      canvas.toBlob(blob=>{
        clearTimeout(timer);
        if(blob)resolve(blob);else reject(new Error("Le navigateur n’a pas pu créer le fichier PNG."));
      },"image/png");
    });
  }
  window.IbnTransferPosterRenderer={render};
})();
