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

## 9. Mẫu quyền `Bash(x:*)` của `claude -p` khớp tiền tố theo TỪ

**Triệu chứng:** Lần chạy AI đầu tiên (1/12/2026), AI lập kế hoạch hình báo "Lệnh `node` bị từ chối trong phiên này". Nó không chạy được `check`, `frame`, `stills`, nên đã ghi storyboard mà chưa xem khung hình thật.

**Nguyên nhân gốc rễ:**
- Mẫu cũ là `Bash(node tools/:*)`.
- Dạng `:*` chỉ khớp khi phần tiền tố là trọn một từ, ví dụ `ffmpeg:*` khớp `ffmpeg -i …`.
- `node tools/` + `phim.mjs` không có ranh giới từ nên không khớp.
- Đã thử bằng `claude -p --model haiku`: `Bash(node tools/:*)` bị từ chối; `Bash(node tools/phim.mjs *)` và `Bash(node tools/*)` chạy được.

**Cách xử lý:**
- `tools/ai.mjs` chỉ mở đúng CLI của ứng dụng bằng `Bash(node tools/phim.mjs *)`.
- Bỏ `cat` và `ls`.

**Bài học:** Thêm quyền mới cho `claude -p` thì phải chạy thử thật một lệnh, không suy từ cú pháp.

## 10. AI chép kế hoạch hình của phim khác

**Triệu chứng:** Khi lập kế hoạch hình cho phim Zimbra (AI), AI dùng `ls data/projects/*/storyboard.json` và tìm thấy phim Zimbra làm tay, cùng video nguồn. Nó chép camera, highlight và vùng che từ phim đó. Với video khác hoặc phim mới hoàn toàn, cách này cho toạ độ sai và che sót dữ liệu cá nhân.

**Cách xử lý:**
- `runClaude(..., { film: slug })` thêm `--disallowedTools Read(<phim khác>/**) Edit(<phim khác>/**)` cho mọi phim khác và cho thùng rác (`otherFilmsDeny`).
- Lời nhắc ghi rõ "chỉ dùng dữ liệu của phim này".
- Luật chặn `Read` cũng chặn `Grep` và `Glob`. Đó là lý do bỏ `cat` và `ls` khỏi danh sách Bash được phép.

**Cách viết đường dẫn trong luật quyền** (đã thử trên Windows):
- Đường dẫn trong thư mục ứng dụng: viết `./data/projects/x/**`.
- Đường dẫn ngoài thư mục ứng dụng: viết `//d/duong/dan/**` (ổ đĩa chữ thường, gạch chéo xuôi).
- `//D:/…` và `//D:\…` KHÔNG có tác dụng.
- Hàm `permPath()` xử lý việc này.

## 11. Bấm vùng tải file (`MUpload`) không mở hộp chọn file

**Triệu chứng:** TW báo bấm "Tải file kịch bản" không có phản ứng. Lỗi xảy ra ở mọi ô tải file: video, logo, nhạc, clone giọng.

**Nguyên nhân gốc rễ:**
- `<label @click.prevent="openBrowse">` bọc `<input type="file">`.
- `openBrowse()` gọi `input.click()`. Cú click này nổi bọt lên label, `.prevent` gọi `preventDefault()`, và hộp chọn file bị huỷ.
- Đã đo bằng JS: `defaultPrevented = true` trước khi sửa, `false` sau khi sửa.
- Kiểm thử bằng `setInputFiles` hay `DataTransfer` không phát hiện được lỗi này, vì cả hai bỏ qua bước click.

**Cách xử lý:**
- Thêm `@click.stop` vào input trong `web/src/components/mds/MUpload.vue`.
- Đây là ngoại lệ duy nhất với quy tắc "không sửa file MDS gốc". Bản gốc trong skill MDS (`ui/components/MUpload.vue`) cũng có lỗi này.

**Bài học:** Kiểm thử ô tải file phải kiểm tra cả việc hộp chọn file thật có được mở hay không, không chỉ sự kiện `change`.

## 12. "Nghe thử" giọng phải chờ việc dựng phim

**Triệu chứng:** Bấm Nghe thử giọng nam hoặc giọng khác (trừ Trúc Ly) thì không nghe thấy gì.

**Nguyên nhân gốc rễ:**
- Lúc đó chỉ Trúc Ly có file mẫu.
- Giọng khác phải chờ việc "đọc câu mẫu" xếp cuối hàng đợi, sau việc dựng phim đang chạy (10 phút trở lên).
- Trang chỉ chờ 4,5 phút rồi thôi, không báo gì.

**Cách xử lý:**
- `voices.makePresetSamples` đọc câu mẫu cho mọi giọng còn thiếu trong MỘT lần chạy VieNeu, chỉ nạp model một lần. `tts_lines.py` cho phép mỗi câu mang `voice` riêng.
- Máy chủ tự xếp việc này khi khởi động.
- Bấm Nghe thử thì việc được xếp lên đầu hàng đợi (`front`), và không xếp trùng (`jobs.findActive`).
- Trang báo rõ đang chờ việc gì, và chờ tối đa 30 phút rồi báo lỗi.
- **Bổ sung 01/12 (TW báo vẫn "bấm không có động tĩnh"):** trước đây trang chờ POST xong mới gọi `audio.play()`. Trình duyệt chỉ cho phát âm thanh trong lúc xử lý cú bấm, nên chờ máy chủ xong mới phát thì bị chặn im lặng (`NotAllowedError`), và nút cũng không đổi trạng thái gì. Cách xử lý:
  - 23 giọng có sẵn có file mẫu đóng gói trong repo (`assets/voice-samples/<giọng>.mp3`, tổng khoảng 1,7 MB), sinh bằng `node tools/build-voice-samples.mjs [--force]`.
  - `lib/sample.js` tạo `Audio` và gọi `play()` ngay trong cú bấm. Chỉ khi không có file (404, ra `NotSupportedError`) mới nhờ máy chủ đọc câu mẫu.
  - Nút đổi thành "Đang phát… (bấm để dừng)". Lỗi nào cũng báo bằng toast.

## 13. Ghi `film.json` lỗi EPERM khi thư mục nằm trong Google Drive

**Triệu chứng:** Việc dừng với lỗi `EPERM: operation not permitted, rename '…film.json.tmp' -> '…film.json'`.

**Nguyên nhân gốc rễ:** `D:\MISA-project` được Google Drive đồng bộ. Drive (hoặc trình quét virus) giữ file `film.json` một lúc, nên Windows không cho đổi tên đè lên.

**Cách xử lý:** `lib.writeJSON` thử đổi tên lại tối đa 12 lần (chờ tăng dần) khi gặp EPERM, EBUSY hoặc EACCES. Vẫn không được thì ghi thẳng vào file rồi xoá file `.tmp`.

## 14. Người dùng gõ tên file không có phần đuôi

**Triệu chứng:** Có file kịch bản trong thư mục nhưng ứng dụng báo "Không thấy file kịch bản …".

**Nguyên nhân gốc rễ:** Explorer mặc định ẩn phần đuôi (`.xlsx`, `.mp4`). Người dùng chép tên từ Explorer nên thiếu phần đuôi.

**Cách xử lý:** `ingest.pick` khớp tên theo thứ tự:
1. Đúng tên file đầy đủ.
2. Tên không có phần đuôi. Nếu nhiều file trùng tên thì báo để người dùng ghi thêm phần đuôi.

Mọi lần so khớp đều chuẩn hoá NFC (tiếng Việt gõ kiểu tổ hợp) và không phân biệt hoa thường. Báo lỗi kèm danh sách file đang có (`status.hint`), và trang chi tiết hiện danh sách đó.

## 15. Tải phim từ trình phát video ra tên "file"

**Triệu chứng:** Bấm tải (⋮ › Tải xuống) trên trình phát video của trang chi tiết, hộp Lưu thành… đề xuất tên "file".

**Nguyên nhân gốc rễ:** Trình duyệt lấy tên từ đoạn cuối đường dẫn `/api/films/<mã>/file?p=video` (là "file"), không phải từ tên phim.

**Cách xử lý:** Đường dẫn riêng `/api/films/<mã>/video/<tên phim>.mp4`, kèm `content-disposition` (inline, hoặc attachment khi `?dl=1`) mang tên phim. Tên file render (`render.outName`) cũng đổi thành đúng tên phim.

## 16. Nghe thử: nút báo "Đang phát" nhưng người dùng không nghe tiếng

**Triệu chứng:** Sau khi sửa bẫy #12, nút đã đổi sang "Đang phát", nhưng TW vẫn không nghe thấy gì (Chrome thật).

**Kiểm tra:** Trong trình duyệt của ứng dụng, file mẫu phát đủ 4,15 giây rồi phát sự kiện `ended`; máy chủ trả đúng `audio/mpeg` và Range 206; file mp3 to (−15,8 dB trung bình). Vậy trang phát được, âm thanh bị chặn NGOÀI trang: tab hoặc trang bị tắt tiếng, âm lượng Windows/Chrome, sai thiết bị phát. Trang web không đọc được các trạng thái này.

**Cách xử lý:** Hiện đồng hồ đang phát (thấy rõ đang chạy) + lời nhắc kiểm tra + link mở file mẫu ở tab mới. Thời gian không chạy 6 giây thì báo lỗi kẹt.

## 17. Câu mẫu Nghe thử đánh vần "MISA" thành "mờ i ét a"

**Triệu chứng:** Lời phim đọc "mi xa" đúng, nhưng câu mẫu Nghe thử đọc từng chữ cái.

**Nguyên nhân gốc rễ:** `voices.SAMPLE_TEXT` được đưa thẳng cho VieNeu, không qua `tts/normalize.mjs` như lời phim.

**Cách xử lý:** `voices.sampleSay()` chuẩn hoá câu mẫu bằng cùng từ điển TW (`lexiconOf({})`), dùng cho câu mẫu giọng có sẵn và giọng clone. Đã sinh lại 25 file `assets/voice-samples` (`node tools/build-voice-samples.mjs --force`). Mọi câu đưa vào TTS phải qua `normalize`.

## 18. Claude Code chỉ báo % hạn mức gói một lần mỗi lần gọi

**Triệu chứng:** Muốn biết một bước AI dùng bao nhiêu % hạn mức gói, nhưng trong luồng stream-json chỉ có MỘT sự kiện `rate_limit_event` (ở phản hồi đầu tiên), kể cả khi chạy nhiều lượt công cụ.

**Cách xử lý:** Đo bằng câu Haiku rất ngắn ngay trước và ngay sau bước AI (`ai.planLimits`). Thêm `--no-session-persistence` để câu đo không tạo transcript.

**Lưu ý:** % tính chung cho cả tài khoản (chat claude.ai, phiên Claude Code khác chạy cùng lúc) và chỉ có 2 chữ số thập phân (1%).

## 19. `authStatus` mất tên gói sau khi chạy AI

**Triệu chứng:** Bản ghi hạn mức lưu gói rỗng (`type: ''`).

**Nguyên nhân gốc rễ:** Sau mỗi lần chạy thành công, `runClaude` ghi đè cache đăng nhập bằng `{ installed, loggedIn }` khi cache còn trống, nên `authStatus()` trả bản thiếu `plan`.

**Cách xử lý:** Chỉ cập nhật cache khi đã có bản đọc đầy đủ; chưa có thì để `authStatus()` tự đọc `claude auth status`.

## 20. Đọc nhầm nội dung sheet Excel khi TW đổi thứ tự sheet

**Triệu chứng:** Đặt tên sheet theo số thứ tự file: file `xl/worksheets/sheetN.xml` thứ i được gán tên sheet thứ i trong `workbook.xml`. Khi TW kéo sheet lên đầu hoặc xoá sheet, tên và nội dung lệch nhau, nên chọn sheet "Kịch bản" có thể đưa cho AI nội dung sheet khác.

**Nguyên nhân gốc rễ:** Số trong tên file sheet là thứ tự tạo, không phải thứ tự hiện. Liên kết đúng là `<sheet r:id>` trong `workbook.xml` → `Relationship Id/Target` trong `xl/_rels/workbook.xml.rels`.

**Cách xử lý:** `tools/xlsx.mjs` ghép tên sheet với file qua `workbook.xml.rels`. Có test với file đảo thứ tự sheet.

## 21. "Chỉ sửa giọng" dùng lại hình cũ dù TW đã đổi tuỳ chọn hiển thị

**Triệu chứng:** Đổi nhãn "Dữ liệu mẫu" (hoặc nền phía sau thẻ) trên form rồi sửa lời, phim mới vẫn mang hình cũ.

**Nguyên nhân gốc rễ:** `visualKey` chỉ băm timeline. Tuỳ chọn hiển thị nằm ở `film.options`, không nằm trong timeline, nên khoá hình không đổi và bước "chỉ sửa giọng" ghép tiếng mới vào hình cũ.

**Cách xử lý:** `visualKey(tl, film)` thêm nhãn dữ liệu mẫu, nền phía sau thẻ, kích thước, logo. Có test.

## 22. Lớp phủ trắng mỏng gần như không thấy trên giao diện nền trắng

