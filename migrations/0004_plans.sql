-- Plan chiến dịch theo dịp sale (Worker cũng tự tạo các bảng này nếu chưa có).
CREATE TABLE IF NOT EXISTS plans (id INTEGER PRIMARY KEY AUTOINCREMENT, camp_key TEXT NOT NULL, name TEXT NOT NULL,
  camp_at INTEGER NOT NULL, targets TEXT NOT NULL DEFAULT '', keywords TEXT, status TEXT NOT NULL DEFAULT 'draft', note TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS plan_posts (plan_id INTEGER NOT NULL, post_id INTEGER NOT NULL, run_at INTEGER NOT NULL,
  phase TEXT NOT NULL, ai INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (plan_id, post_id));
CREATE INDEX IF NOT EXISTS idx_plans_key ON plans(camp_key, status);
