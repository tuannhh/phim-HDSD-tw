# 03 — Dữ liệu (lưu bằng file, không có CSDL)

Ghi file JSON qua `writeJSON` trong `tools/lib.mjs`: ghi ra file tạm rồi đổi tên, nên file không bao giờ bị ghi dở.

## Thư mục dữ liệu — `settings().dataDir` (mặc định `<repo>/data`)

```text
data/
  projects/<mã phim>/            P(slug) trong tools/lib.mjs
    film.json                    form của TW (nguồn sự thật)
    status.json                  { state: draft|queued|running|done|error|stopped, step, error, hint (gợi ý sửa lỗi, vd danh sách file đang có), output, file, renderedAt, duration, renderSeconds, version (id bản đang dùng trong ban-dung/), renderedWith (chữ ký giọng/lời/cách đọc/tuỳ chọn lúc dựng bản đó — so với hiện tại để báo "đã lưu nhưng phim chưa cập nhật") }
    script.json                  { lines: [{ id, text, say? }], source: tw|help, at }   help = AI viết từ trang help / release note (form phim hiện lại để sửa)
    script-notes.json            { notes: [] }       ghi chú AI cho TW khi viết kịch bản
    script.ai.json               bản AI trả về (trước khi kiểm tra)
    storyboard.json              kế hoạch hình (schema ở skill/SKILL.md mục 4)
    plan-notes.json              { text }            ghi chú AI khi lập kế hoạch hình
    gop-y.md                     các góp ý TW gửi AI (nhật ký gốc, AI đọc lại; mỗi lần "## Góp ý <giờ vi-VN>" + "> AI: …")
    gop-y.json                   { entries: { "<giờ>": { items: [{ask, done, status, paths}], confirm, kept } } }  kết quả theo từng ý (1.2.7; paths/kept từ 1.2.8)
    publish.json                 { drive: {link, fileId, mp4:{mtime,size}, uploadedAt}, vimeo: {uri, link, uploadedAt, title, privacy} }
    nhat-ky.log                  log các việc của phim
    logo.png | logo-tai-len.*    logo dùng khi dựng
    nhac-nen.*                   nhạc nền (tuỳ chọn)
    source/mo-ta-tinh-nang.txt   (phim tính năng) release note TW dán ở form, ghi ra để AI đọc khi viết lời
    source/                      video nguồn (không phải H.264 yuv420p tốc độ khung cố định ≤ 31 fps thì chuyển thành screen-30fps.mp4), source/upload/ (file TW tải lên), source/kich-ban/*.txt
    frames/                      t_<giây>.jpg (rộng 1280), index.md, index.json — sự kiện thay đổi màn hình cho AI
    voice/                       job.json, raw/, final/<id>.wav, manifest.json { lines: [{id, duration, …}] }
    public/                      thư mục public của Remotion cho phim (timeline.json, tư liệu render)
    stills/                      s_<giây>.jpg — ảnh khung hình thật để duyệt
    out/                         render tạm, rendered.json { visual } (khoá để biết chỉ cần render lại tiếng)
    ban-dung/                    lịch sử bản dựng (1.3.0, `tools/versions.mjs`, giữ KEEP = 10 bản): index.json [{ id (yyyymmdd-hhmmss), n, action: make|replan|fix|remask|voice|render|legacy, note, at, duration, renderSeconds, size, state }], <id>.mp4 (+ <id>.srt), <id>/ ảnh chụp trạng thái: script.json, storyboard.json, timeline.json, voice/manifest.json + voice/final/*.wav, form.json { voice, voiceSource, pronounce, options, source (băm nguồn quay) }. Bản `legacy` = phim dựng trước khi có lịch sử, state false (chỉ có file phim)
    dinh-kem/                    file TW đính kèm khi góp ý (1.3.0, `tools/attachments.mjs`): nhap/ (đã tải lên, chưa gửi), <yyyymmdd-hhmmss>/<tên> (một lần gửi; storyboard gọi ảnh bằng `att/<thư mục>/<tên>`), <lần gửi>/thay/<tên file quay cũ> (bản quay thay thế)
    storyboard.truoc-khi-thay.json  storyboard trước khi thay bản quay (steps/swap.mjs)
  voices/.mau/<giọng>/final/sample.wav   mẫu giọng có sẵn sinh trên máy (chỉ dùng khi repo thiếu file mp3)
  voices/<id>/                   giọng clone: meta.json, original.*, ref.wav (≤ 8 giây), sample.wav, clone.json
  voices/.mau/<giọng>/           câu mẫu của giọng VieNeu có sẵn (sinh một lần cho cả 23 giọng, thư mục tạm `.mau/_lo/`)
  assets/                        kho logo/intro/outro tải từ github sdctw-bot/misa-video-assets, sync.json { at, mode, commit }
  voices/phong-cach.json         phong cách TW sửa cho giọng có sẵn { "preset:<tên>": "…" }; trùng phong cách gốc thì bỏ khỏi file
  tu-dien.json                   từ điển cách đọc dùng chung { entries: [{ src, say }], updatedAt } (`tools/dictionary.mjs`, ≤ 2000 từ)
  jobs.json                      lịch sử 50 việc gần nhất
  usage.jsonl                    token AI: mỗi lần gọi `claude -p` một dòng (xem mục usage.jsonl)
  drive-folders.json             cache id thư mục Drive theo sản phẩm
  .thung-rac/                    phim đã xoá (chuyển vào đây, không xoá hẳn)
```

