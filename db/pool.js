const { Pool } = require("pg");

const connectionString = process.env.DATABASE_URL;

const pool = new Pool({
  connectionString,
  host: connectionString ? undefined : process.env.PGHOST || "localhost",
  port: connectionString ? undefined : Number(process.env.PGPORT || 5432),
  database: connectionString ? undefined : process.env.PGDATABASE || "festicard",
  user: connectionString ? undefined : process.env.PGUSER || "postgres",
  password: connectionString ? undefined : process.env.PGPASSWORD || "postgres",
  max: Number(process.env.PGPOOL_MAX || 10),
});

module.exports = { pool };
