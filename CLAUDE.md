# TW Film Agent — hướng dẫn cho AI làm việc trên repo này

## Trước khi sửa code

- Đọc `memory-bank/11-coding-rules.md` (bắt buộc), sau đó đọc tệp chuyên đề liên quan trong `memory-bank/`.
- Sửa xong phải cập nhật `memory-bank/` tương ứng và `memory-bank/10-development-history.md`.
- Khi ứng dụng gọi `claude -p` để viết kịch bản hoặc lập kế hoạch hình, quy chuẩn phim nằm ở `skill/SKILL.md`. Đổi schema `storyboard.json` thì sửa cả tài liệu đó.

## Quy tắc nhanh

- **Chạy thẳng trên máy**, không Docker. Máy chủ: `node tools/web/app-server.mjs`, cổng cố định 4720, chỉ nghe ở 127.0.0.1.
- **Giao diện**:
  - Vue 3 + Tailwind 4, dùng bộ control MDS copy trong `web/src/components/mds/`.
  - Cấm dùng control HTML thô.
  - Icon chỉ qua `MIcon`. Icon mới: thêm SVG Tabler vào `web/icons/` rồi chạy `npm run icons`.
  - Màu lấy từ token `var(--mds-*)`.
  - Chỉ làm desktop (người dùng đã chốt, bỏ mobile).
- **Giọng đọc**: chỉ dùng VieNeu-TTS chạy trên máy (`tools/py/tts_lines.py`, `clone_voice.py`). Không dùng TTS online.
- **Dữ liệu và output** để ở ổ D. Thư mục `D:\MISA-project` được Google Drive đồng bộ: không xoá hàng loạt, xoá phim thì chuyển vào `data/.thung-rac`.
- **Mã bí mật** chỉ nằm ở `CONF_DIR` (`~/.config/phim-hdsd-tw`, quyền 600). Không trả mã bí mật về trình duyệt và không ghi vào log.
- **Lệnh ghi** (mọi yêu cầu không phải GET) phải gửi header `x-phim: 1`. Máy chủ kiểm tra Host và Origin.
- **Mỗi lúc một việc nặng** (`tools/jobs.mjs`). Việc mới vào hàng đợi; Telegram và trang web dùng chung hàng đợi.
- **Kiểm tra sau khi sửa**:
  - `node --check` cho file `.mjs`;
  - `npm run build:web`;
  - `node tools/phim.mjs <mã> check`;
  - với UI: mở http://localhost:4720 trong trình duyệt, bấm và hover thật.
