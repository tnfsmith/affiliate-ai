import type { Env } from "./types.ts";

export type Settings = Record<string, string>;

export async function getSettings(env: Env): Promise<Settings> {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const s: Settings = {};
  for (const r of results ?? []) s[r.key] = r.value;
  return s;
}

export async function setSetting(env: Env, key: string, value: string) {
  await env.DB.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .bind(key, value).run();
}

export const isMock = (env: Env) => env.MOCK === "1" || !env.SHOPEE_APP_ID || !env.SHOPEE_SECRET;
export const nowSec = () => Math.floor(Date.now() / 1000);

export async function logRun(env: Env, job: string, ok: boolean, message: string) {
  await env.DB.prepare("INSERT INTO runs(job, started_at, ok, message) VALUES(?,?,?,?)")
    .bind(job, nowSec(), ok ? 1 : 0, message.slice(0, 1000)).run();
}

/** sub-ID chỉ cho phép chữ và số (theo quy ước Shopee). */
export const cleanSub = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^A-Za-z0-9]/g, "").slice(0, 30);

export function vnDate(sec: number) {
  return new Date(sec * 1000).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

export function yyyymmdd(sec: number) {
  const d = new Date((sec + 7 * 3600) * 1000);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}
