// POST /admin-auth  — login
// GET  /admin-auth  — session status (me)
// DELETE /admin-auth — logout
import {
  ok,
  error,
  readBody,
  parseCookies,
  clientIp,
  userAgent,
} from "./_lib/http.mjs";
import {
  verifyPassword,
  createSession,
  getSession,
  destroySession,
  buildSessionCookie,
  buildClearCookie,
  SESSION_COOKIE,
} from "./_lib/auth.mjs";
import { isRateLimited, recordAttempt } from "./_lib/rate-limit.mjs";
import { isConfigured } from "./_lib/db.mjs";

export const handler = async (event) => {
  const method = event.httpMethod;

  if (method === "GET") {
    if (!isConfigured()) return error(503, "Backend not configured.");
    const cookies = parseCookies(event.headers?.cookie);
    const session = await getSession(cookies[SESSION_COOKIE]);
    if (!session) return error(401, "Not authenticated.");
    return ok({ ok: true, authenticated: true });
  }

  if (method === "DELETE") {
    const cookies = parseCookies(event.headers?.cookie);
    await destroySession(cookies[SESSION_COOKIE]);
    return ok({ ok: true }, { "Set-Cookie": buildClearCookie() });
  }

  if (method !== "POST") return error(405, "Method not allowed.");

  if (!isConfigured()) return error(503, "Backend not configured.");

  const ip = clientIp(event);
  if (await isRateLimited(ip)) {
    return error(429, "Too many attempts. Try again later.");
  }

  const body = readBody(event);
  if (!body || typeof body.password !== "string") {
    await recordAttempt(ip, false);
    return error(400, "Password required.");
  }

  const result = await verifyPassword(body.password);
  await recordAttempt(ip, result.ok);

  if (!result.ok) {
    if (result.reason === "not-configured") {
      return error(503, "Admin login is not configured on the server.");
    }
    return error(401, "Invalid credentials.");
  }

  const { token, expiresAt } = await createSession(
    userAgent(event),
    ip.slice(0, 40)
  );
  return ok(
    { ok: true, authenticated: true },
    { "Set-Cookie": buildSessionCookie(token, expiresAt) }
  );
};