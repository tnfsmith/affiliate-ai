export interface Env {
  DB: D1Database;
  DRY_RUN: string;
  MOCK: string;
  SHOPEE_AFF_ENDPOINT: string;
  SHOPEE_APP_ID?: string;
  SHOPEE_SECRET?: string;
  ADMIN_TOKEN?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  LLM_API_KEY?: string;
}

export interface ProductOffer {
  itemId: string;
  productName: string;
  shopId?: string;
  shopName?: string;
  imageUrl?: string;
  productLink?: string;
  offerLink?: string;
  priceMin: number;
  priceMax: number;
  priceDiscountRate: number;
  ratingStar: number;
  sales: number;
  commissionRate: number;
  sellerCommissionRate: number;
  shopeeCommissionRate: number;
  periodEndTime?: number;
}

export interface ConversionRow {
  conversionId: string;
  orderId: string;
  itemId: string;
  itemName: string;
  purchaseTime: number;
  orderStatus: string;
  itemStatus: string;
  actualAmount: number;
  itemCommission: number;
  utmContent: string;
}
