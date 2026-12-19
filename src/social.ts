// Chia sẻ và lịch đăng bài lên mạng xã hội.
// Đăng tự động: Facebook Page (Graph API), Threads (Threads API), Telegram (Bot API).
// Các kênh khác (Zalo, TikTok, web...) dùng nút chia sẻ thủ công trên trang Bài.
import { getSettings, logRun, nowSec } from "./settings.ts";
import { listAccounts, pageToken } from "./oauth.ts";
import { LINK_PH, linkReady } from "./manual.ts";
import type { Env } from "./types.ts";

export const FB_GRAPH = "https://graph.facebook.com/v27.0";
export const THREADS_GRAPH = "https://graph.threads.com/v1.0";
export const TG_API = "https://api.telegram.org";

export const PLATFORMS: Record<string, string> = { fb: "Facebook Page", th: "Threads", tg: "Telegram" };
const FBP = /^fbp:(\d{1,9})$/;
export const isPlatform = (p: string) => Object.hasOwn(PLATFORMS, p) || FBP.test(p);

/** Tên hiển thị cho mọi nền tảng, gồm cả Page Facebook đã đăng nhập (fbp:id). */
export async function labelMap(env: Env): Promise<Record<string, string>> {
  const m: Record<string, string> = { ...PLATFORMS, fb: "Facebook Page (khoá đặt tay)" };
  for (const a of await listAccounts(env, "fb")) m[`fbp:${a.id}`] = `Facebook: ${a.name}`;
  return m;
}

/** Nơi có thể chọn khi lên lịch: Page đã bật "Dùng để đăng", rồi Facebook đặt tay, Threads, Telegram. */
export async function targets(env: Env): Promise<{ key: string; label: string; ready: boolean }[]> {
  const out = (await listAccounts(env, "fb")).filter((a) => a.selected).map((a) => ({ key: `fbp:${a.id}`, label: `Facebook: ${a.name}`, ready: true }));
  if (configured(env, "fb") || !out.length) out.push({ key: "fb", label: "Facebook Page (khoá đặt tay)", ready: configured(env, "fb") });
  for (const k of ["th", "tg"]) out.push({ key: k, label: PLATFORMS[k], ready: configured(env, k) });
  return out;
}

const VN = 7 * 3600;
const MAX_PER_RUN = 5;
const MAX_ATTEMPTS = 3;

export interface PostRow {
  id: number;
  channel: string;
  body: string;
  short_link: string | null;
  status: string;
}

export interface PublishResult {
  id: string;
  url?: string;
}

/** Nền tảng đã có đủ khoá chưa (không bao giờ trả giá trị khoá). */
export function configured(env: Env, p: string): boolean {
  if (p === "fb") return !!(env.FB_PAGE_ID && env.FB_PAGE_TOKEN);
  if (p === "th") return !!env.THREADS_TOKEN;
  if (p === "tg") return !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
  return false;
}

export const missingKeys: Record<string, string> = {
  fb: "FB_PAGE_ID, FB_PAGE_TOKEN",
  th: "THREADS_TOKEN (và THREADS_USER_ID nếu muốn)",
  tg: "TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID",
};

