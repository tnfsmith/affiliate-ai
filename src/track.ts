// Kéo báo cáo đơn và gom hoa hồng theo sub-ID (kênh, ngách, bài, ngày).
import { mockConversions } from "./mock.ts";
import { conversionReport } from "./shopee.ts";
import { getSettings, logRun, nowSec } from "./settings.ts";
import { linkMode } from "./manual.ts";
import type { Env } from "./types.ts";

export function splitUtm(utm: string): [string, string, string, string] {
  const p = (utm || "").split("-");
  return [p[0] ?? "", p[1] ?? "", p[2] ?? "", p[3] ?? ""];
}

export async function runTrack(env: Env, days = 3): Promise<string> {
  const end = nowSec();
  const start = end - days * 86400;
  const mode = linkMode(env, await getSettings(env));
  if (mode === "manual") return "Đang dán link tay: tải file Export ở trang Conversion Report của Shopee rồi nhập ở trang này";
  try {
    let rows;
    if (mode === "mock") {
      const { results } = await env.DB.prepare("SELECT sub_ids FROM posts WHERE sub_ids IS NOT NULL ORDER BY id DESC LIMIT 5").all<{ sub_ids: string }>();
      rows = mockConversions((results ?? []).map((r) => r.sub_ids));
    } else {
      rows = await conversionReport(env, start, end);
    }
    const stmts = rows.map((r) => {
      const [s1, s2, s3, s4] = splitUtm(r.utmContent);
      return env.DB.prepare(
        `INSERT INTO conversions(conversion_id, order_id, item_id, item_name, purchase_time, order_status, item_status,
           actual_amount, item_commission, utm_content, sub1, sub2, sub3, sub4, updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(conversion_id, order_id, item_id) DO UPDATE SET order_status=excluded.order_status,
           item_status=excluded.item_status, actual_amount=excluded.actual_amount,
           item_commission=excluded.item_commission, updated_at=excluded.updated_at`,
      ).bind(r.conversionId, r.orderId, r.itemId, r.itemName, r.purchaseTime, r.orderStatus, r.itemStatus,
        r.actualAmount, r.itemCommission, r.utmContent, s1, s2, s3, s4, nowSec());
    });
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
    const msg = `${mode === "mock" ? "[giả] " : ""}${rows.length} dòng đơn trong ${days} ngày`;
    await logRun(env, "track", true, msg);
    return msg;
  } catch (e) {
    const msg = `Lỗi báo cáo: ${(e as Error).message}`;
    await logRun(env, "track", false, msg);
    return msg;
  }
}
