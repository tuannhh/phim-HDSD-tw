# 04 — API, CLI, Telegram

## HTTP — `tools/web/app-server.mjs` (http://localhost:4720, chỉ nghe 127.0.0.1)

- Mọi yêu cầu không phải GET phải có header `x-phim: 1`. Host phải là `localhost:4720` hoặc `127.0.0.1:4720`; Origin (nếu có) phải trùng.
- Lỗi trả `{ error, hint? }` với mã 4xx/5xx.

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| GET | /api/health | `{ ok, version, busy }` |
| GET | /api/auth[?fresh=1] | trạng thái đăng nhập Claude Code `{ installed, loggedIn, email, org, plan, method, expires }` |
| POST | /api/auth/login | mở cửa sổ `claude auth login` trên máy |
| POST | /api/quay/login | (Beta) `{url}` → mở Chrome quay (hồ sơ `PHIM_QUAY_PROFILE` / `<data>/chrome-quay`) tại link phần mềm để TW đăng nhập |
| GET / POST | /api/oneai/voices/:id/sample | 2.1.0: nghe thử giọng OneAI. POST tải file mẫu từ OneAI (chạy trong Chrome OneAI, lưu đệm `<data>/oneai/mau-giong/`, không tốn credit) → `{ready:true}`; GET phát file đã lưu (404 nếu chưa tải) |
| GET | /api/youtube/playlists?channel=&fresh=1 | 2.1.0: `{playlists:[{id,title,count,privacy}]}` của kênh (bỏ trống = mặc định), lưu đệm 10 phút `<data>/youtube-playlists.json`; 409 nếu kênh chưa kết nối trên máy |
| POST / PUT | /api/youtube/disconnect, /api/youtube/defaults | 2.1.0: nhận `{channelId}` (ngắt một kênh / đặt kênh mặc định); không gửi `channelId` khi ngắt = ngắt tất cả. `/api/meta` thêm `ytChannels`, `ytDefault` |
| DELETE | /api/films/:slug/quay | (Beta) xoá `source/quay/` (kịch bản thao tác + bản quay) → lần dựng sau AI dò đường lại; 409 khi phim đang chạy việc |
| GET | /api/films/:slug/quay/video | (Beta) bản quay gốc của AI (`source/quay/video.mp4`, Range) — trang tự tua theo tốc độ chọn |
| POST | /api/films/:slug/quay/approve | (Beta) `{speed}` (0.75\|1\|1.25\|1.5\|1.75\|2) → duyệt bản quay, lưu `film.quaySpeed`, xếp `make` (hoặc `replan` nếu kế hoạch hình đang theo bản quay/tốc độ khác) → `{replan, speed, job}`; 409 khi phim đang có việc |
| POST | /api/films/:slug/quay/redo | (Beta) `{note}` → giữ kịch bản thao tác cũ (`kich-ban-thao-tac.cu.json`) + góp ý (`gop-y-quay.txt`), xoá bản quay, xếp `make` (AI dò đường lại theo góp ý) |
| GET | /api/meta | sản phẩm, giọng, giọng mặc định, vùng miền, kích thước, quyền xem Vimeo, trạng thái kết nối |
| GET / POST | /api/films | danh sách (mỗi phim có `kind`) / tạo phim (`kind`: `hdsd` mặc định \| `tinh-nang`; loại lạ → 400) |
| POST | /api/script-sheets | `{ slug?, sourcePath, scriptPath, scriptFile }` → `{ files: [{ name, sheets: [{ name, hidden }] \| null, error? }] }`: tên sheet của file Excel kịch bản, tìm như bước dựng phim (`ingest.listSheets`). Không gọi AI; link Drive chỉ tải file kịch bản vào `<dataDir>/cache/sheets/` |
| GET / PUT / DELETE | /api/films/:slug | chi tiết (filmDetail, có `film.kind`, `versions` (mới → cũ), `pending` { changed, labels, action: voice\|replan } hoặc null, `attachDraft`, `recordings` (tên các file quay), `maskStale`: lựa chọn che đã đổi sau khi AI đặt vùng che; `scriptSource`: `help` khi kịch bản do AI viết từ trang help) / sửa / chuyển vào thùng rác |
| PUT | /api/films/:slug/script | `{ lines:[{id,text,say?}], pronounce? }` |
| POST | /api/films/:slug/run | `{ action: make\|replan\|script\|voice\|fix\|remask\|render\|drive\|vimeo\|youtube\|thumb, note?, mode?, attachments?: [{ name, replace? }] }` (attachments chỉ dùng với fix; file nháp được chuyển khỏi nháp NGAY lúc xếp việc) (remask = AI che lại theo lựa chọn che mới, dùng `aiFix` với góp ý tự sinh; thumb = cập nhật ảnh thumbnail cho video đã đẩy Vimeo/YouTube) → job; 409 nếu phim đã có việc |
| POST / PUT / DELETE | /api/films/:slug/voice-upload | voice thu sẵn: tải file lên (≤ 500 MB, tự cắt theo câu) / `{auto:true}` hoặc `{cuts}` / xoá và quay về VieNeu (`tools/steps/voice-upload.mjs`) |
| POST / DELETE | /api/films/:slug/thumbnail[?name=] · /thumbnail/frame `{t}` \| `{intro:true}` | ảnh thumbnail → JPEG 1280×720 ≤ 2 MB (`tools/thumb.mjs`), đồng thời ghi `publish.thumbMode`: tải ảnh (≤ 10 MB) → `upload`; khung giây t → `frame` + `thumbAt`; `{intro:true}` → `intro` (chụp ngay nếu đã có video); DELETE → `none` |
| POST | /api/films/:slug/upload?kind=script\|source\|logo\|music&name= | body là nội dung file (giới hạn 50 MB / 8 GB / 10 MB / 60 MB). Phim tính năng: `source` nhận cả ảnh png/jpg/webp (`ingest.IMAGE`) |
| DELETE | /api/films/:slug/upload?name= | gỡ file đã tải lên |
| GET | /api/films/:slug/file?p=video\|logo\|music\|stills/s_X.jpg\|voice/<id>[&dl=1] | hỗ trợ Range |
| GET | /api/films/:slug/video/<tên phim>.mp4[?dl=1] | video thành phẩm; tên trong đường dẫn + `content-disposition` = tên phim (nút tải của trình phát video không ra "file") |
| GET | /api/films/:slug/versions/:id/:tên.mp4[?dl=1] | file phim của một bản trong lịch sử (Range; tải về tên "<tên phim> - ban N.mp4") |
| POST | /api/films/:slug/versions/:id/use | dùng lại bản cũ làm phim chính (409 khi phim đang có việc) → filmDetail + `{ restored, sameSource }`: cùng nguồn quay thì lấy lại cả lời thoại/kế hoạch hình/giọng/lời đọc, khác nguồn chỉ lấy file phim |
| DELETE | /api/films/:slug/versions/:id | xoá một bản (409 với bản đang dùng) |
| POST / DELETE | /api/films/:slug/attach?name= | file đính kèm góp ý vào nháp (ảnh ≤ 20 MB, video ≤ 8 GB, tối đa 10 file) / bỏ khỏi nháp → `{ attachDraft }` |
| POST | /api/films/:slug/reveal | mở Explorer tới file phim |
| POST | /api/films/:slug/suggest | AI gợi ý mô tả Vimeo/YouTube (`pipeline.describe`, cũng dùng khi tự đẩy mà mô tả trống) |
| GET / PUT | /api/dictionary | từ điển chung `{ entries, updatedAt, max, builtin }` / lưu `{ entries }` (400 kèm số dòng khi trùng từ, thiếu vế) |
| POST | /api/dictionary/merge | `{ entries }` thêm/ghi đè vài từ (nút "Đưa vào từ điển chung" ở tab Kịch bản) |
| GET | /api/dictionary/from-films | cách đọc riêng của các phim mà từ điển chưa có `{ entries: [{ src, say, films }] }` |
| POST | /api/dictionary/preview | `{ text, entries }` → `{ say, warnings }`: câu máy sẽ đọc theo từ điển đang soạn |
| GET | /api/update[?fresh=1] | bản mới trên GitHub Release `{ current, latest, available, canApply, needModules, needInstaller, size, notes, reason, error, mode: git\|release\|unsupported, last }` (`tools/updater.mjs`, giữ 10 phút) |
| POST | /api/update/apply | việc `update`: tải gói, kiểm SHA-256, tắt máy chủ để `apply-update.mjs` thay file rồi mở lại; 409 khi có việc đang chạy/chờ |
| GET | /api/usage?days=n | thống kê token AI: `{ total, perMake, byRole, byModel, films, runs }` (days=0: toàn bộ) |
| GET | /api/usage.csv | mỗi lần gọi AI một dòng (UTF-8 có BOM), có cột gói và % hạn mức |
| GET | /api/usage/limits[?fresh=1] | gói + % hạn mức 5 giờ / tuần hiện tại của tài khoản trên máy `{ plan, label, convertible, now }` (đo bằng một câu Haiku, giữ 2 phút) |
| GET | /api/job?from=n | `{ current, running:[…], last, queue, log:[{n,t,l,j}], next, limit:{limit,mode,max} }` — Beta: nhiều việc chạy cùng lúc (`running`), mỗi dòng nhật ký có `j` = id việc; việc có `waiting` = lý do đang chờ (chờ lượt render/sinh giọng/quay, đủ số phim, thiếu RAM/ổ); `current` = việc chạy lâu nhất (giữ cho chỗ cũ) |
| POST | /api/job/stop | `{ id }` — dừng một việc (đang chạy hoặc đang chờ); thiếu id: dừng mọi việc đang chạy |
| GET | /api/jobs/recent | 20 việc gần nhất |
| GET / POST | /api/voices | danh sách / clone (`?label&gender&region&note` + `&draft&start&end&denoise` từ bản nháp, không body; kiểu cũ: `&name`, body là file audio) → job |
| POST | /api/voices/draft?name= | body là file giọng mẫu (≤ 60 MB, ≤ 3 phút) → bản nháp `{ token, duration, start, end, peaks[600], denoiseOptions, min, max }` (`tools/voice-sample.mjs`) |
| POST | /api/voices/draft/:token/preview | `{ start, end, denoise: off\|ai\|strong }` → cắt + khử ồn thành bản nghe thử (chạy ngay, không qua hàng đợi; 409 nếu nháp đang xử lý) |
| GET / DELETE | /api/voices/draft/:token[/audio?p=src\|preview] | nghe file gốc / bản nghe thử (Range) · xoá nháp |
| PUT | /api/voices/defaults | `{ nu?, nam? }` (null = về mặc định ứng dụng) → `{ defaults, pinned }`; phim đang theo giọng mặc định và đã sinh lời được ghim giọng cũ (`films.pinVoice`) để không bị đọc lại bằng giọng khác. Đặt TRƯỚC route `/api/voices/:id` |
| PUT / DELETE | /api/voices/:id | sửa thông tin giọng (`voices.updateVoice`): giọng có sẵn chỉ nhận `{ style }` (lưu `voices/phong-cach.json`), giọng clone nhận `{ name, gender, region, style }` (style lưu ở `note`; 409 trùng tên) / xoá giọng clone (409 nếu phim đang dùng hoặc đang là giọng mặc định) |
| GET / POST | /api/voices/:id/sample | nghe câu mẫu / yêu cầu đọc câu mẫu (POST trả `{ready}` hoặc job + `behind`: tên việc đang chạy phải chờ) |
| GET / PUT | /api/settings | thiết lập + thông tin máy (CPU, RAM, GPU, ổ trống); Beta: GET có `capacity` (`tools/capacity.mjs` info: mode, limit, đề xuất + lý do), PUT nhận `parallel: 'auto'\|1\|2\|3` (xét lại hàng đợi ngay) |
| PUT | /api/settings/ai | model/effort từng vai trò |
| POST | /api/assets/sync | tải lại kho logo/intro/outro. Máy chủ còn tự hỏi commit mới của kho (lúc mở + 6 giờ một lần, `assets.checkRemote`, `status().behind`) và tự cập nhật trước mỗi lần dựng nếu kho cũ hơn (`assets.refresh`, lỗi không chặn dựng) |
| GET | /api/assets/logo/:file | logo sản phẩm trong kho |
| POST | /api/auth/install | máy chưa có Claude Code: đưa việc `claude` vào hàng đợi (cài bằng npm đi cùng Node.js của máy chủ vào `runtime/claude`); đã có thì 409 |
| POST | /api/drive/client · connect · disconnect · forget; GET /api/drive/callback | OAuth Google Drive (loopback). `status.builtin`: đang dùng OAuth client đi kèm bộ cài (`config/google-oauth.json`), TW chưa dán client riêng |
| POST | /api/vimeo/token · disconnect; PUT /api/vimeo/defaults | Vimeo |
| POST | /api/youtube/connect · disconnect; GET /api/youtube/callback; PUT /api/youtube/defaults | YouTube (OAuth loopback dùng chung OAuth client với Drive, quyền `youtube.upload` + `youtube.readonly`; `tools/web/youtube.mjs`) |
| POST | /api/telegram/token · notify · test · unlink · forget | Telegram |
| POST | /api/autostart | `{ on }` hoặc `{ boot }` |

