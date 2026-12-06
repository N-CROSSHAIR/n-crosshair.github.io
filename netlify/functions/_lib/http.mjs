// Shared HTTP helpers: JSON responses, security headers, cookie parsing.
// No secrets are ever sent to the client.

const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

export function json(statusCode, payload, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      ...BASE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
    body: JSON.stringify(payload),
  };
}

export function ok(payload = { ok: true }, extraHeaders = {}) {
  return json(200, payload, extraHeaders);
}

export function error(statusCode, message, extraHeaders = {}) {
  return json(statusCode, { ok: false, error: message }, extraHeaders);
}

export function parseCookies(header) {
  const out = {};
  if (!header || typeof header !== "string") return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function readBody(event) {
  try {
    if (!event || !event.body) return {};
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, "base64").toString("utf8")
      : event.body;
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

export function clientIp(event) {
  const h = (event && event.headers) || {};
  return (
    h["x-nf-client-connection-ip"] ||
    h["x-forwarded-for"] ||
    h["client-ip"] ||
    "unknown"
  );
}

export function userAgent(event) {
  const h = (event && event.headers) || {};
  return (h["user-agent"] || "unknown").slice(0, 256);
}