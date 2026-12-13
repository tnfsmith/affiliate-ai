import { test } from "node:test";
import assert from "node:assert/strict";
import { autoPipeline, clampInt, pickOffers } from "../src/auto.ts";
import { parseSettings } from "../src/form.ts";

// D1 giả: trả kết quả theo đoạn SQL, ghi lại câu lệnh đã chạy.
function fakeDb(rows: Record<string, any>) {
  const ran: { sql: string; args: unknown[] }[] = [];
  const pick = (sql: string) => Object.entries(rows).find(([k]) => sql.includes(k))?.[1];
  const DB = {
    prepare(sql: string) {
      const st = {
        args: [] as unknown[],
        bind(...a: unknown[]) { st.args = a; return st; },
        async all() { ran.push({ sql, args: st.args }); return { results: pick(sql) ?? [] }; },
        async first() { ran.push({ sql, args: st.args }); const r = pick(sql); return Array.isArray(r) ? r[0] ?? null : r ?? null; },
        async run() { ran.push({ sql, args: st.args }); return { meta: { changes: 1 } }; },
      };
      return st;
    },
  };
  return { DB, ran };
}

test("clampInt kẹp số và dùng mặc định khi sai", () => {
  assert.equal(clampInt("7", 0, 5, 1), 5);
  assert.equal(clampInt("-3", 0, 5, 1), 0);
  assert.equal(clampInt("abc", 0, 5, 1), 1);
  assert.equal(clampInt("2.6", 0, 5, 1), 3);
});

test("chọn sản phẩm: ưu tiên khác shop, vẫn lấp đủ số lượng", async () => {
  const { DB } = fakeDb({ "FROM offers o": [
    { item_id: "a", shop_id: "s1" }, { item_id: "b", shop_id: "s1" }, { item_id: "c", shop_id: "s2" }, { item_id: "d", shop_id: null },
  ] });
  assert.deepEqual(await pickOffers({ DB } as any, 3), ["a", "c", "d"]);
  assert.deepEqual(await pickOffers({ DB } as any, 4), ["a", "c", "d", "b"]);
});

test("tự tạo bài tắt mặc định, không đụng vào dữ liệu", async () => {
  const { DB, ran } = fakeDb({ "FROM settings": [] });
  assert.equal(await autoPipeline({ DB } as any), "Tự tạo bài đang tắt");
  assert.ok(!ran.some((r) => /INSERT|UPDATE/.test(r.sql)));
});

test("tạm dừng khi đã có nhiều bài nháp chờ duyệt", async () => {
  const { DB, ran } = fakeDb({ "FROM settings": [{ key: "auto_draft", value: "5" }], "COUNT(*) n FROM posts": { n: 30 } });
  const msg = await autoPipeline({ DB } as any);
  assert.match(msg, /30 bài nháp/);
  assert.ok(!ran.some((r) => r.sql.includes("FROM offers")));
});

test("form Cài đặt: ô tick, số bị kẹp, nơi đăng lạ bị bỏ", () => {
  const f = new FormData();
  f.set("keywords", "khăn giấy,\n túi thơm ,,");
  f.set("min_rating", "9");
  f.set("auto_draft", "abc");
  f.set("ai_provider", "dify");
  f.set("ai_base_url", "http://evil.example/v1");
  f.set("dify_base_url", "https://dify.example.com/v1/");
  f.append("auto_targets", "fbp:12");
  f.append("auto_targets", "evil");
  f.append("auto_targets", "tg");
  f.set("post_slots", "20:00, 9:05,99:00");
  f.set("channels", "");
  const m = Object.fromEntries(parseSettings(f));
  assert.equal(m.keywords, "khăn giấy,túi thơm");
  assert.equal(m.min_rating, "5");
  assert.equal(m.auto_draft, "0");
  assert.equal(m.ai_provider, "dify");
  assert.equal(m.ai_base_url, "");
  assert.equal(m.dify_base_url, "https://dify.example.com/v1");
  assert.equal(m.xtra_only, "0");
  assert.equal(m.auto_schedule, "0");
  assert.equal(m.auto_targets, "fbp:12,tg");
  assert.equal(m.post_slots, "09:05,20:00");
  assert.equal(m.channels, "fb");
});
