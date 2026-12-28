# Hệ thống đặt vé xe khách trực tuyến — Kiến trúc hướng dịch vụ

MVP triển khai 4 dịch vụ cốt lõi + API Gateway, đúng theo báo cáo phân tích/thiết kế:

| Service | Port (qua Gateway) | Chức năng |
|---|---|---|
| Trip Service | /api/trips | Quản lý tuyến, chuyến, sơ đồ ghế (công khai) |
| User Service | /api/auth | Đăng ký, đăng nhập, cấp JWT (công khai) |
| Booking Service | /api/bookings | Giữ ghế (Redis), điều phối SAGA (**yêu cầu đăng nhập**) |
| Payment Service | (nội bộ, không qua Gateway) | Mô phỏng thanh toán, chỉ Booking Service gọi |
| Ticket Service | /api/tickets (chỉ vài route) | Xuất vé (nội bộ), tra cứu vé, soát vé |
| Notification Service | (nội bộ, không qua Gateway) | Gửi email/SMS xác nhận — stateless |
| API Gateway | :8081 | Điểm vào duy nhất, xác thực JWT tập trung |
| **Frontend (React + Vite + Tailwind)** | **:5173** | **Giao diện tìm chuyến, chọn ghế, thanh toán, xem vé** |

Tất cả 6 dịch vụ backend + frontend trong thiết kế ban đầu đã được cài đặt đầy đủ.

## Xác thực (JWT)

Gateway xác thực token tại tầng cổng vào (API Gateway pattern) — Booking Service tin tưởng header `x-user-id` do Gateway gắn vào, không cần tự verify JWT lần nữa. Route `/api/trips` và `/api/auth` không yêu cầu đăng nhập; route `/api/bookings` bắt buộc có `Authorization: Bearer <token>`.

**Đăng ký:**
```bash
curl -X POST http://localhost:8081/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Dương Quốc Khánh","email":"khanh@example.com","password":"123456"}'
```
Lưu lại `token` trả về.

**Đăng nhập:**
```bash
curl -X POST http://localhost:8081/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"khanh@example.com","password":"123456"}'
```

## Vai trò và phân quyền

| Vai trò | Làm được |
|---|---|
| Khách vãng lai (chưa đăng nhập) | Xem chuyến, xem sơ đồ ghế, tra cứu vé theo mã, đăng ký / đăng nhập |
| `CUSTOMER` Khách hàng | Giữ ghế (kèm điểm đón/trả), thanh toán QR, **Vé của tôi** và **xem hóa đơn**, tra cứu vé, sửa họ tên, SĐT, đổi mật khẩu (`/account`) |
| `STAFF` Nhân viên bán vé | Bán vé tại quầy; xem khách theo chuyến (đã lên xe hay chưa), không soát vé. Soát vé do **lơ xe** làm trên chuyến được phân công |
| `ADMIN` Quản lý | Menu bên trái: chuyến xe, nhân sự và chấm công, lương, mã giảm giá, doanh thu, hóa đơn, đối soát hoàn tiền, thanh toán QR, tài khoản, nhật ký |

Hệ thống phục vụ **một nhà xe (Nhà xe Quốc Khánh)**.

Mỗi vai trò có **không gian làm việc và menu riêng, không kế thừa chức năng của vai trò khác** (sau đăng nhập tự chuyển về trang của vai trò). Gateway chặn theo vai trò: đặt vé chỉ `CUSTOMER`, soát vé chỉ `STAFF`, tạo/sửa chuyến, xem hành khách và quản trị chỉ `ADMIN`. Muốn thử đủ cần 3 tài khoản: khách, nhân viên và quản lý.

