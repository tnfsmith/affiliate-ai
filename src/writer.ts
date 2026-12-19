// Tạo bài nháp cho từng kênh. Không tự đăng: bài nằm ở "Bài chờ duyệt" để anh duyệt.
import { mockShortLink } from "./mock.ts";
import { productById, shortLink } from "./shopee.ts";
import { cleanSub, getSettings, logRun, nowSec, vnDate, yyyymmdd } from "./settings.ts";
import { LINK_PH, linkMode } from "./manual.ts";
import type { Env } from "./types.ts";

const DISCLOSURE = "Quảng cáo · bài có link tiếp thị liên kết Shopee";
const BANNED = [/nhất/gi, /số\s*1/gi, /cam kết/gi, /chữa/gi];

export const vnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;

export function cleanClaims(text: string) {
  return BANNED.reduce((t, re) => t.replace(re, "…"), text);
}

export interface OfferRow {
  item_id: string; product_name: string; product_link: string | null; offer_link: string | null;
  price_min: number; discount_rate: number; rating: number; sales: number;
}

const PHASE_LINE: Record<string, (n: string) => string> = {
  teaser: (n) => `Sắp tới ${n}: lưu lại, thêm vào giỏ để săn giá`,
  peak: (n) => `${n} đang diễn ra, xem giá hôm nay`,
  last: (n) => `Những giờ cuối ${n}`,
};

export function templateBody(o: OfferRow, link: string, checkedAt: number, channel: string, ctx: AiCtx = {}) {
  const lines = [
    ...(ctx.campaign ? [`🔥 ${(PHASE_LINE[ctx.phase ?? "peak"] ?? PHASE_LINE.peak)(ctx.campaign)}`] : []),
    o.product_name,
    `Giá lúc kiểm tra: ${vnd(o.price_min)}${o.discount_rate ? ` (giảm ${o.discount_rate}%)` : ""}`,
    `Đã bán: ${o.sales.toLocaleString("vi-VN")} · Đánh giá ${o.rating}/5`,
    `Xem trên Shopee: ${link}`,
    `Giá có thể đổi sau ${vnDate(checkedAt)}.`,
    DISCLOSURE,
  ];
  if (channel === "th") lines.splice(ctx.campaign ? 3 : 2, 1); // Threads: ngắn hơn
  return cleanClaims(lines.join("\n"));
}

// ---------- AI viết bài ----------
// Hai kiểu nối: (1) API kiểu OpenAI: 9router, Hermes agent (API server cổng 8642), OpenRouter, ...; (2) app Dify (chat, agent,
// chatflow, text generator hay workflow, tự nhận kiểu app). Khoá: LLM_API_KEY hoặc DIFY_API_KEY, anh tự đặt trên Cloudflare.

export interface AiCtx { campaign?: string; phase?: "teaser" | "peak" | "last"; campAt?: number; postAt?: number; noAi?: boolean }
export type AiProvider = "off" | "openai" | "dify";
export const AI_LABEL: Record<AiProvider, string> = { off: "Tắt", openai: "9router / API kiểu OpenAI", dify: "Dify agent" };

export function aiProvider(s: Record<string, string>): AiProvider {
  const p = s.ai_provider;
  if (p === "openai" || p === "dify" || p === "off") return p;
  return s.use_llm === "1" ? "openai" : "off";
}

/** Thiếu gì để AI chạy được (rỗng = đủ). Không bao giờ trả giá trị khoá. */
export function aiMissing(env: Env, s: Record<string, string>): string {
  const p = aiProvider(s);
  if (p === "off") return "AI đang tắt";
  if (p === "openai") {
    const miss = [!(env.LLM_BASE_URL || s.ai_base_url) && "địa chỉ API", !(env.LLM_MODEL || s.ai_model) && "tên model", !env.LLM_API_KEY && "khoá LLM_API_KEY"].filter(Boolean);
    return miss.length ? `Thiếu ${miss.join(", ")}` : "";
  }
  const miss = [!(s.dify_base_url || "https://api.dify.ai/v1") && "địa chỉ Dify", !env.DIFY_API_KEY && "khoá DIFY_API_KEY"].filter(Boolean);
  return miss.length ? `Thiếu ${miss.join(", ")}` : "";
}

