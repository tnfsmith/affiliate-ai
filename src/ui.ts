// Giao diện quản lý (HTML render phía server, không cần build front-end).
import { vnd } from "./writer.ts";
import { getSettings, isMock, vnDate } from "./settings.ts";
import { csp, nonce } from "./security.ts";
import { PLATFORMS, configured, ensureScheduleTable, labelMap, missingKeys, shareLinks, targets } from "./social.ts";
import { OAUTH_NAMES, type OAuthPlatform, listAccounts, oauthKeys, oauthReady, redirectUri } from "./oauth.ts";
import { SECRET_KEYS, isUnset } from "./keys.ts";
import type { Env } from "./types.ts";

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const NAV: [string, string][] = [
  ["/", "Tổng quan"], ["/offers", "Sản phẩm"], ["/posts", "Bài chờ duyệt"], ["/schedule", "Lịch đăng"], ["/social", "Mạng XH"],
  ["/report", "Đơn & hoa hồng"], ["/settings", "Cài đặt"], ["/logs", "Nhật ký"],
];

// Bảng màu: sáng mặc định, tối theo máy hoặc theo nút bấm (lưu trong trình duyệt).
const LIGHT = "--bg:#f5f6f8;--fg:#1d2129;--mut:#667085;--card:#fff;--line:#e4e7ec;--soft:#fdeee9;--acc:#ee4d2d;--acc2:#d93d1d;--ok:#e7f6ec;--okf:#17663a;--warn:#fff6e5;--warnl:#f3c46b;color-scheme:light";
const DARK = "--bg:#0f1115;--fg:#e6e8ec;--mut:#98a2b3;--card:#171a21;--line:#2a2f3a;--soft:#33201b;--acc:#ff6a45;--acc2:#ff8566;--ok:#12301f;--okf:#7ddc9f;--warn:#2e2412;--warnl:#7a5a1c;color-scheme:dark";

const CSS = `:root{${LIGHT}}@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}:root[data-theme=dark]{${DARK}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;background:var(--bg);color:var(--fg)}
a{color:var(--acc)}h1{font-size:20px;margin:0 0 14px}
header{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line)}
.bar{max-width:1120px;margin:auto;display:flex;align-items:center;gap:10px;padding:8px 16px}
.brand{font-weight:700;color:var(--acc);white-space:nowrap;text-decoration:none}
nav{display:flex;gap:2px;overflow-x:auto;flex:1;scrollbar-width:none}nav::-webkit-scrollbar{display:none}
nav a{color:var(--mut);text-decoration:none;padding:6px 10px;border-radius:8px;white-space:nowrap}
nav a:hover{background:var(--bg);color:var(--fg)}nav a.on{color:var(--acc);background:var(--soft);font-weight:600}
main{max-width:1120px;margin:auto;padding:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-bottom:14px}
.kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:14px}
.kpi div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.kpi b{display:block;font-size:22px;margin-top:2px}
.tw{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{border-collapse:collapse;width:100%;min-width:560px}
th,td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;font-size:14px}
th{color:var(--mut);font-weight:600;font-size:13px}tr:last-child td{border-bottom:0}
small{color:var(--mut)}
button{font:inherit;background:var(--acc);color:#fff;border:0;border-radius:8px;padding:6px 12px;min-height:34px;cursor:pointer}
button:hover{background:var(--acc2)}button.g{background:transparent;color:var(--fg);border:1px solid var(--line)}button.g:hover{background:var(--bg)}
input,textarea{font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px;width:100%}
textarea{min-height:120px;resize:vertical}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
form{margin:0}form.inline{display:inline-block;margin:0 4px 4px 0}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.row input{flex:1;min-width:160px;width:auto}
.warn{background:var(--warn);border:1px solid var(--warnl);border-radius:10px;padding:10px 14px;margin-bottom:14px}
.flash{background:var(--ok);color:var(--okf);border-radius:10px;padding:10px 14px;margin-bottom:14px}
.err{color:#d92d20}label{display:block;margin-bottom:12px}
.lg{max-width:380px;margin:12vh auto;padding:0 16px}
.sh{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.sh a{font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:999px;text-decoration:none;color:var(--fg)}.sh a:hover{background:var(--bg)}
select{font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 8px;min-height:34px}
.row input[type=datetime-local]{flex:0 1 220px;min-width:0}
.btn{display:inline-block;background:var(--acc);color:#fff;border-radius:8px;padding:6px 12px;text-decoration:none;margin-bottom:8px}.btn:hover{background:var(--acc2)}
details{margin-top:8px}code{font-size:13px;word-break:break-all}
.tag{display:inline-block;font-size:12px;padding:1px 8px;border-radius:999px;background:var(--soft);color:var(--acc)}
@media(max-width:680px){.bar{flex-wrap:wrap}nav{order:3;flex-basis:100%}main{padding:12px}.card{padding:12px}}
@media(prefers-reduced-motion:no-preference){button,nav a{transition:background .15s}}`;