### Phim Sự kiện, PR (Beta 29/12)

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| GET | `/api/films/:slug/scenes` | bảng phân cảnh, chốt đang chờ, credit đã dùng/còn cần, ảnh từng cảnh |
| PUT | `/api/films/:slug/scenes/:id` | sửa lời đọc của cảnh hoặc một cảnh quay, làm lại ảnh/video |
| POST | `/api/films/:slug/scenes/approve` | duyệt chốt đang chờ `{ gate }` rồi chạy tiếp |
| POST | `/api/films/:slug/scenes/:id/fix` | AI sửa một cảnh theo góp ý |
| GET | `/api/films/:slug/gen/:name`, `/gen/duyet/:name`, `/material/:id` | ảnh, video đã tạo; tư liệu |
| POST | `/api/figma/token`, `/api/figma/disconnect` | lưu / xoá access token Figma |

Phim đang chờ duyệt mà bấm dựng giọng hoặc render thì máy chủ chạy `make` (dừng lại ở chốt).

## CLI — `node tools/phim.mjs`

`list`, `new [--kind hdsd\|tinh-nang\|su-kien\|pr]`, `assets`, và `<mã> make [--replan] | script [tw|help] | voicefix | fix "…" [--kem <file>]… [--thay <file quay cũ>=<file mới>]… [--canh <mã cảnh>] | ban-dung | dung-ban <id> | render | publish drive|vimeo | ingest | analyze | voice | plan | timeline | check | stills … | frame t [x,y,w,h] | status`.

