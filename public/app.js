const app = document.querySelector("#app");

const state = {
  tenants: [],
  systemUsers: [],
  tenant: null,
  user: null,
  tab: "operacao",
  selectedCard: null,
  reportCardId: "all",
  scanning: false,
  stream: null,
};

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) throw new Error(data.error || "Erro na operacao.");
  return data;
}

function toast(message) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function showSaleDialog({ type, title, message, details = [] }) {
  const old = document.querySelector(".sale-dialog");
  if (old) old.remove();
  const el = document.createElement("div");
  el.className = `sale-dialog ${type}`;
  el.innerHTML = `
    <div class="sale-dialog-sheet" role="dialog" aria-modal="true" aria-labelledby="saleDialogTitle">
      <div class="sale-dialog-icon">${type === "success" ? "OK" : "!"}</div>
      <h2 id="saleDialogTitle">${title}</h2>
      <p>${message}</p>
      ${details.length ? `<div class="sale-dialog-details">${details.map((item) => `<strong>${item}</strong>`).join("")}</div>` : ""}
      <button id="closeSaleDialog" ${type === "success" ? "" : "class=\"danger\""}>Fechar</button>
    </div>
  `;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.querySelector("#closeSaleDialog").addEventListener("click", close);
  document.addEventListener("keydown", function onKeydown(event) {
    if (event.key !== "Escape" && event.key !== "Enter") return;
    close();
    document.removeEventListener("keydown", onKeydown);
  });
}

function roleName(role) {
  return { master: "Admin do Sistema", church: "Igreja", stall: "Barraca" }[role] || role;
}

function isMaster() {
  return state.user?.role === "master";
}

function isChurch() {
  return state.user?.role === "church";
}

function canManageChurch() {
  return isMaster() || isChurch();
}

async function loadTenants() {
  const data = await api("/api/bootstrap");
  state.tenants = data.tenants;
  state.systemUsers = data.systemUsers;
  renderLogin();
}

async function refresh() {
  const path = state.tenant ? `/api/state?tenantId=${state.tenant.id}` : "/api/state";
  const data = await api(path);
  state.tenants = data.tenants || state.tenants;
  state.tenant = data.tenant;
  if (state.selectedCard) {
    state.selectedCard = state.tenant?.cards.find((card) => card.id === state.selectedCard.id) || null;
  }
  renderApp();
}

function renderLogin() {
  app.innerHTML = `
    <section class="login">
      <div class="login-panel">
        <h1>Cartao Festa</h1>
        <p class="muted">Sistema sazonal para creditos por QR Code.</p>
        <form id="loginForm" class="form-grid">
          <label>Igreja
            <select name="tenantId">
              ${state.tenants.map((tenant) => `<option value="${tenant.id}">${tenant.name} - ${tenant.enabled ? "ligada" : "desligada"}</option>`).join("")}
            </select>
          </label>
          <label>Perfil
            <select name="userId" id="userSelect"></select>
          </label>
          <label>PIN
            <input name="pin" inputmode="numeric" placeholder="9999, 1234 ou 2222" required />
          </label>
          <button>Entrar</button>
        </form>
        <p class="muted">Demo: master 9999, igreja 1234, barraca 2222.</p>
      </div>
    </section>
  `;
  const tenantSelect = app.querySelector("[name=tenantId]");
  const userSelect = app.querySelector("#userSelect");
  const fillUsers = () => {
    const tenant = state.tenants.find((item) => item.id === tenantSelect.value);
    const masterOptions = state.systemUsers.map((user) => `<option value="${user.id}">${user.name} (${roleName(user.role)})</option>`);
    const tenantOptions = tenant.users.map((user) => `<option value="${user.id}">${user.name} (${roleName(user.role)})</option>`);
    userSelect.innerHTML = [...masterOptions, ...tenantOptions].join("");
  };
  tenantSelect.addEventListener("change", fillUsers);
  fillUsers();

  app.querySelector("#loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const data = await api("/api/login", { method: "POST", body: Object.fromEntries(form.entries()) });
      state.tenants = data.tenants || state.tenants;
      state.tenant = data.tenant || state.tenants[0] || null;
      state.user = data.user;
      state.tab = state.user.role === "stall" ? "barraca" : state.user.role === "master" ? "aluguel" : "operacao";
      renderApp();
    } catch (error) {
      toast(error.message);
    }
  });
}

