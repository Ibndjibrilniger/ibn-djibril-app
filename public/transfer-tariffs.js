(() => {
  "use strict";
  const CACHE_KEY = "ibn.transferTariffs.public.v1";
  const API = "/api/transfer-tariffs";
  const QUOTE_API = "/api/transfer-tariffs/quote";
  let openSerial = 0;
  let currentOverlay = null;
  let latestServices = [];
  const logos={mynita:"nita",amanata:"amana",wave:"wave","usdt-binance":"binance",
    ria:"ria",moneygram:"moneygram",moneyfusion:"moneyfusion","nita-international":"nita",
    "airtel-money":"airtel","moov-flooz":"moov-niger","orange-money":"orange","coris-money":"coris","zamani-cash":"zamani"};

  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[ch]);
  const fmt = value => Number(value).toLocaleString("fr-FR");
  const date = value => value ? new Date(value).toLocaleString("fr-FR", {dateStyle:"medium",timeStyle:"short"}) : "";
  const safeStorage = {
    get(){try{return JSON.parse(localStorage.getItem(CACHE_KEY) || "null")}catch(_){return null}},
    set(value){try{localStorage.setItem(CACHE_KEY,JSON.stringify(value))}catch(_){}}
  };
  function cardRate(service){
    if(service.kind === "tiered" && service.tiers?.length){
      return service.tiers.map(t => `${fmt(t.min)}–${fmt(t.max)} FCFA : ${fmt(t.rate)}%`).join("<br>");
    }
    if(service.commissionRate !== null || service.commissionFixed !== null){
      const parts=[];
      if(service.commissionRate !== null)parts.push(`${fmt(service.commissionRate)}%`);
      if(service.commissionFixed !== null)parts.push(`${fmt(service.commissionFixed)} FCFA fixe`);
      return parts.join(" + ");
    }
    if(service.kind === "fixed" && (service.depositFee !== null || service.withdrawalFee !== null)){
      return "Frais indiqués par opération ci-dessous.";
    }
    return "Tarif à confirmer auprès de notre équipe.";
  }
  function renderCards(services){
    const root=currentOverlay?.querySelector(".ibn-tariff-grid");
    if(!root)return;
    root.innerHTML = services.length ? services.map((s,index)=>`
      <article class="ibn-tariff-card" data-tariff-id="${escape(s.id)}">
        <div class="ibn-tariff-card-top">${logos[s.id]?`<img class="ibn-tariff-service-logo" src="/media/services/${logos[s.id]}.webp" alt="" loading="lazy" width="36" height="36">`:""}<h4>${escape(s.name)}</h4><span class="ibn-tariff-currency">${escape(s.currency)}</span></div>
        <div class="ibn-tariff-rate"><strong>${cardRate(s)}</strong></div>
        <p class="ibn-tariff-terms">${escape(s.conditions || "Conditions à confirmer avant opération.")}${s.depositFee !== null ? `\nDépôt : ${fmt(s.depositFee)} FCFA` : ""}${s.withdrawalFee !== null ? `\nRetrait : ${fmt(s.withdrawalFee)} FCFA` : ""}${s.commissionFixed !== null && s.kind !== "tiered" ? `\nFrais fixes : ${fmt(s.commissionFixed)} FCFA` : ""}${s.depositLimit !== null ? `\nLimite de dépôt : ${fmt(s.depositLimit)} FCFA` : ""}${s.withdrawalLimit !== null ? `\nLimite de retrait : ${fmt(s.withdrawalLimit)} FCFA` : ""}${s.currency !== "FCFA" ? `\nTaux manuel : ${s.exchangeRate === null ? "à confirmer" : `${s.exchangeRate} FCFA / ${s.currency}`} ` : ""}</p>
        <div class="ibn-tariff-quote">
          <label>Opération<select data-operation aria-label="Type d’opération"><option value="transfer">Transfert</option><option value="deposit">Dépôt</option><option value="withdrawal">Retrait</option></select></label>
          <label>Montant (${escape(s.currency)})<input data-amount inputmode="decimal" type="number" min="0" step="${s.currency==="FCFA"?"1":"any"}" placeholder="Saisir un montant"></label>
          <div class="ibn-tariff-result" aria-live="polite">Saisissez un montant pour estimer les frais.</div>
        </div>
        <div class="ibn-tariff-meta">Publié ${escape(date(s.publishedAt))}${s.updatedAt?` · Mis à jour ${escape(date(s.updatedAt))}`:""}${s.effectiveAt?` · En vigueur depuis ${escape(date(s.effectiveAt))}`:""}</div>
      </article>`).join("") : `<div class="ibn-tariff-empty">Aucun tarif publié pour le moment. Contactez l’équipe pour confirmer les frais avant toute opération.</div>`;
    root.querySelectorAll(".ibn-tariff-card").forEach(card => bindQuote(card,services.find(s=>s.id===card.dataset.tariffId)));
    root.querySelectorAll(".ibn-tariff-service-logo").forEach(img=>img.addEventListener("error",()=>{img.hidden=true}));
  }
  function setStatus(text,kind=""){
    const el=currentOverlay?.querySelector(".ibn-tariffs-status");
    if(!el)return;
    el.className="ibn-tariffs-status"+(kind?" "+kind:"");
    el.textContent=text;
  }
  function bindQuote(card, service){
    if(!service)return;
    const input=card.querySelector("[data-amount]"), operation=card.querySelector("[data-operation]"), result=card.querySelector(".ibn-tariff-result");
    if(service.kind==="fixed"&&service.depositFee!==null)operation.value="deposit";
    let timer=0, sequence=0, controller=null;
    const calculate=()=>{
      const run=++sequence;
      clearTimeout(timer);
      if(controller)controller.abort();
      result.className="ibn-tariff-result";
      if(!input.value){result.textContent="Saisissez un montant pour estimer les frais.";return}
      const payload={serviceId:service.id,amount:input.value,operation:operation.value};
      let estimate;
      try{estimate=window.IbnTariffRules.quote(service,payload.amount,payload.operation)}
      catch(error){result.className="ibn-tariff-result is-error";result.textContent=error.message;return}
      if(!navigator.onLine){
        try{
          const quote=estimate;
          result.className="ibn-tariff-result is-pending";
          result.textContent=`Estimation hors ligne non validée : frais ${fmt(quote.fee)} FCFA · total ${fmt(quote.total)} FCFA. À confirmer avant opération.`;
        }catch(error){result.className="ibn-tariff-result is-error";result.textContent=error.message}
        return;
      }
      result.className="ibn-tariff-result is-pending";
      result.textContent=`Estimation : frais ${fmt(estimate.fee)} FCFA · total ${fmt(estimate.total)} FCFA. Vérification serveur en cours…`;
      timer=setTimeout(async()=>{
        controller=new AbortController();
        const deadline=setTimeout(()=>controller.abort(),8000);
        try{
          const response=await fetch(QUOTE_API,{method:"POST",credentials:"same-origin",cache:"no-store",signal:controller.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
          const data=await response.json();
          if(run!==sequence)return;
          if(!response.ok||!data.ok)throw new Error(data.error||"Tarif non disponible. Réessayez.");
          result.className="ibn-tariff-result";
          result.textContent=`Frais ${fmt(data.fee)} FCFA · total ${fmt(data.total)} FCFA · montant converti ${fmt(data.amountFcfa)} FCFA. ${data.rounding||""}`;
        }catch(error){
          if(run!==sequence)return;
          result.className="ibn-tariff-result is-error";
          result.textContent=error.name==="AbortError"?"Délai de vérification dépassé. Tarif non validé, réessayez.":error.message||"Impossible de vérifier ce tarif.";
        }finally{clearTimeout(deadline)}
      },350);
    };
    input.addEventListener("input",calculate);
    operation.addEventListener("change",calculate);
  }
  function ensurePanel(overlay){
    currentOverlay=overlay;
    const content=overlay.querySelector(".ibn-transfer-sheet-content");
    if(!content)return;
    let panel=content.querySelector("#ibn-transfer-tariffs");
    if(panel)return;
    panel=document.createElement("section");
    panel.id="ibn-transfer-tariffs";panel.className="ibn-tariffs";panel.setAttribute("aria-labelledby","ibn-tariffs-title");
    panel.innerHTML=`<div class="ibn-tariffs-head"><div class="ibn-tariffs-brand"><img src="/icons/logo-display-v2.webp" alt="" width="44" height="44"><div><div class="ibn-tariffs-kicker">TARIFS PUBLIÉS</div><h3 id="ibn-tariffs-title">TARIFS ET COMMISSIONS DES TRANSFERTS</h3></div></div><button type="button" class="ibn-tariffs-refresh">Actualiser</button></div><div class="ibn-tariffs-status" role="status" aria-live="polite">Chargement des tarifs publiés…</div><div class="ibn-tariff-grid" aria-live="polite"><div class="ibn-tariff-skeleton" aria-hidden="true"></div><div class="ibn-tariff-skeleton" aria-hidden="true"></div></div><p class="ibn-tariffs-note">Estimation informative uniquement. Aucun transfert ni paiement n’est exécuté ici. Confirmez toujours les frais avec l’équipe avant l’opération.</p>`;
    content.prepend(panel);
    panel.querySelector(".ibn-tariffs-refresh").addEventListener("click",()=>refresh(true));
  }
  async function refresh(manual=false,retries=0){
    const serial=++openSerial, button=currentOverlay?.querySelector(".ibn-tariffs-refresh");
    if(button){button.disabled=true;button.textContent="Actualisation…"}
    setStatus("Récupération des tarifs actuellement publiés…");
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8000);
    try{
      const response=await fetch(API,{credentials:"same-origin",cache:"no-store",signal:controller.signal,headers:{"Accept":"application/json"}});
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||"Tarifs indisponibles.");
      if(serial!==openSerial)return;
      latestServices=Array.isArray(data.services)?data.services:[];
      renderCards(latestServices);
      safeStorage.set({services:latestServices,company:data.company,fetchedAt:data.fetchedAt,updatedAt:data.updatedAt});
      setStatus(`Tarifs actualisés · ${latestServices.length} service(s) publié(s) · dernière vérification : ${date(data.fetchedAt)}.`);
    }catch(error){
      if(serial!==openSerial)return;
      const cached=safeStorage.get();
      if(cached&&Array.isArray(cached.services)){
        latestServices=cached.services;renderCards(latestServices);
        setStatus(`Hors connexion : affichage d’une copie enregistrée le ${date(cached.fetchedAt)}. Ces tarifs peuvent avoir été retirés ou modifiés. Vérification en ligne impossible.`, "is-stale");
      }else{
        latestServices=[];renderCards([]);
        setStatus("Impossible de charger les tarifs. Aucun montant non vérifié n’est affiché. Vérifiez la connexion et réessayez.", "is-error");
      }
      // Browsers may emit "online" just before requests can succeed again.
      // Retry once, bounded; never silently label a cached copy as current.
      if(navigator.onLine&&retries<1)setTimeout(()=>{
        if(serial===openSerial&&currentOverlay?.classList.contains("is-open"))refresh(false,retries+1);
      },750);
    }finally{
      clearTimeout(timeout);
      if(serial===openSerial&&button){button.disabled=false;button.textContent="Actualiser"}
    }
  }
  function mount(overlay){
    ensurePanel(overlay);
    refresh(false);
  }
  window.IbnTransferTariffs={mount,onOpen:mount};
  window.addEventListener("online",()=>{if(currentOverlay?.classList.contains("is-open"))refresh(false)});
  window.addEventListener("offline",()=>{if(currentOverlay?.classList.contains("is-open")){
    setStatus("Connexion interrompue. Ces tarifs peuvent ne plus être à jour. Les calculs hors ligne ne sont pas validés.","is-stale");
    currentOverlay.querySelectorAll("[data-amount]").forEach(input=>input.dispatchEvent(new Event("input")));
  }});
})();
