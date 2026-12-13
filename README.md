# Opalina Affiliate Worker

Khung Cloudflare Worker cho Shopee Affiliate: quét sản phẩm hoa hồng tốt, tạo bài nháp có link tiếp thị gắn sub-ID, kéo báo cáo đơn và có trang quản lý.

**Lưu ý quan trọng:** Worker này dùng **Shopee Affiliate Open API** (AppId + Secret lấy trong trang affiliate.shopee.vn của tài khoản tiếp thị liên kết của anh, sau khi Shopee cấp quyền Open API). Đây không phải khoá của app Opalina trên open.shopee.com (Partner ID / Partner Key), khoá đó không gọi được API affiliate.

## Chức năng
- **Quét sản phẩm** (mỗi 2 giờ): theo từ khoá, sắp theo hoa hồng và lượt bán, lọc đánh giá/lượt bán, chấm điểm.
- **Tạo bài nháp** theo kênh: kiểm tra lại giá, tạo link rút gọn với sub-ID `kênh-ngách-pID-ngày`, ghi rõ "Quảng cáo", không dùng "nhất/số 1". Có thể bật AI viết bài (API kiểu OpenAI).
- **Không tự đăng**: bài nằm ở "Bài chờ duyệt", anh duyệt, đăng tay rồi bấm "Đã đăng".
- **Báo cáo đơn** (23:30 hằng ngày, giờ VN): gom đơn và hoa hồng theo kênh, ngách, bài.
- **Trang quản lý**: Tổng quan, Sản phẩm, Bài chờ duyệt, Đơn & hoa hồng, Cài đặt, Nhật ký. Đăng nhập bằng ADMIN_TOKEN. Chạy tốt trên điện thoại, có nút đổi nền sáng/tối, mỗi trang khoảng 6 KB, không tải file ngoài.
- **Chế độ giả (MOCK=1)**: chạy thử với dữ liệu giả khi chưa có quyền Open API.

## Chạy thử trên máy
```bash
npm install
echo "ADMIN_TOKEN=mat-khau-thu" > .dev.vars
npm run db:local
npm run dev        # mở http://localhost:8787
```

## Tự deploy bằng GitHub Actions (khuyên dùng)
Mỗi lần đẩy mã lên nhánh main, GitHub tự kiểm tra, tạo D1 nếu chưa có, tạo bảng và deploy.
Anh chỉ cần đặt 3 secret trong repo: Settings → Secrets and variables → Actions → New repository secret.
- `CLOUDFLARE_API_TOKEN`: tạo ở dash.cloudflare.com → My Profile → API Tokens → Create Token → mẫu "Edit Cloudflare Workers", thêm quyền Account · D1 · Edit.
- `CLOUDFLARE_ACCOUNT_ID`: lấy ở trang Workers & Pages, cột bên phải.
- `ADMIN_TOKEN`: mã anh tự đặt để vào trang quản lý.
Rồi vào tab Actions → "Deploy lên Cloudflare" → Run workflow. Nếu tài khoản chưa có tên miền workers.dev, mở Workers & Pages một lần để Cloudflare tạo.

## Triển khai bằng tay trên máy anh
```bash
npx wrangler login                      # đăng nhập Cloudflare trên trình duyệt
npx wrangler d1 create opl-affiliate    # chép database_id vào wrangler.toml
npm run db:remote                       # tạo bảng
npx wrangler secret put ADMIN_TOKEN     # mã vào trang quản lý, tự đặt dài và khó đoán
npm run deploy
```
Khi Shopee cấp quyền Affiliate Open API:
```bash
npx wrangler secret put SHOPEE_APP_ID
npx wrangler secret put SHOPEE_SECRET
```
rồi sửa `MOCK = "0"` trong wrangler.toml và `npm run deploy` lại.

Nên bật thêm **Cloudflare Access** (Zero Trust, miễn phí tới 50 người) cho địa chỉ Worker để chỉ email của anh vào được.

## Bảo mật
- Header bảo mật trên mọi trang: CSP có nonce, chặn nhúng iframe, HSTS, không gửi referrer, không cho máy tìm kiếm lập chỉ mục.
- Giới hạn tần suất theo IP: 120 request/phút, 30 lần ghi/phút, 10 lần thử đăng nhập/phút. Quá ngưỡng trả 429.
- Sai mã đăng nhập 5 lần trong 15 phút: khoá IP đó 15 phút (lưu trong bảng `auth_fail`).
- Phiên đăng nhập ký HMAC, hết hạn sau 7 ngày. Đổi ADMIN_TOKEN là mọi phiên cũ mất hiệu lực.
- Chặn gửi form từ trang khác, giới hạn dữ liệu gửi lên 64 KB, đường dẫn lạ trả 404 ngay.
- Nút "Chạy quét ngay" và "Kéo báo cáo đơn" cách nhau ít nhất 60 giây.
- Chống DDoS lớn do mạng Cloudflare tự lo. Muốn chặn chặt hơn: gắn tên miền riêng để dùng luật WAF Rate Limiting, hoặc bật Cloudflare Access.
- ADMIN_TOKEN nên dài từ 16 ký tự. Trang Tổng quan sẽ nhắc nếu ngắn hơn.

Kế hoạch đăng nhập bằng tài khoản xem ở [PLAN.md](PLAN.md).

## Giới hạn gói Free
10ms CPU mỗi lần chạy, 100.000 request/ngày, D1 5 triệu lượt đọc/ngày. Nếu quét nhiều từ khoá bị quá thời gian, giảm `per_run` hoặc dùng gói Paid $5/tháng.

## Lỗi Shopee hay gặp
- `10035`: tài khoản chưa được cấp quyền Open API.
- `10020`: sai AppId/Secret hoặc lệch giờ.
- `10030`: gọi quá nhanh, chờ rồi chạy lại.

## Chưa làm (để sau)
Tự đăng lên Facebook/Threads/WordPress, TikTok/Lazada qua AccessTrade, video.
