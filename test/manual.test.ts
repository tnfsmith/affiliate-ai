import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LINK_PH, linkMode, linkReady, parseAffiliateLink, parseAmount, parseCsv, parseProductUrl, parseVnTime, readConversionCsv, subIdList,
} from "../src/manual.ts";

test("chế độ link: api chỉ khi có khoá và MOCK khác 1; mặc định dán tay", () => {
  assert.equal(linkMode({ SHOPEE_APP_ID: "1", SHOPEE_SECRET: "s", MOCK: "0" } as any, {}), "api");
  assert.equal(linkMode({ SHOPEE_APP_ID: "1", SHOPEE_SECRET: "s", MOCK: "1" } as any, {}), "manual");
  assert.equal(linkMode({} as any, {}), "manual");
  assert.equal(linkMode({} as any, { link_mode: "mock" }), "mock");
});

test("đọc link sản phẩm Shopee", () => {
  assert.deepEqual(parseProductUrl("https://shopee.vn/Nhan-bac-S925-i.478043326.42687255000?sp_atk=x"), { shopId: "478043326", itemId: "42687255000", url: "https://shopee.vn/product/478043326/42687255000" });
  assert.equal(parseProductUrl("https://shopee.vn/product/1/2")?.itemId, "2");
  assert.equal(parseProductUrl("https://shopee.vn/opalina.vn/478043326/45763616738")?.itemId, "45763616738");
  assert.equal(parseProductUrl("http://shopee.vn/x-i.1.2"), null);
  assert.equal(parseProductUrl("https://evil.com/x-i.1.2"), null);
  assert.equal(parseProductUrl("https://shopee.vn/opalina.vn"), null);
});

test("chỉ nhận link rút gọn của Shopee", () => {
  assert.equal(parseAffiliateLink(" https://s.shopee.vn/AbC123 "), "https://s.shopee.vn/AbC123");
  assert.ok(parseAffiliateLink("https://shope.ee/xyz"));
  assert.equal(parseAffiliateLink("https://s.shopee.vn.evil.com/x"), null);
  assert.equal(parseAffiliateLink("http://s.shopee.vn/x"), null);
  assert.equal(parseAffiliateLink("https://bit.ly/x"), null);
});

test("bài còn chỗ trống link thì chưa sẵn sàng", () => {
  assert.equal(linkReady({ short_link: null, body: `xem ${LINK_PH}` }), false);
  assert.equal(linkReady({ short_link: "https://s.shopee.vn/a", body: `xem ${LINK_PH}` }), false);
  assert.equal(linkReady({ short_link: "https://s.shopee.vn/a", body: "xem https://s.shopee.vn/a" }), true);
  assert.deepEqual(subIdList("fb-trangsuc-p12-20261219"), ["fb", "trangsuc", "p12", "20261219"]);
});

test("số tiền và giờ trong file", () => {
  assert.equal(parseAmount("₫1.234.567"), 1234567);
  assert.equal(parseAmount("1,234,567"), 1234567);
  assert.equal(parseAmount("12.5"), 12.5);
  assert.equal(parseAmount("12,5"), 12.5);
  assert.equal(parseAmount("19900"), 19900);
  assert.equal(parseAmount(""), 0);
  assert.equal(parseVnTime("2026-12-18 14:03:11"), Date.UTC(2026, 11, 18, 7, 3, 11) / 1000);
  assert.equal(parseVnTime("18/12/2026 14:03"), Date.UTC(2026, 11, 18, 7, 3) / 1000);
});

test("CSV có ngoặc kép, dấu phẩy trong tên, xuống dòng CRLF", () => {
  const rows = parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n');
  assert.deepEqual(rows, [["a", "b"], ["x, y", 'say "hi"']]);
});

test("đọc file Export của Conversion Report: gom theo sub-ID", () => {
  const csv = [
    "Order id,Order Status,Checkout id,Order Time,Item id,Item Name,Purchase Value(₫),Item Total Commission(₫),Affiliate Item Status,Sub_id1,Sub_id2,Sub_id3,Sub_id4,Sub_id5",
    '2612180001,Completed,9001,2026-12-18 14:03:11,42687255000,"Bông tai, bạc S925",199000,"17.910",Completed,fb,trangsuc,p12,20261218,',
    "2612180002,Pending,9002,2026-12-18 20:00:00,53372630126,Dây chuyền,350000,31500,Pending,th,trangsuc,p13,,",
  ].join("\n");
  const r = readConversionCsv(csv);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].conversionId, "9001");
  assert.equal(r.rows[0].itemName, "Bông tai, bạc S925");
  assert.equal(r.rows[0].commission, 17910);
  assert.equal(r.rows[0].utm, "fb-trangsuc-p12-20261218");
  assert.equal(r.rows[1].utm, "th-trangsuc-p13");
  assert.equal(r.rows[1].purchaseTime, Date.UTC(2026, 11, 18, 13) / 1000);
  assert.deepEqual(r.missing, []);
});

test("file tiếng Việt và file sai cột", () => {
  const vn = "Mã đơn hàng;Thời gian đặt hàng;Tên sản phẩm;Tổng hoa hồng sản phẩm(₫);Sub_id1\n123;18/12/2026 10:00;Nhẫn;12.000;fb\n";
  const r = readConversionCsv(vn);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].commission, 12000);
  assert.equal(r.rows[0].conversionId, "csv-123");
  const bad = readConversionCsv("foo,bar\n1,2\n");
  assert.equal(bad.rows.length, 0);
  assert.deepEqual(bad.headers, ["foo", "bar"]);
});