function renderApp() {
  const tabs = [
    ["operacao", "Cartoes"],
    ["barraca", "Barraca"],
    ["barracas", "Produtos"],
    ["cartoes", "Cartoes"],
    ["relatorio", "Relatorio"],
    ["aluguel", "Aluguel"],
  ].filter(([id]) => {
    if (state.user.role === "stall") return id === "barraca";
    if (id === "aluguel") return isMaster();
    return canManageChurch();
  });

  app.innerHTML = `
    <section class="shell">
      <header class="topbar">
        <div class="brand">
          <strong>${state.tenant?.name || "FestiCard"}</strong>
          <span>${state.user.name} - ${roleName(state.user.role)}</span>
        </div>
        <div class="actions">
          ${state.tenant ? `<span class="badge ${state.tenant.enabled ? "" : "off"}">${state.tenant.enabled ? "Ligado" : "Desligado"} ate ${state.tenant.activeUntil}</span>` : ""}
          <button class="secondary" id="logout">Sair</button>
        </div>
      </header>
      <div class="container">
        <nav class="tabs">
          ${tabs.map(([id, label]) => `<button data-tab="${id}" class="${state.tab === id ? "active" : ""}">${label}</button>`).join("")}
        </nav>
        <div id="view"></div>
      </div>
    </section>
  `;

  app.querySelector("#logout").addEventListener("click", () => {
    stopCamera();
    state.tenant = null;
    state.user = null;
    state.selectedCard = null;
    renderLogin();
  });
  app.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      stopCamera();
      state.tab = button.dataset.tab;
      renderApp();
    });
  });

  const view = app.querySelector("#view");
  if (state.tab === "operacao") renderCashier(view);
  if (state.tab === "barraca") renderStall(view);
  if (state.tab === "barracas") renderProducts(view);
  if (state.tab === "cartoes") renderCards(view);
  if (state.tab === "relatorio") renderReport(view);
  if (state.tab === "aluguel") renderRental(view);
}

function renderCashier(view) {
  view.innerHTML = `
    <section class="section">
      <div>
        <h2>Cartoes e recargas</h2>
        <p class="muted">Crie um cartao, entregue o QR Code e faca recargas quando necessario.</p>
      </div>
      <div class="grid">
        <form class="panel form-grid" id="createCard">
          <h3>Novo cartao</h3>
          <label>Credito inicial
            <input name="amount" type="number" min="0" step="0.01" value="50" />
          </label>
          <button>Gerar cartao</button>
        </form>
        <form class="panel form-grid" id="rechargeCard">
          <h3>Recarregar cartao</h3>
          <label>ID do cartao
            <input name="cardId" placeholder="CARD-XXXXXX" required />
          </label>
          <label>Valor
            <input name="amount" type="number" min="0.01" step="0.01" value="20" required />
          </label>
          <button>Adicionar credito</button>
        </form>
      </div>
      <div id="cardResult"></div>
    </section>
  `;

  view.querySelector("#createCard").addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    const { card } = await api(`/api/tenants/${state.tenant.id}/cards`, { method: "POST", body });
    state.selectedCard = card;
    await refresh();
    toast("Cartao criado.");
  });

  view.querySelector("#rechargeCard").addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    const { card } = await api(`/api/tenants/${state.tenant.id}/cards/${body.cardId.trim().toUpperCase()}/recharge`, { method: "POST", body });
    state.selectedCard = card;
    await refresh();
    toast("Recarga adicionada.");
  });

  renderSelectedCard(view.querySelector("#cardResult"));
}

