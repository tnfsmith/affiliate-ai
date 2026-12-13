-- Lịch đăng bài lên mạng xã hội (Worker cũng tự tạo bảng này nếu chưa có).
CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  platform TEXT NOT NULL,                 -- fb | th | tg
  run_at INTEGER NOT NULL,                -- giây UTC
  status TEXT NOT NULL DEFAULT 'pending', -- pending | running | done | dry | failed | cancelled
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  external_id TEXT,
  external_url TEXT,
  created_at INTEGER NOT NULL,
  done_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sched_due ON schedules(status, run_at);
INSERT OR IGNORE INTO settings (key, value) VALUES ('post_slots', '09:00,12:30,20:00'), ('max_per_day', '6');
