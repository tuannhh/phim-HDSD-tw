# 11 — Quy tắc bắt buộc khi code

Áp dụng 6 nguyên tắc nền tảng của bộ quy chuẩn MISA Backend:

1. Thứ tự ưu tiên: Bảo mật > Chịu lỗi > Hiệu năng > Tiện lợi.
2. Sửa đúng gốc rễ, với phạm vi nhỏ nhất.
3. Không suy đoán; mọi thay đổi phải có nguồn xác thực.
4. Luôn chạy thử lại sau khi sửa.
5. Bảo mật là mặc định.
6. Chia module ngay từ đầu.

Các quy tắc riêng của dự án này:

## Máy chủ và pipeline

- **Hàng đợi:** Mọi việc nặng phải qua `jobs.enqueue`: render, VieNeu, `claude -p`, upload, clone giọng. Không chạy song song ngoài hàng đợi. Ngoại lệ duy nhất là cặp voice + plan trong `pipeline.both()`.
- **Bước dựng:** Mỗi bước là một hàm `(slug, { log, signal })` trong `tools/steps/`. Web, CLI, Telegram và AI dùng chung các hàm này. Thêm bước mới thì thêm luôn lệnh CLI trong `tools/phim.mjs`.
- **Ghi file:** JSON luôn ghi qua `writeJSON`. Mã bí mật ghi qua `writeConf(..., { secret: true })`.
- **Kiểm tra đầu vào ở máy chủ, không tin dữ liệu từ trang:**
  - form phim → `films.clean`;
  - kịch bản → `script.saveScript`;
  - đường dẫn → `within()`.
- **Endpoint ghi mới:** đều phải qua `guard()` (Host, Origin, `x-phim`). Không thêm ngoại lệ.
- **Lỗi trả người dùng:** viết tiếng Việt dễ hiểu, kèm `hint` chỉ việc cần làm.
- **Xoá dữ liệu:** không xoá hẳn khi chưa có xác nhận. Phim bị xoá thì chuyển vào thùng rác.

## Giọng đọc và quy chuẩn phim

- **Giọng đọc:** chỉ dùng VieNeu chạy trên máy.
- **Cách đọc từ:** cách đọc chung của TW thêm vào `tools/tts/lexicon-tw.json`; cách đọc riêng của một phim để ở `film.pronounce`.
- **Đổi schema storyboard, thẻ chữ hoặc quy chuẩn:** sửa cùng lúc các file sau:
  - `remotion/Tutorial.tsx`
  - `tools/steps/timeline.mjs`
  - `tools/steps/plan.mjs` (hàm `check`)
  - `skill/SKILL.md`
  - `skill/TINH-NANG.md` nếu chỗ đổi liên quan phim giới thiệu tính năng mới
- **Loại phim:** khác biệt giữa các loại phim khai báo trong `tools/kinds.mjs` và đọc qua `kindOf(film)`; không rải `if (film.kind === …)` mới khi một thuộc tính trong `KINDS` làm được. Đổi quy tắc phim tính năng (quy định quảng cáo, cấu trúc lời) thì sửa cùng lúc `skill/TINH-NANG.md`, `tools/ad-rules.mjs`, lời nhắc `featurePrompt` trong `tools/steps/script.mjs`. Phim cũ không có `kind` phải chạy y như trước (mặc định, khoá hình, khoá che).
- **Chốt quảng cáo (phim tính năng):** đường mới nào dẫn tới render hoặc đẩy video lên (bước pipeline, lệnh CLI, nút Telegram) phải đi qua `render.video` / `publish*` hoặc gọi `adGate.assertClean` — không được có đường vòng qua chốt. Chỉ chặn loại phim có `adBlock`, không đụng nhánh HDSD.

## Giao diện

- **Control:** chỉ dùng control MDS trong `web/src/components/mds/`. Không dùng `<button>`, `<input>`, `<select>` thô.
- **Màu:** chỉ dùng token `var(--mds-*)`.
- **File MDS gốc:** không sửa. Cần icon mới thì thêm SVG vào `web/icons/` và chạy `npm run icons`.
- **Màn hình Thêm/Sửa:** nút Lưu/Hủy ghim cuối trang, nút Primary ngoài cùng bên phải.
- **Màn hình Chi tiết:** nút thao tác ghim góc trên phải.
- **Phản hồi thao tác:** mọi thao tác phải có loading hoặc toast. Việc dài thì theo dõi qua JobBar.
- **Trước khi báo xong:** chạy `npm run build:web`, mở http://localhost:4720, bấm và hover thật trên giao diện.

## Nhánh, kênh Beta và bản chính thức

Áp dụng cho MỌI nhánh loại phim (HDSD, Giới thiệu tính năng mới, PR, Sự kiện…):

1. Làm trên nhánh riêng của loại phim (ví dụ `hdsd/…`, `tinh-nang/…`), không làm thẳng trên `main`.
2. Xong và qua test → gộp vào nhánh `beta`, nâng số bản RC (`1.3.0-rc.1`, `-rc.2`…), phát hành **Pre-release** trên GitHub. Bản Beta chỉ máy cài bản Beta nhận.
3. TW dùng thử bản Beta ổn → gộp `beta` vào `main`, bỏ hậu tố RC (`1.3.0`), phát hành release thường (Latest) cho bản chính thức.
4. Không phát hành chính thức thẳng từ nhánh loại phim; không đổi số bản chính thức (1.2.x) cho tính năng đang thử.
5. Mỗi lần phát hành, ghi chú theo nhóm `### Tính năng mới` / `### Cải tiến` / `### Sửa lỗi` (thêm `### Lưu ý` khi cần) — ứng dụng hiện nguyên văn cho người dùng.

## Hoàn tất một thay đổi

- Chạy `node --check` cho các file `.mjs` đã sửa, build web, chạy lệnh CLI liên quan trên phim mẫu.
- Cập nhật `memory-bank/`: sửa tệp chuyên đề và `10-development-history.md`. Bẫy kỹ thuật mới ghi vào `09-technical-traps.md`.
