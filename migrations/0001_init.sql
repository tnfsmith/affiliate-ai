CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('keywords', 'nước tẩy rửa,giấy vệ sinh,khăn giấy,túi thơm,hộp đựng đồ'),
  ('niche', 'nhacua'),
  ('channels', 'fb,th,web'),
  ('min_rating', '4.7'),
  ('min_sales', '100'),
  ('xtra_only', '0'),
  ('use_llm', '0'),
  ('per_run', '20');

CREATE TABLE IF NOT EXISTS offers (
  item_id TEXT PRIMARY KEY,
  shop_id TEXT,
  shop_name TEXT,
  product_name TEXT NOT NULL,
  image_url TEXT,
  product_link TEXT,
  offer_link TEXT,
  price_min REAL,
  price_max REAL,
  discount_rate INTEGER,
  rating REAL,
  sales INTEGER,
  commission_rate REAL,
  seller_rate REAL,
  shopee_rate REAL,
  est_commission REAL,
  score REAL,
  keyword TEXT,
  period_end INTEGER,
  first_seen INTEGER NOT NULL,
  last_checked INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'  -- new | hidden
);
CREATE INDEX IF NOT EXISTS idx_offers_score ON offers(score DESC);

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  short_link TEXT,
  sub_ids TEXT,
  body TEXT NOT NULL,
  price_at_check REAL,
  checked_at INTEGER,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | approved | posted | removed
  created_at INTEGER NOT NULL,
  posted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_posts_item_channel ON posts(item_id, channel, created_at);

CREATE TABLE IF NOT EXISTS conversions (
  conversion_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT,
  purchase_time INTEGER,
  order_status TEXT,
  item_status TEXT,
  actual_amount REAL,
  item_commission REAL,
  utm_content TEXT,
  sub1 TEXT, sub2 TEXT, sub3 TEXT, sub4 TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (conversion_id, order_id, item_id)
);

CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  message TEXT
);