export const SYSTEM_PROMPT = [
  "Bạn là người viết bài tiếp thị liên kết Shopee bằng tiếng Việt cho mạng xã hội. Bài ngắn, cuốn hút, đúng sự thật.",
  "Quy tắc:",
  "1. Dòng đầu là câu mở kéo người đọc dừng lại (một câu hỏi chạm vào phiền toái hằng ngày, một con số có thật trong dữ liệu, hoặc một tình huống quen thuộc), tối đa 14 chữ.",
  "2. Chỉ dùng thông tin được cho. Không bịa công dụng, thông số, quà tặng, mã giảm, số lượng còn lại hay giờ kết thúc.",
  "3. Không dùng các từ: nhất, số 1, cam kết, chữa, 100%, tuyệt đối, rẻ vô địch. Không nói về sức khoẻ hay chữa bệnh.",
  "4. Không chèn link, không ghi giá khác giá đã cho. Hệ thống tự thêm giá, link và dòng Quảng cáo ở cuối.",
  "5. Tối đa 3 emoji và 3 hashtag. Xuống dòng ngắn, dễ đọc trên điện thoại.",
  "6. Kết bằng một lời mời nhẹ nhàng, ví dụ: xem chi tiết ở link bên dưới.",
  "7. Chỉ trả về nội dung bài, không giải thích, không đặt trong ngoặc kép.",
].join("\n");

const CHANNEL_SPEC: Record<string, string> = {
  fb: "Facebook Page: 4 đến 7 dòng ngắn",
  th: "Threads: dưới 280 ký tự, 2 đến 4 dòng",
  tg: "Telegram: 3 đến 5 dòng",
};
const PHASE_HINT: Record<string, string> = {
  teaser: "Giai đoạn hâm nóng trước ngày sale: nhắc người đọc lưu lại, thêm vào giỏ để săn giá.",
  peak: "Giai đoạn đang sale: nói rõ hôm nay là dịp sale, mời xem giá ngay.",
  last: "Giai đoạn giờ chót của ngày sale: nhắc sale sắp kết thúc trong hôm nay, không bịa số giờ.",
};

/** Lời nhắn gửi AI cho 1 sản phẩm. */
export function buildPrompt(o: OfferRow, channel: string, ctx: AiCtx = {}, style = ""): string {
  const facts = [
    `Sản phẩm: ${o.product_name}`,
    `Giá lúc kiểm tra: ${vnd(o.price_min)}${o.discount_rate ? `, đang giảm ${o.discount_rate}%` : ""}`,
    `Đã bán: ${Number(o.sales).toLocaleString("vi-VN")}, đánh giá ${o.rating}/5`,
  ];
  const lines = [`Viết 1 bài ${CHANNEL_SPEC[channel] ?? CHANNEL_SPEC.fb} giới thiệu sản phẩm sau.`, ...facts];
  if (ctx.campaign) {
    lines.push(`Dịp: ${ctx.campaign}${ctx.campAt ? `, ngày ${new Date((ctx.campAt + 7 * 3600) * 1000).toISOString().slice(0, 10).split("-").reverse().slice(0, 2).join("/")}` : ""}.`);
    if (ctx.phase) lines.push(PHASE_HINT[ctx.phase]);
  }
  lines.push("Chọn 1 góc viết hợp nhất với sản phẩm: tiết kiệm thời gian, bớt một phiền toái, món quà, hoặc săn deal theo dịp.");
  if (style.trim()) lines.push(`Yêu cầu thêm của chủ kênh: ${style.trim().slice(0, 400)}`);
  return lines.join("\n");
}

