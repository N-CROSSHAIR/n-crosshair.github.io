// POST /telemetry — public ingestion endpoint for the desktop app.
// Actions: register | heartbeat | consent | delete
// No telemetry is stored before consent. All queries are parameterized.
import { ok, error, readBody, clientIp } from "./_lib/http.mjs";
import { validateTelemetry } from "./_lib/validate.mjs";
import { isConfigured, query } from "./_lib/db.mjs";

// Lightweight per-instance throttle to blunt accidental floods.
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

  const ip = clientIp(event);
  if (throttled(ip)) return error(429, "Too many requests.");

  const body = readBody(event);
  const parsed = validateTelemetry(body);
  if (!parsed.ok) return error(400, parsed.error);
  const v = parsed.value;

  try {
    if (v.action === "delete") {
      await query(`delete from installations where id = $1`, [v.id]);
      return ok({ ok: true, deleted: true });
    }

    if (v.action === "consent") {
      await query(
        `insert into installations (id, app_version, consent, consent_at, consent_version, first_seen, last_seen)
         values ($1, $2, $3, $4, $5, now(), now())
         on conflict (id) do update set
           consent = excluded.consent,
           consent_at = coalesce(installations.consent_at, excluded.consent_at),
           consent_version = excluded.consent_version,
           app_version = excluded.app_version,
           last_seen = now()`,
        [v.id, v.appVersion, v.consent, v.consent ? new Date().toISOString() : null, v.appVersion]
      );
      return ok({ ok: true });
    }

    const h = v.hardware;
    const params = [
      v.id, v.appVersion,
      h.osEdition, h.osVersion, h.osArch,
      h.cpuModel, h.cpuLogical, h.cpuCores,
      h.gpuModel, h.ramGb, h.displayWidth, h.displayHeight,
    ];

    if (v.action === "register") {
      await query(
        `insert into installations
           (id, app_version, os_edition, os_version, os_arch, cpu_model, cpu_logical, cpu_cores,
            gpu_model, ram_gb, display_width, display_height, consent, consent_at, consent_version,
            first_seen, last_seen, launch_count)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true, now(), $2, now(), now(), 1)
         on conflict (id) do update set
           app_version = excluded.app_version,
           os_edition = excluded.os_edition, os_version = excluded.os_version, os_arch = excluded.os_arch,
           cpu_model = excluded.cpu_model, cpu_logical = excluded.cpu_logical, cpu_cores = excluded.cpu_cores,
           gpu_model = excluded.gpu_model, ram_gb = excluded.ram_gb,
           display_width = excluded.display_width, display_height = excluded.display_height,
           consent = true,
           consent_at = coalesce(installations.consent_at, excluded.consent_at),
           consent_version = excluded.consent_version,
           last_seen = now(),
           launch_count = installations.launch_count + 1,
           deleted_at = null`,
        params
      );
      await query(
        `insert into launch_events (installation_id, app_version) values ($1, $2)`,
        [v.id, v.appVersion]
      );
      await query(`insert into version_history (app_version) values ($1)`, [v.appVersion]);
      return ok({ ok: true });
    }

    // heartbeat
    await query(
      `insert into installations
         (id, app_version, os_edition, os_version, os_arch, cpu_model, cpu_logical, cpu_cores,
          gpu_model, ram_gb, display_width, display_height, consent, consent_at, consent_version,
          first_seen, last_seen, launch_count)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true, now(), $2, now(), now(), 1)
       on conflict (id) do update set
         app_version = excluded.app_version,
         os_edition = excluded.os_edition, os_version = excluded.os_version, os_arch = excluded.os_arch,
         cpu_model = excluded.cpu_model, cpu_logical = excluded.cpu_logical, cpu_cores = excluded.cpu_cores,
         gpu_model = excluded.gpu_model, ram_gb = excluded.ram_gb,
         display_width = excluded.display_width, display_height = excluded.display_height,
         consent = true,
         last_seen = now()`,
      params
    );
    await query(
      `insert into heartbeats (installation_id, app_version) values ($1, $2)`,
      [v.id, v.appVersion]
    );
    return ok({ ok: true });
  } catch (err) {
    console.error("telemetry error", err && err.message);
    return error(500, "Storage error.");
  }
};