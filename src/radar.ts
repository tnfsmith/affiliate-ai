// Quét sản phẩm có hoa hồng tốt theo từ khoá, chấm điểm, lưu vào D1.
import { mockOffers } from "./mock.ts";
import { productOffers } from "./shopee.ts";
import { getSettings, isMock, logRun, nowSec } from "./settings.ts";
import type { Env, ProductOffer } from "./types.ts";

export function estCommission(o: ProductOffer) {
  return Math.round(o.priceMin * o.commissionRate);
}

export function score(o: ProductOffer) {
  return Math.round(estCommission(o) * Math.log10(o.sales + 10) * (o.ratingStar / 5));
}

/** keywords: quét theo bộ từ khoá riêng (ví dụ của 1 dịp sale) thay cho từ khoá trong Cài đặt. */
export async function runRadar(env: Env, opts: { keywords?: string[]; job?: string } = {}): Promise<string> {
  const s = await getSettings(env);
  const keywords = opts.keywords?.length ? opts.keywords : (s.keywords ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  const minRating = Number(s.min_rating ?? 4.7);
  const minSales = Number(s.min_sales ?? 100);
  const perRun = Math.min(Number(s.per_run ?? 20), 50);
  const xtraOnly = s.xtra_only === "1";
  const mock = isMock(env);
  let kept = 0, seen = 0;
  const errors: string[] = [];
  // Mỗi từ khoá chạy riêng: 1 từ khoá lỗi (API chậm, hết hạn mức) không làm hỏng các từ khoá còn lại.
  for (const kw of keywords) {
    try {
      const batches: ProductOffer[][] = mock
        ? [mockOffers(kw, perRun)]
        : [
            await productOffers(env, { keyword: kw, sortType: 5, limit: perRun, xtraOnly }),
            await productOffers(env, { keyword: kw, sortType: 2, limit: perRun, xtraOnly }),
          ];
      const stmts: D1PreparedStatement[] = [];
      const seenIds = new Set<string>();
      for (const o of batches.flat()) {
        if (seenIds.has(o.itemId)) continue;
        seenIds.add(o.itemId);
        seen++;
        if (o.ratingStar < minRating || o.sales < minSales) continue;
        kept++;
        stmts.push(upsert(env, o, kw));
      }
      if (stmts.length) await env.DB.batch(stmts);
    } catch (e) {
      errors.push(`${kw}: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  const msg = `${mock ? "[giả] " : ""}${keywords.length} từ khoá, xem ${seen}, giữ ${kept}${errors.length ? `. Lỗi ${errors.length} từ khoá: ${errors.join("; ")}` : ""}`;
  await logRun(env, opts.job ?? "radar", errors.length < keywords.length || !keywords.length, msg);
  return keywords.length ? msg : "Chưa có từ khoá nào, vào Cài đặt để thêm";
}

function upsert(env: Env, o: ProductOffer, kw: string) {
  return env.DB.prepare(
    `INSERT INTO offers(item_id, shop_id, shop_name, product_name, image_url, product_link, offer_link, price_min, price_max,
       discount_rate, rating, sales, commission_rate, seller_rate, shopee_rate, est_commission, score, keyword, period_end,
       first_seen, last_checked, status)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'new')
     ON CONFLICT(item_id) DO UPDATE SET price_min=excluded.price_min, price_max=excluded.price_max,
       discount_rate=excluded.discount_rate, rating=excluded.rating, sales=excluded.sales,
       commission_rate=excluded.commission_rate, seller_rate=excluded.seller_rate, shopee_rate=excluded.shopee_rate,
       est_commission=excluded.est_commission, score=excluded.score, period_end=excluded.period_end,
       offer_link=excluded.offer_link, last_checked=excluded.last_checked`,
  ).bind(
    o.itemId, o.shopId ?? null, o.shopName ?? null, o.productName, o.imageUrl ?? null, o.productLink ?? null,
    o.offerLink ?? null, o.priceMin, o.priceMax, o.priceDiscountRate, o.ratingStar, o.sales, o.commissionRate,
    o.sellerCommissionRate, o.shopeeCommissionRate, estCommission(o), score(o), kw, o.periodEndTime ?? null,
    nowSec(), nowSec(),
  );
}
