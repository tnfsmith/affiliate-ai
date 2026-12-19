# Opalina Affiliate Worker

Khung Cloudflare Worker cho Shopee Affiliate: quét sản phẩm hoa hồng tốt, tạo bài nháp có link tiếp thị gắn sub-ID, kéo báo cáo đơn và có trang quản lý.

**Lưu ý quan trọng:** Worker này dùng **Shopee Affiliate Open API** (AppId + Secret lấy trong trang affiliate.shopee.vn của tài khoản tiếp thị liên kết của anh, sau khi Shopee cấp quyền Open API). Đây không phải khoá của app Opalina trên open.shopee.com (Partner ID / Partner Key), khoá đó không gọi được API affiliate.

## Chức năng
- **Quét sản phẩm** (mỗi 2 giờ): theo từ khoá, sắp theo hoa hồng và lượt bán, lọc đánh giá/lượt bán, chấm điểm.
- **Tạo bài nháp** theo kênh: kiểm tra lại giá, tạo link rút gọn với sub-ID `kênh-ngách-pID-ngày`, ghi rõ "Quảng cáo", không dùng "nhất/số 1". Có thể bật AI viết bài (xem mục AI viết bài).
- **Duyệt và xếp lịch một lần**: ở trang "Bài viết" (tab Nháp, Đã duyệt, Đã đăng) mỗi bài có ô tick các nơi đăng, nút "Duyệt & xếp lịch" (tự chọn khung giờ trống), "Đăng ngay", "Lưu", "Hẹn giờ cụ thể" và "Xoá".
- **Tự tạo bài** (tắt mặc định): Cài đặt → Tự động → "Số bài tự tạo sau mỗi lần quét". Ứng dụng chọn sản phẩm điểm cao, khác shop nhau, chưa có bài trong 14 ngày. Bật thêm "Tự duyệt và xếp lịch" thì bài vào lịch luôn lên các "Nơi đăng mặc định". Đang có từ 30 bài nháp thì tạm dừng tạo thêm.
- **Chia sẻ tay**: mỗi bài có nút mở sẵn trang chia sẻ của Facebook, Threads, X, Telegram, LinkedIn (anh tự bấm đăng ở đó).
- **Đăng tự động theo lịch**: Facebook Page, Threads, Telegram. Chọn giờ (giờ VN) hoặc để trống để tự xếp vào khung giờ trống (`post_slots`, mặc định 09:00, 12:30, 20:00), tối đa `max_per_day` bài/ngày mỗi nền tảng. Cron 15 phút một lần đăng các lịch đến giờ, lỗi thì thử lại tối đa 3 lần, bài bị ngắt giữa chừng quá 10 phút tự đưa lại hàng chờ. Trang "Lịch đăng" chia theo ngày, có mục "Lỗi cần xem" với nút "Thử lại", và lịch sử kèm link bài. Khi `DRY_RUN=1` lịch vẫn chạy nhưng không đăng thật.
- **Báo cáo đơn** (23:30 hằng ngày, giờ VN): gom đơn và hoa hồng theo kênh, ngách, bài.
- **Trang quản lý**: menu chia nhóm Tổng quan · Nội dung (Sản phẩm, Bài viết) · Đăng bài (Lịch đăng, Kết nối) · Kết quả (Đơn & hoa hồng) · Hệ thống (Cài đặt, Nhật ký). Tổng quan có các bước thiết lập còn thiếu, "Việc cần làm" và tình trạng từng việc tự động. Thanh trên cùng luôn hiện "Dữ liệu giả" / "Chế độ thử" / "Đăng thật". Đăng nhập bằng ADMIN_TOKEN. Chạy tốt trên điện thoại, có nút đổi nền sáng/tối, mỗi trang khoảng 6 KB, không tải file ngoài.
- **Chiến dịch theo dịp sale** (trang "Chiến dịch"): lịch Shopee tự tính cho mọi năm gồm ngày đôi 1.1 đến 12.12 (siêu sale 6.6, 9.9, 10.10, 11.11, 12.12), giữa tháng 15, lương về 25, 14/2, 8/3, 30/4, 1/6, Tựu trường, Trung thu, 20/10, 20/11, Black Friday, Giáng sinh và Sắm Tết theo âm lịch. Mỗi dịp có bộ từ khoá và ngách riêng (sửa và lưu lại được). Nút **Lên plan** quét đúng từ khoá dịp, chọn sản phẩm tốt khác shop, viết bài nháp theo 3 giai đoạn Hâm nóng, Mở sale, Giờ chót và gắn sẵn giờ đăng vào khung 0H, 12H, 20H. Xem lại rồi bấm **Duyệt & xếp lịch cả plan**. Bật "Tự lên plan trước dịp lớn" thì ứng dụng tự tạo plan nháp (không tự xếp lịch).
- **Chế độ giả (MOCK=1)**: chạy thử với dữ liệu giả khi chưa có quyền Open API.

