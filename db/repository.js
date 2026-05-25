const { pool } = require("./pool");

const money = (value) => Math.round(Number(value || 0) * 100) / 100;
const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

function asDate(value) {
  if (!value) return value;
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function asIso(value) {
  if (!value) return value;
  if (typeof value === "string") return new Date(value).toISOString();
  return value.toISOString();
}

function dbError(message, status) {
  return Object.assign(new Error(message), { status });
}

function rowToTenant(row) {
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    activeUntil: asDate(row.active_until),
    users: [],
    stalls: [],
    cards: [],
    transactions: [],
  };
}

function rowToUser(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    pin: row.pin,
    ...(row.stall_id ? { stallId: row.stall_id } : {}),
  };
}

function rowToStall(row) {
  return { id: row.id, name: row.name, items: [] };
}

function rowToItem(row) {
  return { id: row.id, name: row.name, price: money(row.price) };
}

function rowToCard(row) {
  return {
    id: row.id,
    balance: money(row.balance),
    status: row.status,
    createdAt: asIso(row.created_at),
  };
}

function rowToTransaction(row) {
  return {
    id: row.id,
    type: row.type,
    ...(row.card_id ? { cardId: row.card_id } : {}),
    ...(row.stall_id ? { stallId: row.stall_id } : {}),
    amount: money(row.amount),
    ...(row.quantity !== null && row.quantity !== undefined ? { quantity: Number(row.quantity) } : {}),
    ...(row.unit_price !== null && row.unit_price !== undefined ? { unitPrice: money(row.unit_price) } : {}),
    createdAt: asIso(row.created_at),
    description: row.description,
  };
}

async function ensureDefaultSystemUser() {
  await pool.query(
    `INSERT INTO users(id, tenant_id, name, role, pin)
     VALUES('master', NULL, 'Admin do Sistema', 'master', '9999')
     ON CONFLICT (id) DO NOTHING`
  );
}

async function getDb() {
  const [systemUsers, tenants, users, stalls, items, cards, transactions] = await Promise.all([
    pool.query("SELECT * FROM users WHERE role = 'master' ORDER BY created_at, id"),
    pool.query("SELECT * FROM tenants ORDER BY created_at, id"),
    pool.query("SELECT * FROM users WHERE tenant_id IS NOT NULL ORDER BY created_at, id"),
    pool.query("SELECT * FROM stalls ORDER BY created_at, id"),
    pool.query("SELECT * FROM items ORDER BY created_at, id"),
    pool.query("SELECT * FROM cards ORDER BY created_at DESC, id"),
    pool.query("SELECT * FROM transactions ORDER BY created_at DESC, id DESC"),
  ]);

  const tenantMap = new Map(tenants.rows.map((row) => [row.id, rowToTenant(row)]));
  const stallMap = new Map();

  users.rows.forEach((row) => tenantMap.get(row.tenant_id)?.users.push(rowToUser(row)));
  stalls.rows.forEach((row) => {
    const stall = rowToStall(row);
    stallMap.set(row.id, stall);
    tenantMap.get(row.tenant_id)?.stalls.push(stall);
  });
  items.rows.forEach((row) => stallMap.get(row.stall_id)?.items.push(rowToItem(row)));
  cards.rows.forEach((row) => tenantMap.get(row.tenant_id)?.cards.push(rowToCard(row)));
  transactions.rows.forEach((row) => tenantMap.get(row.tenant_id)?.transactions.push(rowToTransaction(row)));

  return {
    systemUsers: systemUsers.rows.map(rowToUser),
    tenants: Array.from(tenantMap.values()),
  };
}

async function getTenant(tenantId, client = pool) {
  const db = await getDb(client);
  const tenant = db.tenants.find((item) => item.id === tenantId);
  if (!tenant) throw dbError("Igreja nao encontrada.", 404);
  return tenant;
}

function slugTenant(name) {
  const base = String(name || "igreja")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 32) || "igreja";
  return `${base}-${Math.random().toString(36).slice(2, 5)}`;
}

async function createTenant(body) {
  const client = await pool.connect();
  const tenantId = slugTenant(body.name);
  const stallId = `${tenantId}-barraca-base`;
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO tenants(id, name, enabled, active_until) VALUES($1, $2, TRUE, $3)",
      [tenantId, body.name || "Nova Igreja", body.activeUntil || "2026-06-30"]
    );
    await client.query("INSERT INTO stalls(id, tenant_id, name) VALUES($1, $2, $3)", [stallId, tenantId, "Barraca Base"]);
    await client.query(
      "INSERT INTO users(id, tenant_id, name, role, pin) VALUES($1, $2, $3, 'church', $4)",
      [`${tenantId}-igreja`, tenantId, body.adminName || "Admin da Igreja", body.pin || "1234"]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return getTenant(tenantId);
}

