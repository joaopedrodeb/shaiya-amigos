(() => {
  "use strict";

  const config = window.SHAIYA_PORTAL_CONFIG || {};
  const apiUrl = (config.apiUrl || "").replace(/\/+$/, "");
  const form = document.querySelector("#request-form");
  const status = document.querySelector("#request-status");
  const downloadLink = document.querySelector("#download-link");
  const downloadPlaceholder = document.querySelector("#download-placeholder");
  const tracking = document.querySelector("#request-tracking");
  const requestIdInput = document.querySelector("#tracking-request-id");
  const claimTokenInput = document.querySelector("#tracking-claim-token");
  const trackingStatus = document.querySelector("#tracking-status");
  const passwordForm = document.querySelector("#account-password-form");
  const trackingKey = "shaiya-amigos-request";

  const showStatus = (message, isError = false) => {
    status.textContent = message;
    status.classList.toggle("error", isError);
  };

  if (!apiUrl) {
    for (const control of form.elements) control.disabled = true;
    for (const control of passwordForm.elements) control.disabled = true;
    document.querySelector("#check-request-status").disabled = true;
    showStatus("As solicitações de acesso ainda não estão habilitadas.");
  }

  async function loadDownload() {
    if (!apiUrl) return;
    try {
      const response = await fetch(`${apiUrl}/download`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Não foi possível consultar o link de download.");
      const data = await response.json();
      if (typeof data.downloadUrl !== "string" || !data.downloadUrl) return;
      const url = new URL(data.downloadUrl);
      if (url.protocol !== "https:") return;
      downloadLink.href = url.href;
      downloadLink.textContent = data.title || "Ir para o download";
      downloadLink.hidden = false;
      downloadPlaceholder.hidden = true;
    } catch (error) {
      downloadPlaceholder.textContent = "Não foi possível carregar o link agora. Tente novamente mais tarde.";
    }
  }

  function saveTracking(requestId, claimToken) {
    requestIdInput.value = requestId;
    claimTokenInput.value = claimToken;
    tracking.hidden = false;
    try {
      localStorage.setItem(trackingKey, JSON.stringify({ requestId, claimToken }));
    } catch {
      trackingStatus.textContent = "Salve o protocolo e o código privado; este navegador não permite guardá-los.";
    }
  }

  function showTrackingStatus(message, isError = false) {
    trackingStatus.textContent = message;
    trackingStatus.classList.toggle("error", isError);
  }

  async function checkRequestStatus() {
    const requestId = requestIdInput.value.trim();
    const claimToken = claimTokenInput.value.trim();
    if (!apiUrl) {
      showTrackingStatus("A consulta de pedidos ainda não está habilitada.", true);
      return;
    }
    if (!requestId || !claimToken) {
      showTrackingStatus("Informe o protocolo e o código privado.", true);
      return;
    }
    const button = document.querySelector("#check-request-status");
    button.disabled = true;
    try {
      const response = await fetch(`${apiUrl}/requests/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ requestId, claimToken })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível consultar o pedido.");
      const messages = {
        PENDING: "Seu pedido está aguardando análise.",
        APPROVED: "Pedido aprovado. Agora você pode criar sua senha do jogo.",
        PROVISIONING: "Senha recebida; sua conta está sendo criada. Consulte novamente em instantes.",
        CREATED: "Conta criada. Você já pode entrar no jogo.",
        FAILED: "Não foi possível concluir a criação. Entre em contato em particular com o administrador.",
        REJECTED: "Este pedido não foi aprovado."
      };
      showTrackingStatus(messages[data.status] || "Status do pedido atualizado.");
      passwordForm.hidden = data.status !== "APPROVED";
      saveTracking(requestId, claimToken);
    } catch (error) {
      showTrackingStatus(error.message || "Falha ao consultar o pedido.", true);
    } finally {
      button.disabled = false;
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!apiUrl) {
      showStatus("O formulário ainda está sendo configurado.", true);
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    const values = new FormData(form);
    const payload = {
      username: String(values.get("username") || "").trim(),
      email: String(values.get("email") || "").trim(),
      note: String(values.get("note") || "").trim()
    };
    button.disabled = true;
    showStatus("Enviando seu pedido…");
    try {
      const response = await fetch(`${apiUrl}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Não foi possível enviar o pedido.");
      form.reset();
      saveTracking(data.requestId, data.claimToken);
      showStatus("Pedido recebido. Guarde seu protocolo e código privado; enviaremos uma mensagem quando houver uma decisão.");
      await checkRequestStatus();
    } catch (error) {
      showStatus(error.message || "Falha ao enviar. Tente novamente mais tarde.", true);
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#check-request-status").addEventListener("click", checkRequestStatus);
  passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!apiUrl) {
      showTrackingStatus("A criação de contas ainda não está habilitada.", true);
      return;
    }
    const values = new FormData(passwordForm);
    const password = String(values.get("password") || "");
    const confirmation = String(values.get("confirmation") || "");
    const byteLength = new TextEncoder().encode(password).length;
    if (password !== confirmation) {
      showTrackingStatus("As senhas não coincidem.", true);
      return;
    }
    if (password.includes("\0") || byteLength < 8 || byteLength > 128) {
      showTrackingStatus("A senha deve ter entre 8 e 128 bytes UTF-8 e não pode conter NUL.", true);
      return;
    }
    const button = passwordForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const response = await fetch(`${apiUrl}/requests/credentials`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          requestId: requestIdInput.value.trim(),
          claimToken: claimTokenInput.value.trim(),
          password
        })
      });
      const data = await response.json();
      passwordForm.reset();
      if (!response.ok) throw new Error(data.message || "Não foi possível iniciar a criação da conta.");
      passwordForm.hidden = true;
      showTrackingStatus("Senha recebida com segurança. A conta está sendo criada; consulte o status novamente em instantes.");
      await checkRequestStatus();
    } catch (error) {
      passwordForm.reset();
      showTrackingStatus(error.message || "Falha ao enviar a senha.", true);
    } finally {
      button.disabled = false;
    }
  });

  try {
    const saved = JSON.parse(localStorage.getItem(trackingKey) || "null");
    if (saved && typeof saved.requestId === "string" && typeof saved.claimToken === "string") {
      saveTracking(saved.requestId, saved.claimToken);
      checkRequestStatus();
    }
  } catch {
    showTrackingStatus("Não foi possível recuperar o pedido salvo. Informe o protocolo e o código privado manualmente.", true);
    tracking.hidden = false;
  }

  loadDownload();
})();
