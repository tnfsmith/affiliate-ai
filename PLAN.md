# Kế hoạch

## Việc để sau: đăng nhập bằng tài khoản (user/pass)

Yêu cầu của anh Thái (13/12/2026), giữ nguyên văn:

> Bổ sung login với user/pass còn đổi pass và thêm user mới thì đòi hỏi phải là user có id=1, phải có Admin_Token xác thực trước các thay đổi này đối với quyền admin id=1, user khác 1 được đổi pass không cần token admin.

### Hướng làm dự kiến
- Bảng `users` trong D1: `id INTEGER PRIMARY KEY`, `username TEXT UNIQUE`, `pass_hash TEXT`, `salt TEXT`, `created_at`, `updated_at`. User `id=1` là admin.
- Mật khẩu băm bằng PBKDF2-SHA256 (Web Crypto, salt riêng mỗi user, ~100.000 vòng), không lưu mật khẩu gốc.
- Đăng nhập: username + password. Giữ cơ chế khoá IP khi sai nhiều lần và phiên ký HMAC đang có, thêm `user_id` vào phiên.
- Quyền:
  - Thêm user mới: chỉ user `id=1`, và phải nhập đúng `ADMIN_TOKEN` ngay tại form đó.
  - Đổi mật khẩu của user `id=1`: phải là chính user `id=1` và nhập đúng `ADMIN_TOKEN`.
  - User khác `id=1`: tự đổi mật khẩu của mình, chỉ cần mật khẩu cũ, không cần `ADMIN_TOKEN`.
- Lần đầu chạy (bảng `users` trống): tạo user `id=1` sau khi nhập đúng `ADMIN_TOKEN`.
- Đổi mật khẩu thì huỷ các phiên cũ của user đó (lưu `session_version` trong bảng `users`).
- Ghi nhật ký mỗi lần thêm user, đổi mật khẩu, đăng nhập sai.

## Đã làm
- Trang quản lý: CSS gọn, responsive, nền sáng/tối, không tải file ngoài.
- Bảo mật: header bảo mật (CSP có nonce, chặn nhúng iframe, HSTS), giới hạn tần suất theo IP, khoá IP 15 phút khi sai mã 5 lần, phiên ký HMAC hết hạn sau 7 ngày, chặn gửi form từ trang khác, giới hạn kích thước dữ liệu, nút chạy quét cách nhau ít nhất 60 giây.

## Có thể làm thêm
- Gắn Worker vào tên miền riêng trên Cloudflare để bật luật WAF Rate Limiting (gói Free có 1 luật) và tắt địa chỉ workers.dev.
- Cloudflare Access (Zero Trust, miễn phí tới 50 người) chặn trước cả trang đăng nhập.

## Chia sẻ và lịch đăng mạng xã hội (đã làm, 13/12/2026)
- Nút chia sẻ tay: Facebook, Threads, X, Telegram, LinkedIn.
- Đăng tự động theo lịch: Facebook Page (Graph API v27.0), Threads (đăng chữ 1 bước), Telegram (bot). Bảng `schedules`, cron `*/15 * * * *`, thử lại 3 lần, giới hạn bài/ngày, chỉ bài đã duyệt, `DRY_RUN=1` không đăng thật.
- Việc sau: tự làm mới token Threads trước 60 ngày (cần chỗ lưu token đã mã hoá), đăng kèm ảnh sản phẩm, Zalo OA, Instagram (cần ảnh).

## Tự deploy từ GitHub (13/12/2026)
- Worker nối repo qua Cloudflare Workers Builds, nhánh main, lệnh deploy `npx wrangler deploy`.
- `keep_vars = true`; DRY_RUN, MOCK, LLM_* do dashboard quản lý, không nằm trong wrangler.toml.
- GitHub Actions chỉ kiểm tra (typecheck, test).
- Đã nối repo tnfsmith/affiliate-ai với Worker opl-affiliate trong Cloudflare (Settings → Builds), tắt Preview builds.

## Mạng XH: đăng nhập Facebook/YouTube, khoá tạm (13/12/2026)
- Trang "Mạng XH": đăng nhập Facebook lấy danh sách Page, đăng nhập YouTube lấy kênh, lưu D1 (bảng social_accounts, token mã hoá).
- Page được bật "Dùng để đăng" hiện ở ô chọn nền tảng khi lên lịch.
- Các Secret có sẵn giá trị `CHUA_DAT`, anh sửa thành giá trị thật sau khi đăng ký xong.
- Để sau: đăng video lên YouTube khi có nguồn video.


## Sắp xếp lại giao diện và tự động (13/12/2026)
- Menu chia nhóm theo việc, mỗi trang có tiêu đề, một dòng giải thích và nút chính ở góc phải. Số bài nháp và số lỗi hiện ngay trên menu.
- Tổng quan: các bước thiết lập còn thiếu (ẩn khi đã xong), "Việc cần làm", số liệu từ sản phẩm đến hoa hồng, bảng tự động.
- Bài viết: tab theo trạng thái, tick nhiều nơi đăng, "Duyệt & xếp lịch" một lần. Lịch đăng: nhóm theo ngày, "Thử lại" bài lỗi.
- Tự động: `auto_draft` (0 = tắt), `auto_schedule`, `auto_targets`. Chạy sau mỗi lần quét. Quét lỗi ở một từ khoá không làm hỏng các từ khoá khác. `DRY_RUN=1` vẫn chặn đăng thật.

## Chiến dịch theo dịp sale và AI viết bài (13/12/2026)
- `src/campaigns.ts`: lịch dịp sale tự tính theo năm (ngày đôi, 15, 25, lễ, Black Friday, Tết và Trung thu theo bảng âm lịch 2026 đến 2030; năm 2031 cần thêm vào bảng TET, MOON). Ngày trùng nhau được gộp.
- Plan: bảng `plans`, `plan_posts` (Worker tự tạo). Lên plan = quét từ khoá dịp → chọn sản phẩm → bài nháp theo giai đoạn → giờ đăng dự kiến. Duyệt cả plan thì xếp lịch đúng giờ đó.
- AI: `ai_provider` = off / openai (9router, Hermes) / dify. Đã tạo agent "Opalina Affiliate Writer" trong Dify app1.ainextbrain.com.
- Để sau: Hermes agent qua tunnel; chọn model riêng cho Threads; AI gợi ý từ khoá theo xu hướng; ảnh sản phẩm cho bài.
