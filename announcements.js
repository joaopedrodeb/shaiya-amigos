(() => {
  "use strict";
  const api = (window.SHAIYA_PORTAL_CONFIG?.apiUrl || "").replace(/\/+$/, "");
  const board = document.querySelector("#player-announcements");
  if (!board || !api.startsWith("https://")) return;
  const labels = { information: "Informação", update: "Atualização", maintenance: "Manutenção", unavailable: "Serviço indisponível" };
  const node = (tag, text) => { const element = document.createElement(tag); element.textContent = text; return element; };
  fetch(`${api}/announcements`, { cache: "no-store", credentials: "omit", redirect: "error", headers: { Accept: "application/json" } })
    .then(async response => { if (!response.ok) throw new Error("Avisos indisponíveis"); return response.json(); })
    .then(({ announcement }) => {
      if (!announcement) return;
      board.dataset.kind = announcement.kind;
      board.replaceChildren(node("p", labels[announcement.kind] || "Aviso"), node("h2", announcement.title), node("p", announcement.message));
      board.hidden = false;
    })
    .catch(() => { board.replaceChildren(node("p", "Não foi possível consultar os avisos agora. Atualize a página para tentar novamente.")); board.hidden = false; });
})();