async function deleteTenant(tenantId) {
  const result = await pool.query("DELETE FROM tenants WHERE id = $1 RETURNING id", [tenantId]);
  if (!result.rowCount) throw dbError("Igreja nao encontrada.", 404);
  return result.rows[0].id;
}

async function toggleTenant(tenantId, enabled) {
  const result = await pool.query("UPDATE tenants SET enabled = $2 WHERE id = $1 RETURNING id", [tenantId, Boolean(enabled)]);
  if (!result.rowCount) throw dbError("Igreja nao encontrada.", 404);
  return getTenant(tenantId);
}

async function renewTenant(tenantId, activeUntil) {
  const result = await pool.query(
    "UPDATE tenants SET active_until = $2, enabled = TRUE WHERE id = $1 RETURNING id",
    [tenantId, activeUntil]
  );
  if (!result.rowCount) throw dbError("Igreja nao encontrada.", 404);
  return getTenant(tenantId);
}

async function createCard(tenantId, amount) {
  const client = await pool.connect();
  const now = new Date();
  const card = { id: uid("CARD"), balance: money(amount), status: "active", createdAt: now.toISOString() };
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO cards(id, tenant_id, balance, status, created_at) VALUES($1, $2, $3, 'active', $4)",
      [card.id, tenantId, card.balance, now]
    );
    await client.query(
      `INSERT INTO transactions(id, tenant_id, type, card_id, amount, created_at, description)
       VALUES($1, $2, 'create', $3, $4, $5, 'Criacao de cartao')`,
      [uid("tx"), tenantId, card.id, card.balance, now]
    );
    await client.query(
      "INSERT INTO audit_logs(tenant_id, action, entity_type, entity_id, metadata) VALUES($1, 'card.create', 'card', $2, $3)",
      [tenantId, card.id, JSON.stringify({ amount: card.balance })]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return card;
}