// Script nhỏ (có nonce) để nhớ lựa chọn sáng/tối trước khi vẽ trang, tránh chớp màu.
const themeJs = (n: string) => `<script nonce="${n}">(()=>{const d=document.documentElement,k="opl-theme",m=matchMedia("(prefers-color-scheme: dark)");try{const t=localStorage.getItem(k);if(t)d.dataset.theme=t}catch(e){}const cur=()=>d.dataset.theme||(m.matches?"dark":"light");addEventListener("DOMContentLoaded",()=>{const b=document.getElementById("tg");if(!b)return;const lab=()=>{const x=cur()==="dark";b.textContent=x?"\u2600":"\u263E";b.setAttribute("aria-label",x?"Chuyển sang nền sáng":"Chuyển sang nền tối")};lab();b.onclick=()=>{d.dataset.theme=cur()==="dark"?"light":"dark";try{localStorage.setItem(k,d.dataset.theme)}catch(e){}lab()}})})()</script>`;

const head = (title: string, n: string) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex,nofollow"><link rel="icon" href="data:,">
<title>${esc(title)} · Opalina Affiliate</title><style>${CSS}</style>${themeJs(n)}</head>`;

function html(markup: string, n: string, status = 200) {
  return new Response(markup, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": csp(n) },
  });
}

export function page(env: Env, path: string, title: string, body: string, flash = "", warn = "") {
  const n = nonce();
  const banner = isMock(env)
    ? `<div class="warn">Đang chạy với dữ liệu giả (MOCK). Khi Shopee cấp quyền Affiliate Open API, đặt SHOPEE_APP_ID, SHOPEE_SECRET và MOCK="0".</div>`
    : "";
  return html(`${head(title, n)}<body><header><div class="bar"><a class="brand" href="/">Opalina Affiliate</a>
<nav>${NAV.map(([h, t]) => `<a href="${h}"${h === path ? ' class="on" aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
<button id="tg" class="g" type="button" aria-label="Đổi nền sáng/tối">\u263E</button>
<form method="post" action="/logout"><button class="g">Thoát</button></form></div></header>
<main><h1>${esc(title)}</h1>${banner}${warn ? `<div class="warn">${esc(warn)}</div>` : ""}${flash ? `<div class="flash" role="status">${esc(flash)}</div>` : ""}${body}</main></body></html>`, n);
}

export function loginPage(msg = "", status = 200) {
  const n = nonce();
  return html(`${head("Đăng nhập", n)}<body><main class="lg"><div class="card">
<div class="row" style="justify-content:space-between"><h1>Opalina Affiliate</h1><button id="tg" class="g" type="button" aria-label="Đổi nền sáng/tối">\u263E</button></div>
${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : ""}
<form method="post" action="/login"><label>Mã quản trị<input type="password" name="token" autocomplete="current-password" required autofocus></label>
<button style="width:100%">Vào</button></form></div></main></body></html>`, n, status);
}

