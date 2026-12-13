// Mẫu chiến dịch theo lịch sale Shopee Việt Nam và nút "Lên plan" một chạm.
// Lịch: ngày đôi 1.1 → 12.12 (9.9, 10.10, 11.11, 12.12 và 6.6 lớn nhất), sale giữa tháng ngày 15, lương về ngày 25,
// cùng các dịp quà tặng (14/2, 8/3, 20/10, 20/11, Giáng sinh), 30/4, 1/6, tựu trường, Trung thu, Black Friday và sắm Tết.
// Nguồn tham khảo (12/2026): lịch sale công khai của Shopee VN và các trang tổng hợp lịch sale; ngày lễ âm lịch tính sẵn.
// Mỗi dịp có gói từ khoá riêng để quét sản phẩm hợp dịp, rồi tạo bài nháp rải theo 3 giai đoạn: hâm nóng, mở sale, giờ chót.
import { runRadar } from "./radar.ts";
import { pickOffers } from "./auto.ts";
import { aiProvider, createDraft, rewritePost } from "./writer.ts";
import { autoTargets, isPlatform, queuePost, toVnLocal } from "./social.ts";
import { getSettings, logRun, nowSec } from "./settings.ts";
import type { Env } from "./types.ts";

const DAY = 86400;
const VN = 7 * 3600;

export interface Theme { name: string; niches: string[]; keywords: string[]; tip: string }

/** Gói từ khoá theo kiểu dịp. Anh sửa được ngay trên trang Chiến dịch (lưu thành mặc định cho kiểu dịp đó). */
export const THEMES: Record<string, Theme> = {
  mega: {
    name: "Siêu sale ngày đôi", niches: ["Điện tử", "Gia dụng", "Làm đẹp", "Thời trang"],
    keywords: ["tai nghe bluetooth", "nồi chiên không dầu", "máy hút bụi", "sạc dự phòng", "kem chống nắng", "giày sneaker"],
    tip: "Mã giảm toàn sàn mở 0H, 12H, 20H. Đăng hâm nóng 2-3 ngày trước, cao điểm đúng ngày.",
  },
  double: {
    name: "Ngày đôi", niches: ["Gia dụng", "Làm đẹp", "Phụ kiện"],
    keywords: ["đồ gia dụng thông minh", "serum dưỡng da", "ốp lưng điện thoại", "bình giữ nhiệt", "đèn ngủ"],
    tip: "Ngày đôi nhỏ: hợp để thử sản phẩm mới, combo, giá dưới 200k.",
  },
  mid: {
    name: "Sale giữa tháng", niches: ["Tiêu dùng nhanh", "Nhà cửa"],
    keywords: ["nước giặt", "giấy vệ sinh", "khăn giấy", "túi đựng rác", "nước rửa chén"],
    tip: "Ngày 15: đồ dùng hằng ngày, mua số lượng, freeship.",
  },
  payday: {
    name: "Lương về", niches: ["Đồ giá trị cao", "Thời trang", "Làm đẹp"],
    keywords: ["máy lọc không khí", "đồng hồ nam", "túi xách nữ", "nước hoa", "nồi cơm điện"],
    tip: "Ngày 25: món giá trị cao, trả góp 0%, mã giảm đơn lớn.",
  },
  women: {
    name: "Quà cho phái đẹp", niches: ["Làm đẹp", "Quà tặng", "Trang sức"],
    keywords: ["set quà mỹ phẩm", "son môi", "nước hoa nữ", "hoa sáp", "vòng tay bạc nữ"],
    tip: "Đăng góc quà tặng: tặng mẹ, vợ, đồng nghiệp. Giao kịp trước ngày lễ.",
  },
  valentine: {
    name: "Valentine", niches: ["Quà tặng", "Trang sức"],
    keywords: ["quà valentine", "socola", "gấu bông", "vòng cổ đôi", "nến thơm"],
    tip: "Quà cho người yêu, nhắc thời gian giao hàng.",
  },
  teacher: {
    name: "Quà 20/11", niches: ["Quà tặng", "Văn phòng phẩm"],
    keywords: ["quà tặng thầy cô", "bút ký", "sổ tay da", "bình giữ nhiệt", "hộp quà"],
    tip: "Phụ huynh và học sinh mua 1 tuần trước. Góc: quà ý nghĩa dưới 300k.",
  },
  kids: {
    name: "Quốc tế thiếu nhi", niches: ["Mẹ và bé", "Đồ chơi"],
    keywords: ["đồ chơi giáo dục", "lego", "xe điều khiển", "búp bê", "sách thiếu nhi"],
    tip: "Góc phát triển cho bé, an toàn chất liệu.",
  },
  travel: {
    name: "Nghỉ lễ du lịch", niches: ["Du lịch", "Thời trang hè"],
    keywords: ["vali du lịch", "balo du lịch", "kem chống nắng", "áo chống nắng", "dép đi biển"],
    tip: "Đăng 1 tuần trước kỳ nghỉ: danh sách đồ cần mang.",
  },
  school: {
    name: "Tựu trường", niches: ["Học sinh", "Văn phòng phẩm"],
    keywords: ["balo học sinh", "đèn học chống cận", "bình nước học sinh", "đồ dùng học tập", "giày học sinh"],
    tip: "Phụ huynh mua từ giữa tháng 8. Góc: chuẩn bị năm học mới.",
  },
  moon: {
    name: "Trung thu", niches: ["Quà tặng", "Đồ chơi"],
    keywords: ["đèn lồng trung thu", "đồ chơi trung thu", "hộp quà trung thu", "trà", "bộ ấm trà"],
    tip: "Hộp quà biếu và đèn lồng cho bé, đăng 1-2 tuần trước.",
  },
  bf: {
    name: "Black Friday", niches: ["Công nghệ", "Thương hiệu"],
    keywords: ["loa bluetooth", "bàn phím cơ", "chuột không dây", "đồng hồ thông minh", "tai nghe chống ồn"],
    tip: "Hàng công nghệ, thương hiệu chính hãng.",
  },
  xmas: {
    name: "Giáng sinh", niches: ["Quà tặng", "Trang trí", "Thời trang đông"],
    keywords: ["quà giáng sinh", "cây thông noel", "đèn trang trí", "áo len", "chăn lông"],
    tip: "Quà và đồ trang trí, đăng từ đầu tháng 12.",
  },
  tet: {
    name: "Sắm Tết", niches: ["Thực phẩm", "Quà biếu", "Trang trí", "Thời trang"],
    keywords: ["giỏ quà tết", "hạt dinh dưỡng", "bánh kẹo tết", "đồ trang trí tết", "áo dài", "bao lì xì"],
    tip: "Chú ý hạn giao hàng trước Tết, hãng vận chuyển nghỉ từ 28 Tết.",
  },
};