function renderSelectedCard(target) {
  if (!state.selectedCard) {
    target.innerHTML = "";
    return;
  }
  target.innerHTML = `
    <div class="panel">
      <div class="row">
        <div>
          <h3>${state.selectedCard.id}</h3>
          <p class="money">${currency.format(state.selectedCard.balance)}</p>
        </div>
        <img class="qr" alt="QR Code do cartao" src="/api/tenants/${state.tenant.id}/cards/${state.selectedCard.id}/qrcode" />
      </div>
      <button class="secondary" onclick="window.print()">Imprimir</button>
    </div>
  `;
}

function renderStall(view) {
  const stall = state.user.role === "stall"
    ? state.tenant.stalls.find((item) => item.id === state.user.stallId)
    : state.tenant.stalls[0];
  const items = stall?.items || [];
  const selectedBalance = Number(state.selectedCard?.balance || 0);
  const canSell = Boolean(state.selectedCard) && selectedBalance > 0;
  view.innerHTML = `
    <section class="section">
      <div>
        <h2>${stall?.name || "Barraca"}</h2>
        <p class="muted">Leia o QR Code, confira o saldo e toque no item vendido.</p>
      </div>
      <div class="grid">
        <div class="panel scanner">
          <h3>Cartao do cliente</h3>
          <video id="video" class="hidden" playsinline></video>
          <div class="actions">
            <button id="startScan">Ler QR Code</button>
            <button class="secondary" id="stopScan">Parar camera</button>
          </div>
          <label>ID manual
            <input id="manualCard" placeholder="CARD-XXXXXX" />
          </label>
          <button class="secondary" id="useManual">Usar ID</button>
        </div>
        <div class="panel">
          <h3>Saldo</h3>
          <div id="stallCard">${state.selectedCard ? cardBalanceHtml(state.selectedCard) : "<p class='muted'>Nenhum cartao selecionado.</p>"}</div>
          <div class="sale-status ${canSell ? "ready" : "blocked"}">
            <strong>${canSell ? "Venda liberada" : "Venda bloqueada"}</strong>
            <span>${!state.selectedCard ? "Leia ou digite um cartao antes de vender." : selectedBalance <= 0 ? "Saldo zerado. Encaminhe o cliente ao caixa." : "Confira a quantidade antes de tocar no item."}</span>
          </div>
          <label>Quantidade
            <input id="saleQuantity" type="number" inputmode="numeric" min="1" step="1" value="1" />
          </label>
          <div class="quick-row">
            <button class="secondary quantityChip" type="button" data-qty="1">1</button>
            <button class="secondary quantityChip" type="button" data-qty="2">2</button>
            <button class="secondary quantityChip" type="button" data-qty="3">3</button>
            <button class="secondary quantityChip" type="button" data-qty="5">5</button>
          </div>
        </div>
      </div>
      <div class="grid">
        ${items.map((item) => `
          <button class="item-button ${canSell ? "" : "locked"}" data-item="${item.id}" data-price="${item.price}">
            <strong>${item.name}</strong>
            <span>${currency.format(item.price)} cada</span>
            <small data-total="${item.id}">Total: ${currency.format(item.price)}</small>
          </button>
        `).join("")}
      </div>
    </section>
  `;

  view.querySelector("#startScan").addEventListener("click", startCamera);
  view.querySelector("#stopScan").addEventListener("click", stopCamera);
  view.querySelector("#useManual").addEventListener("click", () => selectCard(view.querySelector("#manualCard").value));
  const quantityInput = view.querySelector("#saleQuantity");
  const updateTotals = () => {
    const quantity = Math.max(1, Number(quantityInput.value || 1));
    quantityInput.value = quantity;
    view.querySelectorAll("[data-total]").forEach((label) => {
      const item = items.find((entry) => entry.id === label.dataset.total);
      label.textContent = `Total: ${currency.format(item.price * quantity)}`;
    });
  };
  quantityInput.addEventListener("input", updateTotals);
  view.querySelectorAll(".quantityChip").forEach((button) => {
    button.addEventListener("click", () => {
      quantityInput.value = button.dataset.qty;
      updateTotals();
    });
  });
  view.querySelectorAll("[data-item]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!state.selectedCard) {
        showSaleDialog({
          type: "denied",
          title: "Venda bloqueada",
          message: "Nenhum cartao foi selecionado. Leia o QR Code ou digite o ID do cartao antes de vender.",
        });
        return;
      }
      if (Number(state.selectedCard.balance || 0) <= 0) {
        showSaleDialog({
          type: "denied",
          title: "Saldo zerado",
          message: "Nao venda este item. O cliente precisa recarregar o cartao no caixa.",
          details: [state.selectedCard.id, currency.format(state.selectedCard.balance)],
        });
        return;
      }
      const item = items.find((entry) => entry.id === button.dataset.item);
      const quantity = Math.max(1, Number(view.querySelector("#saleQuantity").value || 1));
      const amount = item.price * quantity;
      if (amount > Number(state.selectedCard.balance || 0)) {
        showSaleDialog({
          type: "denied",
          title: "Saldo insuficiente",
          message: "A venda foi negada porque o total ultrapassa o saldo disponivel.",
          details: [`Total: ${currency.format(amount)}`, `Saldo: ${currency.format(state.selectedCard.balance)}`],
        });
        return;
      }
      try {
        const { card } = await api(`/api/tenants/${state.tenant.id}/cards/${state.selectedCard.id}/debit`, {
          method: "POST",
          body: {
            stallId: stall.id,
            amount,
            quantity,
            unitPrice: item.price,
            description: `${quantity}x ${item.name}`,
          },
        });
        state.selectedCard = card;
        await refresh();
        showSaleDialog({
          type: "success",
          title: "Venda confirmada",
          message: `${quantity}x ${item.name} debitado com sucesso.`,
          details: [`Total: ${currency.format(amount)}`, `Saldo restante: ${currency.format(card.balance)}`],
        });
      } catch (error) {
        showSaleDialog({
          type: "denied",
          title: "Venda negada",
          message: error.message,
        });
      }
    });
  });
}