- Đăng ký luôn tạo `CUSTOMER`. Chỉ `ADMIN` mới nâng quyền người khác; không thể tự hạ quyền của chính mình.
- Tài khoản quản trị đầu tiên được tạo từ biến môi trường `ADMIN_EMAIL` / `ADMIN_PASSWORD` trong `docker-compose.yml` (mặc định `admin@benve.local` / `Admin@12345`). **Đổi mật khẩu này trước khi triển khai thật.**
- Gateway hỏi User Service trạng thái tài khoản ở mỗi request (đệm 5 giây): tài khoản bị khóa hoặc đổi quyền có hiệu lực gần như ngay.
- Gateway kiểm tra vai trò và gắn `x-user-id`, `x-user-role`; header do client tự gửi luôn bị xóa. Payment, Notification và `POST /tickets/issue` là nội bộ nên không mở qua Gateway. Các service không còn publish cổng ra máy host, chỉ Gateway (8081) và frontend (5173).
- Test: `tests/rbac/README.md`.

## Thanh toán bằng mã QR (VietQR)

- ADMIN vào **Thanh toán QR** (`/admin/payment`) để khai báo ngân hàng nhận tiền, số tài khoản, tên chủ tài khoản, tiền tố nội dung chuyển khoản, bật/tắt QR và xem thử QR 10.000đ.
- Khi khách bấm Thanh toán, frontend tự sinh mã QR VietQR cho **từng đơn** (đúng số tiền, nội dung `<tiền tố> <8 ký tự mã đơn>`), tạo ngay trong trình duyệt, không cần Internet (`frontend/src/lib/vietqr.js`).
- Cấu hình lưu ở bảng `payment_settings` (Payment Service, tự tạo khi khởi động, không cần reset volume). Đọc: `GET /api/payment-settings` (cần đăng nhập). Sửa: `PUT /api/admin/payment-settings` (chỉ ADMIN).
- Mặc định là số tài khoản giả, cần nhập tài khoản thật trước khi demo.
- **Tự động xác nhận khi nhận tiền (webhook):** ứng dụng không tự nhìn thấy tài khoản ngân hàng, nên dùng dịch vụ trung gian báo biến động số dư (đã làm theo định dạng **SePay**). Khi có tiền vào, dịch vụ gọi `POST /api/webhooks/bank` kèm header `Authorization: Apikey <BANK_WEBHOOK_KEY>`. Booking Service tìm đơn theo nội dung `<tiền tố><8 ký tự mã đơn>`, đối chiếu số tiền (đủ hoặc dư) rồi tự xác nhận đơn, xuất vé, gửi email. Trang thanh toán của khách tự chuyển sang vé, **khách không có nút tự xác nhận**.
- Khi QR bật, API `POST /bookings/:id/confirm` bị chặn (403 `PAYMENT_BY_TRANSFER`) để khách không gọi tay bỏ qua thanh toán. Khi ADMIN tắt QR thì quay về chế độ mô phỏng cũ.
- Các giao dịch lưu ở bảng `bank_transactions` (chống xử lý trùng theo `id` giao dịch, phục vụ đối soát) với trạng thái: `MATCHED`, `UNMATCHED`, `AMOUNT_MISMATCH` (chuyển thiếu), `LATE_NEEDS_REFUND` (tiền về sau khi hết hạn giữ ghế), `DUPLICATE_PAYMENT`, `NEEDS_REFUND`. ADMIN xử lý các giao dịch này ở màn hình **Đối soát, hoàn tiền**.
- Khóa webhook đặt bằng biến môi trường `BANK_WEBHOOK_KEY` (mặc định `benve-webhook-demo-key`, **phải đổi** khi dùng thật). Webhook cần địa chỉ công khai (HTTPS): khi chạy máy cá nhân dùng ngrok hoặc cloudflared trỏ vào cổng 8081, rồi khai URL `https://<địa-chỉ>/api/webhooks/bank` ở dashboard SePay (kiểu chứng thực API Key).
- **Thử không cần ngân hàng thật** (giả lập đúng thứ SePay sẽ gửi; thay `a641a5ca` bằng 8 ký tự đầu mã đơn và `320000` bằng số tiền):

