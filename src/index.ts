import { runRadar, runShopScan } from "./radar.ts";
import { runAffCheck } from "./shopee.ts";
import { addManualOffer, importConversions, setPostLink } from "./manual.ts";
import { runTrack } from "./track.ts";
import { AI_LABEL, aiProvider, createDraft, aiWrite, buildPrompt, rewritePost } from "./writer.ts";
import { aiPlan, autoCampaign, buildPlan, cancelPlan, queuePlan } from "./campaigns.ts";
import { amsPage, bouncePage, campaignsPage, dashboard, loginPage, logsPage, offersPage, page, postsPage, reportPage, schedulePage, settingsPage, socialPage } from "./ui.ts";
import { cancelSchedule, checkConnection, checkPage, isPlatform, publishDue, queuePost, retrySchedule, targets } from "./social.ts";
import { autoPipeline, clampInt } from "./auto.ts";
import { type OAuthPlatform, finishFacebook, finishYouTube, oauthKeys, oauthReady, removeAccount, startUrl, takeState, toggleAccount } from "./oauth.ts";
import { withRealKeys } from "./keys.ts";
import { amsReady, authStartUrl, connectedShop, exchangeCode, forgetShop, parseCallback, runAmsCheck, takeAmsState } from "./ams.ts";
import { FAVICON } from "./icons.ts";
import { getSettings, isMock, logRun, nowSec, setSetting } from "./settings.ts";
import { parseSettings } from "./form.ts";
import {
  LIMITS, allow, checkSession, clearFail, harden, lockedFor, makeSession, recordFail, safeEqual, sameOrigin, tooMany,
} from "./security.ts";
import type { Env } from "./types.ts";

const COOKIE = "opl_aff";
const PAGES = new Set(["/", "/campaigns", "/offers", "/posts", "/schedule", "/social", "/report", "/settings", "/logs", "/oauth/fb/start", "/oauth/yt/start", "/oauth/fb/callback", "/oauth/yt/callback", "/ams", "/oauth/shopee/start", "/oauth/shopee/callback"]);
const ACTIONS = new Set(["/login", "/logout", "/run/radar", "/run/track", "/run/auto", "/auto/draft", "/posts/new", "/offers/hide", "/settings", "/schedule/run", "/social/check", "/campaigns/plan", "/ai/test", "/ams/check", "/ams/code", "/ams/forget", "/aff/check", "/run/opalina", "/offers/add", "/offers/clear-mock", "/report/import"]);
const PLAN = /^\/plans\/(\d{1,9})\/(queue|ai|cancel)$/;
const QUEUE = /^\/posts\/(\d{1,9})\/queue$/;
const LINK = /^\/posts\/(\d{1,9})\/link$/;
const IMPORT_MAX = 5 * 1024 * 1024;
const SCHED = /^\/schedule\/(\d{1,9})\/(cancel|retry)$/;
const ACC = /^\/social\/acc\/(\d{1,9})\/(toggle|remove)$/;
const CALLBACK = /^\/oauth\/(fb|yt)\/callback$/;

// Thông báo ngắn đi kèm trong ?m=, giữ nguyên query (?s=draft) và #mục sẵn có của đường dẫn.
const withFlash = (to: string, flash: string) => {
  if (!flash) return to;
  const [base, hash] = to.split("#");
  return `${base}${base.includes("?") ? "&" : "?"}m=${encodeURIComponent(flash.slice(0, 280))}${hash ? `#${hash}` : ""}`;
};
const redirect = (to: string, flash = "", extra: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { location: withFlash(to, flash), ...extra } });

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

// Nút chạy tay không được bấm liên tục (mỗi lần quét gọi API Shopee và ghi D1).
async function cooledDown(env: Env, job: string, now: number) {
  const r = await env.DB.prepare("SELECT started_at FROM runs WHERE job=? ORDER BY id DESC LIMIT 1").bind(job).first<{ started_at: number }>();
  return !r || now - r.started_at >= LIMITS.jobCooldown;
}

// Quay lại đúng trang anh vừa bấm (chỉ nhận đường dẫn cùng trang web).
function back(req: Request, def: string) {
  const ref = req.headers.get("referer");
  if (!ref) return def;
  try {
    const u = new URL(ref);
    if (u.origin !== new URL(req.url).origin || !u.pathname.startsWith("/")) return def;
    u.searchParams.delete("m");
    return `${u.pathname}${u.search}`;
  } catch {
    return def;
  }
}

