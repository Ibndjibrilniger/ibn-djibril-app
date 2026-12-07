(() => {
  "use strict";
  const $ = selector => document.querySelector(selector);
  const date = value => value ? new Date(value).toLocaleString("fr-FR",{dateStyle:"medium",timeStyle:"short"}) : "Non précisée";
  const filename = "ibn-djibril-tarifs-transferts.png";
  let previousUrl = null;
  let busy = false;

  function download(blob) {
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download=filename;link.rel="noopener";
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  async function share(file,message,destination) {
    if(navigator.share&&navigator.canShare?.({files:[file]})){
      try{
        await navigator.share({files:[file],title:"Tarifs des transferts — Ibn Djibril Niger Tech",text:"Tarifs publiés par Ibn Djibril Niger Tech"});
        message.textContent=`Le sélecteur de partage a été utilisé. Aucun envoi automatique vers ${destination} n’est effectué.`;
      }catch(error){
        if(error?.name==="AbortError")message.textContent="Partage annulé. Aucun fichier n’a été envoyé.";
        else{download(file);message.textContent=`Le partage direct a échoué. Le PNG a été téléchargé : joignez-le manuellement dans ${destination}.`;}
      }
    }else{
      download(file);
      message.textContent=`Le navigateur ne propose pas le partage direct de fichier vers ${destination}. Le PNG a été téléchargé : joignez-le manuellement.`;
    }
  }
  async function generate() {
    const message=$("#tt-poster-message"),output=$("#tt-poster-output"),button=$("#tt-generate-poster");
    if(!message||!output||!button||busy)return;
    busy=true;button.disabled=true;
    message.textContent="Lecture des tarifs publics actuellement publiés…";
    if(previousUrl){URL.revokeObjectURL(previousUrl);previousUrl=null}
    output.replaceChildren();
    try{
      const response=await fetch("/api/transfer-tariffs",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error(data.error||"Impossible de charger les tarifs publiés.");
      if(!data.services?.length)throw new Error("Aucun tarif publié : aucune affiche ne peut être générée.");
      if(!window.IbnTransferPosterRenderer?.render)throw new Error("Le moteur de génération d’affiche n’est pas disponible.");
      const blob=await window.IbnTransferPosterRenderer.render(data);
      previousUrl=URL.createObjectURL(blob);
      const file=new File([blob],filename,{type:"image/png"});
      const preview=document.createElement("img");
      preview.src=previousUrl;preview.alt="Affiche PNG des tarifs publiés d’Ibn Djibril Niger Tech";preview.className="tt-poster-preview";
      const actions=document.createElement("div");actions.className="tt-poster-actions";
      const downloadLink=document.createElement("a");
      downloadLink.href=previousUrl;downloadLink.download=filename;downloadLink.textContent="Télécharger le PNG";downloadLink.className="tt-button";
      actions.append(downloadLink);
      const addShare=(label,destination)=>{
        const shareButton=document.createElement("button");shareButton.type="button";shareButton.className="tt-button";shareButton.textContent=label;
        shareButton.addEventListener("click",()=>share(file,message,destination));
        actions.append(shareButton);
      };
      addShare("Partager l’image","votre application de partage");
      addShare("Partager sur WhatsApp","WhatsApp");
      addShare("Partager sur Facebook","Facebook");
      const manual=document.createElement("span");
      manual.textContent="WhatsApp et Facebook : si le navigateur ne propose pas le partage de fichier, téléchargez le PNG puis joignez-le manuellement.";
      output.append(preview,actions,manual);
      message.textContent=`Affiche générée depuis ${data.services.length} tarif(s) publié(s), vérifiés le ${date(data.fetchedAt)}.`;
    }catch(error){
      if(previousUrl){URL.revokeObjectURL(previousUrl);previousUrl=null}
      output.replaceChildren();
      message.textContent=error.message||"La génération de l’affiche a échoué.";
    }finally{busy=false;button.disabled=false}
  }
  window.IbnTransferPoster={generate};
})();