// Mùng 1 Tết và rằm tháng 8 (dương lịch), tính sẵn đến 2030.
const TET: Record<number, [number, number]> = { 2026: [2, 17], 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3] };
const MOON: Record<number, [number, number]> = { 2026: [9, 25], 2027: [9, 15], 2028: [10, 3], 2029: [9, 22], 2030: [9, 12] };

export interface Campaign {
  key: string;      // yyyy-mm-dd của ngày cao điểm (giờ Việt Nam)
  at: number;       // 0 giờ ngày cao điểm, giờ Việt Nam (giây)
  name: string;
  size: 1 | 2 | 3;  // 3 = siêu sale, 2 = lớn, 1 = nhỏ
  themes: string[];
  note?: string;
}

/** 0 giờ ngày d/m/y theo giờ Việt Nam. */
export const vnMidnight = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / 1000 - VN;
export const vnParts = (t: number) => {
  const d = new Date((t + VN) * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours(), mi: d.getUTCMinutes() };
};
const keyOf = (t: number) => { const p = vnParts(t); return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`; };
const WD = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
export const vnDay = (t: number) => { const p = vnParts(t); return `${WD[p.wd]}, ${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}/${p.y}`; };
export const ddmm = (t: number) => { const p = vnParts(t); return `${String(p.d).padStart(2, "0")}/${String(p.m).padStart(2, "0")}`; };
export const hhmm = (t: number) => { const p = vnParts(t); return `${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`; };

/** Thứ Sáu sau thứ Năm thứ 4 của tháng 11. */
export function blackFriday(y: number) {
  const first = new Date(Date.UTC(y, 10, 1)).getUTCDay();
  const firstThu = 1 + ((4 - first + 7) % 7);
  return firstThu + 21 + 1;
}

/** Các dịp trong 1 năm, chưa gộp ngày trùng. */
export function yearEvents(y: number): Campaign[] {
  const ev: Campaign[] = [];
  const add = (m: number, d: number, name: string, size: 1 | 2 | 3, themes: string[], note?: string) => {
    const at = vnMidnight(y, m, d);
    ev.push({ key: keyOf(at), at, name, size, themes, note });
  };
  const tet = TET[y];
  const tetAt = tet ? vnMidnight(y, tet[0], tet[1]) : 0;
  for (let m = 1; m <= 12; m++) {
    const big = m === 6 || m >= 9;
    const themes = big ? ["mega"] : ["double"];
    if (m === 3) themes.push("women");
    if (m === 10) themes.push("women");
    if (m === 12) themes.push("xmas");
    const at = vnMidnight(y, m, m);
    if (tetAt && at < tetAt && at > tetAt - 45 * DAY) themes.unshift("tet");
    add(m, m, m === 12 ? "Sinh nhật Shopee 12.12" : `Siêu sale ${m}.${m}`, big ? 3 : 2, themes,
      tetAt && at < tetAt && at > tetAt - 10 * DAY ? "Sát Tết: chỉ đơn nội thành còn kịp giao" : undefined);
    add(m, 15, "Sale giữa tháng", 1, ["mid"]);
    add(m, 25, "Sale lương về", 2, ["payday"]);
  }
  add(2, 14, "Valentine 14/2", 1, ["valentine"]);
  add(3, 8, "Quốc tế Phụ nữ 8/3", 2, ["women"]);
  add(4, 30, "Nghỉ lễ 30/4 - 1/5", 1, ["travel"]);
  add(6, 1, "Quốc tế Thiếu nhi 1/6", 1, ["kids"]);
  add(8, 15, "Tựu trường", 1, ["school"]);
  add(10, 20, "Phụ nữ Việt Nam 20/10", 2, ["women"]);
  add(11, 20, "Nhà giáo Việt Nam 20/11", 2, ["teacher"]);
  add(11, blackFriday(y), "Black Friday", 2, ["bf"]);
  add(12, 24, "Giáng sinh", 2, ["xmas"]);
  add(12, 25, "Giáng sinh", 2, ["xmas"]);
  if (tet) {
    const p = vnParts(tetAt - 12 * DAY);
    add(p.m, p.d, "Sắm Tết", 2, ["tet"], `Mùng 1 Tết: ${ddmm(tetAt)}`);
  }
  const moon = MOON[y];
  if (moon) {
    const p = vnParts(vnMidnight(y, moon[0], moon[1]) - 5 * DAY);
    add(p.m, p.d, "Trung thu", 1, ["moon"], `Rằm tháng 8: ${moon[1]}/${moon[0]}`);
  }
  return ev;
}

/** Gộp các dịp trùng ngày: lấy cỡ lớn hơn, tên nối bằng " + ", giữ thứ tự gói từ khoá. */
export function mergeDay(list: Campaign[]): Campaign[] {
  const by = new Map<string, Campaign>();
  for (const e of list) {
    const cur = by.get(e.key);
    if (!cur) { by.set(e.key, { ...e, themes: [...e.themes] }); continue; }
    const first = e.size > cur.size ? e : cur, second = first === e ? cur : e;
    const names = [first.name, second.name].filter((n, i, a) => a.indexOf(n) === i);
    by.set(e.key, {
      key: e.key, at: e.at, size: Math.max(cur.size, e.size) as 1 | 2 | 3, name: names.join(" + "),
      themes: [...new Set([...first.themes, ...second.themes])], note: cur.note ?? e.note,
    });
  }
  return [...by.values()].sort((a, b) => a.at - b.at);
}

/** Các dịp từ hôm nay (kể cả dịp đang diễn ra trong ngày) đến days ngày tới. */
export function upcoming(now: number, days = 120): Campaign[] {
  const y = vnParts(now).y;
  return mergeDay([...yearEvents(y), ...yearEvents(y + 1)]).filter((c) => c.at + DAY > now && c.at < now + days * DAY);
}

export const findCampaign = (key: string, now: number) => upcoming(now, 400).find((c) => c.key === key);
export const SIZE_LABEL: Record<number, string> = { 3: "Siêu sale", 2: "Dịp lớn", 1: "Dịp nhỏ" };
export const LEAD_DAYS: Record<number, number> = { 3: 7, 2: 4, 1: 2 };
export const DEFAULT_COUNT: Record<number, number> = { 3: 8, 2: 6, 1: 4 };

/** Từ khoá của 1 dịp: từ khoá anh đã lưu cho kiểu dịp đó, không có thì lấy gói mẫu. */
export function campaignKeywords(c: Campaign, s: Record<string, string>, max = 6): string[] {
  const out: string[] = [];
  for (const t of c.themes) {
    const saved = (s[`ckw_${t}`] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    for (const k of saved.length ? saved : THEMES[t]?.keywords ?? []) if (!out.includes(k)) out.push(k);
  }
  if (s.camp_mix !== "0") for (const k of (s.keywords ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 2)) if (!out.includes(k)) out.push(k);
  // Lấy xen kẽ từ các gói để dịp gộp (ví dụ 3.3 + 8/3) có đủ cả hai nhóm hàng.
  return out.slice(0, max);
}

export type Phase = "teaser" | "peak" | "last";
export const PHASE_LABEL: Record<Phase, string> = { teaser: "Hâm nóng", peak: "Mở sale", last: "Giờ chót" };

/**
 * Giờ đăng cho n bài quanh ngày cao điểm D (giờ Việt Nam), theo thứ tự ưu tiên:
 * 0H mở sale, 20H cao điểm, tối hôm trước hâm nóng, 12H, 22H giờ chót... Giờ đã qua thì bỏ, thiếu thì rải tiếp mỗi 45 phút.
 */
export function rampTimes(c: Campaign, n: number, now: number): { at: number; phase: Phase }[] {
  const D = c.at, h = (x: number) => x * 3600;
  const prio = [
    D + 600, D + h(20), D - DAY + h(20), D + h(12), D + h(22), D - 2 * DAY + h(20), D + h(9),
    D - DAY + h(12), D + h(15), D - 3 * DAY + h(20), D - DAY + h(9), D + h(18), D - 2 * DAY + h(12), D + h(10.5),
  ];
  const pool = c.size === 3 ? prio : prio.filter((t) => t >= D - 2 * DAY);
  const picked: number[] = [];
  for (const t of pool) if (picked.length < n && t > now + 600) picked.push(t);
  let t = Math.max(now + 900, D - DAY);
  while (picked.length < n && t < D + DAY + h(12)) {
    if (!picked.some((x) => Math.abs(x - t) < 1800)) picked.push(t);
    t += 2700;
  }
  return picked.sort((a, b) => a - b).map((at) => ({ at, phase: at < D ? "teaser" : at >= D + h(21) ? "last" : "peak" }));
}

// ---------- Bảng plan ----------

let ready = false;
export async function ensurePlanTables(env: Env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, camp_key TEXT NOT NULL, name TEXT NOT NULL,
      camp_at INTEGER NOT NULL, targets TEXT NOT NULL DEFAULT '', keywords TEXT, status TEXT NOT NULL DEFAULT 'draft', note TEXT, created_at INTEGER NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS plan_posts (plan_id INTEGER NOT NULL, post_id INTEGER NOT NULL, run_at INTEGER NOT NULL,
      phase TEXT NOT NULL, ai INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (plan_id, post_id))`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_plans_key ON plans(camp_key, status)"),
  ]);
  ready = true;
}