## Chạy thử trên máy
```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev        # mở http://localhost:8787
```

## Tự deploy khi commit lên GitHub (Cloudflare Workers Builds)
Worker `opl-affiliate` trên Cloudflare được nối với repo này (Worker → Settings → Build).
Mỗi lần push lên nhánh `main`, Cloudflare tự cài gói và chạy `npx wrangler deploy`. Xem kết quả ở Worker → Deployments hoặc dấu tích bên cạnh commit trên GitHub.
- Không cần API token nào trong GitHub: Cloudflare tự quản lý khoá cho bản build.
- `keep_vars = true` trong wrangler.toml: các biến anh đặt trên dashboard (DRY_RUN, MOCK, LLM_...) và các Secret không bị deploy ghi đè.
- GitHub Actions chỉ còn kiểm tra kiểu và chạy test, không deploy, để không deploy hai lần.
- Khi thêm migration mới trong `migrations/`, chạy `npm run db:remote` trên máy (hoặc dán SQL vào D1 Console). Mọi migration đều viết kiểu `IF NOT EXISTS` / `OR IGNORE` nên chạy lại không sao.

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
rồi đổi biến `MOCK` thành `0` ở Worker → Settings → Variables.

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

## Kết nối mạng xã hội
Đặt các khoá dưới dạng Secret (Worker → Settings → Variables and secrets), nền tảng nào có khoá thì nền tảng đó đăng được:
- **Facebook Page**: `FB_PAGE_ID`, `FB_PAGE_TOKEN`. Token Page lấy từ `GET /me/accounts` bằng token người dùng dài hạn (token này không hết hạn), app Meta cần quyền `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`. Graph API v27.0.
- **Threads**: `THREADS_TOKEN` (token dài hạn, quyền `threads_basic`, `threads_content_publish`), `THREADS_USER_ID` (bỏ trống thì dùng `me`). Token Threads hết hạn sau 60 ngày: làm mới bằng `GET https://graph.threads.com/refresh_access_token?grant_type=th_refresh_token&access_token=...` rồi cập nhật Secret. Bài Threads tối đa 500 ký tự, Worker tự cắt nhưng giữ link và dòng "Quảng cáo".
- **Telegram**: `TELEGRAM_BOT_TOKEN` (tạo bằng @BotFather), `TELEGRAM_CHAT_ID` (vd `@tenkenh`, bot phải là admin của kênh).
Sau khi đặt khoá: vào "Kết nối" → "Kiểm tra kết nối", thử vài bài với `DRY_RUN=1`, ổn rồi đổi `DRY_RUN` thành `0`. Cron cần có `*/15 * * * *` (Settings → Trigger events).

### Đăng nhập Facebook và YouTube ngay trong trang quản trị (trang "Mạng XH")
Các khoá đã có sẵn trên Cloudflare với giá trị tạm `CHUA_DAT` (ứng dụng coi là chưa đặt). Anh chỉ cần bấm vào từng Secret, sửa giá trị thật.
- **Facebook**: tạo app ở developers.facebook.com (loại Business), thêm sản phẩm Facebook Login, ở "Valid OAuth Redirect URIs" điền
  `https://opl-affiliate.xomtroprocd.workers.dev/oauth/fb/callback`. Đặt `FB_APP_ID`, `FB_APP_SECRET`. Vào "Mạng XH" → "Đăng nhập Facebook", chọn các Page, rồi bấm "Dùng để đăng" ở Page muốn lên lịch. Muốn đăng cho người ngoài app thì app cần qua App Review cho `pages_manage_posts`.
