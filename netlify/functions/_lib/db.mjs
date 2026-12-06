// PostgreSQL connection pool (Supabase / Neon / any managed Postgres).
// The connection string comes from DATABASE_URL and is NEVER exposed client-side.
import pg from "pg";

const { Pool } = pg;

let pool;

function connectionString() {
  return process.env.DATABASE_URL || "";
}

export function isConfigured() {
  return Boolean(connectionString());
}

export function getPool() {
  if (!connectionString()) {
    throw new Error("DATABASE_URL is not configured.");
  }
  if (!pool) {
    const cs = connectionString();
    const disableSsl = /sslmode=disable/i.test(cs);
    pool = new Pool({
      connectionString: cs,
      max: 1,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
      ssl: disableSsl ? false : { rejectUnauthorized: false },
    });
    pool.on("error", () => {
      /* swallow idle-time errors; the next query will surface real failures */
    });
  }
  return pool;
}

export async function query(text, params = []) {
  const p = getPool();
  const result = await p.query(text, params);
  return result;
}

export async function withClient(fn) {
  const p = getPool();
  const client = await p.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}