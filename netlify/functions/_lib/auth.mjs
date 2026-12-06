// Authentication: password verification (bcrypt hash or env password),
// server-side sessions stored in admin_sessions (only the token hash is stored),
// and httpOnly cookie handling.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { query } from "./db.mjs";

export const SESSION_COOKIE = "ncx_admin";
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

// Constant-time string comparison that tolerates different lengths.
function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  const len = Math.max(bufA.length, bufB.length);
  const paddedA = Buffer.alloc(len);
  const paddedB = Buffer.alloc(len);
  bufA.copy(paddedA);
  bufB.copy(paddedB);
  return crypto.timingSafeEqual(paddedA, paddedB) && bufA.length === bufB.length;
}

// Returns { ok:true } | { ok:false, reason }
export async function verifyPassword(password) {
  if (typeof password !== "string" || password.length === 0) {
    return { ok: false, reason: "empty" };
  }
  const hash = process.env.ADMIN_PASSWORD_HASH;
  if (hash) {
    try {
      const match = await bcrypt.compare(password, hash);
      return match ? { ok: true } : { ok: false, reason: "mismatch" };
    } catch {
      return { ok: false, reason: "misconfigured" };
    }
  }
  const plain = process.env.ADMIN_PASSWORD;
  if (plain) {
    return timingSafeEqualStr(password, plain)
      ? { ok: true }
      : { ok: false, reason: "mismatch" };
  }
  return { ok: false, reason: "not-configured" };
}

export async function createSession(userAgent, ipPrefix) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await query(
    `insert into admin_sessions (token_hash, expires_at, user_agent, ip_prefix)
     values ($1, $2, $3, $4)`,
    [tokenHash, expiresAt.toISOString(), userAgent || null, ipPrefix || null]
  );
  return { token, expiresAt };
}

export async function getSession(token) {
  if (!token || typeof token !== "string") return null;
  const tokenHash = sha256(token);
  const result = await query(
    `select id, expires_at, revoked_at from admin_sessions
     where token_hash = $1 limit 1`,
    [tokenHash]
  );
  if (result.rows.length === 0) return null;
  const row = result.rows[0];
  if (row.revoked_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  return row;
}

export async function destroySession(token) {
  if (!token || typeof token !== "string") return;
  const tokenHash = sha256(token);
  await query(`update admin_sessions set revoked_at = now() where token_hash = $1`, [
    tokenHash,
  ]);
}

export function buildSessionCookie(token, expiresAt) {
  const attrs = [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Strict",
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  return attrs.join("; ");
}

export function buildClearCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}