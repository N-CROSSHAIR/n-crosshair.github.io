import test from "node:test";
import assert from "node:assert";
import { parseCookies, readBody, json, error } from "../_lib/http.mjs";

test("parseCookies", () => {
  const c = parseCookies("a=1; ncx_admin=xyz; b=two");
  assert.equal(c.a, "1");
  assert.equal(c.ncx_admin, "xyz");
  assert.equal(c.b, "two");
});

test("readBody parses JSON and base64", () => {
  assert.deepEqual(readBody({ body: '{"x":1}' }), { x: 1 });
  const b64 = Buffer.from('{"y":2}').toString("base64");
  assert.deepEqual(readBody({ body: b64, isBase64Encoded: true }), { y: 2 });
  assert.deepEqual(readBody({ body: "not json" }), null);
});

test("json/error set security headers + no-store", () => {
  const r = error(401, "nope");
  assert.equal(r.statusCode, 401);
  assert.equal(r.headers["Cache-Control"], "no-store");
  assert.equal(r.headers["X-Content-Type-Options"], "nosniff");
  const okRes = json(200, { ok: true });
  assert.equal(okRes.headers["Content-Type"], "application/json; charset=utf-8");
});