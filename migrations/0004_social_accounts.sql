-- Tài khoản Facebook Page / kênh YouTube đăng nhập qua trang Mạng XH (token đã mã hoá).
CREATE TABLE IF NOT EXISTS social_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  ext_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_enc TEXT,
  refresh_enc TEXT,
  expires_at INTEGER,
  selected INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  UNIQUE(platform, ext_id)
);
CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, platform TEXT NOT NULL, created_at INTEGER NOT NULL);
