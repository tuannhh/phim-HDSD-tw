# 05 — Quy trình nghiệp vụ

**Rẽ nhánh theo loại phim** (`tools/kinds.mjs`, `kindOf(film)`): các bước dưới đây dùng chung, chỗ khác nhau đọc từ bảng loại phim — quy chuẩn AI (`plan.skillsFor`: phim tính năng đọc `skill/TINH-NANG.md` trước `skill/SKILL.md`), vai trò trong lời nhắc (`role`), intro (`brandFor`: phim tính năng intro = 0), tag (`film.tag {file, side}` truyền vào Remotion), nhạc nền, nhận ảnh làm nguồn, mặc định che, tên khi đẩy lên (`publishTitles`). Thêm loại phim mới: thêm mục vào `KINDS` rồi tìm `kindOf(` để xem các chỗ rẽ nhánh.

**Chốt chặn quy định quảng cáo** (loại phim có `adBlock: true`, hiện chỉ phim tính năng; `tools/ad-gate.mjs`): chỉ một chỗ vi phạm (tên phim, câu lời đọc, chữ trên hình, tiêu đề/mô tả đẩy lên) là ứng dụng từ chối thực thi, lỗi 422 `code: 'AD_RULES'`, message "Từ chối <việc>: còn N chỗ vi phạm…", hint liệt kê chỗ và nơi sửa. Chốt ở: `runFilm` (từ chối trước khi xếp hàng), `make` sau bước viết lời (trước sinh giọng), `voiceFix` đầu, `aiFix` sau khi AI sửa, `render.video` đầu (mọi lần render, kể cả CLI), `publishDrive/Vimeo/Youtube` đầu (tự đẩy sau render cũng bị từ chối, ghi "! Vimeo: Từ chối…" vào nhật ký). Lệnh `check`: chữ trên hình vi phạm là **lỗi** (AI phải sửa, lập kế hoạch hình thất bại nếu còn; `make` thấy check lỗi thì cho AI lập lại kế hoạch hình), lời đọc vi phạm chỉ là cảnh báo vì AI giữ nguyên lời TW. Phim HDSD không bị chốt.

Mọi việc nặng đi qua hàng đợi `tools/jobs.mjs`, mỗi lúc chạy một việc. Mỗi phim chỉ có một việc trong hàng đợi (trùng thì báo 409). Hàng đợi tối đa 20 việc. Các bước nằm trong `tools/pipeline.mjs` và `tools/steps/*`.

## 1. Dựng phim — `pipeline.make(slug, { replan })`

1. **ingest** (`steps/ingest.mjs`):
   - Lấy nguồn: thư mục trên máy, link Google Drive (`drive.fetchMaterial`, giới hạn 4 GB) hoặc file đã tải lên.
   - Lọc video theo `sourceFile` (tên file, cách nhau bằng `;`, theo thứ tự nhập). Bỏ trống thì lấy **tất cả** video trong thư mục, xếp theo tên kiểu Explorer (buoc1, buoc2, buoc10). Khớp tên (`ingest.pick`): đúng tên đầy đủ trước, rồi tới tên không có phần đuôi (Explorer ẩn phần đuôi). Mọi lần so khớp chuẩn hoá NFC và không phân biệt hoa thường. Trùng nhiều file thì báo lỗi; không thấy thì báo kèm danh sách file đang có.
   - Một video: dùng thẳng, hoặc chuẩn hoá sang H.264 30 fps khi cần. Nhiều video: ghép thành `source/screen-ghep.mp4` (khung theo video đầu, video khác cỡ thì thu vừa và thêm viền đen). Mốc từng đoạn lưu ở `film.video.parts` và ghi vào `frames/index.md` cho AI.
   - **Ảnh làm nguồn (chỉ phim tính năng, `K.images`)**: png/jpg/webp được lấy cùng video, sắp theo tên. Mỗi ảnh thành đoạn tĩnh `IMAGE_SECONDS` = 5 giây (`-loop 1 -framerate 30 -t 5`, thu vừa khung, viền trắng), ghép trong `join()`; nguồn bắt đầu bằng ảnh thì khung Full HD (`IMAGE_FRAME`). Một ảnh duy nhất cũng đi qua `join`. `parts[].image = true`; `frames/index.md` ghi đoạn đó là `[ẢNH tĩnh]` để AI dùng `hold` + camera + highlight, không đặt tiếng thao tác. Phim HDSD bỏ qua ảnh như cũ.
   - Kịch bản (`gatherScripts`): có `scriptPath` thì chỉ lấy file kịch bản ở đó (lọc theo `scriptFile`); không có thì lấy file kịch bản trong thư mục nguồn quay. Cộng thêm file tải lên. Nút "Sinh kịch bản" gọi hàm này cả khi chưa có video.
   - Sheet Excel (`scriptSheet`, `script.resolveSheets`): trống = đọc mọi sheet. Có chọn thì chỉ đưa các sheet đó cho AI; file Excel không chứa sheet nào đã chọn thì bỏ qua; tên sheet không có trong file Excel nào → lỗi 400 kèm danh sách sheet thật, báo ngay ở `gatherScripts` (trước bước AI). So tên không phân biệt hoa/thường, chuẩn NFC. Không có file Excel thì tên sheet bị bỏ qua.
   - Xử lý logo: `films.resolveLogo` theo thứ tự link logo → ảnh tải lên → logo theo sản phẩm trong kho.
2. **analyze** (`steps/analyze.mjs`):
   - ffmpeg xuất ảnh xám 192×108 ở 4 fps.
   - So khác biệt giữa các khung → danh sách sự kiện thay đổi màn hình.
   - Lưu ảnh `frames/t_<giây>.jpg` (rộng 1280, tối đa 180 ảnh) kèm `index.md` cho AI đọc.
   - Có cache theo dấu file nguồn.
