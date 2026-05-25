const fs = require("fs");
const path = require("path");
const { pool } = require("../db/pool");
const { runMigrations } = require("../db/migrate");

const DB_FILE = process.env.JSON_DB_FILE || path.join(__dirname, "..", "data", "db.json");

const money = (value) => Math.round(Number(value || 0) * 100) / 100;

function normalizeRole(role) {
  if (role === "admin" || role === "cashier") return "church";
  if (role === "master") return "master";
  return role || "church";
}

function itemNameFromDescription(description) {
  return String(description || "Debito").replace(/^\d+x\s+/, "") || "Debito";
}

async function migrate() {
  if (!fs.existsSync(DB_FILE)) {
    throw new Error(`Arquivo JSON nao encontrado: ${DB_FILE}`);
  }
  const db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  await runMigrations();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    for (const user of db.systemUsers || []) {
      await client.query(
        `INSERT INTO users(id, tenant_id, name, role, pin)
         VALUES($1, NULL, $2, 'master', $3)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, pin = EXCLUDED.pin`,
        [user.id, user.name, user.pin]
      );
    }

    for (const tenant of db.tenants || []) {
      await client.query(
        `INSERT INTO tenants(id, name, enabled, active_until)
         VALUES($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           enabled = EXCLUDED.enabled,
           active_until = EXCLUDED.active_until`,
        [tenant.id, tenant.name, tenant.enabled !== false, tenant.activeUntil || "2026-06-30"]
      );

      for (const stall of tenant.stalls || []) {
        await client.query(
          `INSERT INTO stalls(id, tenant_id, name)
           VALUES($1, $2, $3)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, tenant_id = EXCLUDED.tenant_id`,
          [stall.id, tenant.id, stall.name]
        );

        for (const item of stall.items || []) {
          await client.query(
            `INSERT INTO items(id, tenant_id, stall_id, name, price)
             VALUES($1, $2, $3, $4, $5)
             ON CONFLICT (id) DO UPDATE SET
               tenant_id = EXCLUDED.tenant_id,
               stall_id = EXCLUDED.stall_id,
               name = EXCLUDED.name,
               price = EXCLUDED.price`,
            [item.id, tenant.id, stall.id, item.name, money(item.price)]
          );
        }
      }

      for (const user of tenant.users || []) {
        await client.query(
          `INSERT INTO users(id, tenant_id, name, role, pin, stall_id)
           VALUES($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET
             tenant_id = EXCLUDED.tenant_id,
             name = EXCLUDED.name,
             role = EXCLUDED.role,
             pin = EXCLUDED.pin,
             stall_id = EXCLUDED.stall_id`,
          [user.id, tenant.id, user.name, normalizeRole(user.role), user.pin, user.stallId || null]
        );
      }

      for (const card of tenant.cards || []) {
        await client.query(
          `INSERT INTO cards(id, tenant_id, balance, status, created_at)
           VALUES($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO UPDATE SET
             tenant_id = EXCLUDED.tenant_id,
             balance = EXCLUDED.balance,
             status = EXCLUDED.status,
             created_at = EXCLUDED.created_at`,
          [card.id, tenant.id, money(card.balance), card.status || "active", card.createdAt || new Date().toISOString()]
        );
      }

      for (const tx of tenant.transactions || []) {
        const quantity = tx.quantity === undefined ? null : Number(tx.quantity);
        const unitPrice = tx.unitPrice === undefined ? null : money(tx.unitPrice);
        await client.query(
          `INSERT INTO transactions(id, tenant_id, type, card_id, stall_id, amount, quantity, unit_price, created_at, description)
           VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO UPDATE SET
             tenant_id = EXCLUDED.tenant_id,
             type = EXCLUDED.type,
             card_id = EXCLUDED.card_id,
             stall_id = EXCLUDED.stall_id,
             amount = EXCLUDED.amount,
             quantity = EXCLUDED.quantity,
             unit_price = EXCLUDED.unit_price,
             created_at = EXCLUDED.created_at,
             description = EXCLUDED.description`,
          [
            tx.id,
            tenant.id,
            tx.type,
            tx.cardId || null,
            tx.stallId || null,
            money(tx.amount),
            quantity,
            unitPrice,
            tx.createdAt || new Date().toISOString(),
            tx.description || null,
          ]
        );

        if (tx.type === "debit") {
          const itemQuantity = quantity || 1;
          const itemUnitPrice = unitPrice || money(tx.amount);
          await client.query(
            `INSERT INTO transaction_items(tenant_id, transaction_id, stall_id, item_id, item_name, quantity, unit_price, total)
             SELECT $1, $2, $3, NULL, $4, $5, $6, $7
             WHERE NOT EXISTS (SELECT 1 FROM transaction_items WHERE transaction_id = $2)`,
            [tenant.id, tx.id, tx.stallId || null, itemNameFromDescription(tx.description), itemQuantity, itemUnitPrice, money(tx.amount)]
          );
        }
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

migrate()
  .then(() => {
    console.log(`Migracao concluida a partir de ${DB_FILE}`);
    return pool.end();
  })
  .catch((error) => {
    console.error(error);
    pool.end().finally(() => process.exit(1));
  });