/** Làm sạch câu trả lời của AI: bỏ phần suy nghĩ, khung code, link tự chèn, từ cấm. */
export function polish(text: string, max = 1500): string {
  let t = text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```[a-z]*\n?/gi, "").trim();
  t = t.replace(/^["“”']+|["“”']+$/g, "").trim();
  t = t.replace(/https?:\/\/\S+/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return cleanClaims([...t].slice(0, max).join("").trim());
}

const UA = { "Content-Type": "application/json", "User-Agent": "opl-affiliate/1.0" };
const cleanUrl = (u: string) => u.trim().replace(/\/+$/, "");

async function callOpenAi(env: Env, s: Record<string, string>, prompt: string): Promise<string> {
  const base = cleanUrl(env.LLM_BASE_URL || s.ai_base_url || "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { ...UA, Authorization: `Bearer ${env.LLM_API_KEY}` },
    body: JSON.stringify({ model: env.LLM_MODEL || s.ai_model, messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: prompt }], max_tokens: 700, temperature: 0.8, stream: false }),
    signal: AbortSignal.timeout(60000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`AI trả lỗi ${res.status}: ${raw.slice(0, 160)}`);
  let j: any;
  try { j = JSON.parse(raw); } catch { j = null; }
  const text: string | undefined = j?.choices?.[0]?.message?.content ?? sseText(raw);
  if (!text) throw new Error("AI không trả nội dung");
  return text;
}

/** Ghép nội dung từ luồng SSE (Dify streaming, hoặc API kiểu OpenAI trả stream). */
export function sseText(raw: string): string {
  let out = "", msg = "", agent = "", final = "";
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const d = line.slice(5).trim();
    if (!d || d === "[DONE]") continue;
    let e: any;
    try { e = JSON.parse(d); } catch { continue; }
    if (e.event === "error") throw new Error(`Dify báo lỗi: ${String(e.message ?? e.code ?? "").slice(0, 160)}`);
    if (e.event === "message" && typeof e.answer === "string") msg += e.answer;
    else if (e.event === "agent_message" && typeof e.answer === "string") agent += e.answer;
    else if (e.event === "text_chunk" && typeof e.data?.text === "string") out += e.data.text;
    else if (e.event === "workflow_finished") final = pickOutput(e.data?.outputs) || final;
    else if (typeof e.choices?.[0]?.delta?.content === "string") out += e.choices[0].delta.content;
  }
  // App Agent kiểu mới: agent_message là từng đoạn, rồi 1 sự kiện message mang cả bài → lấy message, không cộng dồn.
  // Chatbot/agent cũ: chỉ có một trong hai loại, mỗi sự kiện là một đoạn.
  const dify = agent && msg ? msg : msg || agent;
  return (dify || out || final).trim();
}

const pickOutput = (o: any): string => {
  if (!o || typeof o !== "object") return "";
  for (const k of ["text", "answer", "result", "output", "content"]) if (typeof o[k] === "string") return o[k];
  return String(Object.values(o).find((v) => typeof v === "string") ?? "");
};

let difyMode: { base: string; mode: string } | null = null;
async function callDify(env: Env, s: Record<string, string>, prompt: string): Promise<string> {
  const base = cleanUrl(s.dify_base_url || "https://api.dify.ai/v1");
  const auth = { ...UA, Authorization: `Bearer ${env.DIFY_API_KEY}` };
  if (difyMode?.base !== base) {
    const info = await fetch(`${base}/info`, { headers: auth, signal: AbortSignal.timeout(15000) });
    if (!info.ok) throw new Error(`Dify trả lỗi ${info.status} khi đọc thông tin app (kiểm tra địa chỉ và DIFY_API_KEY)`);
    difyMode = { base, mode: String(((await info.json()) as any).mode ?? "chat") };
  }
  const full = `${SYSTEM_PROMPT}\n\n${prompt}`;
  const user = "opl-affiliate";
  const [path, body] = difyMode.mode === "workflow"
    ? ["/workflows/run", { inputs: { query: full }, response_mode: "streaming", user }]
    : difyMode.mode === "completion"
      ? ["/completion-messages", { inputs: { query: full }, query: full, response_mode: "streaming", user }]
      : ["/chat-messages", { inputs: {}, query: full, response_mode: "streaming", user }];
  const res = await fetch(base + path, { method: "POST", headers: auth, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
  const raw = await res.text();
  if (!res.ok) throw new Error(`Dify trả lỗi ${res.status}: ${raw.slice(0, 160)}`);
  const text = sseText(raw);
  if (!text) throw new Error("Dify không trả nội dung");
  return text;
}

/** Gọi AI theo cài đặt, trả nội dung đã làm sạch. Lỗi ném ra để nơi gọi quyết định dùng mẫu thay thế. */
export async function aiWrite(env: Env, s: Record<string, string>, prompt: string, max = 1500): Promise<string> {
  const miss = aiMissing(env, s);
  if (miss) throw new Error(miss);
  let raw: string;
  try {
    raw = aiProvider(s) === "dify" ? await callDify(env, s, prompt) : await callOpenAi(env, s, prompt);
  } catch (e) {
    let m = (e as Error).name === "TimeoutError" ? "AI trả lời quá lâu" : (e as Error).message;
    for (const k of [env.LLM_API_KEY, env.DIFY_API_KEY]) if (k && k.length >= 8) m = m.split(k).join("***");
    throw new Error(m.slice(0, 300));
  }
  const text = polish(raw, max);
  if (text.length < 20) throw new Error("AI trả bài quá ngắn");
  return text;
}

const tail = (o: OfferRow, link: string, checkedAt: number) =>
  `Giá lúc kiểm tra: ${vnd(o.price_min)} (${vnDate(checkedAt)})\n${link}\n${DISCLOSURE}`;

async function aiBody(env: Env, s: Record<string, string>, o: OfferRow, link: string, checkedAt: number, ch: string, ctx: AiCtx) {
  const text = await aiWrite(env, s, buildPrompt(o, ch, ctx, s.ai_style ?? ""), ch === "th" ? 330 : 1500);
  return cleanClaims(`${text}\n\n${tail(o, link, checkedAt)}`);
}

/** Viết lại 1 bài bằng AI (nút "AI viết lại"), giữ nguyên link, giá đã kiểm tra và dòng Quảng cáo. */
export async function rewritePost(env: Env, postId: number): Promise<string> {
  const s = await getSettings(env);
  const miss = aiMissing(env, s);
  if (miss) return `Chưa dùng được AI: ${miss}. Vào Cài đặt → Viết bài.`;
  const p = await env.DB.prepare(
    `SELECT p.id, p.channel, p.short_link, p.checked_at, o.* FROM posts p JOIN offers o ON o.item_id=p.item_id WHERE p.id=? AND p.status IN ('draft','approved')`,
  ).bind(postId).first<any>();
  if (!p) return "Chỉ viết lại được bài nháp hoặc bài đã duyệt chưa đăng";
  const ctx = await planCtx(env, postId);
  try {
    const body = await aiBody(env, s, p, p.short_link ?? LINK_PH, p.checked_at ?? nowSec(), p.channel, ctx);
    await env.DB.prepare("UPDATE posts SET body=? WHERE id=?").bind(body, postId).run();
    return `AI đã viết lại bài #${postId}`;
  } catch (e) {
    const msg = `AI chưa viết được bài #${postId}: ${(e as Error).message}`;
    await logRun(env, "ai", false, msg);
    return msg;
  }
}

