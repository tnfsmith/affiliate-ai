// Giao diện quản lý (HTML render phía server, không cần build front-end).
// Bố cục: thanh bên chia theo nhóm việc (Nội dung → Đăng bài → Kết quả → Hệ thống), mỗi trang có tiêu đề,
// một dòng giải thích và nút chính ở góc phải. Trên điện thoại thanh bên thành hàng cuộn ngang.
import { aiMissing, aiProvider, vnd } from "./writer.ts";
import { DEFAULT_COUNT, LEAD_DAYS, PHASE_LABEL, SIZE_LABEL, THEMES, campaignKeywords, ddmm, ensurePlanTables, hhmm, upcoming, vnDay } from "./campaigns.ts";
import { getSettings, vnDate } from "./settings.ts";
import { CONVERSION_PAGE, CUSTOM_LINK_PAGE, LINK_PH, linkMode, subIdList } from "./manual.ts";
import { csp, nonce } from "./security.ts";
import { PLATFORMS, configured, ensureScheduleTable, labelMap, missingKeys, shareLinks, targets } from "./social.ts";
import { OAUTH_NAMES, type OAuthPlatform, listAccounts, oauthKeys, oauthReady, redirectUri } from "./oauth.ts";
import { SECRET_KEYS, isUnset } from "./keys.ts";
import { clampInt } from "./auto.ts";
import { icon, logo } from "./icons.ts";
import { READ_APIS, WRITE_APIS, amsReady, connectedShop, redirectFor, type CheckResult } from "./ams.ts";
import type { Env } from "./types.ts";

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type NavItem = { href: string; label: string; title: string; hint: string; icon: string; hue: string; badge?: "drafts" | "failed" };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "", items: [{ href: "/", icon: "home", hue: "#ff7a45", label: "Tổng quan", title: "Tổng quan", hint: "Việc cần anh làm, tình trạng tự động và số liệu chính." }] },
  { group: "Nội dung", items: [
    { href: "/campaigns", icon: "flame", hue: "#ef4444", label: "Chiến dịch", title: "Chiến dịch theo dịp sale", hint: "Lịch sale Shopee: ngày đôi, giữa tháng, lương về, lễ lớn. Bấm một nút để lên plan bài theo dịp." },
    { href: "/offers", icon: "bag", hue: "#f59e0b", label: "Sản phẩm", title: "Sản phẩm", hint: "Sản phẩm Shopee có hoa hồng tốt, tự tìm theo từ khoá mỗi 2 giờ." },
    { href: "/posts", icon: "pen", hue: "#ec4899", label: "Bài viết", title: "Bài viết", hint: "Sửa, duyệt và xếp lịch bài lên nhiều nơi cùng lúc.", badge: "drafts" },
  ] },
  { group: "Đăng bài", items: [
    { href: "/schedule", icon: "cal", hue: "#8b5cf6", label: "Lịch đăng", title: "Lịch đăng", hint: "Bài sắp đăng, bài lỗi cần xem và kết quả đã đăng.", badge: "failed" },
    { href: "/social", icon: "share", hue: "#3b82f6", label: "Kết nối", title: "Kết nối mạng xã hội", hint: "Đăng nhập Facebook, YouTube và các khoá Threads, Telegram." },
  ] },
  { group: "Kết quả", items: [
    { href: "/report", icon: "chart", hue: "#10b981", label: "Đơn & hoa hồng", title: "Đơn & hoa hồng", hint: "Đơn hàng và hoa hồng theo kênh, ngách và từng bài." },
    { href: "/ams", icon: "bag", hue: "#ee4d2d", label: "Shopee AMS", title: "Shopee AMS của shop", hint: "Chiến dịch tiếp thị liên kết của shop Opalina qua app AMS trên Shopee Open Platform: sản phẩm, hoa hồng, hiệu quả. Chỉ đọc." },
  ] },
  { group: "Hệ thống", items: [
    { href: "/settings", icon: "gear", hue: "#64748b", label: "Cài đặt", title: "Cài đặt", hint: "Tìm sản phẩm, viết bài, tự động đăng và các khoá." },
    { href: "/logs", icon: "logs", hue: "#14b8a6", label: "Nhật ký", title: "Nhật ký", hint: "Lịch sử các lần chạy tự động và chạy tay." },
  ] },
];
const NAV_FLAT = NAV.flatMap((g) => g.items);
export const navMeta = (path: string) => NAV_FLAT.find((i) => i.href === path) ?? NAV_FLAT[0];

export const JOB_NAMES: Record<string, string> = {
  radar: "Quét sản phẩm", auto: "Tự tạo bài", publish: "Đăng theo lịch", track: "Kéo báo cáo đơn",
  check: "Kiểm tra kết nối", writer: "Viết bài", "oauth-fb": "Đăng nhập Facebook", "oauth-yt": "Đăng nhập YouTube", ams: "Shopee AMS", aff: "Kiểm tra Affiliate API", "oauth-shopee": "Cấp quyền shop AMS", plan: "Lên plan chiến dịch", ai: "AI viết bài",
};

// Bảng màu: sáng mặc định, tối theo máy hoặc theo nút bấm (lưu trong trình duyệt).
const LIGHT = "--bg:#f4f6fb;--fg:#1d2129;--mut:#667085;--card:#fff;--line:#e3e7f0;--soft:#fdeee9;--acc:#ee4d2d;--acc2:#d93d1d;--ok:#e7f6ec;--okf:#17663a;--warn:#fff6e5;--warnf:#8a5a00;--warnl:#f3c46b;--bad:#fdecea;--badf:#b42318;--snow:#9cc2ff;--aura:radial-gradient(900px 460px at 92% -12%,rgba(139,92,246,.09),transparent 60%),radial-gradient(760px 420px at -8% 18%,rgba(59,130,246,.07),transparent 60%);color-scheme:light";
const DARK = "--bg:#1c2135;--fg:#eef0fb;--mut:#a9b0d0;--card:#252b44;--line:#383f63;--soft:#3d2f47;--acc:#ff7a52;--acc2:#ff9470;--ok:#173b35;--okf:#86efc0;--warn:#3b3322;--warnf:#f8cf7a;--warnl:#806a33;--bad:#45252f;--badf:#ffa3a3;--snow:#ffffff;--aura:radial-gradient(1000px 520px at 92% -12%,rgba(139,92,246,.26),transparent 60%),radial-gradient(820px 480px at -10% 20%,rgba(59,130,246,.18),transparent 60%),radial-gradient(700px 420px at 50% 115%,rgba(6,182,212,.12),transparent 60%);color-scheme:dark";