**Triệu chứng:** Phủ trắng 32% (không nhoè) cho ra hình gần như y hệt không phủ, vì phần lớn giao diện MISA/Gmail vốn nền trắng.

**Cách xử lý:** Mức "nhẹ" dùng 50%, bỏ nhoè: chữ giao diện nhạt đi nhưng vẫn đọc được, thẻ vẫn nổi. Khi so ảnh khung hình, ghép các bản cạnh nhau bằng ffmpeg `hstack` (công cụ xem ảnh có thể giữ bản cũ cùng tên).

## 23. Giải nén trình duyệt render lỗi "tar: Cannot connect to D: resolve failed"

**Triệu chứng:** Cài từ bản clone sạch, bước giải nén `chrome-headless-shell` báo lỗi trên.

**Nguyên nhân gốc rễ:** `tar` trong PATH là tar của Git (GNU), hiểu `D:\...` là `máy:đường-dẫn` ở xa. Chỉ tar.exe của Windows (bsdtar) mới giải nén đúng file .zip với đường dẫn ổ đĩa.

**Cách xử lý:** `platform.mjs` có `TAR` trỏ thẳng `%SystemRoot%\System32\tar.exe`; `doctor.mjs` và `assets.mjs` dùng `TAR`.

## 24. Bấm "Đăng nhập Claude Code" hiện "Windows cannot find 'nhap'" và chữ "{" màu đỏ

**Triệu chứng:** Máy chưa đăng nhập Claude Code. Bấm nút đăng nhập thì Windows báo không tìm thấy 'nhap'; dưới thẻ đăng nhập hiện "{" màu đỏ.

**Nguyên nhân gốc rễ:**
- Node tự bọc dấu ngoặc kép quanh đối số khi gọi `cmd.exe`, nên tiêu đề cửa sổ `"Dang nhap Claude Code"` của lệnh `start` bị tách: `start` coi "nhap" là chương trình cần chạy.
- `claude auth status` khi chưa đăng nhập vẫn in JSON (`{"loggedIn": false, ...}`) nhưng trả mã thoát khác 0. Code cũ lấy dòng đầu stdout làm thông báo lỗi, nên hiện "{".

**Cách xử lý:** `ai.mjs`:
- `openLogin` tự dựng dòng lệnh bằng `loginLine()` và gọi với `windowsVerbatimArguments: true`.
- `authStatus` đọc JSON trước; chỉ báo lỗi khi không đọc được JSON và mã thoát khác 0.

Kiểm tra: chạy `authStatus` với `CLAUDE_CONFIG_DIR` trỏ thư mục rỗng phải ra `loggedIn: false` và không có `error`.

## 25. Cửa sổ cài đặt hiện ô vuông thay cho chữ tiếng Việt ("Ch▯a có ffmpeg", "Th▯ vi▯n npm")

**Triệu chứng:** Cửa sổ lệnh do bộ cài mở (powershell.exe, conhost) mất các chữ ư, ệ, ể, ậ và dấu ✓, nhưng đ, ã, ă vẫn hiện.

**Nguyên nhân gốc rễ:** Không phải lỗi mã hoá: Node ghi Unicode thẳng ra console. Font mặc định của conhost (Lucida Console) không có glyph cho các chữ đó và ký hiệu ✓ ✗ →.

**Cách xử lý:** `setup.ps1` đặt `PHIM_ASCII=1`. `platform.mjs` khi thấy biến này thì bọc `process.stdout/stderr.write` bằng `ascii()`: bỏ dấu, ✓→OK, ✗→X, ⚠→!, →→->, ký tự lạ thành "?". Các lệnh node chạy trong lúc cài (doctor, vieneu-setup, tải kho) in không dấu. Giao diện web và Telegram không bị ảnh hưởng.

## 26. Cài xong ffmpeg bằng winget nhưng doctor vẫn báo "Chưa có ffmpeg"

**Triệu chứng:** Bộ cài chạy trên máy mới: bước "Kiem tra ffmpeg" của setup.ps1 qua, nhưng `doctor.mjs` ngay sau đó báo chưa có ffmpeg và ffprobe.

**Nguyên nhân gốc rễ:** Tiến trình mở từ Explorer/bộ cài mang PATH cũ. winget ghi thư mục bin của Gyan.FFmpeg vào PATH người dùng trong registry, hoặc chỉ tạo link trong `WinGet\Links`. Tiến trình đang chạy không tự nhận thay đổi đó. Máy chủ mở bằng `start.cmd` cũng có thể gặp, làm bước render không tìm thấy ffmpeg.

**Cách xử lý:**
- `platform.mjs` (`fixWinPath`, chạy khi import): thêm vào `process.env.PATH` các thư mục PATH đang lưu trong registry (HKLM và HKCU, mở rộng `%BIẾN%`), `WinGet\Links`, `Program Files\nodejs` và `WinGet\Packages\Gyan.FFmpeg*\*\bin`. Chỉ thêm, không bỏ. Tắt bằng `PHIM_NO_PATH_FIX=1`.
- `which` coi symlink không đọc được đích vẫn là có lệnh.
- `setup.ps1`: `Refresh-Path` ngay từ đầu và thêm hai thư mục winget nói trên.

Kiểm tra: bỏ thư mục ffmpeg khỏi PATH rồi gọi `which('ffmpeg')` vẫn phải ra đường dẫn.

## 27. Dựng phim báo "spawn UNKNOWN", Thiết lập hiện ffmpeg và VieNeu màu đỏ

**Triệu chứng:** Máy cài bằng bộ cài 1.0.0. Bấm Dựng phim thì "Lần dựng gần nhất bị lỗi: spawn UNKNOWN". Thiết lập › Máy và hiệu năng: ffmpeg và VieNeu-TTS đỏ.

**Nguyên nhân gốc rễ:**
- ffmpeg cài bằng winget dạng "portable": khi máy cho tạo symlink (Developer Mode, cửa sổ chạy quyền quản trị), winget đặt link `ffmpeg.exe` trong `%LOCALAPPDATA%\Microsoft\WinGet\Links`. Node không đọc được đích của link (`statSync` lỗi) nên `which('ffmpeg')` ra null (thẻ đỏ). Khi chạy `spawn('ffmpeg')`, Windows tìm thấy link trong PATH nhưng không mở được (ERROR_CANT_ACCESS_FILE), libuv đổi thành mã UNKNOWN. Bước đầu của dựng phim (ffprobe/ffmpeg đọc video) lỗi ngay.
- VieNeu cài từ git + uv + Hugging Face trên máy mới có nhiều chỗ hỏng (mạng, uv, git, tải model).
- Lỗi chỉ ghi "spawn UNKNOWN", không nói chương trình nào.

**Cách xử lý:**
- Bộ cài từ 1.1.0 kèm sẵn `ffmpeg.exe`/`ffprobe.exe` (`{app}\bin`, đứng đầu PATH) và VieNeu mang theo được (Python riêng, thư viện, model). Không còn phụ thuộc winget/uv/Hugging Face cho hai thành phần này.
- `which` không coi link không đọc được đích là có lệnh (bỏ fallback `lstat` của 1.0.1).
- `lib.mjs spawnError()`: lỗi khởi chạy ghi rõ "Không chạy được ffmpeg: …" kèm cách sửa (`run()` và `analyze.mjs` dùng).
- doctor kiểm VieNeu bằng `import vieneu` thật (`works()`), setup đọc thử một câu (`smokeTest()`).

## 28. Bản VieNeu mang theo được: venv trỏ cứng vào Python của máy build

**Triệu chứng:** Chép `.venv` của uv sang máy khác hoặc thư mục khác thì `python.exe` báo "uv trampoline failed to spawn Python child process … (os error 2)", hoặc vẫn import code ở thư mục nguồn cũ. Trên máy build không thấy lỗi vì đường dẫn cũ vẫn còn: chỉ lộ khi đổi tên thư mục cache build rồi chạy bản đã chép.

**Nguyên nhân gốc rễ:** Trên Windows, `.venv\Scripts\python.exe` do uv tạo là "trampoline" ghi cứng đường dẫn tuyệt đối tới Python gốc ngay trong file exe; sửa `home` trong `pyvenv.cfg` không đủ. python-build-standalone không có `venvlauncher.exe` để thay. Ngoài ra `uv sync` mặc định cài chính dự án dạng editable (file `.pth` trỏ về thư mục nguồn).

**Cách xử lý:** Đóng gói dựng Python riêng trong `VieNeu-TTS/.python` (`UV_PYTHON_INSTALL_DIR`, `only-managed`), `uv sync --no-editable`, `UV_LINK_MODE=copy`. `relocate()` (bước đóng gói, doctor và setup gọi) sửa dòng `home` theo thư mục hiện tại và chép `python.exe`, `pythonw.exe`, các `*.dll` của Python riêng (thư mục `cpython-<bản đầy đủ>`) đè lên `.venv\Scripts`, giống `venv --copies`: python.exe thấy `pyvenv.cfg` ở thư mục cha và lấy thư viện chuẩn từ `home`. Kiểm tra: chép bản đóng gói sang chỗ khác, đổi tên thư mục cache build, chạy `import vieneu` và `node tools/vieneu-setup.mjs --test`.

## 29. Cài xong, đọc thử báo "OSError: [Errno 22] Invalid argument: '…\.cache\huggingface\hub\models--pnnbao-ump--VieNeu-TTS-v3-Turbo\snapshots\…\onnx_update\config…'"

**Triệu chứng:** Máy ảo đã thử cài 1.0.0 trước, cài 1.1.0 vào `E:\PhimHDSD`. Doctor báo "Model VieNeu v3 Turbo (C:\Users\…\.cache\huggingface)" màu xanh, nhưng bước đọc thử lỗi Errno 22; model bộ cài chép vào `E:\PhimHDSD\hf-cache` bị bỏ qua.

