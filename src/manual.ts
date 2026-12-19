// Cách dán link tay (không có Affiliate Open API): Shopee không cấp Open API cho tài khoản thường từ 08/2023.
// - Sản phẩm: anh dán link sản phẩm Shopee + tên, giá, % hoa hồng xem ở affiliate.shopee.vn.
// - Bài viết: app điền sẵn link sản phẩm và 5 sub-ID; anh tạo link ở trang Custom Link rồi dán link affiliate về.
//   Bài còn chỗ [LINK_AFFILIATE] thì không xếp lịch, không đăng.
// - Báo cáo: anh tải file Export ở trang Conversion Report rồi nhập vào trang Đơn & hoa hồng.
import { cleanSub, nowSec } from "./settings.ts";
import type { Env } from "./types.ts";

export const LINK_PH = "[LINK_AFFILIATE]";
export const CUSTOM_LINK_PAGE = "https://affiliate.shopee.vn/offer/custom_link";
export const CONVERSION_PAGE = "https://affiliate.shopee.vn/report/conversion_report";

export type LinkMode = "api" | "manual" | "mock";

/** api: có khoá và MOCK khác "1". mock: anh chọn chạy thử dữ liệu giả. Còn lại: dán link tay. */
export function linkMode(env: Env, s: Record<string, string>): LinkMode {
  if (env.SHOPEE_APP_ID && env.SHOPEE_SECRET && env.MOCK !== "1") return "api";
  return s.link_mode === "mock" ? "mock" : "manual";
}

/** Bài đã có link affiliate thật chưa (không còn chỗ trống). */
export const linkReady = (p: { short_link: string | null; body: string }) => !!p.short_link && !p.body.includes(LINK_PH);

/** Lấy shopId, itemId từ link sản phẩm Shopee: ...-i.SHOP.ITEM hoặc /product/SHOP/ITEM. */
export function parseProductUrl(input: string): { shopId: string; itemId: string; url: string } | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !/(^|\.)shopee\.vn$/.test(u.hostname)) return null;
  const path = decodeURIComponent(u.pathname);
  const m = path.match(/-i\.(\d{1,15})\.(\d{1,15})$/) ?? path.match(/^\/product\/(\d{1,15})\/(\d{1,15})\/?$/) ?? path.match(/^\/[^/]+\/(\d{1,15})\/(\d{1,15})\/?$/);
  if (!m) return null;
  return { shopId: m[1], itemId: m[2], url: `https://shopee.vn/product/${m[1]}/${m[2]}` };
}

/** Link affiliate dán về: https, tên miền rút gọn của Shopee (s.shopee.vn, shope.ee, shp.ee). */
export function parseAffiliateLink(input: string): string | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  if (!["s.shopee.vn", "shope.ee", "shp.ee"].includes(u.hostname)) return null;
  return u.toString().slice(0, 300);
}

/** 5 sub-ID gợi ý cho trang Custom Link, theo chuỗi đã lưu "kênh-ngách-pID-ngày". */
export const subIdList = (subIds: string | null) => (subIds ?? "").split("-").map(cleanSub).filter(Boolean).slice(0, 5);

/** Gắn link affiliate anh dán vào bài: thay chỗ trống (hoặc link cũ) trong nội dung. */
export async function setPostLink(env: Env, postId: number, raw: string): Promise<string> {
  const link = parseAffiliateLink(raw);
  if (!link) return "Link chưa đúng: dán link rút gọn Shopee bắt đầu bằng https://s.shopee.vn/";
  const p = await env.DB.prepare("SELECT id, body, short_link, status FROM posts WHERE id=?").bind(postId).first<{ id: number; body: string; short_link: string | null; status: string }>();
  if (!p || p.status === "removed") return "Không thấy bài";
  if (p.status === "posted") return "Bài đã đăng, không đổi link được";
  let body = p.body;
  if (body.includes(LINK_PH)) body = body.split(LINK_PH).join(link);
  else if (p.short_link && body.includes(p.short_link)) body = body.split(p.short_link).join(link);
  else body = `${body.trimEnd()}\n${link}`;
  await env.DB.prepare("UPDATE posts SET short_link=?, body=? WHERE id=?").bind(link, body, postId).run();
  return `Đã gắn link affiliate cho bài #${postId}`;
}