const CSS = `:root{${LIGHT}}@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}:root[data-theme=dark]{${DARK}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;background:var(--aura),var(--bg);background-attachment:fixed;color:var(--fg);min-height:100vh}
a{color:var(--acc)}h1{font-size:21px;margin:0}h2{font-size:16px;margin:0 0 10px}small,.mut{color:var(--mut)}
header{position:sticky;top:0;z-index:20;height:58px;background:color-mix(in srgb,var(--card) 82%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
header::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,#ee4d2d,#8b5cf6,#3b82f6,transparent);opacity:.55}
.bar{display:flex;align-items:center;gap:10px;height:100%;padding:0 14px}.bar .sp1{margin-right:auto}
.ib{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;padding:0!important;border-radius:10px}
.i{width:20px;height:20px;flex:none}
.logo{position:relative;display:inline-flex;align-items:center;gap:10px;text-decoration:none;color:var(--fg)}
.mark{position:relative;display:inline-flex;width:36px;height:36px;border-radius:11px}
.mark svg{position:relative;z-index:1;width:100%;height:100%;border-radius:11px}
.mark::before{content:"";position:absolute;inset:-3px;border-radius:14px;background:conic-gradient(from 0deg,#8b5cf6,#3b82f6,#06b6d4,#ec4899,#8b5cf6);filter:blur(7px);opacity:.6;animation:spin 6s linear infinite}
.wm{display:flex;flex-direction:column;line-height:1.05;padding-top:6px}
.wm b{font-size:19px;font-weight:800;letter-spacing:-.02em;background:linear-gradient(90deg,#ff7a45,#ee4d2d 25%,#ec4899 50%,#8b5cf6 75%,#ff7a45);background-size:200% auto;-webkit-background-clip:text;background-clip:text;color:transparent;animation:shine 6s linear infinite}
.wm small{font-size:10.5px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:var(--mut)}
.o{position:relative}
.hat{position:absolute;left:-.16em;top:-.4em;width:1.02em;height:.9em;transform:rotate(-14deg);z-index:2;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
.snow{position:absolute;inset:-12px -10px -8px -10px;overflow:hidden;pointer-events:none;z-index:3}
.snow i{position:absolute;top:-6px;width:4px;height:4px;border-radius:50%;background:var(--snow);box-shadow:0 0 5px rgba(160,195,255,.9);opacity:0;animation:fall 5s linear infinite}
.snow i:nth-child(1){left:6%;animation-duration:5.2s;animation-delay:0s}.snow i:nth-child(2){left:18%;width:3px;height:3px;animation-duration:4.4s;animation-delay:1.3s}
.snow i:nth-child(3){left:30%;width:5px;height:5px;animation-duration:6s;animation-delay:2.4s}.snow i:nth-child(4){left:42%;width:3px;height:3px;animation-duration:4.8s;animation-delay:.6s}
.snow i:nth-child(5){left:54%;animation-duration:5.6s;animation-delay:3.1s}.snow i:nth-child(6){left:66%;width:3px;height:3px;animation-duration:4.2s;animation-delay:1.9s}
.snow i:nth-child(7){left:78%;width:5px;height:5px;animation-duration:6.4s;animation-delay:.9s}.snow i:nth-child(8){left:90%;width:3px;height:3px;animation-duration:5s;animation-delay:2.8s}
.snow i:nth-child(9){left:12%;width:2px;height:2px;animation-duration:3.8s;animation-delay:3.6s}.snow i:nth-child(10){left:72%;width:2px;height:2px;animation-duration:4s;animation-delay:4.2s}
@keyframes fall{0%{transform:translate(0,0);opacity:0}10%{opacity:.95}50%{transform:translate(7px,34px)}90%{opacity:.8}100%{transform:translate(-3px,72px);opacity:0}}
.logo.big .mark{width:54px;height:54px;border-radius:15px}.logo.big .mark svg{border-radius:15px}.logo.big .wm b{font-size:30px}.logo.big .wm small{font-size:12px}.logo.big .snow{inset:-20px -14px -14px}
@keyframes spin{to{transform:rotate(360deg)}}@keyframes shine{to{background-position:200% center}}
.app{display:grid;grid-template-columns:var(--sw,236px) minmax(0,1fr);transition:grid-template-columns .2s}
html.sbc .app{grid-template-columns:72px minmax(0,1fr)}
aside{position:sticky;top:58px;align-self:start;height:calc(100vh - 58px);display:flex;flex-direction:column;background:color-mix(in srgb,var(--card) 88%,transparent);backdrop-filter:blur(8px);border-right:1px solid var(--line);padding:12px 10px;overflow:hidden}
aside nav{flex:1;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin}
.ng+.ng{margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}
.grp{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--mut);margin:2px 8px 6px;white-space:nowrap}
.grp::before{content:"";width:3px;height:12px;border-radius:2px;background:linear-gradient(#ee4d2d,#8b5cf6)}
aside a,.out{position:relative;display:flex;align-items:center;gap:10px;width:100%;color:var(--fg)!important;background:transparent!important;border:0!important;text-decoration:none;padding:6px 8px;margin:1px 0;border-radius:10px;font-weight:500;white-space:nowrap;min-height:40px;justify-content:flex-start}
aside a:hover,.out:hover{background:var(--bg)!important}
.ic2{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;flex:none;border-radius:9px;color:var(--h);background:color-mix(in srgb,var(--h) 14%,transparent);transition:transform .15s}
aside a:hover .ic2,.out:hover .ic2{transform:scale(1.08)}.ic2 .i{width:18px;height:18px}
aside a.on{background:color-mix(in srgb,var(--h) 12%,transparent)!important;font-weight:650}
aside a.on::before{content:"";position:absolute;left:-10px;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--h)}
aside a.on .ic2{color:#fff;background:var(--h);box-shadow:0 4px 12px color-mix(in srgb,var(--h) 45%,transparent)}
.lbl{flex:1;overflow:hidden;text-overflow:ellipsis;text-align:left}
.cnt{font-size:12px;font-weight:700;min-width:22px;text-align:center;padding:1px 7px;border-radius:999px;background:var(--acc);color:#fff}.cnt.b{background:var(--badf)}
.foot{border-top:1px solid var(--line);padding-top:8px;margin-top:8px}
.out{font:inherit;cursor:pointer;color:var(--badf)!important}.out .ic2{--h:#ef4444}
.rz{position:absolute;top:0;right:-3px;width:6px;height:100%;cursor:col-resize;z-index:5}.rz:hover,.rz.on{background:linear-gradient(transparent,#8b5cf6,transparent)}
html.sbc .lbl,html.sbc .grp,html.sbc .cnt{display:none}
html.sbc aside a,html.sbc .out{justify-content:center;padding:6px 0}
html.sbc .ng+.ng{margin-top:8px;padding-top:8px}
html.sbc aside a[data-n]::after{content:"";position:absolute;top:6px;right:12px;width:8px;height:8px;border-radius:50%;background:var(--acc);box-shadow:0 0 0 2px var(--card)}
#ov{display:none}
dialog{border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--fg);padding:20px;width:min(380px,calc(100vw - 32px));box-shadow:0 24px 60px rgba(0,0,0,.35)}
dialog::backdrop{background:rgba(10,12,18,.5);backdrop-filter:blur(3px)}
dialog .dh{display:flex;gap:12px;align-items:flex-start;margin-bottom:16px}dialog .dh .ic2{--h:#ef4444;width:38px;height:38px}
dialog .row{justify-content:flex-end}
main{padding:18px 20px 40px;min-width:0}
.ph{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:16px}.ph p{margin:4px 0 0;color:var(--mut)}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;margin-bottom:14px;box-shadow:0 1px 0 rgba(255,255,255,.04) inset,0 6px 20px rgba(20,24,50,.08)}
.card>h2:first-child{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px}.grid2>.card{margin-bottom:0}
.kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:14px}
.kpi a,.kpi div{display:block;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;color:var(--fg);text-decoration:none}
.kpi a:hover{border-color:var(--acc)}.kpi b{display:block;font-size:22px;margin-top:2px}
.flow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:-4px 0 14px;color:var(--mut);font-size:13px}
.tw{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{border-collapse:collapse;width:100%}
th,td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;font-size:14px}
th{color:var(--mut);font-weight:600;font-size:13px}tr:last-child td{border-bottom:0}td.n,th.n{text-align:right;white-space:nowrap}
.btn,button{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:14px;background:var(--acc);color:#fff;border:1px solid var(--acc);border-radius:8px;padding:6px 12px;min-height:34px;cursor:pointer;text-decoration:none;white-space:nowrap}
.btn:hover,button:hover{background:var(--acc2);border-color:var(--acc2)}
.g{background:transparent!important;color:var(--fg)!important;border-color:var(--line)!important}.g:hover{background:var(--bg)!important}
.d{color:var(--badf)!important}.sm{min-height:28px;padding:3px 10px;font-size:13px}
input,textarea,select{font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 10px}
input,textarea{width:100%}textarea{min-height:130px;resize:vertical}select{min-height:34px}
input[type=checkbox]{width:auto;accent-color:var(--acc)}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
form{margin:0}form.inline{display:inline-flex}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.row input{flex:1;min-width:160px;width:auto}
.sp{justify-content:space-between}
.note{border-radius:10px;padding:10px 14px;margin-bottom:14px;border:1px solid var(--line)}
.note.warn{background:var(--warn);border-color:var(--warnl)}.note.ok{background:var(--ok);color:var(--okf);border-color:transparent}.note.bad{background:var(--bad);color:var(--badf);border-color:transparent}
.err{color:var(--badf)}label{display:block;margin-bottom:12px}label small{display:block}
.lg{max-width:380px;margin:12vh auto;padding:0 16px}
.pill{display:inline-block;font-size:12px;line-height:18px;padding:1px 8px;border-radius:999px;background:var(--bg);color:var(--mut);border:1px solid var(--line);white-space:nowrap}
.pill.ok{background:var(--ok);color:var(--okf);border-color:transparent}.pill.warn{background:var(--warn);color:var(--warnf);border-color:transparent}
.pill.bad{background:var(--bad);color:var(--badf);border-color:transparent}.pill.acc{background:var(--soft);color:var(--acc);border-color:transparent}
a.pill{text-decoration:none}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin-bottom:14px;overflow-x:auto}
.tabs a{padding:8px 12px;color:var(--mut);text-decoration:none;border-bottom:2px solid transparent;white-space:nowrap}
.tabs a.on{color:var(--acc);border-color:var(--acc);font-weight:600}
.chk{display:flex;gap:6px 14px;flex-wrap:wrap;margin:8px 0}.chk label{display:inline-flex;gap:6px;align-items:center;margin:0}
.steps{list-style:none;padding:0;margin:0}.steps li{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line)}.steps li:last-child{border:0}
.ic{display:inline-block;width:20px;text-align:center}
details>summary{cursor:pointer;color:var(--mut);font-size:14px;margin:6px 0}
details.inline{display:inline-block}details.inline[open]{display:block;width:100%}
.sh{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}.sh a{font-size:13px;padding:3px 10px;border:1px solid var(--line);border-radius:999px;text-decoration:none;color:var(--fg)}
fieldset{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:10px 0}legend{color:var(--mut);font-size:13px;padding:0 4px}
code{font-size:13px;word-break:break-all}.day{background:var(--bg);font-weight:600;font-size:13px}
.camp{border-top:3px solid var(--h)}.camp h2 .i{width:16px;height:16px}button .i,.btn .i,.pill .i{width:15px;height:15px;vertical-align:-3px}
h2+.card,main>h2{margin-top:4px}
.empty{text-align:center;padding:24px 10px;color:var(--mut)}
@media(max-width:820px){.app,html.sbc .app{display:block}aside{position:fixed;left:0;top:58px;bottom:0;height:auto;width:270px;z-index:30;transform:translateX(-105%);transition:transform .2s;box-shadow:0 10px 40px rgba(0,0,0,.25)}
html.sbc .lbl,html.sbc .grp,html.sbc .cnt{display:revert}html.sbc aside a,html.sbc .out{justify-content:flex-start;padding:6px 8px}html.sbc aside a[data-n]::after{display:none}
html.mo aside{transform:none}html.mo #ov{display:block;position:fixed;inset:58px 0 0;z-index:25;background:rgba(10,12,18,.45)}.rz{display:none}.wm small{display:none}
main{padding:14px 12px 32px}.card{padding:12px}.grid2{grid-template-columns:1fr}}
@media(prefers-reduced-motion:no-preference){button,.btn,aside a{transition:background .15s}}@media(prefers-reduced-motion:reduce){.mark::before,.wm b{animation:none}.snow{display:none}}`;

// Script nhỏ (có nonce) để nhớ lựa chọn sáng/tối trước khi vẽ trang, tránh chớp màu.
const themeJs = (n: string) => `<script nonce="${n}">(()=>{const d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)"),SUN=${JSON.stringify(icon("sun"))},MOON=${JSON.stringify(icon("moon"))};
const g=k=>{try{return localStorage.getItem(k)}catch(e){return null}},st=(k,v)=>{try{localStorage.setItem(k,String(v))}catch(e){}};
const t=g("opl-theme");if(t)d.dataset.theme=t;const w=+g("opl-sw");if(w>=180&&w<=380)d.style.setProperty("--sw",w+"px");if(g("opl-sbc")==="1")d.classList.add("sbc");
const cur=()=>d.dataset.theme||(m.matches?"dark":"light"),mob=()=>matchMedia("(max-width:820px)").matches,keep=()=>st("opl-sbc",d.classList.contains("sbc")?"1":"0");
addEventListener("keydown",e=>{if(e.key==="Escape")d.classList.remove("mo")});
addEventListener("DOMContentLoaded",()=>{const $=i=>document.getElementById(i);
const tg=$("tg");if(tg){const lab=()=>{const x=cur()==="dark";tg.innerHTML=x?SUN:MOON;tg.setAttribute("aria-label",x?"Chuyển sang nền sáng":"Chuyển sang nền tối");tg.title=tg.getAttribute("aria-label")};lab();tg.onclick=()=>{d.dataset.theme=cur()==="dark"?"light":"dark";st("opl-theme",d.dataset.theme);lab()}}
const sb=$("sb");if(sb)sb.onclick=()=>{if(mob())d.classList.toggle("mo");else{d.classList.toggle("sbc");keep()}};
const ov=$("ov");if(ov)ov.onclick=()=>d.classList.remove("mo");
const rz=$("rz");if(rz){rz.ondblclick=()=>{d.classList.remove("sbc");d.style.removeProperty("--sw");st("opl-sw","");keep()};
rz.addEventListener("pointerdown",e=>{e.preventDefault();rz.setPointerCapture(e.pointerId);rz.classList.add("on");d.style.cursor="col-resize";
const mv=ev=>{const x=Math.round(ev.clientX);if(x<130)d.classList.add("sbc");else{d.classList.remove("sbc");d.style.setProperty("--sw",Math.min(380,Math.max(180,x))+"px")}};
const up=()=>{rz.classList.remove("on");d.style.cursor="";rz.removeEventListener("pointermove",mv);rz.removeEventListener("pointerup",up);keep();const v=parseInt(d.style.getPropertyValue("--sw"));if(v)st("opl-sw",v)};
rz.addEventListener("pointermove",mv);rz.addEventListener("pointerup",up)})}
const dl=$("cf");document.querySelectorAll("[data-confirm]").forEach(el=>el.addEventListener("click",ev=>{if(el.dataset.go){delete el.dataset.go;return}ev.preventDefault();
const go=()=>{el.dataset.go="1";el.click()};if(!dl||!dl.showModal){if(confirm(el.dataset.confirm))go();return}
$("cfm").textContent=el.dataset.confirm;$("cfo").textContent=el.dataset.ok||"Đồng ý";dl.returnValue="";dl.onclose=()=>{if(dl.returnValue==="ok")go()};dl.showModal();$("cfo").focus()}));
document.querySelectorAll("form:not([method=dialog])").forEach(f=>f.addEventListener("submit",()=>{setTimeout(()=>f.querySelectorAll("button").forEach(b=>b.disabled=true),0)}))})})()</script>`;