function cardBalanceHtml(card) {
  return `<div class="card"><strong>${card.id}</strong><span class="money">${currency.format(card.balance)}</span></div>`;
}

async function selectCard(cardId) {
  const clean = cardId.trim().toUpperCase();
  const found = state.tenant.cards.find((card) => card.id === clean);
  if (!found) return toast("Cartao nao encontrado nesta igreja.");
  state.selectedCard = found;
  renderApp();
}

async function startCamera() {
  if (!("BarcodeDetector" in window)) {
    toast("Este navegador nao tem leitor nativo. Use o campo de ID manual.");
    return;
  }
  const video = document.querySelector("#video");
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    video.srcObject = state.stream;
    video.classList.remove("hidden");
    await video.play();
    state.scanning = true;
    const detector = new BarcodeDetector({ formats: ["qr_code"] });
    const loop = async () => {
      if (!state.scanning) return;
      const codes = await detector.detect(video);
      if (codes[0]?.rawValue) {
        stopCamera();
        selectCard(codes[0].rawValue);
        return;
      }
      requestAnimationFrame(loop);
    };
    loop();
  } catch (error) {
    toast("Nao foi possivel abrir a camera.");
  }
}

function stopCamera() {
  state.scanning = false;
  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }
}

function renderProducts(view) {
  view.innerHTML = `
    <section class="section">
      <div>
        <h2>Barracas e produtos</h2>
        <p class="muted">Cada barraca recebe um login simples e uma lista de itens para debitar.</p>
      </div>
      <form class="panel form-grid" id="newStall">
        <h3>Nova barraca</h3>
        <label>Nome
          <input name="name" placeholder="Barraca do pastel" required />
        </label>
        <label>PIN da barraca
          <input name="pin" inputmode="numeric" value="2222" required />
        </label>
        <button>Criar barraca</button>
      </form>
      <div class="grid">
        ${state.tenant.stalls.map((stall) => `
          <div class="panel">
            <div class="row">
              <h3>${stall.name}</h3>
              <button class="danger deleteStall" data-stall="${stall.id}" type="button">Excluir</button>
            </div>
            <form class="form-grid itemForm" data-stall="${stall.id}">
              <label>Item
                <input name="name" placeholder="Pamonha" required />
              </label>
              <label>Preco
                <input name="price" type="number" min="0.01" step="0.01" value="5" required />
              </label>
              <button>Adicionar item</button>
            </form>
            <div class="list">
              ${stall.items.map((item) => `
                <form class="row itemEdit" data-stall="${stall.id}" data-item="${item.id}">
                  <span>${item.name}</span>
                  <input name="price" type="number" min="0.01" step="0.01" value="${item.price}" aria-label="Preco de ${item.name}" />
                  <button class="secondary" type="submit">Salvar</button>
                  <button class="danger deleteItem" data-stall="${stall.id}" data-item="${item.id}" type="button">Excluir</button>
                </form>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    </section>
  `;

  view.querySelector("#newStall").addEventListener("submit", async (event) => {
    event.preventDefault();
    await api(`/api/tenants/${state.tenant.id}/stalls`, {
      method: "POST",
      body: Object.fromEntries(new FormData(event.currentTarget).entries()),
    });
    await refresh();
    toast("Barraca criada.");
  });

  view.querySelectorAll(".itemForm").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      await api(`/api/tenants/${state.tenant.id}/stalls/${form.dataset.stall}/items`, {
        method: "POST",
        body: Object.fromEntries(new FormData(form).entries()),
      });
      await refresh();
      toast("Item adicionado.");
    });
  });

  view.querySelectorAll(".itemEdit").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      await api(`/api/tenants/${state.tenant.id}/stalls/${form.dataset.stall}/items/${form.dataset.item}`, {
        method: "PATCH",
        body: Object.fromEntries(new FormData(form).entries()),
      });
      await refresh();
      toast("Preco atualizado.");
    });
  });

  view.querySelectorAll(".deleteItem").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!confirm("Excluir este produto?")) return;
      await api(`/api/tenants/${state.tenant.id}/stalls/${button.dataset.stall}/items/${button.dataset.item}`, {
        method: "DELETE",
      });
      await refresh();
      toast("Produto excluido.");
    });
  });

  view.querySelectorAll(".deleteStall").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!confirm("Excluir esta barraca e o login dela?")) return;
      await api(`/api/tenants/${state.tenant.id}/stalls/${button.dataset.stall}`, {
        method: "DELETE",
      });
      await refresh();
      toast("Barraca excluida.");
    });
  });
}

