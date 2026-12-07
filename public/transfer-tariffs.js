(() => {
  "use strict";
  const CACHE_KEY = "ibn.transferTariffs.public.v1";
  const CHANGE_KEY = "ibn.transferTariffs.changed";
  const API = "/api/transfer-tariffs";
  const QUOTE_API = "/api/transfer-tariffs/quote";
  const logos = {
    mynita:"nita", amanata:"amana", wave:"wave", "usdt-binance":"binance",
    ria:"ria", moneygram:"moneygram", moneyfusion:"moneyfusion",
    "nita-international":"nita", "airtel-money":"airtel", "moov-flooz":"moov-niger",
    "orange-money":"orange", "coris-money":"coris", "zamani-cash":"zamani"
  };
  const $ = (selector, root=document) => root.querySelector(selector);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[ch]);
  const fmt = value => Number(value).toLocaleString("fr-FR");
  const date = value => value ? new Date(value).toLocaleString("fr-FR", {dateStyle:"medium",timeStyle:"short"}) : "Non précisée";
  const storage = {
    get(){try{return JSON.parse(localStorage.getItem(CACHE_KEY) || "null")}catch(_){return null}},
    set(value){try{localStorage.setItem(CACHE_KEY,JSON.stringify(value))}catch(_){}}
  };
  let overlay = null;
  let request = null;
  let refreshQueued = false;
  let snapshot = null;
  let snapshotHash = "";
  let snapshotFresh = false;
  let refreshTimer = 0;
  let retryTimer = 0;
  let currentRoot = null;
  let panel = null;
  let sharing = false;

  function rateDescription(service) {
    if (service.kind === "tiered" && service.tiers?.length) return "Tarif par tranches";
    if (service.commissionRate != null || service.commissionFixed != null) {
      return [service.commissionRate != null ? `${fmt(service.commissionRate)} %` : "",
        service.commissionFixed != null ? `${fmt(service.commissionFixed)} FCFA fixe` : ""].filter(Boolean).join(" + ");
    }
    if (service.kind === "variable") return "Tarif variable — à confirmer";
    return "Tarif publié";
  }
  function cardDetails(service) {
    const lines = [];
    if (service.conditions) lines.push(service.conditions);
    if (service.depositFee != null) lines.push(`Dépôt : ${fmt(service.depositFee)} FCFA`);
    if (service.withdrawalFee != null) lines.push(`Retrait : ${fmt(service.withdrawalFee)} FCFA`);
    if (service.commissionFixed != null && service.kind !== "tiered") lines.push(`Frais fixes : ${fmt(service.commissionFixed)} FCFA`);
    if (service.depositLimit != null) lines.push(`Limite de dépôt : ${fmt(service.depositLimit)} FCFA`);
    if (service.withdrawalLimit != null) lines.push(`Limite de retrait : ${fmt(service.withdrawalLimit)} FCFA`);
    if (service.currency && service.currency !== "FCFA") lines.push(service.exchangeRate != null ? `Taux manuel : ${fmt(service.exchangeRate)} FCFA / ${service.currency}` : "Taux manuel : à confirmer");
    return lines.join("\n");
  }
  function renderCards(services) {
    const root = overlay?.querySelector(".ibn-tariff-grid");
    if (!root) return;
    root.innerHTML = services.length ? services.map(service => {
      const logo = logos[service.id];
      const terms = cardDetails(service);
      const numeric = service.currency === "FCFA" ? "1" : "any";
      return `<article class="ibn-tariff-card" data-tariff-id="${escape(service.id)}">
        <div class="ibn-tariff-card-top">
          ${logo ? `<img class="ibn-tariff-service-logo" src="/media/services/${logo}.webp" alt="" loading="lazy" width="40" height="40">` : `<span class="ibn-tariff-service-mark" aria-hidden="true">${escape(String(service.name || "?").trim().split(/\s+/).slice(0,2).map(word=>word[0]||"").join("").toUpperCase())}</span>`}
          <h4>${escape(service.name)}</h4><span class="ibn-tariff-currency">${escape(service.currency || "")}</span>
        </div>
        <div class="ibn-tariff-rate"><strong>${escape(rateDescription(service))}</strong></div>
        ${service.kind === "tiered" && service.tiers?.length ? `<div class="ibn-tier-summary" aria-label="Tranches de tarif">${service.tiers.map(t=>`<div><span>${fmt(t.min)}–${fmt(t.max)} FCFA</span><strong>${fmt(t.rate)} %</strong></div>`).join("")}</div>` : ""}
        ${terms ? `<p class="ibn-tariff-terms">${escape(terms)}</p>` : ""}
        <div class="ibn-tariff-quote">
          <label>Opération<select data-operation aria-label="Type d’opération"><option value="transfer">Transfert</option><option value="deposit">Dépôt</option><option value="withdrawal">Retrait</option></select></label>
          <label>Montant (${escape(service.currency || "")})<input data-amount inputmode="decimal" type="number" min="0" step="${numeric}" placeholder="Saisir un montant"></label>
          <div class="ibn-tariff-result" aria-live="polite">Saisissez un montant pour estimer les frais.</div>
        </div>
        <div class="ibn-tariff-meta">Publié : ${escape(date(service.publishedAt))}${service.updatedAt ? ` · Mis à jour : ${escape(date(service.updatedAt))}` : ""}${service.effectiveAt ? ` · En vigueur depuis : ${escape(date(service.effectiveAt))}` : ""}</div>
      </article>`;
    }).join("") : `<div class="ibn-tariff-empty">Aucun tarif publié pour le moment. Contactez l’équipe pour connaître les informations disponibles.</div>`;
    root.querySelectorAll(".ibn-tariff-card").forEach(card => bindQuote(card, services.find(s=>s.id===card.dataset.tariffId)));
    root.querySelectorAll(".ibn-tariff-service-logo").forEach(img=>img.addEventListener("error",()=>img.hidden=true,{once:true}));
  }
  function setStatus(text, kind="") {
    const el = overlay?.querySelector(".ibn-tariffs-status");
    if (el) { el.className="ibn-tariffs-status"+(kind ? " "+kind : ""); el.textContent=text; }
  }
  function bindQuote(card, service) {
    if (!service) return;
    const input=$("[data-amount]",card), operation=$("[data-operation]",card), result=$(".ibn-tariff-result",card);
    if (service.kind==="fixed" && service.depositFee!=null) operation.value="deposit";
    let timer=0, sequence=0, controller=null;
    const calculate=()=>{
      const run=++sequence;
      clearTimeout(timer);
      if(controller) controller.abort();
      result.className="ibn-tariff-result";
      if(input.value===""){result.textContent="Saisissez un montant pour estimer les frais.";return}
      const payload={serviceId:service.id,amount:input.value,operation:operation.value};
      let estimate;
      try { estimate=window.IbnTariffRules.quote(service,payload.amount,payload.operation); }
      catch(error){result.className="ibn-tariff-result is-error";result.textContent=error.message;return}
      if(!navigator.onLine){
        result.className="ibn-tariff-result is-pending";
        result.textContent=`Estimation hors ligne non validée : frais ${fmt(estimate.fee)} FCFA · total ${fmt(estimate.total)} FCFA. À confirmer avant opération.`;
        return;
      }
      result.className="ibn-tariff-result is-pending";
      result.textContent=`Estimation : frais ${fmt(estimate.fee)} FCFA · total ${fmt(estimate.total)} FCFA. Vérification serveur en cours…`;
      timer=setTimeout(async()=>{
        controller=new AbortController();
        const deadline=setTimeout(()=>controller.abort(),8000);
        try {
          const response=await fetch(QUOTE_API,{method:"POST",credentials:"same-origin",cache:"no-store",signal:controller.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
          const data=await response.json();
          if(run!==sequence)return;
          if(!response.ok||!data.ok)throw new Error(data.error||"Tarif non disponible. Réessayez.");
          result.className="ibn-tariff-result";
          result.textContent=`Frais ${fmt(data.fee)} FCFA · total ${fmt(data.total)} FCFA · montant converti ${fmt(data.amountFcfa)} FCFA. ${data.rounding||""}`;
        } catch(error) {
          if(run!==sequence)return;
          result.className="ibn-tariff-result is-error";
          result.textContent=error.name==="AbortError"?"Délai de vérification dépassé. Tarif non validé, réessayez.":error.message||"Impossible de vérifier ce tarif.";
        } finally {clearTimeout(deadline)}
      },350);
    };
    input.addEventListener("input",calculate);
    operation.addEventListener("change",calculate);
  }

  function ensurePanel(target) {
    overlay=target;
    const content=target.querySelector(".ibn-transfer-sheet-content");
    if(!content)return;
    panel=content.querySelector("#ibn-transfer-tariffs");
    if(panel){content.appendChild(panel);return}
    panel=document.createElement("section");
    panel.id="ibn-transfer-tariffs";
    panel.className="ibn-tariffs";
    panel.setAttribute("aria-labelledby","ibn-tariffs-title");
    panel.innerHTML=`<div class="ibn-tariffs-head"><div class="ibn-tariffs-brand"><img src="/icons/logo-display-v2.webp" alt="" width="48" height="48"><div><div class="ibn-tariffs-kicker">INFORMATIONS PUBLIÉES</div><h3 id="ibn-tariffs-title">Tarifs et commissions des transferts</h3></div></div><button type="button" class="ibn-tariffs-refresh">Actualiser</button></div>
      <div class="ibn-tariffs-status" role="status" aria-live="polite">Chargement des tarifs publiés…</div>
      <div class="ibn-tariff-grid" aria-live="polite"><div class="ibn-tariff-skeleton" aria-hidden="true"></div></div>
      <p class="ibn-tariffs-note">Les tarifs sont publiés par Ibn Djibril Niger Tech. Les estimations ne réalisent aucune transaction ; confirmez les frais avant toute opération.</p>
      <section class="ibn-tariff-poster-section" aria-labelledby="ibn-tariff-poster-heading">
        <div class="ibn-tariff-poster-heading"><div><span class="ibn-tariffs-kicker">AVIS À PARTAGER</span><h4 id="ibn-tariff-poster-heading">Affiche des tarifs publiés</h4><p>Actualisation automatique toutes les 30 secondes lorsque cette fenêtre est active.</p></div><span class="ibn-tariff-live-mark">PUBLICATION</span></div>
        <div id="ibn-tariff-poster" class="ibn-tariff-poster" aria-live="polite"><div class="ibn-tariff-poster-loading" role="status">Préparation de l’affiche…</div></div>
        <div class="ibn-tariff-poster-actions" aria-label="Actions de l’affiche">
          <button type="button" id="ibn-tariff-download" disabled>Télécharger le PNG</button>
          <button type="button" id="ibn-tariff-save" disabled>Enregistrer sur l’appareil</button>
          <button type="button" id="ibn-tariff-share-whatsapp" disabled>Partager sur WhatsApp</button>
          <button type="button" id="ibn-tariff-share-facebook" disabled>Partager sur Facebook</button>
        </div>
        <p id="ibn-tariff-share-status" class="ibn-tariff-share-status" role="status" aria-live="polite"></p>
        <p class="ibn-tariff-share-hint">Si le téléphone ne propose pas le partage de fichier, le PNG est téléchargé pour être joint manuellement. Aucun partage automatique n’est envoyé à votre place.</p>
      </section>`;
    content.appendChild(panel);
    // The published notice is the main lower section; retain every calculator
    // in an accessible disclosure rather than duplicating fifteen tall lists.
    const grid=$(".ibn-tariff-grid",panel), note=$(".ibn-tariffs-note",panel);
    const calculators=document.createElement("details");
    calculators.id="ibn-tariff-calculators";
    calculators.innerHTML="<summary>Calculer les frais d’une opération</summary>";
    calculators.append(grid,note);
    panel.append(calculators);
    const posterSection=$(".ibn-tariff-poster-section",panel);
    posterSection.insertBefore($(".ibn-tariff-poster-actions",panel),$("#ibn-tariff-poster",panel));
    $(".ibn-tariffs-refresh",panel).addEventListener("click",()=>refresh(true));
    $("#ibn-tariff-download",panel).addEventListener("click",()=>produceFile("download"));
    $("#ibn-tariff-save",panel).addEventListener("click",()=>produceFile("save"));
    $("#ibn-tariff-share-whatsapp",panel).addEventListener("click",()=>produceFile("whatsapp"));
    $("#ibn-tariff-share-facebook",panel).addEventListener("click",()=>produceFile("facebook"));
  }
  function setPosterStatus(message, kind="") {
    const node=$("#ibn-tariff-share-status",panel);
    if(node){node.textContent=message;node.className="ibn-tariff-share-status"+(kind?" "+kind:"")}
  }
  function renderPoster(data, fresh) {
    const root=$("#ibn-tariff-poster",panel);
    if(!root)return;
    currentRoot=root;
    if(!data?.services?.length){
      root.innerHTML=`<div class="ibn-poster-empty">Aucun tarif publié à afficher pour le moment.</div>`;
      setPosterButtons(false);return;
    }
    const company=data.company||{};
    const rows=data.services.map(service=>{
      const logo=logos[service.id];
      const mark=String(service.name||"?").trim().split(/\s+/).slice(0,2).map(word=>word[0]||"").join("").toUpperCase();
      const tierRows=service.kind==="tiered"&&service.tiers?.length
        ? `<div class="ibn-poster-tier-table-wrap"><table class="ibn-poster-tier-table"><thead><tr><th scope="col">Montant minimum</th><th scope="col">Montant maximum</th><th scope="col">Commission</th></tr></thead><tbody>${service.tiers.map(t=>`<tr><td>${fmt(t.min)} FCFA</td><td>${fmt(t.max)} FCFA</td><td><strong>${fmt(t.rate)} %</strong></td></tr>`).join("")}</tbody></table></div>` : "";
      const items=[];
      if(service.commissionRate!=null)items.push(["Commission",`${fmt(service.commissionRate)} %`]);
      if(service.commissionFixed!=null)items.push(["Frais fixes",`${fmt(service.commissionFixed)} FCFA`]);
      if(service.depositFee!=null)items.push(["Dépôt",`${fmt(service.depositFee)} FCFA`]);
      if(service.withdrawalFee!=null)items.push(["Retrait",`${fmt(service.withdrawalFee)} FCFA`]);
      if(service.depositLimit!=null)items.push(["Limite de dépôt",`${fmt(service.depositLimit)} FCFA`]);
      if(service.withdrawalLimit!=null)items.push(["Limite de retrait",`${fmt(service.withdrawalLimit)} FCFA`]);
      if(service.currency&&service.currency!=="FCFA")items.push(["Taux de change",service.exchangeRate!=null?`${fmt(service.exchangeRate)} FCFA / ${escape(service.currency)}`:"À confirmer"]);
      if(service.kind==="variable"&&!items.length)items.push(["Tarif","Variable — à confirmer"]);
      const detailTable=items.length?`<dl class="ibn-poster-details">${items.map(([label,value])=>`<div><dt>${escape(label)}</dt><dd>${value}</dd></div>`).join("")}</dl>`:"";
      const dates=[service.publishedAt?`Publié le ${escape(date(service.publishedAt))}`:"",service.updatedAt?`Mis à jour le ${escape(date(service.updatedAt))}`:"",service.effectiveAt?`En vigueur depuis le ${escape(date(service.effectiveAt))}`:""].filter(Boolean).join(" · ");
      return `<article class="ibn-poster-service">
        <div class="ibn-poster-service-title"><span class="ibn-poster-mark">${logo?`<img src="/media/services/${logo}.webp" alt="Logo ${escape(service.name)}" loading="lazy">`:`<span aria-label="${escape(service.name)}">${escape(mark)}</span>`}</span><div><h5>${escape(service.name)}</h5><p>${escape(service.currency||"")}${service.kind==="variable"?" · Tarif variable":""}</p></div></div>
        ${tierRows}${detailTable}
        ${service.conditions?`<p class="ibn-poster-conditions"><strong>Conditions</strong><span>${escape(service.conditions)}</span></p>`:""}
        ${dates?`<p class="ibn-poster-dates">${dates}</p>`:""}
      </article>`;
    }).join("");
    root.innerHTML=`<header class="ibn-poster-brand">
      <img src="${escape(company.logo||"/icons/logo.png")}" alt="Logo officiel Ibn Djibril Niger Tech" class="ibn-poster-company-logo">
      <div><p class="ibn-poster-eyebrow">INFORMATIONS TARIFAIRES · NIGER</p><h4>${escape(company.name||"Ibn Djibril Niger Tech")}</h4><p class="ibn-poster-title">Tarifs et commissions des transferts</p></div>
    </header>
    <div class="ibn-poster-intro"><span>FRAIS AVANT OPÉRATION</span><p>Consultez les informations publiées pour chaque service.</p><time class="ibn-poster-fetched-at">Affiche actualisée : ${escape(date(data.fetchedAt))}</time></div>
    <div class="ibn-poster-services">${rows}</div>
    <footer class="ibn-poster-footer"><div><strong>Contact professionnel</strong>${(company.phones||[]).map(phone=>`<a href="tel:${escape(phone.replace(/[^\d+]/g,""))}">${escape(phone)}</a>`).join("")}${company.website?`<a href="${escape(company.website)}" target="_blank" rel="noopener noreferrer">${escape(company.website)}</a>`:""}${company.taxId?`<span>NIF : ${escape(company.taxId)}</span>`:""}</div><p>Les tarifs peuvent évoluer. Confirmez le montant final auprès de l’équipe avant toute opération.</p></footer>`;
    root.querySelectorAll(".ibn-poster-mark img,.ibn-poster-company-logo").forEach(img=>img.addEventListener("error",()=>{if(img.classList.contains("ibn-poster-company-logo"))img.hidden=true;else img.replaceWith(document.createTextNode(img.alt.replace(/^Logo /,"")));},{once:true}));
    setPosterButtons(fresh&&navigator.onLine);
    setPosterStatus(fresh?"Affiche issue des tarifs publics vérifiés à l’instant.":"Copie enregistrée hors connexion : partage désactivé jusqu’à une vérification en ligne.",fresh?"":"is-stale");
  }
  function setPosterButtons(enabled) {
    panel?.querySelectorAll("#ibn-tariff-download,#ibn-tariff-save,#ibn-tariff-share-whatsapp,#ibn-tariff-share-facebook").forEach(button=>button.disabled=!enabled);
  }
  function contentHash(data) {
    return JSON.stringify({services:data.services,company:data.company,updatedAt:data.updatedAt});
  }
  async function fetchPublished() {
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    try {
      const response=await fetch(API,{credentials:"same-origin",cache:"no-store",signal:controller.signal,headers:{Accept:"application/json"}});
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||"Tarifs indisponibles.");
      return data;
    } finally {clearTimeout(timeout)}
  }
  async function refresh(manual=false,retries=0) {
    if(request){if(manual)refreshQueued=true;return request}
    if(!overlay?.classList.contains("is-open"))return;
    const refreshButton=$(".ibn-tariffs-refresh",panel);
    if(refreshButton){refreshButton.disabled=true;refreshButton.textContent="Actualisation…"}
    setStatus("Récupération des tarifs actuellement publiés…");
    request=(async()=>{
      try {
        const data=await fetchPublished();
        if(!overlay?.classList.contains("is-open"))return;
        const hash=contentHash(data);
        snapshotFresh=true;
        snapshot=data;
        if(hash!==snapshotHash){
          snapshotHash=hash;
          renderCards(data.services||[]);
          renderPoster(data,true);
        } else {
          setPosterButtons(navigator.onLine&&!!data.services?.length);
          const fetchedAt=$(".ibn-poster-fetched-at",panel);
          if(fetchedAt)fetchedAt.textContent=`Affiche actualisée : ${date(data.fetchedAt)}`;
          setPosterStatus("Affiche issue des tarifs publics vérifiés à l’instant.");
        }
        storage.set({services:data.services,company:data.company,fetchedAt:data.fetchedAt,updatedAt:data.updatedAt});
        setStatus(`Tarifs vérifiés · ${data.services?.length||0} service(s) publié(s) · ${date(data.fetchedAt)}.`);
      } catch(error) {
        snapshotFresh=false;
        setPosterButtons(false);
        if(snapshot) renderPoster(snapshot,false);
        else {
          const cached=storage.get();
          if(cached&&Array.isArray(cached.services)){
            snapshot={...cached};
            renderCards(cached.services);
            renderPoster(cached,false);
          } else {
            renderCards([]);
            $("#ibn-tariff-poster",panel).innerHTML=`<div class="ibn-poster-empty">L’affiche sera disponible après la connexion aux tarifs publiés.</div>`;
          }
        }
        const cached=storage.get();
        if(cached&&Array.isArray(cached.services)){
          setStatus(`Hors connexion : copie enregistrée le ${date(cached.fetchedAt)}. Elle peut être ancienne ou retirée ; le partage est désactivé.`, "is-stale");
        } else setStatus(error?.name==="AbortError"?"La vérification a dépassé le délai. Réessayez.":"Impossible de charger les tarifs publiés. Vérifiez la connexion et réessayez.", "is-error");
        if(navigator.onLine) setPosterStatus("Vérification impossible : aucun partage ne sera effectué avec cette copie.", "is-stale");
        if(navigator.onLine&&retries<1){
          clearTimeout(retryTimer);
          retryTimer=setTimeout(()=>{if(overlay?.classList.contains("is-open"))refresh(false,retries+1)},750);
        }
      } finally {
        if(refreshButton){refreshButton.disabled=false;refreshButton.textContent="Actualiser"}
      }
    })().finally(()=>{
      request=null;
      if(refreshQueued){
        refreshQueued=false;
        setTimeout(()=>{if(overlay?.classList.contains("is-open"))refresh(true)},0);
      }
    });
    return request;
  }
  function buildPosterBlob(data) {
    if(!window.IbnTransferPosterRenderer?.render)throw new Error("Le moteur d’affiche n’est pas disponible. Actualisez la page.");
    return window.IbnTransferPosterRenderer.render(data);
  }
  function downloadBlob(blob){
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="ibn-djibril-tarifs-transferts.png";link.rel="noopener";
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  async function produceFile(action) {
    if(sharing)return;
    sharing=true;
    setPosterButtons(false);
    setPosterStatus("Vérification des tarifs publiés avant préparation du fichier…");
    try {
      if(!navigator.onLine)throw new Error("Connexion requise : l’affiche ne peut être partagée qu’après vérification des tarifs en ligne.");
      const fresh=await fetchPublished();
      const hash=contentHash(fresh);
      snapshot=fresh;snapshotFresh=true;
      if(hash!==snapshotHash){
        snapshotHash=hash;
        renderCards(fresh.services||[]);
        renderPoster(fresh,true);
      }else{
        const fetchedAt=$(".ibn-poster-fetched-at",panel);
        if(fetchedAt)fetchedAt.textContent=`Affiche actualisée : ${date(fresh.fetchedAt)}`;
      }
      if(!fresh.services?.length)throw new Error("Aucun tarif actuellement publié : aucun fichier ne peut être préparé.");
      const blob=await buildPosterBlob(fresh);
      const filename="ibn-djibril-tarifs-transferts.png";
      if(action==="download"||action==="save"){
        const url=URL.createObjectURL(blob);
        const link=document.createElement("a");
        link.href=url;link.download=filename;link.rel="noopener";
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
        setPosterStatus(action==="save"?"Téléchargement lancé. Selon votre téléphone, choisissez « Enregistrer » dans le sélecteur de fichiers.":"Téléchargement du PNG lancé. Vous pouvez ensuite l’enregistrer ou le joindre à un message.");
        return;
      }
      const destination=action==="whatsapp"?"WhatsApp":"Facebook";
      const file=typeof File==="function"?new File([blob],filename,{type:"image/png"}):null;
      if(file&&navigator.share&&navigator.canShare?.({files:[file]})){
        try {
          await navigator.share({files:[file],title:"Tarifs des transferts — Ibn Djibril Niger Tech",text:"Tarifs publiés par Ibn Djibril Niger Tech"});
          setPosterStatus(`Le PNG a été remis au sélecteur de partage. L’envoi dépend de l’application choisie ; aucun envoi automatique vers ${destination} n’est effectué.`);
        } catch(error) {
          if(error?.name==="AbortError")setPosterStatus("Partage annulé. Aucun fichier n’a été envoyé.");
          else{
            downloadBlob(blob);
            setPosterStatus(`Le partage direct n’a pas abouti. Le PNG a été téléchargé : joignez-le manuellement dans ${destination}.`,"is-stale");
          }
        }
      } else {
        const url=URL.createObjectURL(blob);
        const link=document.createElement("a");link.href=url;link.download=filename;link.rel="noopener";
        document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
        setPosterStatus(`Le navigateur ne propose pas le partage direct de fichier vers ${destination}. Le PNG a été téléchargé : joignez-le manuellement dans ${destination}.`, "is-stale");
      }
    } catch(error) {
      snapshotFresh=false;
      setPosterButtons(false);
      setPosterStatus(error?.message||"Impossible de vérifier ou préparer l’affiche. Aucun partage effectué.", "is-error");
    } finally {
      sharing=false;
      if(snapshotFresh&&navigator.onLine&&!!snapshot?.services?.length)setPosterButtons(true);
    }
  }
  function onVisibility() {
    if(document.visibilityState==="visible"&&overlay?.classList.contains("is-open"))refresh();
  }
  function mount(target) {
    ensurePanel(target);
    if(!panel)return;
    clearInterval(refreshTimer);
    refresh(true);
    refreshTimer=setInterval(()=>{if(document.visibilityState==="visible"&&overlay?.classList.contains("is-open"))refresh()},30000);
  }
  window.IbnTransferTariffs={mount,onOpen:mount};
  window.addEventListener("online",()=>{if(overlay?.classList.contains("is-open"))refresh()});
  window.addEventListener("offline",()=>{
    if(!overlay?.classList.contains("is-open"))return;
    snapshotFresh=false;setPosterButtons(false);
    setStatus("Connexion interrompue. Ces tarifs peuvent ne plus être à jour. Les estimations hors ligne ne sont pas validées.","is-stale");
    setPosterStatus("Hors connexion : partage désactivé jusqu’à vérification des tarifs publiés.","is-stale");
    overlay.querySelectorAll("[data-amount]").forEach(input=>input.dispatchEvent(new Event("input")));
  });
  window.addEventListener("focus",()=>{if(overlay?.classList.contains("is-open"))refresh()});
  document.addEventListener("visibilitychange",onVisibility);
  window.addEventListener("storage",event=>{
    if(event.key===CHANGE_KEY&&overlay?.classList.contains("is-open"))refresh(true);
  });
})();
