// Database-backed rate limiting for login attempts (per IP, sliding window).
import { query } from "./db.mjs";

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 10;

export async function isRateLimited(ip) {
  if (!ip || ip === "unknown") return false;
  try {
    const result = await query(
      `select count(*)::int as count from login_attempts
       where ip = $1 and created_at > now() - ($2 || ' milliseconds')::interval`,
      [ip, String(WINDOW_MS)]
    );
    const count = result.rows[0]?.count || 0;
    return count >= MAX_ATTEMPTS;
  } catch {
    return false; // fail open on limiter errors; password check still protects
  }
}

export async function recordAttempt(ip, success) {
  if (!ip || ip === "unknown") return;
  try {
    await query(`insert into login_attempts (ip, success) values ($1, $2)`, [
      ip,
      Boolean(success),
    ]);
  } catch {
    /* best-effort audit log */
  }
}