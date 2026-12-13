import { runRadar } from "./radar.ts";
import { runTrack } from "./track.ts";
import { createDraft } from "./writer.ts";
import { SETTING_LABELS, bouncePage, dashboard, loginPage, logsPage, offersPage, page, postsPage, reportPage, schedulePage, settingsPage, socialPage } from "./ui.ts";
import { cancelSchedule, checkConnection, checkPage, parseSlots, publishDue, schedulePost, targets } from "./social.ts";
import { type OAuthPlatform, finishFacebook, finishYouTube, oauthKeys, oauthReady, removeAccount, startUrl, takeState, toggleAccount } from "./oauth.ts";
import { withRealKeys } from "./keys.ts";
import { cleanSub, logRun, nowSec, setSetting } from "./settings.ts";
import {
  LIMITS, allow, checkSession, clearFail, harden, lockedFor, makeSession, recordFail, safeEqual, sameOrigin, tooMany,
} from "./security.ts";
import type { Env } from "./types.ts";

const COOKIE = "opl_aff";
const PAGES = new Set(["/", "/offers", "/posts", "/schedule", "/social", "/report", "/settings", "/logs", "/oauth/fb/start", "/oauth/yt/start", "/oauth/fb/callback", "/oauth/yt/callback"]);
const ACTIONS = new Set(["/login", "/logout", "/run/radar", "/run/track", "/posts/new", "/offers/hide", "/settings", "/schedule/run", "/social/check"]);
const SAVE_POST = /^\/posts\/(\d{1,9})\/save$/;
const POST_ACT = /^\/posts\/(\d{1,9})\/(schedule|publish)$/;
const CANCEL = /^\/schedule\/(\d{1,9})\/cancel$/;
const ACC = /^\/social\/acc\/(\d{1,9})\/(toggle|remove)$/;
const CALLBACK = /^\/oauth\/(fb|yt)\/callback$/;

const redirect = (to: string, flash = "", extra: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { location: flash ? `${to}?m=${encodeURIComponent(flash)}` : to, ...extra } });

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