const head = (title: string, n: string) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex,nofollow"><link rel="icon" type="image/svg+xml" href="/favicon.svg">
<title>${esc(title)} · Opalina Affiliate</title><style>${CSS}</style>${themeJs(n)}</head>`;

function html(markup: string, n: string, status = 200) {
  return new Response(markup, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": csp(n) },
  });
}

const q1 = async (env: Env, sql: string, ...b: unknown[]) => (await env.DB.prepare(sql).bind(...b).first<any>()) ?? {};

/** Chip chế độ chạy ở thanh trên cùng: anh luôn biết đang dữ liệu giả hay đang đăng thật. */
function modeChips(env: Env, s: Record<string, string>) {
  const m = linkMode(env, s);
  const mock = m === "mock" ? `<a class="pill warn" href="/settings#che-do" title="Chưa gọi Shopee thật">Dữ liệu giả</a>`
    : m === "manual" ? `<a class="pill" href="/settings#che-do" title="Tạo link ở trang Custom Link rồi dán vào bài">Dán link tay</a>` : "";
  const dry = env.DRY_RUN !== "0"
    ? `<a class="pill warn" href="/settings#che-do" title="Lịch vẫn chạy nhưng không đăng thật">Chế độ thử</a>`
    : `<a class="pill ok" href="/settings#che-do">Đăng thật</a>`;
  return `${mock}${dry}`;
}

export interface PageOpts { flash?: string; warn?: string; actions?: string; title?: string }

export async function page(env: Env, path: string, body: string, o: PageOpts = {}) {
  const n = nonce();
  const meta = navMeta(path);
  await ensureScheduleTable(env);
  const counts = await q1(env, `SELECT (SELECT COUNT(*) FROM posts WHERE status='draft') drafts,
    (SELECT COUNT(*) FROM schedules WHERE status='failed' AND COALESCE(done_at, run_at)>?) failed`, Math.floor(Date.now() / 1000) - 3 * 86400);
  const badge = (b?: NavItem["badge"]) => b && counts[b] ? `<span class="cnt${b === "failed" ? " b" : ""}">${counts[b]}</span>` : "";
  const nav = NAV.map((g) => `<div class="ng">${g.group ? `<div class="grp">${g.group}</div>` : ""}${g.items.map((i) => {
    const n = i.badge ? counts[i.badge] : 0;
    return `<a href="${i.href}" style="--h:${i.hue}" title="${esc(i.label)}"${n ? ` data-n="${n}"` : ""}${i.href === path ? ' class="on" aria-current="page"' : ""}><span class="ic2">${icon(i.icon)}</span><span class="lbl">${i.label}</span>${badge(i.badge)}</a>`;
  }).join("")}</div>`).join("");
  const flash = o.flash ? `<div class="note ${/lỗi|không|chưa|sai/i.test(o.flash) ? "warn" : "ok"}" role="status">${esc(o.flash)}</div>` : "";
  return html(`${head(o.title ?? meta.title, n)}<body><header><div class="bar">
<button id="sb" class="g ib" type="button" aria-label="Thu gọn hoặc mở menu" title="Thu gọn / mở menu">${icon("menu")}</button>
<a class="sp1" href="/" style="text-decoration:none" aria-label="Opalina Affiliate AI, về Tổng quan">${logo()}</a>
${modeChips(env, await getSettings(env))}<button id="tg" class="g ib" type="button" aria-label="Đổi nền sáng/tối">${icon("moon")}</button></div></header>
<div class="app"><aside aria-label="Menu"><nav>${nav}</nav>
<div class="foot"><form method="post" action="/logout"><button class="out" title="Thoát" data-confirm="Anh có chắc muốn thoát khỏi trang quản lý không?" data-ok="Thoát"><span class="ic2">${icon("out")}</span><span class="lbl">Thoát</span></button></form></div>
<div id="rz" class="rz" title="Kéo để đổi độ rộng, bấm đúp để về mặc định" aria-hidden="true"></div></aside><div id="ov"></div>
<main><div class="ph"><div><h1>${esc(o.title ?? meta.title)}</h1><p>${esc(meta.hint)}</p></div>${o.actions ? `<div class="row">${o.actions}</div>` : ""}</div>
${o.warn ? `<div class="note warn">${esc(o.warn)}</div>` : ""}${flash}${body}</main></div>
<dialog id="cf" aria-labelledby="cft"><form method="dialog"><div class="dh"><span class="ic2">${icon("alert")}</span><div><b id="cft">Xác nhận</b><p id="cfm" class="mut" style="margin:4px 0 0"></p></div></div>
<div class="row"><button class="g" value="no">Huỷ</button><button value="ok" id="cfo">Đồng ý</button></div></form></dialog></body></html>`, n);
}

export function loginPage(msg = "", status = 200) {
  const n = nonce();
  return html(`${head("Đăng nhập", n)}<body><main class="lg"><div class="card">
<div class="row sp" style="margin-bottom:14px">${logo(true)}<button id="tg" class="g ib" type="button" aria-label="Đổi nền sáng/tối">${icon("moon")}</button></div>
${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : "<p class=\"mut\">Nhập mã quản trị để vào trang quản lý.</p>"}
<form method="post" action="/login"><label>Mã quản trị<input type="password" name="token" autocomplete="current-password" required autofocus></label>
<button style="width:100%;justify-content:center">Vào</button></form></div></main></body></html>`, n, status);
}

/** Nút gửi form POST một bước (chạy việc, huỷ, thử lại...). */
const act = (action: string, label: string, cls = "", confirmMsg = "") =>
  `<form method="post" action="${action}" class="inline"><button class="${cls}"${confirmMsg ? ` data-confirm="${esc(confirmMsg)}"` : ""}>${label}</button></form>`;

const ago = (sec: number) => {
  const d = Math.floor(Date.now() / 1000) - sec;
  if (d < 60) return "vừa xong";
  if (d < 3600) return `${Math.floor(d / 60)} phút trước`;
  if (d < 86400) return `${Math.floor(d / 3600)} giờ trước`;
  return `${Math.floor(d / 86400)} ngày trước`;
};

const empty = (msg: string) => `<div class="empty">${msg}</div>`;

// ================= Tổng quan =================

export async function dashboard(env: Env) {
  await ensureScheduleTable(env);
  const s = await getSettings(env);
  const now = Math.floor(Date.now() / 1000);
  const c = await q1(env, `SELECT
    (SELECT COUNT(*) FROM offers WHERE status='new') offers,
    (SELECT COUNT(*) FROM posts WHERE status='draft') drafts,
    (SELECT COUNT(*) FROM posts p WHERE status='approved' AND NOT EXISTS (SELECT 1 FROM schedules s WHERE s.post_id=p.id AND s.status IN ('pending','running','done','dry'))) unqueued,
    (SELECT COUNT(*) FROM schedules WHERE status='pending') pending,
    (SELECT MIN(run_at) FROM schedules WHERE status='pending') next_at,
    (SELECT COUNT(*) FROM schedules WHERE status IN ('done','dry') AND done_at>?) posted7,
    (SELECT COUNT(*) FROM schedules WHERE status='failed' AND COALESCE(done_at, run_at)>?) failed,
    (SELECT COUNT(DISTINCT order_id) FROM conversions WHERE purchase_time>?) orders,
    (SELECT COALESCE(SUM(item_commission),0) FROM conversions WHERE purchase_time>?) comm`,
    now - 7 * 86400, now - 3 * 86400, now - 30 * 86400, now - 30 * 86400);
  const tg = await targets(env);
  const ready = tg.filter((t) => t.ready);

  // 1. Thiết lập ban đầu: chỉ hiện khi còn bước chưa xong.
  const setup: [boolean, string, string, string][] = [
    [(env.ADMIN_TOKEN?.length ?? 0) >= 16, "Mã quản trị đủ dài (từ 16 ký tự)", "Đổi ADMIN_TOKEN trên Cloudflare", "/settings#khoa"],
    [!!(s.keywords ?? "").trim(), "Có từ khoá để tìm sản phẩm", "Thêm từ khoá", "/settings#tim"],
    [ready.length > 0, "Có ít nhất 1 nơi đăng sẵn sàng", "Kết nối", "/social"],
    [linkMode(env, s) !== "mock", "Chọn cách lấy link affiliate (dán tay hoặc API)", "Xem chế độ", "/settings#che-do"],
    [clampInt(s.auto_draft, 0, 20, 0) > 0, "Bật tự tạo bài (tuỳ chọn)", "Bật", "/settings#tu-dong"],
    [env.DRY_RUN === "0", "Tắt chế độ thử để đăng thật (làm sau cùng)", "Xem cách đổi", "/settings#che-do"],
  ];
  const left = setup.filter(([ok]) => !ok).length;
  const setupCard = left ? `<div class="card"><h2>Thiết lập <span class="pill">${setup.length - left}/${setup.length} bước xong</span></h2><ul class="steps">${setup.map(([ok, t, btn, href]) =>
    `<li><span><span class="ic">${ok ? "✅" : "○"}</span>${esc(t)}</span>${ok ? "" : `<a class="btn g sm" href="${href}">${esc(btn)}</a>`}</li>`).join("")}</ul></div>` : "";

  // 2. Việc cần anh làm.
  const todo: string[] = [];
  if (c.drafts) todo.push(`<li><span><b>${c.drafts}</b> bài nháp chờ duyệt</span><a class="btn sm" href="/posts?s=draft">Duyệt bài</a></li>`);
  if (c.unqueued) todo.push(`<li><span><b>${c.unqueued}</b> bài đã duyệt nhưng chưa xếp lịch</span><a class="btn sm" href="/posts?s=approved">Xếp lịch</a></li>`);
  if (c.failed) todo.push(`<li><span><b>${c.failed}</b> lần đăng bị lỗi trong 3 ngày qua</span><a class="btn sm" href="/schedule#loi">Xem lỗi</a></li>`);
  if (!c.offers && !c.drafts) todo.push(`<li><span>Chưa có sản phẩm nào để viết bài</span>${act("/run/radar", "Quét ngay", "sm")}</li>`);
  await ensurePlanTables(env);
  for (const cp of upcoming(now, 8)) {
    if (cp.size < 2 || now < cp.at - LEAD_DAYS[cp.size] * 86400) continue;
    if (await env.DB.prepare("SELECT id FROM plans WHERE camp_key=? AND status!='cancelled'").bind(cp.key).first()) continue;
    todo.push(`<li><span><b>${esc(cp.name)}</b> ${esc(ddmm(cp.at))} chưa có plan</span><a class="btn sm" href="/campaigns#c${esc(cp.key)}">Lên plan</a></li>`);
    break;
  }
  const todoCard = `<div class="card"><h2>Việc cần làm</h2>${todo.length ? `<ul class="steps">${todo.join("")}</ul>` : `<p class="mut">Không có việc gì cần anh làm lúc này.</p>`}</div>`;

  // 3. Số liệu theo dòng chảy: sản phẩm → bài → lịch → đã đăng → đơn → hoa hồng.
  const kpi = `<div class="kpi">
<a href="/offers"><small>Sản phẩm mới</small><b>${c.offers}</b></a>
<a href="/posts?s=draft"><small>Bài nháp</small><b>${c.drafts}</b></a>
<a href="/schedule"><small>Sắp đăng</small><b>${c.pending}</b>${c.next_at ? `<small>tiếp theo ${esc(vnDate(c.next_at))}</small>` : ""}</a>
<a href="/schedule#da-chay"><small>Đã đăng 7 ngày</small><b>${c.posted7}</b></a>
<a href="/report"><small>Đơn 30 ngày</small><b>${c.orders}</b></a>
<a href="/report"><small>Hoa hồng 30 ngày</small><b>${vnd(c.comm)}</b></a></div>`;

  // 4. Tự động đang chạy thế nào.
  const { results: last } = await env.DB.prepare("SELECT r.* FROM runs r JOIN (SELECT job, MAX(id) id FROM runs GROUP BY job) x ON x.id=r.id").all<any>();
  const lastBy: Record<string, any> = Object.fromEntries((last ?? []).map((r) => [r.job, r]));
  const autoOn = clampInt(s.auto_draft, 0, 20, 0);
  const jobs: [string, string][] = [
    ["radar", "Mỗi 2 giờ"],
    ["auto", autoOn ? `Sau mỗi lần quét, ${autoOn} bài${s.auto_schedule === "1" ? ", tự xếp lịch" : ", chờ duyệt"}` : "Đang tắt"],
    ["publish", `Mỗi 15 phút, khung ${s.post_slots || "09:00,20:00"}`],
    ["track", "23:30 hằng ngày"],
  ];
  const autoCard = `<div class="card"><h2>Tự động <a class="btn g sm" href="/settings#tu-dong">Chỉnh</a></h2><div class="tw"><table>
