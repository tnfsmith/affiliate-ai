// Shopee Open Platform v2, nhóm AMS (Affiliate Marketing Solution): phía SHOP xem và quản lý chiến dịch tiếp thị liên kết.
// Khác với src/shopee.ts (Affiliate Open API của tài khoản tiếp thị liên kết, tạo link rút gọn).
//
// Cần app loại "Affiliate Marketing Solution Management" trên open.shopee.com (app "opalina affiliate"),
// khoá đặt trên Cloudflare: SHOPEE_OP_PARTNER_ID, SHOPEE_OP_PARTNER_KEY. Shop cấp quyền cho app một lần,
// token (4 giờ) và refresh token (30 ngày) được mã hoá rồi lưu D1, tự làm mới.
//
// AN TOÀN: chỉ gọi 24 API ĐỌC trong READ_PATHS. 12 API ghi (thêm/sửa/xoá sản phẩm khỏi Open Campaign, đổi hoa hồng,
// tạo/sửa/kết thúc Targeted Campaign, bật tự thêm sản phẩm mới) bị chặn cứng ở amsGet và không có nút nào gọi tới.
import { seal, unseal } from "./oauth.ts";
import { nowSec } from "./settings.ts";
import type { Env } from "./types.ts";

export const API_HOST = "https://partner.shopeemobile.com";
export const AUTH_HOST = "https://open.shopee.com";
const STATE_TTL = 600;
const enc = new TextEncoder();

// ---------- Danh sách API ----------

/** 24 API đọc của AMS (GET). Chỉ các path này được gọi. */
export const READ_APIS = [
  "get_performance_data_update_time",
  "get_shop_performance",
  "get_campaign_key_metrics_performance",
  "get_open_campaign_performance",
  "get_targeted_campaign_performance",
  "get_product_performance",
  "get_affiliate_performance",
  "get_content_performance",
  "get_conversion_report",
  "get_validation_list",
  "get_validation_report",
  "get_open_campaign_added_product",
  "get_open_campaign_not_added_product",
  "get_auto_add_new_product_toggle_status",
  "get_open_campaign_batch_task_result",
  "get_optimization_suggestion_product",
  "batch_get_products_suggested_rate",
  "get_shop_suggested_rate",
  "get_targeted_campaign_addable_product_list",
  "get_targeted_campaign_list",
  "get_targeted_campaign_settings",
  "get_recommended_affiliate_list",
  "get_managed_affiliate_list",
  "query_affiliate_list",
] as const;
export type ReadApi = (typeof READ_APIS)[number];

/** 12 API ghi (POST): đổi dữ liệu thật của shop. Chỉ để hiển thị, không bao giờ gọi. */
export const WRITE_APIS = [
  "batch_add_products_to_open_campaign",
  "add_all_products_to_open_campaign",
  "update_auto_add_new_product_setting",
  "batch_edit_products_open_campaign_setting",
  "edit_all_products_open_campaign_setting",
  "batch_remove_products_open_campaign_setting",
  "remove_all_products_open_campaign_setting",
  "create_new_targeted_campaign",
  "update_basic_info_of_targeted_campaign",
  "edit_product_list_of_targeted_campaign",
  "edit_affiliate_list_of_targeted_campaign",
  "terminate_targeted_campaign",
] as const;

export const amsPath = (name: string) => `/api/v2/ams/${name}`;
const READ_PATHS = new Set<string>(READ_APIS.map(amsPath));
export const isReadPath = (path: string) => READ_PATHS.has(path);

// ---------- Lỗi ----------

export class AmsError extends Error {
  code: string;
  requestId: string;
  status: number;
  constructor(code: string, message: string, requestId = "", status = 0) {
    super(message || code);
    this.code = code;
    this.requestId = requestId;
    this.status = status;
  }
}