```bash
curl -X POST http://localhost:8081/api/webhooks/bank \
  -H "Authorization: Apikey benve-webhook-demo-key" \
  -H "Content-Type: application/json" \
  -d '{"id":900001,"gateway":"Agribank","transferType":"in","transferAmount":320000,"content":"BENVE a641a5ca","referenceCode":"FT0001"}'
```

## Hóa đơn và email

- Mỗi đơn thanh toán thành công tự có **1 hóa đơn** (bảng `invoices`, số dạng `HDyyyymmdd-XXXXXX`, lưu cả ảnh chụp thông tin chuyến lúc xuất) và được **gửi email** cho khách (`contact_email` của đơn). Đơn xác nhận trước khi có tính năng này được tạo bù hóa đơn khi khởi động (không gửi email), để thống kê có dữ liệu.
- Gửi email thật cần cấu hình SMTP: sao chép `.env.example` thành `.env` rồi điền `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`... (Gmail dùng "Mật khẩu ứng dụng"). Không cấu hình thì Notification Service chỉ ghi log, hóa đơn vẫn được tạo và xem được trên web.
- Xuất hóa đơn và gửi mail không làm hỏng giao dịch nếu lỗi (chỉ ghi log), giống bước thông báo cũ của SAGA.
- Thống kê (`/api/reports/summary`) và danh sách hóa đơn (`/api/reports/invoices`) chỉ `ADMIN`; khách xem hóa đơn đơn của mình qua `/api/bookings/:id/invoice`.
- Doanh thu đã trừ tiền hoàn.

## Tài khoản

- Đăng ký bắt buộc họ tên, email hợp lệ, **số điện thoại hợp lệ** (`0912345678` hoặc `+84...`), mật khẩu từ 6 ký tự; báo lỗi ngay dưới từng ô.
- Mọi vai trò tự sửa họ tên, số điện thoại và đổi mật khẩu ở `/account` (`PUT /api/users/me`, `POST /api/users/me/password`). Email dùng để đăng nhập nên không đổi.

## Chức năng mới

**Khách hàng**
- **Hủy vé, hoàn tiền** (Vé của tôi): còn từ 3 ngày trở lên phí 15%, từ 4 giờ đến dưới 3 ngày phí 20%, từ 30 phút đến dưới 4 giờ (sắp xuất phát) phí 30%, dưới 30 phút không hủy được. Ghế được mở lại ngay. Khách nhận **phiếu hoàn tiền** (có mã) trong "Vé của tôi", mang đến quầy vé để nhận tiền mặt; nhân viên bán vé xác nhận ở "Trả tiền hoàn vé". Quản lý chỉ xem ở "Vé hủy, hoàn tiền": ai hủy, đã trả chưa, tổng tiền đã trả theo ngày.
- **Đổi chuyến**: 1 lần mỗi đơn, cùng tuyến, cùng số ghế, trước giờ chạy ít nhất 4 giờ. Chuyến mới đắt hơn thì trả thêm bằng QR; rẻ hơn thì tạo yêu cầu hoàn chênh lệch.
- **Đánh giá** chuyến (chỉ vé đã soát, 1 lần), **lọc/sắp xếp** kết quả, **hành khách thường đi** (tối đa 10), **quên mật khẩu** qua email (link dùng 1 lần, hạn 30 phút).

**Lơ xe**: quét QR bằng camera, đánh dấu khách vắng, xem số người đã lên xe. Camera chỉ mở được trên `https://` hoặc `http://localhost` (dùng điện thoại thì chạy qua ngrok/cloudflared).

**Quản lý chuyến**: tạo chuyến lặp hằng ngày/tuần (tối đa 60); dời giờ hoặc hủy chuyến (tự gửi email; hủy chuyến hoàn 100%); mã giảm giá; tỉ lệ lấp đầy; xem hành khách.

**Quản trị**: khóa/mở tài khoản, đối soát và hoàn tiền, nhật ký thao tác.

Mức phí nằm trong `services/booking-service/policy.js`.

