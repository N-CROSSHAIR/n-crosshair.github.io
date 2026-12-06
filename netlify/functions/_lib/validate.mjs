// Input validation helpers. Every field that reaches the database is validated
// and length-bounded here to prevent injection / oversized payloads.

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

export function isVersion(value) {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 24 &&
    /^[0-9]+(\.[0-9]+){0,3}(-[0-9A-Za-z.-]+)?$/.test(value)
  );
}

export function cleanString(value, maxLength, { allowEmpty = false } = {}) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!allowEmpty && trimmed.length === 0) return null;
  if (trimmed.length > maxLength) return null;
  return trimmed;
}

export function cleanInt(value, min, max) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n)) return null;
  if (n < min || n > max) return null;
  return n;
}

export function cleanRam(value) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  if (n <= 0 || n > 4096) return null;
  return Math.round(n * 10) / 10;
}

// Validates the full telemetry payload. Returns { ok, value } or { ok:false, error }.
export function validateTelemetry(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid payload." };
  }
  const action = cleanString(body.action, 16);
  if (!action || !["register", "heartbeat", "consent", "delete"].includes(action)) {
    return { ok: false, error: "Invalid action." };
  }
  const id = body.installationId;
  if (!isUuid(id)) return { ok: false, error: "Invalid installation id." };

  const appVersion = body.appVersion;
  if (!isVersion(appVersion)) return { ok: false, error: "Invalid app version." };

  if (action === "consent") {
    if (typeof body.consent !== "boolean") {
      return { ok: false, error: "Invalid consent value." };
    }
    return { ok: true, value: { action, id, appVersion, consent: body.consent } };
  }

  if (action === "delete") {
    return { ok: true, value: { action, id, appVersion } };
  }

  // register + heartbeat require consent === true and hardware fields.
  if (body.consent !== true) {
    return { ok: false, error: "Consent required." };
  }

  const hardware = {
    osEdition: cleanString(body.osEdition, 120, { allowEmpty: true }) || "Unknown",
    osVersion: cleanString(body.osVersion, 60, { allowEmpty: true }) || "Unknown",
    osArch: cleanString(body.osArch, 16, { allowEmpty: true }) || "Unknown",
    cpuModel: cleanString(body.cpuModel, 160, { allowEmpty: true }) || "Unknown",
    cpuLogical: cleanInt(body.cpuLogical, 1, 1024),
    cpuCores: cleanInt(body.cpuCores, 1, 1024),
    gpuModel: cleanString(body.gpuModel, 160, { allowEmpty: true }) || "Unknown",
    ramGb: cleanRam(body.ramGb),
    displayWidth: cleanInt(body.displayWidth, 1, 16384),
    displayHeight: cleanInt(body.displayHeight, 1, 16384),
  };

  return { ok: true, value: { action, id, appVersion, consent: true, hardware } };
}

export function validateDownload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid payload." };
  }
  const id = body.eventId;
  if (!isUuid(id)) return { ok: false, error: "Invalid event id." };
  const installerVersion = body.installerVersion;
  if (!isVersion(installerVersion)) {
    return { ok: false, error: "Invalid installer version." };
  }
  const source = cleanString(body.source, 80, { allowEmpty: true }) || "unknown";
  return { ok: true, value: { id, installerVersion, source } };
}