export interface PlanOpts { count?: number; targets?: string[]; keywords?: string[]; saveKeywords?: boolean; auto?: boolean }

/** Một chạm: quét đúng từ khoá dịp → chọn sản phẩm tốt (khác shop) → viết bài nháp theo giai đoạn → gắn giờ đăng dự kiến. */
export async function buildPlan(env: Env, key: string, o: PlanOpts = {}, now = nowSec()): Promise<{ ok: boolean; message: string; planId?: number }> {
  await ensurePlanTables(env);
  const c = findCampaign(key, now);
  if (!c) return { ok: false, message: "Dịp này đã qua hoặc không có trong lịch" };
  const dup = await env.DB.prepare("SELECT id FROM plans WHERE camp_key=? AND status!='cancelled'").bind(key).first<{ id: number }>();
  if (dup) return { ok: false, message: `${c.name} đã có plan #${dup.id}. Huỷ plan cũ nếu muốn lên lại.`, planId: dup.id };
  const s = await getSettings(env);
  const kws = (o.keywords?.length ? o.keywords : campaignKeywords(c, s, o.auto ? 5 : 6)).slice(0, 8);
  if (o.saveKeywords && o.keywords?.length) {
    await env.DB.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
      .bind(`ckw_${c.themes[0]}`, o.keywords.join(",")).run();
  }
  const count = Math.max(1, Math.min(12, Math.round(o.count ?? (Number(s.camp_count) || DEFAULT_COUNT[c.size]))));
  const times = rampTimes(c, count, now);
  if (!times.length) return { ok: false, message: `${c.name} sắp hết giờ, không còn khung giờ để đăng` };

  const start = now - 5;
  const radarMsg = await runRadar(env, { keywords: kws, job: "plan" }).catch((e) => `Lỗi quét: ${(e as Error).message}`);
  let items = await pickOffers(env, times.length, now, { since: start });
  let note = "";
  if (items.length < times.length) {
    const more = (await pickOffers(env, times.length * 2, now)).filter((x) => !items.includes(x));
    if (more.length) note = `Từ khoá dịp chỉ ra ${items.length} sản phẩm, lấy thêm ${Math.min(more.length, times.length - items.length)} sản phẩm điểm cao đang có.`;
    items = [...items, ...more].slice(0, times.length);
  }
  if (!items.length) return { ok: false, message: `Chưa có sản phẩm phù hợp. ${radarMsg}` };

  const tg = (o.targets ?? []).filter(isPlatform);
  const targets = tg.length ? tg : await autoTargets(env, s.auto_targets ?? "");
  const ins = await env.DB.prepare("INSERT INTO plans(camp_key, name, camp_at, targets, keywords, status, note, created_at) VALUES(?,?,?,?,?,'draft',?,?)")
    .bind(key, c.name, c.at, targets.join(","), kws.join(","), note || null, now).run();
  const planId = Number(ins.meta.last_row_id);
  const channel = (s.channels ?? "fb").split(",").map((x) => x.trim()).filter(Boolean)[0] ?? "fb";
  let made = 0, plain = 0;
  const errs: string[] = [];
  const t0 = Date.now();
  for (let i = 0; i < items.length; i++) {
    const slot = times[i];
    // AI chậm: chỉ viết bằng AI trong ~45 giây đầu, phần còn lại dùng mẫu để trang không treo. Bấm "AI viết lại cả plan" để viết nốt.
    const noAi = Date.now() - t0 > 45000;
    if (noAi) plain++;
    const r = await createDraft(env, items[i], channel, { campaign: c.name, phase: slot.phase, campAt: c.at, postAt: slot.at, noAi });
    if (!r.ok || !r.postId) { errs.push(r.message); continue; }
    await env.DB.prepare("INSERT INTO plan_posts(plan_id, post_id, run_at, phase, ai) VALUES(?,?,?,?,?)").bind(planId, r.postId, slot.at, slot.phase, r.ai ? 1 : 0).run();
    made++;
  }
  if (!made) {
    await env.DB.prepare("UPDATE plans SET status='cancelled', note=? WHERE id=?").bind(`Không tạo được bài: ${errs.slice(0, 2).join("; ")}`.slice(0, 500), planId).run();
    return { ok: false, message: `Không tạo được bài nào. ${errs.slice(0, 2).join("; ")}` };
  }
  const msg = `Đã lên plan ${c.name}: ${made} bài nháp, giờ đăng dự kiến từ ${ddmm(times[0].at)} ${hhmm(times[0].at)} đến ${ddmm(times[made - 1]?.at ?? times[0].at)} ${hhmm(times[made - 1]?.at ?? times[0].at)}${errs.length ? `. Lỗi ${errs.length} bài` : ""}${plain && aiProvider(s) !== "off" ? `. ${plain} bài dùng mẫu vì AI chậm, bấm AI viết lại cả plan để viết nốt` : ""}`;
  await logRun(env, "plan", true, `${msg}. Quét: ${radarMsg}`);
  return { ok: true, message: msg, planId };
}