const actBtn = (action: string, label: string, cls = "") =>
  `<form method="post" action="${action}" class="inline"><button${cls ? ` class="${cls}"` : ""}>${label}</button></form>`;

/** Nút trên thẻ bài viết: lưu nội dung rồi tuỳ nút mà xoá, chỉ lưu, xếp lịch hoặc đăng ngay. */
async function queueAction(env: Env, id: number, form: FormData, now: number): Promise<[string, string]> {
  const g = (k: string) => String(form.get(k) ?? "").trim();
  const tab = ["draft", "approved", "posted"].includes(g("tab")) ? g("tab") : "draft";
  const home = `/posts?s=${tab}`;
  const post = await env.DB.prepare("SELECT id, status FROM posts WHERE id=?").bind(id).first<{ id: number; status: string }>();
  if (!post || post.status === "removed") return [home, "Không thấy bài"];
  const body = g("body").slice(0, 20000);
  if (body) await env.DB.prepare("UPDATE posts SET body=? WHERE id=?").bind(body, id).run();
  const mode = g("mode");
  if (mode === "remove") {
    await env.DB.prepare("UPDATE posts SET status='removed' WHERE id=?").bind(id).run();
    await env.DB.prepare("UPDATE schedules SET status='cancelled' WHERE post_id=? AND status='pending'").bind(id).run();
    return [home, `Đã xoá bài #${id}`];
  }
  if (mode === "ai") {
    if (!(await cooledDown(env, "ai", now - 55))) return [`${home}#p${id}`, "Chờ vài giây rồi bấm lại"];
    return [`${home}#p${id}`, await rewritePost(env, id)];
  }
  if (mode === "save" || !["slot", "time", "now"].includes(mode)) return [home, `Đã lưu bài #${id}`];
  const platforms = [...new Set(form.getAll("platform").map((x) => String(x).slice(0, 40)).filter(isPlatform))];
  if (!platforms.length) return [home, `Đã lưu bài #${id}. Chưa chọn nơi đăng nào`];
  const when = mode === "time" ? g("when").slice(0, 16) : "";
  if (mode === "time" && !when) return [home, "Chọn giờ đăng trước khi bấm Hẹn giờ"];
  if (mode === "now" && !(await cooledDown(env, "publish", now - 50))) return [home, "Vừa đăng xong, chờ vài giây rồi bấm lại"];
  if (post.status === "draft") await env.DB.prepare("UPDATE posts SET status='approved' WHERE id=? AND status='draft'").bind(id).run();
  const q = await queuePost(env, id, platforms, when, now);
  if (!q.ok) {
    if (post.status === "draft") await env.DB.prepare("UPDATE posts SET status='draft' WHERE id=? AND status='approved'").bind(id).run();
    return [home, q.message];
  }
  if (mode !== "now") return ["/schedule", q.message];
  const results: string[] = [];
  for (const sid of q.ids) {
    await env.DB.prepare("UPDATE schedules SET run_at=? WHERE id=? AND status='pending'").bind(now, sid).run();
    results.push(await publishDue(env, now, sid));
  }
  return ["/schedule", results.join(" · ")];
}