/** Thêm sản phẩm bằng tay vào trang Sản phẩm. */
export async function addManualOffer(env: Env, f: { url: string; name: string; price: string; rate: string; keyword: string }, now = nowSec()): Promise<string> {
  const p = parseProductUrl(f.url);
  if (!p) return "Link sản phẩm chưa đúng: dán link trang sản phẩm trên shopee.vn";
  const name = f.name.trim().slice(0, 200);
  if (!name) return "Điền tên sản phẩm";
  const price = Math.max(0, Math.round(Number(f.price.replace(/[^\d]/g, "")) || 0));
  const ratePct = Number(f.rate.replace(",", ".")) || 0;
  const rate = Math.min(Math.max(ratePct, 0), 100) / 100;
  const est = Math.round(price * rate);
  const kw = f.keyword.trim().slice(0, 60) || "Thêm tay";
  await env.DB.prepare(
    `INSERT INTO offers(item_id, shop_id, product_name, product_link, price_min, price_max, discount_rate, rating, sales, commission_rate,
       seller_rate, shopee_rate, est_commission, score, keyword, first_seen, last_checked, status)
     VALUES(?,?,?,?,?,?,0,0,0,?,0,0,?,?,?,?,?,'new')
     ON CONFLICT(item_id) DO UPDATE SET product_name=excluded.product_name, product_link=excluded.product_link, price_min=excluded.price_min,
       price_max=excluded.price_max, commission_rate=excluded.commission_rate, est_commission=excluded.est_commission, score=excluded.score,
       keyword=excluded.keyword, last_checked=excluded.last_checked, status='new'`,
  ).bind(p.itemId, p.shopId, name, p.url, price, price, rate, est, est, kw, now, now).run();
  return `Đã thêm "${name.slice(0, 60)}"${rate ? `, hoa hồng ${ratePct}%` : ""}`;
}

// ---------- Nhập file báo cáo đơn (Export ở Conversion Report) ----------

/** Đọc CSV có ngoặc kép, dấu phẩy hoặc chấm phẩy, bỏ BOM. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, "");
  const first = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : first.includes("\t") && !first.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

const norm = (h: string) => h.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Cột cần đọc: thử lần lượt các tên (tiếng Anh và tiếng Việt), lấy cột đầu tiên khớp. */
const COLS: Record<string, RegExp[]> = {
  orderId: [/^order id$/, /^ma don hang$/, /^id don hang$/],
  checkoutId: [/^checkout id$/],
  itemId: [/^item id$/, /^id san pham$/, /^ma san pham$/],
  itemName: [/^item name$/, /^ten san pham$/],
  orderTime: [/^order time$/, /^purchase time$/, /^thoi gian dat hang$/],
  orderStatus: [/^order status$/, /^trang thai don hang$/],
  itemStatus: [/item status$/, /^trang thai san pham$/],
  amount: [/^purchase value$/, /^actual amount$/, /^gia tri mua$/, /^gia tri don hang$/],
  commission: [/^item total commission$/, /^tong hoa hong san pham$/, /^item commission$/, /^net commission$/, /^hoa hong rong$/, /^order total commission$/],
  sub1: [/^sub ?id ?1$/], sub2: [/^sub ?id ?2$/], sub3: [/^sub ?id ?3$/], sub4: [/^sub ?id ?4$/], sub5: [/^sub ?id ?5$/],
};
const REQUIRED = ["orderId", "commission"];

function findCols(header: string[]): Record<string, number> {
  const h = header.map(norm);
  const out: Record<string, number> = {};
  for (const [k, res] of Object.entries(COLS)) {
    for (const re of res) {
      const i = h.findIndex((x) => re.test(x));
      if (i >= 0) { out[k] = i; break; }
    }
  }
  return out;
}

/** Số trong file: bỏ ký hiệu tiền; "1.234.567" hay "1,234,567" là phần nghìn, "12.5" là thập phân. */
export function parseAmount(v: string): number {
  let s = (v ?? "").replace(/[^\d.,-]/g, "");
  if (!s) return 0;
  const dots = (s.match(/\./g) ?? []).length, commas = (s.match(/,/g) ?? []).length;
  if (dots && commas) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (dots > 1) s = s.replace(/\./g, "");
  else if (commas > 1) s = s.replace(/,/g, "");
  else if (commas === 1) s = /,\d{3}$/.test(s) ? s.replace(",", "") : s.replace(",", ".");
  else if (dots === 1 && /\.\d{3}$/.test(s)) s = s.replace(".", "");
  return Number(s) || 0;
}

