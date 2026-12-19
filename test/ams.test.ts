import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  READ_APIS, WRITE_APIS, amsGet, amsPath, authStartUrl, buildQuery, decode, exchangeCode, explain, isReadPath, last30,
  monthRange, parseCallback, prevMonth, reportEndTs, runAmsCheck, sign, takeAmsState,
} from "../src/ams.ts";
import { seal } from "../src/oauth.ts";

const ADMIN = "admin-token-for-tests-123";
const KEY = "test-partner-key";

/** D1 giả, đủ cho các câu lệnh của src/ams.ts. */
function fakeDb() {
  const shops = new Map<number, any>();
  const states = new Map<string, { platform: string; created_at: number }>();
  const stmt = (sql: string, a: any[] = []): any => ({
    bind: (...b: any[]) => stmt(sql, b),
    async run() {
      if (sql.startsWith("INSERT INTO oauth_states")) states.set(a[0], { platform: a[1], created_at: a[2] });
      if (sql.startsWith("INSERT INTO shopee_shops")) {
        shops.set(a[0], { shop_id: a[0], partner_id: a[1], access_enc: a[2], refresh_enc: a[3], expires_at: a[4], refresh_expires_at: a[5], updated_at: a[6] });
      }
      if (sql.startsWith("DELETE FROM shopee_shops")) return { meta: { changes: shops.delete(a[0]) ? 1 : 0 } };
      return { meta: { changes: 1 } };
    },
    async first() {
      if (sql.startsWith("DELETE FROM oauth_states WHERE state=?")) {
        const r = states.get(a[0]);
        if (!r || r.platform !== a[1]) return null;
        states.delete(a[0]);
        return { created_at: r.created_at };
      }
      if (sql.startsWith("SELECT * FROM shopee_shops WHERE shop_id=?")) return shops.get(a[0]) ?? null;
      if (sql.includes("FROM shopee_shops ORDER BY")) return [...shops.values()][0] ?? null;
      return null;
    },
    async all() { return { results: [] }; },
  });
  return { shops, states, prepare: (sql: string) => stmt(sql), batch: async (list: any[]) => { for (const s of list) await s.run(); return []; } };
}

const env = (db = fakeDb()): any => ({ DB: db, ADMIN_TOKEN: ADMIN, SHOPEE_OP_PARTNER_ID: "2060399", SHOPEE_OP_PARTNER_KEY: KEY });

async function withToken(e: any, shopId: number, expiresAt: number) {
  e.DB.shops.set(shopId, {
    shop_id: shopId, partner_id: 2060399, access_enc: await seal(ADMIN, "ACCESS_OLD"), refresh_enc: await seal(ADMIN, "REFRESH_OLD"),
    expires_at: expiresAt, refresh_expires_at: expiresAt + 30 * 86400, updated_at: 0,
  });
}

/** fetch giả: ghi lại mọi request, trả JSON theo path. */
function fakeFetch(handler: (path: string, q: URLSearchParams, init: any) => any) {
  const calls: { method: string; path: string; q: URLSearchParams; body?: any }[] = [];
  const fn: any = async (url: string, init: any = {}) => {
    const u = new URL(url);
    calls.push({ method: init.method ?? "GET", path: u.pathname, q: u.searchParams, body: init.body ? JSON.parse(init.body) : undefined });
    const out = handler(u.pathname, u.searchParams, init);
    return new Response(JSON.stringify(out), { status: 200 });
  };
  return { fn, calls };
}

test("AMS có đủ 36 API: 24 đọc, 12 ghi, không trùng nhau", () => {
  assert.equal(READ_APIS.length, 24);
  assert.equal(WRITE_APIS.length, 12);
  for (const w of WRITE_APIS) assert.equal(isReadPath(amsPath(w)), false, w);
  assert.equal(new Set([...READ_APIS, ...WRITE_APIS]).size, 36);
});

test("chữ ký Open Platform v2 = HMAC-SHA256(key, partner_id+path+timestamp+access_token+shop_id)", async () => {
  const path = "/api/v2/ams/get_shop_performance";
  const want = createHmac("sha256", KEY).update(`2060399${path}1700000000TOKEN123`).digest("hex");
  assert.equal(await sign(2060399, path, 1700000000, KEY, "TOKEN", 123), want);
  const pub = createHmac("sha256", KEY).update("2060399/api/v2/auth/token/get1700000000").digest("hex");
  assert.equal(await sign(2060399, "/api/v2/auth/token/get", 1700000000, KEY), pub);
});

test("API ghi bị chặn trước khi gửi request", async () => {
  const e = env();
  await withToken(e, 1, 2e9);
  const f = fakeFetch(() => ({ error: "" }));
  for (const w of WRITE_APIS) {
    await assert.rejects(amsGet(e, 1, w, {}, f.fn), (err: any) => err.code === "blocked_write");
  }
  assert.equal(f.calls.length, 0);
});