- **YouTube**: ở Google Cloud Console bật YouTube Data API v3, tạo OAuth client loại Web application, Authorized redirect URI
  `https://opl-affiliate.xomtroprocd.workers.dev/oauth/yt/callback`. Đặt `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. API YouTube chỉ cho tải video lên, không đăng bài chữ, nên kênh được lưu để dùng khi có video.
- Token được mã hoá (AES-GCM) rồi mới lưu vào D1, khoá suy ra từ `ADMIN_TOKEN`. Đổi `ADMIN_TOKEN` thì bấm đăng nhập Facebook/YouTube lại.

## AI viết bài (chọn 9router hoặc Dify)
Cài đặt → Viết bài → "AI viết bài":
- **API kiểu OpenAI** (9router, sau này Hermes agent): điền "Địa chỉ API" (ví dụ `https://9router.aivnd.com/v1`) và "Tên model" (tên combo trong 9router, ví dụ `cskh-chat`). Khoá đặt trên Cloudflare: Secret `LLM_API_KEY` (tạo trong 9router → Endpoint & Key → Create Key).
- **Dify agent**: điền "Địa chỉ Dify" (`https://app1.ainextbrain.com/v1`). Khoá đặt trên Cloudflare: Secret `DIFY_API_KEY` (Dify → agent Opalina Affiliate Writer → Access Point → Backend Service API → API Key). Ứng dụng tự nhận loại app Dify (Agent, Chatbot, Text generator, Workflow) và đọc luồng trả lời.
- **Hermes agent (sau)**: bật API server của Hermes (`API_SERVER_ENABLED=true`, `API_SERVER_KEY`), mở ra ngoài bằng một địa chỉ https (tunnel), rồi chọn "API kiểu OpenAI", địa chỉ `https://<tunnel>/v1`, model `hermes-agent`, khoá đặt vào `LLM_API_KEY`.
- Nút **So sánh 9router và Dify** ở cuối trang Cài đặt gửi cùng 1 sản phẩm mẫu cho cả hai, đặt 2 bài cạnh nhau kèm số giây trả lời.
- AI chỉ được dùng thông tin có thật (tên, giá, đã bán, đánh giá, dịp), không chèn link, không dùng từ cấm; ứng dụng còn tự lọc lại và tự gắn giá, link, dòng Quảng cáo. AI lỗi hoặc chậm thì bài dùng mẫu có sẵn. Khi lên plan, AI chỉ viết trong khoảng 45 giây đầu, phần còn lại bấm "AI viết lại cả plan".

## Dán link tay (không có Affiliate Open API)
Shopee không cấp Affiliate Open API cho tài khoản mới, nên mặc định ứng dụng chạy chế độ **dán link tay** (Cài đặt → Viết bài → "Link affiliate"). Khi có `SHOPEE_APP_ID`, `SHOPEE_SECRET` và `MOCK=0` thì tự chuyển sang gọi API.
1. Trang Sản phẩm → ô **Thêm sản phẩm**: dán link sản phẩm Shopee, tên, giá, % hoa hồng (xem ở affiliate.shopee.vn). Nút "Ẩn dữ liệu giả" bỏ sản phẩm mẫu và bài nháp có link MOCK.
2. Viết bài như cũ. Bài mới có chỗ trống `[LINK_AFFILIATE]` thay cho link.
3. Trang Bài viết: mỗi bài hiện link sản phẩm và Sub_id1..5 dựng sẵn. Mở affiliate.shopee.vn → Custom Link, dán link sản phẩm và các Sub_id, bấm lấy link, rồi dán link `https://s.shopee.vn/...` vào ô "Link affiliate" của bài. Bài chưa có link thì không cho xếp lịch, và lịch đăng sẽ báo lỗi thay vì đăng bài thiếu link.
4. Trang Đơn & hoa hồng → **Nhập file Conversion Report**: ở affiliate.shopee.vn → Báo cáo → Conversion Report bấm Export, tải file CSV, chọn file và bấm Nhập. Ứng dụng nhận tên cột tiếng Anh hoặc tiếng Việt, gộp đơn theo Sub_id để biết bài nào ra đơn. Nhập lại cùng file không bị đếm trùng. Nếu không nhận ra cột, trang báo tên các cột trong file để sửa. File Excel (.xlsx) thì lưu lại thành CSV trước.