/** Giải thích ngắn bằng tiếng Việt cho các lỗi hay gặp. */
export function explain(code: string, message: string): string {
  const m = message.toLowerCase();
  if (m.includes("agree to the ams t&c")) return "Shop chưa đồng ý điều khoản AMS trong Kênh Người Bán → Tiếp thị liên kết";
  if (m.includes("don't have access to ams")) return "Shop chưa được Shopee mở tính năng AMS";
  if (m.includes("frozen")) return "Shopee đang khoá thao tác hoa hồng của shop";
  if (code === "error_auth" || code === "invalid_acceess_token" || code === "invalid_access_token") return "Token sai hoặc hết hạn, hoặc shop chưa cấp quyền cho app AMS";
  if (code === "error_permission") return "App không có quyền gọi API này";
  if (code === "error_sign") return "Sai chữ ký: kiểm tra SHOPEE_OP_PARTNER_ID / SHOPEE_OP_PARTNER_KEY";
  if (code === "error_param") return "Tham số không hợp lệ";
  return "";
}

// ---------- Chữ ký ----------

async function hmacHex(key: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Chữ ký Open Platform v2: HMAC-SHA256(partner_key, partner_id + path + timestamp [+ access_token + shop_id]).
 * API public (lấy token) không có access_token/shop_id.
 */
export function sign(partnerId: number, path: string, ts: number, partnerKey: string, accessToken = "", shopId: number | string = ""): Promise<string> {
  return hmacHex(partnerKey, `${partnerId}${path}${ts}${accessToken}${shopId}`);
}

export const amsReady = (env: Env) => !!(env.SHOPEE_OP_PARTNER_ID && env.SHOPEE_OP_PARTNER_KEY && Number(env.SHOPEE_OP_PARTNER_ID) > 0);
const partnerId = (env: Env) => Number(env.SHOPEE_OP_PARTNER_ID);

/** Chuỗi query: mảng thành nhiều khoá lặp lại, boolean thành true/false. */
export function buildQuery(params: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    for (const item of Array.isArray(v) ? v : [v]) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(typeof item === "boolean" ? String(item) : String(item))}`);
  }
  return parts.join("&");
}

const MAX_BODY = 5_000_000;

/** Đọc phản hồi Shopee: lỗi nghiệp vụ nằm ở trường "error" dù HTTP 200. */
export function decode(status: number, raw: string): any {
  if (!raw.trim()) throw new AmsError(`http_${status}`, `Shopee trả phản hồi rỗng (HTTP ${status})`, "", status);
  if (raw.length > MAX_BODY) throw new AmsError("body_too_large", "Phản hồi Shopee quá lớn", "", status);
  let j: any;
  try {
    j = JSON.parse(raw);
  } catch {
    throw new AmsError("invalid_json", `Shopee trả dữ liệu không phải JSON (HTTP ${status})`, "", status);
  }
  const err = typeof j?.error === "string" ? j.error.trim() : "";
  if (err || status < 200 || status >= 300) {
    throw new AmsError(err || `http_${status}`, typeof j?.message === "string" ? j.message : "", typeof j?.request_id === "string" ? j.request_id : "", status);
  }
  return j;
}

// ---------- Cấp quyền shop ----------

export const callbackUrl = (origin: string) => `${origin}/oauth/shopee/callback`;
/** Shopee chỉ chuyển về đúng tên miền khai báo trong app (Live Redirect URL Domain). Đặt SHOPEE_OP_REDIRECT nếu khác Worker. */
export const redirectFor = (env: Env, origin: string) => (env.SHOPEE_OP_REDIRECT?.trim() || callbackUrl(origin));

let ready = false;
export async function ensureAmsTables(env: Env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS shopee_shops (shop_id INTEGER PRIMARY KEY, partner_id INTEGER NOT NULL, access_enc TEXT NOT NULL,
      refresh_enc TEXT NOT NULL, expires_at INTEGER NOT NULL, refresh_expires_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, platform TEXT NOT NULL, created_at INTEGER NOT NULL)"),
  ]);
  ready = true;
}

/** Địa chỉ trang cấp quyền của Shopee (giống plugin opalina-shopee đang chạy thật). */
export async function authStartUrl(env: Env, origin: string, now = nowSec()): Promise<string> {
  await ensureAmsTables(env);
  const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_states WHERE created_at < ?").bind(now - STATE_TTL),
    env.DB.prepare("INSERT INTO oauth_states(state, platform, created_at) VALUES(?,?,?)").bind(state, "shopee", now),
  ]);
  const q = buildQuery({ partner_id: partnerId(env), auth_type: "seller", redirect_uri: redirectFor(env, origin), response_type: "code", state });
  return `${AUTH_HOST}/auth?${q}`;
}

export async function takeAmsState(env: Env, state: string, now = nowSec()): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(state)) return false;
  await ensureAmsTables(env);
  const row = await env.DB.prepare("DELETE FROM oauth_states WHERE state=? AND platform=? RETURNING created_at").bind(state, "shopee").first<{ created_at: number }>();
  return !!row && now - row.created_at <= STATE_TTL;
}

/** Lấy code, shop_id, state từ địa chỉ Shopee chuyển về (khi anh dán địa chỉ đó vào trang). */
export function parseCallback(input: string): { code: string; shopId: number; state: string } | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  const code = u.searchParams.get("code") ?? "";
  const shopId = Number(u.searchParams.get("shop_id") ?? "0");
  const state = u.searchParams.get("state") ?? "";
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(code) || !Number.isSafeInteger(shopId) || shopId < 1) return null;
  return { code, shopId, state };
}

async function publicPost(env: Env, path: string, body: Record<string, unknown>, fetcher = fetch) {
  const ts = nowSec();
  const q = buildQuery({ partner_id: partnerId(env), timestamp: ts, sign: await sign(partnerId(env), path, ts, env.SHOPEE_OP_PARTNER_KEY!) });
  const r = await fetcher(`${API_HOST}${path}?${q}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return decode(r.status, await r.text());
}

