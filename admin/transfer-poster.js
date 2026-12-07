(() => {
  "use strict";

  const $ = selector => document.querySelector(selector);
  const fmt = value => Number(value).toLocaleString("fr-FR");
  const date = value => value
    ? new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })
    : "Non précisée";
  let previousObjectUrl = null;

  function wrapLines(ctx, text, maxWidth, font) {
    ctx.font = font;
    const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  function details(service) {
    const rows = [];
    if (service.kind === "tiered" && service.tiers?.length) {
      service.tiers.forEach(tier => rows.push(`${fmt(tier.min)} à ${fmt(tier.max)} FCFA : ${tier.rate}%`));
    }
    if (service.commissionRate !== null && service.commissionRate !== undefined) rows.push(`Commission : ${service.commissionRate}%`);
    if (service.commissionFixed !== null && service.commissionFixed !== undefined) rows.push(`Frais fixes : ${fmt(service.commissionFixed)} FCFA`);
    if (service.depositFee !== null && service.depositFee !== undefined) rows.push(`Dépôt : ${fmt(service.depositFee)} FCFA`);
    if (service.withdrawalFee !== null && service.withdrawalFee !== undefined) rows.push(`Retrait : ${fmt(service.withdrawalFee)} FCFA`);
    if (service.depositLimit !== null && service.depositLimit !== undefined) rows.push(`Limite de dépôt : ${fmt(service.depositLimit)} FCFA`);
    if (service.withdrawalLimit !== null && service.withdrawalLimit !== undefined) rows.push(`Limite de retrait : ${fmt(service.withdrawalLimit)} FCFA`);
    if (service.currency !== "FCFA") {
      rows.push(`Taux manuel : ${service.exchangeRate === null ? "à confirmer" : `${service.exchangeRate} FCFA pour 1 ${service.currency}`}`);
    }
    return rows.length ? rows : ["Tarif à confirmer avant opération."];
  }

  function textBlock(ctx, text, font, width, lineHeight, color, x, gapBefore = 0) {
    return { lines: wrapLines(ctx, text, width, font), font, lineHeight, color, x, gapBefore };
  }

  function blockHeight(block) {
    return block.gapBefore + block.lines.length * block.lineHeight;
  }

  function paintBlock(ctx, block, y) {
    y += block.gapBefore;
    ctx.font = block.font;
    ctx.fillStyle = block.color;
    block.lines.forEach((line, index) => ctx.fillText(line, block.x, y + block.lineHeight * (index + 1)));
    return y + block.lines.length * block.lineHeight;
  }

  function canvasBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Le navigateur n’a pas pu produire l’image PNG.")), "image/png");
    });
  }

  function downloadFile(url) {
    const link = document.createElement("a");
    link.href = url;
    link.download = "ibn-djibril-tarifs-transferts.png";
    document.body.append(link);
    link.click();
    link.remove();
  }

  async function shareFile(file, url, message, destination) {
    const title = "Tarifs des transferts — Ibn Djibril Niger Tech";
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text: title });
      } else {
        downloadFile(url);
        message.textContent = `Le partage direct de fichier ${destination} n’est pas disponible ici. Le PNG a été téléchargé : joignez-le manuellement à votre publication.`;
      }
    } catch (error) {
      if (error?.name !== "AbortError") {
        downloadFile(url);
        message.textContent = `Le partage ${destination} n’a pas abouti. Le PNG a été téléchargé : joignez-le manuellement à votre publication.`;
      }
    }
  }

  async function generate() {
    const message = $("#tt-poster-message");
    const output = $("#tt-poster-output");
    const button = $("#tt-generate-poster");
    if (!message || !output || !button) return;

    if (previousObjectUrl) {
      URL.revokeObjectURL(previousObjectUrl);
      previousObjectUrl = null;
    }
    output.replaceChildren();
    button.disabled = true;
    message.textContent = "Lecture des tarifs publics actuellement publiés…";

    try {
      const response = await fetch("/api/transfer-tariffs", {
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Impossible de charger les tarifs publiés.");
      if (!data.services?.length) throw new Error("Aucun tarif publié : aucune affiche ne peut être générée.");

      const company = data.company || {};
      const logo = new Image();
      logo.crossOrigin = "same-origin";
      logo.src = company.logo || "/icons/logo.png";
      await new Promise((resolve, reject) => {
        logo.onload = resolve;
        logo.onerror = () => reject(new Error("Le logo officiel n’a pas pu être chargé."));
        if (logo.complete && logo.naturalWidth) resolve();
      });

      const width = 1800;
      const pad = 92;
      const content = width - pad * 2;
      const scratch = document.createElement("canvas").getContext("2d");
      if (!scratch) throw new Error("Le navigateur ne peut pas préparer l’affiche.");

      const companyX = pad + 170;
      const headerWidth = width - companyX - pad;
      const heading = [
        textBlock(scratch, company.name || "Ibn Djibril Niger Tech", "800 23px Arial", headerWidth, 32, "#07553a", companyX),
        textBlock(scratch, "TARIFS DES TRANSFERTS D’ARGENT", "800 48px Arial", headerWidth, 58, "#163a2d", companyX, 10),
        textBlock(scratch, "Frais avant opération · informations publiées par notre établissement", "500 23px Arial", headerWidth, 32, "#52675b", companyX, 8),
        textBlock(scratch, "Tarifs de notre établissement, à confirmer avant opération", "700 20px Arial", headerWidth, 28, "#174f91", companyX, 7),
        textBlock(scratch, `Affiche générée le ${date(data.fetchedAt)}`, "600 17px Arial", headerWidth, 24, "#53675d", companyX, 8)
      ];
      const headerBottom = Math.max(412, 78 + heading.reduce((sum, block) => sum + blockHeight(block), 0) + 34);
      const serviceStart = headerBottom + 34;
      const serviceLayouts = data.services.map(service => {
        const blocks = [
          textBlock(scratch, service.name, "800 30px Arial", content - 78, 40, "#163a2d", pad + 28),
          ...details(service).map(row => textBlock(scratch, row, "600 24px Arial", content - 100, 34, "#174f91", pad + 36, 5))
        ];
        if (service.conditions) {
          blocks.push(textBlock(scratch, `Conditions : ${service.conditions}`, "500 20px Arial", content - 100, 30, "#68776e", pad + 36, 8));
        }
        blocks.push(textBlock(
          scratch,
          `En vigueur : ${date(service.effectiveAt)}  ·  Publié : ${date(service.publishedAt)}  ·  Mis à jour : ${date(service.updatedAt)}`,
          "500 16px Arial",
          content - 100,
          24,
          "#8b958e",
          pad + 36,
          8
        ));
        return { blocks, height: 24 + blocks.reduce((sum, block) => sum + blockHeight(block), 0) + 18 };
      });

      const footerX = pad;
      const footerWidth = content;
      const footer = [
        textBlock(scratch, "CONTACT", "700 22px Arial", footerWidth, 30, "#163a2d", footerX, 0),
        ...(company.phones || []).map(phone => textBlock(scratch, phone, "600 20px Arial", footerWidth, 28, "#40574a", footerX, 4)),
        ...(company.website ? [textBlock(scratch, company.website, "600 20px Arial", footerWidth, 28, "#40574a", footerX, 4)] : []),
        ...(company.taxId ? [textBlock(scratch, `NIF : ${company.taxId}`, "600 20px Arial", footerWidth, 28, "#40574a", footerX, 4)] : []),
        textBlock(scratch, "Estimation indicative. Les frais peuvent évoluer. Confirmez le montant final avec l’équipe avant toute opération.", "500 17px Arial", footerWidth, 26, "#52675b", footerX, 18)
      ];
      const footerHeight = 38 + footer.reduce((sum, block) => sum + blockHeight(block), 0) + 34;
      const height = Math.ceil(serviceStart + serviceLayouts.reduce((sum, layout) => sum + layout.height + 14, 0) + footerHeight);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Le navigateur ne peut pas dessiner l’affiche.");

      ctx.fillStyle = "#fffefa";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#07553a";
      ctx.fillRect(0, 0, width, 22);
      ctx.fillStyle = "#f4c542";
      ctx.fillRect(0, 22, width, 12);
      ctx.fillStyle = "#174f91";
      ctx.fillRect(0, 34, width, 8);
      ctx.fillStyle = "#f2f7f2";
      ctx.fillRect(0, 42, width, headerBottom - 42);
      ctx.drawImage(logo, pad, 78, 142, 142);
      let headerY = 78;
      heading.forEach(block => { headerY = paintBlock(ctx, block, headerY); });

      let y = serviceStart;
      serviceLayouts.forEach((layout, index) => {
        ctx.fillStyle = index % 2 ? "#f1f6f2" : "#f7f9ef";
        ctx.fillRect(pad, y, content, layout.height);
        ctx.fillStyle = index % 2 ? "#174f91" : "#087747";
        ctx.fillRect(pad, y, 8, layout.height);
        let textY = y + 12;
        layout.blocks.forEach(block => { textY = paintBlock(ctx, block, textY); });
        y += layout.height + 14;
      });

      y += 6;
      ctx.fillStyle = "#07553a";
      ctx.fillRect(pad, y, content, 2);
      y += 22;
      ctx.fillStyle = "#e77d25";
      ctx.fillRect(pad, y, 120, 7);
      y += 8;
      footer.forEach(block => { y = paintBlock(ctx, block, y); });

      const blob = await canvasBlob(canvas);
      const url = URL.createObjectURL(blob);
      previousObjectUrl = url;
      const file = new File([blob], "ibn-djibril-tarifs-transferts.png", { type: "image/png" });
      const preview = document.createElement("img");
      preview.src = url;
      preview.alt = "Affiche PNG des tarifs publiés d’Ibn Djibril Niger Tech";
      preview.className = "tt-poster-preview";

      const actions = document.createElement("div");
      actions.className = "tt-poster-actions";
      const download = document.createElement("a");
      download.href = url;
      download.download = "ibn-djibril-tarifs-transferts.png";
      download.textContent = "Télécharger le PNG";
      download.className = "tt-button";

      const addShareButton = (label, destination) => {
        const share = document.createElement("button");
        share.type = "button";
        share.className = "tt-button";
        share.textContent = label;
        share.addEventListener("click", () => shareFile(file, url, message, destination));
        actions.append(share);
      };
      actions.append(download);
      addShareButton("Partager l’image", "direct");
      addShareButton("Partager sur WhatsApp", "sur WhatsApp");
      addShareButton("Partager sur Facebook", "sur Facebook");

      const manual = document.createElement("span");
      manual.textContent = "WhatsApp et Facebook : si le partage de fichier n’est pas proposé, téléchargez le PNG puis joignez-le manuellement.";
      output.append(preview, actions, manual);
      message.textContent = `Affiche générée depuis ${data.services.length} tarif(s) publié(s), relus le ${date(data.fetchedAt)}.`;
    } catch (error) {
      if (previousObjectUrl) {
        URL.revokeObjectURL(previousObjectUrl);
        previousObjectUrl = null;
      }
      output.replaceChildren();
      message.textContent = error.message || "La génération de l’affiche a échoué.";
    } finally {
      button.disabled = false;
    }
  }

  window.IbnTransferPoster = { generate };
})();
