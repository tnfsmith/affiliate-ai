// Đăng nhập Facebook và YouTube (OAuth) từ trang Mạng XH, lưu Page/kênh vào D1.
// Token được mã hoá AES-GCM trước khi ghi D1, khoá suy ra từ ADMIN_TOKEN.
// Đổi ADMIN_TOKEN thì token cũ không giải mã được nữa: chỉ cần bấm đăng nhập lại.
import { nowSec } from "./settings.ts";
import type { Env } from "./types.ts";

export const FB_VER = "v27.0";
const FB_GRAPH = `https://graph.facebook.com/${FB_VER}`;
const FB_SCOPES = ["pages_show_list", "pages_manage_posts", "pages_read_engagement"];
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const YT_API = "https://www.googleapis.com/youtube/v3";
const YT_SCOPES = ["https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/youtube.upload"];
const STATE_TTL = 600;

export type OAuthPlatform = "fb" | "yt";
export const OAUTH_NAMES: Record<OAuthPlatform, string> = { fb: "Facebook", yt: "YouTube" };

export interface Account {
  id: number;
  platform: OAuthPlatform;
  ext_id: string;
  name: string;
  selected: number;
  expires_at: number | null;
  updated_at: number;
}

export const redirectUri = (origin: string, p: OAuthPlatform) => `${origin}/oauth/${p}/callback`;
export const oauthReady = (env: Env, p: OAuthPlatform) =>
  p === "fb" ? !!(env.FB_APP_ID && env.FB_APP_SECRET) : !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const oauthKeys: Record<OAuthPlatform, string> = { fb: "FB_APP_ID, FB_APP_SECRET", yt: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET" };

// ---------- Bảng D1 ----------

let ready = false;
export async function ensureAccountTables(env: Env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS social_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT NOT NULL,
      ext_id TEXT NOT NULL, name TEXT NOT NULL, token_enc TEXT, refresh_enc TEXT, expires_at INTEGER, selected INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL, UNIQUE(platform, ext_id))`),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, platform TEXT NOT NULL, created_at INTEGER NOT NULL)"),
  ]);
  ready = true;
}

export async function listAccounts(env: Env, platform?: OAuthPlatform): Promise<Account[]> {
  await ensureAccountTables(env);
  const sql = "SELECT id, platform, ext_id, name, selected, expires_at, updated_at FROM social_accounts";
  const stmt = platform ? env.DB.prepare(`${sql} WHERE platform=? ORDER BY name`).bind(platform) : env.DB.prepare(`${sql} ORDER BY platform, name`);
  return (await stmt.all<Account>()).results ?? [];
}

export async function toggleAccount(env: Env, id: number) {
  await ensureAccountTables(env);
  const r = await env.DB.prepare("UPDATE social_accounts SET selected=1-selected WHERE id=?").bind(id).run();
  return r.meta.changes ? "Đã cập nhật" : "Không thấy tài khoản";
}

export async function removeAccount(env: Env, id: number) {
  await ensureAccountTables(env);
  const r = await env.DB.prepare("DELETE FROM social_accounts WHERE id=?").bind(id).run();
  return r.meta.changes ? "Đã gỡ khỏi ứng dụng (quyền trên Facebook/Google vẫn còn, gỡ hẳn ở phần cài đặt ứng dụng của tài khoản đó)" : "Không thấy tài khoản";
}

// ---------- Mã hoá token ----------

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function tokenKey(secret: string) {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`opl-social-token:${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function seal(secret: string, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenKey(secret), enc.encode(plain)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

export async function unseal(secret: string, sealed: string): Promise<string | null> {
  try {
    const all = unb64(sealed);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await tokenKey(secret), all.slice(12));
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

// ---------- Bắt đầu đăng nhập ----------

export async function startUrl(env: Env, p: OAuthPlatform, origin: string, now = nowSec()): Promise<string> {
  await ensureAccountTables(env);
  const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM oauth_states WHERE created_at < ?").bind(now - STATE_TTL),
    env.DB.prepare("INSERT INTO oauth_states(state, platform, created_at) VALUES(?,?,?)").bind(state, p, now),
  ]);
  if (p === "fb") {
    const q = new URLSearchParams({ client_id: env.FB_APP_ID!, redirect_uri: redirectUri(origin, "fb"), state, response_type: "code", scope: FB_SCOPES.join(",") });
    return `https://www.facebook.com/${FB_VER}/dialog/oauth?${q}`;
  }
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(origin, "yt"), state, response_type: "code",
    scope: YT_SCOPES.join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true",
  });
  return `${GOOGLE_AUTH}?${q}`;
}

/** Kiểm tra và xoá state (dùng 1 lần, hạn 10 phút). */
export async function takeState(env: Env, state: string, p: OAuthPlatform, now = nowSec()): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(state)) return false;
  await ensureAccountTables(env);
  const row = await env.DB.prepare("DELETE FROM oauth_states WHERE state=? AND platform=? RETURNING created_at")
    .bind(state, p).first<{ created_at: number }>();
  return !!row && now - row.created_at <= STATE_TTL;
}

// ---------- Nhận kết quả đăng nhập ----------

async function json(res: Response): Promise<any> {
  const t = await res.text();
  try {
    return JSON.parse(t);
  } catch {
    return { error: { message: `HTTP ${res.status}` } };
  }
}