async function saveTokens(env: Env, j: any, shopId: number, now: number) {
  const access = j.access_token, refresh = j.refresh_token, exp = Number(j.expire_in);
  if (typeof access !== "string" || !access || typeof refresh !== "string" || !refresh || !(exp >= 60)) {
    throw new AmsError("bad_token", "Shopee trả token thiếu hoặc sai định dạng");
  }
  if (j.shop_id !== undefined && Number(j.shop_id) !== shopId) throw new AmsError("bad_token", "Token Shopee trả về không khớp shop");
  const secret = env.ADMIN_TOKEN!;
  await ensureAmsTables(env);
  await env.DB.prepare(`INSERT INTO shopee_shops(shop_id, partner_id, access_enc, refresh_enc, expires_at, refresh_expires_at, updated_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(shop_id) DO UPDATE SET partner_id=excluded.partner_id, access_enc=excluded.access_enc,
    refresh_enc=excluded.refresh_enc, expires_at=excluded.expires_at, refresh_expires_at=excluded.refresh_expires_at, updated_at=excluded.updated_at`)
    .bind(shopId, partnerId(env), await seal(secret, access), await seal(secret, refresh), now + exp - 120, now + 30 * 86400, now).run();
}

/** Đổi code (hạn 10 phút) lấy token đầu tiên. */
export async function exchangeCode(env: Env, code: string, shopId: number, now = nowSec(), fetcher = fetch): Promise<string> {
  const j = await publicPost(env, "/api/v2/auth/token/get", { code, shop_id: shopId, partner_id: partnerId(env) }, fetcher);
  await saveTokens(env, j, shopId, now);
  return `Đã kết nối shop ${shopId} với app AMS.`;
}

export interface ShopRow { shop_id: number; partner_id: number; expires_at: number; refresh_expires_at: number; updated_at: number }

export async function connectedShop(env: Env): Promise<ShopRow | null> {
  await ensureAmsTables(env);
  return env.DB.prepare("SELECT shop_id, partner_id, expires_at, refresh_expires_at, updated_at FROM shopee_shops ORDER BY updated_at DESC LIMIT 1").first<ShopRow>();
}

export async function forgetShop(env: Env, shopId: number) {
  await ensureAmsTables(env);
  const r = await env.DB.prepare("DELETE FROM shopee_shops WHERE shop_id=?").bind(shopId).run();
  return r.meta.changes ? "Đã xoá token của shop khỏi ứng dụng (quyền trên Shopee vẫn còn tới khi hết hạn)." : "Không thấy shop";
}

