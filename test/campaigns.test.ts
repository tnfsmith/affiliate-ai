import { test } from "node:test";
import assert from "node:assert/strict";
import { blackFriday, campaignKeywords, ddmm, findCampaign, hhmm, rampTimes, upcoming, vnMidnight, yearEvents } from "../src/campaigns.ts";
import { polish, sseText } from "../src/writer.ts";
import { safeUrl } from "../src/form.ts";

test("Black Friday là thứ Sáu sau thứ Năm thứ 4 tháng 11", () => {
  assert.equal(blackFriday(2026), 27);
  assert.equal(blackFriday(2027), 26);
});

test("đủ 12 ngày đôi, ngày siêu sale đúng cỡ", () => {
  const ev = yearEvents(2026);
  for (let m = 1; m <= 12; m++) assert.ok(ev.some((e) => e.key === `2026-${String(m).padStart(2, "0")}-${String(m).padStart(2, "0")}`), `thiếu ${m}.${m}`);
  const size = (k: string) => ev.find((e) => e.key === k)?.size;
  assert.equal(size("2026-11-11"), 3);
  assert.equal(size("2026-12-12"), 3);
  assert.equal(size("2026-03-03"), 2);
  assert.ok(ev.find((e) => e.key === "2026-12-12")?.name.includes("Sinh nhật"));
});

test("lịch sắp tới từ 13/12/2026 có giữa tháng, Giáng sinh, Tết dương và ngày gộp", () => {
  const now = vnMidnight(2026, 12, 13) + 3600;
  const keys = upcoming(now).map((c) => c.key);
  for (const k of ["2026-12-15", "2026-12-24", "2026-12-25", "2027-01-01", "2027-01-25"]) assert.ok(keys.includes(k), k);
  const d25 = upcoming(now).find((c) => c.key === "2027-01-25")!;
  assert.match(d25.name, /Sale lương về \+ Sắm Tết/);
  assert.ok(d25.themes.includes("tet"));
  assert.ok(!keys.includes("2026-12-12"), "ngày đã qua không còn");
  assert.equal(findCampaign("2027-02-02", now)?.themes[0], "tet");
});

test("giờ đăng: sau hiện tại, tăng dần, cách nhau ít nhất 30 phút, đúng giai đoạn", () => {
  const c = findCampaign("2027-01-01", vnMidnight(2026, 12, 13))!;
  const now = vnMidnight(2026, 12, 13);
  const t = rampTimes(c, 8, now);
  assert.equal(t.length, 8);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].at - t[i - 1].at >= 1800);
  assert.ok(t.every((x) => x.at > now + 600));
  assert.ok(t.some((x) => x.phase === "teaser") && t.some((x) => x.phase === "peak"));
  assert.equal(ddmm(c.at), "01/01");
  assert.equal(hhmm(c.at), "00:00");
});

test("giờ đăng khi dịp sắp tới: vẫn đủ bài nhờ bù giờ", () => {
  const c = findCampaign("2026-12-15", vnMidnight(2026, 12, 13))!;
  const now = c.at + 8 * 3600; // 8h sáng ngày sale
  const t = rampTimes(c, 6, now);
  assert.ok(t.length >= 4);
  assert.ok(t.every((x) => x.at > now + 600));
});

test("từ khoá dịp: ưu tiên bộ đã lưu, thêm từ khoá riêng khi bật trộn", () => {
  const c = findCampaign("2027-03-08", vnMidnight(2026, 12, 13))!;
  const a = campaignKeywords(c, { keywords: "áo dài,túi xách", camp_mix: "1" }, 8);
  assert.ok(a.includes("áo dài"));
  const b = campaignKeywords(c, { [`ckw_${c.themes[0]}`]: "nước hoa mini", camp_mix: "0", keywords: "áo dài" }, 8);
  assert.deepEqual(b, ["nước hoa mini"]);
});

test("đọc luồng Dify: agent mới không lặp bài, chatbot cộng đoạn, workflow lấy outputs", () => {
  const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
  const agentNew = ev({ event: "agent_message", answer: "Xin " }) + ev({ event: "agent_message", answer: "chào" }) + ev({ event: "message", answer: "Xin chào" }) + ev({ event: "message_end" });
  assert.equal(sseText(agentNew), "Xin chào");
  const chat = ev({ event: "message", answer: "Một " }) + ev({ event: "message", answer: "hai" });
  assert.equal(sseText(chat), "Một hai");
  const flow = ev({ event: "workflow_finished", data: { outputs: { text: "Bài từ workflow" } } });
  assert.equal(sseText(flow), "Bài từ workflow");
  const oa = ev({ choices: [{ delta: { content: "A" } }] }) + ev({ choices: [{ delta: { content: "B" } }] }) + "data: [DONE]\n";
  assert.equal(sseText(oa), "AB");
  assert.throws(() => sseText(ev({ event: "error", message: "hết hạn mức" })), /hết hạn mức/);
});

test("làm sạch bài AI: bỏ phần suy nghĩ, link và ngoặc", () => {
  const out = polish('<think>nháp</think>"Dòng mở\nXem tại https://evil.example/x nhé"');
  assert.ok(!out.includes("nháp"));
  assert.ok(!out.includes("http"));
  assert.ok(!out.startsWith('"'));
});

test("địa chỉ AI chỉ nhận https sạch", () => {
  assert.equal(safeUrl("https://9router.aivnd.com/v1/"), "https://9router.aivnd.com/v1");
  assert.equal(safeUrl("http://app1.ainextbrain.com/v1"), "");
  assert.equal(safeUrl("https://user:pw@x.com/v1"), "");
  assert.equal(safeUrl("javascript:alert(1)"), "");
});
