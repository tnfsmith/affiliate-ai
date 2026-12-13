import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildAuthHeader } from "../src/shopee.ts";
import { cleanSub, yyyymmdd } from "../src/settings.ts";
import { splitUtm } from "../src/track.ts";
import { cleanClaims } from "../src/writer.ts";

test("chữ ký Shopee Affiliate = sha256(AppId+Timestamp+Payload+Secret)", async () => {
  const payload = JSON.stringify({ query: "{brandOffer{nodes{commissionRate}}}" });
  const h = await buildAuthHeader("123456", "demo", payload, 1577836800);
  const want = createHash("sha256").update(`1234561577836800${payload}demo`).digest("hex");
  assert.equal(h, `SHA256 Credential=123456, Timestamp=1577836800, Signature=${want}`);
});

test("sub-ID chỉ còn chữ và số", () => {
  assert.equal(cleanSub("Nhà cửa-đời sống!"), "Nhacuadoisong");
});

test("ngày theo giờ Việt Nam", () => {
  assert.equal(yyyymmdd(Date.UTC(2026, 11, 13, 18, 0) / 1000), "20261214");
});

test("tách utmContent", () => {
  assert.deepEqual(splitUtm("fb-nhacua-p12-20261213"), ["fb", "nhacua", "p12", "20261213"]);
});

test("bỏ từ nói quá", () => {
  assert.ok(!/nhất|số 1/i.test(cleanClaims("Rẻ nhất, số 1 thị trường")));
});
