import { test } from "node:test";
import assert from "node:assert/strict";
import { runAffCheck, shopOffers, shopProducts, validatedReport } from "../src/shopee.ts";

const env: any = { SHOPEE_APP_ID: "123", SHOPEE_SECRET: "s", SHOPEE_AFF_ENDPOINT: "https://open-api.affiliate.shopee.vn/graphql", MOCK: "1" };

function stubFetch(handler: (query: string) => any) {
  const seen: string[] = [];
  const old = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: any) => {
    const q = JSON.parse(init.body).query as string;
    seen.push(q);
    assert.match(init.headers.Authorization, /^SHA256 Credential=123, Timestamp=\d+, Signature=[0-9a-f]{64}$/);
    return new Response(JSON.stringify(handler(q)), { status: 200 });
  }) as any;
  return { seen, restore: () => { globalThis.fetch = old; } };
}

test("shopProducts lọc theo shopId, hoa hồng cao trước; shopOffers đọc tỷ lệ dạng 0.0123", async () => {
  const f = stubFetch((q) => q.includes("shopOfferV2")
    ? { data: { shopOfferV2: { nodes: [{ shopId: 478043326, shopName: "Opalina", commissionRate: "0.06", offerLink: "x", ratingStar: "4.9" }] } } }
    : { data: { productOfferV2: { nodes: [{ itemId: 1, productName: "Nhẫn", commissionRate: "0.09", priceMin: "200000", sales: 10, ratingStar: "5" }] } } });
  try {
    const p = await shopProducts(env, "478043326", 20);
    assert.match(f.seen[0], /productOfferV2\(shopId:478043326,sortType:5,page:1,limit:20\)/);
    assert.equal(p[0].commissionRate, 0.09);
    const s = await shopOffers(env, { shopId: "478043326", limit: 1 });
    assert.match(f.seen[1], /shopOfferV2\(shopId:478043326,sortType:2,limit:1\)/);
    assert.equal(s[0].commissionRate, 0.06);
  } finally { f.restore(); }
});

test("validatedReport đọc hết các trang theo scrollId", async () => {
  let n = 0;
  const f = stubFetch(() => ({ data: { validatedReport: { nodes: [{ conversionId: ++n, purchaseTime: 1, totalCommission: "100", netCommission: "90", utmContent: "fb" }], pageInfo: { hasNextPage: n < 2, scrollId: "abc" } } } }));
  try {
    const rows = await validatedReport(env, "777");
    assert.equal(rows.length, 2);
    assert.match(f.seen[1], /scrollId:"abc"/);
    assert.equal(rows[1].netCommission, 90);
  } finally { f.restore(); }
});

test("runAffCheck gọi thật cả khi MOCK=1 và báo lỗi 10035 rõ ràng", async () => {
  const f = stubFetch(() => ({ errors: [{ message: "You currently do not have access", extensions: { code: 10035 } }] }));
  try {
    const r = await runAffCheck(env, "478043326", 1_800_000_000);
    assert.equal(r.length, 5);
    const bad = r.filter((x) => !x.ok);
    assert.equal(bad.length, 4);
    assert.equal(bad[0].code, 10035);
    assert.match(bad[0].message, /chưa được cấp quyền Open API/);
    assert.match(r.find((x) => x.api === "generateShortLink")!.message, /bỏ qua/);
  } finally { f.restore(); }
});
