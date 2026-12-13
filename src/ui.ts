// Giao diện quản lý (HTML render phía server, không cần build front-end).
import { vnd } from "./writer.ts";
import { getSettings, isMock, vnDate } from "./settings.ts";
import type { Env } from "./types.ts";

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const NAV: [string, string][] = [
  ["/", "Tổng quan"], ["/offers", "Sản phẩm"], ["/posts", "Bài chờ duyệt"],
  ["/report", "Đơn & hoa hồng"], ["/settings", "Cài đặt"], ["/logs", "Nhật ký"],
];

export function page(env: Env, path: string, title: string, body: string, flash = "") {
  const banner = isMock(env)
    ? `<div class="warn">Đang chạy với dữ liệu giả (MOCK). Khi Shopee cấp quyền Affiliate Open API, đặt SHOPEE_APP_ID, SHOPEE_SECRET và MOCK="0".</div>`
    : "";
  return new Response(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Affiliate</title><style>
body{font-family:system-ui,sans-serif;margin:0;background:#f6f6f7;color:#222}
header{background:#ee4d2d;color:#fff;padding:10px 16px;display:flex;gap:14px;flex-wrap:wrap;align-items:center}
header a{color:#fff;text-decoration:none;opacity:.85}header a.on{opacity:1;font-weight:600;text-decoration:underline}
main{padding:16px;max-width:1100px;margin:auto}table{border-collapse:collapse;width:100%;background:#fff}
td,th{border-bottom:1px solid #eee;padding:6px 8px;text-align:left;font-size:14px;vertical-align:top}
.card{background:#fff;padding:12px 16px;border-radius:8px;margin-bottom:12px}.kpi{display:flex;gap:12px;flex-wrap:wrap}
.kpi div{background:#fff;border-radius:8px;padding:12px 16px;min-width:150px}.kpi b{font-size:22px;display:block}
.warn{background:#fff4e5;border:1px solid #f5c77e;padding:8px 12px;border-radius:6px;margin:12px 16px}
.flash{background:#e8f5e9;padding:8px 12px;border-radius:6px;margin-bottom:12px}
button{background:#ee4d2d;color:#fff;border:0;border-radius:4px;padding:5px 10px;cursor:pointer}
button.g{background:#888}textarea{width:100%;min-height:110px;font:inherit}input{font:inherit;padding:4px}
form.inline{display:inline}small{color:#777}
</style></head><body><header><b>Opalina Affiliate</b>${NAV.map(([h, t]) => `<a href="${h}" class="${h === path ? "on" : ""}">${t}</a>`).join("")}
<form method="post" action="/logout" class="inline" style="margin-left:auto"><button class="g">Thoát</button></form></header>
${banner}<main>${flash ? `<div class="flash">${esc(flash)}</div>` : ""}${body}</main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export function loginPage(msg = "") {
  return new Response(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Đăng nhập</title><body style="font-family:system-ui;max-width:360px;margin:15vh auto">
<h3>Opalina Affiliate</h3>${msg ? `<p style="color:#c00">${esc(msg)}</p>` : ""}
<form method="post" action="/login"><input type="password" name="token" placeholder="ADMIN_TOKEN" style="width:100%;padding:8px" autofocus>
<p><button style="padding:8px 16px">Vào</button></p></form></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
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
<div class="card"><form method="post" action="/run/radar" class="inline"><button>Chạy quét ngay</button></form>
<form method="post" action="/run/track" class="inline"><button>Kéo báo cáo đơn</button></form>
<p><small>Tự động: quét sản phẩm mỗi 2 giờ, kéo báo cáo lúc 23:30 hằng ngày.</small></p></div>
<div class="card"><b>Lần chạy gần nhất</b>${runsTable(runs ?? [])}</div>`;
}

const runsTable = (rows: any[]) => `<table><tr><th>Lúc</th><th>Việc</th><th>Kết quả</th></tr>${rows.map((r) =>
  `<tr><td>${esc(vnDate(r.started_at))}</td><td>${esc(r.job)}</td><td>${r.ok ? "" : "❌ "}${esc(r.message)}</td></tr>`).join("")}</table>`;

export async function offersPage(env: Env, kw = "") {
  const s = await getSettings(env);
  const channels = (s.channels ?? "fb").split(",").map((c) => c.trim()).filter(Boolean);
  const stmt = kw
    ? env.DB.prepare("SELECT * FROM offers WHERE status='new' AND (product_name LIKE ? OR keyword LIKE ?) ORDER BY score DESC LIMIT 100").bind(`%${kw}%`, `%${kw}%`)
    : env.DB.prepare("SELECT * FROM offers WHERE status='new' ORDER BY score DESC LIMIT 100");
  const { results } = await stmt.all<any>();
  return `<form class="card"><input name="q" value="${esc(kw)}" placeholder="Lọc theo tên/từ khoá"> <button>Lọc</button></form>
<table><tr><th>Sản phẩm</th><th>Giá</th><th>Hoa hồng</th><th>Bán/Đánh giá</th><th>Tạo bài</th></tr>${(results ?? []).map((o) => `<tr>
<td>${o.product_link ? `<a href="${esc(o.product_link)}" target="_blank" rel="noopener">${esc(o.product_name)}</a>` : esc(o.product_name)}<br><small>${esc(o.shop_name)} · ${esc(o.keyword)}</small></td>
<td>${vnd(o.price_min)}${o.discount_rate ? `<br><small>-${o.discount_rate}%</small>` : ""}</td>
<td>${(o.commission_rate * 100).toFixed(1)}% ≈ ${vnd(o.est_commission)}${o.seller_rate > 0 ? "<br><small>có Xtra của shop</small>" : ""}</td>
<td>${Number(o.sales).toLocaleString("vi-VN")} · ${o.rating}★</td>
<td>${channels.map((c) => `<form method="post" action="/posts/new" class="inline"><input type="hidden" name="item_id" value="${esc(o.item_id)}"><input type="hidden" name="channel" value="${esc(c)}"><button>${esc(c)}</button></form>`).join(" ")}
<form method="post" action="/offers/hide" class="inline"><input type="hidden" name="item_id" value="${esc(o.item_id)}"><button class="g">Ẩn</button></form></td></tr>`).join("")}</table>`;
}

export async function postsPage(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT p.*, o.product_name FROM posts p LEFT JOIN offers o ON o.item_id=p.item_id
     WHERE p.status IN ('draft','approved','posted') ORDER BY CASE p.status WHEN 'draft' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, p.id DESC LIMIT 100`,
  ).all<any>();
  if (!results?.length) return `<div class="card">Chưa có bài. Vào <a href="/offers">Sản phẩm</a> và bấm tên kênh để tạo bài nháp.</div>`;
  return results.map((p) => `<div class="card"><b>#${p.id} · ${esc(p.channel)} · ${esc(p.status)}</b> <small>${esc(p.product_name)} · giá kiểm tra ${esc(vnDate(p.checked_at))}</small>
<form method="post" action="/posts/${p.id}/save"><textarea name="body">${esc(p.body)}</textarea>
<small>Link: ${esc(p.short_link)} · sub-ID: ${esc(p.sub_ids)}</small><p>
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
  const tbl = (title: string, rows: any[]) => `<div class="card"><b>${title}</b><table><tr><th></th><th>Đơn</th><th>Doanh số</th><th>Hoa hồng</th></tr>${rows.map((r) =>
    `<tr><td>${esc(r.k || "(trống)")}</td><td>${r.o}</td><td>${vnd(r.gmv ?? 0)}</td><td>${vnd(r.c ?? 0)}</td></tr>`).join("")}</table></div>`;
  const { results: recent } = await env.DB.prepare("SELECT * FROM conversions ORDER BY purchase_time DESC LIMIT 50").all<any>();
  return `<p><small>${days} ngày gần nhất. Hoa hồng là số Shopee báo, chưa trừ thuế và đơn huỷ.</small></p>
${tbl("Theo kênh (sub1)", await by("sub1"))}${tbl("Theo ngách (sub2)", await by("sub2"))}${tbl("Theo bài (sub3)", await by("sub3"))}
<div class="card"><b>Đơn gần đây</b><table><tr><th>Lúc</th><th>Sản phẩm</th><th>Trạng thái</th><th>Hoa hồng</th><th>sub-ID</th></tr>${(recent ?? []).map((r) =>
  `<tr><td>${esc(vnDate(r.purchase_time))}</td><td>${esc(r.item_name)}</td><td>${esc(r.order_status)}</td><td>${vnd(r.item_commission)}</td><td><small>${esc(r.utm_content)}</small></td></tr>`).join("")}</table></div>`;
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
    `<p><label>${esc(label)}<br><input name="${k}" value="${esc(s[k])}" style="width:100%"></label></p>`).join("")}
<button>Lưu cài đặt</button></form>
<div class="card"><small>Khoá bí mật (ADMIN_TOKEN, SHOPEE_APP_ID, SHOPEE_SECRET, LLM_API_KEY) không hiện ở đây. Anh đặt bằng <code>npx wrangler secret put TÊN</code>.</small></div>`;
}

export async function logsPage(env: Env) {
  const { results } = await env.DB.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 100").all<any>();
  return `<div class="card">${runsTable(results ?? [])}</div>`;
}