/** Token còn hạn của shop, tự làm mới khi sắp hết. */
async function validToken(env: Env, shopId: number, now: number, fetcher = fetch): Promise<string> {
  await ensureAmsTables(env);
  const row = await env.DB.prepare("SELECT * FROM shopee_shops WHERE shop_id=?").bind(shopId).first<any>();
  if (!row) throw new AmsError("not_connected", "Shop chưa cấp quyền cho app AMS");
  const secret = env.ADMIN_TOKEN!;
  if (row.expires_at > now) {
    const t = await unseal(secret, row.access_enc);
    if (t) return t;
  }
  const refresh = await unseal(secret, row.refresh_enc);
  if (!refresh) throw new AmsError("not_connected", "Không giải mã được token (ADMIN_TOKEN đã đổi?). Cấp quyền shop lại.");
  if (row.refresh_expires_at <= now) throw new AmsError("not_connected", "Refresh token đã quá 30 ngày. Cấp quyền shop lại.");
  const j = await publicPost(env, "/api/v2/auth/access_token/get", { refresh_token: refresh, shop_id: shopId, partner_id: partnerId(env) }, fetcher);
  await saveTokens(env, j, shopId, now);
  return j.access_token;
}

// ---------- Gọi API đọc ----------

/** Gọi 1 API đọc AMS của shop. Path không thuộc READ_APIS bị từ chối trước khi gửi. */
export async function amsGet(env: Env, shopId: number, name: ReadApi | string, params: Record<string, unknown> = {}, fetcher = fetch, now = nowSec()): Promise<any> {
  const path = amsPath(name);
  if (!isReadPath(path)) throw new AmsError("blocked_write", `${name} không phải API đọc, ứng dụng không gọi`);
  if (!amsReady(env)) throw new AmsError("no_keys", "Chưa đặt SHOPEE_OP_PARTNER_ID / SHOPEE_OP_PARTNER_KEY");
  const token = await validToken(env, shopId, now, fetcher);
  const ts = nowSec();
  const common = { partner_id: partnerId(env), timestamp: ts, access_token: token, shop_id: shopId, sign: await sign(partnerId(env), path, ts, env.SHOPEE_OP_PARTNER_KEY!, token, shopId) };
  const r = await fetcher(`${API_HOST}${path}?${buildQuery({ ...common, ...params })}`, { method: "GET", headers: { accept: "application/json" } });
  return decode(r.status, await r.text());
}

// ---------- Ngày cho API hiệu quả ----------

const ymd = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;

/** Khoảng Last30d theo ngày dữ liệu mới nhất ("2025-08-19" hoặc "20250819"). Không có thì lấy hôm qua theo giờ VN. */
export function last30(lastReportDate: string | undefined, now = nowSec()): { start: string; end: string } {
  const m = String(lastReportDate ?? "").match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  const end = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : new Date((now + 7 * 3600 - 86400) * 1000);
  const endDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  const start = new Date(endDay.getTime() - 29 * 86400_000);
  return { start: ymd(start), end: ymd(endDay) };
}

/** Cuối ngày dữ liệu mới nhất (23:59:59 giờ VN) dạng timestamp. Shopee báo "too late" nếu mốc kết thúc sau ngày này. */
export function reportEndTs(lastReportDate: string | undefined, now = nowSec()): number {
  const m = String(lastReportDate ?? "").match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (!m) return now - 2 * 86400;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], 23, 59, 59) / 1000 - 7 * 3600;
}

/** Tháng YYYYMM thành [đầu tháng, cuối tháng] giờ VN, cuối tháng không vượt quá `cap`. */
export function monthRange(yyyymm: unknown, cap: number): [number, number] | null {
  const m = String(yyyymm ?? "").match(/^(\d{4})(\d{2})$/);
  if (!m) return null;
  const start = Date.UTC(+m[1], +m[2] - 1, 1) / 1000 - 7 * 3600;
  const end = Date.UTC(+m[1], +m[2], 1) / 1000 - 7 * 3600 - 1;
  return [start, Math.min(end, cap)];
}

