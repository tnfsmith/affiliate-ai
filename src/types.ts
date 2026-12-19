export interface Env {
  DB: D1Database;
  DRY_RUN?: string;
  MOCK?: string;
  SHOPEE_AFF_ENDPOINT: string;
  SHOPEE_APP_ID?: string;
  SHOPEE_SECRET?: string;
  // Shopee Open Platform, app loại Affiliate Marketing Solution Management (nhóm API AMS phía shop)
  SHOPEE_OP_PARTNER_ID?: string;
  SHOPEE_OP_PARTNER_KEY?: string;
  SHOPEE_OP_REDIRECT?: string;
  ADMIN_TOKEN?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  LLM_API_KEY?: string;
  DIFY_API_KEY?: string;
  // Mạng xã hội (đặt dạng Secret trên Cloudflare)
  FB_PAGE_ID?: string;
  FB_PAGE_TOKEN?: string;
  THREADS_USER_ID?: string;
  THREADS_TOKEN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  // Đăng nhập Facebook / YouTube từ trang Mạng XH
  FB_APP_ID?: string;
  FB_APP_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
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
