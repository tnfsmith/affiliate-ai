// Tạo bài nháp cho từng kênh. Không tự đăng: bài nằm ở "Bài chờ duyệt" để anh duyệt.
import { mockShortLink } from "./mock.ts";
import { productById, shortLink } from "./shopee.ts";
import { cleanSub, getSettings, isMock, logRun, nowSec, vnDate, yyyymmdd } from "./settings.ts";
import type { Env } from "./types.ts";

const DISCLOSURE = "Quảng cáo · bài có link tiếp thị liên kết Shopee";
const BANNED = [/nhất/gi, /số\s*1/gi, /cam kết/gi, /chữa/gi];

export const vnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;

export function cleanClaims(text: string) {
  return BANNED.reduce((t, re) => t.replace(re, "…"), text);
}

interface OfferRow {
  item_id: string; product_name: string; product_link: string | null; offer_link: string | null;
  price_min: number; discount_rate: number; rating: number; sales: number;
}

export function templateBody(o: OfferRow, link: string, checkedAt: number, channel: string) {
  const lines = [
    o.product_name,
    `Giá lúc kiểm tra: ${vnd(o.price_min)}${o.discount_rate ? ` (giảm ${o.discount_rate}%)` : ""}`,
    `Đã bán: ${o.sales.toLocaleString("vi-VN")} · Đánh giá ${o.rating}/5`,
    `Xem trên Shopee: ${link}`,
    `Giá có thể đổi sau ${vnDate(checkedAt)}.`,
    DISCLOSURE,
  ];
  if (channel === "th") lines.splice(2, 1); // Threads: ngắn hơn
  return cleanClaims(lines.join("\n"));
}

async function llmBody(env: Env, o: OfferRow, link: string, checkedAt: number, channel: string): Promise<string | null> {
  if (!env.LLM_BASE_URL || !env.LLM_MODEL || !env.LLM_API_KEY) return null;
  const prompt = `Viết 1 bài ${channel === "th" ? "Threads dưới 300 ký tự" : "Facebook 3-5 dòng"} tiếng Việt, giọng gần gũi, giới thiệu sản phẩm "${o.product_name}". ` +
    `Giá ${vnd(o.price_min)}, đã bán ${o.sales}, đánh giá ${o.rating}/5. Không dùng từ "nhất", "số 1", không hứa công dụng. Không chèn link.`;
  const res = await fetch(`${env.LLM_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.LLM_API_KEY}` },
    body: JSON.stringify({ model: env.LLM_MODEL, messages: [{ role: "user", content: prompt }], max_tokens: 400 }),
  });
  if (!res.ok) return null;
  const j: any = await res.json();
  const text: string | undefined = j.choices?.[0]?.message?.content;
  if (!text) return null;
  return cleanClaims(`${text.trim()}\n\nGiá lúc kiểm tra: ${vnd(o.price_min)} (${vnDate(checkedAt)})\n${link}\n${DISCLOSURE}`);
}

export async function createDraft(env: Env, itemId: string, channel: string): Promise<{ ok: boolean; message: string; postId?: number }> {
  const s = await getSettings(env);
  const ch = cleanSub(channel);
  const recent = await env.DB.prepare(
    "SELECT id FROM posts WHERE item_id=? AND channel=? AND status!='removed' AND created_at>?",
  ).bind(itemId, ch, nowSec() - 7 * 86400).first();
  if (recent) return { ok: false, message: `Sản phẩm này đã có bài kênh ${ch} trong 7 ngày qua` };

  let o = await env.DB.prepare("SELECT * FROM offers WHERE item_id=?").bind(itemId).first<OfferRow>();
  if (!o) return { ok: false, message: "Không thấy sản phẩm" };
  const mock = isMock(env);
  const checkedAt = nowSec();
  try {
    if (!mock) {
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
    const link = mock ? mockShortLink(itemId, subIds) : await shortLink(env, origin, subIds);
    const body = (s.use_llm === "1" ? await llmBody(env, o, link, checkedAt, ch).catch(() => null) : null)
      ?? templateBody(o, link, checkedAt, ch);
    await env.DB.prepare("UPDATE posts SET short_link=?, sub_ids=?, body=? WHERE id=?")
      .bind(link, subIds.join("-"), body, postId).run();
    return { ok: true, message: `Đã tạo bài nháp #${postId} cho kênh ${ch}`, postId };
  } catch (e) {
    const msg = `Lỗi tạo bài: ${(e as Error).message}`;
    await logRun(env, "writer", false, msg);
    return { ok: false, message: msg };
  }
}
