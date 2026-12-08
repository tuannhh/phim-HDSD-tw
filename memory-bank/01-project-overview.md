# 01 — Tổng quan dự án

## Mục tiêu

Đội Technical Writer (TW) của MISA quay màn hình các thao tác trên phần mềm. Ứng dụng biến bản quay đó thành phim hướng dẫn sử dụng (HDSD) đúng quy chuẩn của TW. Người dùng không cần biết kỹ thuật: chỉ điền một form rồi bấm **Dựng phim**.

Một phim đạt chuẩn có:
- Intro/outro MISA, logo sản phẩm.
- Lời đọc tiếng Việt từ VieNeu-TTS chạy trên máy.
- Camera zoom vào chỗ đang thao tác, ô highlight, thẻ chữ ở đoạn hình tĩnh.
- Làm mờ dữ liệu cá nhân, tag "Dữ liệu mẫu".
- Không có nhạc nền, trừ khi TW bật.

Quy chuẩn đầy đủ: `skill/SKILL.md`.

## Loại phim (12/2026)

TW chọn loại phim **lúc tạo phim** (form web, Telegram `/moi`, CLI `new --kind`); không đổi được sau khi lưu. Mỗi loại đi nhánh riêng của pipeline, khai báo ở `tools/kinds.mjs`:

| | Hướng dẫn sử dụng (`hdsd`, mặc định, phim cũ) | Giới thiệu tính năng mới (`tinh-nang`) |
|---|---|---|
| Quy chuẩn AI | `skill/SKILL.md` | `skill/TINH-NANG.md` (đè mục 1, 2, 5 của SKILL.md) |
| Intro / outro | có / có | **không intro** / có outro HDSD |
| Tag | "Dữ liệu mẫu" góc dưới trái | "Dữ liệu minh họa" góc dưới phải (`assets/tags/`, vẽ bằng `tools/brand/make-tag.mjs`) |
| Nhạc nền | TW bật được | luôn tắt |
| Nguồn | video quay màn hình | video và/hoặc ảnh chụp màn hình (png, jpg, webp; ảnh Figma xuất ra), mỗi ảnh một đoạn tĩnh 5 giây |
| Che thông tin | mặc định như cũ | thêm loại "định danh" (tên khách hàng, MST, địa chỉ, biển số xe), mặc định che hết |
| Lời đọc | hướng dẫn từng bước | mở đầu bằng khó khăn của khách hàng → giá trị tính năng → kết bằng lợi ích; 2–3 phút; tuân thủ Luật Quảng cáo (không từ tuyệt đối, không số liệu chưa có nguồn, hạn chế kêu gọi mua) — **chỉ một chỗ vi phạm là ứng dụng từ chối dựng phim và đẩy lên** (`tools/ad-gate.mjs`, bộ kiểm `tools/ad-rules.mjs`) |
| Tên khi đẩy lên | "Tên phim \| Sản phẩm" | Vimeo "[Sản phẩm] Tên tính năng + lợi ích", YouTube "Tên tính năng + lợi ích \| Sản phẩm" |

Nguồn quy tắc phim tính năng: tài liệu "Quy tắc làm phim Giới thiệu tính năng mới" của đội TW (Google Doc). Đợt sau (chưa làm, người dùng tạm bỏ khỏi kế hoạch): dựng từ link Figma, AI vẽ prototype bằng MISA Design System khi dev chưa code xong.

## Người dùng

- **TW (non-tech)**: dùng trang web http://localhost:4720 hoặc Telegram.
- **Người bảo trì**: dùng CLI `tools/phim.mjs` và repo này.

## Phạm vi đã chốt với người dùng (11/2026)

Thông tin trên form:
- Tên sản phẩm (logo tự lấy từ repo `sdctw-bot/misa-video-assets`).
- Tên phim.
- Nguồn phim: thư mục trên máy hoặc link Google Drive.
- Link trang help.
- Kích thước: 16:9 Full HD (mặc định) hoặc theo kích thước quay gốc.
- Kịch bản: dán, tải file lên, hoặc AI sinh từ trang help.
- Logo: link riêng hoặc tải ảnh lên.

Tính năng:
- **Giọng đọc**: nữ hoặc nam mặc định, hoặc chọn từ danh sách VieNeu. Clone giọng từ file audio, đặt tên để dùng lại.
- **Sửa phim**: sửa lời thoại, đổi giọng, góp ý cho AI sửa (giống Xưởng phim).
- **Điều khiển từ xa** qua Telegram.
- **Tự chạy khi bật máy**, không cần đăng nhập Windows, cổng cố định 4720.
- **Đồng bộ thành phẩm** lên Google Drive.
- **Đẩy lên Vimeo** với tiêu đề, mô tả, quyền xem do TW đặt.
- **Tối ưu cho máy tầm trung**: i5 thế hệ 10, RAM 16 GB, có hoặc không có GPU.
- **Đăng nhập Claude Code** là bắt buộc: AI chạy bằng `claude -p`.
- Không dùng Docker, chạy thẳng trên máy.
- Giao diện theo MISA Design System, chỉ làm desktop, logo MISA ở header.

## Ngoài phạm vi

- Giao diện mobile: người dùng chủ động bỏ.
- Nhiều người dùng hoặc phân quyền: ứng dụng chỉ chạy cho một người trên một máy.