/** Bài nằm trong plan chiến dịch nào (để AI viết đúng dịp và giai đoạn). */
async function planCtx(env: Env, postId: number): Promise<AiCtx> {
  try {
    const r = await env.DB.prepare("SELECT p.name, p.camp_at, x.phase, x.run_at FROM plan_posts x JOIN plans p ON p.id=x.plan_id WHERE x.post_id=? ORDER BY x.plan_id DESC LIMIT 1")
      .bind(postId).first<any>();
    return r ? { campaign: r.name, campAt: r.camp_at, phase: r.phase, postAt: r.run_at } : {};
  } catch {
    return {};
  }
}

export async function createDraft(env: Env, itemId: string, channel: string, ctx: AiCtx = {}): Promise<{ ok: boolean; message: string; postId?: number; ai?: boolean }> {
  const s = await getSettings(env);
  const ch = cleanSub(channel);
  const recent = await env.DB.prepare(
    "SELECT id FROM posts WHERE item_id=? AND channel=? AND status!='removed' AND created_at>?",
  ).bind(itemId, ch, nowSec() - 7 * 86400).first();
  if (recent) return { ok: false, message: `Sản phẩm này đã có bài kênh ${ch} trong 7 ngày qua` };

  let o = await env.DB.prepare("SELECT * FROM offers WHERE item_id=?").bind(itemId).first<OfferRow>();
  if (!o) return { ok: false, message: "Không thấy sản phẩm" };
  const mode = linkMode(env, s);
  const checkedAt = nowSec();
  try {
    if (mode === "api") {
      const live = await productById(env, itemId);
      if (!live) return { ok: false, message: "Sản phẩm không còn trong chương trình tiếp thị" };
      o = { ...o, price_min: live.priceMin, discount_rate: live.priceDiscountRate, rating: live.ratingStar, sales: live.sales };
      await env.DB.prepare("UPDATE offers SET price_min=?, discount_rate=?, rating=?, sales=?, last_checked=? WHERE item_id=?")
        .bind(live.priceMin, live.priceDiscountRate, live.ratingStar, live.sales, checkedAt, itemId).run();
    }
    const ins = await env.DB.prepare(
      "INSERT INTO posts(item_id, channel, body, price_at_check, checked_at, status, created_at) VALUES(?,?,?,?,?,'draft',?)",
    ).bind(itemId, ch, "", o.price_min, checkedAt, checkedAt).run();
    const postId = Number(ins.meta.last_row_id);
    const subIds = [ch, cleanSub(s.niche ?? "aff"), `p${postId}`, yyyymmdd(checkedAt)];
    const origin = o.product_link ?? o.offer_link ?? `https://shopee.vn/product/0/${itemId}`;
    // Dán tay: để chỗ trống, anh tạo link ở trang Custom Link rồi dán vào bài (bài còn chỗ trống thì không xếp lịch được).
    const link = mode === "api" ? await shortLink(env, origin, subIds) : mode === "mock" ? mockShortLink(itemId, subIds) : LINK_PH;
    let body = "";
    if (aiProvider(s) !== "off" && !ctx.noAi) {
      body = await aiBody(env, s, o, link, checkedAt, ch, ctx).catch(async (e) => {
        await logRun(env, "ai", false, `Bài #${postId} dùng mẫu vì AI lỗi: ${(e as Error).message}`);
        return "";
      });
    }
    const ai = !!body;
    if (!body) body = templateBody(o, link, checkedAt, ch, ctx);
    await env.DB.prepare("UPDATE posts SET short_link=?, sub_ids=?, body=? WHERE id=?")
      .bind(link === LINK_PH ? null : link, subIds.join("-"), body, postId).run();
    const tail = link === LINK_PH ? ". Tạo link affiliate ở trang Custom Link rồi dán vào bài" : "";
    return { ok: true, message: `Đã tạo bài nháp #${postId} cho kênh ${ch}${ai ? " (AI viết)" : ""}${tail}`, postId, ai };
  } catch (e) {
    const msg = `Lỗi tạo bài: ${(e as Error).message}`;
    await logRun(env, "writer", false, msg);
    return { ok: false, message: msg };
  }
}