export async function dashboard(env: Env) {
  const q = (sql: string) => env.DB.prepare(sql).first<any>();
  const offers = await q("SELECT COUNT(*) n FROM offers WHERE status='new'");
  const drafts = await q("SELECT COUNT(*) n FROM posts WHERE status IN ('draft','approved')");
  const posted = await q("SELECT COUNT(*) n FROM posts WHERE status='posted'");
  const comm = await q("SELECT COALESCE(SUM(item_commission),0) c, COUNT(DISTINCT order_id) o FROM conversions WHERE purchase_time > strftime('%s','now')-30*86400");
  await ensureScheduleTable(env);
  const sched = await q("SELECT COUNT(*) n FROM schedules WHERE status='pending'");
  const { results: runs } = await env.DB.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 5").all<any>();
  return `<div class="kpi"><div><small>Sản phẩm đang theo dõi</small><b>${offers.n}</b></div>
<div><small>Bài chờ đăng</small><b>${drafts.n}</b></div><div><small>Lịch sắp đăng</small><b>${sched.n}</b></div><div><small>Bài đã đăng</small><b>${posted.n}</b></div>
<div><small>Đơn 30 ngày</small><b>${comm.o}</b></div><div><small>Hoa hồng ước tính 30 ngày</small><b>${vnd(comm.c)}</b></div></div>
<div class="card"><div class="row"><form method="post" action="/run/radar"><button>Chạy quét ngay</button></form>
<form method="post" action="/run/track"><button class="g">Kéo báo cáo đơn</button></form></div>
<p><small>Tự động: quét sản phẩm mỗi 2 giờ, đăng bài theo lịch mỗi 15 phút, kéo báo cáo lúc 23:30 hằng ngày.</small></p></div>
<div class="card"><b>Lần chạy gần nhất</b>${runsTable(runs ?? [])}</div>`;
}

const runsTable = (rows: any[]) => `<div class="tw"><table><tr><th>Lúc</th><th>Việc</th><th>Kết quả</th></tr>${rows.map((r) =>
  `<tr><td>${esc(vnDate(r.started_at))}</td><td>${esc(r.job)}</td><td>${r.ok ? "" : "❌ "}${esc(r.message)}</td></tr>`).join("")}</table></div>`;

export async function offersPage(env: Env, kw = "") {
  const s = await getSettings(env);
  const channels = (s.channels ?? "fb").split(",").map((c) => c.trim()).filter(Boolean);
  const stmt = kw
    ? env.DB.prepare("SELECT * FROM offers WHERE status='new' AND (product_name LIKE ? OR keyword LIKE ?) ORDER BY score DESC LIMIT 100").bind(`%${kw}%`, `%${kw}%`)
    : env.DB.prepare("SELECT * FROM offers WHERE status='new' ORDER BY score DESC LIMIT 100");
  const { results } = await stmt.all<any>();
  return `<form class="card row" role="search"><input name="q" value="${esc(kw)}" placeholder="Lọc theo tên/từ khoá" aria-label="Lọc sản phẩm"><button>Lọc</button></form>
<div class="card tw"><table><tr><th>Sản phẩm</th><th>Giá</th><th>Hoa hồng</th><th>Bán/Đánh giá</th><th>Tạo bài</th></tr>${(results ?? []).map((o) => `<tr>
<td>${o.product_link ? `<a href="${esc(o.product_link)}" target="_blank" rel="noopener">${esc(o.product_name)}</a>` : esc(o.product_name)}<br><small>${esc(o.shop_name)} · ${esc(o.keyword)}</small></td>
<td>${vnd(o.price_min)}${o.discount_rate ? `<br><small>-${o.discount_rate}%</small>` : ""}</td>
<td>${(o.commission_rate * 100).toFixed(1)}% ≈ ${vnd(o.est_commission)}${o.seller_rate > 0 ? "<br><small>có Xtra của shop</small>" : ""}</td>
<td>${Number(o.sales).toLocaleString("vi-VN")} · ${o.rating}★</td>
<td>${channels.map((c) => `<form method="post" action="/posts/new" class="inline"><input type="hidden" name="item_id" value="${esc(o.item_id)}"><input type="hidden" name="channel" value="${esc(c)}"><button>${esc(c)}</button></form>`).join(" ")}
<form method="post" action="/offers/hide" class="inline"><input type="hidden" name="item_id" value="${esc(o.item_id)}"><button class="g">Ẩn</button></form></td></tr>`).join("")}</table></div>`;
}