**Quầy vé** (`/staff/counter`): nhân viên bán cho khách mua trực tiếp, thu tiền mặt hoặc chuyển khoản (tự kiểm tra đã nhận), in vé có QR, xem tổng tiền đã bán trong ngày. Hủy/đổi vé mua tại quầy chưa hỗ trợ.

**Nhân sự và chấm công** (quản lý, `/operator/crew/...`): thêm tài xế, lơ xe; phân công lên chuyến (mỗi tài xế, lơ xe tối đa 1 chuyến/ngày, không trùng giờ). Mọi người làm cả ngày và tự có công: bán vé theo ngày quản lý phân, tài xế và lơ xe theo ngày có chuyến. Quản lý chỉ cần báo vắng.

**Mức lương** (quản lý, `/operator/crew/salary`): lương mỗi ngày của bán vé, tài xế, lơ xe.

**Lịch trình** (`/lich-trinh`): danh sách tuyến, quãng đường, thời gian chạy (ước tính cho tuyến mẫu; quản lý sửa trong form chuyến).

**Doanh thu và hóa đơn**: mục riêng cho hôm nay, tuần này, tháng này, chọn ngày; mỗi ngày có trang chi tiết (theo tuyến, hình thức thanh toán, hóa đơn); tách bán online và tại quầy; admin xem theo từng nhà xe. Menu bên trái có mục con cho từng trang.

**Quầy tra lịch trình** (`/staff/counter/schedule`): tìm chuyến của nhà xe theo điểm đi, điểm đến, ngày, xem ghế trống rồi bán vé.

## Nâng cấp từ bản trước

Không cần xóa volume: các cột và bảng mới được tự thêm khi service khởi động. Chỉ cần `docker compose up --build`. Sau đó đăng nhập admin và làm 2 việc ở trang **Người dùng**:
1. Dữ liệu từ bản nhiều nhà xe được tự gộp khi khởi động: tài khoản nhà xe cũ thành quản lý, mọi chuyến thuộc Nhà xe Quốc Khánh.

Đặt `FRONTEND_URL` trong `.env` nếu web không chạy ở `http://localhost:5173` (dùng cho link đặt lại mật khẩu). Chưa cấu hình SMTP thì email chỉ được ghi ra log của Notification Service.

## Chạy dự án

Hai lưu ý sau **chỉ dành cho ai còn giữ volume từ các bản rất cũ**.

⚠️ **Các bản cũ từng đổi cấu trúc bảng `trips` (thêm cột `bus_type`) và dữ liệu mẫu, nên BẮT BUỘC reset volume MySQL**, nếu không Trip Service sẽ lỗi `Unknown column 'bus_type'`:
```bash
docker compose down -v
```
Bản này còn thêm cột vai trò (`users.role`), thông tin liên hệ (`bookings.contact_*`) và trạng thái vé (`tickets.status`), nên reset volume là bắt buộc.
Dữ liệu mẫu giờ sinh theo *hôm nay* (giờ Việt Nam), nên chuyến xe luôn nằm ở tương lai mỗi khi khởi tạo DB mới.

⚠️ **Nếu bạn đã chạy phiên bản trước và gặp lỗi hiển thị tiếng Việt (VD: "Đà Lạt" hiện thành "ÄÂ Lá°¡t")**: dữ liệu cũ trong volume MySQL đã bị lưu sai encoding, đổi cấu hình không tự sửa được dữ liệu đã lưu. Cần xóa volume cũ để MySQL khởi tạo lại từ đầu với charset đúng:
```bash
docker compose down -v
```
Cờ `-v` sẽ xóa cả volume `mysql_data` — an toàn vì đây là dữ liệu demo.

```bash
docker compose up --build
```

Đợi tất cả container start xong (đặc biệt MySQL cần healthcheck pass trước).
- Gateway (API): `http://localhost:8081`
- **Giao diện web: `http://localhost:5173`**

