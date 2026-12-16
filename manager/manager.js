(() => {
  "use strict";

  const config = window.SHAIYA_PORTAL_CONFIG || {};
  const apiUrl = (config.apiUrl || "").replace(/\/+$/, "");
  let statusNode = document.querySelector("#manager-status");
  const root = document.querySelector("#manager-root");
  const tokenKey = "shaiya-manager-access-token";
  let token = sessionStorage.getItem(tokenKey) || "";
  let selectedRequest = null;
  let currentStatus = "PENDING";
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
      for (const tab of tabs.children) tab.setAttribute("aria-selected", String(tab === downloadTab));
      list.hidden = true;
      detail.style.gridColumn = "1 / -1";
      showDownloadEditor(detail);
    });
    tabs.append(downloadTab);
    main.append(tabs, list, detail);
    root.append(header, main);
    loadRequests(list, detail);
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
