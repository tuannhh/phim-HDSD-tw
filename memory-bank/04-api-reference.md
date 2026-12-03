# 04 — API, CLI, Telegram

## HTTP — `tools/web/app-server.mjs` (http://localhost:4720, chỉ nghe 127.0.0.1)

- Mọi yêu cầu không phải GET phải có header `x-phim: 1`. Host phải là `localhost:4720` hoặc `127.0.0.1:4720`; Origin (nếu có) phải trùng.
- Lỗi trả `{ error, hint? }` với mã 4xx/5xx.

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| GET | /api/health | `{ ok, version, busy }` |
| GET | /api/auth[?fresh=1] | trạng thái đăng nhập Claude Code `{ installed, loggedIn, email, org, plan, method, expires }` |
| POST | /api/auth/login | mở cửa sổ `claude auth login` trên máy |
| GET | /api/meta | sản phẩm, giọng, giọng mặc định, vùng miền, kích thước, quyền xem Vimeo, trạng thái kết nối |
| GET / POST | /api/films | danh sách / tạo phim |
| POST | /api/script-sheets | `{ slug?, sourcePath, scriptPath, scriptFile }` → `{ files: [{ name, sheets: [{ name, hidden }] \| null, error? }] }`: tên sheet của file Excel kịch bản, tìm như bước dựng phim (`ingest.listSheets`). Không gọi AI; link Drive chỉ tải file kịch bản vào `<dataDir>/cache/sheets/` |
| GET / PUT / DELETE | /api/films/:slug | chi tiết (filmDetail, có `maskStale`: lựa chọn che đã đổi sau khi AI đặt vùng che) / sửa / chuyển vào thùng rác |
| PUT | /api/films/:slug/script | `{ lines:[{id,text,say?}], pronounce? }` |
| POST | /api/films/:slug/run | `{ action: make\|replan\|script\|voice\|fix\|remask\|render\|drive\|vimeo\|youtube\|thumb, note?, mode? }` (remask = AI che lại theo lựa chọn che mới, dùng `aiFix` với góp ý tự sinh; thumb = cập nhật ảnh thumbnail cho video đã đẩy Vimeo/YouTube) → job; 409 nếu phim đã có việc |
| POST / PUT / DELETE | /api/films/:slug/voice-upload | voice thu sẵn: tải file lên (≤ 500 MB, tự cắt theo câu) / `{auto:true}` hoặc `{cuts}` / xoá và quay về VieNeu (`tools/steps/voice-upload.mjs`) |
| POST / DELETE | /api/films/:slug/thumbnail[?name=] · /thumbnail/frame `{t}` | ảnh thumbnail: tải ảnh (≤ 10 MB) hoặc lấy khung hình giây t → JPEG 1280×720 ≤ 2 MB (`tools/thumb.mjs`) |
| POST | /api/films/:slug/upload?kind=script\|source\|logo\|music&name= | body là nội dung file (giới hạn 50 MB / 8 GB / 10 MB / 60 MB) |
| DELETE | /api/films/:slug/upload?name= | gỡ file đã tải lên |
| GET | /api/films/:slug/file?p=video\|logo\|music\|stills/s_X.jpg\|voice/<id>[&dl=1] | hỗ trợ Range |
| GET | /api/films/:slug/video/<tên phim>.mp4[?dl=1] | video thành phẩm; tên trong đường dẫn + `content-disposition` = tên phim (nút tải của trình phát video không ra "file") |
| POST | /api/films/:slug/reveal | mở Explorer tới file phim |
| POST | /api/films/:slug/suggest | AI gợi ý mô tả Vimeo |
| GET | /api/usage?days=n | thống kê token AI: `{ total, perMake, byRole, byModel, films, runs }` (days=0: toàn bộ) |
| GET | /api/usage.csv | mỗi lần gọi AI một dòng (UTF-8 có BOM), có cột gói và % hạn mức |
| GET | /api/usage/limits[?fresh=1] | gói + % hạn mức 5 giờ / tuần hiện tại của tài khoản trên máy `{ plan, label, convertible, now }` (đo bằng một câu Haiku, giữ 2 phút) |
| GET | /api/job?from=n | `{ current, last, queue, log:[{n,t,l}], next }` |
| POST | /api/job/stop | `{ id }` |
| GET | /api/jobs/recent | 20 việc gần nhất |
| GET / POST | /api/voices | danh sách / clone (`?label&gender&region&note` + `&draft&start&end&denoise` từ bản nháp, không body; kiểu cũ: `&name`, body là file audio) → job |
| POST | /api/voices/draft?name= | body là file giọng mẫu (≤ 60 MB, ≤ 3 phút) → bản nháp `{ token, duration, start, end, peaks[600], denoiseOptions, min, max }` (`tools/voice-sample.mjs`) |
| POST | /api/voices/draft/:token/preview | `{ start, end, denoise: off\|ai\|strong }` → cắt + khử ồn thành bản nghe thử (chạy ngay, không qua hàng đợi; 409 nếu nháp đang xử lý) |
| GET / DELETE | /api/voices/draft/:token[/audio?p=src\|preview] | nghe file gốc / bản nghe thử (Range) · xoá nháp |
| PUT / DELETE | /api/voices/:id | đổi tên / xoá giọng clone (409 nếu phim đang dùng) |
| GET / POST | /api/voices/:id/sample | nghe câu mẫu / yêu cầu đọc câu mẫu (POST trả `{ready}` hoặc job + `behind`: tên việc đang chạy phải chờ) |
| GET / PUT | /api/settings | thiết lập + thông tin máy (CPU, RAM, GPU, ổ trống) |
| PUT | /api/settings/ai | model/effort từng vai trò |
| POST | /api/assets/sync | tải lại kho logo/intro/outro |
| GET | /api/assets/logo/:file | logo sản phẩm trong kho |
| POST | /api/drive/client · connect · disconnect · forget; GET /api/drive/callback | OAuth Google Drive (loopback) |
| POST | /api/vimeo/token · disconnect; PUT /api/vimeo/defaults | Vimeo |
| POST | /api/youtube/connect · disconnect; GET /api/youtube/callback; PUT /api/youtube/defaults | YouTube (OAuth loopback dùng chung OAuth client với Drive, quyền `youtube.upload` + `youtube.readonly`; `tools/web/youtube.mjs`) |
| POST | /api/telegram/token · notify · test · unlink · forget | Telegram |
| POST | /api/autostart | `{ on }` hoặc `{ boot }` |

## CLI — `node tools/phim.mjs`

`list`, `new`, `assets`, và `<mã> make [--replan] | script [tw|help] | voicefix | fix "…" | render | publish drive|vimeo | ingest | analyze | voice | plan | timeline | check | stills … | frame t [x,y,w,h] | status`.

Khác: `node tools/doctor.mjs [--fix]`, `node tools/autostart.mjs status|on|off|boot-on|boot-off|restart`.

## Telegram (`tools/web/telegram.mjs`)

- Liên kết: gửi `/start <mã 6 số>`. Chỉ chat đã liên kết mới điều khiển được bot.
- Lệnh: `/phim`, `/moi` (từng bước, hoặc một dòng "Sản phẩm | Tên phim | nguồn | help"), `/trangthai`, `/dung`, `/giup`.
- Nút trên mỗi phim: dựng, gửi phim (nén ≤ 49 MB), góp ý sửa, đổi giọng, kịch bản, đẩy Drive, đẩy Vimeo, đẩy YouTube.
- `callback_data` dùng hash 8 ký tự của slug.
