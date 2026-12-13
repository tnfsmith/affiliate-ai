// Shopee Affiliate Open API (GraphQL). Khác với Shopee Open Platform (open.shopee.com).
// Chữ ký: sha256(AppId + Timestamp + Payload + Secret), Payload là đúng chuỗi body gửi đi.
import type { ConversionRow, Env, ProductOffer } from "./types.ts";

export class ShopeeError extends Error {
  code?: number;
  constructor(message: string, code?: number) {
    super(message);
    this.code = code;
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function buildAuthHeader(appId: string, secret: string, payload: string, ts: number): Promise<string> {
  const signature = await sha256Hex(`${appId}${ts}${payload}${secret}`);
  return `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${signature}`;
}

/** Chuỗi GraphQL an toàn cho tham số dạng string. */
export function gqlString(s: string): string {
  return JSON.stringify(s);
}

export async function gql<T>(env: Env, query: string): Promise<T> {
  if (!env.SHOPEE_APP_ID || !env.SHOPEE_SECRET) throw new ShopeeError("Chưa đặt SHOPEE_APP_ID / SHOPEE_SECRET");
  const payload = JSON.stringify({ query });
  const ts = Math.floor(Date.now() / 1000);
  const res = await fetch(env.SHOPEE_AFF_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: await buildAuthHeader(env.SHOPEE_APP_ID, env.SHOPEE_SECRET, payload, ts),
    },
    body: payload,
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ShopeeError(`Shopee trả về không phải JSON (HTTP ${res.status})`);
  }
  if (json.errors?.length) {
    const e = json.errors[0];
    const code = e.extensions?.code;
    const hint = code === 10035 ? " (tài khoản chưa được cấp quyền Open API)" : code === 10020 ? " (sai chữ ký/AppId/Secret hoặc lệch giờ)" : "";
    throw new ShopeeError(`${e.message}${hint}`, code);
  }
  return json.data as T;
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v));

export async function productOffers(
  env: Env,
  opts: { keyword: string; sortType: number; limit: number; page?: number; xtraOnly?: boolean },
): Promise<ProductOffer[]> {
  const args = [
    `keyword:${gqlString(opts.keyword)}`,
    `sortType:${opts.sortType}`,
    `page:${opts.page ?? 1}`,
    `limit:${opts.limit}`,
    opts.xtraOnly ? "isAMSOffer:true" : "",
  ].filter(Boolean).join(",");
  const q = `query{productOfferV2(${args}){nodes{itemId productName shopId shopName imageUrl productLink offerLink priceMin priceMax priceDiscountRate ratingStar sales commissionRate sellerCommissionRate shopeeCommissionRate periodEndTime} pageInfo{page limit hasNextPage}}}`;
  const data = await gql<any>(env, q);
  return (data.productOfferV2?.nodes ?? []).map((n: any) => ({
    itemId: String(n.itemId),
    productName: n.productName ?? "",
    shopId: n.shopId != null ? String(n.shopId) : undefined,
    shopName: n.shopName ?? undefined,
    imageUrl: n.imageUrl ?? undefined,
    productLink: n.productLink ?? undefined,
    offerLink: n.offerLink ?? undefined,
    priceMin: num(n.priceMin),
    priceMax: num(n.priceMax),
    priceDiscountRate: num(n.priceDiscountRate),
    ratingStar: num(n.ratingStar),
    sales: num(n.sales),
    commissionRate: num(n.commissionRate),
    sellerCommissionRate: num(n.sellerCommissionRate),
    shopeeCommissionRate: num(n.shopeeCommissionRate),
    periodEndTime: n.periodEndTime ?? undefined,
  }));
}

export async function productById(env: Env, itemId: string): Promise<ProductOffer | null> {
  const q = `query{productOfferV2(itemId:${Number(itemId)},limit:1){nodes{itemId productName priceMin priceMax priceDiscountRate ratingStar sales commissionRate sellerCommissionRate shopeeCommissionRate productLink offerLink}}}`;
  const data = await gql<any>(env, q);
  const n = data.productOfferV2?.nodes?.[0];
  if (!n) return null;
  return {
    itemId: String(n.itemId), productName: n.productName, productLink: n.productLink, offerLink: n.offerLink,
    priceMin: num(n.priceMin), priceMax: num(n.priceMax), priceDiscountRate: num(n.priceDiscountRate),
    ratingStar: num(n.ratingStar), sales: num(n.sales), commissionRate: num(n.commissionRate),
    sellerCommissionRate: num(n.sellerCommissionRate), shopeeCommissionRate: num(n.shopeeCommissionRate),
  };
}

export async function shortLink(env: Env, originUrl: string, subIds: string[]): Promise<string> {
  const ids = subIds.slice(0, 5).map(gqlString).join(",");
  const q = `mutation{generateShortLink(input:{originUrl:${gqlString(originUrl)},subIds:[${ids}]}){shortLink}}`;
  const data = await gql<any>(env, q);
  const link = data.generateShortLink?.shortLink;
  if (!link) throw new ShopeeError("Shopee không trả về shortLink");
  return link;
}

/** Kéo toàn bộ trang báo cáo. scrollId hết hạn sau 30 giây nên gọi liền nhau. */
export async function conversionReport(env: Env, start: number, end: number): Promise<ConversionRow[]> {
  const rows: ConversionRow[] = [];
  let scrollId = "";
  for (let page = 0; page < 40; page++) {
    const args = [`purchaseTimeStart:${start}`, `purchaseTimeEnd:${end}`, `limit:500`, scrollId ? `scrollId:${gqlString(scrollId)}` : ""]
      .filter(Boolean).join(",");
    const q = `query{conversionReport(${args}){nodes{purchaseTime conversionId utmContent orders{orderId orderStatus items{itemId itemName actualAmount itemTotalCommission displayItemStatus}}} pageInfo{hasNextPage scrollId}}}`;
    const data = await gql<any>(env, q);
    const rep = data.conversionReport;
    for (const c of rep?.nodes ?? []) {
      for (const o of c.orders ?? []) {
        for (const it of o.items ?? []) {
          rows.push({
            conversionId: String(c.conversionId), orderId: String(o.orderId), itemId: String(it.itemId),
            itemName: it.itemName ?? "", purchaseTime: num(c.purchaseTime), orderStatus: o.orderStatus ?? "",
            itemStatus: it.displayItemStatus ?? "", actualAmount: num(it.actualAmount),
            itemCommission: num(it.itemTotalCommission), utmContent: c.utmContent ?? "",
          });
        }
      }
    }
    if (!rep?.pageInfo?.hasNextPage || !rep.pageInfo.scrollId) break;
    scrollId = rep.pageInfo.scrollId;
  }
  return rows;
}