/** Bật tự lên plan (Cài đặt): trước mỗi dịp lớn trong khoảng lead days, tạo plan nháp nếu chưa có. Không bao giờ tự xếp lịch. */
export async function autoCampaign(env: Env, now = nowSec()): Promise<string> {
  const s = await getSettings(env);
  if (s.camp_auto !== "1") return "Tự lên plan đang tắt";
  await ensurePlanTables(env);
  for (const c of upcoming(now, 10)) {
    if (c.size < 2 || now < c.at - LEAD_DAYS[c.size] * DAY || now > c.at) continue;
    const has = await env.DB.prepare("SELECT id FROM plans WHERE camp_key=?").bind(c.key).first();
    if (has) continue;
    const r = await buildPlan(env, c.key, { auto: true }, now);
    return r.message;
  }
  return "Chưa tới dịp cần lên plan";
}

/** Duyệt cả plan: mỗi bài được xếp lịch đúng giờ dự kiến (giờ đã qua thì vào khung trống gần nhất) lên các nơi đã chọn. */
export async function queuePlan(env: Env, planId: number, platforms: string[], now = nowSec()): Promise<string> {
  await ensurePlanTables(env);
  const plan = await env.DB.prepare("SELECT * FROM plans WHERE id=? AND status!='cancelled'").bind(planId).first<any>();
  if (!plan) return "Không thấy plan";
  const tg = platforms.filter(isPlatform);
  if (!tg.length) return "Chưa chọn nơi đăng nào";
  const { results } = await env.DB.prepare(
    "SELECT x.post_id, x.run_at, p.status FROM plan_posts x JOIN posts p ON p.id=x.post_id WHERE x.plan_id=? AND p.status IN ('draft','approved') ORDER BY x.run_at",
  ).bind(planId).all<{ post_id: number; run_at: number; status: string }>();
  let ok = 0;
  const errs: string[] = [];
  for (const r of results ?? []) {
    if (r.status === "draft") await env.DB.prepare("UPDATE posts SET status='approved' WHERE id=? AND status='draft'").bind(r.post_id).run();
    const when = r.run_at > now + 120 ? toVnLocal(r.run_at) : "";
    const q = await queuePost(env, r.post_id, tg, when, now);
    if (q.ok) ok++;
    if (!q.ok) errs.push(q.message);
  }
  await env.DB.prepare("UPDATE plans SET status='queued', targets=? WHERE id=?").bind(tg.join(","), planId).run();
  const msg = `Plan #${planId}: xếp lịch ${ok}/${results?.length ?? 0} bài${errs.length ? `. ${errs.slice(0, 2).join("; ")}` : ""}`;
  await logRun(env, "plan", ok > 0 || !results?.length, msg);
  return msg;
}


