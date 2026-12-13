import { test } from "node:test";
import assert from "node:assert/strict";
import { fitText, nextSlot, parseSlots, parseVnLocal, publishFacebook, publishTelegram, publishThreads, redact, shareLinks, toVnLocal } from "../src/social.ts";

const env: any = { FB_PAGE_ID: "123", FB_PAGE_TOKEN: "FBTOKEN_secret_1234", THREADS_TOKEN: "THTOKEN_secret_1234", TELEGRAM_BOT_TOKEN: "TGTOKEN_secret_1234", TELEGRAM_CHAT_ID: "@opalina" };

test("giờ Việt Nam <-> giây UTC", () => {
  const t = parseVnLocal("2026-12-14T09:30")!;
  assert.equal(t, Date.UTC(2026, 11, 14, 2, 30) / 1000);
  assert.equal(toVnLocal(t), "2026-12-14T09:30");
  assert.equal(parseVnLocal("14/12/2026 9:30"), null);
});

test("khung giờ: sắp xếp, bỏ giá trị sai", () => {
  assert.deepEqual(parseSlots("20:00, 9:05,25:00,abc,12:30"), [[9, 5], [12, 30], [20, 0]]);
});

test("xếp vào khung trống gần nhất, tránh trùng 30 phút", () => {
  const now = parseVnLocal("2026-12-14T10:00")!;
  const slots = parseSlots("09:00,12:30,20:00");
  assert.equal(toVnLocal(nextSlot(now, slots, [])), "2026-12-14T12:30");
  const taken = [parseVnLocal("2026-12-14T12:40")!];
  assert.equal(toVnLocal(nextSlot(now, slots, taken)), "2026-12-14T20:00");
  const tomorrow = parseVnLocal("2026-12-15T00:00")!;
  assert.equal(toVnLocal(nextSlot(now, slots, [], tomorrow)), "2026-12-15T09:00");
});

test("cắt bài vẫn giữ link và dòng Quảng cáo", () => {
  const link = "https://s.shopee.vn/abc";
  const body = `${"Khăn giấy mềm ".repeat(60)}\nXem trên Shopee: ${link}\nQuảng cáo · bài có link tiếp thị liên kết Shopee`;
  const out = fitText(body, link, 480);
  assert.ok([...out].length <= 480, String([...out].length));
  assert.ok(out.includes(link));
  assert.ok(out.includes("Quảng cáo"));
  assert.equal(fitText("ngắn", link, 480), "ngắn");
});

test("lỗi không lộ khoá", () => {
  const m = redact(env, "bad token FBTOKEN_secret_1234 at https://x?access_token=abc&x=1");
  assert.ok(!m.includes("FBTOKEN_secret_1234") && !m.includes("access_token=abc"));
});

test("nút chia sẻ mã hoá nội dung", () => {
  const links = shareLinks("Giá 99.000đ & hơn\nhttps://s.shopee.vn/x", "https://s.shopee.vn/x");
  assert.deepEqual(links.map((l) => l[0]), ["Facebook", "Threads", "X", "Telegram", "LinkedIn"]);
  for (const [, u] of links) assert.ok(u.startsWith("https://") && !u.includes(" ") && !u.includes("&hơn"));
});

function mockFetch(handler: (url: string, init?: any) => any) {
  const calls: { url: string; init?: any }[] = [];
  (globalThis as any).fetch = async (url: string, init?: any) => {
    calls.push({ url: String(url), init });
    const { status = 200, body } = handler(String(url), init);
    return new Response(JSON.stringify(body), { status });
  };
  return calls;
}

test("Facebook: POST /{page}/feed với message và link", async () => {
  const calls = mockFetch(() => ({ body: { id: "123_456" } }));
  const r = await publishFacebook(env, "Xin chào", "https://s.shopee.vn/x");
  assert.equal(calls[0].url, "https://graph.facebook.com/v27.0/123/feed");
  const p = calls[0].init.body as URLSearchParams;
  assert.equal(p.get("message"), "Xin chào");
  assert.equal(p.get("link"), "https://s.shopee.vn/x");
  assert.equal(r.url, "https://www.facebook.com/123_456");
});

test("Facebook: lỗi API báo ra message", async () => {
  mockFetch(() => ({ status: 400, body: { error: { message: "(#200) The user hasn't authorized the application" } } }));
  await assert.rejects(publishFacebook(env, "x", ""), /authorized/);
});

test("Threads: đăng chữ một bước, có link_attachment", async () => {
  const calls = mockFetch((url) => (url.includes("fields=permalink") ? { body: { permalink: "https://www.threads.com/@opalina/post/abc" } } : { body: { id: "999" } }));
  const r = await publishThreads(env, "Bài thử\nhttps://s.shopee.vn/x", "https://s.shopee.vn/x");
  assert.equal(calls[0].url, "https://graph.threads.com/v1.0/me/threads");
  const p = calls[0].init.body as URLSearchParams;
  assert.equal(p.get("media_type"), "TEXT");
  assert.equal(p.get("auto_publish_text"), "true");
  assert.equal(p.get("link_attachment"), "https://s.shopee.vn/x");
  assert.equal(r.url, "https://www.threads.com/@opalina/post/abc");
});

test("Telegram: sendMessage tới kênh, có link bài", async () => {
  const calls = mockFetch(() => ({ body: { ok: true, result: { message_id: 42 } } }));
  const r = await publishTelegram(env, "Bài thử");
  assert.ok(calls[0].url.endsWith("/sendMessage"));
  assert.equal(JSON.parse(calls[0].init.body).chat_id, "@opalina");
  assert.equal(r.url, "https://t.me/opalina/42");
});