/** Xoá mọi khoá bí mật khỏi thông báo lỗi trước khi lưu vào D1 hoặc hiện ra trang. */
export function redact(env: Env, msg: string): string {
  let out = msg;
  for (const s of [env.FB_PAGE_TOKEN, env.THREADS_TOKEN, env.TELEGRAM_BOT_TOKEN]) {
    if (s && s.length >= 8) out = out.split(s).join("***");
  }
  return out.replace(/access_token=[^&\s"]+/g, "access_token=***").slice(0, 500);
}

/** Cắt bài cho vừa giới hạn ký tự, luôn giữ link và dòng "Quảng cáo". */
export function fitText(body: string, link: string, max: number): string {
  const chars = [...body];
  if (chars.length <= max) return body;
  const lines = body.split("\n");
  const keep = lines.filter((l) => (link && l.includes(link)) || /^Quảng cáo/.test(l));
  const rest = lines.filter((l) => !keep.includes(l)).join("\n");
  const tail = keep.join("\n");
  const room = Math.max(0, max - [...tail].length - 2);
  return `${[...rest].slice(0, room).join("").trimEnd()}…\n${tail}`;
}

// ---------- Giờ Việt Nam và khung giờ đăng ----------

/** "2026-12-14T09:30" (giờ VN, từ ô datetime-local) -> giây UTC. */
export function parseVnLocal(v: string): number | null {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 1000 - VN;
  return Number.isFinite(t) ? t : null;
}

/** giây UTC -> "2026-12-14T09:30" giờ VN, cho ô datetime-local. */
export function toVnLocal(sec: number): string {
  return new Date((sec + VN) * 1000).toISOString().slice(0, 16);
}

/** "08:30,12:00,20:00" -> [[8,30],[12,0],[20,0]] (bỏ giá trị sai). */
export function parseSlots(s: string | undefined): [number, number][] {
  const out: [number, number][] = [];
  for (const part of (s ?? "").split(",")) {
    const m = part.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (m && +m[1] < 24 && +m[2] < 60) out.push([+m[1], +m[2]]);
  }
  return out.sort((a, b) => a[0] * 60 + a[1] - (b[0] * 60 + b[1]));
}

const vnDayStart = (sec: number) => Math.floor((sec + VN) / 86400) * 86400 - VN;

/** Khung giờ trống gần nhất (cách lịch khác cùng nền tảng ít nhất 30 phút). */
export function nextSlot(now: number, slots: [number, number][], taken: number[], from = now): number {
  const list = slots.length ? slots : [[9, 0], [20, 0]] as [number, number][];
  const start = vnDayStart(Math.max(now, from));
  for (let d = 0; d < 60; d++) {
    for (const [h, m] of list) {
      const t = start + d * 86400 + h * 3600 + m * 60;
      if (t < now + 300 || t < from) continue;
      if (taken.every((x) => Math.abs(x - t) >= 1800)) return t;
    }
  }
  return now + 300;
}

// ---------- Bảng lịch đăng ----------

let ready = false;
export async function ensureScheduleTable(env: Env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS schedules (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL,
      platform TEXT NOT NULL, run_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT, external_id TEXT, external_url TEXT, created_at INTEGER NOT NULL, done_at INTEGER)`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_sched_due ON schedules(status, run_at)"),
  ]);
  ready = true;
}

async function takenTimes(env: Env, platform: string): Promise<number[]> {
  const { results } = await env.DB.prepare("SELECT run_at FROM schedules WHERE platform=? AND status IN ('pending','running')")
    .bind(platform).all<{ run_at: number }>();
  return (results ?? []).map((r) => r.run_at);
}

/** Lên lịch 1 bài đã duyệt. when = "" thì tự xếp vào khung giờ trống gần nhất. */
export async function schedulePost(env: Env, postId: number, platform: string, when: string, now = nowSec()) {
  await ensureScheduleTable(env);
  if (!isPlatform(platform)) return { ok: false, message: "Nền tảng không hỗ trợ đăng tự động" };
  const target = (await targets(env)).find((t) => t.key === platform);
  if (!target) return { ok: false, message: "Page này chưa bật \"Dùng để đăng\" ở trang Mạng XH" };
  const post = await env.DB.prepare("SELECT id, status FROM posts WHERE id=?").bind(postId).first<{ id: number; status: string }>();
  if (!post) return { ok: false, message: "Không thấy bài" };
  if (post.status !== "approved" && post.status !== "posted") return { ok: false, message: "Chỉ lên lịch được bài đã duyệt" };
  const dup = await env.DB.prepare("SELECT id FROM schedules WHERE post_id=? AND platform=? AND status IN ('pending','running','done')")
    .bind(postId, platform).first();
  if (dup) return { ok: false, message: `Bài #${postId} đã có lịch hoặc đã đăng lên ${target.label}` };
  let runAt: number;
  if (when) {
    const t = parseVnLocal(when);
    if (t === null) return { ok: false, message: "Giờ đăng không hợp lệ" };
    if (t < now - 60 || t > now + 60 * 86400) return { ok: false, message: "Giờ đăng phải trong 60 ngày tới" };
    runAt = Math.max(t, now);
  } else {
    const s = await getSettings(env);
    runAt = nextSlot(now, parseSlots(s.post_slots), await takenTimes(env, platform));
  }
  await env.DB.prepare("INSERT INTO schedules(post_id, platform, run_at, created_at) VALUES(?,?,?,?)")
    .bind(postId, platform, runAt, now).run();
  return { ok: true, message: `Đã lên lịch bài #${postId} lên ${target.label}`, runAt };
}

export async function retrySchedule(env: Env, id: number, now = nowSec()) {
  await ensureScheduleTable(env);
  const r = await env.DB.prepare("UPDATE schedules SET status='pending', attempts=0, run_at=?, last_error=NULL WHERE id=? AND status='failed'").bind(now, id).run();
  return r.meta.changes ? "Đã đưa lại vào hàng chờ, sẽ đăng trong lần chạy tới" : "Lịch này không ở trạng thái lỗi";
}

/** Xếp 1 bài lên nhiều nơi cùng lúc. when = "" thì tự chọn khung giờ trống. */
export async function queuePost(env: Env, postId: number, platforms: string[], when: string, now = nowSec()) {
  const ok: string[] = [], bad: string[] = [], ids: number[] = [];
  const post = await env.DB.prepare("SELECT short_link, body FROM posts WHERE id=?").bind(postId).first<{ short_link: string | null; body: string }>();
  if (post && !linkReady(post)) return { ok: false, message: `Bài #${postId} chưa có link affiliate: tạo ở trang Custom Link rồi dán vào ô "Link affiliate"`, ids };
  for (const p of platforms) {
    const r = await schedulePost(env, postId, p, when, now);
    if (r.ok) {
      ok.push(r.message.replace(/^Đã lên lịch bài #\d+ lên /, ""));
      const j = await env.DB.prepare("SELECT id FROM schedules WHERE post_id=? AND platform=? AND status='pending' ORDER BY id DESC LIMIT 1").bind(postId, p).first<{ id: number }>();
      if (j) ids.push(j.id);
    } else bad.push(r.message);
  }
  const parts = [];
  if (ok.length) parts.push(`Bài #${postId} đã xếp lịch lên ${ok.join(", ")}`);
  if (bad.length) parts.push(bad.join("; "));
  return { ok: ok.length > 0, message: parts.join(". ") || "Chưa chọn nơi đăng", ids };
}

/** Nơi đăng mặc định cho phần tự động: theo cài đặt, không có thì mọi nơi đã sẵn sàng. */
export async function autoTargets(env: Env, setting = ""): Promise<string[]> {
  const ready = (await targets(env)).filter((t) => t.ready).map((t) => t.key);
  const want = setting.split(",").map((x) => x.trim()).filter(Boolean);
  const picked = want.length ? ready.filter((k) => want.includes(k)) : ready;
  return picked;
}

export async function cancelSchedule(env: Env, id: number) {
  await ensureScheduleTable(env);
  const r = await env.DB.prepare("UPDATE schedules SET status='cancelled' WHERE id=? AND status='pending'").bind(id).run();
  return r.meta.changes ? "Đã huỷ lịch" : "Lịch này không còn chờ đăng";
}

// ---------- Gọi API từng nền tảng ----------

async function readJson(res: Response): Promise<any> {
  const t = await res.text();
  try {
    return JSON.parse(t);
  } catch {
    return { error: { message: `HTTP ${res.status}` } };
  }
}

function apiError(j: any, status: number): Error {
  return new Error(j?.error?.message ?? j?.description ?? `HTTP ${status}`);
}

export async function publishFacebook(env: Env, text: string, link: string): Promise<PublishResult> {
  return publishFacebookPage(env.FB_PAGE_ID!, env.FB_PAGE_TOKEN!, text, link);
}

export async function publishFacebookPage(pageId: string, token: string, text: string, link: string): Promise<PublishResult> {
  const params = new URLSearchParams({ message: text, access_token: token });
  if (link) params.set("link", link);
  const res = await fetch(`${FB_GRAPH}/${encodeURIComponent(pageId)}/feed`, { method: "POST", body: params });
  const j = await readJson(res);
  if (!res.ok || j.error || !j.id) throw apiError(j, res.status);
  return { id: String(j.id), url: `https://www.facebook.com/${j.id}` };
}

export async function publishThreads(env: Env, text: string, link: string): Promise<PublishResult> {
  const user = encodeURIComponent(env.THREADS_USER_ID || "me");
  const params = new URLSearchParams({ media_type: "TEXT", text: fitText(text, link, 480), auto_publish_text: "true", access_token: env.THREADS_TOKEN! });
  if (link) params.set("link_attachment", link);
  const res = await fetch(`${THREADS_GRAPH}/${user}/threads`, { method: "POST", body: params });
  const j = await readJson(res);
  if (!res.ok || j.error || !j.id) throw apiError(j, res.status);
  let url: string | undefined;
  try {
    const p = await fetch(`${THREADS_GRAPH}/${encodeURIComponent(j.id)}?fields=permalink&access_token=${encodeURIComponent(env.THREADS_TOKEN!)}`);
    const pj = await readJson(p);
    if (typeof pj.permalink === "string" && pj.permalink.startsWith("https://")) url = pj.permalink;
  } catch {
    // permalink chỉ để tiện xem lại, lỗi ở đây không làm hỏng việc đăng
  }
  return { id: String(j.id), url };
}

export async function publishTelegram(env: Env, text: string): Promise<PublishResult> {
  const res = await fetch(`${TG_API}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: fitText(text, "", 4000) }),
  });
  const j = await readJson(res);
  if (!res.ok || !j.ok) throw apiError(j, res.status);
  const mid = String(j.result?.message_id ?? "");
  const chat = String(env.TELEGRAM_CHAT_ID ?? "");
  return { id: mid, url: chat.startsWith("@") ? `https://t.me/${chat.slice(1)}/${mid}` : undefined };
}

export async function publishTo(env: Env, platform: string, post: PostRow): Promise<PublishResult> {
  const link = post.short_link ?? "";
  if (platform === "fb") return publishFacebook(env, post.body, link);
  const m = platform.match(FBP);
  if (m) {
    const pg = await pageToken(env, Number(m[1]));
    if (!pg) throw new Error("Không đọc được token Page, vào trang Mạng XH đăng nhập Facebook lại");
    return publishFacebookPage(pg.extId, pg.token, post.body, link);
  }
  if (platform === "th") return publishThreads(env, post.body, link);
  if (platform === "tg") return publishTelegram(env, post.body);
  throw new Error("Nền tảng không hỗ trợ");
}

/** Gọi thử 1 API chỉ đọc để biết khoá còn dùng được (không đăng gì). */
export async function checkPage(env: Env, id: number): Promise<string> {
  const pg = await pageToken(env, id);
  if (!pg) return "Không đọc được token, đăng nhập Facebook lại";
  try {
    const r = await fetch(`${FB_GRAPH}/${encodeURIComponent(pg.extId)}?fields=name&access_token=${encodeURIComponent(pg.token)}`);
    const j = await readJson(r);
    if (!r.ok || j.error) throw apiError(j, r.status);
    return "Kết nối được";
  } catch (e) {
    return `Lỗi: ${redact(env, (e as Error).message)}`;
  }
}

export async function checkConnection(env: Env, p: string): Promise<string> {
  if (!configured(env, p)) return `Chưa đặt ${missingKeys[p]}`;
  try {
    if (p === "fb") {
      const r = await fetch(`${FB_GRAPH}/${encodeURIComponent(env.FB_PAGE_ID!)}?fields=name&access_token=${encodeURIComponent(env.FB_PAGE_TOKEN!)}`);
      const j = await readJson(r);
      if (!r.ok || j.error) throw apiError(j, r.status);
      return `Kết nối được trang "${j.name ?? env.FB_PAGE_ID}"`;
    }
    if (p === "th") {
      const r = await fetch(`${THREADS_GRAPH}/${encodeURIComponent(env.THREADS_USER_ID || "me")}?fields=username&access_token=${encodeURIComponent(env.THREADS_TOKEN!)}`);
      const j = await readJson(r);
      if (!r.ok || j.error) throw apiError(j, r.status);
      return `Kết nối được tài khoản @${j.username ?? "?"}`;
    }
    const r = await fetch(`${TG_API}/bot${env.TELEGRAM_BOT_TOKEN}/getChat?chat_id=${encodeURIComponent(env.TELEGRAM_CHAT_ID!)}`);
    const j = await readJson(r);
    if (!r.ok || !j.ok) throw apiError(j, r.status);
    return `Kết nối được "${j.result?.title ?? j.result?.username ?? env.TELEGRAM_CHAT_ID}"`;
  } catch (e) {
    return `Lỗi: ${redact(env, (e as Error).message)}`;
  }
}

// ---------- Chạy lịch (cron 15 phút, hoặc bấm tay) ----------

export async function publishDue(env: Env, now = nowSec(), onlyId?: number): Promise<string> {
  await ensureScheduleTable(env);
  const s = await getSettings(env);
  const maxPerDay = Math.max(1, Math.min(50, Number(s.max_per_day ?? 6) || 6));
  const dry = env.DRY_RUN !== "0";
  // Việc bị kẹt ở "đang đăng" quá 10 phút (Worker bị ngắt): trả về hàng chờ để thử lại.
  await env.DB.prepare("UPDATE schedules SET status='pending', last_error='Lần trước bị ngắt giữa chừng, thử lại' WHERE status='running' AND run_at<?").bind(now - 600).run();
  const { results } = onlyId
    ? await env.DB.prepare("SELECT * FROM schedules WHERE id=? AND status='pending'").bind(onlyId).all<any>()
    : await env.DB.prepare("SELECT * FROM schedules WHERE status='pending' AND run_at<=? ORDER BY run_at LIMIT ?").bind(now, MAX_PER_RUN).all<any>();
  let done = 0, failed = 0, moved = 0, tried = 0;
  for (const job of results ?? []) {
    // Giữ chỗ để 2 lần chạy chồng nhau không đăng trùng.
    // run_at = lúc nhận việc, để biết việc nào bị kẹt nếu Worker dừng giữa chừng.
    const claim = await env.DB.prepare("UPDATE schedules SET status='running', attempts=attempts+1, run_at=? WHERE id=? AND status='pending'").bind(now, job.id).run();
    if (!claim.meta.changes) continue;
    tried++;
    const day = vnDayStart(now);
    const today = await env.DB.prepare("SELECT COUNT(*) n FROM schedules WHERE platform=? AND status IN ('done','dry') AND done_at>=?")
      .bind(job.platform, day).first<{ n: number }>();
    if ((today?.n ?? 0) >= maxPerDay) {
      const t = nextSlot(now, parseSlots(s.post_slots), await takenTimes(env, job.platform), day + 86400);
      await env.DB.prepare("UPDATE schedules SET status='pending', attempts=attempts-1, run_at=?, last_error=? WHERE id=?")
        .bind(t, `Đủ ${maxPerDay} bài/ngày, dời sang hôm sau`, job.id).run();
      moved++;
      continue;
    }
    const post = await env.DB.prepare("SELECT id, channel, body, short_link, status FROM posts WHERE id=?").bind(job.post_id).first<PostRow>();
    if (!post || post.status === "removed") {
      await env.DB.prepare("UPDATE schedules SET status='cancelled', last_error='Bài đã bị xoá' WHERE id=?").bind(job.id).run();
      continue;
    }
    if (post.body.includes(LINK_PH)) {
      await env.DB.prepare("UPDATE schedules SET status='failed', done_at=?, last_error=? WHERE id=?")
        .bind(now, "Bài chưa có link affiliate, dán link rồi bấm Thử lại", job.id).run();
      continue;
    }
    if (dry) {
      await env.DB.prepare("UPDATE schedules SET status='dry', done_at=?, last_error=? WHERE id=?")
        .bind(now, "Chế độ thử DRY_RUN=1: không đăng thật", job.id).run();
      done++;
      continue;
    }
    if (!FBP.test(job.platform) && !configured(env, job.platform)) {
      await env.DB.prepare("UPDATE schedules SET status='failed', last_error=? WHERE id=?")
        .bind(`Chưa đặt ${missingKeys[job.platform] ?? "khoá"}`, job.id).run();
      failed++;
      continue;
    }
    try {
      const r = await publishTo(env, job.platform, post);
      await env.DB.batch([
        env.DB.prepare("UPDATE schedules SET status='done', done_at=?, external_id=?, external_url=?, last_error=NULL WHERE id=?")
          .bind(now, r.id, r.url ?? null, job.id),
        env.DB.prepare("UPDATE posts SET status='posted', posted_at=COALESCE(posted_at, ?) WHERE id=?").bind(now, post.id),
      ]);
      done++;
    } catch (e) {
      const msg = redact(env, (e as Error).message);
      const final = job.attempts + 1 >= MAX_ATTEMPTS;
      await env.DB.prepare("UPDATE schedules SET status=?, run_at=?, last_error=? WHERE id=?")
        .bind(final ? "failed" : "pending", now + 900 * (job.attempts + 1), msg, job.id).run();
      failed++;
    }
  }
  const msg = `${dry ? "[thử] " : ""}${tried} lịch đến giờ: ${done} xong, ${failed} lỗi, ${moved} dời sang hôm sau`;
  if (tried) await logRun(env, "publish", failed === 0, msg);
  return tried ? msg : "Chưa có lịch nào đến giờ";
}

// ---------- Nút chia sẻ thủ công (mở trang của mạng xã hội, người dùng tự bấm đăng) ----------

export function shareLinks(body: string, link: string): [string, string][] {
  const t = encodeURIComponent(fitText(body, link, 480));
  const u = encodeURIComponent(link);
  const out: [string, string][] = [];
  if (link) out.push(["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`]);
  out.push(["Threads", `https://www.threads.com/intent/post?text=${t}`]);
  out.push(["X", `https://x.com/intent/post?text=${t}`]);
  if (link) out.push(["Telegram", `https://t.me/share/url?url=${u}&text=${encodeURIComponent(fitText(body.replace(link, "").trim(), "", 900))}`]);
  if (link) out.push(["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${u}`]);
  return out;
}
