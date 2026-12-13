// Dữ liệu giả để chạy thử khi chưa có quyền Open API (MOCK=1).
import type { ConversionRow, ProductOffer } from "./types.ts";

function rand(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export function mockOffers(keyword: string, limit: number): ProductOffer[] {
  let h = 0;
  for (const ch of keyword) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = rand(h);
  return Array.from({ length: limit }, (_, i) => {
    const price = Math.round((50 + r() * 350) * 1000);
    const seller = r() < 0.5 ? Math.round(r() * 15) / 100 : 0;
    const shopee = 0.025;
    const itemId = String(1_000_000 + (h % 100_000) * 100 + i);
    return {
      itemId,
      productName: `[Dữ liệu giả] ${keyword} mẫu số ${i + 1}`,
      shopId: String(9000 + i), shopName: `Shop thử ${i + 1}`,
      imageUrl: "", productLink: `https://shopee.vn/product/${9000 + i}/${itemId}`, offerLink: "",
      priceMin: price, priceMax: price, priceDiscountRate: Math.round(r() * 40),
      ratingStar: Math.round((4.3 + r() * 0.7) * 10) / 10, sales: Math.round(r() * 20000),
      commissionRate: shopee + seller, sellerCommissionRate: seller, shopeeCommissionRate: shopee,
      periodEndTime: Math.floor(Date.now() / 1000) + 86400 * 14,
    };
  });
}

export function mockShortLink(itemId: string, subIds: string[]): string {
  return `https://s.shopee.vn/MOCK-${itemId}-${subIds.join("-")}`;
}

export function mockConversions(postSubs: string[]): ConversionRow[] {
  const now = Math.floor(Date.now() / 1000);
  return postSubs.slice(0, 5).map((utm, i) => ({
    conversionId: `MOCK${now - (now % 86400)}${i}`, orderId: `MOCKORD${i}`, itemId: `MOCKITEM${i}`,
    itemName: `[Dữ liệu giả] đơn ${i + 1}`, purchaseTime: now - i * 3600,
    orderStatus: i % 3 === 0 ? "COMPLETED" : "PENDING", itemStatus: "",
    actualAmount: 150000 + i * 20000, itemCommission: 6000 + i * 1500, utmContent: utm,
  }));
}