<tr><th>Việc</th><th>Khi nào</th><th>Lần gần nhất</th></tr>${jobs.map(([j, when]) => {
    const r = lastBy[j];
    return `<tr><td>${JOB_NAMES[j]}</td><td><small>${esc(when)}</small></td><td>${r ? `${r.ok ? '<span class="pill ok">Ổn</span>' : '<span class="pill bad">Lỗi</span>'} <small>${esc(ago(r.started_at))}</small><br><small>${esc(String(r.message).slice(0, 140))}</small>` : "<small>Chưa chạy</small>"}</td></tr>`;
  }).join("")}</table></div>
<div class="row" style="margin-top:10px">${act("/run/radar", "Quét sản phẩm", "g sm")}${act("/run/auto", "Tạo bài ngay", "g sm")}${act("/schedule/run", "Chạy lịch", "g sm")}${act("/run/track", "Kéo báo cáo", "g sm")}</div></div>`;

  const next = upcoming(now, 60).slice(0, 4);
  const campCard = `<div class="card"><h2>Dịp sale sắp tới <a class="btn g sm" href="/campaigns">Xem lịch, lên plan</a></h2><div class="row">${next.map((cp) =>
    `<a class="pill ${cp.size === 3 ? "bad" : cp.size === 2 ? "acc" : ""}" href="/campaigns#c${esc(cp.key)}">${esc(ddmm(cp.at))} ${esc(cp.name)}</a>`).join("")}</div></div>`;
  return `${setupCard}${campCard}<div class="grid2">${todoCard}${autoCard}</div><div style="height:14px"></div>${kpi}`;
}

// ================= Sản phẩm =================

const SORTS: Record<string, [string, string]> = {
  score: ["Điểm tốt nhất", "score DESC"], comm: ["Hoa hồng cao", "est_commission DESC"],
  sales: ["Bán chạy", "sales DESC"], new: ["Mới thấy", "first_seen DESC"],
};

export async function offersPage(env: Env, kw = "", sort = "score") {
  const [, order] = SORTS[sort] ?? SORTS.score;
  const since = Math.floor(Date.now() / 1000) - 14 * 86400;
  const where = kw ? "AND (o.product_name LIKE ?2 OR o.keyword LIKE ?2)" : "";
  const stmt = env.DB.prepare(`SELECT o.*, (SELECT COUNT(*) FROM posts p WHERE p.item_id=o.item_id AND p.status!='removed' AND p.created_at>?1) has_post
    FROM offers o WHERE o.status='new' ${where} ORDER BY o.${order} LIMIT 100`);
  const { results } = await (kw ? stmt.bind(since, `%${kw}%`) : stmt.bind(since)).all<any>();
  const mode = linkMode(env, await getSettings(env));
  const fake = await q1(env, "SELECT COUNT(*) n FROM offers WHERE status='new' AND product_name LIKE '[Dữ liệu giả]%'");
  const add = mode === "manual" ? `<details class="card"${results?.length ? "" : " open"}><summary><b>Thêm sản phẩm</b> <small class="mut">dán link sản phẩm Shopee, giá và % hoa hồng xem ở trang Product Offer của affiliate.shopee.vn</small></summary>
<form method="post" action="/offers/add" class="grid2" style="margin-top:10px">
<label>Link sản phẩm<input name="url" type="url" required placeholder="https://shopee.vn/...-i.123.456" autocomplete="off"></label>
<label>Tên sản phẩm<input name="name" required maxlength="200"></label>
<label>Giá (đ)<input name="price" inputmode="numeric" placeholder="199000"></label>
<label>Hoa hồng (%)<input name="rate" inputmode="decimal" placeholder="8.5"></label>
<label>Ngách / từ khoá<input name="keyword" maxlength="60" placeholder="trang sức bạc"></label>
<div class="row" style="align-items:end"><button>Thêm</button></div></form></details>` : "";
  const clean = fake.n ? `<div class="note warn">${fake.n} sản phẩm là dữ liệu giả từ lúc chạy thử. ${act("/offers/clear-mock", "Ẩn dữ liệu giả", "sm g", "Ẩn các sản phẩm giả và bỏ các bài nháp có link giả?")}</div>` : "";
  const filter = `${clean}${add}<form class="card row" role="search"><input name="q" value="${esc(kw)}" placeholder="Lọc theo tên sản phẩm hoặc từ khoá" aria-label="Lọc sản phẩm">
<select name="sort" aria-label="Sắp xếp">${Object.entries(SORTS).map(([k, [t]]) => `<option value="${k}"${k === sort ? " selected" : ""}>${t}</option>`).join("")}</select><button class="g">Lọc</button></form>`;
  if (!results?.length) return `${filter}<div class="card">${empty(kw ? "Không có sản phẩm khớp bộ lọc." : mode === "manual" ? "Chưa có sản phẩm. Thêm sản phẩm ở ô phía trên." : `Chưa có sản phẩm. ${act("/run/radar", "Quét ngay", "sm")}`)}</div>`;
  return `${filter}<div class="card tw"><table><tr><th>Sản phẩm</th><th class="n">Giá</th><th class="n">Hoa hồng</th><th class="n">Bán · Đánh giá</th><th></th></tr>${results.map((o) => `<tr>
<td>${o.product_link ? `<a href="${esc(o.product_link)}" target="_blank" rel="noopener">${esc(o.product_name)}</a>` : esc(o.product_name)}<br><small>${esc(o.shop_name)} · ${esc(o.keyword)}</small>${o.has_post ? ' <span class="pill acc">đã có bài</span>' : ""}</td>
<td class="n">${vnd(o.price_min)}${o.discount_rate ? `<br><small>-${o.discount_rate}%</small>` : ""}</td>
<td class="n">${(o.commission_rate * 100).toFixed(1)}%<br><small>≈ ${vnd(o.est_commission)}${o.seller_rate > 0 ? " · Xtra" : ""}</small></td>
<td class="n">${Number(o.sales).toLocaleString("vi-VN")}<br><small>${o.rating}★</small></td>
<td class="n"><form method="post" action="/posts/new" class="inline"><input type="hidden" name="item_id" value="${esc(o.item_id)}"><button class="sm${o.has_post ? " g" : ""}">Tạo bài</button></form>
<form method="post" action="/offers/hide" class="inline"><input type="hidden" name="item_id" value="${esc(o.item_id)}"><button class="g sm" title="Ẩn sản phẩm này">Ẩn</button></form></td></tr>`).join("")}</table></div>`;
}

// ================= Bài viết =================

const POST_TABS: [string, string][] = [["draft", "Nháp"], ["approved", "Đã duyệt"], ["posted", "Đã đăng"]];
const SCHED_PILL: Record<string, [string, string]> = {
  pending: ["chờ đăng", "acc"], running: ["đang đăng", "acc"], done: ["đã đăng", "ok"], dry: ["đã chạy thử", "warn"], failed: ["lỗi", "bad"],
};

/** Ô dán link affiliate (cách dán tay): link sản phẩm, 5 sub-ID để chép vào trang Custom Link, ô dán link về. */
function linkPanel(p: any) {
  const subs = subIdList(p.sub_ids);
  const missing = !p.short_link || String(p.body ?? "").includes(LINK_PH);
  if (!missing) return `<small>Link: ${esc(p.short_link)} · sub-ID: ${esc(p.sub_ids)}</small>`;
  if (p.status === "posted") return "";
  return `<div class="note warn"><b>Bài chưa có link affiliate.</b> Mở <a href="${CUSTOM_LINK_PAGE}" target="_blank" rel="noopener">Custom Link</a>, dán link sản phẩm và các sub-ID dưới đây, bấm Get Link rồi dán link về ô bên dưới.
<div class="tw"><table><tr><td>Link sản phẩm</td><td><code>${esc(p.product_link ?? "")}</code></td></tr>${subs.map((x: string, i: number) => `<tr><td>Sub_id${i + 1}</td><td><code>${esc(x)}</code></td></tr>`).join("")}</table></div>
<div class="row"><input name="aff_link" form="lk${p.id}" type="url" placeholder="https://s.shopee.vn/..." aria-label="Link affiliate" style="flex:1;min-width:220px" autocomplete="off"><button class="sm" form="lk${p.id}">Gắn link</button></div></div>`;
}

export async function postsPage(env: Env, tab = "") {
  await ensureScheduleTable(env);
  const cnt = await q1(env, "SELECT SUM(status='draft') draft, SUM(status='approved') approved, SUM(status='posted') posted FROM posts");
  const cur = POST_TABS.some(([k]) => k === tab) ? tab : cnt.draft ? "draft" : cnt.approved ? "approved" : "draft";
  const tabs = `<nav class="tabs">${POST_TABS.map(([k, t]) => `<a href="/posts?s=${k}"${k === cur ? ' class="on"' : ""}>${t} <span class="mut">${cnt[k] ?? 0}</span></a>`).join("")}</nav>`;
  const { results } = await env.DB.prepare(
    `SELECT p.*, o.product_name, o.product_link,
       (SELECT GROUP_CONCAT(platform || '|' || status, ',') FROM schedules s WHERE s.post_id=p.id AND s.status IN ('pending','running','done','dry','failed')) sched
     FROM posts p LEFT JOIN offers o ON o.item_id=p.item_id WHERE p.status=? ORDER BY p.id DESC LIMIT 50`,
  ).bind(cur).all<any>();
  if (!results?.length) {
    const msg = cur === "draft" ? `Không có bài nháp. Vào <a href="/offers">Sản phẩm</a> bấm "Tạo bài", hoặc ${act("/run/auto", "Tạo bài tự động", "sm")}` : "Chưa có bài ở mục này.";
    return `${tabs}<div class="card">${empty(msg)}</div>`;
  }
  const s = await getSettings(env);
  const plats = await targets(env);
  const names = await labelMap(env);
  const defaults = new Set((s.auto_targets ?? "").split(",").filter(Boolean));
  const isDefault = (k: string, ready: boolean) => ready && (defaults.size ? defaults.has(k) : true);
  return tabs + results.map((p) => {
    const sched: [string, string][] = p.sched ? String(p.sched).split(",").map((x: string) => x.split("|") as [string, string]) : [];
    const doneOn = new Set(sched.filter(([, st]) => st === "pending" || st === "running" || st === "done").map(([k]) => k));
    const pills = sched.map(([k, st]) => `<span class="pill ${SCHED_PILL[st]?.[1] ?? ""}">${esc(names[k] ?? k)}: ${SCHED_PILL[st]?.[0] ?? esc(st)}</span>`).join(" ");
    const boxes = plats.map((t) => {
      const taken = doneOn.has(t.key);
      return `<label title="${taken ? "Đã có lịch hoặc đã đăng thật" : t.ready ? "" : "Chưa có khoá"}"><input type="checkbox" name="platform" value="${esc(t.key)}"${!taken && isDefault(t.key, t.ready) ? " checked" : ""}${taken || !t.ready ? " disabled" : ""}> ${esc(t.label)}</label>`;
    }).join("");
    const share = shareLinks(p.body ?? "", p.short_link ?? "").map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>`).join("");
    const primary = cur === "draft" ? "Duyệt &amp; xếp lịch" : "Xếp lịch";
    return `<article class="card" id="p${p.id}"><div class="row sp"><div><b>${p.product_link ? `<a href="${esc(p.product_link)}" target="_blank" rel="noopener">${esc(p.product_name ?? "Sản phẩm")}</a>` : esc(p.product_name ?? "Sản phẩm")}</b>
<br><small>Bài #${p.id} · kênh ${esc(p.channel)} · giá kiểm tra ${esc(vnDate(p.checked_at))}</small></div><div class="row">${pills}</div></div>
<form method="post" action="/posts/${p.id}/queue"><input type="hidden" name="tab" value="${cur}">
<textarea name="body" aria-label="Nội dung bài">${esc(p.body)}</textarea>
${linkPanel(p)}
${plats.length ? `<fieldset><legend>Đăng lên</legend><div class="chk">${boxes}</div></fieldset>` : `<p class="mut">Chưa có nơi đăng. <a href="/social">Kết nối mạng xã hội</a></p>`}
<div class="row"><button name="mode" value="slot" title="Tự chọn khung giờ trống gần nhất">${primary}</button>
<button class="g" name="mode" value="now" data-confirm="Đăng ngay lên các nơi đã chọn?">Đăng ngay</button>
<button class="g" name="mode" value="save">Lưu</button>
<button class="g" name="mode" value="ai" title="AI viết lại nội dung, giữ link và giá">${icon("spark")} AI viết lại</button>
<details class="inline"><summary>Hẹn giờ cụ thể</summary><div class="row"><input type="datetime-local" name="when" aria-label="Giờ đăng (giờ Việt Nam)" style="flex:0 1 230px"><button class="g" name="mode" value="time">Hẹn giờ</button></div></details>
<span style="margin-left:auto"></span><button class="g d" name="mode" value="remove" data-confirm="Xoá bài này và huỷ các lịch chưa đăng?">Xoá</button></div></form>
<form method="post" action="/posts/${p.id}/link" id="lk${p.id}" class="inline"></form>
<details><summary>Chia sẻ tay (Zalo, X, LinkedIn...)</summary><div class="sh">${share}</div></details></article>`;
  }).join("");
}

