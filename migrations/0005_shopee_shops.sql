-- Token shop cấp quyền cho app AMS (Shopee Open Platform), đã mã hoá AES-GCM bằng khoá suy ra từ ADMIN_TOKEN.
CREATE TABLE IF NOT EXISTS shopee_shops (
  shop_id INTEGER PRIMARY KEY,
  partner_id INTEGER NOT NULL,
  access_enc TEXT NOT NULL,
  refresh_enc TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  refresh_expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, platform TEXT NOT NULL, created_at INTEGER NOT NULL);