/** Huỷ plan: xoá bài nháp, huỷ lịch chưa đăng. Bài đã đăng giữ nguyên. */
export async function cancelPlan(env: Env, planId: number): Promise<string> {
  await ensurePlanTables(env);
  const ids = (await env.DB.prepare("SELECT post_id FROM plan_posts WHERE plan_id=?").bind(planId).all<{ post_id: number }>()).results ?? [];
  for (const { post_id } of ids) {
    await env.DB.prepare("UPDATE schedules SET status='cancelled' WHERE post_id=? AND status='pending'").bind(post_id).run();
    await env.DB.prepare("UPDATE posts SET status='removed' WHERE id=? AND status IN ('draft','approved')").bind(post_id).run();
  }
  const r = await env.DB.prepare("UPDATE plans SET status='cancelled' WHERE id=? AND status!='cancelled'").bind(planId).run();
  return r.meta.changes ? `Đã huỷ plan #${planId}` : "Plan này đã huỷ trước đó";
}

/** AI viết lại các bài chưa đăng trong plan. Bài AI đã viết thì bỏ qua (trừ khi all), chạy tối đa ~50 giây mỗi lần bấm. */
export async function aiPlan(env: Env, planId: number, all = false): Promise<string> {
  await ensurePlanTables(env);
  const ids = (await env.DB.prepare(`SELECT x.post_id FROM plan_posts x JOIN posts p ON p.id=x.post_id WHERE x.plan_id=? AND p.status IN ('draft','approved')${all ? "" : " AND x.ai=0"} ORDER BY x.run_at LIMIT 12`).bind(planId).all<{ post_id: number }>()).results ?? [];
  if (!ids.length) return all ? "Plan không còn bài chưa đăng" : "Các bài chưa đăng của plan đều đã do AI viết";
  let ok = 0, tried = 0, last = "";
  const t0 = Date.now();
  for (const { post_id } of ids) {
    if (Date.now() - t0 > 50000) break;
    tried++;
    last = await rewritePost(env, post_id);
    if (last.startsWith("AI đã viết lại")) {
      ok++;
      await env.DB.prepare("UPDATE plan_posts SET ai=1 WHERE plan_id=? AND post_id=?").bind(planId, post_id).run();
    } else if (last.startsWith("Chưa dùng được AI")) return last;
  }
  const left = ids.length - tried;
  return `AI đã viết lại ${ok}/${tried} bài của plan #${planId}${ok < tried ? `. ${last}` : ""}${left ? `. Còn ${left} bài, bấm lần nữa để viết tiếp` : ""}`;
}
