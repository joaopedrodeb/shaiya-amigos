(() => {
  "use strict";
  const api = (window.SHAIYA_PORTAL_CONFIG?.apiUrl || "").replace(/\/+$/, "");
  const teaser = document.querySelector("#release-teaser");
  const openButton = document.querySelector("#release-notes-open");
  if (!teaser || !openButton || !api.startsWith("https://")) return;
  const make = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
  const dialog = make("dialog", undefined, "release-dialog"); dialog.setAttribute("aria-labelledby", "release-dialog-title");
  const header = make("div", undefined, "release-dialog-header");
  const heading = make("h2", "Notas de versão"); heading.id = "release-dialog-title";
  const close = make("button", "Fechar", "button button-outline"); close.type = "button"; close.addEventListener("click", () => dialog.close());
  header.append(heading, close);
  const select = make("select"); select.setAttribute("aria-label", "Versão da nota");
  const content = make("div"); content.setAttribute("aria-live", "polite");
  dialog.append(header, select, content); document.body.append(dialog);
  let sequence = 0;
  let releases = [];
  async function read(version) {
    const request = ++sequence;
    content.replaceChildren(make("p", "Carregando nota…"));
    try {
      const response = await fetch(`${api}/releases/${encodeURIComponent(version)}`, { cache: "no-store", credentials: "omit", redirect: "error", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Não foi possível carregar esta nota agora.");
      const { release } = await response.json();
      if (request !== sequence) return;
      heading.textContent = `${release.version} · ${release.title}`;
      const date = new Date(release.publishedAt);
      content.replaceChildren(make("p", Number.isNaN(date.getTime()) ? "" : `Publicada em ${date.toLocaleDateString("pt-BR")}`, "muted"), make("p", release.summary), make("div", release.notes, "release-body"));
    } catch (error) { if (request === sequence) content.replaceChildren(make("p", error.message, "error")); }
  }
  function show(version = releases[0]?.version) {
    if (!version) return;
    select.value = version;
    if (!dialog.open) dialog.showModal();
    read(version);
  }
  select.addEventListener("change", () => read(select.value));
  dialog.addEventListener("click", event => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close(); } });
  openButton.addEventListener("click", () => show());
  openButton.disabled = true;
  fetch(`${api}/releases`, { cache: "no-store", credentials: "omit", redirect: "error", headers: { Accept: "application/json" } })
    .then(async response => { if (!response.ok) throw new Error(); return response.json(); })
    .then(data => {
      releases = data.releases;
      if (!releases.length) { openButton.hidden = true; return; }
      openButton.disabled = false;
      for (const release of releases) { const option = make("option", `${release.version} · ${release.title}`); option.value = release.version; select.append(option); }
      const latest = releases[0];
      const dismiss = make("button", "×", "release-dismiss"); dismiss.type = "button"; dismiss.setAttribute("aria-label", "Ocultar resumo da atualização");
      dismiss.addEventListener("click", () => { teaser.hidden = true; try { localStorage.setItem("shaiya-release-dismissed", latest.version); } catch {} });
      const more = make("button", "Ler nota completa", "button button-outline"); more.type = "button"; more.addEventListener("click", () => show(latest.version));
      teaser.replaceChildren(dismiss, make("p", `Novidades · ${latest.version}`, "eyebrow"), make("h2", latest.title), make("p", latest.summary), more);
      try { teaser.hidden = localStorage.getItem("shaiya-release-dismissed") === latest.version; } catch { teaser.hidden = false; }
      const requested = new URLSearchParams(location.search).get("release");
      if (releases.some(release => release.version === requested)) show(requested);
    })
    .catch(() => { openButton.disabled = false; openButton.addEventListener("click", () => { if (!dialog.open) dialog.showModal(); content.replaceChildren(make("p", "As notas estão indisponíveis no momento. Atualize a página para tentar novamente.", "error")); }); });
})();