## Tài sản trong repo

- `assets/tags/tag-du-lieu-minh-hoa.{svg,png}`: tag "Dữ liệu minh họa" của phim tính năng (900×900, nền trong). Vẽ lại bằng `node tools/brand/make-tag.mjs` (SVG + chụp bằng chrome-headless-shell của Remotion). Remotion lấy qua đường `tags/…` của máy chủ file tạm (`render.mjs fileServer`). Phải có trong git: bộ cài lấy file bằng `git ls-files`.

## Thư mục ứng dụng (ngoài dữ liệu, đều gitignore)

- `bin/`: ffmpeg.exe, ffprobe.exe kèm bộ cài.
- `runtime/node/` (Node.js bản zip chính thức, cùng bản với máy đóng gói), `runtime/git/` (MinGit), `runtime/claude/` (Claude Code, setup cài bằng npm của `runtime/node` với `--prefix`). `platform.mjs` đưa các thư mục có file chạy được lên đầu PATH.
- `config/google-oauth.json`: OAuth client Google (Desktop app) đi kèm bộ cài `{ installed: { client_id, client_secret } }`. Client TW tự dán ở Thiết lập (lưu ở `PHIM_CONFIG_DIR`) thắng; bỏ client riêng thì quay về client này (`drive.googleClient()`).

## film.json

Trường được chuẩn hoá trong `clean()` ở `tools/films.mjs`.

