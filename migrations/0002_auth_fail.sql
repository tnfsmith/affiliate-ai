-- Đếm số lần đăng nhập sai theo IP để khoá tạm (Worker cũng tự tạo bảng này nếu chưa có).
CREATE TABLE IF NOT EXISTS auth_fail (ip TEXT PRIMARY KEY, n INTEGER NOT NULL, first_at INTEGER NOT NULL, locked_until INTEGER NOT NULL DEFAULT 0);