function renderCards(view) {
  view.innerHTML = `
    <section class="section">
      <div>
        <h2>Cartoes</h2>
        <p class="muted">${state.tenant.cards.length} cartoes criados nesta igreja.</p>
      </div>
      ${canManageChurch() ? `
        <form class="panel form-grid" id="batchCards">
          <h3>Criacao em lote</h3>
          <label>Quantidade
            <input name="quantity" type="number" min="1" max="200" value="20" />
          </label>
          <button>Gerar lote zerado</button>
        </form>
      ` : ""}
      <div class="grid">
        ${state.tenant.cards.map((card) => `
          <div class="card">
            <div class="row"><strong>${card.id}</strong><span class="money">${currency.format(card.balance)}</span></div>
            <img class="qr" alt="QR Code do cartao" src="/api/tenants/${state.tenant.id}/cards/${card.id}/qrcode" />
          </div>
        `).join("")}
      </div>
    </section>
  `;
  const batch = view.querySelector("#batchCards");
  if (batch) {
    batch.addEventListener("submit", async (event) => {
      event.preventDefault();
      await api(`/api/tenants/${state.tenant.id}/cards/batch`, {
        method: "POST",
        body: Object.fromEntries(new FormData(batch).entries()),
      });
      await refresh();
      toast("Lote criado.");
    });
  }
}