// ================= Lịch đăng =================

export async function schedulePage(env: Env) {
  await ensureScheduleTable(env);
  const q = (sql: string) => env.DB.prepare(sql).all<any>();
  const { results: up } = await q(`SELECT s.*, p.body FROM schedules s LEFT JOIN posts p ON p.id=s.post_id WHERE s.status IN ('pending','running') ORDER BY s.run_at LIMIT 200`);
  const { results: bad } = await q(`SELECT s.*, p.body FROM schedules s LEFT JOIN posts p ON p.id=s.post_id WHERE s.status='failed' ORDER BY COALESCE(s.done_at, s.run_at) DESC LIMIT 30`);
  const { results: past } = await q(`SELECT s.* FROM schedules s WHERE s.status IN ('done','dry','cancelled') ORDER BY COALESCE(s.done_at, s.run_at) DESC LIMIT 40`);
  const names = await labelMap(env);
  const day = (t: number) => new Date((t + 7 * 3600) * 1000).toLocaleDateString("vi-VN", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit" });
  const hm = (t: number) => new Date((t + 7 * 3600) * 1000).toISOString().slice(11, 16);
  let lastDay = "";
  const upRows = (up ?? []).map((r) => {
    const d = day(r.run_at);
    const sep = d !== lastDay ? `<tr><td colspan="4" class="day">${esc(d)}</td></tr>` : "";
    lastDay = d;
    return `${sep}<tr><td>${hm(r.run_at)}</td><td>${esc(names[r.platform] ?? r.platform)}</td><td><a href="/posts?s=approved">#${r.post_id}</a> <small>${esc(String(r.body ?? "").slice(0, 70))}</small>${r.last_error ? `<br><small>${esc(r.last_error)}</small>` : ""}</td>
<td class="n">${r.status === "pending" ? act(`/schedule/${r.id}/cancel`, "Huỷ", "g sm") : '<span class="pill acc">đang đăng</span>'}</td></tr>`;
  }).join("");
  const badCard = bad?.length ? `<div class="card" id="loi"><h2>Lỗi cần xem <span class="pill bad">${bad.length}</span></h2><div class="tw"><table>${bad.map((r) =>
    `<tr><td><small>${esc(vnDate(r.done_at ?? r.run_at))}</small></td><td>${esc(names[r.platform] ?? r.platform)}</td><td>#${r.post_id} <small>${esc(String(r.body ?? "").slice(0, 50))}</small><br><span class="err">${esc(r.last_error ?? "")}</span></td>
<td class="n">${act(`/schedule/${r.id}/retry`, "Thử lại", "sm")}</td></tr>`).join("")}</table></div></div>` : "";
  return `${badCard}<div class="card"><h2>Sắp đăng <span class="pill">${up?.length ?? 0}</span></h2>${upRows
    ? `<div class="tw"><table><tr><th>Giờ</th><th>Nơi đăng</th><th>Bài</th><th></th></tr>${upRows}</table></div>`
    : empty(`Chưa có lịch. Vào <a href="/posts">Bài viết</a>, tick nơi đăng rồi bấm "Duyệt &amp; xếp lịch".`)}</div>
<div class="card" id="da-chay"><h2>Đã chạy</h2>${past?.length ? `<div class="tw"><table><tr><th>Lúc</th><th>Nơi đăng</th><th>Bài</th><th>Kết quả</th></tr>${past.map((r) =>
    `<tr><td><small>${esc(vnDate(r.done_at ?? r.run_at))}</small></td><td>${esc(names[r.platform] ?? r.platform)}</td><td>#${r.post_id}</td><td><span class="pill ${SCHED_PILL[r.status]?.[1] ?? ""}">${SCHED_PILL[r.status]?.[0] ?? (r.status === "cancelled" ? "đã huỷ" : esc(r.status))}</span>${r.external_url ? ` <a href="${esc(r.external_url)}" target="_blank" rel="noopener noreferrer">xem bài</a>` : ""}</td></tr>`).join("")}</table></div>` : empty("Chưa có bài nào chạy.")}</div>`;
}

// ================= Đơn & hoa hồng =================

/** Kết quả lần gọi thử Affiliate Open API gần nhất (khoá SHOPEE_APP_ID / SHOPEE_SECRET của tài khoản affiliate của anh). */
async function affCard(env: Env) {
  const s = await getSettings(env);
  let snap: { at: number; results: { api: string; ok: boolean; code?: number; message: string; ms: number }[] } | null = null;
  try { snap = s.aff_last_check ? JSON.parse(s.aff_last_check) : null; } catch { snap = null; }
  const keys = !!(env.SHOPEE_APP_ID && env.SHOPEE_SECRET);
  const head = keys ? '<span class="pill ok">Đã có khoá</span>' : '<span class="pill warn">Chưa có SHOPEE_APP_ID / SHOPEE_SECRET</span>';
  const hint = `<p class="mut" style="margin-top:-4px">Link affiliate, tìm sản phẩm và báo cáo hoa hồng của tài khoản affiliate của anh. Khoá lấy ở affiliate.shopee.vn → Open API sau khi Shopee duyệt. Có khoá thì bấm Kiểm tra; chạy được hết rồi đổi biến <code>MOCK</code> thành <code>0</code>.</p>`;
  const rows = snap?.results?.length ? `<p class="mut">Lần gần nhất: ${esc(vnDate(snap.at))}.</p><div class="tw"><table>${snap.results.map((r) =>
    `<tr><td><code>${esc(r.api)}</code></td><td>${r.ok ? '<span class="pill ok">Được</span>' : `<span class="pill bad">${esc(r.code ?? "Lỗi")}</span>`}</td><td><small>${esc(r.message)}</small></td></tr>`).join("")}</table></div>` : "";
  return `<div class="card"><h2>Affiliate Open API ${head} ${keys ? `<form method="post" action="/aff/check" class="inline"><button class="sm g">Kiểm tra</button></form>` : ""}</h2>${hint}${rows}</div>`;
}

export async function reportPage(env: Env, days = 30) {
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const tot = await q1(env, "SELECT COUNT(DISTINCT order_id) o, COALESCE(SUM(actual_amount),0) gmv, COALESCE(SUM(item_commission),0) c FROM conversions WHERE purchase_time>?", since);
  const by = async (col: string) => (await env.DB.prepare(
    `SELECT ${col} k, COUNT(DISTINCT order_id) o, SUM(actual_amount) gmv, SUM(item_commission) c FROM conversions
     WHERE purchase_time > ? GROUP BY ${col} ORDER BY c DESC LIMIT 30`).bind(since).all<any>()).results ?? [];
  const tbl = (title: string, rows: any[]) => `<div class="card"><h2>${title}</h2>${rows.length ? `<div class="tw"><table><tr><th></th><th class="n">Đơn</th><th class="n">Doanh số</th><th class="n">Hoa hồng</th></tr>${rows.map((r) =>
    `<tr><td>${esc(r.k || "(trống)")}</td><td class="n">${r.o}</td><td class="n">${vnd(r.gmv ?? 0)}</td><td class="n">${vnd(r.c ?? 0)}</td></tr>`).join("")}</table></div>` : empty("Chưa có đơn.")}</div>`;
  const { results: recent } = await env.DB.prepare("SELECT * FROM conversions WHERE purchase_time>? ORDER BY purchase_time DESC LIMIT 50").bind(since).all<any>();
  const tabs = `<nav class="tabs">${[7, 30, 90].map((d) => `<a href="/report?d=${d}"${d === days ? ' class="on"' : ""}>${d} ngày</a>`).join("")}</nav>`;
  const imp = `<div class="card"><h2>Nhập báo cáo đơn từ Shopee</h2><p class="mut" style="margin-top:-4px">Ở <a href="${CONVERSION_PAGE}" target="_blank" rel="noopener">Conversion Report</a> chọn khoảng ngày, bấm Export, rồi chọn file đó ở đây (CSV, tối đa 5 MB). Đơn trùng được cập nhật, không nhân đôi. Shopee cập nhật dữ liệu lúc 9 giờ sáng mỗi ngày.</p>
<form method="post" action="/report/import" enctype="multipart/form-data" class="row"><input type="file" name="file" accept=".csv,text/csv" required><button class="sm">Nhập file</button></form></div>`;
  return `${imp}${await affCard(env)}${tabs}<div class="kpi"><div><small>Đơn</small><b>${tot.o}</b></div><div><small>Doanh số</small><b>${vnd(tot.gmv)}</b></div><div><small>Hoa hồng ước tính</small><b>${vnd(tot.c)}</b></div></div>
<p class="mut" style="margin-top:-4px">Hoa hồng là số Shopee báo, chưa trừ thuế và đơn huỷ. Báo cáo tự cập nhật lúc 23:30 mỗi ngày.</p>
<div class="grid2">${tbl("Theo kênh (sub1)", await by("sub1"))}${tbl("Theo ngách (sub2)", await by("sub2"))}</div><div style="height:14px"></div>
${tbl("Theo bài (sub3)", await by("sub3"))}
<div class="card"><h2>Đơn gần đây</h2>${recent?.length ? `<div class="tw"><table><tr><th>Lúc</th><th>Sản phẩm</th><th>Trạng thái</th><th class="n">Hoa hồng</th><th>sub-ID</th></tr>${recent.map((r) =>
  `<tr><td><small>${esc(vnDate(r.purchase_time))}</small></td><td>${esc(r.item_name)}</td><td>${esc(r.order_status)}</td><td class="n">${vnd(r.item_commission)}</td><td><small>${esc(r.utm_content)}</small></td></tr>`).join("")}</table></div>` : empty("Chưa có đơn trong khoảng này.")}</div>`;
}

// ================= Chiến dịch =================

const POST_ST: Record<string, [string, string]> = { draft: ["nháp", ""], approved: ["đã duyệt", "acc"], posted: ["đã đăng", "ok"], removed: ["đã xoá", "bad"] };
const countdown = (at: number, now: number) => {
  if (now >= at && now < at + 86400) return '<span class="pill bad">Hôm nay</span>';
  const d = Math.ceil((at - now) / 86400);
  return `<span class="pill ${d <= 3 ? "warn" : ""}">còn ${d} ngày</span>`;
};

export async function campaignsPage(env: Env) {
  await ensurePlanTables(env);
  await ensureScheduleTable(env);
  const now = Math.floor(Date.now() / 1000);
  const s = await getSettings(env);
  const tg = await targets(env);
  const ready = tg.filter((t) => t.ready);
  const { results: plans } = await env.DB.prepare("SELECT * FROM plans WHERE status!='cancelled' ORDER BY id DESC LIMIT 12").all<any>();
  const byKey = new Map((plans ?? []).map((p) => [p.camp_key, p]));
  const ai = aiMissing(env, s);
  const aiNote = ai ? `<a class="pill" href="/settings#viet">AI: ${esc(ai)}</a>` : `<span class="pill ok">${icon("spark")} AI viết bài</span>`;

  const list = upcoming(now, 75);
  const cards = list.slice(0, Math.max(6, list.filter((c) => c.at < now + 21 * 86400).length)).map((c) => {
    const plan = byKey.get(c.key);
    const th = c.themes.map((t) => THEMES[t]).filter(Boolean);
    const kws = campaignKeywords(c, s);
    const hue = c.size === 3 ? "#ef4444" : c.size === 2 ? "#f59e0b" : "#8b5cf6";
    const n = Number(s.camp_count) || DEFAULT_COUNT[c.size];
    const action = plan
      ? `<p><a class="btn g sm" href="#plan${plan.id}">Xem plan #${plan.id}</a> <small>đã lên ${esc(vnDate(plan.created_at))}</small></p>`
      : `<form method="post" action="/campaigns/plan"><input type="hidden" name="key" value="${esc(c.key)}">
<details><summary>Từ khoá sẽ quét (${kws.length})</summary><label><textarea name="keywords" style="min-height:70px" aria-label="Từ khoá">${esc(kws.join(", "))}</textarea>
<small>Cách nhau bằng dấu phẩy, tối đa 8.</small></label><label class="row" style="flex-wrap:nowrap"><input type="checkbox" name="save" value="1"> <span>Lưu làm từ khoá mặc định cho dịp ${esc(th[0]?.name ?? "")}</span></label></details>
<div class="row"><label class="row" style="margin:0;flex-wrap:nowrap">Số bài <input type="number" name="count" min="1" max="12" value="${n}" style="width:70px;flex:0 0 70px"></label>
<button title="Quét đúng từ khoá dịp, chọn sản phẩm tốt và viết bài nháp có giờ đăng dự kiến">${icon("flame")} Lên plan</button></div></form>`;
    return `<div class="card camp" id="c${esc(c.key)}" style="--h:${hue}"><h2><span>${esc(c.name)}</span><span class="row">${countdown(c.at, now)}<span class="pill acc">${SIZE_LABEL[c.size]}</span></span></h2>
<p class="mut" style="margin:-6px 0 8px">${esc(vnDay(c.at))}${c.note ? ` · ${esc(c.note)}` : ""}</p>
<div class="row" style="margin-bottom:6px">${th.flatMap((t) => t.niches).filter((x, i, a) => a.indexOf(x) === i).slice(0, 5).map((x) => `<span class="pill">${esc(x)}</span>`).join("")}</div>
<small>${esc(th[0]?.tip ?? "")}</small>${action}</div>`;
  }).join("");

  const names = await labelMap(env);
  const planCards = await Promise.all((plans ?? []).map(async (p) => {
    const { results: rows } = await env.DB.prepare(
      `SELECT x.*, po.status, po.body, o.product_name,
        (SELECT COUNT(*) FROM schedules s WHERE s.post_id=x.post_id AND s.status IN ('pending','running','done','dry')) sch
       FROM plan_posts x JOIN posts po ON po.id=x.post_id LEFT JOIN offers o ON o.item_id=po.item_id WHERE x.plan_id=? ORDER BY x.run_at`,
    ).bind(p.id).all<any>();
    const live = (rows ?? []).filter((r) => r.status !== "removed");
    const want = new Set(String(p.targets ?? "").split(",").filter(Boolean));
    const boxes = tg.map((t) => `<label><input type="checkbox" name="platform" value="${esc(t.key)}"${t.ready && (want.size ? want.has(t.key) : true) ? " checked" : ""}${t.ready ? "" : " disabled"}> ${esc(t.label)}</label>`).join("");
    const queued = live.filter((r) => r.sch > 0).length;
    const table = live.length ? `<div class="tw"><table><tr><th>Giờ dự kiến</th><th>Giai đoạn</th><th>Bài</th><th></th></tr>${live.map((r) =>
      `<tr><td>${esc(ddmm(r.run_at))} <b>${esc(hhmm(r.run_at))}</b></td><td><span class="pill ${r.phase === "peak" ? "bad" : r.phase === "last" ? "warn" : ""}">${PHASE_LABEL[r.phase as "peak"] ?? esc(r.phase)}</span></td>
<td><a href="/posts?s=${r.status === "posted" ? "posted" : r.status === "approved" ? "approved" : "draft"}#p${r.post_id}">#${r.post_id}</a> ${esc(r.product_name ?? "")}<br><small>${esc(String(r.body ?? "").split("\n")[0].slice(0, 90))}</small></td>
<td class="n"><span class="pill ${POST_ST[r.status]?.[1] ?? ""}">${r.sch ? "đã xếp lịch" : POST_ST[r.status]?.[0] ?? esc(r.status)}</span></td></tr>`).join("")}</table></div>` : empty("Plan không còn bài nào.");
    return `<div class="card" id="plan${p.id}"><h2><span>Plan #${p.id}: ${esc(p.name)} <small class="mut">${esc(vnDay(p.camp_at))}</small></span>
<span class="pill ${queued && queued === live.length ? "ok" : "warn"}">${queued}/${live.length} bài đã xếp lịch</span></h2>
${p.note ? `<p class="mut">${esc(p.note)}</p>` : ""}<small>Từ khoá: ${esc(String(p.keywords ?? "").replace(/,/g, ", "))}</small>${table}
<form method="post" action="/plans/${p.id}/queue"><fieldset><legend>Đăng lên</legend>${tg.length ? `<div class="chk">${boxes}</div>` : '<p class="mut">Chưa có nơi đăng. <a href="/social">Kết nối</a></p>'}</fieldset>
<div class="row"><button data-confirm="Duyệt và xếp lịch các bài của plan này đúng giờ dự kiến lên các nơi đã chọn?${env.DRY_RUN !== "0" ? " Đang ở chế độ thử nên chưa đăng thật." : ""}" data-ok="Xếp lịch">Duyệt &amp; xếp lịch cả plan</button>
<button class="g" formaction="/plans/${p.id}/ai" title="AI viết lại các bài nháp trong plan">${icon("spark")} AI viết lại cả plan</button>
<span style="margin-left:auto"></span><button class="g d" formaction="/plans/${p.id}/cancel" data-confirm="Huỷ plan này? Bài nháp bị xoá, lịch chưa đăng bị huỷ." data-ok="Huỷ plan">Huỷ plan</button></div></form></div>`;
  }));

  const year = upcoming(now, 366).filter((c) => c.size >= 2).map((c) =>
    `<tr><td>${esc(vnDay(c.at))}</td><td>${esc(c.name)}</td><td><span class="pill">${SIZE_LABEL[c.size]}</span></td><td><small>${esc(c.themes.map((t) => THEMES[t]?.name).filter(Boolean).join(", "))}</small></td></tr>`).join("");
  const how = `<div class="flow">${aiNote}<span>Lên plan: quét từ khoá dịp → chọn sản phẩm tốt, khác shop → AI viết bài theo giai đoạn (hâm nóng, mở sale 0H/12H/20H, giờ chót) → anh duyệt cả plan</span></div>`;
  return `${how}<div class="grid2">${cards}</div><div style="height:14px"></div>
${planCards.length ? `<h2>Plan đã lên</h2>${planCards.join("")}` : ""}
<div class="card"><details><summary>Lịch các dịp lớn 12 tháng tới (${LEAD_DAYS[3]} ngày trước siêu sale là lúc nên lên plan)</summary><div class="tw"><table><tr><th>Ngày</th><th>Dịp</th><th>Cỡ</th><th>Nhóm hàng</th></tr>${year}</table></div></details></div>`;
}

// ================= Cài đặt =================

export type SettingType = "text" | "number" | "bool" | "targets" | "select" | "url";
export interface SettingDef { key: string; label: string; type: SettingType; hint?: string; min?: number; max?: number; def?: string; options?: [string, string][] }
export const SETTING_GROUPS: { id: string; title: string; intro: string; items: SettingDef[] }[] = [
  { id: "tim", title: "Tìm sản phẩm", intro: "Mỗi 2 giờ ứng dụng tìm sản phẩm theo các từ khoá này và giữ lại sản phẩm đạt điều kiện.", items: [
    { key: "keywords", label: "Từ khoá", type: "text", hint: "Cách nhau bằng dấu phẩy, ví dụ: khăn giấy, túi thơm" },
    { key: "min_rating", label: "Đánh giá tối thiểu", type: "number", min: 0, max: 5, def: "4.7" },
    { key: "min_sales", label: "Lượt bán tối thiểu", type: "number", min: 0, max: 1000000, def: "100" },
    { key: "per_run", label: "Số sản phẩm mỗi từ khoá mỗi lần quét", type: "number", min: 1, max: 50, def: "20" },
    { key: "xtra_only", label: "Chỉ lấy sản phẩm có hoa hồng Xtra của shop", type: "bool" },
  ] },
  { id: "viet", title: "Viết bài", intro: "Bài được viết theo mẫu có sẵn, hoặc nhờ AI viết lại nếu anh bật và đặt khoá AI.", items: [
    { key: "link_mode", label: "Cách lấy link affiliate khi chưa có Open API", type: "select", def: "manual", options: [["manual", "Dán link tay từ trang Custom Link"], ["mock", "Dữ liệu giả để chạy thử"]],
      hint: "Shopee không cấp Open API cho tài khoản thường. Có khoá SHOPEE_APP_ID/SHOPEE_SECRET và MOCK=0 thì app tự tạo link." },
    { key: "niche", label: "Mã ngách (sub2)", type: "text", hint: "Chỉ chữ và số, dùng để xem hoa hồng theo ngách" },
    { key: "channels", label: "Mã kênh (sub1)", type: "text", hint: "Mã đầu tiên dùng cho bài mới. Ví dụ: fb,th,tg,zl" },
    { key: "ai_provider", label: "AI viết bài", type: "select", def: "off", options: [["off", "Tắt, dùng mẫu có sẵn"], ["openai", "API kiểu OpenAI (9router, Hermes agent...)"], ["dify", "App Dify"]],
      hint: "AI lỗi hoặc chậm thì bài tự dùng mẫu, không bị bỏ." },
    { key: "ai_base_url", label: "Địa chỉ API kiểu OpenAI", type: "url", hint: "Ví dụ https://9router.ainextbrain.com/v1 hoặc địa chỉ Hermes agent (cổng 8642, qua https). Khoá đặt ở LLM_API_KEY." },
    { key: "ai_model", label: "Tên model", type: "text", hint: "Ví dụ tên model hoặc combo trong 9router; Hermes agent dùng hermes-agent." },
    { key: "dify_base_url", label: "Địa chỉ API Dify", type: "url", def: "https://api.dify.ai/v1", hint: "Dify tự cài: https://ten-mien-dify/v1. Khoá app đặt ở DIFY_API_KEY. Tự nhận app chat, agent, chatflow, text generator hay workflow." },
    { key: "ai_style", label: "Giọng văn, yêu cầu thêm cho AI", type: "text", hint: "Ví dụ: xưng mình, gọi khách là bạn, vui vẻ, hợp mẹ bỉm sữa" },
  ] },
  { id: "chien-dich", title: "Chiến dịch", intro: "Lên plan theo lịch sale Shopee ở trang Chiến dịch. Plan chỉ tạo bài nháp có giờ dự kiến, anh duyệt rồi mới xếp lịch.", items: [
    { key: "camp_count", label: "Số sản phẩm mỗi plan", type: "number", min: 0, max: 12, def: "0", hint: "0 = tự theo cỡ dịp: siêu sale 8, dịp lớn 6, dịp nhỏ 4." },
    { key: "camp_mix", label: "Trộn thêm 2 từ khoá của anh (ở mục Tìm sản phẩm) vào từ khoá dịp", type: "bool", def: "1" },
    { key: "camp_auto", label: "Tự lên plan nháp trước mỗi dịp lớn (7 ngày trước siêu sale, 4 ngày trước dịp lớn)", type: "bool" },
  ] },
  { id: "tu-dong", title: "Tự động", intro: "Sau mỗi lần quét, ứng dụng tự chọn sản phẩm điểm cao (khác shop nhau, chưa có bài trong 14 ngày) để tạo bài.", items: [
    { key: "auto_draft", label: "Số bài tự tạo sau mỗi lần quét", type: "number", min: 0, max: 20, def: "0", hint: "0 = tắt. Đang có từ 30 bài nháp chờ duyệt thì tạm dừng tạo thêm." },
    { key: "auto_schedule", label: "Tự duyệt và xếp lịch bài tự tạo (không chờ anh duyệt)", type: "bool" },
    { key: "auto_targets", label: "Nơi đăng mặc định", type: "targets", hint: "Dùng cho bài tự tạo và được tick sẵn ở trang Bài viết. Không chọn nơi nào = mọi nơi đã sẵn sàng." },
    { key: "post_slots", label: "Khung giờ đăng (giờ Việt Nam)", type: "text", def: "09:00,20:00", hint: "Ví dụ: 09:00,12:30,20:00. Bài xếp lịch tự động vào giờ trống gần nhất, cách nhau ít nhất 30 phút." },
    { key: "max_per_day", label: "Số bài tối đa mỗi ngày cho mỗi nơi đăng", type: "number", min: 1, max: 50, def: "6", hint: "Vượt quá thì bài tự dời sang ngày hôm sau." },
  ] },
];
export const SETTING_DEFS = SETTING_GROUPS.flatMap((g) => g.items);

export async function settingsPage(env: Env) {
  const s = await getSettings(env);
  const tg = await targets(env);
  const field = (d: SettingDef) => {
    const v = s[d.key] ?? d.def ?? "";
    if (d.type === "bool") return `<label class="row" style="flex-wrap:nowrap"><input type="checkbox" name="${d.key}" value="1"${v === "1" ? " checked" : ""}> <span>${esc(d.label)}</span></label>`;
    if (d.type === "targets") {
      const want = new Set(v.split(",").filter(Boolean));
      return `<fieldset><legend>${esc(d.label)}</legend>${tg.length ? `<div class="chk">${tg.map((t) => `<label><input type="checkbox" name="${d.key}" value="${esc(t.key)}"${want.has(t.key) ? " checked" : ""}> ${esc(t.label)}${t.ready ? "" : " <small>(chưa có khoá)</small>"}</label>`).join("")}</div>` : '<p class="mut">Chưa có nơi đăng. <a href="/social">Kết nối</a></p>'}<small>${esc(d.hint ?? "")}</small></fieldset>`;
    }
    if (d.type === "select") return `<label>${esc(d.label)}<select name="${d.key}">${(d.options ?? []).map(([k, t]) => `<option value="${esc(k)}"${k === (d.key === "ai_provider" ? aiProvider(s) : v) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>${d.hint ? `<small>${esc(d.hint)}</small>` : ""}</label>`;
    const num = d.type === "number" ? ` type="number" step="any"${d.min !== undefined ? ` min="${d.min}"` : ""}${d.max !== undefined ? ` max="${d.max}"` : ""}` : "";
    return `<label>${esc(d.label)}<input name="${d.key}" value="${esc(v)}"${num}${d.type === "url" ? ' type="url" placeholder="https://..."' : ""}>${d.hint ? `<small>${esc(d.hint)}</small>` : ""}</label>`;
  };
  const groups = SETTING_GROUPS.map((g) => `<div class="card" id="${g.id}"><h2>${g.title}</h2><p class="mut" style="margin-top:-4px">${esc(g.intro)}</p>${g.items.map(field).join("")}</div>`).join("");
  const mode = `<div class="card" id="che-do"><h2>Chế độ chạy</h2><ul class="steps">
<li><span><b>Link affiliate</b><br><small>${{ api: "Tự tạo link và kéo báo cáo qua Affiliate Open API.", manual: "Dán link tay: thêm sản phẩm ở trang Sản phẩm, tạo link ở Custom Link rồi dán vào bài, nhập file báo cáo ở trang Đơn & hoa hồng.", mock: "Đang dùng dữ liệu giả để chạy thử (đổi ở mục Viết bài)." }[linkMode(env, s)]}</small></span><span class="pill ${linkMode(env, s) === "mock" ? "warn" : "ok"}">${{ api: "API", manual: "Dán tay", mock: "Giả" }[linkMode(env, s)]}</span></li>
<li><span><b>Đăng bài</b><br><small>${env.DRY_RUN !== "0" ? "Chế độ thử: lịch vẫn chạy nhưng không đăng thật. Khi đã kiểm tra kết nối ổn, đổi DRY_RUN thành 0." : "Đang đăng thật lên các nơi đã kết nối."}</small></span>${env.DRY_RUN !== "0" ? '<span class="pill warn">Thử</span>' : '<span class="pill ok">Thật</span>'}</li></ul>
<small>Hai biến MOCK và DRY_RUN đổi ở Cloudflare: Worker → Settings → Variables and secrets. Deploy từ GitHub không ghi đè.</small></div>`;
  return `<form method="post" action="/settings">${groups}<div class="card row sp" style="position:sticky;bottom:10px;z-index:3"><small>Thay đổi có hiệu lực ngay ở lần chạy tự động tiếp theo.</small><button>Lưu cài đặt</button></div></form>
<div class="card" id="thu-ai"><h2>Thử AI viết bài <span class="pill ${aiMissing(env, s) ? "warn" : "ok"}">${esc(aiMissing(env, s) || "Sẵn sàng")}</span></h2>
<p class="mut" style="margin-top:-4px">Gửi 1 sản phẩm mẫu để xem nối đúng chưa. Lưu cài đặt trước rồi mới bấm thử. Nút so sánh gửi cùng sản phẩm cho cả 9router và Dify, rồi đặt 2 bài cạnh nhau kèm thời gian trả lời để anh chọn cách hợp hơn.</p>
<div class="row">${act("/ai/test", `${icon("spark")} Thử cách đang chọn`, "g")}<form method="post" action="/ai/test" class="inline"><input type="hidden" name="which" value="both"><button class="g">${icon("spark")} So sánh 9router và Dify</button></form></div>
${await aiSamples(env)}</div>
${mode}<div id="khoa">${await keysCard(env)}</div>`;
}

async function aiSamples(env: Env) {
  const { results } = await env.DB.prepare("SELECT started_at, ok, message FROM runs WHERE job='ai' AND message LIKE 'Thử AI%' ORDER BY id DESC LIMIT 2").all<{ started_at: number; ok: number; message: string }>();
  if (!results?.length) return "";
  return `<div class="grid2" style="margin-top:12px">${results.map((r) => {
    const [head, ...body] = r.message.split("\n");
    return `<div class="card" style="margin:0"><b>${esc(head.replace(/^Thử AI · /, ""))}</b> <small class="mut">${esc(ago(r.started_at))}</small>${body.length ? `<pre style="white-space:pre-wrap;margin:8px 0 0;font:inherit">${esc(body.join("\n"))}</pre>` : ""}</div>`;
  }).join("")}</div>`;
}

// ================= Nhật ký =================

export async function logsPage(env: Env, onlyErr = false) {
  const { results } = await env.DB.prepare(`SELECT * FROM runs ${onlyErr ? "WHERE ok=0" : ""} ORDER BY id DESC LIMIT 150`).all<any>();
  const tabs = `<nav class="tabs"><a href="/logs"${onlyErr ? "" : ' class="on"'}>Tất cả</a><a href="/logs?f=err"${onlyErr ? ' class="on"' : ""}>Chỉ lỗi</a></nav>`;
  return `${tabs}<div class="card">${results?.length ? runsTable(results) : empty("Chưa có gì.")}</div>`;
}

const runsTable = (rows: any[]) => `<div class="tw"><table><tr><th>Lúc</th><th>Việc</th><th>Kết quả</th></tr>${rows.map((r) =>
  `<tr><td><small>${esc(vnDate(r.started_at))}</small></td><td>${esc(JOB_NAMES[r.job] ?? r.job)}</td><td>${r.ok ? "" : '<span class="pill bad">Lỗi</span> '}${esc(r.message)}</td></tr>`).join("")}</table></div>`;

// ================= Khoá =================

/** Bảng tên khoá trên Cloudflare: chỉ cho biết đã đặt hay chưa, không bao giờ hiện giá trị. */
export async function keysCard(env: Env) {
  const raw = env as unknown as Record<string, unknown>;
  const hasPages = (await listAccounts(env, "fb")).length > 0;
  const manualFb = (k: string) => hasPages && (k === "FB_PAGE_ID" || k === "FB_PAGE_TOKEN");
  const st = (k: string) => !isUnset(raw[k]) ? '<span class="pill ok">Đã đặt</span>' : manualFb(k) ? '<span class="pill">Không cần</span>' : '<span class="pill">Chưa đặt</span>';
  const rows = [["ADMIN_TOKEN", "Mã đăng nhập trang này"], ...SECRET_KEYS].map(([k, d]) => `<tr><td><code>${k}</code><br><small>${esc(d)}</small></td><td class="n">${st(k)}</td></tr>`).join("");
  return `<div class="card"><h2>Khoá trên Cloudflare</h2><details><summary>Xem ${SECRET_KEYS.length + 1} khoá</summary><div class="tw"><table>${rows}</table></div></details>
<small>Giá trị khoá không bao giờ hiện ở đây. Điền giá trị thật ở Cloudflare: Worker → Settings → Variables and secrets → sửa khoá (loại Secret). Khoá có giá trị tạm <code>CHUA_DAT</code> được coi như chưa đặt.</small></div>`;
}

// ================= Kết nối =================

const accRows = (p: OAuthPlatform, rows: Awaited<ReturnType<typeof listAccounts>>) => rows.length
  ? `<div class="tw"><table>${rows.map((a) => `<tr><td>${esc(a.name)}<br><small>ID ${esc(a.ext_id)} · cập nhật ${esc(ago(a.updated_at))}</small></td>
<td class="n">${p === "fb" ? `${a.selected ? '<span class="pill ok">Dùng để đăng</span> ' : ""}<form method="post" action="/social/acc/${a.id}/toggle" class="inline"><button class="sm${a.selected ? " g" : ""}">${a.selected ? "Bỏ chọn" : "Dùng để đăng"}</button></form>` : ""}
<form method="post" action="/social/acc/${a.id}/remove" class="inline"><button class="g sm d" data-confirm="Gỡ ${esc(a.name)} khỏi ứng dụng?">Gỡ</button></form></td></tr>`).join("")}</table></div>`
  : `<p class="mut">Chưa kết nối.</p>`;

export async function socialPage(env: Env, origin: string) {
  const card = async (p: OAuthPlatform, intro: string, extra: string) => {
    const rows = await listAccounts(env, p);
    const btn = oauthReady(env, p)
      ? `<a class="btn${rows.length ? " g sm" : ""}" href="/oauth/${p}/start">${rows.length ? "Đăng nhập lại / thêm" : `Đăng nhập ${OAUTH_NAMES[p]}`}</a>`
      : `<span class="pill">Cần ${esc(oauthKeys[p])}</span>`;
    return `<div class="card"><h2>${OAUTH_NAMES[p]} ${btn}</h2><p class="mut" style="margin-top:-4px">${intro}</p>${accRows(p, rows)}
<details><summary>Cách tạo app ${OAUTH_NAMES[p]}</summary><small>${extra}<br>Redirect URI cần khai báo: <code>${esc(redirectUri(origin, p))}</code></small></details></div>`;
  };
  const tg = await targets(env);
  const ready = tg.filter((t) => t.ready);
  const summary = `<div class="card"><h2>Nơi đăng đang dùng <span class="pill ${ready.length ? "ok" : "warn"}">${ready.length} sẵn sàng</span></h2>${ready.length
    ? `<div class="row">${ready.map((t) => `<span class="pill acc">${esc(t.label)}</span>`).join("")}</div>`
    : '<p class="mut">Chưa có nơi đăng nào. Đăng nhập Facebook bên dưới rồi bấm "Dùng để đăng" cho Page muốn dùng.</p>'}</div>`;
  const fb = await card("fb", "Đăng nhập Facebook, ứng dụng lấy các Page anh quản lý. Page nào bật \"Dùng để đăng\" sẽ hiện ở trang Bài viết.",
    "Vào developers.facebook.com → My Apps → Create App (loại Business) → thêm Facebook Login for Business → Settings: dán Redirect URI bên dưới vào Valid OAuth Redirect URIs. Lấy App ID và App Secret ở App settings → Basic, đặt vào FB_APP_ID và FB_APP_SECRET. Quyền cần: pages_show_list, pages_manage_posts, pages_read_engagement.");
  const yt = await card("yt", "API YouTube chỉ cho tải video lên, không đăng bài chữ hay link, nên kênh được lưu sẵn để dùng khi ứng dụng có video.",
    "Vào console.cloud.google.com → tạo project → bật YouTube Data API v3 → OAuth consent screen (External, thêm email của anh vào Test users) → Credentials → OAuth client ID loại Web application, dán Redirect URI bên dưới. Đặt Client ID và Client Secret vào GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET.");
  const other = (["th", "tg"] as const).map((k) => `<tr><td>${esc(PLATFORMS[k])}</td><td class="n">${configured(env, k) ? '<span class="pill ok">Đã có khoá</span>' : `<small>Cần ${esc(missingKeys[k])}</small>`}</td></tr>`).join("");
  return `${summary}<div class="grid2">${fb}${yt}</div><div style="height:14px"></div>
<div class="card"><h2>Threads và Telegram</h2><p class="mut" style="margin-top:-4px">Hai nơi này dùng khoá đặt trên Cloudflare (xem ở <a href="/settings#khoa">Cài đặt</a>).</p><div class="tw"><table>${other}</table></div></div>`;
}

/** Trang chuyển tiếp sau khi Facebook/Google trả về (để cookie đăng nhập được gửi lại). */
export function bouncePage(msg: string, back = "/social") {
  const n = nonce();
  const to = `${back}?m=${encodeURIComponent(msg)}`;
  return html(`${head("Đang quay lại", n).replace("</head>", `<meta http-equiv="refresh" content="0;url=${esc(to)}"></head>`)}<body><main class="lg"><div class="card">
<p>${esc(msg)}</p><p><a href="${esc(to)}">Quay lại</a></p></div></main></body></html>`, n);
}

// ================= Shopee AMS =================

export interface AmsSnapshot { at: number; shopId: number; results: CheckResult[] }

const pct = (v: unknown) => (v === undefined || v === null ? "" : `${v}%`);
const day = (t: unknown) => (typeof t === "number" && t > 0 ? (t >= 32503651199 ? "không hạn" : new Date(t * 1000).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })) : "");

export async function amsPage(env: Env, origin: string) {
  const keys = amsReady(env);
  const shop = keys ? await connectedShop(env) : null;
  const s = await getSettings(env);
  let snap: AmsSnapshot | null = null;
  try { snap = s.ams_last_check ? JSON.parse(s.ams_last_check) : null; } catch { snap = null; }
  const redirect = redirectFor(env, origin);

  const step1 = keys ? '<span class="pill ok">Đã đặt</span>' : '<span class="pill warn">Chưa đặt</span>';
  const step2 = shop
    ? `<span class="pill ok">Shop ${shop.shop_id}</span> <small>token tự làm mới, cấp quyền lại trước ${esc(day(shop.refresh_expires_at))}</small>`
    : '<span class="pill warn">Chưa cấp quyền</span>';
  const setup = `<div class="card"><h2>Thiết lập</h2><div class="tw"><table>
<tr><td>1. Khoá app AMS trên Cloudflare<br><small><code>SHOPEE_OP_PARTNER_ID</code>, <code>SHOPEE_OP_PARTNER_KEY</code> (Live Partner ID và Live API Partner Key của app "opalina affiliate")</small></td><td class="n">${step1}</td></tr>
<tr><td>2. Shop cấp quyền cho app<br><small>Đăng nhập bằng tài khoản chủ shop Opalina trên trang Shopee mở ra.</small></td><td class="n">${step2}
${keys ? `<a class="btn sm${shop ? " g" : ""}" href="/oauth/shopee/start">${shop ? "Cấp quyền lại" : "Cấp quyền shop"}</a>` : ""}</td></tr>
<tr><td>3. Shop đồng ý điều khoản AMS<br><small>Kênh Người Bán → Marketing → Tiếp thị liên kết. Chưa đồng ý thì Shopee trả lỗi "Please agree to the AMS T&amp;C".</small></td><td class="n"><small>làm trên Shopee</small></td></tr>
</table></div>
<details><summary>Shopee chuyển về đâu sau khi cấp quyền</summary><small>Địa chỉ chuyển về đang dùng: <code>${esc(redirect)}</code>.
Shopee chỉ chấp nhận tên miền khai báo ở app (Live Redirect URL Domain, hiện là opalina.vn). Nếu Shopee chuyển về một trang opalina.vn,
chép nguyên địa chỉ trên thanh trình duyệt (có <code>code=</code> và <code>shop_id=</code>) dán vào ô dưới trong 10 phút.</small>
<form method="post" action="/ams/code" class="row" style="margin-top:8px"><input name="url" placeholder="https://opalina.vn/?code=...&amp;shop_id=...&amp;state=..." style="flex:1;min-width:240px" autocomplete="off"><button class="sm">Kết nối</button></form></details>
${shop ? `<form method="post" action="/ams/forget" class="inline"><input type="hidden" name="shop_id" value="${shop.shop_id}"><button class="g sm d" data-confirm="Xoá token shop ${shop.shop_id} khỏi ứng dụng?">Xoá token khỏi ứng dụng</button></form>` : ""}</div>`;

  let body = setup;
  if (snap?.results?.length) {
    const ok = snap.results.filter((r) => r.ok && !r.skipped).length, bad = snap.results.filter((r) => !r.ok).length, sk = snap.results.filter((r) => r.skipped).length;
    const get = (api: string) => snap!.results.find((r) => r.api === api && r.ok && !r.skipped)?.data;
    const perf = get("get_shop_performance");
    const kpi = perf ? `<div class="kpi"><div><small>Doanh số qua affiliate</small><b>${esc(perf.sales ?? 0)}</b></div><div><small>Đơn</small><b>${esc(perf.orders ?? 0)}</b></div><div><small>Click</small><b>${esc(perf.clicks ?? 0)}</b></div><div><small>Hoa hồng ước tính</small><b>${esc(perf.est_commission ?? 0)}</b></div></div>
<p class="mut" style="margin-top:-4px">30 ngày đến ${esc(perf.fetched_date_range ?? "")}, đơn đã xác nhận, mọi kênh. ROI ${esc(perf.roi ?? "")}.</p>` : "";
    const items: any[] = get("get_open_campaign_added_product")?.item_list ?? [];
    const prod = `<div class="card"><h2>Sản phẩm trong Open Campaign</h2>${items.length ? `<div class="tw"><table><tr><th>Sản phẩm</th><th>Trạng thái</th><th class="n">Hoa hồng</th><th>Đến</th></tr>${items.map((i) =>
      `<tr><td>${esc(i.item_name)}<br><small>ID ${esc(i.item_id)}</small></td><td>${esc(i.campaign_status)}</td><td class="n">${esc(pct(i.commission_rate))}</td><td><small>${esc(day(i.period_end_time))}</small></td></tr>`).join("")}</table></div>` : empty("Chưa có sản phẩm nào, hoặc chưa đọc được.")}</div>`;
    const camps: any[] = get("get_targeted_campaign_list")?.campaign_list ?? [];
    const tc = `<div class="card"><h2>Targeted Campaign</h2>${camps.length ? `<div class="tw"><table><tr><th>Chiến dịch</th><th>Trạng thái</th><th class="n">Hoa hồng</th><th class="n">SP / Affiliate</th></tr>${camps.map((c) =>
      `<tr><td>${esc(c.campaign_name)}<br><small>${esc(c.campaign_source)} · đến ${esc(day(c.period_end_time))}</small></td><td>${esc(c.campaign_status)}</td><td class="n">${esc(pct(c.min_rate))}–${esc(pct(c.max_rate))}</td><td class="n">${esc(c.item_count)} / ${esc(c.affiliate_count)}</td></tr>`).join("")}</table></div>` : empty("Chưa có chiến dịch, hoặc chưa đọc được.")}</div>`;
    const rows = snap.results.map((r) => `<tr><td><code>${esc(r.api)}</code></td><td>${r.skipped ? '<span class="pill">Bỏ qua</span>' : r.ok ? '<span class="pill ok">Được</span>' : `<span class="pill bad">${esc(r.code ?? "Lỗi")}</span>`}</td><td><small>${esc(r.message)}</small></td><td class="n"><small>${r.ms ? `${r.ms} ms` : ""}</small></td></tr>`).join("");
    body += `${kpi}<div class="grid2">${prod}${tc}</div><div style="height:14px"></div>
<div class="card"><h2>Lần kiểm tra gần nhất <span class="pill ${bad ? "warn" : "ok"}">${ok} được · ${bad} lỗi · ${sk} bỏ qua</span></h2><p class="mut" style="margin-top:-4px">Shop ${esc(snap.shopId)}, lúc ${esc(vnDate(snap.at))}.</p><div class="tw"><table>${rows}</table></div></div>`;
  } else {
    body += `<div class="card">${empty(shop ? 'Bấm "Kiểm tra API AMS" để đọc thử cả ' + READ_APIS.length + " API." : "Làm xong bước 1 và 2 ở trên rồi bấm Kiểm tra.")}</div>`;
  }
  body += `<div class="card"><h2>API ghi: đang tắt</h2><p class="mut" style="margin-top:-4px">${WRITE_APIS.length} API này đổi chiến dịch thật của shop (thêm/bỏ sản phẩm, đổi % hoa hồng, tạo/kết thúc Targeted Campaign). Ứng dụng chặn cứng, chỉ bật khi anh đồng ý từng việc.</p>
<small>${WRITE_APIS.map((w) => `<code>${w}</code>`).join(" ")}</small></div>`;
  return body;
}
