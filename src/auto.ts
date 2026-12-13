// Tự động: chọn sản phẩm điểm cao → tạo bài nháp → (nếu bật) duyệt và xếp lịch lên các nơi đăng đã chọn.
// Chạy ngay sau mỗi lần quét (cron 2 giờ) hoặc khi bấm tay. Không bao giờ đăng ngoài khung giờ và giới hạn bài/ngày.
import { createDraft } from "./writer.ts";
import { autoTargets, queuePost } from "./social.ts";
import { getSettings, logRun, nowSec } from "./settings.ts";
import type { Env } from "./types.ts";

const MAX_BACKLOG = 30; // đã có từng này bài nháp chờ duyệt thì thôi tạo thêm
const REPOST_DAYS = 14; // sản phẩm đã có bài trong 14 ngày thì bỏ qua

export const clampInt = (v: unknown, lo: number, hi: number, def: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
};

/** Chọn sản phẩm cho bài mới: điểm cao, chưa có bài gần đây, khác shop nhau cho đa dạng. */
/** since: chỉ lấy sản phẩm vừa được quét từ mốc này (dùng cho plan chiến dịch). */
export async function pickOffers(env: Env, n: number, now = nowSec(), o: { since?: number } = {}): Promise<string[]> {
  const { results } = await env.DB.prepare(
    `SELECT o.item_id, o.shop_id FROM offers o WHERE o.status='new' AND o.last_checked>=?
       AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.item_id=o.item_id AND p.status!='removed' AND p.created_at>?)
     ORDER BY o.score DESC LIMIT ?`,
  ).bind(o.since ?? 0, now - REPOST_DAYS * 86400, n * 4).all<{ item_id: string; shop_id: string | null }>();
  const out: string[] = [], shops = new Set<string>(), rest: string[] = [];
  for (const r of results ?? []) {
    if (r.shop_id && shops.has(r.shop_id)) rest.push(r.item_id);
    else {
      out.push(r.item_id);
      if (r.shop_id) shops.add(r.shop_id);
    }
  }
  return [...out, ...rest].slice(0, n);
}

/**
 * count: số bài muốn tạo (mặc định theo cài đặt auto_draft).
 * schedule: có duyệt và xếp lịch luôn không (mặc định theo cài đặt auto_schedule).
 */
export async function autoPipeline(env: Env, opts: { count?: number; schedule?: boolean; manual?: boolean } = {}, now = nowSec()): Promise<string> {
  const s = await getSettings(env);
  const count = opts.count ?? clampInt(s.auto_draft, 0, 20, 0);
  if (count <= 0) return "Tự tạo bài đang tắt";
  const schedule = opts.schedule ?? s.auto_schedule === "1";
  try {
    const backlog = await env.DB.prepare("SELECT COUNT(*) n FROM posts WHERE status='draft'").first<{ n: number }>();
    if (!opts.manual && !schedule && (backlog?.n ?? 0) >= MAX_BACKLOG) {
      const msg = `Đang có ${backlog?.n} bài nháp chờ duyệt, tạm chưa tạo thêm`;
      await logRun(env, "auto", true, msg);
      return msg;
    }
    const targets = schedule ? await autoTargets(env, s.auto_targets ?? "") : [];
    const channel = (s.channels ?? "fb").split(",").map((c) => c.trim()).filter(Boolean)[0] ?? "fb";
    const items = await pickOffers(env, count, now);
    if (!items.length) {
      const msg = "Không còn sản phẩm mới phù hợp (đã có bài trong 14 ngày hoặc chưa quét)";
      await logRun(env, "auto", true, msg);
      return msg;
    }
    let made = 0, queued = 0;
    const errs: string[] = [];
    for (const id of items) {
      const r = await createDraft(env, id, channel);
      if (!r.ok || !r.postId) {
        errs.push(r.message);
        continue;
      }
      made++;
      if (schedule && targets.length) {
        await env.DB.prepare("UPDATE posts SET status='approved' WHERE id=? AND status='draft'").bind(r.postId).run();
        const q = await queuePost(env, r.postId, targets, "", now);
        if (q.ok) queued++;
        else errs.push(q.message);
      }
    }
    const tail = schedule ? (targets.length ? `, xếp lịch ${queued} bài` : ", chưa có nơi đăng nào sẵn sàng nên để ở dạng nháp") : ", chờ anh duyệt";
    const msg = `Tạo ${made} bài${tail}${errs.length ? `. Lỗi: ${errs.slice(0, 3).join("; ")}` : ""}`;
    await logRun(env, "auto", made > 0 || !errs.length, msg);
    return msg;
  } catch (e) {
    const msg = `Lỗi tự tạo bài: ${(e as Error).message}`;
    await logRun(env, "auto", false, msg);
    return msg;
  }
}