function renderReport(view) {
  const transactions = state.tenant?.transactions || [];
  const cards = state.tenant?.cards || [];
  const selectedCardId = state.reportCardId || "all";
  const visibleTransactions = selectedCardId === "all"
    ? transactions
    : transactions.filter((tx) => tx.cardId === selectedCardId);
  const totalCredit = transactions
    .filter((tx) => tx.type === "create" || tx.type === "recharge")
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const totalDebit = transactions
    .filter((tx) => tx.type === "debit")
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const totalBalance = cards.reduce((sum, card) => sum + Number(card.balance || 0), 0);

  view.innerHTML = `
    <section class="section">
      <div>
        <h2>Relatorio e extrato</h2>
        <p class="muted">Acompanhe creditos, debitos e extrato dos cartoes da igreja.</p>
      </div>
      <div class="grid">
        <div class="panel">
          <h3>Creditos lancados</h3>
          <p class="money">${currency.format(totalCredit)}</p>
        </div>
        <div class="panel">
          <h3>Debitos realizados</h3>
          <p class="money">${currency.format(totalDebit)}</p>
        </div>
        <div class="panel">
          <h3>Saldo em aberto</h3>
          <p class="money">${currency.format(totalBalance)}</p>
        </div>
      </div>
      <div class="panel">
        <h3>Extrato dos cartoes</h3>
        <label>Tipo de extrato
          <select id="reportCard">
            <option value="all" ${selectedCardId === "all" ? "selected" : ""}>Extrato geral</option>
            ${cards.map((card) => `<option value="${card.id}" ${selectedCardId === card.id ? "selected" : ""}>${card.id} - ${currency.format(card.balance)}</option>`).join("")}
          </select>
        </label>
        <div class="list">
          ${visibleTransactions.length ? visibleTransactions.map((tx) => `
            <div class="row">
              <div>
                <strong>${tx.cardId || "Lote de cartoes"}</strong>
                <p class="muted">${tx.description || tx.type}${tx.quantity ? ` - qtd. ${tx.quantity}` : ""} - ${new Date(tx.createdAt).toLocaleString("pt-BR")}</p>
              </div>
              <span class="money">${tx.type === "debit" ? "-" : "+"}${currency.format(tx.amount || 0)}</span>
            </div>
          `).join("") : "<p class='muted'>Ainda nao ha movimentacoes.</p>"}
        </div>
      </div>
    </section>
  `;
  view.querySelector("#reportCard").addEventListener("change", (event) => {
    state.reportCardId = event.currentTarget.value;
    renderReport(view);
  });
}

