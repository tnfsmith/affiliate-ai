import { runRadar } from "./radar.ts";
import { runTrack } from "./track.ts";
import { createDraft } from "./writer.ts";
import { sha256Hex } from "./shopee.ts";
import { SETTING_LABELS, dashboard, loginPage, logsPage, offersPage, page, postsPage, reportPage, settingsPage } from "./ui.ts";
import { cleanSub, nowSec, setSetting } from "./settings.ts";
import type { Env } from "./types.ts";

const COOKIE = "opl_aff";

async function sessionValue(env: Env) {
  return sha256Hex(`opl-aff-session:${env.ADMIN_TOKEN}`);
}

async function authed(req: Request, env: Env) {
  if (!env.ADMIN_TOKEN) return false;
  const c = req.headers.get("cookie") ?? "";
  const m = c.match(new RegExp(`${COOKIE}=([a-f0-9]{64})`));
  return !!m && m[1] === (await sessionValue(env));
}

const redirect = (to: string, flash = "", extra: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { location: flash ? `${to}?m=${encodeURIComponent(flash)}` : to, ...extra } });

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const flash = url.searchParams.get("m") ?? "";

    if (path === "/health") return new Response("ok");
    if (path === "/login" && req.method === "POST") {
      if (!env.ADMIN_TOKEN) return loginPage("Chưa đặt ADMIN_TOKEN cho Worker.");
      const token = String((await req.formData()).get("token") ?? "");
      if ((await sha256Hex(token)) !== (await sha256Hex(env.ADMIN_TOKEN))) return loginPage("Sai mã đăng nhập.");
      const secure = url.protocol === "https:" ? "; Secure" : "";
      return redirect("/", "", { "set-cookie": `${COOKIE}=${await sessionValue(env)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure}` });
    }
    if (!(await authed(req, env))) return loginPage(env.ADMIN_TOKEN ? "" : "Chưa đặt ADMIN_TOKEN cho Worker.");
    if (path === "/logout") return redirect("/", "", { "set-cookie": `${COOKIE}=; Max-Age=0; Path=/` });

    if (req.method === "GET") {
      switch (path) {
        case "/": return page(env, path, "Tổng quan", await dashboard(env), flash);
        case "/offers": return page(env, path, "Sản phẩm", await offersPage(env, url.searchParams.get("q") ?? ""), flash);
        case "/posts": return page(env, path, "Bài chờ duyệt", await postsPage(env), flash);
        case "/report": return page(env, path, "Đơn & hoa hồng", await reportPage(env), flash);
        case "/settings": return page(env, path, "Cài đặt", await settingsPage(env), flash);
        case "/logs": return page(env, path, "Nhật ký", await logsPage(env), flash);
      }
      return new Response("Không tìm thấy", { status: 404 });
    }

    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    // Chặn gửi form từ trang khác (bổ sung cho cookie SameSite=Strict).
    const origin = req.headers.get("origin");
    if (origin && origin !== url.origin) return new Response("Forbidden", { status: 403 });
    const form = req.headers.get("content-type")?.includes("form") ? await req.formData() : new FormData();
    const f = (k: string) => String(form.get(k) ?? "").trim();

    if (path === "/run/radar") return redirect("/", await runRadar(env));
    if (path === "/run/track") return redirect("/report", await runTrack(env));
    if (path === "/posts/new") {
      const r = await createDraft(env, f("item_id"), f("channel"));
      return redirect(r.ok ? "/posts" : "/offers", r.message);
    }
    if (path === "/offers/hide") {
      await env.DB.prepare("UPDATE offers SET status='hidden' WHERE item_id=?").bind(f("item_id")).run();
      return redirect("/offers", "Đã ẩn sản phẩm");
    }
    const m = path.match(/^\/posts\/(\d+)\/save$/);
    if (m) {
      const status = ["draft", "approved", "posted", "removed"].includes(f("status")) ? f("status") : "draft";
      await env.DB.prepare("UPDATE posts SET body=?, status=?, posted_at=CASE WHEN ?='posted' THEN ? ELSE posted_at END WHERE id=?")
        .bind(f("body"), status, status, nowSec(), Number(m[1])).run();
      return redirect("/posts", `Đã lưu bài #${m[1]}`);
    }
    if (path === "/settings") {
      for (const [k] of SETTING_LABELS) {
        let v = f(k);
        if (k === "niche") v = cleanSub(v);
        if (k === "channels") v = v.split(",").map(cleanSub).filter(Boolean).join(",");
        await setSetting(env, k, v);
      }
      return redirect("/settings", "Đã lưu cài đặt");
    }
    return new Response("Không tìm thấy", { status: 404 });
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (event.cron === "30 16 * * *") ctx.waitUntil(runTrack(env));
    else ctx.waitUntil(runRadar(env));
  },
} satisfies ExportedHandler<Env>;