/** Đổi code Shopee lấy token, ghi nhật ký, trả câu thông báo (lỗi không làm hỏng trang). */
async function connectShop(env: Env, code: string, shopId: number, now: number): Promise<string> {
  try {
    const msg = await exchangeCode(env, code, shopId, now);
    await logRun(env, "oauth-shopee", true, msg);
    return msg;
  } catch (e) {
    const msg = `Không kết nối được shop: ${(e as Error).message}`.slice(0, 300);
    await logRun(env, "oauth-shopee", false, msg);
    return msg;
  }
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
  if (path === "/robots.txt") return text("User-agent: *\nDisallow: /\n", 200);
  if (path === "/favicon.svg" || path === "/favicon.ico")
    return new Response(FAVICON, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } });

  // Đường dẫn lạ bị trả 404 ngay, không đọc D1, không tính toán gì thêm.
  const known = method === "POST" ? ACTIONS.has(path) || QUEUE.test(path) || LINK.test(path) || PLAN.test(path) || SCHED.test(path) || ACC.test(path) : PAGES.has(path);
  if (!known) return text("Không tìm thấy", 404);

  let form = new FormData();
  if (method === "POST") {
    if (!allow(`p:${ip}`, ...LIMITS.post, now)) return tooMany(60);
    const len = Number(req.headers.get("content-length") ?? "0");
    if (len > (path === "/report/import" ? IMPORT_MAX : LIMITS.maxBody)) return text("Dữ liệu gửi lên quá lớn", 413);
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

  // Shopee chuyển về sau khi shop cấp quyền cho app AMS (chỉ khi tên miền chuyển về là Worker này).
  if (method === "GET" && path === "/oauth/shopee/callback") {
    if (!allow(`o:${ip}`, 10, 60, now)) return tooMany(60);
    if (!env.ADMIN_TOKEN || !amsReady(env)) return bouncePage("Chưa đặt SHOPEE_OP_PARTNER_ID / SHOPEE_OP_PARTNER_KEY.", "/ams");
    const cbk = parseCallback(url.toString());
    if (!cbk || !(await takeAmsState(env, cbk.state, now))) return bouncePage("Phiên cấp quyền đã hết hạn hoặc không hợp lệ, bấm cấp quyền lại.", "/ams");
    return bouncePage(await connectShop(env, cbk.code, cbk.shopId, now), "/ams");
  }

  if (!(await checkSession(env.ADMIN_TOKEN, req.headers.get("cookie") ?? "", COOKIE, now))) {
    if (method === "POST" && path !== "/logout") return redirect("/");
    return loginPage(env.ADMIN_TOKEN ? "" : "Chưa đặt ADMIN_TOKEN cho Worker.", env.ADMIN_TOKEN ? 200 : 503);
  }
  if (path === "/logout") return redirect("/", "", { "set-cookie": `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict` });

  const flash = (url.searchParams.get("m") ?? "").slice(0, 300);
  if (method !== "POST") {
    const weak = (env.ADMIN_TOKEN?.length ?? 0) < 16 ? "ADMIN_TOKEN đang ngắn hơn 16 ký tự. Nên đổi sang mã dài và khó đoán hơn trên Cloudflare." : "";
    const qp = (k: string, n = 80) => (url.searchParams.get(k) ?? "").slice(0, n);
    const o = { flash };
    switch (path) {
      case "/": return page(env, path, await dashboard(env), { ...o, warn: weak });
      case "/campaigns": return page(env, path, await campaignsPage(env), o);
      case "/offers": return page(env, path, await offersPage(env, qp("q"), qp("sort", 10)), {
        ...o, actions: actBtn("/auto/draft", "Tạo bài cho 5 sản phẩm tốt nhất") + actBtn("/run/radar", "Quét ngay", "g") + actBtn("/run/opalina", "Quét sản phẩm Opalina", "g"),
      });
      case "/posts": return page(env, path, await postsPage(env, qp("s", 10)), { ...o, actions: `<a class="btn g" href="/offers">Chọn sản phẩm</a>` });
      case "/schedule": return page(env, path, await schedulePage(env), { ...o, actions: actBtn("/schedule/run", "Chạy lịch ngay") });
      case "/social": return page(env, path, await socialPage(env, url.origin), { ...o, actions: actBtn("/social/check", "Kiểm tra kết nối", "g") });
      case "/oauth/fb/start":
      case "/oauth/yt/start": {
        const p = path.split("/")[2] as OAuthPlatform;
        if (!oauthReady(env, p)) return redirect("/social", `Chưa đặt ${oauthKeys[p]} trên Cloudflare.`);
        if (!allow(`os:${ip}`, 10, 60, now)) return tooMany(60);
        return new Response(null, { status: 302, headers: { location: await startUrl(env, p, url.origin, now) } });
      }
      case "/report": {
        const d = [7, 30, 90].includes(Number(qp("d", 3))) ? Number(qp("d", 3)) : 30;
        return page(env, path, await reportPage(env, d), { ...o, actions: actBtn("/run/track", "Kéo báo cáo", "g") });
      }
      case "/settings": return page(env, path, await settingsPage(env), o);
      case "/ams": return page(env, path, await amsPage(env, url.origin), { ...o, actions: actBtn("/ams/check", "Kiểm tra API AMS", "g") });
      case "/oauth/shopee/start": {
        if (!amsReady(env)) return redirect("/ams", "Chưa đặt SHOPEE_OP_PARTNER_ID / SHOPEE_OP_PARTNER_KEY trên Cloudflare.");
        if (!allow(`os:${ip}`, 10, 60, now)) return tooMany(60);
        return new Response(null, { status: 302, headers: { location: await authStartUrl(env, url.origin, now) } });
      }
      case "/logs": return page(env, path, await logsPage(env, qp("f", 3) === "err"), o);
    }
  }

  if (path === "/run/radar") {
    if (!(await cooledDown(env, "radar", now))) return redirect("/", "Vừa chạy quét xong, chờ 1 phút rồi bấm lại.");
    const r = await runRadar(env);
    const a = await autoPipeline(env);
    return redirect(back(req, "/"), a === "Tự tạo bài đang tắt" ? r : `${r}. ${a}`);
  }
  if (path === "/run/auto" || path === "/auto/draft") {
    if (!(await cooledDown(env, "auto", now - 50))) return redirect(back(req, "/"), "Vừa tạo bài xong, chờ vài giây rồi bấm lại.");
    // Bấm tay luôn tạo bài (kể cả khi tự động đang tắt) và để ở dạng nháp cho anh duyệt.
    const n = clampInt((await getSettings(env)).auto_draft, 0, 20, 0);
    const count = path === "/auto/draft" ? 5 : n > 0 ? n : 3;
    const msg = await autoPipeline(env, { count, schedule: false, manual: true }, now);
    return redirect("/posts?s=draft", msg);
  }
  if (path === "/campaigns/plan") {
    if (!(await cooledDown(env, "plan", now - 30))) return redirect("/campaigns", "Vừa lên plan xong, chờ 30 giây rồi bấm lại.");
    const kws = f("keywords").split(/[,\n]/).map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 8);
    const r = await buildPlan(env, f("key").slice(0, 10), { count: clampInt(f("count"), 1, 12, 6), keywords: kws, saveKeywords: f("save") === "1" }, now);
    return redirect(r.planId ? `/campaigns#plan${r.planId}` : "/campaigns", r.message);
  }
  const pm = path.match(PLAN);
  if (pm) {
    const id = Number(pm[1]);
    if (pm[2] === "cancel") return redirect("/campaigns", await cancelPlan(env, id));
    if (pm[2] === "ai") {
      if (!(await cooledDown(env, "ai", now - 50))) return redirect(`/campaigns#plan${id}`, "Chờ vài giây rồi bấm lại.");
      return redirect(`/campaigns#plan${id}`, await aiPlan(env, id));
    }
    const plats = [...new Set(form.getAll("platform").map((x) => String(x).slice(0, 40)))];
    return redirect(`/campaigns#plan${id}`, await queuePlan(env, id, plats, now));
  }
  if (path === "/ai/test") {
    if (!(await cooledDown(env, "ai", now - 50))) return redirect("/settings#thu-ai", "Chờ vài giây rồi bấm lại.");
    const s = await getSettings(env);
    const sample = { item_id: "0", product_name: "Bình giữ nhiệt inox 500ml", product_link: null, offer_link: null, price_min: 159000, discount_rate: 20, rating: 4.9, sales: 3200 };
    const prompt = buildPrompt(sample, "fb", { campaign: "Sale lương về", phase: "peak" }, s.ai_style ?? "");
    const which = f("which") === "both" ? (["openai", "dify"] as const) : ([aiProvider(s) === "off" ? "openai" : aiProvider(s)] as const);
    const lines: string[] = [];
    for (const p of which) {
      const t0 = Date.now();
      const label = AI_LABEL[p];
      try {
        const out = await aiWrite(env, { ...s, ai_provider: p }, prompt);
        const sec = ((Date.now() - t0) / 1000).toFixed(1);
        await logRun(env, "ai", true, `Thử AI · ${label} · ${sec} giây · ${out.length} ký tự\n${out}`);
        lines.push(`${label} được (${sec} giây)`);
      } catch (e) {
        await logRun(env, "ai", false, `Thử AI · ${label} · lỗi: ${(e as Error).message}`);
        lines.push(`${label} chưa chạy: ${(e as Error).message}`);
      }
    }
    return redirect("/settings#thu-ai", `${lines.join(". ")}. Bài mẫu xem ngay bên dưới.`);
  }
  if (path === "/offers/add") {
    const msg = await addManualOffer(env, { url: f("url"), name: f("name"), price: f("price"), rate: f("rate"), keyword: f("keyword") }, now);
    return redirect("/offers?sort=new", msg);
  }
  if (path === "/offers/clear-mock") {
    const o = await env.DB.prepare("UPDATE offers SET status='hidden' WHERE status='new' AND product_name LIKE '[Dữ liệu giả]%'").run();
    const p = await env.DB.prepare("UPDATE posts SET status='removed' WHERE status IN ('draft','approved') AND short_link LIKE 'https://s.shopee.vn/MOCK-%'").run();
    await env.DB.prepare("UPDATE schedules SET status='cancelled', last_error='Bài dữ liệu giả' WHERE status='pending' AND post_id IN (SELECT id FROM posts WHERE status='removed' AND short_link LIKE 'https://s.shopee.vn/MOCK-%')").run();
    return redirect("/offers", `Đã ẩn ${o.meta.changes} sản phẩm giả và bỏ ${p.meta.changes} bài nháp có link giả`);
  }
  if (path === "/report/import") {
    const file = form.get("file") as unknown as File | string | null;
    if (!file || typeof file === "string") return redirect("/report", "Chưa chọn file");
    if (file.size > IMPORT_MAX) return redirect("/report", "File lớn hơn 5 MB, chọn khoảng ngày ngắn hơn rồi Export lại");
    if (/\.xlsx?$/i.test(file.name)) return redirect("/report", "File Excel chưa đọc được: mở file, lưu thành CSV rồi nhập lại");
    const msg = await importConversions(env, await file.text(), now);
    await logRun(env, "track", msg.startsWith("Đã nhập"), `Nhập file ${file.name.slice(0, 80)}: ${msg}`);
    return redirect("/report", msg);
  }
  const lm = path.match(LINK);
  if (lm) return redirect(`/posts#p${lm[1]}`, await setPostLink(env, Number(lm[1]), f("aff_link")));
  if (path === "/aff/check") {
    if (!(await cooledDown(env, "aff", now))) return redirect("/report", "Vừa kiểm tra xong, chờ 1 phút rồi bấm lại.");
    if (!env.SHOPEE_APP_ID || !env.SHOPEE_SECRET) return redirect("/report", "Chưa đặt SHOPEE_APP_ID / SHOPEE_SECRET trên Cloudflare.");
    const shop = amsReady(env) ? await connectedShop(env) : null;
    const results = await runAffCheck(env, shop ? String(shop.shop_id) : undefined, now);
    await setSetting(env, "aff_last_check", JSON.stringify({ at: now, results }).slice(0, 50_000));
    const bad = results.filter((r) => !r.ok);
    await logRun(env, "aff", bad.length === 0, `Kiểm tra Affiliate Open API: ${results.length - bad.length} được, ${bad.length} lỗi${bad.length ? `. ${bad.map((r) => `${r.api}: ${r.code ?? ""} ${r.message}`).join("; ")}` : ""}`.slice(0, 900));
    return redirect("/report", `Affiliate Open API: ${results.length - bad.length} được, ${bad.length} lỗi.`);
  }
  if (path === "/run/opalina") {
    if (!(await cooledDown(env, "radar", now))) return redirect("/offers", "Vừa quét xong, chờ 1 phút rồi bấm lại.");
    if (isMock(env)) return redirect("/offers", "Đang ở chế độ giả (MOCK=1 hoặc chưa có khoá affiliate), chưa quét shop thật được.");
    const shop = amsReady(env) ? await connectedShop(env) : null;
    if (!shop) return redirect("/offers", "Chưa có shop Opalina nối qua trang Shopee AMS.");
    return redirect("/offers?q=Opalina", await runShopScan(env, String(shop.shop_id)));
  }
  if (path === "/ams/check") {
    if (!(await cooledDown(env, "ams", now))) return redirect("/ams", "Vừa kiểm tra xong, chờ 1 phút rồi bấm lại.");
    if (!amsReady(env)) return redirect("/ams", "Chưa đặt SHOPEE_OP_PARTNER_ID / SHOPEE_OP_PARTNER_KEY trên Cloudflare.");
    const shop = await connectedShop(env);
    if (!shop) return redirect("/ams", "Shop chưa cấp quyền cho app AMS.");
    const results = await runAmsCheck(env, shop.shop_id, fetch, now);
    await setSetting(env, "ams_last_check", JSON.stringify({ at: now, shopId: shop.shop_id, results }).slice(0, 200_000));
    const bad = results.filter((r) => !r.ok);
    const okN = results.filter((r) => r.ok && !r.skipped).length;
    await logRun(env, "ams", bad.length === 0, `Kiểm tra ${results.length} API AMS: ${okN} được, ${bad.length} lỗi${bad.length ? `. ${bad.map((r) => `${r.api}: ${r.code}`).join("; ")}` : ""}`);
    return redirect("/ams", `Đã gọi ${results.length} API đọc: ${okN} được, ${bad.length} lỗi.`);
  }
  if (path === "/ams/code") {
    if (!amsReady(env)) return redirect("/ams", "Chưa đặt SHOPEE_OP_PARTNER_ID / SHOPEE_OP_PARTNER_KEY trên Cloudflare.");
    const cbk = parseCallback(f("url"));
    if (!cbk) return redirect("/ams", "Không thấy code và shop_id trong địa chỉ vừa dán.");
    if (!(await takeAmsState(env, cbk.state, now))) return redirect("/ams", "Địa chỉ đã quá 10 phút hoặc không phải từ nút Cấp quyền của trang này. Bấm cấp quyền lại.");
    return redirect("/ams", await connectShop(env, cbk.code, cbk.shopId, now));
  }
  if (path === "/ams/forget") return redirect("/ams", await forgetShop(env, Number(f("shop_id")) || 0));
  if (path === "/run/track") {
    if (!(await cooledDown(env, "track", now))) return redirect("/report", "Vừa kéo báo cáo xong, chờ 1 phút rồi bấm lại.");
    return redirect(back(req, "/report"), await runTrack(env));
  }
  if (path === "/posts/new") {
    const r = await createDraft(env, f("item_id").slice(0, 40), f("channel").slice(0, 20));
    return redirect(r.ok ? "/posts?s=draft" : "/offers", r.message);
  }
  if (path === "/offers/hide") {
    await env.DB.prepare("UPDATE offers SET status='hidden' WHERE item_id=?").bind(f("item_id").slice(0, 40)).run();
    return redirect(back(req, "/offers"), "Đã ẩn sản phẩm");
  }
  const qm = path.match(QUEUE);
  if (qm) return redirect(...(await queueAction(env, Number(qm[1]), form, now)));
  const ac = path.match(ACC);
  if (ac) return redirect("/social", ac[2] === "toggle" ? await toggleAccount(env, Number(ac[1])) : await removeAccount(env, Number(ac[1])));
  const sm = path.match(SCHED);
  if (sm) return redirect("/schedule", sm[2] === "retry" ? await retrySchedule(env, Number(sm[1]), now) : await cancelSchedule(env, Number(sm[1])));
  if (path === "/schedule/run") {
    if (!(await cooledDown(env, "publish", now))) return redirect(back(req, "/schedule"), "Vừa chạy lịch xong, chờ 1 phút rồi bấm lại.");
    return redirect(back(req, "/schedule"), await publishDue(env, now));
  }
  if (path === "/social/check") {
    if (!(await cooledDown(env, "check", now))) return redirect("/social", "Vừa kiểm tra xong, chờ 1 phút rồi bấm lại.");
    const parts: string[] = [];
    // Chỉ kiểm tra nơi đang dùng: Page đã đăng nhập, còn khoá Facebook đặt tay chỉ khi chưa có Page nào.
    for (const t of await targets(env)) {
      const m = t.key.match(/^fbp:(\d+)$/);
      parts.push(`${t.label}: ${m ? await checkPage(env, Number(m[1])) : await checkConnection(env, t.key)}`);
    }
    const msg = parts.join(" · ") || "Chưa có nơi đăng nào để kiểm tra";
    await logRun(env, "check", true, msg);
    return redirect("/social", msg);
  }
  if (path === "/settings") {
    for (const [k, v] of parseSettings(form)) await setSetting(env, k, v);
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
    // Quét xong thì tự tạo bài (nếu đã bật trong Cài đặt). Lỗi quét không chặn bước tạo bài.
    else ctx.waitUntil(runRadar(env).catch(() => "").then(() => autoPipeline(env)).then(() => autoCampaign(env)).catch(() => ""));
  },
} satisfies ExportedHandler<Env>;
