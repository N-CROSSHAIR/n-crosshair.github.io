import test from "node:test";
import assert from "node:assert";
import {
  isUuid, isVersion, validateTelemetry, validateDownload, cleanRam,
} from "../_lib/validate.mjs";

const ID = "11111111-2222-4333-8444-555555555555";

test("isUuid / isVersion", () => {
  assert.equal(isUuid(ID), true);
  assert.equal(isUuid("nope"), false);
  assert.equal(isVersion("1.0.2"), true);
  assert.equal(isVersion("1.0.2-beta.1"), true);
  assert.equal(isVersion("bad version!"), false);
});

test("validateTelemetry rejects missing consent for register", () => {
  const r = validateTelemetry({ action: "register", installationId: ID, appVersion: "1.0.2" });
  assert.equal(r.ok, false);
});

test("validateTelemetry accepts register with hardware", () => {
  const r = validateTelemetry({
    action: "register", installationId: ID, appVersion: "1.0.2", consent: true,
    cpuModel: "CPU", gpuModel: "GPU", ramGb: 16, cpuCores: 8, cpuLogical: 16,
    osEdition: "Win 11", osVersion: "10.0.22631", osArch: "x64",
    displayWidth: 1920, displayHeight: 1080,
  });
  assert.equal(r.ok, true);
  assert.equal(r.value.hardware.ramGb, 16);
  assert.equal(r.value.hardware.gpuModel, "GPU");
});

test("validateTelemetry defaults unknown hardware fields safely", () => {
  const r = validateTelemetry({
    action: "heartbeat", installationId: ID, appVersion: "1.0.2", consent: true,
  });
  assert.equal(r.ok, true);
  assert.equal(r.value.hardware.gpuModel, "Unknown");
  assert.equal(r.value.hardware.cpuModel, "Unknown");
});

test("validateTelemetry consent + delete actions", () => {
  assert.equal(validateTelemetry({ action: "consent", installationId: ID, appVersion: "1.0.2", consent: false }).ok, true);
  assert.equal(validateTelemetry({ action: "delete", installationId: ID, appVersion: "1.0.2" }).ok, true);
  assert.equal(validateTelemetry({ action: "bogus", installationId: ID, appVersion: "1.0.2" }).ok, false);
});

test("cleanRam bounds", () => {
  assert.equal(cleanRam(16), 16);
  assert.equal(cleanRam(-1), null);
  assert.equal(cleanRam(99999), null);
});

test("validateDownload dedupe id + version", () => {
  assert.equal(validateDownload({ eventId: ID, installerVersion: "1.0.2", source: "web" }).ok, true);
  assert.equal(validateDownload({ eventId: "x", installerVersion: "1.0.2" }).ok, false);
  assert.equal(validateDownload({ eventId: ID, installerVersion: "bad!" }).ok, false);
});