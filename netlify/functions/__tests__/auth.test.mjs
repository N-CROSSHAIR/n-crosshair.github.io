import test from "node:test";
import assert from "node:assert";
import bcrypt from "bcryptjs";
import {
  verifyPassword, buildSessionCookie, buildClearCookie, SESSION_COOKIE,
} from "../_lib/auth.mjs";

test("verifyPassword with ADMIN_PASSWORD (timing-safe)", async () => {
  process.env.ADMIN_PASSWORD = "s3cret-pass";
  delete process.env.ADMIN_PASSWORD_HASH;
  assert.equal((await verifyPassword("s3cret-pass")).ok, true);
  assert.equal((await verifyPassword("wrong")).ok, false);
  assert.equal((await verifyPassword("")).ok, false);
});

test("verifyPassword with ADMIN_PASSWORD_HASH (bcrypt)", async () => {
  delete process.env.ADMIN_PASSWORD;
  process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync("hunter2hunter2", 10);
  assert.equal((await verifyPassword("hunter2hunter2")).ok, true);
  assert.equal((await verifyPassword("nope")).ok, false);
});

test("verifyPassword not configured", async () => {
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD_HASH;
  const r = await verifyPassword("anything");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "not-configured");
});

test("session cookie is hardened", () => {
  const cookie = buildSessionCookie("tok", new Date());
  assert.ok(cookie.startsWith(SESSION_COOKIE + "=tok"));
  assert.ok(cookie.includes("HttpOnly"));
  assert.ok(cookie.includes("Secure"));
  assert.ok(cookie.includes("SameSite=Strict"));
  assert.ok(buildClearCookie().includes("Max-Age=0"));
});