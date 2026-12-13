// Giao diện quản lý (HTML render phía server, không cần build front-end).
import { vnd } from "./writer.ts";
import { getSettings, isMock, vnDate } from "./settings.ts";
import { csp, nonce } from "./security.ts";
import type { Env } from "./types.ts";

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const NAV: [string, string][] = [
  ["/", "Tổng quan"], ["/offers", "Sản phẩm"], ["/posts", "Bài chờ duyệt"],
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
  const { results: runs } = await env.DB.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 5").all<any>();
  return `<div class="kpi"><div><small>Sản phẩm đang theo dõi</small><b>${offers.n}</b></div>
<div><small>Bài chờ đăng</small><b>${drafts.n}</b></div><div><small>Bài đã đăng</small><b>${posted.n}</b></div>
<div><small>Đơn 30 ngày</small><b>${comm.o}</b></div><div><small>Hoa hồng ước tính 30 ngày</small><b>${vnd(comm.c)}</b></div></div>
<div class="card"><div class="row"><form method="post" action="/run/radar"><button>Chạy quét ngay</button></form>
<form method="post" action="/run/track"><button class="g">Kéo báo cáo đơn</button></form></div>
<p><small>Tự động: quét sản phẩm mỗi 2 giờ, kéo báo cáo lúc 23:30 hằng ngày.</small></p></div>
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
  const { results } = await env.DB.prepare(
    `SELECT p.*, o.product_name FROM posts p LEFT JOIN offers o ON o.item_id=p.item_id
     WHERE p.status IN ('draft','approved','posted') ORDER BY CASE p.status WHEN 'draft' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, p.id DESC LIMIT 100`,
  ).all<any>();
  if (!results?.length) return `<div class="card">Chưa có bài. Vào <a href="/offers">Sản phẩm</a> và bấm tên kênh để tạo bài nháp.</div>`;
  return results.map((p) => `<div class="card"><b>#${p.id} · ${esc(p.channel)} · ${esc(p.status)}</b> <small>${esc(p.product_name)} · giá kiểm tra ${esc(vnDate(p.checked_at))}</small>
<form method="post" action="/posts/${p.id}/save"><textarea name="body">${esc(p.body)}</textarea>
<small>Link: ${esc(p.short_link)} · sub-ID: ${esc(p.sub_ids)}</small><p class="row">
<button name="status" value="${p.status}">Lưu</button>
${p.status === "draft" ? `<button name="status" value="approved">Duyệt</button>` : ""}
${p.status !== "posted" ? `<button name="status" value="posted">Đã đăng</button>` : ""}
<button name="status" value="removed" class="g">Xoá</button></p></form></div>`).join("");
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
];

export async function settingsPage(env: Env) {
  const s = await getSettings(env);
  return `<form method="post" action="/settings" class="card">${SETTING_LABELS.map(([k, label]) =>
    `<label>${esc(label)}<input name="${k}" value="${esc(s[k])}"></label>`).join("")}
<button>Lưu cài đặt</button></form>
<div class="card"><small>Khoá bí mật (ADMIN_TOKEN, SHOPEE_APP_ID, SHOPEE_SECRET, LLM_API_KEY) không hiện ở đây. Anh đặt ở Cloudflare: Worker → Settings → Variables and secrets → Add, chọn loại Secret (hoặc <code>npx wrangler secret put TÊN</code>).</small></div>`;
}

export async function logsPage(env: Env) {
  const { results } = await env.DB.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 100").all<any>();
  return `<div class="card">${runsTable(results ?? [])}</div>`;
}