/** Tháng trước của YYYYMM. */
export function prevMonth(yyyymm: unknown): string | null {
  const m = String(yyyymm ?? "").match(/^(\d{4})(\d{2})$/);
  if (!m) return null;
  const y = +m[1], mo = +m[2];
  return mo === 1 ? `${y - 1}12` : `${y}${String(mo - 1).padStart(2, "0")}`;
}

const pick = (o: any, prefix: string) => (o ? Object.entries(o).find(([k]) => k.startsWith(prefix))?.[1] as any : undefined);

// ---------- Kiểm tra từng API đọc ----------

export interface CheckResult { api: string; ok: boolean; skipped?: boolean; code?: string; message: string; ms: number; data?: any }

const summarize = (api: string, r: any): string => {
  const x = r?.response ?? {};
  const n = (arr: unknown) => (Array.isArray(arr) ? arr.length : 0);
  switch (api) {
    case "get_performance_data_update_time": return `dữ liệu đến ${x.last_report_date ?? "?"}`;
    case "get_shop_performance": return `30 ngày: doanh số ${x.sales ?? 0}, ${x.orders ?? 0} đơn, ${x.clicks ?? 0} click, hoa hồng ước tính ${x.est_commission ?? 0}`;
    case "get_campaign_key_metrics_performance": {
      const o = pick(x, "open_campaign_key_met"), t = pick(x, "targeted_campaign_key_met");
      return `Open: doanh số ${o?.sales ?? 0}, ${o?.affiliates ?? 0} affiliate; Targeted: doanh số ${t?.sales ?? 0}, ${t?.affiliates ?? 0} affiliate`;
    }
    case "get_shop_suggested_rate": return `hoa hồng gợi ý ${x.min_rate ?? "?"}% đến ${x.max_rate ?? "?"}%`;
    case "get_auto_add_new_product_toggle_status": return `tự thêm sản phẩm mới: ${x.is_open ? `bật, ${x.commission_rate}%` : "tắt"}`;
    case "get_validation_list": return `${n(x.validation_list)} kỳ đối soát`;
    case "batch_get_products_suggested_rate": return `${n(x.rates)} sản phẩm có mức gợi ý`;
    default: {
      const list = x.item_list ?? x.list ?? x.campaign_list ?? x.affiliate_list ?? [];
      const total = x.total_count ?? x.total;
      return `${n(list)} dòng${total !== undefined ? ` / tổng ${total}` : ""}`;
    }
  }
};

/**
 * Gọi lần lượt mọi API đọc với tham số nhỏ nhất (mỗi danh sách 10 dòng). API cần id thì lấy id từ API trước;
 * không có id thì ghi "bỏ qua". Không có API ghi nào trong danh sách này.
 */
