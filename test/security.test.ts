import { test } from "node:test";
import assert from "node:assert/strict";
import { allow, checkSession, csp, makeSession, safeEqual, sameOrigin } from "../src/security.ts";

test("giới hạn tần suất: quá ngưỡng thì chặn, sang cửa sổ mới thì mở lại", () => {
  const k = "t:" + Math.random();
  for (let i = 0; i < 3; i++) assert.equal(allow(k, 3, 60, 1000), true);
  assert.equal(allow(k, 3, 60, 1000), false);
  assert.equal(allow(k, 3, 60, 1061), true);
});

test("phiên ký HMAC: đúng khoá thì hợp lệ, sai khoá, hết hạn hoặc sửa chữ ký thì không", async () => {
  const now = 1_800_000_000;
  const v = await makeSession("khoa-bi-mat-dai", now);
  const ck = `x=1; opl_aff=${v}`;
  assert.equal(await checkSession("khoa-bi-mat-dai", ck, "opl_aff", now + 10), true);
  assert.equal(await checkSession("khoa-khac", ck, "opl_aff", now + 10), false);
  assert.equal(await checkSession("khoa-bi-mat-dai", ck, "opl_aff", now + 8 * 86400), false);
  assert.equal(await checkSession("khoa-bi-mat-dai", ck.replace(/.$/, (c) => (c === "a" ? "b" : "a")), "opl_aff", now), false);
  assert.equal(await checkSession(undefined, ck, "opl_aff", now), false);
});

test("so sánh bí mật", async () => {
  assert.equal(await safeEqual("abc", "abc"), true);
  assert.equal(await safeEqual("abc", "abd"), false);
});

test("chống gửi form chéo trang", () => {
  const o = "https://a.example";
  const r = (h: Record<string, string>) => new Request(o + "/x", { method: "POST", headers: h });
  assert.equal(sameOrigin(r({ origin: o }), o), true);
  assert.equal(sameOrigin(r({ origin: "https://evil.example" }), o), false);
  assert.equal(sameOrigin(r({ "sec-fetch-site": "cross-site" }), o), false);
  assert.equal(sameOrigin(r({ "sec-fetch-site": "same-origin" }), o), true);
  // Chrome gửi Origin "null" khi Referrer-Policy là no-referrer: vẫn phải cho qua nếu cùng trang.
  assert.equal(sameOrigin(r({ origin: "null", "sec-fetch-site": "same-origin" }), o), true);
  assert.equal(sameOrigin(r({ origin: "null", "sec-fetch-site": "cross-site" }), o), false);
  assert.equal(sameOrigin(r({ origin: "null" }), o), false);
  assert.equal(sameOrigin(r({}), o), false);
});

test("CSP chỉ cho script có nonce", () => {
  assert.match(csp("abc"), /script-src 'nonce-abc'/);
  assert.match(csp(), /script-src 'none'/);
  assert.match(csp(), /frame-ancestors 'none'/);
});
