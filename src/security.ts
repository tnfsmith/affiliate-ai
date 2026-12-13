// Lớp bảo vệ cho Worker: header bảo mật, giới hạn tần suất, khoá đăng nhập sai, phiên ký HMAC, chống gửi form chéo trang.
// Lưu ý: chống DDoS lớn là việc của mạng Cloudflare (tự bật cho mọi Worker). Phần này chặn lạm dụng ở tầng ứng dụng:
// dò mật khẩu, spam nút chạy quét, gửi form giả, request rác tốn quota.
import type { Env } from "./types.ts";

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

export const nonce = () => crypto.randomUUID().replace(/-/g, "");

// So sánh hai chuỗi bí mật qua hash để thời gian so sánh không lộ độ dài khớp.
export async function safeEqual(a: string, b: string) {
  const [x, y] = await Promise.all([sha256(`cmp:${a}`), sha256(`cmp:${b}`)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

// ---------- Header bảo mật ----------
export function csp(n?: string) {
  return [
    "default-src 'none'",
    n ? `script-src 'nonce-${n}'` : "script-src 'none'",
    "style-src 'unsafe-inline'",
    "img-src 'self' data:",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join("; ");
}

export function harden(res: Response, https: boolean): Response {
  const r = new Response(res.body, res);
  const h = r.headers;
  if (!h.has("content-security-policy")) h.set("content-security-policy", csp());
  h.set("x-content-type-options", "nosniff");
  h.set("x-frame-options", "DENY");
  h.set("referrer-policy", "same-origin");
  h.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  h.set("cross-origin-opener-policy", "same-origin");
  h.set("cross-origin-resource-policy", "same-origin");
  h.set("x-robots-tag", "noindex, nofollow");
  if (https) h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  if (!h.has("cache-control")) h.set("cache-control", "no-store");
  return r;
}

// ---------- Giới hạn tần suất trong bộ nhớ (rẻ, không tốn D1) ----------
const buckets = new Map<string, { t: number; n: number }>();
export function allow(key: string, limit: number, windowSec: number, now = Math.floor(Date.now() / 1000)) {
  let b = buckets.get(key);
  if (!b || now - b.t >= windowSec) {
    b = { t: now, n: 0 };
    if (buckets.size > 5000) buckets.clear();
    buckets.set(key, b);
  }
  b.n++;
  return b.n <= limit;
}

export const LIMITS = {
  all: [120, 60] as const, // mọi request: 120/phút/IP
  post: [30, 60] as const, // thao tác ghi: 30/phút/IP
  login: [10, 60] as const, // thử đăng nhập: 10/phút/IP
  maxBody: 64 * 1024, // 64 KB
  failMax: 5, // sai 5 lần trong 15 phút thì khoá 15 phút
  failWindow: 900,
  lockSec: 900,
  sessionSec: 7 * 86400,
  jobCooldown: 60, // nút chạy quét/kéo báo cáo: cách nhau ít nhất 60 giây
};

export const tooMany = (retry: number) =>
  new Response("Quá nhiều yêu cầu, thử lại sau.", { status: 429, headers: { "retry-after": String(retry), "content-type": "text/plain; charset=utf-8" } });

// ---------- Khoá đăng nhập sai (lưu D1 để giữ qua các isolate) ----------
let authTable = false;
async function ensureAuthTable(env: Env) {
  if (authTable) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS auth_fail (ip TEXT PRIMARY KEY, n INTEGER NOT NULL, first_at INTEGER NOT NULL, locked_until INTEGER NOT NULL DEFAULT 0)",
  ).run();
  authTable = true;
}

export async function lockedFor(env: Env, ip: string, now: number) {
  await ensureAuthTable(env);
  const r = await env.DB.prepare("SELECT locked_until FROM auth_fail WHERE ip=?").bind(ip).first<{ locked_until: number }>();
  return r && r.locked_until > now ? r.locked_until - now : 0;
}

export async function recordFail(env: Env, ip: string, now: number) {
  await ensureAuthTable(env);
  const { failWindow: w, failMax: max, lockSec } = LIMITS;
  await env.DB.prepare(
    `INSERT INTO auth_fail(ip, n, first_at, locked_until) VALUES(?1, 1, ?2, 0)
     ON CONFLICT(ip) DO UPDATE SET
       n = CASE WHEN ?2 - first_at > ${w} THEN 1 ELSE n + 1 END,
       first_at = CASE WHEN ?2 - first_at > ${w} THEN ?2 ELSE first_at END,
       locked_until = CASE WHEN (CASE WHEN ?2 - first_at > ${w} THEN 1 ELSE n + 1 END) >= ${max} THEN ?2 + ${lockSec} ELSE locked_until END`,
  ).bind(ip, now).run();
  // Dọn bản ghi cũ để bảng không phình.
  await env.DB.prepare("DELETE FROM auth_fail WHERE first_at < ? AND locked_until < ?").bind(now - 86400, now).run();
}

export async function clearFail(env: Env, ip: string) {
  await ensureAuthTable(env);
  await env.DB.prepare("DELETE FROM auth_fail WHERE ip=?").bind(ip).run();
}

// ---------- Phiên đăng nhập: "hạn.chữ-ký-HMAC", hết hạn sau 7 ngày, đổi ADMIN_TOKEN là mọi phiên cũ mất hiệu lực ----------
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

export async function makeSession(secret: string, now: number) {
  const exp = now + LIMITS.sessionSec;
  return `${exp}.${await hmac(secret, `opl-aff-session:${exp}`)}`;
}

export async function checkSession(secret: string | undefined, cookieHeader: string, name: string, now: number) {
  if (!secret) return false;
  const m = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=(\\d{10})\\.([a-f0-9]{64})`));
  if (!m) return false;
  const exp = Number(m[1]);
  if (exp <= now) return false;
  return safeEqual(m[2], await hmac(secret, `opl-aff-session:${exp}`));
}

// ---------- Chống gửi form từ trang khác (CSRF) ----------
export function sameOrigin(req: Request, origin: string) {
  // Chrome gửi Origin "null" khi trang đặt Referrer-Policy chặt, nên khi đó xét Sec-Fetch-Site.
  const o = req.headers.get("origin");
  if (o && o !== "null") return o === origin;
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const ref = req.headers.get("referer");
  return !!ref && ref.startsWith(origin + "/");
}
