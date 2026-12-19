(() => {
  "use strict";

  const config = window.SHAIYA_PORTAL_CONFIG || {};
  const apiUrl = (config.apiUrl || "").replace(/\/+$/, "");
  let statusNode = document.querySelector("#manager-status");
  const root = document.querySelector("#manager-root");
  const tokenKey = "shaiya-manager-access-token";
  let token = sessionStorage.getItem(tokenKey) || "";
  let selectedRequest = null;
  let currentStatus = "DASHBOARD";
  let navigation = 0;
  let listTimer;

  const message = (text, error = false) => {
    if (!statusNode) return;
    statusNode.textContent = text;
    statusNode.classList.toggle("error", error);
  };

  function authReady() {
    return Boolean(apiUrl.startsWith("https://"));
  }

  function showLogin(status = "", error = false) {
    root.replaceChildren();
    const panel = el("section", undefined, "panel login-panel");
    panel.append(
      el("p", "Acesso reservado", "eyebrow"),
      el("h1", "Shaiya Amigos"),
      el("p", "Entre com uma conta GM ativa do jogo para revisar pedidos e manter o link de download.")
    );
    const form = el("form", undefined, "manager-login-form");
    const usernameLabel = el("label", "Login da conta GM");
    const username = document.createElement("input");
    username.id = "manager-username";
    username.name = "username";
    username.autocomplete = "username";
    username.maxLength = 18;
    username.required = true;
    usernameLabel.append(username);
    const passwordLabel = el("label", "Senha da conta GM");
    const password = document.createElement("input");
    password.id = "manager-password";
    password.name = "password";
    password.type = "password";
    password.autocomplete = "current-password";
    password.maxLength = 128;
    password.required = true;
    passwordLabel.append(password);
    const submit = el("button", "Entrar", "button button-gold");
    submit.type = "submit";
    form.append(usernameLabel, passwordLabel, submit);
    if (!authReady()) {
      for (const control of form.elements) control.disabled = true;
    }
    form.addEventListener("submit", startLogin);
    statusNode = el("p", status, `status-message${error ? " error" : ""}`);
    statusNode.id = "manager-status";
    statusNode.setAttribute("role", "status");
    statusNode.setAttribute("aria-live", "polite");
    panel.append(form, statusNode, el("a", "Voltar ao portal", "muted"));
    panel.lastChild.href = "../";
    root.append(panel);
  }

  async function startLogin(event) {
    event.preventDefault();
    if (!authReady()) {
      message("O login ainda não foi configurado.", true);
      return;
    }
    const form = event.currentTarget;
    const username = form.querySelector('[name="username"]').value;
    const password = form.querySelector('[name="password"]').value;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const response = await fetch(`${apiUrl}/manager/login`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
        cache: "no-store",
        credentials: "omit",
        redirect: "error"
      });
      const result = await response.json();
      if (!response.ok || !result.token) {
        throw new Error(result.message || "Não foi possível entrar.");
      }
      token = result.token;
      sessionStorage.setItem(tokenKey, token);
      makeShell();
    } catch (error) {
      message(error.message || "Falha ao autenticar.", true);
    } finally {
      form.querySelector('[name="password"]').value = "";
      submit.disabled = false;
    }
  }

  async function api(path, options = {}) {
    let response;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        response = await fetch(`${apiUrl}${path}`, {
      ...options,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers
      },
      cache: "no-store",
      credentials: "omit",
      redirect: "error"
        });
      } catch (error) {
        if ((options.method || "GET") !== "GET" || attempt === 2) {
          throw new Error("Não foi possível conectar à API. Tente novamente em instantes.");
        }
      }
      if (response && response.status !== 429) break;
      if ((options.method || "GET") !== "GET" || attempt === 2) {
        throw new Error("Muitas solicitações. Aguarde alguns segundos e tente novamente.");
      }
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 || response.status === 403) {
      sessionStorage.removeItem(tokenKey);
      token = "";
      showLogin("Sessão inválida ou expirada. Entre novamente.", true);
      throw new Error("Conta sem autorização para gerenciar este portal.");
    }
    if (!response.ok) throw new Error(data.message || "A solicitação não foi concluída.");
    return data;
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function makeShell() {
    navigation++;
    clearTimeout(listTimer);
    root.replaceChildren();
    const header = el("header", undefined, "manager-header");
    const heading = document.createElement("div");
    heading.append(el("p", "Painel privado", "eyebrow"), el("h1", "Shaiya Amigos"));
    statusNode = el("p", "", "status-message");
    statusNode.id = "manager-status";
    statusNode.setAttribute("role", "status");
    statusNode.setAttribute("aria-live", "polite");
    const logout = el("button", "Sair", "button button-outline");
    logout.type = "button";
    logout.addEventListener("click", async () => {
      const activeToken = token;
      sessionStorage.removeItem(tokenKey);
      token = "";
      logout.disabled = true;
      let logoutMessage = "";
      try {
        const response = await fetch(`${apiUrl}/manager/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${activeToken}` },
          cache: "no-store",
          credentials: "omit",
          redirect: "error"
        });
        if (!response.ok) throw new Error("logout request failed");
      } catch {
        logoutMessage = "Sessão removida deste navegador; não foi possível revogá-la no servidor.";
      }
      showLogin(logoutMessage, Boolean(logoutMessage));
    });
    header.append(heading, statusNode, logout);

    const main = el("section", undefined, "manager-main");
    const tabs = el("nav", undefined, "panel manager-tabs");
    tabs.setAttribute("aria-label", "Ferramentas de gerenciamento");
    const list = el("div", undefined, "panel manager-list");
    const detail = el("div", undefined, "panel manager-detail");
    function openTool(value, render, button) {
      clearTimeout(listTimer);
      navigation++;
      currentStatus = value;
      for (const tab of tabs.children) tab.setAttribute("aria-selected", String(tab === button));
      list.hidden = true;
      detail.style.gridColumn = "1 / -1";
      render(detail);
    }
    for (const [label, value, render] of [
      ["Visão geral", "DASHBOARD", showDashboard],
      ["Relatórios e catálogos", "REPORTS", showReports],
      ["Logs globais", "LOGS", showGlobalLogs],
      ["Extratos", "STATEMENTS", showStatements],
      ["Avisos aos jogadores", "ANNOUNCEMENT", showAnnouncementEditor],
      ["Notas de versão", "RELEASES", showReleaseEditor],
      ["Eventos do jogo", "EVENTS", showEventControls],
      ["Leilões", "AUCTIONS", showAuctionManager]
    ]) {
      const button = el("button", label);
      button.type = "button";
      button.setAttribute("aria-selected", String(value === currentStatus));
      button.addEventListener("click", () => openTool(value, render, button));
      tabs.append(button);
    }
    for (const [label, value] of [
      ["Pendentes", "PENDING"],
      ["Aprovados", "APPROVED"],
      ["Em criação", "PROVISIONING"],
      ["Falhas", "FAILED"],
      ["Concluídos", "CREATED"],
      ["Recusados", "REJECTED"]
    ]) {
      const button = el("button", label);
      button.type = "button";
      button.setAttribute("aria-selected", String(value === currentStatus));
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-selected") === "true") return;
        currentStatus = value;
        selectedRequest = null;
        for (const tab of tabs.children) tab.setAttribute("aria-selected", String(tab === button));
        const version = ++navigation;
        clearTimeout(listTimer);
        list.replaceChildren(el("p", "Carregando pedidos…", "empty-state"));
        detail.replaceChildren(el("p", "Selecione um pedido para revisar.", "empty-state"));
        listTimer = setTimeout(() => loadRequests(list, detail, version), 250);
      });
      tabs.append(button);
    }
    const downloadTab = el("button", "Link de download");
    downloadTab.type = "button";
    downloadTab.addEventListener("click", () => {
      if (downloadTab.getAttribute("aria-selected") === "true") return;
      clearTimeout(listTimer);
      navigation++;
      currentStatus = "DOWNLOAD";
      for (const tab of tabs.children) tab.setAttribute("aria-selected", String(tab === downloadTab));
      list.hidden = true;
      detail.style.gridColumn = "1 / -1";
      showDownloadEditor(detail);
    });
    tabs.append(downloadTab);
    main.append(tabs, list, detail);
    root.append(header, main);
    if (["DASHBOARD", "REPORTS", "LOGS", "STATEMENTS", "ANNOUNCEMENT", "RELEASES", "EVENTS", "AUCTIONS", "DOWNLOAD"].includes(currentStatus)) {
      list.hidden = true;
      detail.style.gridColumn = "1 / -1";
      ({ DASHBOARD: showDashboard, REPORTS: showReports, LOGS: showGlobalLogs, STATEMENTS: showStatements, ANNOUNCEMENT: showAnnouncementEditor, RELEASES: showReleaseEditor, EVENTS: showEventControls, AUCTIONS: showAuctionManager, DOWNLOAD: showDownloadEditor })[currentStatus](detail);
    } else loadRequests(list, detail);
  }

  async function loadRequests(list, detail, version = navigation) {
    list.hidden = false;
    detail.style.gridColumn = "";
    list.replaceChildren(el("p", "Carregando pedidos…", "empty-state"));
    detail.replaceChildren(el("p", "Selecione um pedido para revisar.", "empty-state"));
    try {
      const data = await api(`/manager/requests?status=${encodeURIComponent(currentStatus)}`);
      if (version !== navigation) return;
      list.replaceChildren();
      if (!data.requests.length) {
        list.append(el("p", "Nenhum pedido nesta categoria.", "empty-state"));
        return;
      }
      for (const request of data.requests) {
        const row = el("button", undefined, "request-row");
        row.type = "button";
        row.setAttribute("aria-current", String(selectedRequest === request.requestId));
        row.append(el("strong", request.username), el("small", new Date(request.createdAt).toLocaleString("pt-BR")));
        row.addEventListener("click", async () => {
          selectedRequest = request.requestId;
          for (const child of list.children) child.setAttribute("aria-current", String(child === row));
          try {
            const full = await api(`/manager/requests/${encodeURIComponent(request.requestId)}`);
            if (version !== navigation || selectedRequest !== request.requestId) return;
            showRequest(detail, full.request);
          } catch (error) {
            if (version !== navigation) return;
            detail.replaceChildren(el("p", error.message, "error"));
          }
        });
        list.append(row);
      }
    } catch (error) {
      if (version !== navigation) return;
      list.replaceChildren(el("p", error.message, "error"));
    }
  }

  async function changeStatus(request, nextStatus, detail, list) {
    try {
      await api(`/manager/requests/${encodeURIComponent(request.requestId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus })
      });
      currentStatus = nextStatus;
      selectedRequest = request.requestId;
      makeShell();
    } catch (error) {
      detail.append(el("p", error.message, "error"));
    }
  }

  function showRequest(detail, request) {
    detail.replaceChildren();
    detail.append(el("p", request.status, "eyebrow"), el("h2", request.username));
    detail.append(el("p", `E-mail: ${request.email}`));
    detail.append(el("p", `IP de origem: ${request.sourceIp || "Não registrado (pedido antigo)"}`));
    if (request.note) detail.append(el("p", `Lembrança: ${request.note}`));
    detail.append(el("small", `Recebido em ${new Date(request.createdAt).toLocaleString("pt-BR")}`));
    const actions = el("div", undefined, "manager-actions");

    if (request.status === "PENDING") {
      const approve = el("button", "Aprovar", "button button-gold");
      approve.type = "button";
      approve.addEventListener("click", () => changeStatus(request, "APPROVED", detail));
      const reject = el("button", "Recusar", "button button-outline");
      reject.type = "button";
      reject.addEventListener("click", () => changeStatus(request, "REJECTED", detail));
      actions.append(approve, reject);
    } else if (request.status === "APPROVED") {
      detail.append(el("p", "Aguardando o jogador definir a senha em particular. O portal não envia nem mostra a senha ao administrador."));
      const reject = el("button", "Recusar", "button button-outline");
      reject.type = "button";
      reject.addEventListener("click", () => changeStatus(request, "REJECTED", detail));
      actions.append(reject);
    } else if (request.status === "PROVISIONING") {
      detail.append(el("p", "O trabalhador está processando a solicitação. Se permanecer assim por mais de 20 minutos, aguarde o vencimento da mensagem e reabra para uma nova tentativa."));
      const age = Date.now() - new Date(request.updatedAt).getTime();
      if (age >= 20 * 60 * 1000) {
        const retry = el("button", "Reabrir para nova tentativa", "button button-gold");
        retry.type = "button";
        retry.addEventListener("click", () => {
          if (window.confirm("Reabra somente após 20 minutos. Se a conta já tiver sido criada, o jogador deve continuar usando a senha que escolheu na primeira tentativa.")) {
            changeStatus(request, "APPROVED", detail);
          }
        });
        actions.append(retry);
      }
    } else if (request.status === "FAILED") {
      detail.append(el("p", "A criação falhou. Confirme com o jogador em particular antes de reaprovar; ele poderá enviar uma nova senha sem que você a veja."));
      const retry = el("button", "Reaprovar para nova tentativa", "button button-gold");
      retry.type = "button";
      retry.addEventListener("click", () => changeStatus(request, "APPROVED", detail));
      const reject = el("button", "Recusar", "button button-outline");
      reject.type = "button";
      reject.addEventListener("click", () => changeStatus(request, "REJECTED", detail));
      actions.append(retry, reject);
    } else {
      const remove = el("button", "Excluir pedido", "button button-outline");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        if (!window.confirm("Excluir permanentemente os dados pessoais deste pedido?")) return;
        try {
          await api(`/manager/requests/${encodeURIComponent(request.requestId)}`, { method: "DELETE" });
          currentStatus = "PENDING";
          selectedRequest = null;
          makeShell();
        } catch (error) {
          detail.append(el("p", error.message, "error"));
        }
      });
      actions.append(remove);
    }
    detail.append(actions);
  }

  async function showDownloadEditor(detail) {
    const version = navigation;
    detail.replaceChildren(el("p", "Link público", "eyebrow"), el("h2", "Download"));
    try {
      const data = await api("/manager/download");
      if (version !== navigation) return;
      const form = el("form", undefined, "download-settings");
      const titleLabel = el("label", "Texto do botão");
      const title = document.createElement("input");
      title.name = "title";
      title.required = true;
      title.maxLength = 80;
      title.value = data.title || "Ir para o download";
      titleLabel.append(title);
      const urlLabel = el("label", "URL HTTPS");
      const url = document.createElement("input");
      url.name = "url";
      url.type = "url";
      url.required = true;
      url.maxLength = 2048;
      url.placeholder = "https://...";
      url.value = data.downloadUrl || "";
      urlLabel.append(url);
      const save = el("button", "Salvar link", "button button-gold");
      save.type = "submit";
      form.append(titleLabel, urlLabel, save);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        save.disabled = true;
        try {
          const response = await api("/manager/download", {
            method: "PUT",
            body: JSON.stringify({ title: title.value, downloadUrl: url.value })
          });
          detail.append(el("p", response.message, "notice"));
        } catch (error) {
          detail.append(el("p", error.message, "error"));
        } finally {
          save.disabled = false;
        }
      });
      detail.append(form);
    } catch (error) {
      if (version !== navigation) return;
      detail.append(el("p", error.message, "error"));
      const retry = el("button", "Tentar novamente", "button button-outline");
      retry.type = "button";
      retry.addEventListener("click", () => showDownloadEditor(detail));
      detail.append(retry);
    }
  }

  function dateLabel(value) {
    if (!value) return "Não informado";
    const parsed = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("pt-BR");
  }

  function table(headers, rows) {
    const wrapper = el("div", undefined, "report-table-wrap");
    const node = el("table", undefined, "report-table");
    const head = el("thead");
    const heading = el("tr");
    for (const label of headers) { const cell = el("th", label); cell.scope = "col"; heading.append(cell); }
    head.append(heading);
    const body = el("tbody");
    for (const values of rows) {
      const row = el("tr");
      for (const value of values) { const cell = el("td"); cell.append(value instanceof Node ? value : document.createTextNode(String(value ?? "—"))); row.append(cell); }
      body.append(row);
    }
    node.append(head, body);
    wrapper.append(node);
    return wrapper;
  }

  async function showDashboard(detail) {
    const version = navigation;
    detail.replaceChildren(el("p", "Administração", "eyebrow"), el("h2", "Visão geral"));
    const output = el("div");
    const refresh = el("button", "Atualizar dados", "button button-outline");
    refresh.type = "button";
    refresh.addEventListener("click", () => showDashboard(detail));
    detail.append(refresh, output);
    refresh.disabled = true;
    try {
      const data = await api("/manager/dashboard");
      if (version !== navigation) return;
      const info = data.overview;
      if (data.stale) output.append(el("p", "Coleta atrasada ou indisponível. Os números abaixo podem estar desatualizados.", "error"));
      output.append(el("p", `Última coleta: ${dateLabel(data.updatedAt)}. Atualização da coleta a cada 2 minutos.`));
      if (info) {
        const cards = el("div", undefined, "metric-grid");
        for (const [label, value] of [["Contas conectadas", info.onlineCount], ["Contas cadastradas", info.accounts], ["Personagens ativos", info.characters], ["Itens no catálogo", info.items], ["Mobs no catálogo", info.mobs]]) {
          const card = el("article", undefined, "metric-card");
          card.append(el("strong", String(value)), el("span", label)); cards.append(card);
        }
        output.append(cards, el("h3", "Serviços"));
        const names = { "gx-login": "Login", "gx-world": "Mundo", "gx-portal-auth": "Autenticação GM", "gx-account-worker": "Criação de contas" };
        output.append(table(["Serviço", "Estado na última coleta"], Object.entries(info.services || {}).map(([name, state]) => [names[name] || name, state === "active" ? "Disponível" : `Atenção: ${state}`])));
        output.append(el("h3", "Contas conectadas"), el("p", info.characterScope, "muted"));
        output.append(info.online.length ? table(["ID da conta", "Login", "Conectada desde"], info.online.map(row => [row.id, row.login, dateLabel(row.loginAt)])) : el("p", "Nenhuma conta conectada na última coleta."));
        if (info.livePlayers) {
          output.append(el("h3", "Personagens no mundo"), el("p", `Estado observado em ${dateLabel(info.liveUpdatedAt)}.`));
          output.append(table(["ID", "Personagem", "Nível", "Mapa", "X/Z", "Última solicitação"], info.livePlayers.map(row => [row.id, row.name, row.level, friendlyId(row.mapName, row.mapId), `${row.x.toFixed(1)}/${row.z.toFixed(1)}`, row.lastActivity ? `${row.lastActivity.message} · ${dateLabel(row.lastActivity.at)}` : "Sem atividade recente registrada"])));
        }
        output.append(el("p", info.activityScope, "muted"));
      } else output.append(el("p", "Aguardando a primeira coleta do servidor."));
      output.append(el("h3", "Pedidos de cadastro"));
      const labels = { PENDING: "Pendentes", APPROVED: "Aprovados", PROVISIONING: "Em criação", CREATED: "Concluídos", REJECTED: "Recusados", FAILED: "Falhas" };
      output.append(table(["Situação", "Quantidade"], Object.entries(data.requests).map(([status, row]) => [labels[status], `${row.count}${row.complete ? "" : "+"}`])));
    } catch (error) { if (version === navigation) output.append(el("p", error.message, "error")); }
    finally { refresh.disabled = false; }
  }

  function friendlyId(name, id) { return `${name || "Não identificado"} (#${id})`; }

  function downloadJSON(name, value) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], {type: "application/json;charset=utf-8"}));
    const link = el("a"); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function itemTable(items) {
    return table(["Item", "ID", "Quantidade", "Bolsa", "Posição", "Qualidade", "Lapis", "Craft", "UID"], (items || []).map(item => [item.name, item.id, item.Count,
      item.Bag === 0 ? "Equipado" : item.Bag ?? "Baú", item.Slot, item.Quality,
      (item.gemNames || item.Gems || [item.Gem1,item.Gem2,item.Gem3,item.Gem4,item.Gem5,item.Gem6]).filter(Boolean).join(", ") || "—", item.CraftName || item.Craftname || "—", item.uid]));
  }

  function showStatements(detail, initialKind = "character", initialId = "") {
    const version = navigation;
    detail.replaceChildren(el("p", "Consulta reservada à moderação", "eyebrow"), el("h2", "Extratos de personagem e conta"));
    const form = el("form", undefined, "report-filters");
    const kindLabel = el("label", "Extrato"); const kind = el("select");
    for (const [value,text] of [["character","Personagem"],["account","Conta"]]) {const option=el("option",text);option.value=value;kind.append(option);}
    kind.value=initialKind;kindLabel.append(kind);
    const idLabel=el("label","ID");const id=el("input");id.type="number";id.min="1";id.max="4294967295";id.required=true;id.value=initialId;idLabel.append(id);
    const submit=el("button","Consultar","button button-gold");submit.type="submit";
    const output=el("div");output.setAttribute("aria-live","polite");form.append(kindLabel,idLabel,submit);detail.append(form,output);
    form.addEventListener("submit",async event => {
      event.preventDefault();submit.disabled=true;output.replaceChildren(el("p","Consultando…"));
      try {
        const data=await api(`/manager/statements?${new URLSearchParams({kind:kind.value,id:id.value})}`);
        if(version!==navigation)return;
        const record=data.statement;
        output.replaceChildren(el("h3",record.name || record.login),el("p",`Coleta: ${dateLabel(data.updatedAt)} · ${record.source}.`));
        if(data.stale)output.append(el("p","Coleta atrasada: este extrato pode estar desatualizado.","error"));
        if(record.observedAt)output.append(el("p",`Estado online observado em ${dateLabel(record.observedAt)}.`));
        if(data.kind==="character") {
          output.append(table(["Campo","Valor"],[
            ["Personagem / conta",`${record.id} / ${record.accountId}`],["Nível",record.level],
            ["Classe",friendlyId(record.jobName,record.job)],["Mapa",friendlyId(record.mapName,record.mapId)],
            ["Ouro",record.gold],["Força",record.strength],["Destreza",record.dexterity],["Resistência",record.reaction],
            ["Inteligência",record.intelligence],["Sabedoria",record.wisdom],["Sorte",record.luck],
            ["Pontos de atributo livres",record.statPoints],["Pontos de habilidade livres",record.skillPoints]
          ]),el("h3","Mochila e equipamentos"),itemTable(record.items));
        } else {
          output.append(el("p",`${record.characters.length} personagens ativos · Ouro no baú: ${record.storedGold}.`),
            table(["ID","Personagem","Nível","Classe","Mapa"],record.characters.map(row=>[row.id,row.name,row.level,row.jobName,friendlyId(row.mapName,row.mapId)])),
            el("h3","Baú compartilhado"),itemTable(record.stored));
        }
        const save=el("button","Baixar extrato completo (JSON)","button button-outline");save.type="button";
        save.addEventListener("click",()=>downloadJSON(`shaiya-extrato-${data.kind}-${id.value}.json`,data));output.append(save);
      } catch(error) {if(version===navigation)output.replaceChildren(el("p",error.message,"error"));}
      finally {submit.disabled=false;}
    });
    if(initialId)form.requestSubmit();
  }

  function showGlobalLogs(detail) {
    const version=navigation;
    detail.replaceChildren(el("p","Administração", "eyebrow"),el("h2","Logs globais"),el("p","Consulte até 24 horas por vez nos últimos 7 dias. A coleta é periódica e começa após a atualização. Conteúdo privado e credenciais são omitidos."));
    const form=el("form",undefined,"report-filters");
    const now=new Date();const localDate=value=>new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,16);
    const startLabel=el("label","Início (seu horário local)");const start=el("input");start.type="datetime-local";start.required=true;start.value=localDate(new Date(now-30*60000));startLabel.append(start);
    const endLabel=el("label","Fim (seu horário local)");const end=el("input");end.type="datetime-local";end.required=true;end.value=localDate(now);endLabel.append(end);
    const submit=el("button","Consultar","button button-gold");submit.type="submit";
    const recent=el("button","Últimos 30 minutos","button button-outline");recent.type="button";
    const save=el("button","Baixar intervalo completo (JSON)","button button-outline");save.type="button";
    const output=el("div");output.setAttribute("aria-live","polite");
    form.append(startLabel,endLabel,submit,recent,save);detail.append(form,output);
    const params=()=>new URLSearchParams({start:new Date(start.value).toISOString(),end:new Date(end.value).toISOString()});
    let running=false;
    async function run(exportAll) {
      if(running)return;running=true;submit.disabled=save.disabled=recent.disabled=true;
      const records=[];const seen=new Set();let cursor;let archivedThrough;
      try {
        const query=params();
        do {
          if(cursor)query.set("cursor",cursor);
          const data=await api(`/manager/logs?${query}`);
          if(version!==navigation)return;
          for(const row of data.records) {const key=row.id || JSON.stringify(row);if(!seen.has(key)){seen.add(key);records.push(row);}}
          cursor=data.nextCursor;
          archivedThrough=data.archivedThrough;
          output.replaceChildren(el("p",`${records.length} registros carregados${cursor ? "…" : "."}`));
          if(cursor)await new Promise(resolve=>setTimeout(resolve,550));
          if(records.length>100000)throw new Error("Intervalo grande demais. Reduza o período para concluir a exportação.");
        } while(cursor);
        if(exportAll)downloadJSON(`shaiya-logs-${new Date().toISOString().replaceAll(":","-")}.json`,{start:query.get("start"),end:query.get("end"),archivedThrough,records});
        if(archivedThrough)output.append(el("p",`Arquivo atualizado até ${dateLabel(archivedThrough)}.`));
        output.append(records.length ? table(["Quando","Serviço","Nível","Registro"],records.slice(-500).map(row=>[dateLabel(row.at),row.service,row.level,row.message])) : el("p","Nenhum registro arquivado nesse intervalo."));
        if(records.length>500)output.append(el("p","A tela mostra os últimos 500 registros. O download contém o intervalo completo."));
      } catch(error) {if(version===navigation)output.replaceChildren(el("p",error.message,"error"));}
      finally {running=false;submit.disabled=save.disabled=recent.disabled=false;}
    }
    form.addEventListener("submit",event=>{event.preventDefault();run(false);});
    save.addEventListener("click",()=>{if(form.reportValidity())run(true);});
    recent.addEventListener("click",()=>{const date=new Date();start.value=localDate(new Date(date-30*60000));end.value=localDate(date);run(false);});
  }

  function showReports(detail) {
    const version = navigation;
    let sequence = 0;
    let timer;
    let page = 1;
    detail.replaceChildren(el("p", "Consulta administrativa", "eyebrow"), el("h2", "Relatórios e catálogos"));
    const form = el("form", undefined, "report-filters");
    const selectLabel = el("label", "Relatório");
    const select = el("select");
    select.setAttribute("aria-label", "Relatório");
    for (const [value, label] of [["characters", "Personagens"], ["accounts", "Contas"], ["activity", "Histórico de acessos"], ["items", "Itens"], ["mobs", "Mobs e locais"]]) { const option = el("option", label); option.value = value; select.append(option); }
    selectLabel.append(select);
    const searchLabel = el("label", "Nome, login, nível ou ID (#123 para ID exato)");
    const search = el("input"); search.type = "search"; search.maxLength = 100; searchLabel.append(search);
    const onlineLabel = el("label", "Somente contas conectadas"); const online = el("input"); online.type = "checkbox"; onlineLabel.prepend(online);
    const submit = el("button", "Consultar", "button button-gold"); submit.type = "submit";
    form.append(selectLabel, searchLabel, onlineLabel, submit);
    const output = el("div"); output.setAttribute("aria-live", "polite");
    detail.append(form, output);
    async function load() {
      clearTimeout(timer);
      const request = ++sequence;
      const dataset = select.value;
      submit.disabled = true;
      output.replaceChildren(el("p", "Carregando relatório…"));
      try {
        const params = new URLSearchParams({ dataset, q: search.value, page: String(page) });
        if (online.checked) params.set("online", "true");
        const data = await api(`/manager/reports?${params}`);
        if (version !== navigation || request !== sequence) return;
        output.replaceChildren(el("p", `${data.total} resultados · coleta: ${dateLabel(data.updatedAt)}`), el("p", data.scope, "muted"));
        const columns = {
          characters: [["id", "ID"], ["name", "Personagem"], ["accountId", "ID da conta"], ["login", "Login"], ["level", "Nível"], ["job", "Classe (ID)"], ["mapId", "Mapa salvo"], ["gold", "Ouro salvo"]],
          accounts: [["id", "ID da conta"], ["login", "Login"], ["characters", "Personagens"], ["status", "Status (ID)"], ["createdAt", "Cadastro"]],
          activity: [["id", "ID do registro"], ["at", "Quando"], ["accountId", "ID da conta"], ["login", "Login"], ["message", "Atividade"]],
          items: [["id", "ItemID"], ["rowId", "RowID"], ["name", "Item"], ["type", "Tipo"], ["typeId", "TypeID"], ["level", "Nível mínimo"], ["grade", "Grade"]],
          mobs: [["id", "MobID"], ["rowId", "RowID"], ["name", "Mob"], ["level", "Nível"], ["hp", "HP"], ["exp", "Experiência"]]
        }[dataset];
        const records = data.records.map(record => {
          const values = columns.map(([key]) => ["at", "createdAt"].includes(key) ? dateLabel(record[key]) : key === "job" ? friendlyId(record.jobName,record[key]) : key === "mapId" ? friendlyId(record.mapName,record[key]) : key === "status" ? friendlyId(record.statusName,record[key]) : record[key]);
          const details = el("details"); details.append(el("summary", "Ver detalhes"));
          if (["characters","accounts"].includes(dataset)) {
            const statement=el("button","Abrir extrato completo","button button-outline");statement.type="button";
            statement.addEventListener("click",()=>showStatements(detail,dataset==="characters"?"character":"account",String(record.id)));details.append(statement);
          }
          if (dataset === "characters") details.append(el("p", `Raça: ${friendlyId(record.raceName,record.race)} · Modo: ${friendlyId(record.modeName,record.mode)} · X/Z salvos: ${record.x}/${record.z} · Kills/mortes: ${record.kills}/${record.deaths} · Conta ${record.accountOnline ? "conectada" : "desconectada"} · Moderação: ${record.moderator ? "sim" : "não"}`));
          if (dataset === "accounts") details.append(el("p", `Conta ${record.online ? "conectada" : "desconectada"} · Moderação: ${record.moderator ? "sim" : "não"}`));
          if (dataset === "mobs") {
            details.append(el("p", "Centros aproximados das áreas de nascimento; X/Z nas coordenadas internas do servidor."));
            details.append(record.locations.length ? table(["Mapa", "Quantidade", "X", "Z"], record.locations.map(row => [friendlyId(row.mapName,row.mapId), row.count, row.x, row.z])) : el("p", "Sem área de nascimento nos mapas consultados."));
            details.append(el("p", `Grades de drop configuradas: ${record.drops.map(drop => `${drop.grade} (taxa bruta ${drop.rate})`).join(", ") || "nenhuma"}.`));
          }
          if (dataset === "items") {
            details.append(el("p", `Compra/venda (definição): ${record.buy}/${record.sell} · Slots: ${record.slots} · Facção (ID): ${record.country}`));
            if(record.globalSources)details.append(el("p",record.globalSources));
            details.append(el("p", "Mobs associados pela grade de drop. Consulte o mob para ver os mapas; não inclui todas as regras globais."));
            const links = el("div", undefined, "catalog-links");
            for (const id of record.mobIdsByGrade) { const button = el("button", `Mob #${id}`); button.type = "button"; button.addEventListener("click", () => { select.value = "mobs"; search.value = `#${id}`; online.checked = false; page = 1; load(); }); links.append(button); }
            details.append(links.childNodes.length ? links : el("p", "Sem vínculo direto por grade; pode vir de outras fontes."));
          }
          if (dataset !== "activity") values.push(details);
          return values;
        });
        const headers = columns.map(([, label]) => label); if (dataset !== "activity") headers.push("Detalhes");
        output.append(records.length ? table(headers, records) : el("p", "Nenhum resultado encontrado."));
        const controls = el("div", undefined, "manager-actions");
        for (const [label, delta] of [["Anterior", -1], ["Próxima", 1]]) { const button = el("button", label, "button button-outline"); button.type = "button"; button.disabled = delta < 0 ? page <= 1 : page * data.pageSize >= data.total; button.addEventListener("click", () => { page += delta; load(); }); controls.append(button); }
        controls.append(el("span", `Página ${page} de ${Math.max(1, Math.ceil(data.total / data.pageSize))}`));
        const csv = el("button", "Exportar esta página (CSV)", "button button-outline"); csv.type = "button";
        csv.addEventListener("click", () => {
          const escape = value => { let text = String(value ?? ""); if (/^[=+@\-\t\r\n]/.test(text)) text = "'" + text; return `"${text.replaceAll('"', '""')}"`; };
          const lines = [columns.map(([, label]) => label), ...data.records.map(record => columns.map(([key]) => record[key]))];
          const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.map(row => row.map(escape).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
          const link = el("a"); link.href = url; link.download = `shaiya-${dataset}-pagina-${page}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
        controls.append(csv); output.append(controls);
      } catch (error) { if (version === navigation && request === sequence) output.replaceChildren(el("p", error.message, "error")); }
      finally { if (request === sequence) submit.disabled = false; }
    }
    form.addEventListener("submit", event => { event.preventDefault(); page = 1; load(); });
    select.addEventListener("change", () => { online.disabled = !["accounts", "characters"].includes(select.value); page = 1; load(); });
    online.addEventListener("change", () => { page = 1; load(); });
    search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { if (version === navigation) { page = 1; load(); } }, 500); });
    load();
  }

  async function showAnnouncementEditor(detail) {
    const version = navigation;
    detail.replaceChildren(el("p", "Comunicação pública", "eyebrow"), el("h2", "Quadro de avisos"));
    try {
      const data = await api("/manager/announcement");
      if (version !== navigation) return;
      const notice = data.announcement;
      const form = el("form", undefined, "download-settings");
      const fields = {};
      for (const [key, label, tag, limit] of [["title", "Título", "input", 100], ["message", "Mensagem aos jogadores", "textarea", 2000]]) {
        const fieldLabel = el("label", label); const input = el(tag); input.maxLength = limit; input.value = notice[key] || ""; fieldLabel.append(input); form.append(fieldLabel); fields[key] = input;
      }
      const kindLabel = el("label", "Tipo de aviso"); const kind = el("select");
      for (const [value, label] of [["information", "Informação"], ["update", "Atualização"], ["maintenance", "Manutenção"], ["unavailable", "Serviço indisponível"]]) { const option = el("option", label); option.value = value; kind.append(option); }
      kind.value = notice.kind; kindLabel.append(kind);
      const publishedLabel = el("label", "Exibir no portal para os jogadores"); const published = el("input"); published.type = "checkbox"; published.checked = notice.published; publishedLabel.prepend(published);
      const preview = el("section", undefined, "announcement-preview");
      const renderPreview = () => preview.replaceChildren(el("strong", fields.title.value || "Prévia do título"), el("p", fields.message.value || "Prévia da mensagem"));
      for (const field of Object.values(fields)) field.addEventListener("input", renderPreview); renderPreview();
      const save = el("button", "Salvar aviso", "button button-gold"); save.type = "submit";
      const feedback = el("p"); feedback.setAttribute("role", "status");
      form.append(kindLabel, publishedLabel, preview, save, feedback);
      form.addEventListener("submit", async event => { event.preventDefault(); save.disabled = true; try {
        const result = await api("/manager/announcement", { method: "PUT", body: JSON.stringify({ title: fields.title.value, message: fields.message.value, kind: kind.value, published: published.checked }) });
        feedback.textContent = result.message; feedback.className = "notice";
      } catch (error) { feedback.textContent = error.message; feedback.className = "error"; } finally { save.disabled = false; } });
      detail.append(el("p", "Texto simples, sem HTML. O aviso aparece no portal após salvar com a opção de exibição marcada."), form);
    } catch (error) { if (version === navigation) detail.append(el("p", error.message, "error")); }
  }

  async function showReleaseEditor(detail) {
    const view = navigation;
    detail.replaceChildren(el("p", "Comunicação com os jogadores", "eyebrow"), el("h2", "Notas de versão"), el("p", "Escreva um resumo curto e a nota completa. Publicar uma nota altera somente o portal; não instala uma versão do jogo."));
    const region = el("div"); detail.append(region);
    try {
      const data = await api("/manager/releases");
      if (view !== navigation) return;
      const list = el("div", undefined, "release-editor-list");
      const editor = el("div"); region.append(list, editor);
      function edit(release = {}) {
        let revision = release.revision || "";
        const form = el("form", undefined, "download-settings release-editor");
        const fields = {};
        for (const [key, label, tag, limit] of [["version", "Versão (ex.: 1.0.3)", "input", 20], ["title", "Título da atualização", "input", 100], ["summary", "Resumo para o aviso compacto", "textarea", 350], ["notes", "Nota completa", "textarea", 12000]]) {
          const labelNode = el("label", label); const input = el(tag); input.name = key; input.value = release[key] || ""; input.required = true; input.maxLength = limit;
          if (tag === "textarea") input.rows = key === "notes" ? 16 : 3;
          if (key === "version") { input.readOnly = Boolean(release.version); input.pattern = "[0-9]+\\.[0-9]+\\.[0-9]+"; }
          labelNode.append(input); form.append(labelNode); fields[key] = input;
        }
        const publishLabel = el("label", "Publicar para os jogadores"); const published = el("input"); published.type = "checkbox"; published.checked = Boolean(release.published); publishLabel.prepend(published);
        const save = el("button", "Salvar nota", "button button-gold"); save.type = "submit";
        const feedback = el("p"); feedback.setAttribute("role", "status");
        const preview = el("section", undefined, "announcement-preview");
        function render() { preview.replaceChildren(el("strong", fields.title.value || "Título"), el("p", fields.summary.value || "Resumo"), el("small", published.checked ? "Será exibida no portal" : "Rascunho privado")); }
        for (const input of [...Object.values(fields), published]) input.addEventListener("input", render); render();
        form.append(publishLabel, preview, save, feedback);
        form.addEventListener("submit", async event => {
          event.preventDefault(); save.disabled = true;
          try {
            const body = { title: fields.title.value, summary: fields.summary.value, notes: fields.notes.value, published: published.checked, revision };
            const result = await api(`/manager/releases/${encodeURIComponent(fields.version.value.trim())}`, { method: "PUT", body: JSON.stringify(body) });
            revision = result.release.revision; fields.version.readOnly = true; feedback.textContent = result.message; feedback.className = "notice";
            const index = data.releases.findIndex(row => row.version === result.release.version);
            if (index < 0) data.releases.unshift(result.release); else data.releases[index] = result.release;
            renderList();
          } catch (error) { feedback.textContent = error.message; feedback.className = "error"; }
          finally { save.disabled = false; }
        });
        editor.replaceChildren(form);
      }
      function renderList() {
        const add = el("button", "Nova nota de versão", "button button-outline"); add.type = "button"; add.addEventListener("click", () => edit());
        list.replaceChildren(add);
        for (const release of data.releases) {
          const button = el("button", `${release.version} · ${release.title} · ${release.published ? "Publicada" : "Rascunho"}`, "request-row"); button.type = "button"; button.addEventListener("click", () => edit(release)); list.append(button);
        }
      }
      renderList(); edit(data.releases[0]);
    } catch (error) { if (view === navigation) region.replaceChildren(el("p", error.message, "error")); }
  }

  async function showEventControls(detail) {
    const version = navigation;
    detail.replaceChildren(
      el("p", "Controles do servidor", "eyebrow"),
      el("h2", "Eventos do jogo"),
      el("p", "As ações são enviadas ao World por uma fila autenticada. Clima dura 10 minutos; o GRB é aberto por 60 minutos. Um chefe já ativo não será reiniciado.")
    );
    try {
      const catalog = await api("/manager/events/catalog");
      if (version !== navigation) return;
      if (catalog.available === false) {
        detail.append(el("p", catalog.message || "Controle de eventos aguardando a atualização conjunta do jogo.", "notice"));
        return;
      }
      const form = el("form", undefined, "download-settings");
      const typeLabel = el("label", "Evento");
      const type = document.createElement("select");
      type.name = "type";
      for (const [value, label] of [
        ["weather", "Clima"],
        ["grb", "Iniciar GRB"],
        ["boss", "Chefe de dungeon"],
        ["notice", "Aviso global"]
      ]) {
        const option = el("option", label);
        option.value = value;
        if (value === "boss" && !catalog.bosses.length) option.disabled = true;
        type.append(option);
      }
      typeLabel.append(type);

      const weatherLabel = el("label", "Clima");
      const weather = document.createElement("select");
      for (const [value, label] of [["0", "Restaurar clima agendado"], ["1", "Chuva (10 minutos)"], ["2", "Neve (10 minutos)"]]) {
        const option = el("option", label);
        option.value = value;
        weather.append(option);
      }
      weatherLabel.append(weather);

      const bossLabel = el("label", "Chefe configurado");
      const boss = document.createElement("select");
      for (const option of catalog.bosses) {
        const mapLabel = option.mapName ? `${option.mapName} (#${option.mapId})` : `Mapa ${option.mapId}`;
        const item = el("option", `${mapLabel} · mob ${option.mobId} · evento ${option.key}`);
        item.value = `${option.mapId}:${option.key}`;
        boss.append(item);
      }
      bossLabel.append(boss);

      const noticeLabel = el("label", "Mensagem para os jogadores");
      const notice = document.createElement("input");
      notice.name = "message";
      notice.maxLength = 300;
      notice.required = true;
      noticeLabel.append(notice);
      const submit = el("button", "Iniciar evento", "button button-gold");
      submit.type = "submit";
      const feedback = el("div");
      const history = el("div");
      const refresh = el("button", "Consultar resultados", "button button-outline"); refresh.type = "button";
      async function refreshHistory() {
        refresh.disabled = true;
        try { const result = await api("/manager/events/status"); if (version !== navigation) return;
          const labels = { PENDING: "Na fila", PROCESSING: "Executando", DONE: "Concluído", FAILED: "Falhou" };
          history.replaceChildren(el("h3", "Últimas solicitações"), table(["Nº", "Evento", "Estado", "Resultado", "Atualizado"], result.events.map(row => [row.id, row.kind, labels[row.status] || row.status, row.result || "Aguardando execução", dateLabel(row.updatedAt)])));
        } catch (error) { if (version === navigation) history.replaceChildren(el("p", error.message, "error")); }
        finally { refresh.disabled = false; }
      }
      refresh.addEventListener("click", refreshHistory);
      function updateFields() {
        weatherLabel.hidden = type.value !== "weather";
        bossLabel.hidden = type.value !== "boss";
        noticeLabel.hidden = type.value !== "notice";
        boss.required = type.value === "boss";
        notice.required = type.value === "notice";
        submit.textContent = type.value === "notice" ? "Enviar aviso" : "Iniciar evento";
      }
      type.addEventListener("change", updateFields);
      updateFields();
      form.append(typeLabel, weatherLabel, bossLabel, noticeLabel, submit);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!window.confirm("Enviar esta ação ao jogo agora? Ela pode afetar os jogadores conectados.")) return;
        submit.disabled = true;
        feedback.replaceChildren();
        let payload = { type: type.value };
        if (type.value === "weather") payload.weather = Number(weather.value);
        if (type.value === "boss") {
          const [mapId, bossKey] = boss.value.split(":").map(Number);
          payload = { type: "boss", mapId, bossKey };
        }
        if (type.value === "notice") payload.message = notice.value;
        try {
          const result = await api("/manager/events", {
            method: "POST",
            body: JSON.stringify(payload)
          });
          feedback.append(el("p", `Solicitação de evento #${result.eventId} enviada à fila do servidor.`, "notice"));
          notice.value = "";
          refreshHistory();
        } catch (error) {
          feedback.append(el("p", error.message, "error"));
        } finally {
          submit.disabled = false;
        }
      });
      detail.append(form, feedback, refresh, history);
      refreshHistory();
    } catch (error) {
      if (version !== navigation) return;
      detail.append(el("p", error.message, "error"));
      const retry = el("button", "Tentar novamente", "button button-outline");
      retry.type = "button";
      retry.addEventListener("click", () => showEventControls(detail));
      detail.append(retry);
    }
  }

  async function showAuctionManager(detail) {
    const version = navigation;
    let page = 0;
    let selectedCharacterID = 0;
    detail.replaceChildren(
      el("p", "Moderação", "eyebrow"),
      el("h2", "Compras no leilão"),
      el("p", "A compra usa o buyout e debita o personagem selecionado. O item vai para a caixa de leilão dele; o vendedor recebe o pagamento líquido normal. A conta GM precisa estar desconectada do jogo.")
    );
    const feedback = el("p");
    feedback.setAttribute("role", "status");
    const region = el("div");
    detail.append(feedback, region);

    async function load() {
      region.replaceChildren(el("p", "Carregando leilões…", "empty-state"));
      try {
        const catalog = await api(`/manager/auctions?page=${page}`);
        if (version !== navigation) return;
        const characters = Array.isArray(catalog.characters) ? catalog.characters : [];
        const available = characters.filter(character => character.available);
        if (!available.some(character => character.id === selectedCharacterID)) {
          selectedCharacterID = available.length ? available[0].id : 0;
        }
        const buyer = document.createElement("select");
        buyer.name = "characterId";
        buyer.required = true;
        for (const character of characters) {
          const label = `${character.name} · ${Number(character.money).toLocaleString("pt-BR")} ouro${character.available ? "" : " · desconecte a conta GM"}`;
          const option = el("option", label);
          option.value = String(character.id);
          option.disabled = !character.available;
          buyer.append(option);
        }
        if (!characters.length) {
          const option = el("option", "Nenhum personagem nesta conta GM");
          option.disabled = true;
          buyer.append(option);
        }
        if (selectedCharacterID) buyer.value = String(selectedCharacterID);
        buyer.addEventListener("change", () => { selectedCharacterID = Number(buyer.value); });
        const buyerLabel = el("label", "Personagem pagador");
        buyerLabel.append(buyer);
        const availability = el("p", available.length
          ? "O saldo mostrado vem do último estado salvo."
          : "Nenhum personagem disponível: desconecte a conta GM do jogo para comprar.");
        const listings = Array.isArray(catalog.listings) ? catalog.listings : [];
        const rows = listings.map(listing => {
          const buy = el("button", "Comprar", "button button-gold");
          buy.type = "button";
          buy.disabled = available.length === 0;
          buy.addEventListener("click", async () => {
            const character = available.find(row => row.id === Number(buyer.value));
            if (!character) {
              feedback.textContent = "Selecione um personagem GM desconectado.";
              feedback.className = "error";
              return;
            }
            const price = Number(listing.buyout).toLocaleString("pt-BR");
            if (!window.confirm(`Comprar ${listing.count}x ${listing.name} por ${price} de ouro usando ${character.name}?`)) return;
            buy.disabled = true;
            try {
              const result = await api("/manager/auctions/buy", {
                method: "POST",
                body: JSON.stringify({ characterId: character.id, auctionId: listing.id, version: listing.version })
              });
              feedback.textContent = result.message;
              feedback.className = "notice";
              await load();
            } catch (error) {
              feedback.textContent = error.message;
              feedback.className = "error";
            } finally {
              buy.disabled = false;
            }
          });
          return [
            `${listing.count}x ${listing.name}`,
            listing.seller,
            `${Number(listing.price).toLocaleString("pt-BR")} ouro`,
            `${Number(listing.buyout).toLocaleString("pt-BR")} ouro`,
            new Date(Number(listing.ends) * 1000).toLocaleString("pt-BR"),
            buy
          ];
        });
        const pagination = el("div", undefined, "manager-actions");
        const previous = el("button", "Anterior", "button button-outline");
        previous.type = "button";
        previous.disabled = page === 0;
        previous.addEventListener("click", () => { page--; load(); });
        const next = el("button", "Próxima", "button button-outline");
        next.type = "button";
        next.disabled = !catalog.more;
        next.addEventListener("click", () => { page++; load(); });
        pagination.append(previous, el("span", `Página ${page + 1}`), next);
        region.replaceChildren(
          buyerLabel,
          availability,
          listings.length
            ? table(["Item", "Vendedor", "Lance atual", "Buyout", "Encerra", "Ação"], rows)
            : el("p", "Nenhum leilão ativo nesta página.", "empty-state"),
          pagination
        );
      } catch (error) {
        if (version !== navigation) return;
        const retry = el("button", "Tentar novamente", "button button-outline");
        retry.type = "button";
        retry.addEventListener("click", load);
        region.replaceChildren(el("p", error.message, "error"), retry);
      }
    }

    await load();
  }

  async function initialize() {
    showLogin();
    if (!authReady()) {
      message("O acesso administrativo ainda não está habilitado.", true);
      return;
    }
    if (token) {
      makeShell();
    }
  }

  initialize();
})();
