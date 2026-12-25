(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  const api = (window.SHAIYA_PORTAL_CONFIG?.apiUrl || "").replace(/\/+$/, "");
  let rate = null;
  let loading = false;
  const svgNS = "http://www.w3.org/2000/svg";
  const dateLabel = day => /^\d{4}-\d{2}-\d{2}$/.test(day || "") ? day.split("-").reverse().join("/") : "—";
  const units = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  function estimate() {
    const base = Number(byId("economy-base").value);
    const price = Math.ceil(base * 100 / rate);
    byId("economy-estimate").textContent = !rate || !Number.isSafeInteger(base) || base <= 0 ? "Informe um valor válido." : price > 4000000000 ? "Acima do limite de ouro do jogo." : `${integer.format(price)} de ouro`;
  }
  function chart(history) {
    const svg = byId("economy-chart");
    while (svg.lastChild && svg.lastChild.nodeName.toLowerCase() !== "desc") svg.lastChild.remove();
    const maximum = Math.max(1, ...history.map(row => units(row.units)));
    const width = 790 / Math.max(1, history.length);
    history.forEach((row, i) => {
      const group = document.createElementNS(svgNS, "g");
      group.setAttribute("class", "economy-bar"); group.setAttribute("tabindex", "0"); group.setAttribute("role", "button");
      const detail = `${dateLabel(row.day)}: ${integer.format(units(row.units))} unidades em ${integer.format(units(row.transactions))} transações; leilão ${integer.format(units(row.auctionUnits))}, chat ${integer.format(units(row.chatUnits))}.`;
      group.setAttribute("aria-label", detail);
      const rect = document.createElementNS(svgNS, "rect");
      const height = Math.max(3, 175 * units(row.units) / maximum);
      Object.entries({ x: 25 + i * width, y: 205 - height, width: Math.max(8, width - 12), height, rx: 3 }).forEach(([key, value]) => rect.setAttribute(key, String(value)));
      const label = document.createElementNS(svgNS, "text"); label.setAttribute("x", String(25 + i * width)); label.setAttribute("y", "228"); label.textContent = dateLabel(row.day).slice(0, 5);
      const value = document.createElementNS(svgNS, "text"); value.setAttribute("x", String(25 + i * width)); value.setAttribute("y", String(195 - height)); value.textContent = integer.format(units(row.units));
      group.append(rect, label, value);
      const show = () => { byId("economy-chart-detail").textContent = detail; };
      group.addEventListener("click", show); group.addEventListener("focus", show); group.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); show(); } });
      svg.append(group);
    });
  }
  function render(payload) {
    const value = payload.economy;
    const today = value?.today;
    const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (!today || !Number.isInteger(today.rate) || today.rate < 2 || today.rate > 200 || today.day !== localDay) throw new Error("A taxa de hoje ainda não foi publicada pelo servidor.");
    rate = today.rate;
    byId("economy-rate").textContent = `${rate}%`;
    byId("economy-kind").textContent = { bonus: "Dia bônus", black: "Dia negro", normal: "Taxa do dia" }[today.kind] || "Taxa do dia";
    byId("economy-day").textContent = dateLabel(today.day);
    byId("economy-units").textContent = integer.format(units(today.previousUnits));
    byId("economy-transactions").textContent = `${integer.format(units(today.previousTransactions))} transações concluídas ontem.`;
    byId("economy-price-factor").textContent = `${percent.format(10000 / rate)}%`;
    const history = (Array.isArray(value.history) ? value.history : []).slice(-14);
    const body = byId("economy-history"); body.replaceChildren();
    [...history].reverse().forEach(row => {
      const tr = document.createElement("tr");
      [dateLabel(row.day), integer.format(units(row.units)), integer.format(units(row.transactions)), integer.format(units(row.auctionUnits)), integer.format(units(row.chatUnits)), Number.isInteger(row.rate) ? `${row.rate}%` : "—"].forEach(text => { const td = document.createElement("td"); td.textContent = text; tr.append(td); });
      body.append(tr);
    });
    chart(history); estimate(); byId("economy-data").hidden = false;
    const observed = new Date(payload.updatedAt);
    byId("economy-status").textContent = Number.isNaN(observed.getTime()) ? "Taxa publicada pelo servidor." : `Dados atualizados em ${observed.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (São Paulo).`;
  }
  async function refresh() {
    if (loading || document.hidden) return;
    loading = true;
    try {
      const response = await fetch(`${api}/economy`, { cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error("A economia está sendo atualizada. Tente novamente em instantes.");
      render(await response.json());
    } catch (error) {
      rate = null; byId("economy-data").hidden = true;
      byId("economy-status").textContent = error.name === "TimeoutError" ? "O servidor demorou a responder. Tentaremos novamente em um minuto." : error.message || "Não foi possível consultar a economia agora.";
    } finally { loading = false; }
  }
  byId("economy-base").addEventListener("input", estimate);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  refresh(); setInterval(refresh, 60000);
})();