| Trường | Kiểu | Ghi chú |
|---|---|---|
| slug | string | mã phim, tạo từ tên (`slugify`), không đổi |
| kind | `hdsd` \| `tinh-nang` \| `su-kien` \| `pr` | loại phim (`tools/kinds.mjs`), chọn lúc tạo, **không đổi** (update đổi kind → lỗi 400). Thiếu = `hdsd` (`kindOf`) |
| featureNote | string ≤ 20 000 | release note / mô tả tính năng (chỉ phim `tinh-nang`; phim HDSD luôn '') |
| product, title | string | title bắt buộc (≤ 150 ký tự); product không bắt buộc (≤ 80): trống thì intro chỉ hiện logo (nếu có) + tên phim, phim xuất vào thư mục "Khac" |
| sourcePath | string | đường dẫn tuyệt đối hoặc link Google Drive |
| sources | [{type:'auto',part} \| {type:'upload'} \| {type:'path',path,file}] | 2.1.0: nguồn phim ghép theo thứ tự (`tools/sources.mjs`, tối đa 10, mỗi phim tối đa 1 `auto` và 1 `upload`; `path` là đường dẫn máy hoặc link Drive). Phim cũ không có → `sourcesOf()` suy từ `sourceMode/sourcePath/sourceFile`; khi lưu, ba trường cũ được suy ngược từ danh sách. Sửa trường cũ mà không gửi `sources` (Telegram/CLI) thì bỏ `sources` |
| video.autoStart, video.autoBox | số giây, {scale,x,y} | phim ghép có đoạn AI quay: đoạn đó bắt đầu ở giây nào và toạ độ nhật ký thao tác quy đổi sang khung ghép |
| publish.youtubeChannelId, youtubeChannel, youtubePlaylists | string, string, [{id,title}] | 2.1.0: kênh đăng ('' = kênh mặc định của máy) và playlist của kênh đó (≤ 20) |
| `projects/<slug>/times.json` | [{kind,at,state,total,render}] | 2.1.0: thời gian (ms) từ lúc yêu cầu tới khi render xong của mỗi việc dựng/sửa, giữ 200 lần gần nhất; `jobs.filmTime(slug)` cộng dồn để ghi Sheet |
| `<cấu hình>/youtube.json` | {privacy, defaultId, channels:[{id,title,token}]} | 2.1.0: nhiều kênh, mỗi kênh một token; bản cũ `{token,channel,channelId}` được đọc thành một kênh |
| sourceFile | string | tên file video trong thư mục nguồn, cách nhau bằng `; `; trống = tất cả (ghép theo tên) |
| scriptPath, scriptFile | string | thư mục (hoặc link Drive) và tên file kịch bản; trống tên file = mọi file kịch bản ở đó |
| scriptSheet | string | sheet cần đọc trong file Excel kịch bản, nhiều sheet cách nhau bằng "; " (mỗi tên ≤ 31 ký tự); trống = mọi sheet |
| video.parts | [{name,start,end,image?}] | chỉ có khi ghép nhiều video/ảnh; `image: true` = đoạn ảnh tĩnh 5 giây (phim tính năng) |
| helpUrl | string | http(s) |
| size | `fhd` \| `source` | |
| scriptText | string ≤ 100 000 | kịch bản dán vào |
| scriptFiles | string[] | file kịch bản đã tải lên |
| logoUrl, logoPath, logoAuto | | logoUrl ưu tiên hơn; trống thì lấy theo sản phẩm |
| voice | `nu` \| `nam` \| `preset:<Tên>` \| `clone:<id>` | |
| options | { dataTag, subtitles: none\|srt\|burn, music, musicVolume 0.02–0.3, backdrop: light\|none\|strong, mask: { face, email, phone, password, account, identity } } | backdrop = nền phía sau thẻ steps/notes/recap (mặc định light). mask = loại thông tin AI che (`tools/mask.mjs`; thiếu khoá = mặc định theo loại phim `maskDefault(kind)`: HDSD che mọi loại trừ `identity`, phim tính năng che hết). Phim tính năng: `music` luôn false. `<phim>/mask.json { key }` ghi lựa chọn che lúc AI đặt vùng che |
| pronounce | { từ: cách đọc } | ≤ 200 mục. Ưu tiên khi đọc lời: cách đọc riêng của phim › từ điển chung `tu-dien.json` › từ điển có sẵn (`tools/tts/lexicon-tw.json`, `lexicon.json`) — `lexiconOf()` trong `tools/steps/script.mjs` |
| publish | { drive, vimeo, youtube, vimeoTitle, vimeoDescription, vimeoPrivacy, youtubeTitle, youtubePrivacy, thumbMode, thumbAt, autoDescribe } | thumbMode = cách lấy thumbnail: `intro` (khung tiêu đề ở intro, mặc định) \| `frame` (giây `thumbAt`) \| `upload` \| `none`; '' ở phim cũ → `thumb.modeOf()` suy ra. intro/frame chụp lại sau mỗi lần render. autoDescribe (mặc định true): mô tả trống thì AI viết từ lời thoại trước khi tự đẩy |
| replace | { <tên file quay cũ>: <đường dẫn file thay> } | 1.3.0: bản quay TW gửi thay khi góp ý; ingest lấy file thay cho file cùng tên. Đổi `sourcePath`/`sourceFile` trên form thì bỏ |
| creative | { style, links, music, cap, aiLabel } | chỉ phim `su-kien`, `pr`: phong cách, link tư liệu (mỗi dòng một link), nguồn nhạc, trần credit OneAI (tối thiểu 20, mặc định 2000), ghi nhãn "Hình ảnh tạo bởi AI" |
| musicPath, video, createdAt, updatedAt | | do hệ thống ghi |