// Nút chạy tay không được bấm liên tục (mỗi lần quét gọi API Shopee và ghi D1).
async function cooledDown(env: Env, job: string, now: number) {
  const r = await env.DB.prepare("SELECT started_at FROM runs WHERE job=? ORDER BY id DESC LIMIT 1").bind(job).first<{ started_at: number }>();
  return !r || now - r.started_at >= LIMITS.jobCooldown;
}

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;
  const now = nowSec();
  const ip = req.headers.get("cf-connecting-ip") ?? "local";

  if (method !== "GET" && method !== "HEAD" && method !== "POST") return text("Method not allowed", 405);
  if (!allow(`a:${ip}`, ...LIMITS.all, now)) return tooMany(60);
  if (path === "/health") return text("ok", 200);
  if (path === "/favicon.ico" || path === "/robots.txt") return path === "/robots.txt" ? text("User-agent: *\nDisallow: /\n", 200) : new Response(null, { status: 204 });

  // Đường dẫn lạ bị trả 404 ngay, không đọc D1, không tính toán gì thêm.
  const known = method === "POST" ? ACTIONS.has(path) || SAVE_POST.test(path) || POST_ACT.test(path) || CANCEL.test(path) || ACC.test(path) : PAGES.has(path);
  if (!known) return text("Không tìm thấy", 404);

  let form = new FormData();
  if (method === "POST") {
    if (!allow(`p:${ip}`, ...LIMITS.post, now)) return tooMany(60);
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > LIMITS.maxBody) return text("Dữ liệu gửi lên quá lớn", 413);
    if (!sameOrigin(req, url.origin)) return text("Forbidden", 403);
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) form = await req.formData();
  }
  const f = (k: string) => String(form.get(k) ?? "").trim().slice(0, 20000);

  if (path === "/login" && method === "POST") {
    if (!env.ADMIN_TOKEN) return loginPage("Chưa đặt ADMIN_TOKEN cho Worker.", 503);
    if (!allow(`l:${ip}`, ...LIMITS.login, now)) return loginPage("Thử quá nhanh, chờ 1 phút.", 429);
    const wait = await lockedFor(env, ip, now);
    if (wait > 0) return loginPage(`Sai quá nhiều lần. Thử lại sau ${Math.ceil(wait / 60)} phút.`, 429);
    if (!(await safeEqual(f("token"), env.ADMIN_TOKEN))) {
      await recordFail(env, ip, now);
      return loginPage("Sai mã đăng nhập.", 401);
    }
    await clearFail(env, ip);
    const secure = url.protocol === "https:" ? "; Secure" : "";
    const value = await makeSession(env.ADMIN_TOKEN, now);
    return redirect("/", "", { "set-cookie": `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${LIMITS.sessionSec}${secure}` });
  }

  // Facebook/Google chuyển về đây. Không có cookie (SameSite=Strict) nên xác thực bằng state dùng 1 lần do phiên quản trị tạo.
  const cb = method === "GET" ? path.match(CALLBACK) : null;
  if (cb) {
    const p = cb[1] as OAuthPlatform;
    if (!allow(`o:${ip}`, 10, 60, now)) return tooMany(60);
    if (!env.ADMIN_TOKEN || !oauthReady(env, p)) return bouncePage(`Chưa đặt ${oauthKeys[p]}.`);
    if (!(await takeState(env, (url.searchParams.get("state") ?? "").slice(0, 80), p, now))) return bouncePage("Phiên đăng nhập đã hết hạn hoặc không hợp lệ, bấm đăng nhập lại.");
    const code = (url.searchParams.get("code") ?? "").slice(0, 2000);
    if (!code) return bouncePage(url.searchParams.get("error") === "access_denied" ? "Anh đã huỷ đăng nhập." : "Không nhận được mã đăng nhập, thử lại.");
    try {
      const msg = p === "fb" ? await finishFacebook(env, code, url.origin, now) : await finishYouTube(env, code, url.origin, now);
      await logRun(env, `oauth-${p}`, true, msg);
      return bouncePage(msg);
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      await logRun(env, `oauth-${p}`, false, msg);
      return bouncePage(msg);
    }
  }

  if (!(await checkSession(env.ADMIN_TOKEN, req.headers.get("cookie") ?? "", COOKIE, now))) {
    if (method === "POST" && path !== "/logout") return redirect("/");
    return loginPage(env.ADMIN_TOKEN ? "" : "Chưa đặt ADMIN_TOKEN cho Worker.", env.ADMIN_TOKEN ? 200 : 503);
  }
  if (path === "/logout") return redirect("/", "", { "set-cookie": `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict` });

  const flash = (url.searchParams.get("m") ?? "").slice(0, 300);
  if (method !== "POST") {
    const weak = (env.ADMIN_TOKEN?.length ?? 0) < 16 ? "ADMIN_TOKEN đang ngắn hơn 16 ký tự. Nên đổi sang mã dài và khó đoán hơn." : "";
    switch (path) {
      case "/": return page(env, path, "Tổng quan", await dashboard(env), flash, weak);
      case "/offers": return page(env, path, "Sản phẩm", await offersPage(env, (url.searchParams.get("q") ?? "").slice(0, 80)), flash);
      case "/posts": return page(env, path, "Bài chờ duyệt", await postsPage(env), flash);
      case "/schedule": return page(env, path, "Lịch đăng mạng xã hội", await schedulePage(env), flash);
      case "/social": return page(env, path, "Mạng xã hội", await socialPage(env, url.origin), flash);
      case "/oauth/fb/start":
      case "/oauth/yt/start": {
        const p = path.split("/")[2] as OAuthPlatform;
        if (!oauthReady(env, p)) return redirect("/social", `Chưa đặt ${oauthKeys[p]} trên Cloudflare.`);
        if (!allow(`os:${ip}`, 10, 60, now)) return tooMany(60);
        return new Response(null, { status: 302, headers: { location: await startUrl(env, p, url.origin, now) } });
      }
      case "/report": return page(env, path, "Đơn & hoa hồng", await reportPage(env), flash);
      case "/settings": return page(env, path, "Cài đặt", await settingsPage(env), flash);
      case "/logs": return page(env, path, "Nhật ký", await logsPage(env), flash);
    }
  }

  if (path === "/run/radar") {
    if (!(await cooledDown(env, "radar", now))) return redirect("/", "Vừa chạy quét xong, chờ 1 phút rồi bấm lại.");
    return redirect("/", await runRadar(env));
  }
  if (path === "/run/track") {
    if (!(await cooledDown(env, "track", now))) return redirect("/report", "Vừa kéo báo cáo xong, chờ 1 phút rồi bấm lại.");
    return redirect("/report", await runTrack(env));
  }
  if (path === "/posts/new") {
    const r = await createDraft(env, f("item_id").slice(0, 40), f("channel").slice(0, 20));
    return redirect(r.ok ? "/posts" : "/offers", r.message);
  }
  if (path === "/offers/hide") {
    await env.DB.prepare("UPDATE offers SET status='hidden' WHERE item_id=?").bind(f("item_id").slice(0, 40)).run();
    return redirect("/offers", "Đã ẩn sản phẩm");
  }
  const m = path.match(SAVE_POST);
  if (m) {
    const status = ["draft", "approved", "posted", "removed"].includes(f("status")) ? f("status") : "draft";
    await env.DB.prepare("UPDATE posts SET body=?, status=?, posted_at=CASE WHEN ?='posted' THEN ? ELSE posted_at END WHERE id=?")
      .bind(f("body"), status, status, now, Number(m[1])).run();
    return redirect("/posts", `Đã lưu bài #${m[1]}`);
  }
  const pa = path.match(POST_ACT);
  if (pa) {
    const id = Number(pa[1]);
    const platform = f("platform");
    if (pa[2] === "schedule") {
      const r = await schedulePost(env, id, platform, f("when").slice(0, 16), now);
      return redirect(r.ok ? "/schedule" : "/posts", r.message);
    }
    if (!(await cooledDown(env, "publish", now - 50))) return redirect("/posts", "Vừa đăng xong, chờ vài giây rồi bấm lại.");
    const r = await schedulePost(env, id, platform, "", now);
    if (!r.ok) return redirect("/posts", r.message);
    await env.DB.prepare("UPDATE schedules SET run_at=? WHERE post_id=? AND platform=? AND status='pending'").bind(now, id, platform).run();
    const job = await env.DB.prepare("SELECT id FROM schedules WHERE post_id=? AND platform=? AND status='pending'").bind(id, platform).first<{ id: number }>();
    return redirect("/schedule", job ? await publishDue(env, now, job.id) : "Không tìm thấy lịch vừa tạo");
  }
  const ac = path.match(ACC);
  if (ac) return redirect("/social", ac[2] === "toggle" ? await toggleAccount(env, Number(ac[1])) : await removeAccount(env, Number(ac[1])));
  const ca = path.match(CANCEL);
  if (ca) return redirect("/schedule", await cancelSchedule(env, Number(ca[1])));
  if (path === "/schedule/run") {
    if (!(await cooledDown(env, "publish", now))) return redirect("/schedule", "Vừa chạy lịch xong, chờ 1 phút rồi bấm lại.");
    return redirect("/schedule", await publishDue(env, now));
  }
  if (path === "/social/check") {
    if (!(await cooledDown(env, "check", now))) return redirect("/schedule", "Vừa kiểm tra xong, chờ 1 phút rồi bấm lại.");
    const parts: string[] = [];
    // Chỉ kiểm tra nơi đang dùng: Page đã đăng nhập, còn khoá Facebook đặt tay chỉ khi chưa có Page nào.
    for (const t of await targets(env)) {
      const m = t.key.match(/^fbp:(\d+)$/);
      parts.push(`${t.label}: ${m ? await checkPage(env, Number(m[1])) : await checkConnection(env, t.key)}`);
    }
    const msg = parts.join(" · ");
    await logRun(env, "check", true, msg);
    return redirect("/schedule", msg);
  }
  if (path === "/settings") {
    for (const [k] of SETTING_LABELS) {
      let v = f(k).slice(0, 1000);
      if (k === "niche") v = cleanSub(v);
      if (k === "post_slots") v = parseSlots(v).map(([h, mm]) => `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`).join(",") || "09:00,20:00";
      if (k === "max_per_day") v = String(Math.max(1, Math.min(50, Number(v) || 6)));
      if (k === "channels") v = v.split(",").map(cleanSub).filter(Boolean).join(",");
      await setSetting(env, k, v);
    }
    return redirect("/settings", "Đã lưu cài đặt");
  }
  return text("Không tìm thấy", 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const https = new URL(req.url).protocol === "https:";
    try {
      return harden(await handle(req, withRealKeys(env)), https);
    } catch (e) {
      console.error("request failed", (e as Error).message);
      return harden(text("Lỗi máy chủ", 500), https);
    }
  },

  async scheduled(event: ScheduledController, rawEnv: Env, ctx: ExecutionContext) {
    const env = withRealKeys(rawEnv);
    if (event.cron === "30 16 * * *") ctx.waitUntil(runTrack(env));
    else if (event.cron === "*/15 * * * *") ctx.waitUntil(publishDue(env));
    else ctx.waitUntil(runRadar(env));
  },
} satisfies ExportedHandler<Env>;