3. **script** (`steps/script.mjs`):
   - Nếu chưa có `script.json`: gom tư liệu (kịch bản dán vào, xlsx/docx/txt) vào `source/kich-ban/*.txt`.
   - Gọi `claude -p` (vai trò `script`; được mở web khi có link help).
   - Mọi lần gọi `claude -p` đều truyền `film: slug`: AI bị chặn đọc/ghi thư mục của phim khác và thùng rác (`ai.otherFilmsDeny`). Bash chỉ mở `node tools/phim.mjs *`, ffmpeg, ffprobe, mkdir (xem bẫy #9, #10).
   - AI ghi `script.ai.json`, sau đó kiểm tra và lưu thành `script.json` + `script-notes.json`.
   - Kịch bản TW viết sẵn: giữ nguyên câu chữ, chỉ tách câu.
   - **Phim tính năng** (`featurePrompt`): AI viết lời theo cấu trúc mở đầu bằng khó khăn của khách hàng → giá trị tính năng → kết bằng lợi ích, từ release note (`featureNote`, ghi ra `source/mo-ta-tinh-nang.txt`), trang help và hình. Có `featureNote` là đủ để chạy chế độ viết lời (không cần link help). Sau khi AI trả về, câu vi phạm quy định quảng cáo được thêm vào đầu `script-notes` ("Từ ngữ quảng cáo — …").
4. **voice** và **plan** chạy **song song** (`both()`); một bên lỗi thì huỷ bên còn lại.
   - **voice** (`steps/voice.mjs`): chuẩn hoá cách đọc (`speakable`) rồi chạy VieNeu `tts_lines.py`. Chỉ đọc lại câu có chữ hoặc giọng đã đổi, nhờ cache theo nội dung. Kết quả ở `voice/manifest.json`.
   - **plan** (`steps/plan.mjs`): `claude -p` vai trò `plan` (mặc định Opus, effort cao) đọc `frames/index.md`, `script.json`, `skill/SKILL.md` rồi ghi `storyboard.json`. AI tự kiểm tra bằng:
     - `phim.mjs check`: kiểm tra schema, đủ id câu, dựng thử timeline. Nếu giọng chưa xong thì dùng độ dài ước lượng (số từ / 3,7 + 0,5 giây). Cảnh báo khi tốc độ tua > 1,9×. Phim tính năng: thêm cảnh báo "Từ ngữ quảng cáo — …" (lời và chữ trên hình) và "Phim dài …" khi > 200 giây.
     - `stills`: ảnh khung hình thật.
     - `frame`: ảnh nguồn kèm lưới 100 px.
   - Che thông tin: lời dặn AI có mục "Che thông tin" sinh từ `film.options.mask` (`tools/mask.mjs` → `maskRules`). Chỉ che loại TW chọn; email chỉ che phần tên, số điện thoại/số tài khoản chỉ che 4 số cuối. Sau `plan`/`fix` thành công ghi `mask.json`; TW đổi lựa chọn sau đó thì trang phim hiện nút "AI che lại thông tin" (action `remask`). Phim chưa có `mask.json` so với mặc định của **đúng loại phim** (`maskStale`).
   - Bước plan bị bỏ qua khi đã có storyboard và không có `--replan`.
5. **timeline** (`steps/timeline.mjs`): ghép độ dài lời thật với đoạn nguồn (`segs`/`hold`), tính tốc độ tua (tối đa 2,2×), camera, thẻ chữ, vùng che, hiệu ứng âm → `public/timeline.json`.
6. **render** (`steps/render.mjs`):
   - Remotion `renderMedia` H.264.
   - Số luồng: `perf()` tự chọn theo CPU/RAM.
   - Đồ hoạ: ANGLE trên Windows.
   - Nếu `size=source` và nguồn rộng hơn 1920 px thì đặt `scale` theo nguồn.
   - Ghép tiếng, chuẩn hoá loudness.
   - Nền phía sau thẻ `steps`/`notes`/`recap` theo `options.backdrop` (`BACKDROP` trong `remotion/Tutorial.tsx`): light = phủ trắng 50%, không nhoè (mặc định); none = không phủ; strong = phủ 60% + nhoè 10 px (bản cũ).
   - Ghi `out/rendered.json { visual }`. `visualKey(tl, film)` gồm cả tuỳ chọn hiển thị (nhãn dữ liệu mẫu, nền phía sau thẻ, kích thước, logo) để "chỉ sửa giọng" không dùng lại hình cũ khi các tuỳ chọn này đã đổi. Loại phim chỉ được thêm vào khoá khi khác `hdsd` (khoá phim HDSD cũ giữ nguyên).
   - Phim tính năng: `tl.intro = 0` → `Tutorial.tsx` bỏ Sequence intro; tag lấy từ `film.tag` (`tags/…` → `<repo>/assets/tags`); không truyền nhạc nền. Thumbnail chế độ `intro` lấy giữa thẻ lower-third đầu phim (`thumb.introAt`; không có thẻ thì giây 2).
7. **deliver**:
   - Chép sang `outputDir/<sản phẩm>/<tên phim>.mp4`, kèm `.srt` nếu chọn.
   - `status.json` = done.
   - Nếu form bật Drive/Vimeo thì tự đẩy lên.
   - Telegram báo kèm file (nén ≤ 49 MB).

## 2. Sửa lời / đổi giọng — `pipeline.voiceFix`

1. Cần đã có storyboard và timeline.
2. Ghi nhớ độ dài từng câu cũ (`keepSlots`).
3. Sinh lại giọng (chỉ câu đổi), chạy `check`.
4. Dựng timeline mới, giữ chỗ cũ khi lời mới không dài hơn.
5. Nếu `visualKey` của timeline không đổi và không in phụ đề lên hình → **chỉ render lại tiếng** (vài giây). Ngược lại render cả phim.
6. Thêm hoặc bớt câu làm id không khớp storyboard → báo lỗi, gợi ý "AI lập lại kế hoạch hình" (`replan`).

## 3. Sửa bằng AI theo góp ý — `pipeline.aiFix(slug, note, { action, attachments })`

1. Ghi góp ý vào `gop-y.md` (kèm dòng "Đính kèm: …").
2. Có video "thay cho bản quay" (1.3.0) → bước "Nhận bản quay mới" (`steps/swap.mjs`): ghi `film.replace`, chạy lại ingest + analyze (lỗi thì trả `replace`/`video` cũ), lưu `storyboard.truoc-khi-thay.json`, dời mọi mốc giây nguồn SAU đoạn bị thay theo độ dài mới (segs, hold, cam.src, hl.src, blur.t, sfx_src, typing_src), liệt kê câu dùng đoạn bị thay để AI đặt lại hình.
3. `claude -p` vai trò `fix` sửa storyboard, script hoặc pronounce, rồi tự chạy `check`. Prompt có thêm mô tả bản quay đã thay và danh sách ảnh đính kèm (`attachNote`): ảnh dùng bằng `att/<lần gửi>/<tên>` trong `callout.image` (ảnh tròn) hoặc thẻ `picture`; `check` báo lỗi nếu ảnh không có thật.
4. Kịch bản đổi thì sinh lại giọng, sau đó timeline và render.
5. **Khoá phạm vi (1.2.8, `tools/fix-scope.mjs`, bẫy #59)**: chụp trạng thái trước khi AI sửa; AI xem `phim.mjs <phim> diff`, khai báo `paths` cho từng ý; sau khi AI xong, mọi chỗ đổi ngoài `paths` được trả về như cũ (không khai báo gì thì bỏ qua bước này; trả lại làm `check` lỗi thì giữ bản AI).
6. **Kết quả theo từng ý (1.2.7, `tools/feedback.mjs`)**: prompt bảo AI ghi `gop-y-ket-qua.json` `{ items: [{ ask, done, status: done|partial|not }], confirm }`, viết cho TW đọc (không tên file/lệnh/mã). Sau `runClaude`, `takeResult` kiểm (tối đa 20 ý, cắt độ dài, status lạ → done), chuyển vào `gop-y.json` theo giờ góp ý (khoá = dòng `## Góp ý <giờ>` trong `gop-y.md`), xoá file tạm; file hỏng thì bỏ qua. `clearResult` xoá file sót trước mỗi lần sửa. `history()` tách `gop-y.md` thành từng lần (mới → cũ), gắn kết quả theo ý và bản dựng (`versions` action fix/remask cùng nội dung góp ý, dựng sau giờ góp ý), trạng thái done/partial/running/failed. API chi tiết phim trả `feedback` là mảng này (trước 1.2.7 là 6000 ký tự cuối của `gop-y.md`).

## 3b. Lịch sử bản dựng và "đã lưu nhưng chưa áp dụng" — `tools/versions.mjs` (1.3.0)

- Mỗi lần `pipeline.finish` xong (make/replan/fix/remask/voice/render) → `versions.add`: chép mp4 (+ srt) vào `ban-dung/<id>.mp4`, chụp trạng thái, đặt `status.version` và `status.renderedWith = signature()`. Giữ 10 bản mới nhất (bỏ cả file).
- Phim dựng trước 1.3.0: lần đầu `list()` lưu bản `legacy` (chỉ file phim) và đặt `renderedWith` từ `legacyBaseline` (giọng = giọng trong `voice/manifest.json`; lời thoại coi là đổi nếu `script.json` sửa sau max(renderedAt, lần sinh lời) quá 5 giây).
- `pending()` so `signature()` hiện tại (giọng, lời thoại, cách đọc riêng, tuỳ chọn ảnh hưởng hình/tiếng) với `renderedWith` → nhãn phần đã đổi; id câu khác storyboard → `replan`, còn lại `voice` (voiceFix).
- `use(id)`: chép file bản đó về `status.file` + thư mục đầu ra (`deliver`); cùng nguồn quay (`form.source`) thì trả lại script/storyboard/timeline/lời đọc/form (manifest bỏ khoá `raw` để VieNeu không dùng lại file raw của bản khác); khác nguồn chỉ lấy file phim. Bản đã đẩy Drive/Vimeo không tự đổi.

## 4. Sinh kịch bản — `pipeline.genScript(slug, mode)`

- `mode=help`: AI đọc trang help (bật web) và video.
- `mode=tw`: AI tách kịch bản TW.
- `mode=auto`: AI tự chọn.

## 5. Clone giọng — `voices.createClone`

- **Đầu vào**: file audio wav/mp3/m4a/flac, 3–8 giây là đủ (nhận tới 60 giây), một người nói, ít tạp âm.
- **Xử lý** (`clone_voice.py`): VieNeu khử nhiễu, cắt lặng, lấy tối đa 8 giây thành `ref.wav`, đọc thử câu mẫu ra `sample.wav`. Lỗi khi phần nói còn dưới 3 giây.
- **Lưu**: `data/voices/<id>/meta.json` với tên, giới tính, vùng miền, ghi chú. Dùng lại qua id `clone:<id>`.

## 6. Giọng mặc định và cách đọc

- Giọng mặc định: nữ = `preset:Trúc Ly`, nam = `preset:Hải Đăng` (`DEFAULT_BY_GENDER`).
- Danh sách giọng có sẵn: `PRESETS` trong `tools/voices.mjs` (Bắc, Trung, Nam).
- Thứ tự áp dụng cách đọc, sau đè trước: `lexicon.json` chung → `lexicon-tw.json` (anh/chị, Zimbra, 2FA, CRM, OK, SĐT, MST…) → `film.pronounce` → `say` riêng của từng câu.

## 7. Xuất bản

- Tên file phim (`render.outName`) = đúng tên phim người dùng đặt (`film.title`, bỏ ký tự cấm của Windows). Thư mục output đã chia theo sản phẩm nên không ghép tên sản phẩm. Tên file đẩy lên Drive cũng dùng tên này.

- **Google Drive** (`tools/web/drive.mjs`):
  - Thư mục gốc "Phim HDSD TW", mỗi sản phẩm một thư mục con.
  - Đẩy lại thì cập nhật đúng file cũ (giữ link).
  - Nếu file trên Drive đã bị xoá thì tạo file mới.
- **Tên mặc định khi ô tiêu đề trống** (`publishTitles`): HDSD "Tên phim | Sản phẩm" cho cả Vimeo và YouTube; phim tính năng Vimeo "[Sản phẩm] Tên phim", YouTube "Tên phim | Sản phẩm" (YouTube không mượn tiêu đề Vimeo). Mô tả AI viết (`describe`) với phim tính năng cũng theo quy định quảng cáo.
- **Vimeo** (`tools/web/vimeo.mjs`):
  - Upload kiểu tus, mỗi phần 32 MB, có thử lại.
  - Đẩy lại dùng `/videos/{id}/versions` để giữ link.
  - Sau upload cập nhật metadata (tiêu đề, mô tả, quyền xem). Tài khoản không cho `unlisted` thì lùi về quyền khác.
  - Có thể đưa vào thư mục Vimeo.

## 8. Thống kê token AI — `tools/usage.mjs`

- `ai.runClaude` và `ai.ask` ghi một dòng vào `usage.jsonl` sau mỗi lần gọi, lấy `modelUsage` của dòng `result` (stream-json/json). Bị dừng giữa chừng (không có `result`) thì cộng `usage` từng tin nhắn assistant (trùng id lấy bản sau) và tính giá theo bảng giá trong `usage.mjs`.
- Gắn lần gọi với việc đang chạy bằng `AsyncLocalStorage` trong `jobs.mjs` (`jobContext()`), nên gom được theo "lần dựng phim" (job kind `make`).
- "Trung bình mỗi lần dựng phim" chỉ tính lần dựng có đủ viết lời + lập kế hoạch hình (bỏ lần chỉ lập kế hoạch lại).
- Khởi động máy chủ: `usage.importTranscripts()` nhập lần gọi cũ từ transcript Claude Code (`~/.claude/projects/<đường dẫn repo>/*.jsonl`), chỉ phiên có lời nhắc của 3 vai trò và chưa có session trong `usage.jsonl`. Kế hoạch hình đi cùng lần viết lời gần nhất trước đó ≤ 2 giờ của cùng phim.
- **% hạn mức gói** (`ai.planLimits`, `usage.limitDelta`): Claude Code chỉ báo % hạn mức (sự kiện `rate_limit_event`, `unifiedWindows.five_hour/seven_day.utilization`) MỘT lần ở đầu mỗi lần gọi. Vì vậy `runClaude` của bước script/plan/fix chạy một câu Haiku rất ngắn (`--no-session-persistence`) ngay trước và ngay sau, lấy chênh lệch. Khung đổi mốc giữa chừng (`resetsAt` khác) → lấy số sau (cận dưới).
- Số phim mỗi 5 giờ / mỗi tuần = 1 / (% trung bình mỗi lần dựng), chỉ tính lần dựng mà mọi lần gọi AI đều đo được và cùng một gói.
- Quy đổi giữa gói: Max 5x = 5 lần Pro, Max 20x = 20 lần Pro (Anthropic công bố cho khung 5 giờ; khung tuần dùng cùng tỉ lệ, ghi là ước lượng). Team/Enterprise không có tỉ lệ công bố → chỉ hiện số đo; cần đo trên máy đăng nhập Pro hoặc Max để quy đổi.
- Quy đổi USD là giá API tương đương. Gói Claude Pro/Max không trừ tiền theo token (giới hạn theo phiên 5 giờ và theo tuần), số này dùng để so sánh và ước lượng tài khoản cho các TW.
- Số đo đầu tiên (01/12/2026): mỗi lần dựng phim đầy đủ ≈ 2,46 triệu token (≈ 2 USD); hơn 90% là đọc cache. Lập kế hoạch hình (Opus) chiếm ≈ 90% chi phí.

## 9. Quay màn hình tự động — `tools/quay/` + `tools/steps/quay.mjs` (nhánh Beta 09/12; đã nối vào form + pipeline, mục 9b)

Người dùng hỏi app có tự quay màn hình được không (AI thao tác phần mềm, TW chỉ đăng nhập). Đã xét Xbox Game Bar (kịch bản đội TW viết) và OpenScreen (getopenscreen/openscreen, MIT): không dùng — Game Bar cần phím Win+Alt+R của Windows (AI điều khiển trình duyệt không bấm chắc được), quay cả cửa sổ/thông báo, hộp chọn file không lên hình, không biết mốc thao tác; OpenScreen phải cài thêm trên mỗi máy TW (bản .exe chưa ký số, bản Store không có đường dẫn CLI cố định), CLI/định dạng còn đổi, phần sửa video trùng Remotion. Học ý tưởng của OpenScreen: lần quay do script điều khiển + nhật ký thao tác để vẽ con trỏ/phóng to.

**Cách làm:** AI dò đường một lần → **kịch bản thao tác** (JSON) → máy **phát lại** trong Chrome riêng và quay. Video sạch (không có lúc AI nghĩ 10–15 giây, không có bấm nhầm), nhịp dừng đều, quay lại không tốn token.
- `chrome.mjs`: Chrome (không có thì Edge; `PHIM_CHROME` ghi đè) với hồ sơ riêng (`--ho-so`, mặc định `data/.chrome-quay`; máy phát triển dùng `D:phim-hdsd-buildchrome-quay`), `--remote-debugging-port=0` chỉ 127.0.0.1, đọc cổng ở `DevToolsActivePort`; cờ `--disable-backgrounding-occluded-windows` để cửa sổ bị che vẫn có khung hình. CDP bằng WebSocket có sẵn của Node, không thêm thư viện. TW tự đăng nhập phần mềm trong cửa sổ này (AI không nhập mật khẩu), cookie giữ trong hồ sơ.
- `quay.mjs` CLI: `mo [url]` (mở để đăng nhập), `chup [đoạn địa chỉ] --ra f.png` (kiểm đã đăng nhập), `chay <kịch-bản.json> --ra <thư mục> [--cho-gui] [--khong-con-tro] [--giu-khung]`.
- Quay: `Emulation.setDeviceMetricsOverride` khung cố định (mặc định 1920×1080) + `Page.startScreencast` (JPEG) → lấy mẫu lại 30 khung/giây (`pickFrames`) → ffmpeg `image2pipe` → `video.mp4`; xoá ảnh khung sau khi ghép (~350 KB/khung). Chỉ phần trang web, không dính thanh tab/cửa sổ khác/thông báo Windows.
- Kịch bản: `{ name, url, size, ready, pause, typeDelay, holdStart, holdEnd, steps:[…] }`. Bước: `click` / `hover` / `expect` với `target` = `{text}` (chữ hiển thị đúng nguyên văn, lấy phần tử sâu nhất) | `{contains}` | `{placeholder}` | `{label}` (aria-label/title/tooltip) | `{css}`, `nth`; `type` (gõ từng chữ, `
` = Enter); `key` ("Enter", "ctrl+Home"); `wait`; `goto`. `ready` = phần tử phải có trước khi quay (tính cả chữ mờ gợi ý trong ô nhập; không thấy mà nút của bước đầu tiên đã có và trang không có ô mật khẩu thì vẫn quay — `checkReady`; không thì dừng, chụp `chua-san-sang.png`). Mẫu: `tools/quay/mau/amis-mail-soan-thu.json`.
- An toàn: bấm phần tử theo nhãn/ô, không theo toạ độ; không thấy thì dừng + chụp `loi-buoc-N.png`, không đoán; nút gửi/xác nhận (`SEND_RE`) bị chặn trừ khi bước có `"confirm": true` VÀ chạy với `--cho-gui`; trước khi gõ kiểm ô đang nhận phím đúng là ô vừa bấm (bẫy #53).
- Đầu ra: `video.mp4` + `thao-tac.json` (mỗi bước: mốc giây `t`/`tEnd`, nhãn và hộp toạ độ phần tử, chữ đã gõ, lỗi). Con trỏ mũi tên + vòng bấm vẽ bằng lớp phủ trong trang (`--khong-con-tro` để pipeline tự vẽ từ nhật ký).
- Thử 09/12 trên AMIS Mail thật (tài khoản người dùng, quyền user — không có Mẫu thư/Gửi thư hàng loạt nên bỏ qua): 14 bước soạn thư thử rồi bỏ nháp, video 55 giây đúng thời gian quay.
- Kịch bản thứ hai theo kịch bản Game Bar của TW: `tools/quay/mau/amis-mail-mau-thu-hang-loat.json` (đoạn quay 1 = A1–A6 tạo mẫu thư + B1–B3 gửi hàng loạt tới bước Ghép dữ liệu, 59 bước, 2 phút 40). Bỏ đoạn 2 (Excel) và B5–B7 (cần tệp dữ liệu hộp thư test và TW đồng ý tại chỗ trước nút Xác nhận). Lần chạy tạo THẬT mẫu thư + 5 trường trộn trên tài khoản; quay lại phải xoá trước (trường trộn lưu trên máy chủ, xoá trường thì AMIS xoá luôn chữ ##trường## trong thư đang soạn). Giao diện thực tế: Thiết lập (bánh răng) → Quản lý mẫu thư → "Thêm mẫu thư"; khai báo trường trộn bằng nút + ở khung phải (mới nhất nằm trên); chèn bằng gõ `##` rồi chọn gợi ý; "Lưu" → "Thêm mẫu thư thành công"; Thiết lập → Quản lý gửi thư hàng loạt → "Gửi thư hàng loạt" (3 bước: Soạn nội dung → Ghép dữ liệu → Kiểm tra và xác nhận; ô "Chọn mẫu thư" mặc định "-- Soạn thư mới --"); "Tải tệp mẫu" tải về `.ods` có cột ma_uu_dai, ten_cong_ty, ten_khach_hang, xung_ho, email_1 ở dòng 4.
- Tải tệp trong lúc quay: `Page.setDownloadBehavior` → `<thư mục quay>/tai-ve`, tên tệp + mốc giây ghi vào `thao-tac.json` (`downloads`). Bước `key` có `repeat` (xoá từng chữ). Chặn nút gửi khớp CẢ nhãn ("Gửi", "Xác nhận"…), "Gửi thư hàng loạt" (chỉ mở trình) không bị chặn.
- Quay song song: `--cua-so-moi` (`record({ newWindow })`, `chrome.openWindow`) mở cửa sổ riêng cho mỗi lần quay trong cùng hồ sơ (tab nền không có khung hình nên phải là cửa sổ), đóng khi xong. Thử 09/12 trên i7-12700K: 2 cửa sổ quay cùng lúc + ffmpeg nén video 20 luồng (CPU 60–83%) → cả hai xong đủ bước; khung gốc 28/giây (quay một mình 34/giây), chậm hơn ~2 giây trên 57 giây, hình đúng. Hai lần quay cùng tài khoản phần mềm dùng chung dữ liệu máy chủ (trường trộn, mẫu thư…) — kịch bản đụng cùng dữ liệu không được chạy song song.
- **Chưa làm:** AI tự viết kịch bản thao tác từ kịch bản phim (dò đường bằng CDP rồi ghi JSON), nút/việc trong app + Telegram xác nhận nút gửi, đưa `thao-tac.json` vào storyboard (thay `analyze` dò mốc), quay cửa sổ ngoài trình duyệt (Excel: ffmpeg gdigrab theo tên cửa sổ), che hộp thư thật (dùng tài khoản demo hoặc che thông tin).

## 9b. Phim nguồn "AI quay tự động" — `tools/steps/quay.mjs` (nhánh Beta 09/12)

Người dùng: "code phần luồng pipeline mới từ chỗ tw đưa kịch bản, tên phim, giọng đọc, còn claude quay màn hình, chuyển sang dựng thành phim hoàn chỉnh… thử với phim hdsd trước".
- **Form** (`FilmForm.vue`, cả phim HDSD và phim tính năng mới — "Cách lấy hình"): "Cách lấy bản quay" = TW quay sẵn | AI quay tự động (`film.sourceMode = 'file' | 'auto'`) + "Link phần mềm" (`film.appUrl`, trang bắt đầu quay) + nút "Mở Chrome quay để đăng nhập" (`POST /api/quay/login {url}` → mở Chrome hồ sơ quay trên máy chạy ứng dụng). Phim đã có bản quay: thẻ số bước/câu, thời lượng, lỗi lần trước, ghi chú AI; nút "Quay lại từ đầu" (`DELETE /api/films/:slug/quay` xoá `source/quay/`). Trang phim, mục Nguồn: "AI quay tự động · <link>". `filmDetail().quay` = `quayStep.info()`.
- **Hồ sơ Chrome quay:** `PHIM_QUAY_PROFILE` hoặc `<dataDir>/chrome-quay` (ngoài repo; giữ cookie đăng nhập phần mềm). Máy phát triển: `memtest/data/chrome-quay` là junction tới `D:\phim-hdsd-build\chrome-quay`.
- **`pipeline.make` khi `sourceMode='auto'`:** gom kịch bản (`gatherScripts(slug, [])`) → viết lời đọc nếu chưa có → `assertClean` → `quayStep.quay()` → rồi như cũ (`prepare` = ingest + analyze → giọng ‖ kế hoạch hình → timeline → render).
- **`quay()`:** chưa có `source/quay/kich-ban-thao-tac.json` → `claude -p` vai trò **`quay`** (mặc định Sonnet/medium, có đo hạn mức) với prompt dò đường (`explorePrompt`): đọc `script.json`, thao tác thử bằng `node tools/phim.mjs <mã> quay …`, ghi kịch bản thao tác, mỗi bước minh hoạ câu nào ghi `"line": "sN"`, chạy `quay kiem` tới khi ĐẠT; quy tắc an toàn (không Gửi/Xác nhận, không xoá, không mật khẩu, gặp trang đăng nhập trả "CHƯA ĐĂNG NHẬP"). Xong đóng cửa sổ dò đường. Rồi `validateActions` → `record(sc, { newWindow: true })` trong cửa sổ mới → `source/quay/video.mp4` + `thao-tac.json`; `quay.json` giữ `stamp` (sha1 kịch bản thao tác) để lần dựng sau dùng lại video nếu kịch bản không đổi. Lỗi quay → lỗi 400 kèm gợi ý (đăng nhập lại / xoá kịch bản thao tác để AI dò lại).
- **ingest** (`sourceMode='auto'`): lấy `source/quay/video.mp4` (không đọc ô nguồn), `film.video.auto = true`. **analyze**: thêm vào `frames/index.md` bảng "Nhật ký thao tác khi quay" (`actionLogMd`: giây, thao tác, nhãn + hộp toạ độ nguồn phần tử, câu `line`) cho AI lập kế hoạch hình; stamp phân tích thêm `|quay`.
- **Lệnh dò đường** (`tools/quay/do-duong.mjs`, gọi qua `node tools/phim.mjs <mã> quay <lệnh>` vì luật quyền AI chỉ mở CLI của app): `xem [lọc]` (URL, ô đang nhận phím, hộp thoại, thông báo, ≤220 phần tử bấm/gõ được: thẻ, chữ, placeholder, nhãn, testid, icon, toạ độ), `bam|re|thay|doc <cách tìm>` (`text=`/`contains=`/`placeholder=`/`label=`/`css=` + `nth=`), `go "chữ"`, `phim <phím> [lần]`, `chup [tên]` (ảnh `source/quay/anh-do-duong/`), `dau`, `di <url>`, `kiem`, `dong`. Cửa sổ dò đường giữ qua nhiều lệnh (`cua-so-do-duong.json` lưu targetId). `bam` từ chối nút gửi/xác nhận (`isSendLabel`) và nút xoá/đăng xuất (`isDanger`, khớp cả nhãn). `runStep` (tách từ `record`) dùng chung cho quay và dò đường.
- `validateActions`: url https, `do` hợp lệ, target có cách tìm, không `confirm`, không click nút gửi/xoá, `line` phải có trong `script.json`, phải có ít nhất một bước ghi `line`. `caret` (nếu có) chỉ là `start | end | keep`.
- **Con trỏ gõ trong ô soạn thảo** (bẫy #60): `click` vào phần tử contenteditable → con trỏ về đầu ô (mặc định), `"caret": "end"` về cuối, `"keep"` giữ chỗ bấm. Nhật ký thao tác ghi `caret`.
- **Prompt dò đường theo loại phim:** `explorePrompt` dùng `kindOf(film).role` + `skillsFor(film)` (phim tính năng đọc thêm `skill/TINH-NANG.md`).

## 9c. TW duyệt bản quay của AI + tốc độ thao tác (nhánh Beta 09/12)

TW góp ý: "demo mẫu đang thực hiện không đúng… sau khi quay màn hình xong, sẽ phải để tw xem… thiết lập được tốc độ thao tác khi dựng".
- **Dừng chờ duyệt:** `pipeline.make` (nguồn auto) sau `quayStep.quay()` hỏi `needsReview(slug)` = có `video.mp4`, `quay.json.at`, không lỗi và `approvedAt !== at` (mỗi lần quay lại phải duyệt lại). Có → `status.state = 'review'` + hint, việc kết thúc `done` với `result.review = true` (không chiếm chỗ trong hàng đợi lúc chờ). Telegram: "⏸ Đã quay xong… mời duyệt". Nhãn trạng thái "Chờ duyệt bản quay".
- **Trang phim** (`QuayReview.vue`): video gốc (`GET …/quay/video`) phát với `playbackRate` = tốc độ đang chọn; danh sách bước từ `thao-tac.json` (mốc giây chia theo tốc độ, bấm để tua, bước đang phát tô màu); ghi chú của AI. Chờ duyệt → khung đặt đầu tab Phim, nút "Bản quay đúng: duyệt và dựng phim"; đã duyệt → khung nằm dưới lịch sử bản dựng, nút "Đổi tốc độ và dựng lại" (bật khi chọn tốc độ khác). Luôn có ô góp ý + "Gửi góp ý, AI quay lại".
- **Duyệt** (`quayStep.approve(slug, {speed})`): `SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]`, lưu `film.quaySpeed`, `quay.json` thêm `approvedAt`, `approvedSpeed`, `plannedFor = "<at>|<speed>"`. `replan = có storyboard && plannedFor cũ khác` → máy chủ xếp `replan` (AI lập lại kế hoạch hình vì mốc giây đổi), không thì `make`.
- **Tốc độ khi dựng:** `ingest` (auto) tua đều video bằng ffmpeg `setpts=PTS/<speed>,fps=30` → `source/quay/video-x<speed>.mp4` (làm lại khi bản quay mới hơn), `film.video.speed`. `actionLogMd` chia mốc giây cho tốc độ và ghi chú "đã tua nhanh ×…". Không quay lại, không tốn token; lời đọc không đổi tốc độ.
- **Góp ý quay lại** (`quayStep.redo(slug, note)`): `kich-ban-thao-tac.json` → `kich-ban-thao-tac.cu.json`, góp ý → `gop-y-quay.txt`, xoá `video.mp4`, xoá `stamp/at/approvedAt`; máy chủ xếp `make` → không có kịch bản thao tác nên AI dò đường lại, prompt thêm mục "Lần quay trước TW thấy CHƯA ĐÚNG" (đường dẫn kịch bản cũ + góp ý). Quay xong thì xoá 2 file đó và lại dừng chờ duyệt.
- `info()` thêm `review`, `approved`, `speed`, `speeds`, `redo`, `steps` (i, t, tEnd, do, line, label, text, key, note).

## 10. Dựng nhiều phim cùng lúc — `tools/jobs.mjs` + `tools/capacity.mjs` (nhánh Beta 09/12)

Người dùng: "luồng làm được tối đa 3 phim cùng lúc… căn cứ theo cấu hình đang có của máy (cpu, ram, ổ cứng trống) thì đề xuất… orchestrator điều phối để đảm bảo không bị nghẽn hoặc… xếp hàng chờ dựng".
- **Số phim:** Thiết lập › Máy và hiệu năng › "Số phim dựng cùng lúc" = Tự động | 1 | 2 | 3 (`settings.parallel`). Tự động = `capacity.recommend()`: min(CPU ≥12 luồng → 3, ≥8 → 2; RAM ≥30 GB → 3, ≥15 → 2; ổ dữ liệu trống ≥60 GB → 3, ≥25 → 2), tối thiểu 1, tối đa 3; trang hiện đề xuất + lý do. Máy phát triển (20 luồng, 128 GB, ổ D còn 39 GB) → 2.
- **Hàng đợi:** chạy theo thứ tự bấm; việc dựng/sửa phim (mọi kind trừ `LIGHT`) tối đa `limit()` việc. Đã có phim chạy mà RAM trống < 3 GB hoặc ổ < 8 GB → chưa mở thêm (kiểm lại mỗi 15 giây). `LIGHT` (drive, vimeo, youtube, thumb, sample, claude) chạy ngay, không chiếm chỗ. `EXCLUSIVE` (update, assets) chờ mọi việc xong, việc xếp sau nó không chen lên. Một phim chỉ một việc chạy/chờ. Việc chờ có `waiting` (lý do).
- **Khâu nặng lần lượt** (`lane`): `voice` 1, `render` 1, `quay` 1 — phim tới khâu đó mà phim khác đang dùng thì `waiting = "chờ lượt render (đang dùng: <việc>)"`, ghi "⏳ …" vào nhật ký; lượt trao thẳng cho việc chờ lâu nhất; dừng việc lúc chờ → bỏ lượt. Phần AI (viết lời, dò đường, kế hoạch hình, sửa) chạy song song.
- **Phim AI quay tự động** dừng ở `review` sau khi quay → nhả chỗ cho phim khác; TW duyệt thì phim xếp hàng lại.
- **Giao diện:** dải việc mỗi việc một dòng (tên, bước hoặc lý do chờ màu cam, dòng log cuối, thời gian, Dừng riêng), "n/limit phim", "Chờ: k" (tooltip danh sách + lý do); ngăn kéo nhật ký có tab từng việc. Telegram `/trangthai` liệt kê mọi việc đang chạy.


## 11. Yêu cầu cho AI ngay khi tạo phim — `film.aiNote` (nhánh Beta 22/12)

- Ô "Yêu cầu, góp ý cho AI" ở mục Kịch bản của form (≤ 20 000 ký tự, `films.clean`).
- `feedback.aiNotePrompt(film)` thêm đoạn "Yêu cầu riêng của TW cho phim này (ƯU TIÊN…)" vào lời nhắc: viết kịch bản (`script.mjs`, cả HDSD và tính năng), lập kế hoạch hình và sửa theo góp ý (`plan.context`), AI quay dò đường (`quay.explorePrompt`). Trống thì không thêm gì.
- `feedback.history` thêm mục `state: 'initial'` ("Khi tạo phim") làm mục cũ nhất của lịch sử góp ý; giao diện không đếm mục này vào "Lần N", không có nút "Gửi lại".

## 12. Voice thu sẵn chọn ngay khi tạo phim (nhánh Beta 22/12)

- Mục Giọng đọc của form: "Lời đọc lấy từ" Máy đọc (VieNeu) / Voice thu sẵn (`form.voiceSource`). Chọn file thì gửi sau khi lưu trong `sendFiles` (kind `voice` → `POST /api/films/:slug/voice-upload`).
- Chưa có kịch bản lúc tải lên: `ingestRecording` chỉ lưu `rec.wav` + `split.json` (cuts rỗng). Bước lời đọc (`voiceFromUpload`) thấy danh sách câu khác điểm cắt thì tự `autoSplit` theo kịch bản.
- Form chặn lưu khi chọn Voice thu sẵn mà chưa có file, hoặc chưa có kịch bản TW (dán / tải file / đường dẫn / phim đã có câu / có đường dẫn nguồn quay — file kịch bản có thể nằm chung thư mục với bản quay): lời thu phải khớp câu kịch bản.
- `sendFiles` gửi file voice TRƯỚC video nguồn (nhỏ, hỏng thì báo ngay); file nào tải xong thì bỏ khỏi danh sách chờ. Phim mới đã tạo mà bước tải file lỗi → form chuyển sang chế độ sửa phim đó (`createdSlug`), lưu lại không tạo phim trùng tên.
- Đã dựng trọn một phim thử 22/12 (voice thu sẵn 34 giây + ô yêu cầu AI): 9 câu giữ nguyên lời TW, AI zoom + tô sáng đúng nút được dặn.

## 13. Che thông tin: thêm Tên đơn vị, Tên dữ liệu, Địa chỉ — `tools/mask.mjs` (nhánh Beta 22/12)

- `MASKS` thêm `org` (tên công ty, khách hàng doanh nghiệp, nhà cung cấp, cửa hàng), `dataName` (tên mọi bản ghi người dùng nhập; KHÔNG che menu, nút, tab, tiêu đề cột, tên trường), `address` (chỉ che số nhà + ngõ/ngách/hẻm + tên đường, giữ phường/xã, quận/huyện, tỉnh). `identity` thu hẹp còn tên cá nhân, MST, biển số xe.
- Mặc định: phim tính năng bật hết; phim HDSD tắt `identity` và 3 loại mới.
- Phim cũ (lựa chọn lưu trước khi có loại mới, `isLegacy`): `org`/`address` = `identity` cũ, `dataName` = false. `mask.json` ghi từ nay có `v: 2`; bản cũ đổi qua `legacyKey` (identity cũ = identity + org + address) để không bị nhắc "che lại" sai (bẫy #70).

## 14. Drive chung của đội TW + Google Sheet tổng hợp — `tools/web/drive.mjs`, `tools/web/sheets.mjs` (nhánh Beta 22/12)

- Cả đội dùng CHUNG một tài khoản Google (cùng OAuth client có sẵn) → file do ứng dụng tạo (quyền `drive.file`) máy nào cũng thấy. Tên TW lấy từ form (`film.tw`, bắt buộc trên form, `films.twName` bỏ ký tự cấm), không theo tài khoản.
- Bắt buộc kết nối: chưa kết nối thì form khoá "Lưu và dựng phim" và máy chủ từ chối việc `make` (409; `PHIM_DRIVE_OPTIONAL=1` chỉ để thử trên máy phát triển). Dựng xong `pipeline.make` LUÔN gọi `publishDrive` (bỏ công tắc `publish.drive`).
- Thư mục: `TW Film Agent/<TW>/<Tên phim>/` (`filmFolderNames`, `folderPath` nhớ id theo tài khoản + đường dẫn ở `drive-folders.json`). `ensureFolder` lấy thư mục tạo sớm nhất; vừa tạo mà máy khác đã tạo trước thì chuyển cái mình vào thùng rác. Đổi thư mục/tài khoản thì tạo file mới (không ghi đè file ở thư mục cũ).
- Mã phim `film.uid` (uuid, tạo khi thêm phim; phim cũ được cấp một lần bởi `films.ensureUid`) để phim hai máy trùng slug vẫn tách dòng.
- Sheet "TW Film Agent – Tổng hợp phim" trong thư mục gốc (tìm hoặc tạo như thư mục, `setup` chạy lại được). Locale en_US + múi giờ Asia/Ho_Chi_Minh. 3 tab:
  - **Phim**: Mã phim | Tên phim | Loại phim | Sản phẩm | TW thực hiện | Ngày đăng (lần đầu) | Cập nhật lần cuối | Số lần đăng | Thời lượng | Link Drive | Máy tính | Phiên bản ứng dụng. `upsertFilm` ghi đè theo mã: giữ ngày đăng đầu, tăng số lần đăng. Chữ người dùng gõ đi qua `txt()` (chặn công thức).
  - **Tổng hợp**: công thức đếm số phim mỗi TW hôm nay / tuần này (thứ Hai) / tháng này / năm nay / tổng, theo ngày đăng lần đầu; bảng QUERY pivot theo tháng.
  - **Danh sách TW**: cột A tên, cột B ghi "Từ Sheet danh sách TW" cho tên lấy từ Sheet nguồn (xem dưới); form lấy qua `GET /api/team` (bản nhớ `team.json`, `?cache=1` trả ngay), gõ tên mới thì `noteMember` thêm vào khi lưu phim.
- **Sheet nguồn danh sách TW** (22/12, người dùng đưa link): một Google Sheet do quản lý giữ, chia sẻ "Bất kỳ ai có đường liên kết", một cột tiêu đề "Tên nhân viên TW". Ứng dụng đọc bằng link xuất CSV công khai (`teamSource`, `sourceNames`; quyền `drive.file` không đọc được file người khác tạo), viết hoa chữ đầu mỗi từ, bỏ trùng. `team()` = tên Sheet nguồn (theo thứ tự Sheet) + tên TW tự gõ; chưa kết nối Drive vẫn có danh sách. Đã kết nối thì chép vào tab "Danh sách TW" để bảng Tổng hợp hiện đủ mọi TW (kể cả người 0 phim); tên bị xoá khỏi Sheet nguồn thì tab cũng bỏ, tên tự gõ và ghi chú cột B của quản lý giữ nguyên. Sheet không đọc được → `sourceError`, giữ danh sách đang có.
- Link Sheet nguồn KHÔNG nằm trong repo (repo công khai): máy đóng gói để ở `<thư mục build>/team-sheet.txt` hoặc biến `PHIM_TEAM_SHEET` → bộ cài kèm `config/team-sheet.json` (đã `.gitignore`); máy dev đặt biến `PHIM_TEAM_SHEET`.
- Thư mục/Sheet do ứng dụng tạo mang dấu `appProperties { twFilmAgent: '1' }` và chỉ tìm theo dấu đó: thư mục trùng tên người dùng tạo tay (thấy được khi kết nối có quyền xem Drive, nhưng `drive.file` không ghi vào được) bị bỏ qua.
- Chữ ghi vào Sheet (`txt`) luôn thêm dấu `'` đầu ô để ép kiểu chữ (bẫy #73). Thêm dòng dùng `insertDataOption: OVERWRITE` (ghi vào dòng trống đã định dạng ngày, không thừa hưởng chữ đậm của dòng tiêu đề). Tab bị đổi tên → lỗi `sheets-tab` nói rõ đặt lại tên tab.
- Phim tạo ngoài form (Telegram, dòng lệnh) không có ô TW → `films.create` lấy "TW của máy này".
- Đã thử công thức trên Google Sheets thật 22/12 (file thử, ghi đúng dãy lệnh của `setup` + dòng của `filmRow`): Hôm nay / Tuần này / Tháng này / Năm nay / Tổng và bảng theo tháng đếm đúng, ngày hiện dd/mm/yyyy hh:mm. Sau đó người dùng kết nối tài khoản Google của mình trên máy chủ thử (cổng 5721) và ứng dụng chạy trọn luồng với Google thật: tạo `TW Film Agent/<TW>/<phim>/` + Sheet (đều có dấu `appProperties`, tìm lại được theo dấu), đẩy 2 phim → dòng 2 và 3, đẩy lại phim đầu → vẫn dòng 2 "lần đăng thứ 2" và thư mục vẫn một file mp4, dòng mới không đậm, ngày là số thật định dạng dd/mm/yyyy hh:mm, tab Danh sách TW có 20 tên từ Sheet nguồn, Tổng hợp đếm đúng. CHƯA thử với tài khoản chung của TW (TW tự kết nối sau khi cập nhật rc.6) và chưa thử hai máy cùng lúc trên Google thật.
- `publishDrive` ghi Sheet sau khi đẩy; lỗi ghi `publish.json` `sheet: { ok: false, error }` và nhật ký, lần đẩy sau thử lại. Sheets API chưa bật → `friendly()` báo người quản lý bật "Google Sheets API".
- Thiết lập › Kết nối › Google Drive: "TW của máy này" (`settings.tw`, form thêm phim tự điền), link mở Sheet và thư mục chung.
- Giới hạn: tài khoản chung nên ai cũng sửa được Sheet; chỉ phát hiện qua lịch sử phiên bản của Sheet và cột Máy tính.

## 15. Giọng AMIS OneAI AI Studio — `tools/tts/oneai.mjs` (nhánh Beta 22/12)

- Trang: tạo voice `https://misajsc.amis.vn/oneai/ai-studio/text-to-speech`, tạo video `…/oneai/ai-studio/generate-video`. Ô nhập ≤ 30 000 ký tự, chi phí 0,1 credit / 500 ký tự, nút "Chuyển đổi"; thiết lập giọng Google có Tốc độ, Phong cách.
- Danh sách giọng: `POST /oneai/g1/api/business/v1/text-to-speech/voice-list/all`, body `{}`, header `Content-Type: application/json`, `DeviceName: Web`, `x-culture: vi`, xác thực bằng cookie → `SystemVoices` (giọng OneAI/MISA, `TypeVoice` vd `misa_hn_female_chauanh`), `GoogleVoices` (Gemini TTS, có `Styles`), `CloneVoices` (giọng clone của tài khoản: `Name`, `Status`). `normalizeVoices` chỉ lấy tiếng Việt, gom 3 nhóm `oneai` / `google` / `clone`; bản nhớ `data/oneai/voices.json`.
- Mọi lệnh gọi API chạy trong trang (`callInPage`, fetch cùng nguồn) — ứng dụng không đọc/lưu cookie.
- Chrome hồ sơ RIÊNG cho OneAI `data/chrome-oneai` (`PHIM_ONEAI_PROFILE`), tách khỏi Chrome quay vì Chrome quay đăng nhập tài khoản demo của sản phẩm. `openPage` dùng `waitLogin` (chờ đăng nhập ≤ 15 phút rồi tự về trang tạo voice).
- Phim: `voiceSource: 'oneai'` + `oneaiVoice { id, name, group, type }`. API: `POST /api/oneai/login` (mở cửa sổ), `GET /api/oneai/voices[?fresh=1]`.
- Sinh lời đọc (`voiceFromOneai`, đã thử thật 22/12: giọng Google, 17 ký tự = 0,1 credit):
  1. `POST /oneai/g1/api/business/v1/conversation` `{Title, FeatureType: 10}` → `Data` = mã hội thoại (hiện ở Lịch sử OneAI);
  2. `POST /oneai/g1/api/chat/v1/text-to-speech/convert-single/<mã>` — body theo nhóm (`convertBody`): Google `{VoiceType: TypeVoice, VoiceSource:'google', SpeedLevel:2, StyleName:'Tự nhiên', UseStreaming:true}` → trả thẳng MP3; clone `{VoiceSource:'clone', CloneVoiceId, VoiceType: id}` → MP3 (stream); OneAI `{VoiceType: TypeVoice, VoiceSource:'system'}` → JSON (CHƯA thử thật). Lỗi hết credit: chữ `QuotaExceeded` trong thân trả về;
  3. `GET …/business/v1/message/by-conversation/new/<mã>?maxMessages=3` → câu trả lời bot `MessageContent = "<id>.mp3"`;
  4. `GET /oneai/g1/api/file/v1/files/audio/stream-v2/<id>.mp3?temp=false` → MP3 (đưa về Node bằng base64 qua CDP).
- Kịch bản chia khối ≤ 4 000 ký tự, mỗi câu một dòng (xuống dòng = nghỉ 0,6 giây); nhiều khối thì ghép bằng ffmpeg (chèn 0,6 giây lặng), rồi `ingestRecording` + `voiceFromUpload` cắt theo câu như voice thu sẵn (`voice-upload/`, đánh dấu `oneai.json` = hash giọng + khối). Kịch bản và giọng không đổi → dùng lại, không tốn credit; sửa một câu → chuyển đổi lại cả kịch bản.
- Đã thử thật 22/12 cả 3 nhóm: OneAI (Châu Anh, `system` trả JSON `{"success":true}` rồi lấy file qua message), clone (Chủ tịch, `Status` 1 = sẵn sàng; khác 1 thì form khoá giọng đó), Google (Cố vấn chuyên nghiệp 2). Bước lời đọc trên phim thử `thu-giong-oneai` (9 câu, 520 ký tự): 1 khối và 3 khối (`PHIM_ONEAI_BLOCK=250` để thử ghép) đều cắt đúng 9 câu, tốc độ đều 5–7 giây/100 ký tự; chạy lại khi không đổi thì dùng lại bản cũ.
- Thử trên máy dev: `PHIM_ONEAI_PROFILE=D:\phim-hdsd-build\chrome-oneai` (đã đăng nhập, nằm ngoài repo; preview `beta-wt` đặt sẵn biến này).
- Form: tab như bảng "Chọn giọng đọc" của OneAI (Tất cả · Giọng của tôi · Giọng Google · Giọng OneAI) + nút "Tạo giọng cá nhân trên OneAI". Nghe thử giọng: nút cạnh ô chọn giọng (form và trang phim).
- Bản OneAI nằm ở thư mục RIÊNG `voice-oneai/` của phim (`ONEAI_DIR`; `ingestRecording` / `autoSplit` / `voiceFromUpload` nhận `sub`), không chung `voice-upload/` với voice TW tải lên — trước đó hai nguồn ghi đè file thu, điểm cắt chỉnh tay và dùng nhầm bản của nhau (bẫy #74).
- Bấm Dừng lúc OneAI đang chuyển đổi: thôi chờ ngay (`Promise.race` với tín hiệu dừng), xoá `oneai-tmp`; phần đang chuyển đổi dở OneAI vẫn tính credit.
- `openLogin` khi Chrome OneAI đang chạy: đưa cửa sổ OneAI lên trước (hoặc mở cửa sổ mới nếu đã đóng), toast nói "đang mở sẵn".
- Trang phim (tab Kịch bản và giọng): phim OneAI có lựa chọn thứ ba "Giọng AMIS OneAI" (chỉ hiện khi phim đang dùng); không còn bị coi là "Giọng đọc chưa lưu" rồi bị đổi về VieNeu khi bấm "Lưu tất cả rồi dựng" (bẫy #74).
- Đã dựng trọn một phim bằng giọng OneAI 22/12 (phim thử `thu-giong-oneai`, giọng clone, 9 câu 520 ký tự, 1 lần chuyển đổi).
- CHƯA kiểm: `keepSession` trên máy KHÔNG join domain (thiết lập `session.restore_on_startup` có thể bị Chrome đặt lại; máy dev join domain nên không tái hiện được).

- Nghe thử (2.1.0, thử thật 23/12 cả 3 nhóm): giọng hệ thống và Google có `SourceVoice`, giọng cá nhân có `PreviewFileId`/`AudioFileId`; tải qua `/oneai/g1/api/file/v1/files/audio/5006?fileId=…&isTemp=false&tenantCode=system` (cá nhân: `5003`, không tenantCode). `fetchSample` lưu đệm; danh sách giọng lưu đệm từ bản cũ chưa có `sample` thì tải lại.

### Giữ phiên đăng nhập (Chrome quay và Chrome OneAI)

- Ứng dụng không tự đóng Chrome; hồ sơ nằm trên ổ đĩa nên cookie có hạn giữ qua lần mở sau.
- `chrome.keepSession(profile)` (gọi trong `launch` khi Chrome của hồ sơ chưa chạy) bật `session.restore_on_startup = 1` ("Tiếp tục từ chỗ đã dừng") → cookie "phiên" của AMIS/OneAI cũng còn sau khi đóng Chrome hoặc tắt máy. Phụ: mở lại Chrome sẽ khôi phục các cửa sổ cũ.
- Phiên vẫn hết khi phía AMIS/OneAI tự hết hạn (máy chủ quyết định) hoặc TW đăng xuất / đổi tài khoản demo trong Chrome quay.

## 16. Nhiều nguồn phim — `tools/sources.mjs` (nhánh Beta 2.1.0, 23/12)

- Yêu cầu của TW: một phim vừa AI quay vừa dùng video có sẵn. Form: mỗi nguồn một thẻ (Tải video lên / Đường dẫn trên máy / Link Drive / AI quay), nút "Thêm nguồn phim", đổi thứ tự, xoá. Dùng cho MỌI loại phim.
- Ghép theo đúng thứ tự thẻ (`ingest`). Phim chỉ có AI quay giữ nguyên đường cũ (dùng thẳng bản quay). Video tải lên mà không có thẻ "tải lên" vẫn ghép vào cuối. Nguồn rỗng trong phim nhiều nguồn → báo lỗi ghi số nguồn.
- Phim trộn AI quay + video khác bắt buộc ghi "AI quay phần nào" (form và `/run`), lời dặn đưa vào `explorePrompt`; đổi nội dung đó thì AI dò đường lại. Nhật ký thao tác được cộng `video.autoStart` và quy đổi toạ độ `autoBox`, ghi rõ chỉ của đoạn AI quay.
- Khung hình phim ghép có AI quay: lấy theo video lớn nhất.
- Đã thử thật 23/12: HDSD (video + AI quay) và tính năng (video + thư mục ảnh) đều dựng xong.

## 17. YouTube nhiều kênh + playlist — `tools/web/youtube.mjs` (nhánh Beta 2.1.0, 23/12)

- Yêu cầu: tài khoản của TW quản lý nhiều kênh, mỗi kênh nhiều playlist; form chọn kênh và playlist. Người dùng chốt dùng **API chính thức** (không điều khiển YouTube Studio).
- Mỗi lần kết nối Google cho đúng MỘT kênh (chọn trên màn hình Google) → "Thêm kênh" nhiều lần. Quyền thêm `…/auth/youtube` (playlistItems.insert); kênh kết nối từ 2.0.x thiếu quyền → kết nối lại.
- **Giới hạn:** API không thấy kênh mà tài khoản chỉ được mời (Manager hay Editor qua channel permissions) — https://support.google.com/youtube/answer/9481328. Chỉ kênh tài khoản sở hữu/quản lý kiểu Brand Account. Video từ dự án Google Cloud chưa audit có thể bị khoá Riêng tư.
- Kênh chọn cho phim mà máy chưa kết nối → báo lỗi, không đăng sang kênh khác. Đổi kênh trên form thì bỏ playlist đã chọn. Lỗi thêm playlist chỉ cảnh báo (video đã lên).
- Đã thử 23/12: đọc thật 55 playlist của kênh đã kết nối; đăng + thêm playlist chỉ thử trên máy chủ giả (`tests/youtube.test.mjs`), CHƯA đăng video thật.

## 18. Thời gian làm phim trên Sheet tổng hợp (2.1.0, 23/12)

- Người dùng chốt: chỉ cần biết 1 TW làm 1 phim hết bao lâu — tính **từ lúc đủ dữ liệu và bấm yêu cầu dựng** tới khi render xong, **không tính lúc TW duyệt**; kèm thời gian render. Tab "Phim" thêm cột "Thời gian làm phim (phút)", "Trong đó render (phút)", "Cấu hình máy" (CPU · luồng · RAM · GPU).
- Đo ở `jobs.mjs`: mỗi việc dựng/sửa (`make, replan, voice, fix, render, remask`) tính từ `createdAt` (gồm chờ hàng đợi) tới `markRendered()` (lỗi giữa chừng thì tới lúc việc kết thúc); cộng mọi lần dựng/sửa của phim (`times.json`). Đẩy lên Drive/YouTube, "Sinh kịch bản", khoảng chờ giữa hai việc (TW duyệt bản quay, góp ý) không tính.
- Cột tìm theo TÊN tiêu đề, chưa có thì thêm vào ô tiêu đề trống đầu tiên từ cột M — không đè cột quản lý tự thêm; bản 2.0.x chỉ ghi A:L. Không có số liệu thì giữ ô cũ.

## 19. Phim Sự kiện và Phim PR: dựng theo bảng phân cảnh — `tools/creative/`, `tools/gen/` (nhánh Beta 29/12)

Hai loại phim `su-kien` và `pr` không bám bản quay màn hình mà dựng từ bảng phân cảnh (`KINDS[kind].scenes = true`, hỏi bằng `isScenes(film)`). Hướng dẫn cho AI đạo diễn: `skill/SANG-TAO.md`.

**Các bước của `pipeline.make`:**

1. `creative/materials.mjs` gom tư liệu: ảnh/video tải lên, link Drive/Figma trong form và trong kịch bản, ảnh dán trong ô Excel (`xlsxImages`), link ẩn dưới chữ (`xlsxLinks`). Mỗi tư liệu có mã `tl1`, `tl2`…, ghi ở `source/tu-lieu/index.json`. Link không tải được thì ghi lỗi để TW thấy. File `.zip` (tải lên, đường dẫn hoặc link Drive) được giải nén bằng `tools/unzip.mjs`, từng ảnh/video bên trong thành một tư liệu; zip có mật khẩu hoặc hỏng thì báo lỗi.
2. AI (vai trò `canh`) đọc kịch bản và tư liệu, viết `storyboard.json`: cảnh, cảnh quay, nhân vật chuẩn, phần còn thiếu, câu hỏi cho TW.
3. **Chốt 1 — duyệt bảng phân cảnh.** Phim ở trạng thái `review`. Chưa tốn credit OneAI.
4. Đọc voice và tạo ảnh nhân vật chuẩn, ảnh từng cảnh. AI xem ảnh thật rồi đặt chữ, khung điện thoại, số liệu lên trên.
5. **Chốt 2 — duyệt ảnh từng cảnh** (`gen/duyet/<cảnh>.jpg`, đã có chữ và đồ hoạ).
6. Tạo video từ ảnh đã duyệt. AI (vai trò `soat`) xem khung hình của từng video, làm lại tối đa 2 lần nếu sai.
7. Chia thời gian theo lời, thêm nhạc OneAI, render, chỉnh âm lượng, đăng như phim khác.

**Quy tắc:**

- Chữ, số, logo, màn hình phần mềm KHÔNG do AI tạo ảnh vẽ. Ứng dụng đặt lên trên bằng lớp hình (`remotion/Scenes.tsx`), vì AI vẽ chữ tiếng Việt sai.
- **Giao diện phần mềm phải là giao diện THẬT** (yêu cầu của người dùng 30/12). Khung `phone`/`laptop`/`browser`/`tablet` chỉ chứa ảnh hoặc video tư liệu của TW, phủ ít nhất 90% bề ngang và 50% bề cao; bên trong chỉ thêm được con trỏ, viền khoanh, làm nổi (`focus`) và mảng che `"mask": true`. Chữ, chat, danh sách tự vẽ trong khung bị chặn (`scenes.deviceErrors`). Phần sáng tạo nằm bên ngoài: nhãn chỉ dẫn (`callout`), chữ, khung máy nghiêng (`rx`, `ry`), mảng giao diện cắt ra. Cảnh cần giao diện mà TW chưa đưa ảnh thì AI ghi vào phần còn thiếu, không tự bịa. Cảnh quay khai màn dùng ở `screens`.
- **Mỗi phim một phong cách.** `kinds.STYLES` có 11 phong cách và "AI đề xuất" (mặc định). Khi để AI đề xuất, `director.stylesFor` bỏ phong cách của 3 phim gần nhất; AI ghi lựa chọn ở `storyboard.style.id`, đọc bằng `kinds.styleUsed`.
- Mỗi ảnh/video có khoá = băm của mô tả + nhân vật chuẩn + độ phân giải + lần làm lại. Sửa một cảnh thì chỉ cảnh đó tạo lại; sửa nhân vật chuẩn thì mọi cảnh dùng nhân vật đó tạo lại.
- `film.creative.cap` là trần credit của phim. Trước mỗi lượt tạo, ứng dụng cộng số đã dùng với số sắp dùng; vượt thì dừng với mã `credit-cap`, cảnh đã tạo vẫn giữ.
- Quy định quảng cáo: PR chặn dựng, Sự kiện chỉ nhắc (`KINDS[kind].adRules`). Quét cả chữ trong khung điện thoại, danh sách, tin nhắn.
- Góp ý một cảnh: `director.fix(slug, note, { scene })`. Góp ý cả phim: tab Góp ý cho AI như phim khác.

- Mascot, nhân vật TW đã có ảnh thì không tự vẽ kiểu khác: `refs[].material` (ảnh sạch) hoặc `refs[].from` + `prompt` (nhân vật nằm trong ảnh có chữ, ứng dụng tạo ảnh chuẩn từ ảnh đó).
- Logo trong kho được đưa vào tư liệu khi kịch bản nhắc tên (`logosIn`). Tên chung như "Công việc", "Chat" phải viết kèm "AMIS" mới tính.

**OneAI AI Studio (`gen/oneai-media.mjs`):** gọi API ngay trong trang của Chrome OneAI (cùng phiên đăng nhập với giọng đọc). Ảnh 2K 3 credit, video 1080p 2 credit/giây (3–10 giây, tối đa 6 ảnh mẫu), nhạc 4,2 credit. Video chỉ xong khi có người hỏi tiến độ (bẫy #83). Ảnh chọn 2K nhưng máy chủ OneAI chỉ lưu bản 1344×756 (đã dò mọi đường tải, 29/12); video đúng 1080p. Vì vậy cảnh quan trọng nên dùng video, ảnh chỉ cho cảnh ngắn.

**Figma (`web/figma.mjs`):** TW dán access token ở Thiết lập › Kết nối (quyền "File content: Read"). Link trỏ tới khung thì lấy khung đó; trỏ tới trang/section thì lấy mọi khung con, trái sang phải, tối đa `MAX_FRAMES`.