**File riêng của phim Sự kiện, PR** (trong `projects/<slug>/`):

| File | Nội dung |
|---|---|
| storyboard.json | { style, refs[], scenes[{ id, idea, shots[] }], missing[], questions[] }; id cảnh = id câu ở script.json |
| phan-canh.json | { storyboard, images: giờ TW duyệt hoặc null, compose, edited, composeNote, videoNotes } |
| gen/assets.json | { items: khoá → { file, credit… }, spent, errors, music } |
| gen/duyet/<cảnh quay>.jpg | ảnh để duyệt ở chốt 2, đã có chữ và đồ hoạ |
| source/tu-lieu/index.json | tư liệu đã gom và link lỗi |

## Cấu hình và mã bí mật — `CONF_DIR` = `%USERPROFILE%\.config\phim-hdsd-tw` (hoặc `PHIM_CONFIG_DIR`)

| File | Nội dung | Quyền |
|---|---|---|
| settings.json | dataDir, outputDir, modelDir (thư mục model giọng đọc, rỗng = tự chọn), vieneuDir, render { concurrency, gl, preset }, voice { temperature, gapScale, tempo, lufs }, ai { role: {model, effort} }, voiceDefaults { nu?, nam? } (giọng mặc định nữ/nam do TW đổi; thiếu = Trúc Ly / Hải Đăng) | thường |
| cap-nhat.json | kết quả lần tự cập nhật gần nhất { ok, error?, from, to, at, log } do `apply-update.mjs` ghi | |
| telegram.json | token, botName, chatId, chatName, code, notify, offset | 600 |
| drive.json | client {id, secret}, token {refresh_token…}, account | 600 |
| figma.json | token, account | 600 |
| vimeo.json | token, account, link, scopes, privacy, folder | 600 |
| chay-nen.json | { root, log, env } cho `tools/boot-tw.mjs` khi chạy lúc bật máy | |

## usage.jsonl — thống kê token AI (`tools/usage.mjs`)

Mỗi dòng một lần gọi Claude (chỉ ghi khi có token):

| Trường | Ý nghĩa |
|---|---|
| at | thời điểm kết thúc (ISO) |
| role | script \| plan \| fix \| quick |
| film | mã phim (null nếu không gắn phim) |
| job | `{ id, kind }` của việc trong hàng đợi (lấy qua `jobs.jobContext()`); lần nhập từ transcript dùng `cu-<session>` |
| session | session id của Claude Code (để không nhập trùng từ transcript) |
| models | `{ "<model>": { in, out, cacheRead, cacheWrite, cost } }` |
| in, out, cacheRead, cacheWrite, cost | tổng các model; cost = USD quy đổi giá API (`costUSD` của Claude Code) |
| turns, ms, ok | số lượt, thời gian, thành công hay không |
| source | live \| transcript |
| limits | (bước script/plan/fix) `{ plan: { type, tier }, before, after }`, mỗi bên `{ five: { u, resetsAt }, week: { u, resetsAt }, at }` — u là phần (0–1) đã dùng của khung 5 giờ / khung tuần |
