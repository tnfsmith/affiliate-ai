// Đọc form Cài đặt (tách riêng để kiểm thử được, không phụ thuộc Worker).
import { SETTING_DEFS } from "./ui.ts";
import { isPlatform, parseSlots } from "./social.ts";
import { cleanSub } from "./settings.ts";

/** Đọc form Cài đặt: chặn giá trị lạ, ô tick thành "1"/"0", số bị kẹp trong khoảng cho phép. */
export function parseSettings(form: FormData): [string, string][] {
  const out: [string, string][] = [];
  const g = (k: string) => String(form.get(k) ?? "").trim().slice(0, 1000);
  for (const d of SETTING_DEFS) {
    let v = g(d.key);
    if (d.type === "bool") v = v === "1" ? "1" : "0";
    else if (d.type === "targets") v = [...new Set(form.getAll(d.key).map((x) => String(x).slice(0, 40)).filter(isPlatform))].join(",");
    else if (d.type === "number") {
      const n = Number(v.replace(",", "."));
      const lo = d.min ?? 0, hi = d.max ?? 1e9;
      v = String(Number.isFinite(n) && v !== "" ? Math.max(lo, Math.min(hi, n)) : Number(d.def ?? lo));
    }
    if (d.key === "niche") v = cleanSub(v);
    if (d.key === "post_slots") v = parseSlots(v).map(([h, mm]) => `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`).join(",") || "09:00,20:00";
    if (d.key === "channels") v = v.split(",").map(cleanSub).filter(Boolean).join(",") || "fb";
    if (d.key === "keywords") v = v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).join(",");
    out.push([d.key, v]);
  }
  return out;
}