Luồng sử dụng trên giao diện: Trang chủ tìm chuyến → chọn ghế (đăng nhập nếu chưa có tài khoản) → giữ ghế 5 phút → xác nhận thanh toán → nhận vé điện tử có mã QR quét được.

## Dùng trên điện thoại / cho người khác

- **Cùng Wi-Fi:** xem IP máy tính (`ipconfig` hoặc `ifconfig`), mở `http://<IP>:5173`. Windows có thể hỏi quyền tường lửa, chọn cho phép.
- **Qua Internet, có HTTPS (cần để quét QR bằng camera):** `cloudflared tunnel --url http://localhost:5173` (hoặc `ngrok http 5173`) rồi gửi địa chỉ `https://...` được in ra. Webhook SePay dùng cùng địa chỉ: `https://.../api/webhooks/bank`. Đặt `FRONTEND_URL` trong `.env` bằng địa chỉ đó để link đặt lại mật khẩu đúng.
- Trước khi mở ra Internet: đổi `ADMIN_PASSWORD` và `JWT_SECRET` (trong `docker-compose.yml`, `JWT_SECRET` có ở 2 chỗ, phải giống nhau) và `BANK_WEBHOOK_KEY` (trong `.env`).

### Chạy đường hầm cùng Docker

Link ngẫu nhiên `*.trycloudflare.com`, đổi mỗi lần đường hầm khởi động lại:

```bash
docker compose --profile online up --build -d
docker compose logs tunnel      # tìm dòng https://....trycloudflare.com
```

Tên miền riêng, link cố định:
1. Đăng ký tên miền và thêm vào tài khoản Cloudflare (đổi nameserver theo hướng dẫn của Cloudflare).
2. Trong Cloudflare tạo một Tunnel, thêm route tới dịch vụ `http://frontend:5173`, chép token.
3. Thêm vào `.env`: `TUNNEL_TOKEN=...`, `PUBLIC_HOST=ten-mien-cua-ban`, `FRONTEND_URL=https://ten-mien-cua-ban`
4. `docker compose --profile domain up --build -d`

Khi web ra Internet, đổi mật khẩu admin trước.

## Test luồng nghiệp vụ chính (happy path)

**1. Xem danh sách chuyến (đã có data mẫu):**
```bash
curl http://localhost:8081/api/trips
```

**2. Xem sơ đồ ghế của chuyến id=1:**
```bash
curl http://localhost:8081/api/trips/1/seats
```

**3. Giữ ghế A1, A2 (cần token từ bước đăng ký/đăng nhập ở trên):**
```bash
curl -X POST http://localhost:8081/api/bookings/hold \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"tripId":1,"seatNumbers":["A1","A2"],"userId":"user-001"}'
```
Lưu lại `bookingId` trả về. (Ghi chú: `userId` trong body hiện vẫn do client gửi để đơn giản hóa demo; bản hoàn thiện nên lấy từ header `x-user-id` mà Gateway đã gắn.)

**4. Xác nhận thanh toán (thành công):**
```bash
curl -X POST http://localhost:8081/api/bookings/<bookingId>/confirm \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"method":"MOCK_CARD"}'
```
Kết quả trả về `booking` (status=CONFIRMED) và `ticket` (kèm qr_code). Đồng thời Notification Service sẽ ghi log email xác nhận ra console — xem bằng:
```bash
docker compose logs notification-service --tail 10
```

## Test race condition (2 người cùng đặt 1 ghế)

Mở 2 terminal, chạy gần như đồng thời:
```bash
curl -X POST http://localhost:8081/api/bookings/hold -H "Content-Type: application/json" \
  -d '{"tripId":1,"seatNumbers":["A5"],"userId":"user-A"}'

curl -X POST http://localhost:8081/api/bookings/hold -H "Content-Type: application/json" \
  -d '{"tripId":1,"seatNumbers":["A5"],"userId":"user-B"}'
```
Một request sẽ nhận `201` (giữ ghế thành công), request còn lại nhận `409 SEAT_ALREADY_HELD`.