test("buildQuery bỏ giá trị rỗng, lặp khoá cho mảng", () => {
  assert.equal(buildQuery({ a: 1, b: "", c: undefined, d: [1, 2], e: true, f: "x y" }), "a=1&d=1&d=2&e=true&f=x%20y");
});

test("decode: lỗi nghiệp vụ trong HTTP 200 thành AmsError", () => {
  assert.deepEqual(decode(200, '{"error":"","response":{"x":1}}').response, { x: 1 });
  assert.throws(() => decode(200, '{"error":"error_business","message":"Please agree to the AMS T&C in Seller Center","request_id":"r1"}'),
    (e: any) => e.code === "error_business" && e.requestId === "r1");
  assert.throws(() => decode(500, "<html>"), (e: any) => e.code === "invalid_json");
  assert.match(explain("error_business", "Please agree to the AMS T&C in Seller Center - Affiliate Marketing Solutions first"), /điều khoản AMS/);
});

test("đọc code, shop_id, state từ địa chỉ Shopee chuyển về", () => {
  assert.deepEqual(parseCallback("https://opalina.vn/?code=abcDEF123&shop_id=555&state=xyz"), { code: "abcDEF123", shopId: 555, state: "xyz" });
  assert.equal(parseCallback("https://opalina.vn/?shop_id=555"), null);
  assert.equal(parseCallback("không phải url"), null);
  assert.equal(parseCallback("https://opalina.vn/?code=a%20b&shop_id=1"), null);
});

test("khoảng Last30d theo ngày dữ liệu mới nhất", () => {
  assert.deepEqual(last30("2025-08-19"), { start: "20250721", end: "20250819" });
  assert.deepEqual(last30("20251231"), { start: "20251202", end: "20251231" });
  assert.deepEqual(last30(undefined, Date.UTC(2026, 11, 19, 8) / 1000), { start: "20261119", end: "20261218" });
});

test("cấp quyền: địa chỉ Shopee có state, state dùng 1 lần", async () => {
  const e = env();
  const u = new URL(await authStartUrl(e, "https://opl-affiliate.example.workers.dev", 1000));
  assert.equal(u.origin + u.pathname, "https://open.shopee.com/auth");
  assert.equal(u.searchParams.get("partner_id"), "2060399");
  assert.equal(u.searchParams.get("redirect_uri"), "https://opl-affiliate.example.workers.dev/oauth/shopee/callback");
  const st = u.searchParams.get("state")!;
  assert.equal(await takeAmsState(e, st, 1100), true);
  assert.equal(await takeAmsState(e, st, 1100), false);
  e.SHOPEE_OP_REDIRECT = "https://opalina.vn/";
  const u2 = new URL(await authStartUrl(e, "https://x.dev", 1000));
  assert.equal(u2.searchParams.get("redirect_uri"), "https://opalina.vn/");
});

test("đổi code lấy token, token được mã hoá trong D1", async () => {
  const e = env();
  const f = fakeFetch(() => ({ error: "", access_token: "ACC1", refresh_token: "REF1", expire_in: 14400 }));
  await exchangeCode(e, "CODE1", 77, 1000, f.fn);
  assert.equal(f.calls[0].path, "/api/v2/auth/token/get");
  assert.equal(f.calls[0].method, "POST");
  assert.deepEqual(f.calls[0].body, { code: "CODE1", shop_id: 77, partner_id: 2060399 });
  const row = e.DB.shops.get(77);
  assert.ok(row && !row.access_enc.includes("ACC1") && !row.refresh_enc.includes("REF1"));
  assert.equal(row.expires_at, 1000 + 14400 - 120);
});

test("amsGet: GET có chữ ký shop; token hết hạn thì tự làm mới trước", async () => {
  const e = env();
  await withToken(e, 77, 500);
  const f = fakeFetch((path) => path.endsWith("/access_token/get")
    ? { error: "", access_token: "ACC_NEW", refresh_token: "REF_NEW", expire_in: 14400 }
    : { error: "", response: { min_rate: 1, max_rate: 5 } });
  const r = await amsGet(e, 77, "get_shop_suggested_rate", {}, f.fn, 1000);
  assert.deepEqual(r.response, { min_rate: 1, max_rate: 5 });
  assert.equal(f.calls[0].path, "/api/v2/auth/access_token/get");
  assert.deepEqual(f.calls[0].body, { refresh_token: "REFRESH_OLD", shop_id: 77, partner_id: 2060399 });
  const c = f.calls[1];
  assert.equal(c.method, "GET");
  assert.equal(c.path, "/api/v2/ams/get_shop_suggested_rate");
  assert.equal(c.q.get("access_token"), "ACC_NEW");
  assert.equal(c.q.get("shop_id"), "77");
  const want = createHmac("sha256", KEY).update(`2060399${c.path}${c.q.get("timestamp")}ACC_NEW77`).digest("hex");
  assert.equal(c.q.get("sign"), want);
});

