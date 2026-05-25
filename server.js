const http = require("http");
const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");
const { runMigrations } = require("./db/migrate");
const repo = require("./db/repository");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

function assertTenantActive(tenant) {
  const today = new Date().toISOString().slice(0, 10);
  if (!tenant.enabled || tenant.activeUntil < today) {
    throw Object.assign(new Error("Acesso desligado ou vencido para esta igreja."), { status: 403 });
  }
}

function publicTenant(tenant) {
  return { ...tenant, users: tenant.users.map(({ pin, ...user }) => user) };
}

function publicSystemUser(user) {
  const { pin, ...safeUser } = user;
  return safeUser;
}

function publicBootstrap(db) {
  return {
    systemUsers: db.systemUsers.map(publicSystemUser),
    tenants: db.tenants.map((tenant) => ({
      id: tenant.id,
      name: tenant.name,
      enabled: tenant.enabled,
      activeUntil: tenant.activeUntil,
      users: tenant.users.map(({ pin, ...user }) => user),
    })),
  };
}

async function loadTenant(tenantId, requireActive = true) {
  const tenant = await repo.getTenant(tenantId);
  if (requireActive) assertTenantActive(tenant);
  return tenant;
}

async function handleApi(req, res, pathname, query) {
  const method = req.method;

  if (method === "GET" && pathname === "/api/bootstrap") {
    return send(res, 200, publicBootstrap(await repo.getDb()));
  }

  if (method === "GET" && pathname === "/api/tenants") {
    return send(res, 200, publicBootstrap(await repo.getDb()).tenants);
  }

  if (method === "POST" && pathname === "/api/login") {
    const body = await readBody(req);
    const db = await repo.getDb();
    const systemUser = db.systemUsers.find((item) => item.id === body.userId && item.pin === body.pin);
    if (systemUser) {
      const tenant = body.tenantId ? db.tenants.find((item) => item.id === body.tenantId) : null;
      return send(res, 200, {
        tenant: tenant ? publicTenant(tenant) : null,
        tenants: publicBootstrap(db).tenants,
        user: publicSystemUser(systemUser),
      });
    }
    const tenant = db.tenants.find((item) => item.id === body.tenantId);
    if (!tenant) throw Object.assign(new Error("Igreja nao encontrada."), { status: 404 });
    assertTenantActive(tenant);
    const user = tenant.users.find((item) => item.id === body.userId && item.pin === body.pin);
    if (!user) return send(res, 401, { error: "Usuario ou PIN invalido." });
    const { pin, ...safeUser } = user;
    return send(res, 200, { tenant: publicTenant(tenant), user: safeUser });
  }

  if (method === "GET" && pathname === "/api/state") {
    const tenantId = query.get("tenantId");
    const db = await repo.getDb();
    const tenant = tenantId ? db.tenants.find((item) => item.id === tenantId) : null;
    return send(res, 200, { tenant: tenant ? publicTenant(tenant) : null, tenants: publicBootstrap(db).tenants });
  }

  const parts = pathname.split("/").filter(Boolean);

  if (method === "POST" && pathname === "/api/tenants") {
    const tenant = await repo.createTenant(await readBody(req));
    return send(res, 201, { tenant: publicTenant(tenant), tenants: publicBootstrap(await repo.getDb()).tenants });
  }

  if (parts[0] !== "api" || parts[1] !== "tenants") return send(res, 404, { error: "Rota nao encontrada." });

  if (method === "DELETE" && parts.length === 3) {
    const removedId = await repo.deleteTenant(parts[2]);
    return send(res, 200, { removedId, tenants: publicBootstrap(await repo.getDb()).tenants });
  }

  const tenantId = parts[2];
  const body = method === "GET" ? {} : await readBody(req);
  const action = parts.slice(3).join("/");
  if (action !== "toggle" && action !== "renew") await loadTenant(tenantId);

  if (method === "POST" && action === "toggle") {
    const tenant = await repo.toggleTenant(tenantId, body.enabled);
    return send(res, 200, { tenant: publicTenant(tenant) });
  }

  if (method === "POST" && action === "renew") {
    const tenant = await repo.renewTenant(tenantId, body.activeUntil);
    return send(res, 200, { tenant: publicTenant(tenant) });
  }

  if (method === "POST" && action === "cards") {
    const card = await repo.createCard(tenantId, repo.money(body.amount));
    return send(res, 201, { card });
  }

  if (method === "POST" && action === "cards/batch") {
    const quantity = Math.min(Math.max(Number(body.quantity || 1), 1), 200);
    const cards = await repo.createCardsBatch(tenantId, quantity);
    return send(res, 201, { cards });
  }

  if (method === "POST" && action === "stalls") {
    const tenant = await repo.createStall(tenantId, body);
    return send(res, 201, { tenant: publicTenant(tenant) });
  }

  if (method === "DELETE" && parts[3] === "stalls" && parts.length === 5) {
    const tenant = await repo.deleteStall(tenantId, parts[4]);
    return send(res, 200, { tenant: publicTenant(tenant) });
  }

  if (method === "POST" && parts[3] === "stalls" && parts[5] === "items") {
    const tenant = await repo.createItem(tenantId, parts[4], body);
    return send(res, 201, { tenant: publicTenant(tenant) });
  }

  if ((method === "PATCH" || method === "POST") && parts[3] === "stalls" && parts[5] === "items" && parts[6]) {
    const tenant = await repo.updateItem(tenantId, parts[4], parts[6], body);
    return send(res, 200, { tenant: publicTenant(tenant) });
  }

  if (method === "DELETE" && parts[3] === "stalls" && parts[5] === "items" && parts[6]) {
    const tenant = await repo.deleteItem(tenantId, parts[4], parts[6]);
    return send(res, 200, { tenant: publicTenant(tenant) });
  }

  if (method === "GET" && parts[3] === "cards" && parts[5] === "qrcode") {
    const card = await repo.getCardForQr(tenantId, parts[4]);
    const svg = await QRCode.toString(card.id, { type: "svg", margin: 1, width: 240 });
    res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8" });
    return res.end(svg);
  }

  if (method === "POST" && parts[3] === "cards" && parts[5] === "recharge") {
    const card = await repo.rechargeCard(tenantId, parts[4], body.amount);
    return send(res, 200, { card });
  }

  if (method === "POST" && parts[3] === "cards" && parts[5] === "debit") {
    const card = await repo.debitCard(tenantId, parts[4], body);
    return send(res, 200, { card });
  }

  return send(res, 404, { error: "Rota nao encontrada." });
}

function serveStatic(req, res, pathname) {
  const filePath = pathname === "/" ? path.join(PUBLIC_DIR, "index.html") : path.join(PUBLIC_DIR, pathname);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) {
    res.writeHead(404);
    return res.end("Not found");
  }
  const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".svg": "image/svg+xml" };
  res.writeHead(200, { "Content-Type": types[path.extname(filePath)] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url.pathname, url.searchParams);
    else serveStatic(req, res, url.pathname);
  } catch (error) {
    send(res, error.status || 500, { error: error.message || "Erro interno." });
  }
});

async function start() {
  await runMigrations();
  await repo.ensureDefaultSystemUser();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Sistema ligado em http://localhost:${PORT}`);
    console.log("Use o IP deste computador na mesma rede para acessar pelo celular.");
  });
}

start().catch((error) => {
  console.error("Falha ao iniciar o sistema:", error);
  process.exit(1);
});