export async function postsPage(env: Env) {
  await ensureScheduleTable(env);
  const { results } = await env.DB.prepare(
    `SELECT p.*, o.product_name,
       (SELECT GROUP_CONCAT(platform || ':' || status, ',') FROM schedules s WHERE s.post_id=p.id AND s.status IN ('pending','running','done','dry','failed')) sched
     FROM posts p LEFT JOIN offers o ON o.item_id=p.item_id
     WHERE p.status IN ('draft','approved','posted') ORDER BY CASE p.status WHEN 'draft' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, p.id DESC LIMIT 100`,
  ).all<any>();
  if (!results?.length) return `<div class="card">Chưa có bài. Vào <a href="/offers">Sản phẩm</a> và bấm tên kênh để tạo bài nháp.</div>`;
  const plats = await targets(env);
  return results.map((p) => {
    const share = shareLinks(p.body ?? "", p.short_link ?? "").map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>`).join("");
    const opts = plats.map((t) => `<option value="${esc(t.key)}"${t.key === p.channel ? " selected" : ""}>${esc(t.label)}${t.ready ? "" : " (chưa có khoá)"}</option>`).join("");
    const sched = p.status === "approved" || p.status === "posted" ? `<form method="post" action="/posts/${p.id}/schedule" class="row" style="margin-top:8px">
<select name="platform" aria-label="Nền tảng">${opts}</select><input type="datetime-local" name="when" aria-label="Giờ đăng (giờ Việt Nam)">
<button>Lên lịch</button><button class="g" formaction="/posts/${p.id}/publish">Đăng ngay</button></form>
<small>Để trống giờ thì tự xếp vào khung giờ trống gần nhất.</small>` : "";
    const tags = p.sched ? String(p.sched).split(",").map((x: string) => `<span class="tag">${esc(x)}</span>`).join(" ") : "";
    return `<div class="card"><b>#${p.id} · ${esc(p.channel)} · ${esc(p.status)}</b> ${tags} <small>${esc(p.product_name)} · giá kiểm tra ${esc(vnDate(p.checked_at))}</small>
<form method="post" action="/posts/${p.id}/save"><textarea name="body">${esc(p.body)}</textarea>
<small>Link: ${esc(p.short_link)} · sub-ID: ${esc(p.sub_ids)}</small><p class="row">
<button name="status" value="${p.status}">Lưu</button>
${p.status === "draft" ? `<button name="status" value="approved">Duyệt</button>` : ""}
${p.status !== "posted" ? `<button name="status" value="posted">Đã đăng</button>` : ""}
<button name="status" value="removed" class="g">Xoá</button></p></form>
<div class="sh" aria-label="Chia sẻ thủ công"><small>Chia sẻ tay:</small>${share}</div>${sched}</div>`;
  }).join("");
}

export async function schedulePage(env: Env) {
  await ensureScheduleTable(env);
  const s = await getSettings(env);
  const q = (sql: string) => env.DB.prepare(sql).all<any>();
  const { results: up } = await q(`SELECT s.*, p.body FROM schedules s LEFT JOIN posts p ON p.id=s.post_id WHERE s.status IN ('pending','running') ORDER BY s.run_at LIMIT 100`);
  const { results: past } = await q(`SELECT s.* FROM schedules s WHERE s.status NOT IN ('pending','running') ORDER BY COALESCE(s.done_at, s.run_at) DESC LIMIT 50`);
  const names = await labelMap(env);
  const st = (await targets(env)).map((t) => `<tr><td>${esc(t.label)}</td><td>${t.ready ? "Sẵn sàng" : `<small>Thiếu ${esc(missingKeys[t.key] ?? "khoá")}</small>`}</td></tr>`).join("");
  const dry = env.DRY_RUN !== "0" ? `<div class="warn">Đang ở chế độ thử (DRY_RUN=1): lịch vẫn chạy nhưng không đăng thật. Khi đã kiểm tra kết nối ổn, đổi biến DRY_RUN thành "0".</div>` : "";
  return `${dry}<div class="card"><div class="row" style="justify-content:space-between"><b>Kết nối mạng xã hội</b>
<div class="row"><form method="post" action="/social/check"><button class="g">Kiểm tra kết nối</button></form>
<form method="post" action="/schedule/run"><button>Chạy lịch đến giờ</button></form></div></div>
<div class="tw"><table style="min-width:0">${st}</table></div>
<small>Đăng nhập Facebook để chọn Page ở trang <a href="/social">Mạng XH</a>.</small><br>
<small>Khung giờ đăng: ${esc(s.post_slots || "09:00,20:00")} · tối đa ${esc(s.max_per_day || "6")} bài/ngày mỗi nền tảng (sửa ở <a href="/settings">Cài đặt</a>).</small></div>
<div class="card"><b>Sắp đăng</b><div class="tw"><table><tr><th>Lúc (giờ VN)</th><th>Nền tảng</th><th>Bài</th><th>Ghi chú</th><th></th></tr>${(up ?? []).map((r) =>
  `<tr><td>${esc(vnDate(r.run_at))}</td><td>${esc(names[r.platform] ?? r.platform)}</td><td>#${r.post_id} <small>${esc(String(r.body ?? "").slice(0, 60))}</small></td><td><small>${esc(r.last_error ?? "")}</small></td>
<td>${r.status === "pending" ? `<form method="post" action="/schedule/${r.id}/cancel"><button class="g">Huỷ</button></form>` : "đang đăng"}</td></tr>`).join("") || `<tr><td colspan="5"><small>Chưa có lịch. Duyệt bài ở <a href="/posts">Bài chờ duyệt</a> rồi bấm Lên lịch.</small></td></tr>`}</table></div></div>
<div class="card"><b>Đã chạy</b><div class="tw"><table><tr><th>Lúc</th><th>Nền tảng</th><th>Bài</th><th>Kết quả</th></tr>${(past ?? []).map((r) =>
  `<tr><td>${esc(vnDate(r.done_at ?? r.run_at))}</td><td>${esc(names[r.platform] ?? r.platform)}</td><td>#${r.post_id}</td><td>${r.status === "done" ? "✅ " : r.status === "failed" ? "❌ " : ""}${esc(r.status)}${r.external_url ? ` · <a href="${esc(r.external_url)}" target="_blank" rel="noopener noreferrer">xem bài</a>` : ""}<br><small>${esc(r.last_error ?? "")}</small></td></tr>`).join("")}</table></div></div>`;
}

export async function reportPage(env: Env, days = 30) {
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const by = async (col: string) => (await env.DB.prepare(
    `SELECT ${col} k, COUNT(DISTINCT order_id) o, SUM(actual_amount) gmv, SUM(item_commission) c FROM conversions
     WHERE purchase_time > ? GROUP BY ${col} ORDER BY c DESC LIMIT 30`).bind(since).all<any>()).results ?? [];
  const tbl = (title: string, rows: any[]) => `<div class="card"><b>${title}</b><div class="tw"><table><tr><th></th><th>Đơn</th><th>Doanh số</th><th>Hoa hồng</th></tr>${rows.map((r) =>
    `<tr><td>${esc(r.k || "(trống)")}</td><td>${r.o}</td><td>${vnd(r.gmv ?? 0)}</td><td>${vnd(r.c ?? 0)}</td></tr>`).join("")}</table></div></div>`;
  const { results: recent } = await env.DB.prepare("SELECT * FROM conversions ORDER BY purchase_time DESC LIMIT 50").all<any>();
  return `<p><small>${days} ngày gần nhất. Hoa hồng là số Shopee báo, chưa trừ thuế và đơn huỷ.</small></p>
${tbl("Theo kênh (sub1)", await by("sub1"))}${tbl("Theo ngách (sub2)", await by("sub2"))}${tbl("Theo bài (sub3)", await by("sub3"))}
<div class="card"><b>Đơn gần đây</b><div class="tw"><table><tr><th>Lúc</th><th>Sản phẩm</th><th>Trạng thái</th><th>Hoa hồng</th><th>sub-ID</th></tr>${(recent ?? []).map((r) =>
  `<tr><td>${esc(vnDate(r.purchase_time))}</td><td>${esc(r.item_name)}</td><td>${esc(r.order_status)}</td><td>${vnd(r.item_commission)}</td><td><small>${esc(r.utm_content)}</small></td></tr>`).join("")}</table></div></div>`;
}

export const SETTING_LABELS: [string, string][] = [
  ["keywords", "Từ khoá quét (cách nhau dấu phẩy)"], ["niche", "Mã ngách (sub2, chỉ chữ và số)"],
  ["channels", "Kênh (sub1): fb, th, web, zl, tt, sv"], ["min_rating", "Đánh giá tối thiểu"],
  ["min_sales", "Lượt bán tối thiểu"], ["per_run", "Số sản phẩm mỗi lần quét mỗi từ khoá (tối đa 50)"],
  ["xtra_only", "Chỉ lấy sản phẩm có hoa hồng Xtra (1 = có)"], ["use_llm", "Dùng AI viết bài (1 = có, cần LLM_*)"],
  ["post_slots", "Khung giờ đăng tự động, giờ VN (vd 09:00,12:30,20:00)"], ["max_per_day", "Số bài tối đa mỗi ngày cho mỗi nền tảng"],
];

export async function settingsPage(env: Env) {
  const s = await getSettings(env);
  return `<form method="post" action="/settings" class="card">${SETTING_LABELS.map(([k, label]) =>
    `<label>${esc(label)}<input name="${k}" value="${esc(s[k])}"></label>`).join("")}
<button>Lưu cài đặt</button></form>
${await keysCard(env)}`;
}

export async function logsPage(env: Env) {
  const { results } = await env.DB.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 100").all<any>();
  return `<div class="card">${runsTable(results ?? [])}</div>`;
}

/** Bảng tên khoá trên Cloudflare: chỉ cho biết đã đặt hay chưa, không bao giờ hiện giá trị. */
export async function keysCard(env: Env) {
  const raw = env as unknown as Record<string, unknown>;
  const hasPages = (await listAccounts(env, "fb")).length > 0;
  const manualFb = (k: string) => hasPages && (k === "FB_PAGE_ID" || k === "FB_PAGE_TOKEN");
  const rows = SECRET_KEYS.map(([k, d]) => `<tr><td><code>${k}</code></td><td>${!isUnset(raw[k]) ? "Đã đặt" : manualFb(k) ? "<small>Không cần, đã đăng nhập Page</small>" : `<small>Chưa đặt</small>`}</td><td><small>${esc(d)}</small></td></tr>`).join("");
  return `<div class="card"><b>Khoá trên Cloudflare</b><div class="tw"><table><tr><th>Tên</th><th>Trạng thái</th><th>Dùng để</th></tr>
<tr><td><code>ADMIN_TOKEN</code></td><td>${isUnset(raw.ADMIN_TOKEN) ? "<small>Chưa đặt</small>" : "Đã đặt"}</td><td><small>Mã đăng nhập trang này</small></td></tr>${rows}</table></div>
<small>Giá trị khoá không bao giờ hiện ở đây. Điền giá trị thật ở Cloudflare: Worker → Settings → Variables and secrets → bấm sửa khoá (loại Secret), hoặc <code>npx wrangler secret put TÊN</code>. Khoá có giá trị tạm <code>CHUA_DAT</code> được coi như chưa đặt.</small></div>`;
}

const accRows = (p: OAuthPlatform, rows: Awaited<ReturnType<typeof listAccounts>>) => rows.length
  ? `<div class="tw"><table style="min-width:0"><tr><th>${p === "fb" ? "Page" : "Kênh"}</th><th>Cập nhật</th><th></th></tr>${rows.map((a) => `<tr><td>${esc(a.name)}<br><small>ID ${esc(a.ext_id)}</small>${p === "fb" && a.selected ? ' <span class="tag">dùng để đăng</span>' : ""}</td>
<td><small>${esc(vnDate(a.updated_at))}</small></td><td>${p === "fb" ? `<form method="post" action="/social/acc/${a.id}/toggle" class="inline"><button${a.selected ? ' class="g"' : ""}>${a.selected ? "Bỏ chọn" : "Dùng để đăng"}</button></form>` : ""}
<form method="post" action="/social/acc/${a.id}/remove" class="inline"><button class="g">Gỡ</button></form></td></tr>`).join("")}</table></div>`
  : `<p><small>Chưa kết nối.</small></p>`;

export async function socialPage(env: Env, origin: string) {
  const card = async (p: OAuthPlatform, intro: string, extra: string) => {
    const rows = await listAccounts(env, p);
    const btn = oauthReady(env, p)
      ? `<a class="btn" href="/oauth/${p}/start">${rows.length ? "Đăng nhập lại / thêm" : "Đăng nhập"} ${OAUTH_NAMES[p]}</a>`
      : `<div class="warn">Chưa đặt ${esc(oauthKeys[p])} trên Cloudflare nên chưa đăng nhập được.</div>`;
    return `<div class="card"><b>${OAUTH_NAMES[p]}</b><p><small>${intro}</small></p>${btn}${accRows(p, rows)}
<details><summary><small>Cách tạo app ${OAUTH_NAMES[p]}</small></summary><small>${extra}<br>Redirect URI cần khai báo: <code>${esc(redirectUri(origin, p))}</code></small></details></div>`;
  };
  const fb = await card("fb", "Đăng nhập tài khoản Facebook, ứng dụng lấy danh sách Page anh quản lý. Bật \"Dùng để đăng\" cho Page nào thì Page đó xuất hiện khi lên lịch bài.",
    "Vào developers.facebook.com → My Apps → Create App (loại Business) → thêm sản phẩm Facebook Login for Business → Settings: dán Redirect URI bên dưới vào Valid OAuth Redirect URIs. Lấy App ID và App Secret ở App settings → Basic, đặt vào FB_APP_ID và FB_APP_SECRET. Quyền cần: pages_show_list, pages_manage_posts, pages_read_engagement (để app ở chế độ Development thì chỉ tài khoản quản trị app đăng nhập được, đủ cho anh dùng).");
  const yt = await card("yt", "Đăng nhập tài khoản Google để lấy kênh YouTube. Lưu ý: API YouTube chỉ cho tải video lên, không đăng bài chữ hay link như Facebook, nên kênh được lưu sẵn để dùng khi ứng dụng có video.",
    "Vào console.cloud.google.com → tạo project → APIs & Services → bật YouTube Data API v3 → OAuth consent screen (External, thêm email của anh vào Test users) → Credentials → Create OAuth client ID loại Web application, dán Redirect URI bên dưới. Đặt Client ID và Client Secret vào GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET.");
  const other = (["th", "tg"] as const).map((k) => `<tr><td>${esc(PLATFORMS[k])}</td><td>${configured(env, k) ? "Đã có khoá" : `<small>Thiếu ${esc(missingKeys[k])}</small>`}</td></tr>`).join("");
  return `${fb}${yt}<div class="card"><b>Threads và Telegram</b><p><small>Hai nền tảng này dùng khoá đặt trên Cloudflare.</small></p><div class="tw"><table style="min-width:0">${other}</table></div></div>${await keysCard(env)}`;
}

/** Trang chuyển tiếp sau khi Facebook/Google trả về (để cookie đăng nhập được gửi lại). */
export function bouncePage(msg: string) {
  const n = nonce();
  const to = `/social?m=${encodeURIComponent(msg)}`;
  return html(`${head("Đang quay lại", n).replace("</head>", `<meta http-equiv="refresh" content="0;url=${esc(to)}"></head>`)}<body><main class="lg"><div class="card">
<p>${esc(msg)}</p><p><a href="${esc(to)}">Quay lại trang Mạng XH</a></p></div></main></body></html>`, n);
}
