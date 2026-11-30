# 09 — Bẫy kỹ thuật

## 1. Remotion treo khi giải nén chrome-headless-shell (thư mục có Google Drive đồng bộ)

**Triệu chứng:**
- Lần render đầu tiên đứng yên hơn 10 phút.
- Trong `node_modules/.remotion/chrome-headless-shell/` có file zip khoảng 104 MB, nhưng `win64/chrome-headless-shell-win64/` chỉ có `ABOUT` và `LICENSE`.
- Tiến trình node gần như không dùng CPU.

**Nguyên nhân gốc rễ:**
- Bước giải nén của `ensureBrowser()` dừng giữa chừng.
- Repo nằm trong `D:\MISA-project`, thư mục được Google Drive đồng bộ; nghi do Drive khoá file mới tạo.
- Đã xác minh: giải nén thủ công bằng `tar -xf` thành công ngay.

**Cách xử lý:**
- `tools/doctor.mjs --fix` (setup.cmd có gọi) tải trình duyệt trước khi render.
- Nếu có zip mà chưa có exe thì tự giải nén bằng `tar`.

**Bài học:** Bước tải hoặc giải nén một lần của thư viện phải chạy lúc cài đặt, có giới hạn thời gian và có cách dự phòng. Không để bước đó rơi vào lần render đầu của người dùng.

## 2. Hộp thoại `MDialog` tự đóng khi bấm nút xác nhận

**Triệu chứng:** Bấm "Clone giọng" khi chưa nhập tên thì hộp thoại đóng ngay, không hiện lỗi.

**Nguyên nhân:** `onConfirm()` trong `MDialog.vue` emit `confirm` rồi gọi `close()` luôn.

**Cách xử lý:** Hộp thoại có form dùng slot `#footer` với `MButton` riêng, xử lý xong mới tự đóng (xem `pages/Voices.vue`).

**Bài học:** Kiểu `confirm`/`danger` chỉ dành cho xác nhận một bước.

## 3. Template Vue không dùng được biến toàn cục `location`

**Triệu chứng:** `@click="location.hash = '…'"` trong template không chạy.

**Nguyên nhân:** Template Vue 3 chỉ cho phép một danh sách biến toàn cục cố định (Math, Date…), không có `location` hay `window`.

**Cách xử lý:** Viết hàm trong `<script setup>` rồi gọi từ template (`go()`, `goVoices()`…).

## 4. Kiểm tra đăng nhập Claude Code từ trong một phiên Claude

**Triệu chứng:** Gọi `claude auth status` từ tiến trình con của Claude Code desktop báo chưa đăng nhập hoặc lỗi.

**Nguyên nhân:**
- Biến môi trường `CLAUDE*` của phiên bao ngoài làm sai kết quả.
- `spawnBinSync('claude')` gọi theo tên không chạy được `claude.exe` trong npm toàn cục.

**Cách xử lý:** Luôn dùng `ai.authStatus()`: hàm này dùng `BIN()` (đường dẫn đầy đủ) và `childEnv()`.

## 5. File chép từ Xưởng phim dùng CRLF

**Triệu chứng:** Script thay chuỗi không khớp.

**Cách xử lý:** Đổi về LF trước khi sửa (`sed -i 's/\r$//'`).

## 6. Bộ icon MDS thiếu icon nghiệp vụ

**Triệu chứng:** `MIcon` cảnh báo "not in the verified MDS bundle" và không vẽ gì.

**Nguyên nhân:** Registry MDS chỉ có 82 icon, thiếu film, micro, telegram, sparkles, play…

**Cách xử lý:**
- Thêm SVG Tabler outline vào `web/icons/`, rồi chạy `npm run icons`.
- Script chuẩn hoá stroke về 1.5, bỏ khung vô hình, gộp vào registry.
- Không viết SVG inline trong component.

## 7. Độ dài lời đọc khi AI lập kế hoạch hình song song với sinh giọng

**Triệu chứng:** `check` cần độ dài lời để dựng thử timeline, nhưng giọng chưa sinh xong.

**Cách xử lý:** `voice.estimate()` ước lượng: số từ / 3,7 + 0,5 giây. Khi có giọng thật, `timeline` dựng lại bằng độ dài thật.

**Lưu ý:** Khi đó kết quả `check` chỉ là ước lượng; cảnh báo tốc độ có thể lệch một chút.

## 8. Không dùng ffmpeg `loudnorm` cho tiếng cuối

**Nguyên nhân:** Không đạt True Peak thì `loudnorm` tự chuyển sang chế độ động, làm lệch mức âm lượng outro.

**Cách xử lý:** Đo LUFS bằng `ebur128` rồi tăng/giảm âm lượng tuyến tính (`steps/render.mjs`).
