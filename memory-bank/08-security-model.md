# 08 — Bảo mật

Ứng dụng chạy cho một người trên một máy, không có tài khoản người dùng riêng. Ba mối nguy chính:

- trang web lạ hoặc tiến trình khác gọi vào máy chủ cục bộ;
- lộ mã bí mật;
- lộ dữ liệu cá nhân trong phim.

## Máy chủ cục bộ (`guard()` trong `app-server.mjs`)

- Chỉ nghe ở `127.0.0.1:4720`.
- Header `Host` phải là `localhost:4720` hoặc `127.0.0.1:4720` (chống DNS rebinding).
- Nếu có `Origin` thì Origin phải trùng địa chỉ ứng dụng (chống trang khác gửi lệnh).
- Mọi yêu cầu không phải GET phải có header `x-phim: 1`. Form HTML hay `<img>` từ trang lạ không gửi được header này.
- Trang HTML có CSP `default-src 'self'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `referrer-policy: no-referrer`.
- Đường dẫn file:
  - `within(root, rel)` chặn đi ra ngoài thư mục gốc;
  - tên file tải lên được làm sạch (`fileName`);
  - `GET /file` chỉ nhận một danh sách mẫu cố định (video, logo, music, stills, voice).
- Tải lên: giới hạn dung lượng theo loại, kiểm tra đuôi file, ghi ra file `.part` rồi mới đổi tên.

## Mã bí mật

- Token Telegram, Vimeo, Google OAuth lưu ở `CONF_DIR`, quyền 600 (`writeConf(..., { secret: true })`), nằm ngoài repo.
- Token Figma lưu cùng cách ở `figma.json`.
- Các API `status()` chỉ trả tên tài khoản và trạng thái, không bao giờ trả token về trình duyệt.
- `.gitignore` loại `data/`, `output/`, `.env*`, `*.log`, `.claude/settings.local.json`.

## Telegram

- Bot chỉ phục vụ **một** chat, liên kết bằng mã 6 số hiện ở trang Thiết lập.
- Tin nhắn từ chat khác bị bỏ qua.
- Huỷ liên kết thì sinh mã mới.

## Claude Code

- AI dùng tài khoản Claude Code đăng nhập trên máy. Ứng dụng không lưu thông tin đăng nhập.
- `childEnv()` bỏ các biến `CLAUDE*` của phiên bao ngoài, để `claude -p` dùng đúng đăng nhập của máy.

## Dữ liệu cá nhân trong phim

- Dữ liệu quay là dữ liệu demo. TW chọn loại cần che trên form phim (`options.mask`, mặc định chọn hết):
  - ảnh mặt người (che cả ảnh);
  - email (chỉ che phần tên trước @);
  - số điện thoại (chỉ che 4 số cuối);
  - mật khẩu hiện rõ chữ, mã OTP (che cả chuỗi);
  - số tài khoản, số thẻ, CCCD (4 số cuối), mã QR (cả mã).
- AI chỉ che đúng loại đã chọn (`skill/SKILL.md` + mục "Che thông tin" trong lời dặn).
- AI phải xem `stills` để kiểm tra trước khi kết thúc.
- TW duyệt phim; nếu còn sót thì gửi góp ý để AI che thêm.

## Xoá

- Xoá phim: chuyển cả thư mục vào `data/.thung-rac`, khôi phục được.
- Xoá giọng clone:
  - phải xác nhận trong hộp thoại, sau đó xoá hẳn;
  - bị chặn nếu giọng đang được phim dùng.
