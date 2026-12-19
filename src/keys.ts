// Danh sách khoá đặt trên Cloudflare (Worker → Settings → Variables and secrets, loại Secret).
// Khoá có giá trị tạm "CHUA_DAT" (hoặc để trống) được coi như chưa đặt, để anh tạo sẵn tên khoá rồi điền giá trị thật sau.
import type { Env } from "./types.ts";

export const PLACEHOLDER = "CHUA_DAT";

export const SECRET_KEYS: [keyof Env & string, string][] = [
  ["SHOPEE_APP_ID", "AppId Shopee Affiliate Open API"],
  ["SHOPEE_SECRET", "Secret Shopee Affiliate Open API"],
  ["SHOPEE_OP_PARTNER_ID", "Live Partner ID của app AMS \"opalina affiliate\" trên open.shopee.com"],
  ["SHOPEE_OP_PARTNER_KEY", "Live API Partner Key của app AMS đó"],
  ["LLM_API_KEY", "Khoá AI kiểu OpenAI: 9router, Hermes agent (API_SERVER_KEY)... (tuỳ chọn)"],
  ["DIFY_API_KEY", "Khoá API của app Dify viết bài (tuỳ chọn)"],
  ["FB_APP_ID", "App ID của Meta app, để đăng nhập Facebook lấy danh sách Page"],
  ["FB_APP_SECRET", "App Secret của Meta app"],
  ["FB_PAGE_ID", "ID Page đặt tay (không cần nếu đăng nhập Facebook ở trang Mạng XH)"],
  ["FB_PAGE_TOKEN", "Token Page đặt tay (không cần nếu đăng nhập Facebook)"],
  ["GOOGLE_CLIENT_ID", "OAuth Client ID của Google Cloud, để đăng nhập YouTube"],
  ["GOOGLE_CLIENT_SECRET", "OAuth Client Secret của Google Cloud"],
  ["THREADS_TOKEN", "Token Threads (hết hạn sau 60 ngày)"],
  ["THREADS_USER_ID", "ID người dùng Threads (tuỳ chọn)"],
  ["TELEGRAM_BOT_TOKEN", "Token bot Telegram"],
  ["TELEGRAM_CHAT_ID", "Kênh Telegram, dạng @tenkenh"],
];

export const isUnset = (v: unknown) => typeof v !== "string" || !v.trim() || v.trim().toUpperCase() === PLACEHOLDER;

/** Bản sao env, trong đó khoá còn giá trị tạm bị bỏ đi (thành undefined). */
export function withRealKeys(env: Env): Env {
  const out = { ...env } as Record<string, unknown>;
  for (const [k] of SECRET_KEYS) if (isUnset(out[k])) delete out[k];
  if (isUnset(out.ADMIN_TOKEN)) delete out.ADMIN_TOKEN;
  return out as unknown as Env;
}