async function createCardsBatch(tenantId, quantity) {
  const client = await pool.connect();
  const now = new Date();
  const cards = Array.from({ length: quantity }, () => ({ id: uid("CARD"), balance: 0, status: "active", createdAt: now.toISOString() }));
  try {
    await client.query("BEGIN");
    for (const card of cards) {
      await client.query(
        "INSERT INTO cards(id, tenant_id, balance, status, created_at) VALUES($1, $2, 0, 'active', $3)",
        [card.id, tenantId, now]
      );
    }
    await client.query(
      `INSERT INTO transactions(id, tenant_id, type, amount, created_at, description)
       VALUES($1, $2, 'batch', 0, $3, $4)`,
      [uid("tx"), tenantId, now, `${quantity} cartoes criados em lote`]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return cards;
}

async function createStall(tenantId, body) {
  const stallId = uid("stall");
  const userId = uid("user");
  await pool.query(
    `WITH new_stall AS (
       INSERT INTO stalls(id, tenant_id, name) VALUES($1, $2, $3) RETURNING id
     )
     INSERT INTO users(id, tenant_id, name, role, pin, stall_id)
     VALUES($4, $2, $3, 'stall', $5, (SELECT id FROM new_stall))`,
    [stallId, tenantId, body.name || "Nova barraca", userId, body.pin || "2222"]
  );
  return getTenant(tenantId);
}

async function deleteStall(tenantId, stallId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM users WHERE tenant_id = $1 AND stall_id = $2", [tenantId, stallId]);
    const result = await client.query("DELETE FROM stalls WHERE tenant_id = $1 AND id = $2", [tenantId, stallId]);
    if (!result.rowCount) throw dbError("Barraca nao encontrada.", 404);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return getTenant(tenantId);
}

async function createItem(tenantId, stallId, body) {
  const result = await pool.query("SELECT id FROM stalls WHERE tenant_id = $1 AND id = $2", [tenantId, stallId]);
  if (!result.rowCount) throw dbError("Barraca nao encontrada.", 404);
  await pool.query(
    "INSERT INTO items(id, tenant_id, stall_id, name, price) VALUES($1, $2, $3, $4, $5)",
    [uid("item"), tenantId, stallId, body.name || "Item", money(body.price)]
  );
  return getTenant(tenantId);
}

async function updateItem(tenantId, stallId, itemId, body) {
  const result = await pool.query(
    `UPDATE items
     SET name = COALESCE($4, name), price = COALESCE($5, price)
     WHERE tenant_id = $1 AND stall_id = $2 AND id = $3`,
    [tenantId, stallId, itemId, body.name || null, body.price !== undefined ? money(body.price) : null]
  );
  if (!result.rowCount) throw dbError("Produto nao encontrado.", 404);
  return getTenant(tenantId);
}

async function deleteItem(tenantId, stallId, itemId) {
  const result = await pool.query("DELETE FROM items WHERE tenant_id = $1 AND stall_id = $2 AND id = $3", [tenantId, stallId, itemId]);
  if (!result.rowCount) throw dbError("Produto nao encontrado.", 404);
  return getTenant(tenantId);
}

async function getCardForQr(tenantId, cardId) {
  const result = await pool.query("SELECT id FROM cards WHERE tenant_id = $1 AND id = $2", [tenantId, cardId]);
  if (!result.rowCount) throw dbError("Cartao nao encontrado.", 404);
  return result.rows[0];
}

async function rechargeCard(tenantId, cardId, amountValue) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM cards WHERE tenant_id = $1 AND id = $2 FOR UPDATE", [tenantId, cardId]);
    if (!found.rowCount) throw dbError("Cartao nao encontrado.", 404);
    const amount = money(amountValue);
    const balance = money(found.rows[0].balance) + amount;
    const updated = await client.query("UPDATE cards SET balance = $3 WHERE tenant_id = $1 AND id = $2 RETURNING *", [tenantId, cardId, balance]);
    await client.query(
      `INSERT INTO transactions(id, tenant_id, type, card_id, amount, created_at, description)
       VALUES($1, $2, 'recharge', $3, $4, NOW(), 'Recarga')`,
      [uid("tx"), tenantId, cardId, amount]
    );
    await client.query(
      "INSERT INTO audit_logs(tenant_id, action, entity_type, entity_id, metadata) VALUES($1, 'card.recharge', 'card', $2, $3)",
      [tenantId, cardId, JSON.stringify({ amount })]
    );
    await client.query("COMMIT");
    return rowToCard(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function itemNameFromDescription(description) {
  return String(description || "Debito").replace(/^\d+x\s+/, "") || "Debito";
}

async function debitCard(tenantId, cardId, body) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM cards WHERE tenant_id = $1 AND id = $2 FOR UPDATE", [tenantId, cardId]);
    if (!found.rowCount) throw dbError("Cartao nao encontrado.", 404);
    const amount = money(body.amount);
    const currentBalance = money(found.rows[0].balance);
    if (currentBalance < amount) throw dbError("Saldo insuficiente.", 409);
    if (body.stallId) {
      const stall = await client.query("SELECT id FROM stalls WHERE tenant_id = $1 AND id = $2", [tenantId, body.stallId]);
      if (!stall.rowCount) throw dbError("Barraca nao encontrada.", 404);
    }
    const balance = money(currentBalance - amount);
    const updated = await client.query("UPDATE cards SET balance = $3 WHERE tenant_id = $1 AND id = $2 RETURNING *", [tenantId, cardId, balance]);
    const txId = uid("tx");
    const quantity = Number(body.quantity || 1);
    const unitPrice = money(body.unitPrice || amount);
    await client.query(
      `INSERT INTO transactions(id, tenant_id, type, card_id, stall_id, amount, quantity, unit_price, created_at, description)
       VALUES($1, $2, 'debit', $3, $4, $5, $6, $7, NOW(), $8)`,
      [txId, tenantId, cardId, body.stallId || null, amount, quantity, unitPrice, body.description || "Debito"]
    );
    await client.query(
      `INSERT INTO transaction_items(tenant_id, transaction_id, stall_id, item_id, item_name, quantity, unit_price, total)
       VALUES($1, $2, $3, $4, $5, $6, $7, $8)`,
      [tenantId, txId, body.stallId || null, body.itemId || null, itemNameFromDescription(body.description), quantity, unitPrice, amount]
    );
    await client.query(
      "INSERT INTO audit_logs(tenant_id, action, entity_type, entity_id, metadata) VALUES($1, 'card.debit', 'card', $2, $3)",
      [tenantId, cardId, JSON.stringify({ amount, stallId: body.stallId || null })]
    );
    await client.query("COMMIT");
    return rowToCard(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  money,
  uid,
  ensureDefaultSystemUser,
  getDb,
  getTenant,
  createTenant,
  deleteTenant,
  toggleTenant,
  renewTenant,
  createCard,
  createCardsBatch,
  createStall,
  deleteStall,
  createItem,
  updateItem,
  deleteItem,
  getCardForQr,
  rechargeCard,
  debitCard,
};
