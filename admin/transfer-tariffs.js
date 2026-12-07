(() => {
  "use strict";
  const $=s=>document.querySelector(s);
  const state={services:[],history:[],csrf:"",company:null,selected:null,revision:0};
  const escape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmt=v=>Number(v).toLocaleString("fr-FR");
  const say=(text,type="")=>{const el=$("#tt-alert");el.hidden=!text;el.className="tt-alert"+(type?" is-"+type:"");el.textContent=text};
  const localDate=v=>v?new Date(v).toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"}):"Non défini";
  async function request(url,options={}){
    const response=await fetch(url,{credentials:"same-origin",cache:"no-store",...options,headers:{...(options.headers||{})}});
    let data={};try{data=await response.json()}catch(_){}
    if(response.status===401){location.href="/admin/login";throw new Error("Session administrateur expirée.")}
    if(!response.ok||!data.ok){const err=new Error(data.error||"La demande n’a pas abouti.");err.status=response.status;throw err}
    return data;
  }
  async function load(){
    $("#tt-load-state").textContent="Lecture du registre serveur…";
    try{
      const data=await request("/api/admin/transfer-tariffs");
      state.services=data.services||[];state.history=data.history||[];state.csrf=data.csrfToken;state.company=data.company;
      renderList();renderHistory();
      $("#tt-load-state").textContent=`${state.services.length} service(s) dans le registre · rechargé ${new Date().toLocaleTimeString("fr-FR")}`;
      say("Données synchronisées avec le serveur.","good");
    }catch(e){$("#tt-load-state").textContent="Chargement impossible.";say(e.message,"error");$("#tt-service-list").innerHTML='<div class="tt-service-card">Les tarifs n’ont pas pu être chargés. Vérifiez votre session et réessayez.</div>'}
  }
  function currentConfig(entry){return entry?.draft||emptyConfig()}
  function emptyConfig(){return {name:"",enabled:true,kind:"tiered",currency:"FCFA",exchangeRate:null,conditions:"",tiers:[{min:1000,max:200000,rate:3},{min:200001,max:1000000,rate:2},{min:1000001,max:3000000,rate:1.5}],commissionRate:null,commissionFixed:null,depositFee:null,withdrawalFee:null,depositLimit:null,withdrawalLimit:null,effectiveAt:null}}
  function typeLabel(kind){return {tiered:"Tranches",fixed:"Frais fixes",variable:"Variable"}[kind]||kind}
  function renderList(){
    const root=$("#tt-service-list");
    if(!state.services.length){root.innerHTML='<div class="tt-service-card">Aucun service enregistré. Ajoutez un service pour préparer un brouillon.</div>';return}
    root.innerHTML=state.services.map(entry=>{
      const d=entry.draft||{},p=entry.published;
      return `<article class="tt-service-card"><div class="tt-service-top"><div><h3>${escape(d.name||p?.name||entry.id)}</h3><span class="tt-service-id">${escape(entry.id)}</span></div><div class="tt-service-actions"><button type="button" class="tt-button tt-button-light" data-edit="${escape(entry.id)}">Modifier le brouillon</button></div></div>
      <div class="tt-statuses"><span class="tt-pill">${p?"Publié":"Non publié"}</span>${d.effectiveAt?`<span class="tt-pill is-muted">${p&&new Date(d.effectiveAt)>new Date()?"Programmé":"Date d’effet configurée"} · ${escape(localDate(d.effectiveAt))}</span>`:""}${d.enabled===false?'<span class="tt-pill is-muted">Désactivé</span>':""}<span class="tt-pill is-muted">Révision ${escape(entry.revision)}</span></div>
      <div class="tt-service-detail">Brouillon : ${escape(typeLabel(d.kind))} · ${escape(d.currency||"FCFA")} · mis à jour ${escape(localDate(entry.updatedAt))}<br>${p?`Publié le ${escape(localDate(entry.publishedAt))}`:"Aucun instantané publié"}</div>
      <div class="tt-service-actions">${p?`<button class="tt-button tt-button-light" data-action="unpublish" data-id="${escape(entry.id)}">Dépublier</button>`:""}${d.enabled!==false?`<button class="tt-button tt-button-danger" data-action="disable" data-id="${escape(entry.id)}">Désactiver</button>`:""}</div></article>`;
    }).join("");
    root.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>openEditor(b.dataset.edit)));
    root.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",()=>mutate(b.dataset.id,b.dataset.action)));
  }
  function renderHistory(){
    const root=$("#tt-history");
    if(!state.history.length){root.innerHTML='<p class="tt-service-detail">Aucune entrée d’historique disponible.</p>';return}
    root.innerHTML=state.history.map(item=>`<article class="tt-history-item"><strong>${escape(item.action)} · ${escape(item.service_id||"service")}</strong><small>${escape(item.actor||"Administrateur")} · ${escape(localDate(item.occurred_at))}</small>${item.snapshot?`<details><summary>Voir le détail enregistré</summary><pre>${escape(JSON.stringify(item.snapshot,null,2))}</pre></details>`:""}</article>`).join("");
    $("#tt-history-more").hidden=state.history.length%100!==0;
  }
  $("#tt-history-more").addEventListener("click",async()=>{
    const button=$("#tt-history-more");button.disabled=true;
    try{
      const before=state.history.at(-1)?.id;
      const data=await request("/api/admin/transfer-tariffs/history?before="+encodeURIComponent(before));
      state.history.push(...data.history);renderHistory();
      if(data.history.length<100)button.hidden=true;
    }catch(error){say(error.message,"error")}
    finally{button.disabled=false}
  });
  function inputVal(id,value){$(id).value=value===null||value===undefined?"":String(value)}
  function openEditor(id=null){
    const entry=id?state.services.find(x=>x.id===id):null;
    state.selected=id;state.revision=entry?.revision??0;
    const c=currentConfig(entry);
    $("#tt-editor").hidden=false;$("#tt-editor-title").textContent=entry?`Modifier — ${c.name||entry.id}`:"Nouveau service";
    $("#tt-id").value=id||"";
    inputVal("#f-id",id||"");$("#f-id").disabled=!!id;
    inputVal("#f-name",c.name);$("#f-kind").value=c.kind||"tiered";$("#f-currency").value=c.currency||"FCFA";
    inputVal("#f-exchange",c.exchangeRate);inputVal("#f-rate",c.commissionRate);inputVal("#f-fixed",c.commissionFixed);
    inputVal("#f-deposit",c.depositFee);inputVal("#f-withdrawal",c.withdrawalFee);inputVal("#f-deposit-limit",c.depositLimit);inputVal("#f-withdrawal-limit",c.withdrawalLimit);
    inputVal("#f-conditions",c.conditions);$("#f-enabled").checked=c.enabled!==false;
    const effective=c.effectiveAt?new Date(c.effectiveAt):null;
    inputVal("#f-effective",effective?new Date(effective.getTime()-effective.getTimezoneOffset()*60000).toISOString().slice(0,16):"");
    $("#tt-timezone").textContent=Intl.DateTimeFormat().resolvedOptions().timeZone||"fuseau local";
    renderTiers(c.tiers||[]);$("#tt-publish").disabled=!entry;$("#tt-unpublish").disabled=!entry||!entry.published;$("#tt-disable").disabled=!entry;
    $("#tt-editor").scrollIntoView({behavior:"smooth",block:"start"});
  }
  function renderTiers(tiers){
    $("#tt-tier-section").hidden=$("#f-kind").value!=="tiered";
    $("#tt-tiers").innerHTML=tiers.map((t,i)=>`<div class="tt-tier-row" data-tier><label>Minimum FCFA<input data-min type="number" min="1" step="1" value="${escape(t.min)}"></label><label>Maximum FCFA<input data-max type="number" min="1" step="1" value="${escape(t.max)}"></label><label>Taux %<input data-rate type="number" min="0" max="100" step="0.01" value="${escape(t.rate)}"></label><button class="tt-remove-tier" type="button" data-remove-tier aria-label="Retirer la tranche ${i+1}">Retirer</button></div>`).join("");
    $("#tt-tiers").querySelectorAll("[data-remove-tier]").forEach(b=>b.addEventListener("click",()=>{b.closest("[data-tier]").remove();validateForm()}));
    $("#tt-tiers").querySelectorAll("input").forEach(i=>i.addEventListener("input",validateForm));
  }
  function numberOrNull(selector,decimal=false){
    const value=$(selector).value.trim();if(value==="")return null;
    const n=Number(value);if(!Number.isFinite(n))throw new Error("Un champ numérique contient une valeur invalide.");
    return n;
  }
  function readConfig(){
    const effective=$("#f-effective").value;
    return {name:$("#f-name").value.trim(),enabled:$("#f-enabled").checked,kind:$("#f-kind").value,currency:$("#f-currency").value,
      exchangeRate:numberOrNull("#f-exchange",true),conditions:$("#f-conditions").value,
      tiers:[...$("#tt-tiers").querySelectorAll("[data-tier]")].map(row=>({min:Number(row.querySelector("[data-min]").value),max:Number(row.querySelector("[data-max]").value),rate:Number(row.querySelector("[data-rate]").value)})),
      commissionRate:numberOrNull("#f-rate",true),commissionFixed:numberOrNull("#f-fixed"),depositFee:numberOrNull("#f-deposit"),withdrawalFee:numberOrNull("#f-withdrawal"),
      depositLimit:numberOrNull("#f-deposit-limit"),withdrawalLimit:numberOrNull("#f-withdrawal-limit"),
      effectiveAt:effective?new Date(effective).toISOString():null};
  }
  function validateForm(){
    const message=$("#tt-validation");
    try{window.IbnTariffRules.validate(readConfig());message.textContent="Configuration valide selon les règles partagées.";message.style.color="#21603d";return true}
    catch(e){message.textContent=e.message;message.style.color="#8b3123";return false}
  }
  function makeId(name){
    return name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70);
  }
  async function mutate(id,action,config=null){
    if(action==="disable"&&!confirm("Désactiver ce service ? Cette action ne publie aucun tarif."))return;
    const revision=state.selected===id?state.revision:(state.services.find(e=>e.id===id)?.revision??0);
    const body=config?{revision,config}:{revision};
    try{
      await request(`/api/admin/transfer-tariffs/${encodeURIComponent(id)}/${action}`,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":state.csrf},body:JSON.stringify(body)});
      if(action!=="save"){
        try{localStorage.setItem("ibn.transferTariffs.changed",String(Date.now()))}catch(_){}
      }
      say(action==="save"?"Brouillon enregistré. Il n’est pas publié.":action==="publish"?"Tarif publié.":action==="unpublish"?"Tarif dépublié.":"Service désactivé.","good");
      await load();
      if(action==="save"){
        const updated=state.services.find(s=>s.id===id);
        if(updated){state.selected=id;state.revision=updated.revision;$("#tt-id").value=id;$("#f-id").value=id;$("#f-id").disabled=true;$("#tt-editor-title").textContent=`Modifier — ${updated.draft?.name||id}`;$("#tt-publish").disabled=false;$("#tt-unpublish").disabled=!updated.published;$("#tt-disable").disabled=false}
      }else if(state.selected===id){$("#tt-editor").hidden=true;state.selected=null}
    }catch(e){
      if(e.status===409){say("Une autre modification a changé la révision. Votre formulaire reste intact. Copiez vos changements si besoin, puis rechargez la page pour comparer avant de réessayer.","error");return}
      say(e.message,"error");
    }
  }
  $("#tt-form").addEventListener("submit",async e=>{
    e.preventDefault();if(!validateForm())return;
    let id=state.selected;
    if(!id){id=$("#f-id").value.trim()||makeId($("#f-name").value);if(!id){say("Ajoutez un identifiant pour ce service.","error");return}$("#f-id").value=id}
    await mutate(id,"save",readConfig());
  });
  $("#tt-publish").addEventListener("click",()=>{
    if(!state.selected)return;
    if(!validateForm())return;
    const entry=state.services.find(s=>s.id===state.selected);
    try{
      const current=window.IbnTariffRules.validate(readConfig());
      const saved=window.IbnTariffRules.validate(entry?.draft||{});
      if(JSON.stringify(current)!==JSON.stringify(saved)){say("Enregistrez d’abord vos modifications comme brouillon. La publication utilise uniquement le dernier brouillon enregistré.","error");return}
      mutate(state.selected,"publish");
    }catch(e){say(e.message,"error")}
  });
  $("#tt-unpublish").addEventListener("click",()=>{if(state.selected)mutate(state.selected,"unpublish")});
  $("#tt-disable").addEventListener("click",()=>{if(state.selected)mutate(state.selected,"disable")});
  $("#tt-new").addEventListener("click",()=>openEditor());
  $("#tt-close-editor").addEventListener("click",()=>{$("#tt-editor").hidden=true;state.selected=null});
  $("#tt-reload").addEventListener("click",load);
  $("#tt-add-tier").addEventListener("click",()=>{const current=[...$("#tt-tiers").querySelectorAll("[data-tier]")].map(r=>({min:Number(r.querySelector("[data-min]").value),max:Number(r.querySelector("[data-max]").value),rate:Number(r.querySelector("[data-rate]").value)}));const last=current.at(-1);current.push({min:last&&Number.isFinite(last.max)?last.max+1:1,max:last&&Number.isFinite(last.max)?last.max+100000:100000,rate:0});renderTiers(current);validateForm()});
  ["#f-kind","#f-currency","#f-name","#f-enabled","#f-exchange","#f-rate","#f-fixed","#f-deposit","#f-withdrawal","#f-deposit-limit","#f-withdrawal-limit","#f-effective","#f-conditions"].forEach(sel=>$(sel).addEventListener("input",()=>{if(sel==="#f-kind")$("#tt-tier-section").hidden=$("#f-kind").value!=="tiered";validateForm()}));
  $("#tt-generate-poster").addEventListener("click",()=>window.IbnTransferPoster.generate());
  load();
})();