## Test nhánh compensating transaction (thanh toán thất bại)

Giữ ghế trước, sau đó confirm với `simulateFailure: true`:
```bash
curl -X POST http://localhost:8081/api/bookings/<bookingId>/confirm \
  -H "Content-Type: application/json" \
  -d '{"simulateFailure": true}'
```
Kết quả: `402 PAYMENT_FAILED`, booking chuyển sang `CANCELLED`, khóa Redis được giải phóng — ghế A1, A2 có thể đặt lại ngay lập tức.

## Kiểm tra khóa ghế trong Redis (để demo/vấn đáp)

```bash
docker exec -it bus_redis redis-cli
> KEYS hold:*
> TTL hold:trip:1:seat:A1
```

## Cấu trúc thư mục

```
bus-ticket-system/
├── docker-compose.yml
├── init-db/init.sql          # tạo 4 database riêng (Database per Service)
├── gateway/                  # API Gateway
└── services/
    ├── trip-service/
    ├── booking-service/      # có Redis client + logic SAGA
    ├── payment-service/
    └── ticket-service/
```

## Các API bổ sung (qua Gateway)

| Method | Đường dẫn | Đăng nhập | Mô tả |
|---|---|---|---|
| GET | /api/bookings/trips/{tripId}/seat-status | Không | Danh sách ghế `sold` (đã bán) và `held` (đang giữ) của chuyến |
| GET | /api/bookings/mine | Có | Lịch sử đặt vé của người đang đăng nhập |
| GET | /api/tickets/lookup?code=QR-... | Không | Tra cứu vé theo mã |
| GET | /api/trips?origin=&destination=&date=YYYY-MM-DD | Không | Chỉ trả chuyến chưa khởi hành, sắp theo giờ; `date` lọc theo ngày (giờ VN) |

`userId` giờ lấy từ JWT (Gateway gắn header `x-user-id`), không nhận từ body nữa; chỉ chủ đơn mới xem/thanh toán được đơn của mình.

## Kiểm thử

- `tests/e2e/test.js`: chạy qua Gateway đang bật, kiểm tra toàn bộ chức năng mới. Test tạo dữ liệu thật nên chỉ chạy trên DB thử:
  `BANK_WEBHOOK_KEY=benve-webhook-demo-key node tests/e2e/test.js` (cần `axios`; đặt `ADMIN_EMAIL`, `ADMIN_PASSWORD` nếu đã đổi; đặt `NOTIFICATION_LOG=<file log>` để kiểm tra cả email).
- `tests/rbac/README.md`: phân quyền.

Xem `tests/booking-integration/README.md` — 21 test tích hợp cho Booking Service (race condition, chống bán trùng, compensating transaction, phân quyền).

## Việc còn lại để hoàn thiện đồ án

- Thay Notification Service từ mô phỏng (console.log) sang tích hợp SMTP/Twilio thật khi triển khai production.
- Trang "Tra cứu vé" hiện chỉ cần mã vé, chưa xác thực thêm số điện thoại như FUTA.
- Đổi mật khẩu chưa thu hồi các phiên đăng nhập cũ (token sống tối đa 1 ngày).
- Chưa có test tự động cho frontend; job chuyển đơn quá hạn sang `EXPIRED` và nhánh `BOOKING_EXPIRED` chưa được test.


## Nhân viên, tài xế, lơ xe

Cả ba dùng chung giao diện "Nhân viên", menu và quyền theo chức vụ trong hồ sơ nhân sự:

| Chức năng | Bán vé | Tài xế | Lơ xe |
|---|---|---|---|
| Lịch chạy của tôi | | có | có |
| Danh sách khách của chuyến | có | chuyến của mình | chuyến của mình |
| Soát vé | | | chuyến của mình |
| Bán vé tại quầy | có | | |
| Xem ca được phân | không | không | có |
| Xem lương | có | có | có |
