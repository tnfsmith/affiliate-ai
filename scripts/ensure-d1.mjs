// Tạo D1 "opl-affiliate" nếu chưa có, rồi ghi database_id vào wrangler.toml (chỉ trong lần chạy CI).
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const NAME = "opl-affiliate";
const run = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
let list = JSON.parse(run("npx wrangler d1 list --json"));
let db = list.find((d) => d.name === NAME);
if (!db) {
  run(`npx wrangler d1 create ${NAME}`);
  list = JSON.parse(run("npx wrangler d1 list --json"));
  db = list.find((d) => d.name === NAME);
}
if (!db?.uuid) throw new Error("Không tạo hoặc tìm được D1 " + NAME);
const toml = readFileSync("wrangler.toml", "utf8").replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${db.uuid}"`);
writeFileSync("wrangler.toml", toml);
console.log("D1", NAME, "sẵn sàng");