## Kiểm tra Affiliate Open API (trang "Đơn & hoa hồng")
Khi đã đặt `SHOPEE_APP_ID` và `SHOPEE_SECRET`, nút **Kiểm tra** gọi thật (kể cả lúc `MOCK=1`): tìm sản phẩm theo từ khoá, sản phẩm và hoa hồng cấp shop của shop Opalina (nếu đã nối AMS), tạo 1 link rút gọn thử với sub-ID `test-apicheck`, và báo cáo đơn 7 ngày. Mọi API đều được thì đổi `MOCK` thành `0`. Lỗi 10035 là tài khoản chưa được Shopee mở Open API, 10020 là sai AppId/Secret hoặc lệch giờ.
Trang Sản phẩm có nút **Quét sản phẩm Opalina**: lấy sản phẩm của shop Opalina có hoa hồng affiliate (productOfferV2 lọc shopId), lưu với từ khoá "Opalina".
Có thêm `shopOffers` (shopOfferV2) và `validatedReport` trong `src/shopee.ts`, theo Open API Explorer V2 của Shopee Việt Nam.

## Shopee AMS của shop (trang "Shopee AMS")
Đọc chiến dịch tiếp thị liên kết **phía shop Opalina** qua nhóm API AMS của Shopee Open Platform v2 (`src/ams.ts`). Khác với phần Affiliate Open API ở trên (tài khoản tiếp thị liên kết, tạo link): AMS không tạo link affiliate, mà cho shop xem và quản lý Open Campaign, Targeted Campaign, % hoa hồng, hiệu quả và đối soát.
- Cần app loại **Affiliate Marketing Solution Management** trên open.shopee.com (app "opalina affiliate"). App "opalina" loại Seller In House System không gọi được AMS.
- Secret trên Cloudflare: `SHOPEE_OP_PARTNER_ID` (Live Partner ID), `SHOPEE_OP_PARTNER_KEY` (Live API Partner Key). Biến tuỳ chọn `SHOPEE_OP_REDIRECT`: địa chỉ Shopee chuyển về sau khi cấp quyền. Shopee chỉ nhận tên miền khai báo ở "Live Redirect URL Domain" của app (hiện là `https://opalina.vn`), nên:
  - hoặc đặt `SHOPEE_OP_REDIRECT=https://opalina.vn/` rồi dán địa chỉ Shopee chuyển về vào ô "Kết nối" ở trang Shopee AMS (trong 10 phút);
  - hoặc đổi Live Redirect URL Domain sang tên miền của Worker, khi đó Worker tự nhận ở `/oauth/shopee/callback`.
- Chạy `npm run db:remote` (bảng `shopee_shops`, migration 0005). Token mã hoá AES-GCM như token Facebook, tự làm mới 4 giờ một lần, refresh token 30 ngày.
- Shop phải đồng ý điều khoản AMS trong Kênh Người Bán → Tiếp thị liên kết, nếu không Shopee trả `error_business` "Please agree to the AMS T&C".
- Nút **Kiểm tra API AMS** gọi lần lượt 24 API đọc, mỗi danh sách 10 dòng, ghi kết quả từng API (được, lỗi kèm mã và request_id, bỏ qua) và hiện bảng sản phẩm Open Campaign, Targeted Campaign, số liệu 30 ngày.
- **12 API ghi bị chặn cứng** trong `amsGet` (thêm/bỏ sản phẩm, đổi % hoa hồng, tạo/sửa/kết thúc Targeted Campaign, bật tự thêm sản phẩm mới). Chỉ mở từng cái khi chủ shop đồng ý.

## Giới hạn gói Free
10ms CPU mỗi lần chạy, 100.000 request/ngày, D1 5 triệu lượt đọc/ngày. Nếu quét nhiều từ khoá bị quá thời gian, giảm `per_run` hoặc dùng gói Paid $5/tháng.

## Lỗi Shopee hay gặp
- `10035`: tài khoản chưa được cấp quyền Open API.
- `10020`: sai AppId/Secret hoặc lệch giờ.
- `10030`: gọi quá nhanh, chờ rồi chạy lại.

## Chưa làm (để sau)
Tự làm mới token Threads, đăng ảnh sản phẩm, Zalo OA, WordPress, TikTok/Lazada qua AccessTrade, video.