export async function runAmsCheck(env: Env, shopId: number, fetcher = fetch, now = nowSec()): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  const call = async (api: ReadApi, params: Record<string, unknown> = {}) => {
    const t0 = Date.now();
    try {
      const r = await amsGet(env, shopId, api, params, fetcher, now);
      out.push({ api, ok: true, message: summarize(api, r), ms: Date.now() - t0, data: r.response });
      return r.response ?? {};
    } catch (e) {
      const err = e as AmsError;
      const hint = explain(err.code ?? "", err.message);
      out.push({ api, ok: false, code: err.code ?? "error", message: `${err.message}${hint ? ` (${hint})` : ""}${err.requestId ? ` · request_id ${err.requestId}` : ""}`, ms: Date.now() - t0 });
      return null;
    }
  };
  const skip = (api: ReadApi, why: string) => out.push({ api, ok: true, skipped: true, message: `bỏ qua: ${why}`, ms: 0 });

  const upd = await call("get_performance_data_update_time", { marker_type: "AmsMarker" });
  const { start, end } = last30(upd?.last_report_date, now);
  const period = { period_type: "Last30d", start_date: start, end_date: end };
  const page = { page_no: 1, page_size: 10 };
  const perf = { ...period, order_type: "ConfirmedOrder", channel: "AllChannel" };

  await call("get_shop_performance", perf);
  await call("get_campaign_key_metrics_performance", period);
  await call("get_open_campaign_performance", { ...period, ...page });
  await call("get_targeted_campaign_performance", { ...period, ...page });
  await call("get_product_performance", { ...perf, ...page });
  await call("get_affiliate_performance", { ...perf, ...page });
  await call("get_content_performance", { ...perf, ...page, channel: "ShopeeVideo" });
  // Mốc thời gian đơn không được sau ngày dữ liệu mới nhất (Shopee báo "place_order_time_end too late").
  const dataEnd = reportEndTs(upd?.last_report_date, now);
  await call("get_conversion_report", { ...page, place_order_time_start: dataEnd - 30 * 86400 + 1, place_order_time_end: dataEnd });

  const vals = await call("get_validation_list");
  const v = vals?.validation_list?.[0];
  // Khoảng ngày đặt đơn của một kỳ đối soát: Shopee báo "start too early" khi rộng 90 ngày và "end too late" với chính tháng
  // đối soát, nên thử lần lượt tháng đặt đơn ghi trong kỳ, tháng trước tháng đối soát, rồi tháng đối soát. Dừng ở lần đầu được
  // hoặc lỗi không phải về mốc thời gian.
  if (v?.validation_id) {
    const months = [...new Set([v.offline_bills?.[0]?.order_place_month, prevMonth(v.validation_month), v.validation_month].filter(Boolean).map(String))];
    for (const mo of months) {
      const range = monthRange(mo, dataEnd);
      if (!range || range[0] > range[1]) continue;
      const before = out.length;
      const r = await call("get_validation_report", {
        ...page, validation_id: v.validation_id, validation_month: v.validation_month, campaign_source: v.campaign_source,
        place_order_time_start: range[0], place_order_time_end: range[1],
      });
      const last = out[out.length - 1];
      if (r || !/too (late|early)/.test(last.message)) break;
      if (mo !== months[months.length - 1]) out.splice(before, 1);
    }
  } else skip("get_validation_report", "chưa có kỳ đối soát nào");

  const added = await call("get_open_campaign_added_product", { page_size: 10 });
  const notAdded = await call("get_open_campaign_not_added_product", { page_size: 10 });
  await call("get_auto_add_new_product_toggle_status");
  skip("get_open_campaign_batch_task_result", "chỉ dùng sau một lệnh ghi hàng loạt, ứng dụng không ghi");
  await call("get_optimization_suggestion_product", { ...page, rcmd_reason_filter: "product_opportunities" });
  const ids = [...(added?.item_list ?? []), ...(notAdded?.item_list ?? [])].map((i: any) => i?.item_id).filter(Boolean).slice(0, 20);
  if (ids.length) await call("batch_get_products_suggested_rate", { item_id_list: ids.join(",") });
  else skip("batch_get_products_suggested_rate", "không có sản phẩm nào để hỏi");
  await call("get_shop_suggested_rate");
  await call("get_targeted_campaign_addable_product_list", { page_size: 10 });

  const camps = await call("get_targeted_campaign_list", page);
  const cid = (camps?.campaign_list ?? []).find((c: any) => c?.campaign_source !== "ShopeeManaged")?.campaign_id;
  if (cid) await call("get_targeted_campaign_settings", { campaign_id: cid });
  else skip("get_targeted_campaign_settings", "shop chưa có Targeted Campaign tự tạo");

  await call("get_recommended_affiliate_list", { page_size: 10 });
  // page_no ở API này là chỉ số bắt đầu tính từ 0: page_no=1 với 4 affiliate trả 0 dòng.
  const managed = await call("get_managed_affiliate_list", { page_no: 0, page_size: 10 });
  const aff = [...(managed?.affiliate_list ?? [])].map((a: any) => a?.affiliate_id).filter(Boolean).slice(0, 5);
  if (aff.length) await call("query_affiliate_list", { query_type: 1, affiliate_id_list: aff.join(",") });
  else skip("query_affiliate_list", "chưa có affiliate nào trong danh sách quản lý");
  return out;
}