test("runAmsCheck chỉ gọi API đọc, bằng GET, và báo lỗi từng API", async () => {
  const e = env();
  await withToken(e, 9, 2e9);
  const f = fakeFetch((path) => {
    const api = path.split("/").pop();
    if (api === "get_performance_data_update_time") return { error: "", response: { last_report_date: "2026-12-18" } };
    if (api === "get_open_campaign_added_product") return { error: "", response: { item_list: [{ item_id: 11, item_name: "Nhẫn", commission_rate: 5 }], total_count: 1 } };
    if (api === "get_targeted_campaign_list") return { error: "", response: { campaign_list: [{ campaign_id: 3, campaign_source: "Seller" }], total_count: 1 } };
    if (api === "get_affiliate_performance") return { error: "error_business", message: "Please agree to the AMS T&C in Seller Center - Affiliate Marketing Solutions first", request_id: "rq" };
    return { error: "", response: {} };
  });
  const res = await runAmsCheck(e, 9, f.fn, Date.UTC(2026, 11, 19) / 1000);
  assert.equal(res.length, READ_APIS.length);
  for (const c of f.calls) {
    assert.equal(c.method, "GET");
    assert.ok(isReadPath(c.path), c.path);
  }
  const conv = f.calls.find((c) => c.path.endsWith("/get_conversion_report"))!;
  assert.equal(Number(conv.q.get("place_order_time_end")), reportEndTs("2026-12-18"));
  assert.equal(f.calls.find((c) => c.path.endsWith("/get_managed_affiliate_list"))?.q.get("page_no"), "0");
  const shop = f.calls.find((c) => c.path.endsWith("/get_shop_performance"))!;
  assert.equal(shop.q.get("start_date"), "20261119");
  assert.equal(shop.q.get("end_date"), "20261218");
  const bad = res.find((r) => r.api === "get_affiliate_performance")!;
  assert.equal(bad.ok, false);
  assert.match(bad.message, /điều khoản AMS/);
  assert.equal(res.find((r) => r.api === "get_targeted_campaign_settings")?.skipped, undefined);
  assert.equal(f.calls.find((c) => c.path.endsWith("/get_targeted_campaign_settings"))?.q.get("campaign_id"), "3");
  assert.equal(f.calls.find((c) => c.path.endsWith("/batch_get_products_suggested_rate"))?.q.get("item_id_list"), "11");
  assert.equal(res.find((r) => r.api === "get_open_campaign_batch_task_result")?.skipped, true);
});

test("mốc thời gian theo ngày dữ liệu và theo tháng đối soát (giờ VN)", () => {
  // 2026-12-17 23:59:59 giờ VN = 2026-12-17 16:59:59 UTC
  assert.equal(reportEndTs("2026-12-17"), Date.UTC(2026, 11, 17, 16, 59, 59) / 1000);
  assert.deepEqual(monthRange("202611", 2e9), [Date.UTC(2026, 9, 31, 17) / 1000, Date.UTC(2026, 10, 30, 16, 59, 59) / 1000]);
  const cap = reportEndTs("2026-12-17");
  assert.equal(monthRange("202612", cap)![1], cap);
  assert.equal(monthRange("2026-12", cap), null);
});

test("tháng trước", () => {
  assert.equal(prevMonth("202612"), "202611");
  assert.equal(prevMonth(202601), "202512");
  assert.equal(prevMonth("x"), null);
});

test("báo cáo đối soát: thử tháng trước khi Shopee báo mốc quá muộn, chỉ giữ một dòng kết quả", async () => {
  const e = env();
  await withToken(e, 9, 2e9);
  const f = fakeFetch((path, q) => {
    const api = path.split("/").pop();
    if (api === "get_performance_data_update_time") return { error: "", response: { last_report_date: "2026-12-17" } };
    if (api === "get_validation_list") return { error: "", response: { validation_list: [{ validation_id: "v1", validation_month: 202612, campaign_source: "Seller" }] } };
    if (api === "get_validation_report") {
      return Number(q.get("place_order_time_end")) > Date.UTC(2026, 11, 1) / 1000
        ? { error: "error_param", message: "invalid param, detail:place_order_time_end too late" }
        : { error: "", response: { list: [{ order_sn: "A" }], total_count: 1 } };
    }
    return { error: "", response: {} };
  });
  const res = await runAmsCheck(e, 9, f.fn, Date.UTC(2026, 11, 19) / 1000);
  const rows = res.filter((r) => r.api === "get_validation_report");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].ok, true);
  assert.equal(f.calls.filter((c) => c.path.endsWith("/get_validation_report")).length, 1);
  assert.equal(res.length, READ_APIS.length);
});
