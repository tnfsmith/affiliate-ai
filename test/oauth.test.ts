import { test } from "node:test";
import assert from "node:assert/strict";
import { isUnset, withRealKeys, PLACEHOLDER } from "../src/keys.ts";
import { redirectUri, seal, startUrl, takeState, unseal } from "../src/oauth.ts";
import { publishFacebookPage } from "../src/social.ts";

test("khoá tạm CHUA_DAT được coi như chưa đặt", () => {
  assert.equal(isUnset(PLACEHOLDER), true);
  assert.equal(isUnset(" chua_dat "), true);
  assert.equal(isUnset(""), true);
  assert.equal(isUnset(undefined), true);
  assert.equal(isUnset("abc"), false);
  const env: any = { FB_APP_ID: "CHUA_DAT", TELEGRAM_CHAT_ID: "@x", ADMIN_TOKEN: "CHUA_DAT", DB: {} };
  const out: any = withRealKeys(env);
  assert.equal(out.FB_APP_ID, undefined);
  assert.equal(out.ADMIN_TOKEN, undefined);
  assert.equal(out.TELEGRAM_CHAT_ID, "@x");
  assert.equal(env.FB_APP_ID, "CHUA_DAT");
});

test("mã hoá token: giải đúng khoá, sai khoá thì null", async () => {
  const s = await seal("khoa-1", "PAGE_TOKEN_abc");
  assert.ok(!s.includes("PAGE_TOKEN"));
  assert.equal(await unseal("khoa-1", s), "PAGE_TOKEN_abc");
  assert.equal(await unseal("khoa-2", s), null);
  assert.equal(await unseal("khoa-1", "rác"), null);
});

function fakeDb() {
  const states = new Map<string, { platform: string; created_at: number }>();
  const stmt = (sql: string, args: any[] = []) => ({
    bind: (...a: any[]) => stmt(sql, a),
    async run() {
      if (sql.startsWith("INSERT INTO oauth_states")) states.set(args[0], { platform: args[1], created_at: args[2] });
      return { meta: { changes: 1 } };
    },
    async first() {
      if (sql.startsWith("DELETE FROM oauth_states WHERE state=?")) {
        const r = states.get(args[0]);
        if (!r || r.platform !== args[1]) return null;
        states.delete(args[0]);
        return { created_at: r.created_at };
      }
      return null;
    },
  });
  return { prepare: (sql: string) => stmt(sql), batch: async (list: any[]) => Promise.all(list.map((s) => s.run())) };
}

test("đăng nhập Facebook: URL đúng và state chỉ dùng được 1 lần", async () => {
  const env: any = { FB_APP_ID: "111", FB_APP_SECRET: "s", DB: fakeDb() };
  const u = new URL(await startUrl(env, "fb", "https://x.workers.dev", 1000));
  assert.equal(u.origin + u.pathname, "https://www.facebook.com/v27.0/dialog/oauth");
  assert.equal(u.searchParams.get("client_id"), "111");
  assert.equal(u.searchParams.get("redirect_uri"), redirectUri("https://x.workers.dev", "fb"));
  assert.match(u.searchParams.get("scope")!, /pages_manage_posts/);
  const st = u.searchParams.get("state")!;
  assert.match(st, /^[a-f0-9]{64}$/);
  assert.equal(await takeState(env, st, "yt", 1001), false);
  assert.equal(await takeState(env, st, "fb", 1001), true);
  assert.equal(await takeState(env, st, "fb", 1002), false);
});

test("state quá 10 phút bị từ chối", async () => {
  const env: any = { GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", DB: fakeDb() };
  const u = new URL(await startUrl(env, "yt", "https://x.workers.dev", 1000));
  assert.equal(u.searchParams.get("access_type"), "offline");
  assert.equal(await takeState(env, u.searchParams.get("state")!, "yt", 1000 + 601), false);
});

test("đăng lên Page bằng token của Page", async () => {
  const orig = globalThis.fetch;
  let seen = "";
  globalThis.fetch = (async (url: any, init: any) => {
    seen = String(url) + " " + String(init.body);
    return new Response(JSON.stringify({ id: "123_456" }), { status: 200 });
  }) as any;
  try {
    const r = await publishFacebookPage("123", "TOKEN_x", "Xin chào", "https://s.shopee.vn/a");
    assert.equal(r.id, "123_456");
    assert.match(seen, /\/123\/feed/);
  } finally {
    globalThis.fetch = orig;
  }
});