const errMsg = (j: any, status: number) =>
  String(j?.error?.message ?? j?.error_description ?? (typeof j?.error === "string" ? j.error : "") ?? `HTTP ${status}`)
    .replace(/access_token=[^&\s"]+/g, "access_token=***").slice(0, 300) || `HTTP ${status}`;

async function upsert(env: Env, p: OAuthPlatform, extId: string, name: string, token: string, refresh: string | null, expiresAt: number | null, autoSelect: boolean, now: number) {
  const secret = env.ADMIN_TOKEN!;
  const tokenEnc = await seal(secret, token);
  const refreshEnc = refresh ? await seal(secret, refresh) : null;
  await env.DB.prepare(`INSERT INTO social_accounts(platform, ext_id, name, token_enc, refresh_enc, expires_at, selected, updated_at)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(platform, ext_id) DO UPDATE SET name=excluded.name, token_enc=excluded.token_enc,
    refresh_enc=COALESCE(excluded.refresh_enc, social_accounts.refresh_enc), expires_at=excluded.expires_at, updated_at=excluded.updated_at`)
    .bind(p, extId.slice(0, 64), name.slice(0, 200), tokenEnc, refreshEnc, expiresAt, autoSelect ? 1 : 0, now).run();
}

/** Facebook: đổi code lấy token người dùng dài hạn, rồi lấy danh sách Page kèm token Page. */
export async function finishFacebook(env: Env, code: string, origin: string, now = nowSec()): Promise<string> {
  const q = new URLSearchParams({ client_id: env.FB_APP_ID!, client_secret: env.FB_APP_SECRET!, redirect_uri: redirectUri(origin, "fb"), code });
  let r = await fetch(`${FB_GRAPH}/oauth/access_token?${q}`);
  let j = await json(r);
  if (!r.ok || !j.access_token) throw new Error(`Facebook từ chối mã đăng nhập: ${errMsg(j, r.status)}`);
  // Token người dùng dài hạn (khoảng 60 ngày) cho ra token Page không hết hạn.
  const lq = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: env.FB_APP_ID!, client_secret: env.FB_APP_SECRET!, fb_exchange_token: j.access_token });
  r = await fetch(`${FB_GRAPH}/oauth/access_token?${lq}`);
  const lj = await json(r);
  const userToken = r.ok && lj.access_token ? lj.access_token : j.access_token;
  const pages: { id: string; name: string; access_token: string; tasks?: string[] }[] = [];
  let next: string | null = `${FB_GRAPH}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token,tasks", limit: "100", access_token: userToken })}`;
  for (let i = 0; next && i < 5; i++) {
    r = await fetch(next);
    j = await json(r);
    if (!r.ok || j.error) throw new Error(`Không lấy được danh sách Page: ${errMsg(j, r.status)}`);
    for (const p of j.data ?? []) if (p?.id && p?.access_token) pages.push(p);
    next = typeof j.paging?.next === "string" && j.paging.next.startsWith(`${FB_GRAPH}/`) ? j.paging.next : null;
  }
  if (!pages.length) return "Đăng nhập Facebook xong nhưng tài khoản chưa cấp quyền Page nào. Bấm đăng nhập lại và tích chọn các Page.";
  await ensureAccountTables(env);
  const before = await env.DB.prepare("SELECT COUNT(*) n FROM social_accounts WHERE platform='fb'").first<{ n: number }>();
  const auto = (before?.n ?? 0) === 0 && pages.length === 1;
  for (const p of pages) await upsert(env, "fb", String(p.id), String(p.name ?? p.id), p.access_token, null, null, auto, now);
  const noPost = pages.filter((p) => Array.isArray(p.tasks) && !p.tasks.includes("CREATE_CONTENT")).length;
  return `Đã kết nối ${pages.length} Page Facebook.${noPost ? ` ${noPost} Page tài khoản không có quyền đăng bài.` : ""} Bật "Dùng để đăng" cho Page anh muốn lên lịch.`;
}

/** YouTube: đổi code lấy access token + refresh token, rồi lấy kênh của tài khoản. */
export async function finishYouTube(env: Env, code: string, origin: string, now = nowSec()): Promise<string> {
  const body = new URLSearchParams({
    code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri(origin, "yt"), grant_type: "authorization_code",
  });
  let r = await fetch(GOOGLE_TOKEN, { method: "POST", body });
  const t = await json(r);
  if (!r.ok || !t.access_token) throw new Error(`Google từ chối mã đăng nhập: ${errMsg(t, r.status)}`);
  r = await fetch(`${YT_API}/channels?part=snippet&mine=true`, { headers: { authorization: `Bearer ${t.access_token}` } });
  const c = await json(r);
  if (!r.ok || c.error) throw new Error(`Không lấy được kênh YouTube: ${errMsg(c, r.status)}`);
  const items: { id: string; snippet?: { title?: string } }[] = c.items ?? [];
  if (!items.length) return "Tài khoản Google này chưa có kênh YouTube.";
  const exp = now + Number(t.expires_in ?? 3600) - 60;
  for (const ch of items) await upsert(env, "yt", String(ch.id), String(ch.snippet?.title ?? ch.id), t.access_token, t.refresh_token ?? null, exp, false, now);
  return `Đã kết nối ${items.length} kênh YouTube.${t.refresh_token ? "" : " Google không trả refresh token, nếu sau này báo hết hạn thì đăng nhập lại."}`;
}

// ---------- Dùng token đã lưu ----------

/** Token Page Facebook đã giải mã cho 1 tài khoản trong D1 (để đăng bài). */
export async function pageToken(env: Env, id: number): Promise<{ extId: string; name: string; token: string } | null> {
  await ensureAccountTables(env);
  const row = await env.DB.prepare("SELECT ext_id, name, token_enc FROM social_accounts WHERE id=? AND platform='fb'").bind(id).first<any>();
  if (!row?.token_enc || !env.ADMIN_TOKEN) return null;
  const token = await unseal(env.ADMIN_TOKEN, row.token_enc);
  return token ? { extId: row.ext_id, name: row.name, token } : null;
}