function renderRental(view) {
  view.innerHTML = `
    <section class="section">
      <div>
        <h2>Admin do sistema</h2>
        <p class="muted">Controle as igrejas alugadas, ligue/desligue acessos e crie novos perfis de igreja.</p>
      </div>
      <form class="panel form-grid" id="selectTenant">
        <h3>Igreja em operacao</h3>
        <label>Selecionar igreja
          <select name="tenantId">
            ${state.tenants.map((tenant) => `<option value="${tenant.id}" ${tenant.id === state.tenant?.id ? "selected" : ""}>${tenant.name} - ${tenant.enabled ? "ligada" : "desligada"}</option>`).join("")}
          </select>
        </label>
        <button class="secondary">Abrir igreja</button>
      </form>
      <form class="panel form-grid" id="newTenant">
        <h3>Criar perfil da igreja</h3>
        <label>Nome da igreja
          <input name="name" placeholder="Paroquia Sao Joao" required />
        </label>
        <label>Nome do responsavel
          <input name="adminName" placeholder="Admin da Igreja" />
        </label>
        <label>PIN inicial da igreja
          <input name="pin" inputmode="numeric" value="1234" required />
        </label>
        <label>Ativo ate
          <input name="activeUntil" type="date" value="${state.tenant?.activeUntil || "2026-06-30"}" />
        </label>
        <button>Criar igreja</button>
      </form>
      <div class="grid">
        <div class="panel">
          <h3>Status</h3>
          <p><span class="badge ${state.tenant?.enabled ? "" : "off"}">${state.tenant?.enabled ? "Ligado" : "Desligado"}</span></p>
          <p class="muted">Ativo ate ${state.tenant?.activeUntil || "-"}</p>
          <div class="actions">
            <button id="turnOn">Ligar</button>
            <button class="danger" id="turnOff">Desligar</button>
          </div>
        </div>
        <form class="panel form-grid" id="renewForm">
          <h3>Renovar</h3>
          <label>Ativo ate
            <input name="activeUntil" type="date" value="${state.tenant?.activeUntil || ""}" />
          </label>
          <button>Salvar renovacao</button>
        </form>
      </div>
      <div class="panel">
        <h3>Igrejas cadastradas</h3>
        <div class="list">
          ${state.tenants.map((tenant) => `
            <div class="row">
              <div>
                <strong>${tenant.name}</strong>
                <p class="muted">${tenant.id} - ativo ate ${tenant.activeUntil}</p>
              </div>
              <div class="actions">
                <span class="badge ${tenant.enabled ? "" : "off"}">${tenant.enabled ? "Ligado" : "Desligado"}</span>
                <button class="danger deleteTenant" data-tenant="${tenant.id}" type="button">Excluir</button>
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    </section>
  `;
  view.querySelector("#selectTenant").addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    const data = await api(`/api/state?tenantId=${body.tenantId}`);
    state.tenant = data.tenant;
    state.tenants = data.tenants || state.tenants;
    state.selectedCard = null;
    renderApp();
  });
  view.querySelector("#newTenant").addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    const data = await api("/api/tenants", { method: "POST", body });
    state.tenant = data.tenant;
    state.tenants = data.tenants;
    state.selectedCard = null;
    renderApp();
    toast("Igreja criada.");
  });
  view.querySelectorAll(".deleteTenant").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!confirm("Excluir esta igreja e todos os dados dela?")) return;
      const data = await api(`/api/tenants/${button.dataset.tenant}`, { method: "DELETE" });
      state.tenants = data.tenants;
      if (state.tenant?.id === button.dataset.tenant) {
        const nextTenant = state.tenants[0];
        state.tenant = nextTenant ? (await api(`/api/state?tenantId=${nextTenant.id}`)).tenant : null;
      }
      state.selectedCard = null;
      renderApp();
      toast("Igreja excluida.");
    });
  });
  view.querySelector("#turnOn").addEventListener("click", () => updateEnabled(true));
  view.querySelector("#turnOff").addEventListener("click", () => updateEnabled(false));
  view.querySelector("#renewForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.tenant) return toast("Selecione uma igreja primeiro.");
    await api(`/api/tenants/${state.tenant.id}/renew`, {
      method: "POST",
      body: Object.fromEntries(new FormData(event.currentTarget).entries()),
    });
    await refresh();
    toast("Acesso renovado.");
  });
}

async function updateEnabled(enabled) {
  if (!state.tenant) return toast("Selecione uma igreja primeiro.");
  await api(`/api/tenants/${state.tenant.id}/toggle`, { method: "POST", body: { enabled } });
  await refresh();
  toast(enabled ? "Sistema ligado." : "Sistema desligado.");
}

loadTenants().catch((error) => {
  app.innerHTML = `<main class="login"><div class="login-panel"><h1>Erro</h1><p>${error.message}</p></div></main>`;
});