/** "2026-12-18 14:03:11" hoặc "18/12/2026 14:03" theo giờ Việt Nam thành timestamp. */
export function parseVnTime(v: string): number {
  const s = (v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) / 1000 - 7 * 3600;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) / 1000 - 7 * 3600;
  if (/^\d{9,10}$/.test(s)) return Number(s);
  return 0;
}

export interface ImportRow { conversionId: string; orderId: string; itemId: string; itemName: string; purchaseTime: number; orderStatus: string; itemStatus: string; amount: number; commission: number; utm: string; subs: string[] }

export function readConversionCsv(text: string): { rows: ImportRow[]; missing: string[]; headers: string[] } {
  const all = parseCsv(text);
  const hi = all.findIndex((r) => { const c = findCols(r); return REQUIRED.every((k) => k in c); });
  if (hi < 0) return { rows: [], missing: REQUIRED, headers: (all[0] ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 40) };
  const c = findCols(all[hi]);
  const g = (r: string[], k: string) => (k in c ? (r[c[k]] ?? "").trim() : "");
  const rows: ImportRow[] = [];
  for (const r of all.slice(hi + 1)) {
    const orderId = g(r, "orderId");
    if (!orderId) continue;
    const subs = ["sub1", "sub2", "sub3", "sub4", "sub5"].map((k) => cleanSub(g(r, k)));
    const last = subs.reduce((n, x, i) => (x ? i + 1 : n), 0);
    rows.push({
      conversionId: g(r, "checkoutId") || `csv-${orderId}`, orderId, itemId: g(r, "itemId") || "-", itemName: g(r, "itemName").slice(0, 300),
      purchaseTime: parseVnTime(g(r, "orderTime")), orderStatus: g(r, "orderStatus").slice(0, 40), itemStatus: g(r, "itemStatus").slice(0, 40),
      amount: parseAmount(g(r, "amount")), commission: parseAmount(g(r, "commission")), utm: subs.slice(0, last).join("-"), subs,
    });
  }
  const missing = Object.keys(COLS).filter((k) => !(k in c) && !k.startsWith("sub") && k !== "checkoutId");
  return { rows, missing, headers: all[hi].map((x) => x.trim()) };
}

/** Ghi các dòng đơn vào bảng conversions (ghi đè cùng đơn, cùng sản phẩm). */
export async function importConversions(env: Env, text: string, now = nowSec()): Promise<string> {
  const { rows, missing, headers } = readConversionCsv(text);
  if (!rows.length) {
    return missing.includes("orderId") || missing.includes("commission")
      ? `Không nhận ra file: thiếu cột mã đơn hoặc hoa hồng. Các cột thấy được: ${headers.join(", ").slice(0, 400) || "(trống)"}`
      : "File không có dòng đơn nào";
  }
  const stmts = rows.map((r) => env.DB.prepare(
    `INSERT INTO conversions(conversion_id, order_id, item_id, item_name, purchase_time, order_status, item_status,
       actual_amount, item_commission, utm_content, sub1, sub2, sub3, sub4, updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(conversion_id, order_id, item_id) DO UPDATE SET order_status=excluded.order_status, item_status=excluded.item_status,
       actual_amount=excluded.actual_amount, item_commission=excluded.item_commission, purchase_time=excluded.purchase_time,
       utm_content=excluded.utm_content, sub1=excluded.sub1, sub2=excluded.sub2, sub3=excluded.sub3, sub4=excluded.sub4, updated_at=excluded.updated_at`,
  ).bind(r.conversionId, r.orderId, r.itemId, r.itemName, r.purchaseTime || now, r.orderStatus, r.itemStatus, r.amount, r.commission,
    r.utm, r.subs[0], r.subs[1], r.subs[2], r.subs[3], now));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  const total = rows.reduce((s, r) => s + r.commission, 0);
  const noTime = rows.filter((r) => !r.purchaseTime).length;
  return `Đã nhập ${rows.length} dòng, tổng hoa hồng ${Math.round(total).toLocaleString("vi-VN")}đ${noTime ? `. ${noTime} dòng không đọc được giờ đặt, tạm lấy giờ nhập` : ""}${missing.length ? `. Không thấy cột: ${missing.join(", ")}` : ""}`;
}
