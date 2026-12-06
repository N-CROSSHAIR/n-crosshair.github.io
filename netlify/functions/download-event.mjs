// POST /download-event — public download tracking (no consent required).
// De-duplicates on eventId so retries / double clicks are not double counted.
import { ok, error, readBody, clientIp } from "./_lib/http.mjs";
import { validateDownload } from "./_lib/validate.mjs";
import { isConfigured, query } from "./_lib/db.mjs";

const lastHit = new Map();
const THROTTLE_MS = 2_000;
function throttled(ip) {
  const now = Date.now();
  const prev = lastHit.get(ip) || 0;
  if (now - prev < THROTTLE_MS) return true;
  lastHit.set(ip, now);
  if (lastHit.size > 5000) lastHit.clear();
  return false;
}

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return error(405, "Method not allowed.");
  if (!isConfigured()) return error(503, "Backend not configured.");

  if (throttled(clientIp(event))) return error(429, "Too many requests.");

  const parsed = validateDownload(readBody(event));
  if (!parsed.ok) return error(400, parsed.error);
  const v = parsed.value;

  try {
    await query(
      `insert into download_events (id, installer_version, source)
       values ($1, $2, $3)
       on conflict (id) do nothing`,
      [v.id, v.installerVersion, v.source]
    );
    return ok({ ok: true });
  } catch (err) {
    console.error("download-event error", err && err.message);
    return error(500, "Storage error.");
  }
};