**Nguyên nhân gốc rễ:** `hfHome()` ưu tiên "chỗ đã có model" (`D:/hf-cache`, `~/.cache/huggingface`) trước `<ứng dụng>/hf-cache`, và "có model" chỉ xét thư mục `snapshots` tồn tại. Cache trên ổ C do lần cài trước để lại bị hỏng: file trong snapshot là link Windows không mở được (Errno 22 tương ứng ERROR_CANT_ACCESS_FILE, cùng họ với bẫy #27). `setBaseDir` cũng bỏ `modelDir` vì tưởng máy đã có model. Lần thử cài 1.1.0 trên máy gốc đặt `HF_HOME` cho bộ cài nên không lộ lỗi.

**Cách xử lý:** `hasModel()` (`config.mjs`) chỉ tính khi mở và đọc được mọi file trong snapshot. `hfHome()` xét `<ứng dụng>/hf-cache` (bộ cài chép sẵn) trước các chỗ khác. `setBaseDir` đặt `modelDir = <gốc>\hf-cache` khi chỗ đó đã có model. `modelReady()` của VieNeu dùng `hasModel()`. Thư mục model đang dùng (kể cả `modelDir` TW tự chọn) có bản hỏng thì `setupVieneu()` (doctor --fix, setup) đổi tên `models--…` thành `models--….hong-<thời điểm>` rồi tải lại; không xoá. Thử bộ cài: KHÔNG đặt `HF_HOME`, kiểm `modelDir` trong `settings.json` trỏ đúng thư mục cài.

## 30. Clone giọng từ file m4a: việc chạy một lúc rồi "biến mất", danh sách giọng không có giọng mới

**Triệu chứng:** Bấm Clone giọng với file `.m4a` (ghi âm điện thoại), thanh việc chạy chạy một lúc rồi mất, không báo lỗi; mục Giọng đã clone không có gì.

**Nguyên nhân gốc rễ:** VieNeu đọc file mẫu bằng libsndfile (`soundfile`), không mở được m4a (mp3 tuỳ bản) → "Format not recognised", việc kết thúc lỗi. Trang chỉ hiện việc đang chạy, không báo việc vừa lỗi, nên người dùng thấy như "biến mất".

**Cách xử lý:** Luôn đổi file mẫu sang wav bằng ffmpeg trước khi đưa VieNeu (`voices.createClone`; luồng bản nháp `tools/voice-sample.mjs` cũng đổi sang wav 44,1 kHz ngay lúc tải lên). `JobBar.vue` báo kết quả khi việc kết thúc (toast) và giữ thanh đỏ cho việc lỗi tới khi người dùng đóng; chỉ báo việc kết thúc SAU khi trang đã mở (cờ `store.job.loaded`), không báo lại việc cũ khi tải trang.

## 31. `node tools/autostart.mjs restart` báo `restarted: true` nhưng ứng dụng tắt hẳn

**Triệu chứng:** Sau khi khởi động lại, http://localhost:4720 không trả lời; tác vụ "Phim HDSD TW" ở trạng thái Ready, kết quả lần chạy cuối là 2; nhật ký chạy nền không có dòng "bật máy" mới.

**Nguyên nhân gốc rễ:** `restart()` gọi `schtasks /end` rồi `schtasks /run` ngay. Tiến trình cũ cần vài giây mới nhả cổng 4720, bản mới gặp `EADDRINUSE` và `process.exit(2)` (thoát trước khi dòng nhật ký kịp ghi ra file).

**Cách xử lý:** `waitPortFree()` (`autostart.mjs`) chờ tối đa 15 giây tới khi không còn tiến trình nghe cổng rồi mới chạy lại tác vụ (hoặc mở bằng file khởi động khi không có tác vụ). Kiểm tra: `restart` xong thấy PID mới nghe cổng 4720 và `/api/health` trả `ok`.

## 32. Tự cập nhật: máy chủ không tự thay file của chính mình, và tiến trình con bị Task Scheduler tắt theo

**Triệu chứng (thiết kế trước, tránh lỗi):** Máy chủ đang chạy thay file của chính nó thì giữa chừng có thể nạp lẫn file cũ/mới; máy chủ chạy bằng tác vụ "Phim HDSD TW" (S4U) tắt để thay file thì mọi tiến trình con nó mở (kể cả trình thay file) chết theo.

**Nguyên nhân gốc rễ:** Task Scheduler gom tiến trình của tác vụ vào một job object; tác vụ kết thúc thì Windows tắt cả cây. `spawn(..., { detached: true })` của Node không thoát được job object (không có `CREATE_BREAKAWAY_FROM_JOB`).

**Cách xử lý:** `updater.apply()` chỉ tải + giải nén + ghi `plan.json`, rồi mở `.cap-nhat/apply.mjs` (bản chép của `tools/apply-update.mjs`, chỉ dùng thư viện có sẵn của Node) bằng WMI `Invoke-CimMethod Win32_Process Create` — tiến trình do WmiPrvSE tạo, nằm ngoài job object; WMI lỗi mới dùng `spawn` tách rời. Biến môi trường cần thiết (PATH, PORT, PHIM_CONFIG_DIR…) truyền qua `plan.env` vì tiến trình WMI không thừa hưởng môi trường của máy chủ. Máy chủ `process.exit(0)` (mã 0: tác vụ không coi là lỗi), trình thay file chờ cổng trống rồi mới thay.

## 33. Tự cập nhật: dọn `.cap-nhat` lỗi EBUSY vì `server.log` đang mở

**Triệu chứng:** Lần cập nhật thứ hai (máy chủ đang chạy là bản do trình thay file mở ở chế độ chạy ẩn) báo lỗi khi dọn thư mục `.cap-nhat`.

**Nguyên nhân gốc rễ:** Máy chủ mở ở chế độ chạy ẩn ghi nhật ký vào `.cap-nhat/server.log` và giữ file mở; Windows không cho xoá file đang mở.

**Cách xử lý:** Khi dọn bỏ qua `tai/` (gói đã tải, dùng lại), `apply.log`, `server.log`; mỗi mục xoá trong try/catch, không xoá được thì ghi nhật ký rồi đi tiếp.

## 34. Gói cập nhật: tên file tiếng Việt hỏng khi nén bằng danh sách file

**Triệu chứng:** `tar.exe -czf x.tar.gz -T list.txt` (hoặc truyền tên file làm tham số) báo "Couldn't visit directory: K? to?n" với logo tên tiếng Việt (`assets/logos/Bảng tính.png`…).

**Nguyên nhân gốc rễ:** tar.exe (bsdtar) của Windows đọc tham số và file danh sách theo bảng mã ANSI, không phải UTF-8.

**Cách xử lý:** Nén cả thư mục (`-C stage/app --exclude ./node_modules .`) — bsdtar tự duyệt thư mục bằng API Unicode và ghi tên UTF-8 vào header pax; giải nén bằng chính tar.exe giữ đúng tên. Danh sách file của bản ghi riêng ra `.app-files.txt` (UTF-8, đọc bằng Node).

## 35. Đổi giọng mặc định làm phim cũ bị đọc lại bằng giọng khác

**Triệu chứng (thiết kế trước):** Phim chọn "Giọng nữ (mặc định)" (`voice: 'nu'`). Đổi giọng nữ mặc định thì lần "Sửa lời/giọng" sau, mọi câu bị sinh lại bằng giọng mới vì mã băm câu (`tts_lines.py`) gồm cả giọng.

**Cách xử lý:** `PUT /api/voices/defaults` gọi `films.pinVoice(gender, giọng cũ)`: phim đang theo giọng mặc định đó, không dùng voice thu sẵn và đã có `voice/manifest.json` được ghi giọng cụ thể cũ. Phim chưa sinh lời theo giọng mới. Giọng đang là mặc định không xoá được (409).

## 37. Sửa cách đọc trong từ điển nhưng "Thử cách đọc" vẫn đọc cách cũ

**Triệu chứng:** TW sửa "Menu" thành "Men nu", "Popup" thành "Póp ắp"; câu thử "Cho tôi 1 menu popup" vẫn ra "me nu póp áp".
**Nguyên nhân:** Từ điển khớp từ PHÂN BIỆT hoa/thường. Từ điển có sẵn có cả `Menu` và `menu`, `Popup` và `popup`; TW chỉ sửa một biến thể (dòng viết hoa) nên câu viết thường vẫn khớp dòng mặc định.
**Cách xử lý:** Trang Từ điển gom các biến thể chỉ khác hoa/thường thành một dòng ("menu · Menu"); sửa một lần thì ghi cho mọi biến thể, viết hoa chữ đầu theo biến thể (`caseLike`); trùng cách đọc mặc định (không phân biệt hoa/thường) thì bỏ khỏi từ điển. Ô thử đọc tính cả dòng đang sửa chưa lưu.

## 38. Bộ cài báo "RAM 15 GB (nên có 16 GB)" trên máy 16 GB

**Triệu chứng:** Máy lắp 16 GB vẫn bị hỏi thiếu RAM.
**Nguyên nhân:** `GlobalMemoryStatusEx.ullTotalPhys` là RAM Windows dùng được (đã trừ phần dành cho phần cứng, card đồ hoạ tích hợp), khoảng 15,2 GB, làm tròn xuống thành 15.
**Cách xử lý:** Đọc RAM lắp đặt bằng `GetPhysicallyInstalledSystemMemory` (KB), dự phòng `GlobalMemoryStatusEx` làm tròn lên. Theo yêu cầu người dùng chỉ so với mức tối thiểu 8 GB, bỏ câu hỏi 16 GB. Inno Pascal: `BOOL and (KB > 0)` báo "Type mismatch", tách thành hai `if` lồng nhau.

## 39. Máy TW: "'claude' is not recognized", ứng dụng báo chưa đăng nhập / chưa cài Claude Code

**Triệu chứng:** Máy cài bằng bộ cài 1.1.1 không có winget: setup dừng ở "Chua co Node.js va may khong co winget", nên bước cài Claude Code (npm -g) không chạy. Mở cmd gõ `claude auth login` báo không có lệnh; trang ứng dụng mãi ở cổng đăng nhập.
**Nguyên nhân gốc rễ:** (1) Claude Code chưa từng được cài. (2) Thêm một lỗi từ 1.0.1: `fixWinPath()` viết khoá registry bằng chuỗi thường `'HKLM\SYSTEM\…'` có dấu \ đơn, JavaScript bỏ hết dấu \ (thành `HKLMSYSTEM…`) nên không bao giờ đọc được PATH trong registry — phần mềm cài sau khi máy chủ đã chạy không được thấy tới khi khởi động lại máy. Nguồn lỗi: sửa file bằng heredoc của Bash làm mất dấu \.
**Cách xử lý:** Khoá registry dùng `String.raw`; thêm `%APPDATA%\npm` và `~\.local\bin` (chỗ npm -g và bộ cài riêng của Anthropic đặt claude). Trang đăng nhập có nút "Cài Claude Code" (`POST /api/auth/install`, việc `claude`): npm đi cùng Node.js đang chạy máy chủ cài vào `runtime/claude` rồi đưa lên đầu PATH, không cần mở lại. npm 11 chặn postinstall mặc định: thêm `--allow-scripts=@anthropic-ai/claude-code` (không có cờ vẫn chạy được nhờ `cli-wrapper.cjs`). Test `tests/platform-path.test.mjs`. Sửa file có dấu \ thì dùng Edit/Write, không dùng heredoc.

## 40. Cài thử bộ cài trên máy phát triển làm app thật đổi thư mục dữ liệu

**Triệu chứng:** Sau khi cài thử im lặng vào thư mục tạm (`/DIR=D:\tmp-phim-120`), app thật cổng 4720 mở ra không thấy phim nào.
**Nguyên nhân:** Bộ cài chạy `setup.ps1 -DataDir {app}`; máy phát triển chưa từng chọn thư mục dữ liệu (dùng mặc định `<repo>/data`) nên setup ghi `dataDir/outputDir/modelDir` trỏ vào thư mục cài thử, vào CHUNG file `~/.config/phim-hdsd-tw/settings.json` với app thật. Máy TW không bị (mỗi máy một bản cài).
**Cách xử lý:** Cài thử thì đặt biến `PHIM_CONFIG_DIR` riêng trước khi chạy bộ cài (setup kế thừa biến), hoặc chép `settings.json` ra trước rồi trả lại sau. Lần 04/12 đã trả lại bằng cách bỏ ba khoá trỏ vào thư mục tạm. Cũng nên chạy bản cài thử với PATH có `System32\WindowsPowerShell\v1.0` (app nay tự thêm thư mục hệ thống vào PATH).

## 41. Máy TW bị hạ về 1.1.1 sau khi đã cài 1.2.0 (bộ cài cũ chạy sau)

**Triệu chứng:** Apps › Installed apps ghi "Phim HDSD TW 1.1.1" (ngày cài là hôm chạy bộ cài cũ); mở shortcut TW Film Agent ra bản 1.1.1; màn hình nền có cả shortcut cũ "Phim HDSD TW". Lệnh `Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{94115128-44C9-498C-9A61-E7A392A68EC9}_is1'` báo `DisplayVersion 1.1.1`, `InstallLocation D:\TWFilmAgent\`.
**Nguyên nhân:** Mọi bộ cài dùng chung AppId, nên bộ cài 1.1.1 (chưa có kiểm tra bản) chạy sau 1.2.0 chép mã cũ đè lên, ghi lại DisplayVersion 1.1.1 và nhớ thư mục cũ (`UsePreviousAppDir`). Dấu hiệu chắc chắn: thư mục mặc định của 1.1.1 là `PhimHDSD`, còn `TWFilmAgent` chỉ có từ 1.2.0, nên máy có `D:\TWFilmAgent` + DisplayVersion 1.1.1 là bị cài đè theo thứ tự 1.2.0 → 1.1.1. Bản 1.1.1 chưa tự cập nhật nên máy không tự lên lại. Windows chỉ ghi số bản mới ở cuối bước chép file (`Saving uninstall information`), nên bộ cài mới hỏng giữa chừng cũng để lại số bản cũ.
**Cách xử lý:** Máy bị hạ: tắt ứng dụng, chạy lại bộ cài mới nhất vào đúng thư mục cũ (dữ liệu, phim, model giữ nguyên); xoá bộ cài 1.1.x/1.2.0 khỏi nơi chia sẻ. Từ 1.2.1 bộ cài có chặn (`installer/chan-cai-de.isi`, `#include` trong `InitializeSetup`): đọc DisplayVersion ở HKCU rồi HKLM, máy có bản mới hơn thì báo rõ bản đang có/bản bộ cài và dừng (cài im lặng thoát mã 1); cài lại cùng bản vẫn được; hạ bản cố ý dùng `/ALLOWDOWNGRADE=1`. Chặn chỉ có tác dụng với bộ cài từ 1.2.1 trở đi. Thử: `installer/thu-chan-cai-de.ps1` (dựng bộ cài thử nhỏ từ `thu-chan-cai-de.iss`, gieo khoá registry giả, chạy `/VERYSILENT /SUPPRESSMSGBOXES`, kiểm mã thoát, xoá khoá).
**Lưu ý khi nâng bản:** Chỉ sửa `version` trong `package.json`, KHÔNG sửa dòng `version` trong `package-lock.json` (băm `lockHash` tính trên cả file; đổi thì mọi máy đang cập nhật phải tải lại gói modules 147 MB). Lock vẫn ghi 1.2.0; `npm ci` không so số bản gốc.

## 42. Dựng phim báo "Compositor quit: memory allocation of 6220800 bytes failed"

**Triệu chứng:** Máy TW (RAM 15,7 GB) dựng phim 2:49 lần đầu được; sửa lớp mờ dưới pop-up rồi bấm Dựng phim thì lỗi ngay, ngăn xếp ở `@remotion/renderer/dist/esm/index.mjs` (`executeCommand`). 6.220.800 byte = một khung 1920×1080×3. Đã tắt Camtasia/Snagit vẫn lỗi.
**Nguyên nhân:** Compositor của Remotion (`remotion.exe`, giải mã `screen.mp4` cho `<OffthreadVideo>`) có bộ đệm khung hình; `offthreadVideoCacheSizeInBytes` mặc định `null` = **nửa RAM trống lúc bắt đầu dựng**, và nó giữ gần như mọi khung đã giải mã. Đo trên máy dev (phim mẫu 151 giây, 4 luồng): compositor tăng đều tới ~17 GB, cam kết bộ nhớ toàn máy +21 GB. Mức trần tính một lần theo RAM trống (Windows tính cả phần đệm đĩa), không theo bộ nhớ ảo còn lại, nên trên máy 16 GB lần đầu có thể lọt, lần sau vượt tuỳ trạng thái máy. Lớp mờ (vẽ trong Chrome) không ăn bộ nhớ compositor; đổi lớp mờ chỉ làm app dựng lại toàn bộ hình. Giữa hai lần dựng bộ nhớ được trả hết (không rò rỉ).
**Cách xử lý (1.2.2):** `tools/steps/render.mjs` đặt `FRAME_CACHE_BYTES = 1 GiB`, truyền `offthreadVideoCacheSizeInBytes` vào mọi `selectComposition`/`renderStill`/`renderMedia`. Đo lại: compositor ≤ 1,06 GB, cam kết +5 GB, thời gian dựng 167–171 giây (không đổi so với 172 giây khi không giới hạn). Thêm lệnh dựng Remotion mới thì nhớ truyền `...MEM`. Bản 1.2.2 đã xác nhận trên máy TW (08/12): phim 169 giây dựng trọn trong 223 giây.

## 43. AI trên máy TW: "Mọi lệnh node đều bị chặn chờ cấp quyền", không chạy được check/frame/stills

**Triệu chứng:** Nhật ký phim ghi `▸ PowerShell` (không phải Bash); AI báo lệnh `node` (kể cả `node --version`) bị chặn, nên dựng storyboard chỉ từ ảnh trích 1280px, không chạy `check`/`frame`/`stills`. Máy phát triển không bị.
**Nguyên nhân:** Claude Code trên Windows chỉ dùng công cụ Bash khi có Git Bash. Bộ cài kèm MinGit (có `usr/bin/sh.exe`, không có `bash.exe`), nên máy TW chỉ có công cụ PowerShell. Luật quyền `Bash(node tools/phim.mjs *)` trong `tools/ai.mjs` không áp dụng cho PowerShell → mọi lệnh "requires approval", ở chế độ `-p` là bị từ chối. Không phải chính sách bảo mật của Windows: PowerShell chạy được trên máy TW (start.cmd, cập nhật, lệnh đo bộ nhớ đều dùng PowerShell). Tự mở khi bật máy bị chặn là do cần quyền quản trị (UAC), chuyện khác.
**Cách xử lý (1.2.3):** thêm luật PowerShell song song từng luật Bash: `PowerShell(node tools/phim.mjs *)`, `PowerShell(node tools\phim.mjs *)`, `PowerShell(ffmpeg *)`, `PowerShell(ffprobe *)`, `PowerShell(mkdir *)`; hai lệnh gọi AI chỉ trả lời chữ chặn thêm `PowerShell`. Đã thử bằng `claude -p … --disallowedTools Bash`: có luật thì `node tools/phim.mjs list` chạy được, `node --version` vẫn bị chặn. Test `tests/ai-permissions.test.mjs` bắt mỗi luật Bash phải có luật PowerShell tương ứng.

## 44. Dựng phim hiện 2 cửa sổ đen "D:\TWFilmAgent\node_modules\…" sau khi tự cập nhật

**Triệu chứng:** Sau khi bấm Cập nhật (1.2.1 → 1.2.2), mỗi lần dựng phim hiện cửa sổ lệnh đen trống mang tên đường dẫn trong `node_modules` (remotion.exe, ffmpeg của Remotion). Tắt cửa sổ là hỏng lần dựng. Mở app bằng shortcut thì không bị.
**Nguyên nhân:** `start.cmd` mở máy chủ bằng `Start-Process -WindowStyle Hidden` (có cửa sổ lệnh ẩn, tiến trình con dùng chung). Sau khi cập nhật, `apply-update.mjs` (khi máy chủ không chạy bằng tác vụ khởi động hay .vbs) mở lại bằng `spawn(..., { detached: true })` → node.exe không có cửa sổ lệnh nào; Remotion mở chương trình console con không đặt `windowsHide`, nên Windows tạo cửa sổ mới cho từng cái.
**Cách xử lý (1.2.3):** `startHiddenWin` trong `apply-update.mjs` mở `cmd /c "node app-server.mjs >> server.log"` qua `Start-Process -WindowStyle Hidden -PassThru` (tham số qua biến môi trường), theo dõi pid của cmd; PowerShell lỗi thì quay về cách cũ. Thử bằng máy chủ giả mở `cmd` có tiêu đề riêng: cách cũ hiện 1 cửa sổ, cách mới 0; PORT, thư mục, nhật ký, `dead()` đúng. Lưu ý: script thay file được chép từ bản ĐANG chạy (`updater.mjs`), nên lần cập nhật 1.2.2 → 1.2.3 vẫn dùng cách cũ; máy đang hiện cửa sổ thì phải KHỞI ĐỘNG LẠI MÁY rồi mở bằng shortcut (bấm shortcut khi máy chủ đang chạy KHÔNG mở lại máy chủ: `start.cmd` thấy cổng 4720 đang nghe thì chỉ mở trình duyệt; app chưa có nút tắt máy chủ). Máy TW 08/12: cập nhật lên 1.2.3 vẫn hiện cửa sổ, đúng như dự kiến.
**Cách xử lý (1.2.4), lớp chính:** không phụ thuộc máy chủ được mở thế nào. `tools/win-hide.mjs` (import ĐẦU TIÊN trong `tools/web/app-server.mjs`) bọc `spawn/spawnSync/execFile/execFileSync/exec/execSync/fork` của `node:child_process` để mặc định `windowsHide: true` rồi `syncBuiltinESMExports()` (binding `import { spawn }` của Remotion cũng đổi theo); lời gọi đặt rõ `windowsHide: false` (cửa sổ `claude auth login`) giữ nguyên; giữ `util.promisify.custom` của execFile/exec. Vì bản cập nhật mở máy chủ bằng code bản MỚI, lên 1.2.4 là hết cửa sổ ngay, không cần khởi động lại máy. Thử Remotion thật trong tiến trình mở kiểu cũ (detached): không bọc → 1 cửa sổ đen, có bọc → 0, ảnh duyệt và phim dựng đủ. Test `tests/win-hide.test.mjs`. Thêm điểm vào máy chủ mới (ngoài app-server/boot-tw) thì cũng import `win-hide.mjs` đầu tiên.

## 45. Thêm loại phim / loại che mới làm phim HDSD cũ bị nhắc "che lại" hoặc render lại cả hình

**Triệu chứng (tránh được khi làm loại phim "Giới thiệu tính năng mới", 12/2026):** thêm khoá che `identity` với mặc định `true` thì mọi phim HDSD đã dựng có `maskKey` khác `mask.json` → trang phim hiện "Lựa chọn che thông tin đã đổi". Thêm `kind` vào `visualKey` cho mọi phim thì phim HDSD cũ mất khoá hình → "chỉ sửa giọng" phải render lại cả phim. Ngược lại, phim tính năng chưa có `mask.json` bị so với mặc định HDSD → nhắc che lại ngay khi vừa tạo.
**Cách xử lý:** mặc định che theo loại phim (`maskDefault(kind)`: HDSD giữ như cũ, `identity` tắt); `maskStale` so phim chưa ghi `mask.json` với mặc định của đúng loại; `visualKey` chỉ thêm loại phim khi khác `hdsd`. Test ở `tests/kinds.test.mjs`. Thêm trường mới vào khoá/mặc định thì giữ giá trị cũ cho phim cũ.

## 46. Bộ kiểm "từ ngữ quảng cáo" bắt nhầm "thống nhất", "ít nhất", "mới nhất"

**Bối cảnh:** quy tắc "không dùng từ tuyệt đối" của phim tính năng hay bị hiểu là chặn mọi "… nhất". Tiếng Việt có nhiều từ ghép với "nhất" không phải so sánh tuyệt đối.
**Cách xử lý:** `tools/ad-rules.mjs` có danh sách cụm rõ ràng (tốt nhất, số 1, duy nhất, 100%…) cộng một luật chung "X nhất" loại trừ thống/hợp/đồng/ít/thứ/duy/mới/gần/sớm/muộn/trễ/đầu/cuối/không/là/thì/và và "nhất định/là/quán/thiết/trí". Regex dùng `\p{L}` với lookbehind (không dùng `\b`, vì `\b` của JS không hiểu chữ có dấu). Ngày giờ ("15/3", "9 giờ") không bị coi là số liệu. **Từ 08/12 bộ kiểm CHẶN dựng phim tính năng** (`tools/ad-gate.mjs`), nên bắt nhầm là TW không dựng được: thêm luật mới phải thử cả câu bình thường trong `tests/kinds.test.mjs`. Luật số liệu bắt mọi "<số>%", "<số> lần" — câu nghiệp vụ như "thuế suất 10%", "bấm 2 lần" cũng bị chặn, TW phải viết lại (chưa có cách khai báo nguồn để bỏ qua).

## 36. Menu ⋯ (MDropdownMenu) bấm mục nào cũng ra hộp "Xoá", mục "Xoá" không hiện

**Triệu chứng:** Trang Giọng đọc bấm "Sửa thông tin giọng" (hay "Đặt làm giọng mặc định") lại mở hộp "Xoá giọng clone?"; menu ⋯ ở danh sách phim, chi tiết phim, menu tài khoản không làm gì; mục "Xoá"/"Xoá phim" không có trong menu, chỉ thấy một đường kẻ.
**Nguyên nhân:** `MDropdownMenu` (bộ MDS) phát `select` với **key của mục (chuỗi)**, không phải cả mục, nên `it.key` luôn `undefined` và rơi vào nhánh `else`. Mục có `divider: true` được vẽ THAY bằng đường kẻ (không phải kẻ trên mục đó) và không chọn được.
**Cách xử lý:** handler nhận `key` (chuỗi). Muốn kẻ phân nhóm thì thêm mục riêng `{ key: 'sep', divider: true }` trước mục cần ngăn. Nhánh xoá phải so đúng `key === 'delete'`, không dùng `else` cho thao tác nguy hiểm. Đã sửa ở App.vue, FilmList.vue, FilmDetail.vue, Voices.vue (12/2026).

## 47. "Đổi giọng rồi dựng lại vẫn ra giọng cũ"

**Triệu chứng:** TW chọn giọng khác ở tab Kịch bản và giọng, bấm Dựng lại; phim vẫn giọng cũ.
**Nguyên nhân:** Không phải máy chủ (hash VieNeu có cả giọng, đổi giọng là sinh lại). Chọn trong ô giọng mà chưa bấm "Đổi giọng" thì chưa lưu gì, Dựng lại dùng giọng đã lưu. Thêm nữa, mỗi lần một việc xong (`jobTick`) trang tải lại và xoá mọi chỗ đang sửa dở.
**Cách xử lý (1.3.0):** mỗi phần một nút Lưu riêng, hộp "Còn thay đổi chưa lưu" trước mọi lệnh dựng, băng "Đã lưu nhưng phim chưa cập nhật" (so `status.renderedWith`), `load()` giữ phần đang sửa dở.

## 48. Lịch sử bản dựng: id trùng, file raw cũ, phim dựng trước khi có lịch sử

- **Id bản = giây hiện tại** (`yyyymmdd-hhmmss`): hai bản trong cùng một giây → `newId()` thêm hậu tố `-2`, `-3` khi file id đó còn; bản đã xoá thì id có thể được dùng lại. Test so theo số bản `n`, không theo id.
- **Dùng lại bản cũ phải bỏ khoá `raw` trong `voice/manifest.json`**: thư mục `voice/raw/` chỉ có file của lần sinh gần nhất; manifest cũ trỏ tới raw cùng hash sẽ làm VieNeu bỏ qua sinh lại và lấy nhầm tiếng của bản khác.
- **Phim cũ (trước 1.3.0) không có `renderedWith`** → `legacyBaseline` dựng mốc từ giọng trong manifest và mốc thời gian. Mốc phải là max(`renderedAt`, mtime `voice/manifest.json`), không chỉ `renderedAt`: dữ liệu chép sang máy khác/thư mục khác có mtime mới hơn `renderedAt` làm báo nhầm "lời thoại đã đổi".
- **Khác nguồn quay thì không trả kế hoạch hình**: storyboard cũ trỏ mốc giây của video cũ. `form.source` (băm đường dẫn, độ dài, parts, replace) phải khớp mới trả script/storyboard/lời đọc.

## 49. File đính kèm góp ý được lấy khỏi nháp lúc xếp việc

`run` với `fix` gọi `attach.take` NGAY khi xếp việc (để việc sau trong hàng đợi không lấy nhầm nháp mới). Việc lỗi hoặc bị dừng thì file nằm ở `dinh-kem/<lần gửi>/`, không về nháp: TW phải tải lại nếu gửi lại góp ý. Telegram `fix` chưa có đính kèm.

## 50. Hai kênh cài song song: dừng máy chủ phải đúng kênh

Bản chính thức và bản Beta cùng chạy `tools/web/app-server.mjs`. Kill-regex cũ (`tools/(web/app-server|boot-tw).mjs`) sẽ tắt luôn máy chủ của kênh kia khi bật/tắt tự khởi động hay cập nhật. Từ 1.3.0-rc.1 `killServer` chỉ dừng tiến trình đang nghe cổng của kênh mình, hoặc tiến trình có ROOT/CONF_DIR của mình trong dòng lệnh; `quan-tri.ps1` nhận `-Task`, `-Port` và lọc theo `$Conf`. Thêm chỗ nào tắt máy chủ thì giữ điều kiện này.

## 51. Đổi cổng của kênh: máy bản cũ tự cập nhật bị trả về bản cũ

**Bối cảnh (đổi cổng Beta 4725 → 5720, 09/12):** tự cập nhật chạy `apply-update.mjs` CỦA BẢN CŨ (chép từ thư mục ứng dụng đang chạy ra `.cap-nhat/apply.mjs`), với `plan.port` = cổng bản cũ đang nghe. Nó chờ `/api/health` của bản mới ở cổng cũ; bản mới chỉ nghe cổng mới thì sau 2 phút coi là hỏng và trả về bản cũ. Trang web đang mở cũng hỏi `/api/health` ở cổng cũ nên chờ mãi.
**Cách xử lý:** bản mới nghe thêm cổng cũ (`ID.legacyPorts` → `config.LEGACY_PORTS` → `tools/web/legacy-port.mjs`): health trả đúng bản mới, trang chuyển 307 sang cổng mới. Đã thử cập nhật giả lập bản rc.1 (tag c14f2cc, cổng 4725) → gói rc.2: lên sau 4 giây, `apply.log` "✓ Bản 1.3.0-rc.2 đã chạy", mở http://localhost:4725 tự sang 5720. Test ở `tests/channel.test.mjs`. Đổi bất kỳ định danh nào mà bản cũ dùng để kiểm bản mới (cổng, đường dẫn health, tên tiến trình) đều phải giữ đường chuyển tiếp như vậy ít nhất một bản.

## 52. Quay bằng CDP screencast: video dài hơn thời gian quay

Chrome chỉ gửi khung khi màn hình đổi (lúc nhanh ~60 khung/giây, lúc đứng yên không gửi). Ghép bằng ffmpeg concat + `duration` từng ảnh: làm tròn lên 1/30 giây → quay 54 giây ra video 81 giây; bỏ làm tròn vẫn ra 58,7 giây (concat kéo ảnh ngắn hơn 1/25 giây). **Cách xử lý:** `pickFrames` lấy mẫu lại đúng `round(thời lượng × 30)` mốc, mỗi mốc dùng khung mới nhất có t ≤ mốc, đưa JPEG qua ống `-f image2pipe -framerate 30`. Mốc khung và mốc thao tác cùng một đồng hồ (`Date.now()` lúc nhận khung), nên `thao-tac.json` khớp video.

## 53. Quay tự động: trang tự dời con trỏ gõ → gõ nhầm ô

AMIS Mail: gõ địa chỉ ở ô Đến rồi bấm sang ô Tiêu đề, trang biến địa chỉ thành thẻ và đưa con trỏ gõ về lại ô Đến → tiêu đề bị gõ vào ô Đến (gặp cả khi AI thao tác tay lẫn khi phát lại kịch bản). Bấm theo toạ độ còn tệ hơn vì thẻ làm dòng Đến dài ra. **Cách xử lý:** kịch bản nhấn Enter chốt địa chỉ trước khi sang ô khác; bộ quay kiểm `document.activeElement` trước mỗi bước gõ — thứ vừa bấm là ô nhập chữ mà ô đang nhận phím khác nó thì dừng (bấm nút thanh công cụ như in đậm thì không kiểm, con trỏ ở lại ô soạn là đúng). Lớp trợ giúp trong trang có số phiên bản (`__quay.v`) để trang đang mở được cài đè bản mới.

## 54. Quay tự động AMIS: chèn trường trộn sai chỗ, gợi ý ## không hiện, Enter chọn nhầm

Ô soạn nội dung (TinyMCE) của AMIS Mail, khi bộ quay điều khiển qua CDP: (1) bấm tên trường ở khung "Trường trộn" bên phải chèn vào ĐẦU dòng và con trỏ gõ nhảy về đó → chữ gõ sau chen sai chỗ (lần quay 1 ra nội dung đảo lộn, mẫu đã lưu phải xoá). (2) gõ `##` bằng `Input.insertText` lúc hiện gợi ý lúc không — AMIS bắt `##` theo sự kiện phím. (3) dòng kết thúc bằng `##trường##`: nhấn phím bất kỳ (Shift+Home, End…) làm gợi ý bật lại, Enter sau đó chọn trường đầu danh sách thay vì xuống dòng. **Cách xử lý:** bộ quay gõ `#` bằng keyDown/keyUp Shift+3 như phím thật; kịch bản chèn trường bằng `##` + bấm `[data-testid="mm_mfp_div_item_<tên>"]` trong ô gợi ý; dòng in đậm thì bấm B TRƯỚC khi gõ, chọn trường cuối dòng rồi Enter ngay, bấm B lần nữa để tắt (không chọn lại dòng). Trình duyệt trong app Claude không hiện gợi ý `##` ở vùng nội dung — dò bằng Chrome quay, không kết luận từ trình duyệt trong app.

## 55. Lệnh CLI dùng CDP thoát im lặng giữa chừng
**Triệu chứng:** `node tools/phim.mjs <mã> quay bam …` bấm xong không in gì, mã thoát 0 (hoặc 13 "unsettled top-level await"); lần sau thấy chữ bị gõ hai lần.
**Nguyên nhân:** trong `try { … return after(…) } finally { cdp.close() }` — `return promise` (không `await`) trong hàm async làm `finally` chạy NGAY, đóng WebSocket khi `after()` còn chờ Chrome; WebSocket của Node không giữ vòng lặp sự kiện nên Node thoát không báo lỗi.
**Cách tránh:** mọi nhánh trong try có finally dọn dẹp phải `return await …`; lệnh CDP chạy ngắn giữ một `setInterval` tới khi xong (`do-duong.mjs` `cli`).

## 56. Góp ý AI: ảnh duyệt nhanh đúng nhưng phim dựng ra vẫn như cũ (AI sửa mã ứng dụng)

**Triệu chứng (TW, 09/12/2026):** góp ý "chuyển Cách 1 và Bước 1 xuống dưới, tách 2 dòng". Ảnh duyệt nhanh hiện đúng (khung trắng viền trái xanh, "Cách 1: …" ở trên, "Bước 1 …" ở dưới), phim bản 3 vẫn để nhãn một hàng ở góc trên trái.
**Nguyên nhân:** nhãn `chip`/`case` vẽ cố định ở góc trên trái trong `remotion/Tutorial.tsx`, storyboard không có trường nào đổi được chỗ/kiểu. AI chạy với `--permission-mode acceptEdits`, thư mục làm việc là thư mục ứng dụng, lời dặn không cấm sửa mã → AI tự sửa `remotion/Tutorial.tsx` trên máy TW (kiểu khung trong ảnh duyệt không có trong mã của nhánh nào). Ảnh duyệt chụp theo bản sửa đó; phần sửa không theo tới phim (mất trước lúc dựng, và bản cập nhật nào cũng ghi đè). Chưa có nhật ký của máy TW nên chưa biết chính xác bước nào làm mất.
**Cách xử lý (1.2.6):**
- Thêm trường storyboard `stepLabel: { pos: "top" | "bottom", stack: bool }` cho cả phim (`timeline.mjs` kiểm + chép sang timeline, `visualKey` có trường này, `TopBar` vẽ: dưới trái ở left 200 né tag dữ liệu mẫu, bottom 150 khi phụ đề in hình, câu có thẻ `lower-third` vẫn để trên; `stack` = một khung hai dòng). SKILL + lời dặn `fix` chỉ AI dùng trường này.
- `ai.appCodeDeny()`: mọi lần gọi `claude -p` chặn `Edit(...)` lên từng mục ở thư mục ứng dụng (trừ mục chứa thư mục dữ liệu) và `<dữ liệu>/.cache/**` (bundle Remotion). Luật `Edit` chặn cả công cụ Write: đã thử thật với Claude Code (haiku) — ghi vào thư mục bị chặn báo "denied", file giữ nguyên.
- SKILL mục 1 và lời dặn `fix`: chỉ sửa file trong thư mục phim; góp ý storyboard không làm được thì nói rõ trong câu trả lời.

## 57. Link Google Drive ở ô nguồn quay / kịch bản luôn bị báo "phải là link Google Drive" (1.0.0–1.2.7)

- Máy Châu (10/12): dán link `https://drive.google.com/file/d/…` vào ô "Đường dẫn thư mục nguồn" → toast "Link nguồn phim phải là link Google Drive.". Nguyên nhân: `films.clean` kiểm bằng `/(^|\.)(drive|docs)\.google\.com\//` trên CẢ chuỗi; trước "drive" là "//" (không phải đầu chuỗi, không phải dấu chấm) nên mọi link Drive đều trượt. Form phía trình duyệt kiểm đúng nên chỉ lộ khi lưu. Test cũ chỉ kiểm link bị từ chối, chưa từng kiểm link Drive được nhận.
- Sửa (1.2.8): `checkDriveLink()` dùng `drive.parseLink` (cùng bộ đọc link với bước tải): nhận link thư mục, file, `open?id=`, Docs/Sheets/Slides; link Drive không trỏ tới thư mục/file (vd. `/drive/my-drive`) báo cách lấy link qua "Chia sẻ › Sao chép đường liên kết". Test `films.test.mjs` có cả link được nhận.
- Bài học: kiểm host bằng `new URL(v).hostname`, không bằng regex trên cả chuỗi; luật kiểm dữ liệu cần test cả nhánh "được nhận".

## 58. VieNeu "DLL load failed while importing onnxruntime_pybind11_state: A dynamic link library (DLL) initialization routine failed"

- Máy Nhung (10/12), lúc sinh giọng. onnxruntime 1.24.4 (trong VieNeu v3.8.6) cần `msvcp140.dll` đời mới. Python của VieNeu chỉ kèm `vcruntime140*.dll`, nên `msvcp140.dll` lấy từ System32; máy có Microsoft Visual C++ Redistributable cũ (vd. 14.29, cài theo phần mềm khác) thì hàm khởi tạo DLL của onnxruntime lỗi. Thiếu hẳn thì lỗi khác ("could not be found").
- Tái hiện trên máy gốc: `os.add_dll_directory(<thư mục có msvcp140 14.29>)` rồi `import onnxruntime` → đúng lỗi trên. Nạp trước bản mới bằng đường dẫn đầy đủ (`ctypes.WinDLL`) thì các lần nạp sau theo tên dùng lại bản đã nạp → `Vieneu()` dựng được.
- Sửa (1.2.8): `tools/py/vcrt.py` nạp `vcruntime140, vcruntime140_1, msvcp140, msvcp140_1, msvcp140_2` từ `tools/py/vcrt/` (không có trong repo, .gitignore); 4 script dùng VieNeu `import vcrt` trước VieNeu (test kiểm thứ tự). `build-installer` chép bộ DLL từ `VC\Redist\MSVC\<bản mới nhất>\x64\Microsoft.VC143.CRT` của Visual Studio Build Tools (bản được phép phân phối kèm app) vào `stage/app/tools/py/vcrt`, không thấy thì dừng. Nằm trong gói app nên máy tự cập nhật cũng nhận. Vẫn lỗi DLL thì `voice.mjs` nhắc cài `https://aka.ms/vs/17/release/vc_redist.x64.exe`.

## 59. Góp ý một chỗ, AI sửa luôn chỗ khác (bản 3 → bản 4 của Tú)

- Tú (10/12) chỉ góp ý màu viền phía trên các khung chữ; bản 4 thẻ "Tìm báo cáo với AVA Kinh doanh" bị viết lại: từ thẻ quy trình có ảnh AVA và dòng "Cách 1/Cách 2" thành thẻ tóm tắt có dấu tích, mất dòng mô tả. Lời dặn "sửa đúng phần được góp ý" không đủ: AI hay viết lại cả đối tượng nó đang sửa.
- Sửa (1.2.8, `tools/fix-scope.mjs`): trước khi AI sửa, `begin()` chụp storyboard/script/film.json vào `<dữ liệu>/.cache/sua-goc/<phim>.json` (AI bị cấm ghi `.cache`). AI chạy `node tools/phim.mjs <phim> diff` để xem chỗ đã đổi (đường dẫn kiểu `storyboard.cards.overview.steps[0].desc`, `storyboard.lines[s12].cam`, `script.lines[s3].text`, `film.pronounce.X`; mảng có `id` so theo id, thêm `(thứ tự)` khi đảo câu), hoàn lại chỗ ngoài góp ý, ghi `paths` cho từng ý trong `gop-y-ket-qua.json`. Sau đó `plan.keepScope` → `enforce()` trả mọi chỗ đổi không nằm dưới `paths` về như bản chụp (câu thêm/xoá/đảo thứ tự không khai báo cũng trả lại). Kết quả các lần góp ý trước nằm sẵn trong bản chụp nên được giữ (yêu cầu của người dùng: lần 1 sửa A, B, C; lần 2 sửa lại A, B thì C giữ nguyên).
- Ngoại lệ an toàn: AI không khai báo `paths` nào → không trả lại (tránh mất phần sửa đúng), chỉ ghi nhật ký; trả lại xong mà `check` lỗi → giữ bản AI. Số chỗ đã giữ nguyên (gom theo câu/thẻ) ghi `kept` trong `gop-y.json`, lịch sử góp ý hiện "Giữ nguyên N chỗ AI định đổi ngoài góp ý".
- Thử thật (memtest, Claude): góp ý đổi màu viền thẻ `zimbra-way` → AI chạy `diff`, khai báo đúng `storyboard.cards.zimbra-way.tone`, thẻ giữ kiểu/tiêu đề/các bước/mô tả.

## 60. Quay tự động: bấm vào giữa ô soạn thư → gõ vào sau chữ ký

**Bối cảnh (TW góp ý phim AMIS Mail, 09/12):** bước `click` placeholder "Nhập nội dung email tại đây" bấm vào TÂM phần tử. Ô nội dung (contenteditable) đã có sẵn chữ ký "-- / BÙI MINH TUẤN / …", tâm ô rơi đúng dòng tên → con trỏ gõ nằm sau "BÙI MINH TUẤN", lời chào dính sau chữ ký. Lúc AI dò đường không thấy vì chỉ đọc "OK: click".
**Cách xử lý:** `runStep` sau khi bấm, nếu ô đang nhận phím là contenteditable thì đặt con trỏ về đầu ô (`__quay.caret`, HELPER v5) — bước ghi `"caret": "end" | "keep"` để đổi. Lệnh dò đường `bam … caret=end`; kết quả `bam` ghi rõ "con trỏ gõ đặt ở ĐẦU ô"; prompt dặn AI `doc`/`chup` ô sau khi gõ để chắc chữ đúng chỗ. Thêm thao tác mới vào ô soạn thảo thì kiểm vị trí con trỏ, đừng tin vào toạ độ bấm.

## 61. Dựng nhiều phim cùng lúc: khâu nặng phải qua `lane()`, đo hạn mức AI bị lẫn

**Bối cảnh (09/12, `tools/jobs.mjs` viết lại):** trước đây hàng đợi chạy MỘT việc mỗi lúc nên VieNeu, Remotion, Chrome quay không bao giờ chạy chồng. Giờ nhiều phim chạy song song:
- Khâu nặng gọi qua `jobs.lane(name, fn, { signal })`: `voice` (VieNeu trong `steps/voice.mjs`, clone, câu mẫu), `render` (`render.video`), `quay` (`record` trong `steps/quay.mjs`). Thêm khâu nặng mới (ffmpeg dài, model mới) thì bọc lane. **Không gọi lồng cùng một lane** (fn bên trong lại xin lane đó) → treo vĩnh viễn. `render.video` là hàm async (kiểm quảng cáo ném lỗi thành promise bị từ chối — test `kinds` cần vậy).
- Lane chỉ có trong máy chủ: lệnh CLI AI chạy (`node tools/phim.mjs … stills`) là tiến trình riêng, không xếp lượt.
- Cửa sổ Chrome quay phải ở trên cùng (`Page.bringToFront`) — cửa sổ bị che có thể bị Chrome bớt vẽ khung; vì vậy lane `quay` = 1.
- `usage` đo % hạn mức gói trước/sau mỗi lần gọi Claude: khi 2 phim chạy AI cùng lúc, phần trăm của lần này lẫn phần của phim kia (token vẫn đúng theo phim).
- Chỗ cũ dùng `jobs.currentJob()` để hỏi "phim có đang chạy không" phải đổi sang `jobs.isRunning(slug)` / `jobs.hasFilm(slug)`; trang web dùng `store.job.running` / `runningOf(slug)` / `filmBusy(slug)`, không dùng `store.job.current`.

## 62. Nút "Cài Claude Code" báo `npm error code EACCES … FetchError: request to https://registry.npmjs.org/… failed, reason:` (máy LTTLAM, 14/12)

- Không phải lỗi quyền ghi file như npm gợi ý. `EACCES` lúc mở kết nối (Windows WSAEACCES 10013) là Windows không cho chương trình đó ra mạng: tường lửa hoặc phần mềm diệt virus (máy MISA có Kaspersky) chặn `<ứng dụng>\runtime\node\node.exe`. "reason:" trống vì Node thử cả IPv4/IPv6 nên lỗi là AggregateError có message rỗng. Cùng máy đó cài được Claude Desktop (chương trình khác, được phép ra mạng). Hệ quả: mọi việc mạng chạy bằng node.exe của ứng dụng trên máy đó cũng hỏng (kiểm cập nhật, Google Drive), nên cần IT cho phép node.exe.
- Sửa (1.2.9, `tools/ai.mjs`): (1) `BIN()` tìm thêm Claude Code đi kèm Claude Desktop khi PATH không có `claude` — bản Store `%LOCALAPPDATA%\Claude-Data\claude_<gói>\claude-code\<bản>\<mã>\claude.exe`, bản cũ `%APPDATA%\Claude\claude-code\<bản>\[<mã>\]claude.exe`, lấy bản mới nhất, đưa thư mục lên đầu PATH (cửa sổ `claude auth login` cũng thấy). Bản đó dùng chung `~\.claude` nên đăng nhập như CLI thường. (2) `installClaude` thử kết nối registry bằng chính Node của ứng dụng trước (`probe`), lỗi thì `explainNet(code)` nói rõ nguyên nhân + cách xử lý (nhờ IT cho phép node.exe, hoặc dùng Claude Desktop); log npm có `FetchError` thì `npmNetCode` lấy mã lỗi mạng (EACCES do ghi file không có `FetchError` nên không bị nhận nhầm). Test `tests/claude-install.test.mjs` (dùng đúng log máy TW).
- Thử: PATH bỏ hết `claude` → `BIN()` ra claude.exe của Claude Desktop 2.1.345, `authStatus` báo đã đăng nhập, `ask()` chạy `claude -p` được. Chưa tái hiện được việc chặn node.exe trên máy này (cần quyền tường lửa).
- **Gặp lại 15/12, cùng máy LTTLAM, lúc đăng nhập:** máy có Claude Code cài riêng (`C:\Users\lttlam\.local\bin\claude.exe`). Cửa sổ `claude auth login` báo "Couldn't log in:" (lý do trống); bấm xác thực thì trình duyệt về `localhost:<cổng>/callback?code=…` nhưng trang báo "Sign-in was canceled or failed" → claude.exe nhận được mã nhưng không đổi được token (bị chặn ra mạng). Lệnh chẩn đoán dùng node của ứng dụng `fetch` tới platform.claude.com / console.anthropic.com / api.anthropic.com → cả ba `EACCES`. Cách xử lý: Kaspersky/IT cho `claude.exe` và `<ứng dụng>\runtime\node\node.exe` ra Internet (nhóm Tin cậy / không hạn chế mạng). Ứng dụng chưa tự chẩn đoán được trường hợp này trong cửa sổ đăng nhập.

## 63. Cài đè bộ cài khi ứng dụng đang chạy: "E:\TWFilmAgent\runtime\node\node.exe — DeleteFile failed; code 5. Access is denied" (máy LTTLAM, 14/12, bộ cài 1.2.9)

- Không phải do quyền hay mạng: máy chủ (node.exe trong `{app}\runtime\node`) đang chạy, Windows không cho xoá/ghi đè file .exe đang chạy (mã 5). Bộ cài để `CloseApplications=no` và trước đây không tắt gì; các bản trước ít gặp vì TW chủ yếu cập nhật trong ứng dụng (không thay node.exe).
- Sửa (1.2.10): `installer/tat-app-dang-chay.isi` — `PrepareToInstall` gọi `StopRunningApp({app})`: PowerShell tìm mọi tiến trình có `ExecutablePath` nằm trong `{app}\` (máy chủ, python VieNeu, ffmpeg, trình duyệt render, claude) và tắt, chờ 2 giây. Chỉ trong thư mục cài, không đụng bản Beta hay Node.js khác. Tác vụ tự chạy khi bật máy (S4U) chạy bằng chính người dùng nên tắt được không cần quyền quản trị.
- Thử: `installer/thu-tat-app.ps1` dựng bộ cài thử nhỏ (`thu-tat-app.iss`, AppId riêng, không ghi khoá gỡ cài đặt) chép node.exe vào `runtime\node`, cài, chạy node.exe đó rồi cài đè: bản không tắt app → mã thoát 5, log "DeleteFile failed; code 5" (đúng lỗi máy TW); bản có tắt → mã 0, node.exe cũ đã tắt.
- Cùng bản: `setup.ps1` bước "Kiem tra Claude Code" thấy Claude Code của Claude Desktop thì bỏ qua npm (trước đó vẫn tải npm và báo EACCES trên máy LTTLAM dù ứng dụng 1.2.9 dùng được Claude Desktop — bẫy #62); không cài được thì hướng dẫn hai cách (Claude Desktop hoặc nhờ IT cho phép node.exe).

## 64. Dựng phim lỗi, nhật ký chỉ có một dòng "✗ ffmpeg thoát với mã 4294967274" (máy NTNANH2, 14/12)

- Ba lỗi chồng nhau khiến không biết lỗi thật:
  1. **Khung "Nhật ký xử lý" hiện thiếu** (`web/src/lib/store.js`): trang đang mở lúc việc chạy thì `from` đã tăng; việc xong → `current` đổi về null, store xoá nhật ký nhưng chỉ giữ phần trả về theo `from` cũ → còn vài dòng cuối. Nhật ký đầy đủ vẫn ghi ở `<dữ liệu>\projects\<phim>\nhat-ky.log`. Sửa: đổi việc thì gọi lại `/api/job?from=0`. Tái hiện trên trình duyệt (cổng 4722, việc chạy ~8 giây khi trang mở): bản cũ còn 3 dòng, bản sửa đủ 19 dòng.
  2. **`mustRun` chỉ báo mã thoát** (`tools/lib.mjs`): ffmpeg in nguyên nhân ra stderr nhưng `onLine` mặc định ghi ra stdout của máy chủ, còn `ffLog` ở bước nhận nguồn chỉ giữ dòng `time=`. Sửa: `mustRun` giữ 3 dòng đầu + 2 dòng cuối (bỏ dòng tiến độ, bỏ địa chỉ `@ 0x…`) đưa vào câu lỗi; `exitText` đổi mã Windows 32 bit về số âm: 4294967274 → "-22, Invalid argument" (tham số sai: filter `volume=NaNdB`, `-ss NaN`, `-map` sai luồng…), 4294967294 → "-2, No such file or directory". Test `tests/must-run.test.mjs`.
  3. **Video nguồn hỏng báo "Unexpected token 'm', "[mov,mp4,m4"... is not valid JSON"** (`steps/ingest.mjs` `streamInfo`): dòng lỗi của ffprobe lẫn vào JSON. Sửa: tách dòng lỗi, không có luồng hình thì báo `Không đọc được video "<tên>" (<lỗi ffprobe>)` kèm cách xử lý.
- Bạn TW cho biết lỗi xảy ra khi **tải video lên** trực tiếp; chuyển sang đường dẫn trên máy thì dựng được. Ứng dụng ghép video tải lên SAU video ở đường dẫn/link (`ingest`: `[...pick(files), ...uploads]`) nhưng tab Đường dẫn/Link không nhắc còn video tải lên → đổi tab là dễ ghép thừa. Sửa (`FilmForm.vue`): tab Đường dẫn/Link hiện dòng cảnh báo "Phim còn N video đã tải lên (…): khi dựng, video tải lên được ghép sau…" (đã thử trên trình duyệt). Đã thử video kích thước lẻ (1365×767): ffmpeg ra mã -542398533 "width not divisible by 2", không phải -22.
- Nguyên nhân gốc trên máy NTNANH2 chưa biết (cần `nhat-ky.log` của phim "Tùy chỉnh theo dõi danh sách lượt chạy"); sau 1.2.11 câu lỗi tự nói tham số nào sai.

## 65. Dựng phim lỗi "ffmpeg thoát với mã -22 … [mjpeg] Non full-range YUV is non-standard … Nothing was written into output file" ở bước Phân tích video (máy TW 15/12, sau 1.2.11; nhiều khả năng cũng là lỗi máy NTNANH2 ở bẫy #64)

- **Câu lỗi đánh lạc hướng**: không phải video có dải màu lạ. Lỗi xảy ra khi trích ảnh (`-ss t … -frames:v 1 x.jpg`) ở mốc **sau khung hình cuối**: không có khung nào tới bộ mã hoá, ffmpeg mở mjpeg bằng thông số mặc định (dải màu chưa rõ) → "Non full-range YUV" → -22. Chạy tay cùng lệnh ở mốc hợp lệ trên máy TW: 214/214 lần đều được.
- **Gốc**: `lib.probe` lấy thời lượng của **cả file** (`format=duration`), tính cả tiếng. File "ChatvớiKH_Final.mp4": file 107,2 s, hình 107,17 s (khung cuối 107,133). `analyze` trích ảnh cuối ở `duration − 0,05` = 107,15 → sau khung cuối. Video xuất từ phần mềm dựng (tiếng dài hơn hình) và H.264 yuv420p 30 fps (ingest dùng thẳng, không chuyển mã) là dễ gặp.
- **Sửa**: `probe` trả thời lượng **luồng hình** (`stream=duration`; mkv/webm không có thì dùng của file); `ingest` lưu thêm `film.video.fps`; `analyze` chặn mọi mốc trích ảnh ≤ `last = duration − 1,5/fps`. Tái hiện trên máy chủ thử (video hình 12 s, tiếng 12,6 s): mã cũ ra đúng câu lỗi, mã mới trích ảnh cuối ở 11,95. Test `tests/probe-duration.test.mjs`.
- Đã thử và bỏ cách "ép mjpeg nhận dải hẹp" (`-strict unofficial`): ffmpeg thoát 0 nhưng **không có ảnh** → che lỗi, mất ảnh.

## 66. Form phim: gõ vào ô logo làm mất logo của sản phẩm đã chọn; tải logo lên làm mất chữ đã gõ; lưu lại form làm mất logo đã tải (máy Ánh, 15/12)

- **Hiểu nhầm giao diện**: bản cũ có 3 chỗ (ô Sản phẩm, ô "Logo sản phẩm" nhận **link ảnh**, vùng tải ảnh). TW tưởng ô thứ 2 là chỗ gõ tên sản phẩm mới: gõ vào đó thì `logoUrl` có chữ → xem trước mất logo kho; tải ảnh lên thì `pickLogo` xoá `logoUrl` → mất chữ vừa gõ.
- **Sửa (1.2.13)**: còn đúng 2 cách: (1) chọn sản phẩm có trong kho logo → tự lấy logo; (2) gõ tên sản phẩm mới ngay ở ô Sản phẩm → vùng "Tải logo «tên» lên" hiện ra. Bỏ ô nhập link (phim cũ còn `logoUrl` thì hiện dòng "Đang lấy logo từ link … [Bỏ link]"). Sản phẩm có trong kho vẫn dùng logo khác được qua nút "Dùng logo khác cho phim này", quay lại bằng "Dùng logo «X» trong kho" (gửi `logoReset: true`).
- **MCombobox `create-on-blur`**: gõ tên mới mà không bấm Enter rồi bấm ra ngoài/Tab thì bản cũ khôi phục giá trị cũ (mất chữ). Bật prop này thì giữ chữ: khớp đúng tên option (không phân biệt hoa thường) thì chọn option, không khớp thì emit `create`. Esc vẫn huỷ.
- **Lỗi server kèm theo**: form luôn gửi `logoUrl: ''`, mà `films.update` cũ coi đó là "bỏ link" → mỗi lần lưu lại phim đều tính lại logo theo sản phẩm → **logo đã tải lên bị mất**. Nay chỉ tính lại khi đổi sang sản phẩm có trong kho, khi thật sự bỏ link (trước đó có link), hoặc khi có `logoReset`. Test trong `tests/films.test.mjs`.

## 67. Toast "Chưa cài được Claude Code (npm thoát với mã 1)…" hiện lại liên tục, chồng nhiều cái dù đã đóng (máy LTTLAM, 15/12)

- **Gốc**: `startJobPolling` (store.js) gán `store.job.last` bằng object MỚI sau mỗi lần thăm dò (1,2 s khi có việc chạy, 3 s khi rảnh). `App.vue` lại `watch(() => store.job.last, …)` rồi toast khi `kind === 'claude' && state === 'error'` → chừng nào việc "Cài Claude Code" lỗi còn là **việc xong gần nhất** thì cứ mỗi lần thăm dò lại toast một lần (thấy rõ khi đang chạy việc khác, ví dụ đang tải bản cập nhật). Tự hết khi có việc khác xong sau nó.
- **Sửa (1.2.14)**: `jobFinished(fn)` trong `App.vue` chỉ chạy khi khoá `id:state` của việc xong gần nhất đổi, và bỏ qua lần đọc đầu khi mở trang. Dùng cho cả toast cài Claude lẫn theo dõi việc cập nhật. Tái hiện trên máy chủ thử (chèn việc claude lỗi vào `jobs.json`): bản cũ 6 toast/12 s, bản sửa 0; việc cài mới lỗi vẫn toast đúng 1 lần (kiểm bằng Vue `watch` + `nextTick`).
- **Quy tắc**: không `watch` thẳng `store.job.last`/`store.job.current` để làm việc có tác dụng phụ (toast, gọi API); watch theo id/trạng thái.

## 68. Đang khai báo/sửa phim, bấm nhầm mục khác (thanh bên, nút quay lại, Back trình duyệt) là mất hết phần chưa lưu (người dùng góp ý 15/12)

- **Sửa (1.2.14)**: `App.vue` `onHash` hỏi `store.leaveGuard(next)` trước khi đổi trang; trả true thì `history.replaceState` đưa địa chỉ về `e.oldURL` (không phát `hashchange`) và giữ trang. `FilmForm` đặt guard: so ảnh chụp `JSON.stringify([payload(), resetLogo])` với lúc vừa mở/vừa lưu (`markClean` sau 2 `nextTick` để các watch nạp xong) + file chờ tải lên + lời thoại sinh từ help đang sửa → hộp thoại **Ở lại / Không lưu / Lưu** (Lưu xong đi tiếp tới chỗ đã bấm; thiếu tên phim thì ở lại, ô lỗi tô đỏ). Đóng/tải lại tab: `beforeunload` hỏi của trình duyệt.
- **Bẫy khi làm**: `hashchange` tới **sau** `finally { saving = '' }` của `save()` → guard tưởng còn dở, chặn chính lần chuyển trang sau khi lưu (cả nút Lưu thường). Phải bật cờ `leaving = true` ngay trước `location.hash = …`.
- Thử (cổng 4722): mở form không sửa rồi chuyển mục → đi thẳng; phim mới gõ tên rồi bấm "Giọng đọc" → hỏi, Ở lại giữ nguyên chữ; Hủy → hỏi, Không lưu → về danh sách; sửa phim rồi Back → hỏi, Lưu → lưu và sang trang chi tiết; nút Lưu thường vẫn sang chi tiết; phim mới thiếu tên bấm Lưu trong hộp thoại → ở lại, báo "Nhập tên phim".
- Trang khác có phần sửa dở (FilmDetail: câu thoại, góp ý…) chưa dùng guard; muốn thêm thì đặt `store.leaveGuard` giống FilmForm.

## 69. AI quay: bấm Dựng phim khi Chrome quay chưa đăng nhập → "chưa kịp đăng nhập đã báo hết hạn" (máy Châu, head of TW, 16/12, Beta rc.4)
- Hiện tượng: phim "Hướng dẫn nhận lời mời và xác nhận tham gia lịch" (AMIS Lịch, AI quay tự động). Bấm Dựng phim → ứng dụng mở cửa sổ Chrome hồ sơ riêng (`data/chrome-quay`, TW tưởng là "một hồ sơ Chrome mới") ở trang `…/login/?ReturnUrl=…/calendar/`; AI (vai "quay") thấy trang đăng nhập, trả "CHƯA ĐĂNG NHẬP" ngay → lỗi "Phần mềm trong Chrome quay chưa đăng nhập (hoặc đã hết phiên)". TW không có lúc nào để đăng nhập.
- Nguyên nhân: luồng giả định TW đã bấm "Mở Chrome quay để đăng nhập" trước. Hồ sơ Chrome quay là hồ sơ riêng nên cookie của Chrome thường ngày không dùng được; máy mới/hồ sơ mới luôn chưa đăng nhập.
- Sửa: `tools/steps/quay.mjs` gọi `waitLogin` (`tools/quay/do-duong.mjs`) TRƯỚC khi gọi AI: mở cửa sổ dò đường (cùng `cua-so-do-duong.json` AI dùng lại, KHÔNG ép khung 1920×1080 để TW đăng nhập dễ), đưa lên trước, đọc `location.href` + ô mật khẩu đang hiện. Trang đăng nhập (`isLoginPage`: đường dẫn login/sign-in/dang-nhap/auth/sso/oauth, hoặc có ô mật khẩu) → bước việc đổi thành "Chờ TW đăng nhập phần mềm trong Chrome quay", nhật ký ghi rõ là hồ sơ riêng, chờ tối đa 15 phút (`PHIM_QUAY_LOGIN_MIN`). Đăng nhập xong (2 lần đọc liên tiếp không còn trang đăng nhập, trang đã tải xong) → về lại trang bắt đầu (`film.appUrl`) rồi mới cho AI dò đường. Quá giờ → lỗi kèm cách xử lý như cũ. Bấm Dừng trong lúc chờ → dừng ngay. TW lỡ đóng cửa sổ → mở lại.
- Bẫy con: lần đọc đầu rơi vào lúc cửa sổ còn `about:blank` → đừng kết luận/báo; chỉ báo chờ khi trang đã tải xong mà là trang đăng nhập (hoặc quá 20 s vẫn chưa tải được).
- Test: `tests/quay-login.test.mjs`. Thử thật bằng Chrome hồ sơ tạm + trang đăng nhập giả (tự đăng nhập sau 5 s): lần 1 chờ ~11 s rồi chạy tiếp, cửa sổ về `/calendar/`; lần 2 (cookie còn) đi thẳng sau 1,4 s.
- Số bẫy: beta dùng #69; main tiếp từ #70.

## 70. Đổi nghĩa một loại che làm phim cũ bị nhắc "che lại" sai (Beta 22/12)

**Bối cảnh:** tách `identity` ("tên khách hàng, MST, địa chỉ, biển số") thành `identity` + `org` + `address` + thêm `dataName`.

**Bẫy:** `maskStale` so dấu che lúc AI lập kế hoạch (`mask.json` `key`) với lựa chọn hiện tại. Phim cũ không có khoá mới → nếu lấy mặc định mới thì phim tính năng cũ có thêm `dataName` và mọi phim cũ bị báo "vùng che không theo lựa chọn hiện tại"; phim chưa ghi `mask.json` cũng so với mặc định MỚI thay vì mặc định lúc lập.

**Cách xử lý:** `cleanMask` nhận ra lựa chọn cũ (`isLegacy`: không có khoá mới nào) → `org`/`address` theo `identity` cũ, `dataName` false; `maskOf` coi phim chưa có `options.mask` là cũ. `mask.json` mới ghi `v: 2`; bản không có `v` đổi qua `legacyKey`. Phim chưa có `mask.json` so với mặc định cũ nếu film.json còn dạng cũ. Form sửa phim nạp `maskOf(f)` (không trộn mặc định mới). Test `tests/mask.test.mjs`, `tests/kinds.test.mjs`.

**Bài học:** đổi nghĩa một lựa chọn đã lưu thì phải có đường đổi dữ liệu cũ cho cả lựa chọn lẫn dấu đã ghi, và chạy cả bộ test cũ trước khi commit.

## 71. Google Sheet: ngày đọc lại rồi ghi lại bị thành chữ; công thức phụ thuộc locale (Beta 22/12)

**Bẫy:** đọc dòng cũ bằng giá trị đã định dạng ("22/12/2026 10:00" theo locale vi) rồi ghi lại với `USER_ENTERED` ở locale khác → thành chữ hoặc sai ngày/tháng; công thức gửi qua API theo cú pháp locale của Sheet (dấu phân cách tham số).

**Cách xử lý:** `setup` đặt locale `en_US` + múi giờ `Asia/Ho_Chi_Minh`; đọc tab Phim bằng `UNFORMATTED_VALUE` + `SERIAL_NUMBER` (ngày đầu ghi lại đúng số serial); ngày mới ghi dạng `yyyy-mm-dd hh:mm:ss`; cột ngày định dạng `dd/mm/yyyy hh:mm`. Thời lượng ghi `'m:ss` (không để Sheet hiểu thành giờ), chữ người dùng qua `txt()`.

## 72. `watch` đọc một `const` khai báo phía dưới trong `<script setup>` (Beta 22/12, rà mã trước rc.6)

- Hiện tượng: `watch(() => [form.voiceSource, pendingVoice.value], …)` đứng trên dòng `const pendingVoice = ref(null)`. Getter của `watch` chạy ngay khi tạo → "Cannot access … before initialization". Bản build production chỉ ghi `console.error` (form vẫn hiện, watcher hỏng một nửa) nên thử tay không thấy; chạy `dev:web` thì form không hiện.
- Cách tránh: khai báo `ref` trước mọi `watch`/`computed` chạy ngay dùng nó. Sau khi sửa form, mở trang và xem `console` có lỗi không (kể cả khi giao diện trông bình thường).

## 73. Google Sheet (USER_ENTERED) tự đổi chữ thành ngày/số (Beta 22/12, thử Google thật)

- Hiện tượng: tên máy "MAY-1" ghi vào Sheet thành ngày 1 tháng 5; tên phim "12/2026" thành ngày. Bộ lọc cũ chỉ chặn chữ bắt đầu bằng `= + - @` hoặc toàn số.
- Cách tránh: mọi ô chữ do người dùng/máy đặt đi qua `sheets.txt()` (luôn thêm `'` đầu ô). Ô ngày giờ thì KHÔNG qua `txt` để công thức đếm được. Máy chủ Google giả lập trong test bỏ dấu `'` và ghi lại ô nào được ép chữ, giống Google.

## 74. Thêm giá trị thứ ba cho một lựa chọn vốn có hai giá trị (voiceSource thêm `oneai`) (Beta 22/12, rà mã trước rc.6)

- Hiện tượng 1: trang phim còn chỗ viết kiểu hai giá trị (`=== 'upload' ? 'upload' : 'vieneu'`) → phim OneAI luôn bị coi là "Giọng đọc chưa lưu", bấm "Lưu tất cả rồi dựng" là bị đổi về VieNeu.
- Hiện tượng 2: lời đọc OneAI dùng chung thư mục `voice-upload/` với voice TW tải lên → ghi đè file thu + điểm cắt chỉnh tay, và dùng nhầm bản của nhau khi đổi qua lại.
- Cách tránh: khi thêm giá trị mới cho `voiceSource` (hay lựa chọn tương tự), grep mọi chỗ so sánh giá trị cũ ở CẢ web và tools; mỗi nguồn một thư mục dữ liệu riêng. Số bẫy: beta dùng #70–#74; main tiếp từ #75.

## 75. AI quay: đã đăng nhập vẫn báo "Trang chưa sẵn sàng (chưa đăng nhập?)"; nút mở Chrome quay không hiện cửa sổ (máy TW, 23/12, bản 2.0.0)

- Hiện tượng 1: phim "Hướng dẫn tạo video trên OneAI" dừng trước khi quay: `không thấy contains="Hỏi tôi bất cứ điều gì"`, trong khi ảnh `chua-san-sang.png` là trang chat đã đăng nhập.
- Gốc: chữ đó là **placeholder** của ô chat, `contains`/`text` chỉ đọc `innerText`. `ready` do AI viết và không được thử lần nào (`quay kiem` chỉ kiểm dạng JSON).
- Hiện tượng 2: bấm "Mở Chrome quay để đăng nhập" không thấy gì. `launch()` thấy Chrome hồ sơ đó đang chạy thì trả về ngay, không mở hay đưa cửa sổ lên (giọng OneAI đã xử lý riêng từ 22/12, Chrome quay thì chưa).
- Sửa (2.0.1): `checkReady` (`tools/quay/quay.mjs`) tính cả `placeholder`/`data-placeholder`; vẫn không thấy mà phần tử của bước đầu tiên đã có (và không có ô mật khẩu) thì quay tiếp, ghi cảnh báo. `showWindow` (`tools/quay/chrome.mjs`): dùng tab cùng máy chủ hoặc mở cửa sổ mới, thu nhỏ rồi mở lại (Windows không cho tiến trình nền giành tiêu điểm).
- Bài học: điều kiện do AI tự viết mà máy chưa thử thì phải có đường lui; `launch()` dùng lại Chrome đang chạy nên nút nào "mở cửa sổ cho người dùng" phải tự đưa cửa sổ lên. Số bẫy: main tiếp từ #76; beta đã dùng tới #74.

## 76. Đóng bộ cài từ worktree: thiếu kho logo, hoặc gói thừa một bản model giọng đọc (đóng gói 2.1.0, 23/12)

- Hiện tượng: bộ cài lệch dung lượng so bản trước (954 MB rồi 770 MB, đúng ra ~817 MB). Lệnh đóng gói vẫn thoát 0.
- Gốc 1 (to ra): `<PHIM_BUILD_DIR>/cache/hf` có 2 snapshot VieNeu v3 Turbo (bản mới tải về giữa hai lần đóng), bộ cài gói cả hai. Chuyển snapshot mới ra `model-moi-chua-dung/`, ghi `refs/main` về bản đang dùng.
- Gốc 2 (nhỏ đi): worktree không có `data/assets` nên chỉ in "Máy này chưa tải kho logo/intro/outro: bộ cài sẽ tải khi cài". Đặt `PHIM_DATA_DIR` trỏ `data` của repo chính khi đóng gói.
- Cách tránh: sau khi đóng, so dung lượng với bản trước và tìm dòng "Kho logo/intro/outro:" trong nhật ký trước khi phát hành.

## 77. Video quay có chiều lẻ → "[libx264] width not divisible by 2", mã -542398533 (máy TW 23/12, bản 2.0.1 và 2.1.0)

- Hiện tượng: dựng phim dừng ở "Chuyển video về H.264 30 fps". Nguồn là `.webm` (vp8) quay cửa sổ trình duyệt, 1861×930.
- Gốc: H.264 yuv420p chỉ nhận chiều chẵn. Đường ghép nhiều video (`join`) đã làm tròn chẵn, đường một video (`single`) thì chưa.
- Sửa (2.1.1): thêm `crop=trunc(iw/2)*2:trunc(ih/2)*2` sau `fps=30`. Test `tests/ingest.test.mjs`.

## 78. AI quay báo phần mềm "không có mục đó" trong khi danh sách sổ xuống có (máy TW 23/12, bản 2.0.1)

- Hiện tượng: ghi chú quay "danh sách không có mục Xe ô tô, xe mô tô", video quay lại cho thấy mục đó hiện ngay dưới ô.
- Gốc (tái hiện trên trang mẫu, chưa xem được DOM của AMIS): `quay xem` chỉ liệt kê nút/ô (thẻ, role, placeholder, con trỏ tay) và dừng ở 220 phần tử. Mục sổ xuống không có role/con trỏ tay, lại gắn cuối trang → AI không thấy, `xem <lọc>` cũng không ra.
- Sửa (2.1.1, `tools/quay/do-duong.mjs`): trước mỗi thao tác nhớ những gì đang hiện (`MOC`); `xem` và kết quả mỗi thao tác có phần "Mới hiện ra"; lọc theo chữ tìm cả chữ thường; không dừng quét ở 220. Lời dặn AI: phải `chup` rồi nhìn trước khi kết luận không có.
- Lưu ý khi hỗ trợ: AI quay dùng Chrome riêng, đăng nhập riêng → có thể đang mở **công ty/dữ liệu khác** với lúc TW tự quay (máy Hoa mở dữ liệu toàn thuốc khi làm phim bán xe). Số bẫy main tiếp từ #79.

## 79. "fetch failed" khi kiểm bản mới và kết nối Google, trong khi trình duyệt vẫn vào mạng (máy TW 23/12) — CHƯA RÕ GỐC

- Hiện tượng: Thiết lập báo "fetch failed" (kiểm bản mới) và "Google Drive: fetch failed", tab Kết nối quay mãi. Máy vừa tự cập nhật 2.0.0 → 2.1.0. Một máy TW khác sau khi lên 2.0.0 không tải được Sheet danh sách TW, node chạy từ PowerShell vẫn vào được Google.
- Cách chữa đã dùng được (ở máy lên 2.0.0): tắt tiến trình nghe cổng 4720 rồi chạy lại `start.cmd`. Máy lên 2.1.0 chưa có kết quả.
- Việc nên làm: ghi `error.cause.code` vào thông báo và nhật ký (hiện chỉ có "fetch failed" nên không chẩn đoán được). Số bẫy main tiếp từ #80.
- Từ 2.1.2: `tools/net.mjs` bọc `fetch` trong `main()` của máy chủ → thông báo và nhật ký có máy chủ đích + mã lỗi (`ENOTFOUND`, `ETIMEDOUT`, `SELF_SIGNED_CERT_IN_CHAIN`…). Khi TW gửi ảnh lỗi mạng, đọc mã này trước. Timeout của `AbortSignal` và lỗi đứt giữa chừng khi tải không đi qua lớp này.

## 80. tar.exe mới của Windows bỏ qua file tên tiếng Việt khi giải nén gói tự cập nhật

**Triệu chứng:** bấm Cập nhật thì báo "Giải nén TWFilmAgent-app-….tar.gz lỗi: tar.exe: Archive entry has empty or unreadable filename ... skipping". Gặp ở máy TW có Windows build 26300, `tar.exe` = bsdtar/libarchive 3.8.9, khi cập nhật 2.0.x → 2.1.x. Máy build (3.8.1) giải nén bình thường.

**Nguyên nhân (suy ra, chưa tái hiện ở máy phát triển):** từ libarchive 3.8.6, bsdtar trên Windows bỏ qua tên UTF-8 không biểu diễn được trong bảng mã ANSI (github.com/libarchive/libarchive/issues/3063, thử trên zip). Gói app có 56 logo tên tiếng Việt. Bước giải nén do updater ĐANG CÀI trên máy TW chạy, nên chỉ sửa được ở nội dung gói.

**Cách xử lý (2.1.3):** file đi kèm ứng dụng chỉ đặt tên không dấu; logo có bảng tên gốc `assets/logos/names.json` (`tools/assets.mjs` trả `file`/tên hiển thị tiếng Việt như cũ). Thêm logo mới: đặt tên không dấu và ghi vào `names.json`. `tests/assets-ten.test.mjs` và `build-installer.mjs` chặn file tên có dấu. Số bẫy tiếp từ #81.

## 81. Tách dữ liệu git ra `D:\_git` làm bộ cài mất `.git` của kho logo

**Triệu chứng:** bộ cài 2.1.3 đóng lần đầu nhỏ hơn bản trước 17 MB; `data/assets/repo/.git` trên máy build đã thành tệp `gitdir: D:/_git/…`, bộ cài chép nguyên tệp đó (máy TW không có đường dẫn này).

**Cách xử lý:** `build-installer.mjs` chép thư mục git thật vào `repo\.git`, bỏ `desktop.ini`, và dừng nếu `git rev-parse HEAD` trên bản chép sai. Trước khi phát hành, so kích thước bộ cài với bản trước. Số bẫy tiếp từ #82.

## 82. Chạy "ngay khi bật máy" (phiên ẩn): mọi cửa sổ ứng dụng mở ra đều không hiện

**Triệu chứng:** bấm "Đăng nhập" Claude Code không thấy gì; AI quay đứng ở "Chờ TW đăng nhập phần mềm trong Chrome quay" mà không có Chrome. `Get-Process chrome | Group SessionId` thấy Chrome ở session 0.

**Nguyên nhân:** tác vụ "Phim HDSD TW" kiểu S4U chạy máy chủ ở session 0, không có màn hình. Tiến trình con (cmd, Chrome, Explorer, hộp UAC) ở cùng session đó. `Win32_Process.Create` (WMI) cũng giữ nguyên session của người gọi, không dùng để thoát phiên được.

**Cách xử lý (2.1.4):** `tools/desktop.mjs` tạo tác vụ tạm `LogonType Interactive` (không cần quyền quản trị), chạy một lần rồi xoá. Dấu hiệu phiên ẩn: `PHIM_BOOT=1`. **Thêm chỗ nào mở cửa sổ thì phải đi qua `openOnDesktop` khi `hidden()`.** Chưa ai đăng nhập Windows: Chrome vẫn mở ngầm (đọc giọng, quay lại theo kịch bản không cần người), chỗ cần người thì báo lỗi ngay. Chrome còn kẹt ở session 0 thì `launch()` đóng rồi mở lại. Tắt "Chạy khi bật máy" từ phiên ẩn: `quan-tri.ps1 -Elevate -Delay 3 -Vbs` (UAC trong phiên người dùng, máy chủ trả lời xong mới bị tắt, rồi mở lại kiểu khi đăng nhập). Số bẫy tiếp từ #83.

## 83. Video OneAI đứng mãi ở "đang tạo" nếu không ai hỏi tiến độ

**Triệu chứng:** gửi yêu cầu tạo video xong, đọc lại hội thoại bao nhiêu lần cũng chỉ thấy `OperationId`, `GenerationStatus` không đổi.

**Nguyên nhân:** máy chủ OneAI chỉ đi lấy kết quả từ Google khi trang gọi `POST /chat/v1/chats/polling` với đủ ConversationId, MessageId, AnswerMessageId, OperationId.

**Cách xử lý:** `generate()` trong `tools/gen/oneai-media.mjs` gặp `pending` thì gọi polling mỗi vòng chờ, rồi mới đọc lại hội thoại.

## 84. Dùng hàm chưa import trong file .mjs: `node --check` và test vẫn qua

**Triệu chứng:** danh sách phim trên Telegram sẽ lỗi `isScenes is not defined` (phát hiện khi rà lại, chưa ra máy TW).

**Nguyên nhân:** `node --check` chỉ kiểm cú pháp; `npm run typecheck` không kiểm file `tools/*.mjs`.

**Cách xử lý:** sau khi thêm hàm dùng chung vào nhiều file, chạy `npx tsc --noEmit --allowJs --checkJs --skipLibCheck --module nodenext --moduleResolution nodenext --target es2022 --types node <file…>` và lọc mã TS2304, TS2305, TS2552.