Khác: phim Sự kiện, PR: `<mã> duyet` (duyệt chốt đang chờ), `<mã> tu-lieu tl3 [x,y,w,h]` (xem tư liệu kèm lưới toạ độ), `<mã> stills c1a@2.4` (ảnh cảnh quay c1a ở giây 2,4); `node tools/doctor.mjs [--fix]`, `node tools/autostart.mjs status|on|off|boot-on|boot-off|restart`.

## Telegram (`tools/web/telegram.mjs`)

- Liên kết: gửi `/start <mã 6 số>`. Chỉ chat đã liên kết mới điều khiển được bot.
- Lệnh: `/phim`, `/moi`, `/trangthai`, `/dung`, `/giup`.
- `/moi` từng bước, **rẽ nhánh theo loại phim**: chọn loại (`n:type:<id>`) → sản phẩm → tên phim (phim tính năng nhắc cách đặt tên) → nguồn (lời nhắc theo loại; phim tính năng nhận cả ảnh) → (phim tính năng) release note, bỏ qua `n:note:-` → link help → giọng → phụ đề (`n:subs:none\|burn\|srt`) → xác nhận (hiện loại, mặc định của loại). `/moi` một dòng "Sản phẩm | Tên phim | nguồn | help" luôn tạo phim HDSD.
- Danh sách phim ghi "[Tính năng] " trước tên phim tính năng; thẻ phim có dòng "Loại phim".
- Nút trên mỗi phim: dựng, gửi phim (nén ≤ 49 MB), góp ý sửa, đổi giọng, kịch bản, đẩy Drive, đẩy Vimeo, đẩy YouTube.
- `callback_data` dùng hash 8 ký tự của slug.
