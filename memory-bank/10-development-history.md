# 10 — Lịch sử phát triển

## 11/2026 — Phim mẫu Zimbra (v1–v4), làm tay

- Dựng phim "Hướng dẫn kết nối tài khoản Zimbra" (AMIS Lịch) bằng Remotion và VieNeu. Qua 4 vòng góp ý của TW.
- Từ đó chốt quy chuẩn TW, ghi trong `skill/SKILL.md`:
  - có intro/outro MISA, không nhạc nền, font Inter;
  - gắn tag dữ liệu mẫu, che thông tin cá nhân;
  - zoom vừa phải, hạn chế hoạt cảnh;
  - giọng nữ miền Bắc Trúc Ly.
- Storyboard bản v4 được nhập vào ứng dụng làm dữ liệu chạy thử (z chia cho S_MIN cũ 1,1868).

## 30/11/2026 — Ứng dụng bản 1.0.0

TW đồng ý cách làm và yêu cầu đóng gói thành ứng dụng cho người không rành kỹ thuật.

**Các quyết định:**
- **Chạy thẳng trên máy, không Docker** (theo yêu cầu người dùng). Máy chủ Node thuần, cổng cố định 4720.
- **Giao diện:** theo MISA Design System, chỉ làm bản desktop (bỏ mobile theo yêu cầu). Logo MISA lấy từ `D:\Logo`.
- **AI:** chạy qua Claude Code CLI, mỗi vai trò một mô hình:

  | Vai trò | Mô hình |
  |---|---|
  | Viết kịch bản | Sonnet |
  | Lập kế hoạch hình | Opus, effort cao |
  | Sửa phim | Opus |
  | Gợi ý | Haiku |

- **Tối ưu cho máy i5, RAM 16 GB:**
  - Sinh giọng và lập kế hoạch hình chạy song song.
  - Sửa lời mà hình không đổi thì chỉ render lại phần tiếng.
- **Tái dùng mã của Xưởng phim:** Google Drive (OAuth loopback), Telegram (long polling), tự khởi động (Startup + Task Scheduler S4U), chuẩn hoá cách đọc tiếng Việt. Đã đổi tên, cổng, task và kill-regex để hai ứng dụng chạy song song trên cùng máy.
- **Vimeo:** dùng personal access token, upload theo chuẩn tus, đẩy lại thì thay bản (versions) để giữ link.
- **Clone giọng:** dùng VieNeu v3 Turbo. File mẫu 3–8 giây, có khử nhiễu, lưu theo tên.
- **Repo:** GitHub private `phim-HDSD-tw` (công cụ nội bộ MISA).

**Đã kiểm thử:**
- Phim Zimbra: ingest, analyze, voice (22 câu, 2 phút 17 giây), check, timeline, render.
- Giao diện, bấm thử trong trình duyệt:
  - Danh sách phim.
  - Form phim: chọn sản phẩm thì tự lấy logo; bỏ trống trường bắt buộc thì báo lỗi.
  - Chi tiết phim: nghe từng câu.
  - Giọng đọc.
  - Thiết lập.

**Chưa kiểm thử thật:**
- Luồng AI `script`/`plan` từ đầu đến cuối bằng `claude -p`.
- Đẩy lên Drive và Vimeo.
- Telegram.
- Tự chạy khi bật máy.
- Clone giọng qua giao diện.
- Chạy trên máy i5 thế hệ 10.

## 01/12/2026 — Chạy thử luồng AI từ đầu và sửa theo phản hồi TW

**Chạy thử AI** trên phim mới "Kết nối tài khoản Zimbra (AI)", dùng cùng video và kịch bản xlsx của TW:

| Bước | Thời gian (i7-12700K) | Kết quả |
|---|---|---|
| Phân tích video | 8 giây | 41 sự kiện, 102 ảnh |
| AI viết lời (Sonnet) | 39 giây | 21 câu, giữ câu chữ TW, tự sửa tên trường theo màn hình, 10 ghi chú cho TW |
| Giọng đọc (song song với kế hoạch hình) | 64 giây | 21 câu, 119 giây lời |
| AI lập kế hoạch hình (Opus, effort cao) | 11 phút 30 giây | tự chạy frame/check/stills, xem 15 câu, tự sửa vùng che tràn, tự che thêm danh sách mật khẩu Chrome |
| Render | 4–6 phút | phim 145 giây |

**Lỗi tìm thấy và đã sửa:**
- AI không chạy được lệnh `node tools/phim.mjs …` do mẫu quyền viết sai (bẫy #9).
- AI chép kế hoạch hình của phim khác (bẫy #10). Đã chặn bằng luật quyền, rồi chạy lại lập kế hoạch hình từ đầu.

**Phản hồi của TW, đã làm:**
- **Nguồn quay:** thêm ô "Tên file video". Bỏ trống thì lấy tất cả video và ghép theo tên. Có nhập thì lấy đúng file, theo thứ tự nhập.
- **Kịch bản:** thêm tab "Đường dẫn trên máy", gồm thư mục (hoặc link Drive) và tên file kịch bản.
- **Lỗi bấm tải file không có phản ứng** (bẫy #11).
- **Lỗi Nghe thử** (bẫy #12): giờ sinh sẵn câu mẫu cho 25 giọng, mất 110 giây.

**Test:** thêm `tests/ingest.test.mjs` (ghép video, lọc tên file, đường dẫn kịch bản). Tổng 15/15 test qua.

**Phản hồi TW lần 2 (01/12), đã làm:**
- Ghi tên file kịch bản không có phần đuôi thì báo "không thấy" (bẫy #14). Giờ khớp cả tên không có phần đuôi, và báo lỗi kèm danh sách file đang có.
- Nghe thử vẫn không phản hồi (bổ sung bẫy #12). 25 giọng có sẵn giờ có file mẫu mp3 trong repo, bấm là phát ngay, và nút hiện "Đang phát".
- Lỗi EPERM khi ghi `film.json` do Google Drive giữ file (bẫy #13).

**Test:** 16/16 test qua.

**Phản hồi TW lần 3 (01/12), đã làm:**
- Thống kê token AI mỗi lần dựng phim để ước lượng cấp tài khoản Claude cho các TW: trang "Thống kê token", dòng "Token AI" ở trang chi tiết phim, tải CSV. Nhập lại 2 lần dựng phim cũ từ transcript Claude Code: trung bình ≈ 2,46 triệu token / ≈ 2 USD mỗi phim.
- Tên file tải về = tên phim (bẫy #15).
- Nghe thử vẫn không nghe tiếng: hiện đồng hồ phát + lời nhắc kiểm tra âm thanh (bẫy #16). TW xác nhận đã nghe được.
- Câu mẫu đọc "MISA" thành "mờ i ét a": chuẩn hoá câu mẫu như lời phim và sinh lại 25 file mẫu (bẫy #17).

- Đo % hạn mức gói Claude mỗi lần dựng phim và quy đổi số phim mỗi 5 giờ / mỗi tuần cho Pro (20 USD), Max 5x (100 USD), Max 20x (200 USD) (bẫy #18, #19). Máy phát triển dùng gói Team nên chưa quy đổi được; cần dựng 1–2 phim trên máy Pro hoặc Max.

**Test:** thêm `tests/usage.test.mjs`. Tổng 24/24 test qua.

**Phản hồi TW lần 4 (01/12), đã làm:**
- Kịch bản Excel nhiều sheet: thêm ô "Sheet kịch bản trong file Excel" (chọn từ danh sách đọc trong file, hoặc gõ tên; nhiều sheet được). Lấy danh sách sheet chỉ đọc mục lục file, không gọi AI; link Drive chỉ tải file kịch bản, không tải video. Sai tên sheet báo ngay ở bước nhận nguồn, chưa tốn lượt AI.
- Sửa lỗi ghép tên sheet với nội dung khi thứ tự sheet khác thứ tự tạo (bẫy #20). Gom code đọc Excel về `tools/xlsx.mjs`.

**Test:** thêm `tests/xlsx.test.mjs`. Tổng 29/29 test qua.

**Phản hồi TW lần 5 (01/12), đã làm:**
- Pop-up tóm tắt/các bước/lưu ý: nền phía sau không còn bị phủ trắng đậm và làm nhoè. Thêm thiết lập "Nền phía sau thẻ": phủ trắng nhẹ 50% (mặc định), không phủ, hoặc đậm như cũ. Chỉ cần render lại, không tốn AI.
- Che thông tin theo lựa chọn: ảnh mặt người, email (chỉ phần tên), số điện thoại (4 số cuối), mật khẩu/OTP, số tài khoản/thẻ/CCCD (4 số cuối)/mã QR. Bỏ chọn hết thì không che. Đổi lựa chọn khi phim đã dựng → nút "AI che lại thông tin" (chỉ sửa vùng che rồi dựng lại).
- Sửa khoá hình của "chỉ sửa giọng" (bẫy #21).

**Test:** thêm `tests/mask.test.mjs`. Tổng 34/34 test qua.
- Ô Sản phẩm không còn bắt buộc (form, máy chủ, Telegram gõ "-" để bỏ qua). Intro bỏ dòng sản phẩm khi trống.
- Logo sản phẩm (127 file PNG) kèm trong repo ở `assets/logos/`; `assets.products()` gộp kho đã tải (ưu tiên) với bản kèm repo. Dữ liệu phim (`data/`) vẫn không đưa lên GitHub.

**Test:** 35/35 test qua.
- Clone về là cài được: `setup.cmd` tự cài Node.js, ffmpeg, git, uv, Claude Code, thư viện, trình duyệt render, VieNeu-TTS (đúng commit đã kiểm) + model v3 Turbo, kho intro/outro (`tools/vieneu-setup.mjs`, bẫy #23). Đã thử cài từ bản clone sạch: doctor đạt hết, sinh được giọng đọc.
- Giao diện gọn hơn: bỏ ô tìm kiếm giữa thanh tiêu đề (`MHeaderBar :show-search="false"`) và cụm icon Làm mới/Xuất file/Thiết lập cột/Bộ lọc trên bảng Phim, Giọng đọc, Thống kê token (`MDataTable :toolbar-icons="false"`). Tìm phim dùng ô tìm ngay trên bảng.
- Sửa lỗi đăng nhập Claude Code trên máy mới (Windows): cửa sổ đăng nhập mở đúng, không còn báo "Windows cannot find 'nhap'" và chữ "{" đỏ dưới thẻ đăng nhập (bẫy #24).
- Không còn gắn cứng ổ D: lúc cài chọn thư mục lưu dữ liệu (`tools/folders.mjs`, `setup.ps1 -DataDir`), Thiết lập có thêm ô **Thư mục model giọng đọc**; model mặc định nằm trong thư mục ứng dụng (`hfHome()`/`pyEnv()` trong `config.mjs`).
- Bộ cài Windows `PhimHDSD-TW-Setup-<phiên bản>.exe` (Inno Setup, `npm run build:installer`): chọn thư mục cài (mặc định ổ không phải C còn trống nhiều nhất), kèm sẵn logo, font, mẫu giọng, kho intro/outro MISA, rồi tự cài Node.js, ffmpeg, git, uv, Claude Code, thư viện, VieNeu và model. Gỡ cài đặt giữ lại phim và model.
- Cửa sổ cài đặt in chữ không dấu (hết ô vuông do font, bẫy #25). Ứng dụng tự bổ sung PATH từ registry và thư mục winget nên tìm thấy ffmpeg vừa cài mà không cần mở lại cửa sổ (bẫy #26). Bộ cài 1.0.1.
- Bộ cài 1.1.0: kèm sẵn Remotion (`node_modules` theo package-lock, trình duyệt render, `web\dist`), ffmpeg (release mới nhất của gyan.dev, kiểm SHA-256) và VieNeu-TTS v3.8.6 mang theo được (Python riêng, thư viện, model); kiểm tra Windows, RAM, CPU, ổ trống trước khi cài (dưới mức tối thiểu thì không cài, dưới khuyến nghị thì hỏi); cuối setup đọc thử một câu. Sửa "spawn UNKNOWN" (link winget hỏng) và báo lỗi khởi chạy ghi rõ chương trình (bẫy #27, #28).
- Bộ cài 1.1.1: dùng model giọng đọc bộ cài chép sẵn trong thư mục ứng dụng, bỏ qua bản model hỏng còn sót trên ổ C (đọc thử báo Errno 22 trên máy ảo, bẫy #29). Cửa sổ cài in một dòng khi bật tự mở thay cho khối JSON.

**Phản hồi TW lần 6 (03/12), đã làm:**
- Clone giọng: sửa lỗi clone xong "biến mất" với file m4a (bẫy #30). Việc nền xong/lỗi đều báo trên trang (toast + thanh đỏ giữ lại tới khi đóng).
- Clone giọng: tải file dài tới 3 phút; ứng dụng chọn sẵn đoạn 3–8 giây nhiều tiếng nói nhất, TW kéo chỉnh trên dạng sóng và nghe thử, không phải cắt ở phần mềm khác. Ba mức khử ồn nghe thử được trước khi clone: không khử, khử ồn AI của VieNeu (mặc định, như cũ), khử ồn mạnh cho tiếng ồn hiện trường (ffmpeg `highpass` + `afftdn` rồi khử ồn AI). Clone dùng đúng bản đã nghe thử (`--da-khu-on`). Thử với file thu ồn: nền ồn -45 dB → -90 dB, mức tiếng nói giữ nguyên.
- Voice thu sẵn (bổ sung, VieNeu vẫn là mặc định): mỗi phim chọn "Giọng máy VieNeu" hoặc "Voice thu sẵn". TW đọc lần lượt các câu, tải một file lên; ứng dụng dò khoảng lặng và chia theo số câu (quy hoạch động theo độ dài ước của từng câu), TW nghe từng đoạn và chỉnh điểm cắt. Không tốn thời gian sinh giọng.
- YouTube: kết nối OAuth (dùng chung OAuth client với Drive), đẩy video với tên, mô tả, chế độ hiển thị, ảnh thumbnail; tự đẩy sau khi dựng nếu bật. YouTube không cho thay file: mỗi lần đẩy là video mới, link cũ lưu ở `previous`. Dự án Google Cloud chưa được YouTube kiểm duyệt thì video có thể bị khoá riêng tư; đặt thumbnail cần kênh đã xác minh số điện thoại. Chưa thử đẩy thật (cần tài khoản YouTube của TW).
- Thumbnail cho Vimeo và YouTube: tải ảnh hoặc lấy một khung hình của phim; nút cập nhật ảnh cho video đã đẩy. Telegram có thêm nút YouTube.

**Test:** thêm `tests/voice-upload.test.mjs`, `tests/voice-sample.test.mjs`. Tổng 52/52 test qua.

**Phản hồi TW lần 7 (04/12), đã làm (chưa đóng gói bản phát hành — chờ người dùng chốt):**
- **Tự cập nhật** từ GitHub Release (áp dụng từ bản phát hành sau 1.1.1): Thiết lập › Phiên bản và cập nhật xem bản mới + ghi chú phát hành, bấm Cập nhật chỉ tải gói mã nguồn vài MB (thư viện npm chỉ tải khi package-lock đổi), ứng dụng tắt vài giây để thay file rồi tự mở lại, lỗi thì tự trả bản cũ. Chấm đỏ ở nút loa trên header khi có bản mới. Bộ cài build thêm `update.json` + gói `.tar.gz` (bẫy #32–#34).
- **Từ điển cách đọc dùng chung** (trang Từ điển): ghi một lần, mọi phim đọc theo; lấy từ cách đọc riêng đã ghi trong các phim; thử câu xem máy đọc thế nào; xem/ghi đè 172 từ có sẵn của ứng dụng. Cách đọc riêng của phim vẫn ưu tiên hơn. Tab Kịch bản có nút đưa một từ sang từ điển chung. AI viết kịch bản được báo các từ đã có trong từ điển để không gợi ý trùng.
- **Thumbnail theo kế hoạch khi tự đẩy**: chọn cách lấy ảnh ngay trên form phim (khung tiêu đề ở intro — mặc định, khung hình ở giây cố định, ảnh tải lên, không đặt); intro/khung hình tự chụp lại sau mỗi lần render, trước khi tự đẩy. Mô tả trống thì AI viết từ lời thoại trước khi đẩy (tắt được). Ô tên video gợi ý đúng "Tên phim | Sản phẩm".
- **Đổi giọng mặc định nam/nữ** ở trang Giọng đọc (menu ⋯ của từng giọng). Phim đã sinh lời giữ giọng cũ (bẫy #35).
- **Kho logo** tự hỏi GitHub (lúc mở + 6 giờ một lần), tự cập nhật trước mỗi lần dựng nếu kho có bản mới; form phim và Thiết lập báo "Kho trên GitHub có bản mới" + nút cập nhật.

**Test:** thêm `tests/dictionary.test.mjs`, `tests/voice-thumb.test.mjs`, `tests/update.test.mjs`. Tổng 69/69 test qua. Thử tự cập nhật trên bản chép (PHIM_UPDATE_FEED, cổng 4741): cập nhật thành công, bản hỏng tự trả lại, luồng giao diện đầy đủ.

**Phản hồi TW lần 8 (04/12), đã làm (chưa đóng gói bản phát hành — chờ người dùng chốt):**
- **Đổi tên ứng dụng thành TW Film Agent** (sau này có nhiều loại phim, HDSD chỉ là một loại). Bộ cài `TWFilmAgent-Setup-<phiên bản>.exe`, thư mục cài mặc định `TWFilmAgent`, bộ cài xoá shortcut tên cũ. Định danh nội bộ giữ nguyên (xem 07).
- **Bỏ giọng "Adam bựa" và "Adam"** khỏi danh sách (còn 23 giọng có sẵn), xoá 2 file mẫu. Phim cũ đang dùng hai giọng này tự chuyển sang giọng nam mặc định (`voices.migrate`).
- **Clone giọng: nghe cả file trước khi cắt**: nút Nghe cả file / Tạm dừng / Nghe tiếp, thanh tua dưới dạng sóng (bấm/kéo, phím ←/→ 2 giây, Shift 10 giây), vạch đỏ giữ chỗ đang nghe, nút "Chọn đoạn từ đây" lấy đoạn bắt đầu từ chỗ đang nghe (giữ độ dài đoạn).
- **Sửa phong cách giọng**: menu ⋯ › Sửa thông tin giọng, cho mọi giọng. Giọng có sẵn chỉ sửa phong cách (lưu riêng trên máy), giọng clone sửa tên, giới tính, vùng miền, phong cách. Ô "Ghi chú" lúc clone đổi thành "Phong cách".
- **Từ điển, từ có sẵn**: danh sách hiện cách đọc đang dùng (kèm cách đọc mặc định nếu đã sửa, thẻ "Đã sửa"); bấm Sửa → sửa ngay tại dòng, Lưu/Enter là lưu luôn vào từ điển chung, sửa lại được nhiều lần; "Khôi phục" về cách đọc mặc định. Sửa ở danh sách trên cũng hiện ngay ở danh sách dưới. Dòng đang sửa dở ở trên được giữ nguyên.
- Sửa lỗi menu ⋯ (bẫy #36): mọi mục rơi vào nhánh xoá, mục Xoá bị ẩn.

**Test:** thêm 2 test giọng (bỏ Adam, phong cách). Tổng 71/71 test qua. Thử trên trình duyệt: hộp sửa giọng, lưu phong cách (đã trả lại), menu ⋯ danh sách phim; từ điển và clone thử trên bản chép cổng 4741 với dữ liệu tạm (không đụng từ điển thật).

**Phản hồi TW lần 9 (04/12), đã làm (chưa đóng gói bản phát hành — chờ người dùng chốt):**
- **Bộ cài báo thiếu RAM trên máy 16 GB**: đọc RAM lắp đặt, chỉ chặn dưới 8 GB (bẫy #38).
- **Đóng gói đủ thành phần**: bộ cài kèm Node.js (cùng bản máy đóng gói) và MinGit ở `runtime`, cùng ffmpeg, VieNeu (Python riêng), thư viện npm, trình duyệt render đã có. Máy TW không cần winget. Claude Code vẫn cài lúc setup bằng npm kèm bộ cài (giấy phép không cho phát hành lại), khoảng 200 MB.
- **OAuth client Google đi kèm bộ cài** (`PHIM_GOOGLE_OAUTH` lúc đóng gói → `config/google-oauth.json`): TW chỉ cần bấm Kết nối; vẫn dùng được client riêng ("Dùng OAuth client khác").
- **Clone giọng**: bỏ nút "Chọn đoạn từ đây"; vạch đỏ đi theo điểm bắt đầu đoạn chọn; "Nghe thử sau khi khử ồn" đưa lên cạnh "Nghe đoạn gốc"; nút nghe cả file đổi thành "Nghe file từ vạch đỏ".
- **Từ điển**: một danh sách duy nhất (bỏ phần "Từ điển chung" riêng), gom biến thể hoa/thường, thử cách đọc theo cả dòng đang sửa (bẫy #37). Tab "Đã thêm hoặc sửa", "Lấy từ các phim" hỏi trước khi thêm.
- **Sinh kịch bản từ trang help ngay trên form**: bấm là AI chạy, tiến độ hiện tại chỗ, xong lời thoại hiện trong ô sửa được; Lưu là ghi vào kịch bản phim.

**Test:** thêm `tests/drive-client.test.mjs`. Tổng 72/72 test qua. Thử trên bản chép cổng 4741 với dữ liệu tạm: sửa kịch bản trên form và lưu (giữ id câu cũ), sinh kịch bản cho phim mới (ở lại form, dừng việc thì báo "Đã dừng sinh kịch bản"), từ điển gom hoa/thường, vạch đỏ clone theo đoạn chọn. Chưa chạy trọn một bộ đóng gói (chỉ thử `--chi-runtime`: tải Node.js, MinGit, kiểm SHA, chạy được node/npm/git).
- **Máy TW báo chưa đăng nhập, cmd không có lệnh claude** (bẫy #39): bản 1.1.1 chưa cài được Claude Code vì thiếu Node.js/winget. Trang đăng nhập thêm nút "Cài Claude Code" (cài ngay trong ứng dụng, tiến độ ở dải việc); sửa lỗi đọc PATH từ registry có từ 1.0.1. Tổng 74/74 test.
- **Đóng gói bản 1.2.0** (04/12, theo yêu cầu người dùng): `TWFilmAgent-Setup-1.2.0.exe` 793 MB kèm OAuth client Google, Node.js, MinGit; ghi chú phát hành ở `D:\phim-hdsd-build\notes-1.2.0.md`. Cài thử im lặng (thư mục cấu hình riêng, bẫy #40): setup xong, PATH chỉ có Node.js kèm theo vẫn chạy, nút "Cài Claude Code" cài được, OAuth có sẵn. **Đã phát hành v1.2.0** trên GitHub Releases (tag trỏ da04d3c, Latest, kèm bộ cài, update.json, gói app, gói modules). Máy 1.1.1 phải cài đè bằng bộ cài; từ 1.2.0 trở đi tự cập nhật.
- **Chặn cài đè bản cũ, bản 1.2.1** (07/12): máy TW bị bộ cài 1.1.1 chạy sau 1.2.0 ghi đè (bẫy #41). Thêm `installer/chan-cai-de.isi` vào bộ cài (`InstalledVersion` đọc khoá gỡ cài đặt, `CompareVersions` so từng phần, `BlockedByNewerVersion` báo và dừng; `/ALLOWDOWNGRADE=1` để hạ bản có chủ đích). Thử 8 trường hợp bằng bộ cài thử nhỏ, hộp thoại tiếng Việt hiện đúng. package.json 1.2.1, package-lock giữ nguyên để `lockHash` không đổi (tự cập nhật 1.2.0 → 1.2.1 chỉ tải gói app ~7 MB).
- **Đã phát hành v1.2.1** (07/12, tag trỏ 9715966, Latest, kèm bộ cài 793 MB, update.json, gói app 7,6 MB, gói modules dùng lại): bộ cài thật thử chặn bằng khoá giả 1.9.9 → thoát mã 1 sau 6 giây, không chép gì. Lần dựng đầu ra 977 MB vì kho Hugging Face của VieNeu-TTS-v3-Turbo có bản mới (snapshot b5daee…) bị tải thêm, hai snapshot cùng vào bộ cài; đã dời snapshot mới sang `D:\phim-hdsd-build\model-moi-chua-dung`, trả `refs/main` về 61b85e… (model bản 1.2.0 đã dùng) và dựng lại với `HF_HUB_OFFLINE=1` → 793 MB. Chưa thử model mới; muốn dùng thì thử riêng rồi nâng thành bản sau. Máy 1.2.0 cập nhật 1.2.1 chỉ tải gói app (lockHash không đổi).
- **Lỗi bộ nhớ trên máy TW, bản 1.2.2** (07/12): (1) tạo giọng báo ONNX `bad allocation` / `BFCArena … Failed to allocate` khi máy mở Camtasia, Snagit, Chrome (bộ nhớ ảo còn 1,6 GB): do máy, TW tắt bớt ứng dụng; chưa thêm kiểm tra bộ nhớ trước khi chạy (đề xuất, chưa làm). (2) Dựng lại phim báo "Compositor quit: memory allocation of 6220800 bytes failed" kể cả khi đã tắt ứng dụng khác: bộ đệm khung hình Remotion không giới hạn (bẫy #42). Giới hạn 1 GB trong `render.mjs`; đo trên dữ liệu chép (`D:\phim-hdsd-build\memtest`) dựng hai lần liên tiếp cùng tiến trình: compositor 17 GB → 1,06 GB, thời gian không đổi. 74/74 test qua. package.json 1.2.2 (lock giữ nguyên).
- **Đã phát hành v1.2.2** (07/12, tag trỏ eb47c87, Latest, kèm bộ cài 793 MB, update.json, gói app 7,6 MB, gói modules dùng lại; dựng với `HF_HUB_OFFLINE=1`, model giữ snapshot 61b85e…). Kiểm gói app có `FRAME_CACHE_BYTES`; `releases/latest/download/update.json` trả 1.2.2. Máy 1.2.0/1.2.1 bấm Cập nhật chỉ tải gói app.
- **Bản 1.2.3** (08/12): máy TW xác nhận 1.2.2 dựng được phim 169 giây. Sửa hai lỗi thấy trên máy TW: (1) AI bị chặn mọi lệnh `node` vì Claude Code dùng PowerShell khi máy không có Git Bash (bẫy #43) → thêm luật quyền PowerShell tương ứng; (2) dựng phim hiện cửa sổ đen sau khi tự cập nhật (bẫy #44) → mở lại máy chủ với cửa sổ lệnh ẩn. Người dùng lo đội bảo mật TW chặn PowerShell: đã đối chiếu, PowerShell chạy được trên máy TW, cái bị chặn là quyền quản trị. Thêm `tests/ai-permissions.test.mjs`; 76/76 test qua. **Đã phát hành v1.2.3** (08/12, tag trỏ 3fdb293, Latest, bộ cài 793 MB, gói app 7,6 MB, gói modules dùng lại); kiểm gói app có luật PowerShell và `startHiddenWin`, `update.json` mới nhất trả 1.2.3.
- **Bản 1.2.4** (08/12): máy TW lên 1.2.3 vẫn hiện cửa sổ đen (bước cập nhật chạy code 1.2.2, đúng dự kiến). Người dùng hỏi có nên hiện hộp hỏi khởi động lại máy như phần mềm khác: thay bằng cách máy chủ tự ẩn cửa sổ mọi chương trình con (`tools/win-hide.mjs`, bẫy #44) nên không cần khởi động lại máy, lên 1.2.4 là hết. Sửa ghi chú phát hành 1.2.3 trên GitHub (câu "hoặc mở lại bằng biểu tượng" sai: shortcut không mở lại máy chủ đang chạy). Thêm `tests/win-hide.test.mjs`; 79/79 test qua; thử dựng phim đầy đủ trong tiến trình mở kiểu cũ: 0 cửa sổ, 199 giây. **Đã phát hành v1.2.4** (08/12, tag trỏ a939437, Latest, bộ cài 793 MB, gói app 7,6 MB có `tools/win-hide.mjs`, gói modules dùng lại); `update.json` mới nhất trả 1.2.4.
- **Bản 1.2.5, nhánh phim HDSD** (08/12, nhánh `hdsd/1.2.5`, làm trong worktree `D:\phim-hdsd-build\wt-hdsd` vì repo chính đang có thay đổi chưa commit của nhánh "Giới thiệu tính năng mới"; chưa phát hành, chưa gộp vào main). Ba việc theo phản hồi TW:
  1. **Lịch sử bản dựng** (TW báo "góp ý xong AI dựng lại mà tab Phim vẫn bản cũ"): mỗi lần dựng xong là một bản trong `ban-dung/` (giữ 10), danh sách mới → cũ ở tab Phim, xem / dùng lại / tải / xoá; trình phát ghi rõ đang dùng hay đang xem bản nào. Không tìm thấy lỗi bộ nhớ đệm (máy chủ gửi `no-cache`, URL đổi theo lần dựng), nên nguyên nhân gốc của phản ánh chưa chứng minh được; lịch sử giúp thấy rõ bản nào đang là phim chính.
  2. **Đổi giọng không ăn** (bẫy #47): lưu theo từng phần, hộp "Còn thay đổi chưa lưu" trước khi dựng, băng "Đã lưu nhưng phim chưa cập nhật". Nút chính của voice thu sẵn đổi thành "Lưu" (không tự chạy).
  3. **Đính kèm khi góp ý cho AI** (đề xuất của TW): ảnh (mascot, logo…) để AI hiện bằng `callout.image` hoặc thẻ mới `picture`; video quay lại để thay một file quay cũ (`steps/swap.mjs` dời mốc giây, AI đặt lại hình các câu dùng đoạn đó) hoặc chỉ để AI tham khảo. CLI `fix --kem/--thay`, `ban-dung`, `dung-ban`.

  **Test:** thêm `tests/versions.test.mjs` (6) và `tests/attachments.test.mjs` (5); 90/90 qua. Thử trên trình duyệt (máy chủ worktree cổng 4721, dữ liệu chép `memtest`): băng chờ áp dụng không báo nhầm, đổi giọng → "Chưa lưu" → Dựng lại hiện hộp chưa lưu → Lưu → băng "giọng đọc"; sửa lời, lưu, trả lại thì băng tự mất; xem bản 1 và "Dùng bản này" (phim cũ chỉ lấy lại file); tải ảnh/video đính kèm vào nháp, đổi "thay"/"tham khảo", xoá nháp (sửa lỗi `remove` nhận id của MUpload). **Chưa chạy trọn** một lần AI sửa có ảnh hoặc thay bản quay (cần Claude + render thật).
- **Tách dòng Beta riêng** (09/12, người dùng: "chat các thứ beta trên các nhánh khó theo dõi quá"): nhánh `beta` có phiên Claude riêng "TW Film Agent · Nhánh Beta" (worktree `D:\phim-hdsd-build\wt-beta`), làm mọi thứ mới/đang thử. Bốn phiên loại phim chỉ làm việc ổn định cho bản chính thức trên `main`. Mọi việc của bản 1.3.0-rc.1 (lịch sử bản dựng, lưu theo từng phần, đính kèm khi góp ý, loại phim Giới thiệu tính năng mới, kênh Beta) chuyển sang phiên Nhánh Beta. Quy tắc: `11-coding-rules.md` mục "Nhánh, kênh Beta và bản chính thức".
- **Bản 1.2.5 (chính thức)** (09/12): người dùng quyết đưa phần nhánh HDSD (lịch sử bản dựng, lưu theo từng phần, đính kèm khi góp ý AI) lên bản chính thức 1.2.5 (Beta 1.3.0-rc.1 đã có các phần này). Nhánh `hdsd/1.2.5` gộp `main` rồi đưa lên `main` (worktree `D:\phim-hdsd-build\wt-main`). TW xem bản 1.2.4 trên máy hỏi "lịch sử phim ở đâu" (máy chưa có 1.2.5; lịch sử nằm ở tab Phim, mục "Các bản đã dựng" dưới trình phát) và muốn nút Lưu nằm cạnh chỗ vừa sửa → thêm **lưu từng câu** (06-frontend). Bẫy của nhánh HDSD đánh số #47–#49 cho khớp nhánh `beta` (#45, #46 là của loại phim tính năng, chỉ có trên beta). 90/90 test qua; thử trên trình duyệt (cổng 4722, dữ liệu chép `memtest-main`): sửa 2 câu → mỗi câu có Lưu riêng, lưu câu s2a thì s2b vẫn chờ; Hủy trả câu về bản đã lưu; câu mới thêm → Lưu ở câu lưu cả lời thoại (23 câu).
- **Đã phát hành v1.2.5** (09/12, Latest, tag trỏ 11b721a, kèm bộ cài 745 MB, update.json, gói app 7,7 MB, gói modules dùng lại; dựng từ worktree `wt-main` với `HF_HUB_OFFLINE=1`, model chỉ snapshot 61b85e…). `releases/latest` = v1.2.5; kiểm trên GitHub thật: kênh stable thấy 1.2.5, kênh beta vẫn 1.3.0-rc.1. App trên máy gốc (repo chính, tác vụ khi bật máy) đã chuyển về nhánh `main`, build web, khởi động lại tác vụ → chạy 1.2.5. `--target` lần đầu dùng mã rút gọn bị 422 (đúng như ghi chú ở 07).
- **Bản 1.2.6** (09/12, nhánh `hdsd/1.2.6` từ `main`, worktree `wt-main`; chưa phát hành): TW góp ý chuyển "Cách 1 / Bước 1" xuống dưới, tách 2 dòng; ảnh duyệt nhanh đúng, phim dựng ra vẫn như cũ. Nguyên nhân là AI tự sửa `remotion/Tutorial.tsx` vì storyboard không có cách đổi chỗ nhãn (bẫy #56). Thêm `stepLabel` (dưới/trên, tách 2 dòng) cho cả phim, chặn AI ghi vào mã ứng dụng và bộ đệm dựng hình. Thêm `tests/step-label.test.mjs` và 2 test quyền; 94/94 qua. Thử phim Zimbra (dữ liệu `memtest-main`): ảnh duyệt ba kiểu (mặc định không đổi, dưới 2 dòng, dưới 1 hàng; trường hợp "KHÔNG" màu cam), dựng cả phim với dưới 2 dòng rồi trích khung từ mp4 so với ảnh duyệt.
- **Đã phát hành v1.2.6** (09/12, Latest, tag trỏ 8e91204, bộ cài 745 MB, update.json, gói app 7,7 MB có `appCodeDeny` và `stepLabel`, gói modules dùng lại). `releases/latest` = v1.2.6, `update.json` mới nhất trả 1.2.6. App trên máy gốc kéo `main`, khởi động lại tác vụ → chạy 1.2.6. Theo yêu cầu người dùng, xoá release cũ trên GitHub (v1.0.0 → v1.2.5, **giữ tag**) và bộ cài/gói app cũ trên máy (`D:\phim-hdsd-build`, `dist-installer/`, bản hỏng `ban-hong-2-model.exe`); giữ v1.2.6, Beta v1.3.0-rc.1 và gói modules đang dùng.
- **Bản 1.2.7** (09/12, nhánh `hdsd/1.2.7` từ `main`, worktree `wt-main`; chưa phát hành): TW thấy mục "Các góp ý trước" khó theo dõi (một khối chữ dồn cả góp ý lẫn câu trả lời dài của AI). Người dùng muốn "smart hơn": bấm vào lần góp ý nào mới hiện đã sửa gì. Làm: tách từng lần góp ý, AI trả kết quả theo từng ý TW nêu (file `gop-y-ket-qua.json` → `gop-y.json`), câu trả lời viết cho TW đọc, gắn mỗi lần với bản dựng ra từ nó, nút "Xem bản n" và "Gửi lại" (06, 05). Ảnh TW gửi cũng xác nhận bẫy #56: AI trên máy TW đã ghi rõ sửa `remotion/Tutorial.tsx`, `theme.ts`, `timeline.mjs`. Thêm `tests/feedback.test.mjs` (4); 98/98 qua. Thử trên trình duyệt (cổng 4722, dữ liệu `memtest-main`, góp ý giả theo đúng mẫu của TW): danh sách gọn, mở lần có kết quả theo ý, mở lần kiểu cũ, "Gửi lại" chép đúng góp ý, "Xem bản 2" về tab Phim và mở đúng bản; không lỗi console. **Chưa chạy** một lần AI sửa thật để xem AI có ghi đúng file kết quả (cần Claude + render).
- **Đã phát hành v1.2.7** (09/12, Latest, tag trỏ be19dd5, bộ cài 745 MB, update.json, gói app 7,3 MB có `tools/feedback.mjs` và "Các lần góp ý", gói modules dùng lại). `releases/latest` = v1.2.7. Ghi chú 1.2.7 có mục "Đã có từ 1.2.6" vì release 1.2.6 bị xoá (máy 1.2.5 nhảy thẳng lên 1.2.7 không thấy ghi chú 1.2.6) — làm vậy mỗi khi xoá release cũ. Kiểm nhảy bản: chạy `check` của mã 1.2.5 (`git archive v1.2.5`) với GitHub thật → thấy 1.2.7, `canApply`, chỉ tải 7,3 MB, không cần bộ cài. Xoá release v1.2.6 (giữ tag) và bộ cài/gói app 1.2.6 trên máy. App máy gốc kéo `main`, build web, khởi động lại → 1.2.7.
- **Bản 1.2.8** (10/12, nhánh `hdsd/1.2.8` từ `main` sau v1.2.7, worktree `wt-main`; chưa phát hành). Hai lỗi trên máy TW: (1) máy Châu dán link Drive vào ô nguồn quay bị báo "phải là link Google Drive" — lỗi kiểm link ở máy chủ có từ 1.0.0 (bẫy #57); người dùng muốn ô nguồn làm như mục Kịch bản: 3 tab Tải video lên / Đường dẫn trên máy / Link Google Drive (06). (2) máy Nhung: VieNeu lỗi DLL onnxruntime vì Visual C++ trên máy cũ (bẫy #58) — app kèm và nạp sẵn bộ DLL C++ mới, đóng gói lấy từ Redist của VS Build Tools (07). Tái hiện cả hai trước khi sửa (link Drive: gọi `films.create`; DLL: ép Windows dùng msvcp140 14.29 → đúng lỗi; sau sửa dựng `Vieneu()` được). Thêm cùng ngày: (3) Tú báo bản 3 → bản 4 AI sửa cả chỗ không yêu cầu (bẫy #59) — khoá phạm vi `tools/fix-scope.mjs`, lệnh `diff`, `paths`, lịch sử góp ý hiện số chỗ giữ nguyên; thử thật với Claude trên memtest đạt. (4) Người dùng muốn bộ cài tự phát hiện thư viện thiếu/cũ và cài bổ sung: `tools/vcredist.mjs` + `doctor` + bộ cài kèm `vc_redist.x64.exe` (07); chưa thử bước cài qua UAC trên máy có Visual C++ cũ, chưa thử nhánh tải từ Microsoft. Thử form trên trình duyệt (cổng 4722): lưu link file Drive được, mở lại đúng tab Drive, link sai báo lỗi, gõ tay link không nhảy tab, gõ `D:\…` vào ô Drive chuyển tab, không lỗi console. Test 106/106.
- **Đã phát hành v1.2.8** (10/12, Latest, tag trỏ 42cf708, bộ cài 770 MB kèm `vc_redist.x64.exe` 14.44, update.json, gói app 7,7 MB có `tools/py/vcrt/` (5 DLL 14.44.35112), `fix-scope.mjs`, `vcredist.mjs`; gói modules dùng lại). Kiểm `check` của mã 1.2.4 và 1.2.7 với GitHub thật → thấy 1.2.8, cập nhật thẳng, 7,7 MB. Ghi chú có mục "Đã có từ 1.2.6–1.2.7". Xoá release v1.2.7 (giữ tag) và bộ cài/gói app 1.2.7. App máy gốc → 1.2.8 (chạy từ git nên không có `tools/py/vcrt/`, máy gốc đã có Visual C++ 14.52).
- **Bản 1.2.9** (14/12, nhánh `hdsd/1.2.9` từ `main` sau v1.2.8; chưa phát hành). Máy TW (LTTLAM) bấm "Cài Claude Code" → npm EACCES khi tải: Windows chặn node.exe của ứng dụng ra mạng (bẫy #62); máy đã cài Claude Desktop. Ứng dụng tự dùng Claude Code của Claude Desktop, báo đúng nguyên nhân khi bị chặn, màn hình đăng nhập hướng dẫn cách dùng Claude Desktop. Test mới `claude-install` (3).
- **Đã phát hành v1.2.9** (14/12, Latest, tag trỏ 6f60ef0, bộ cài 770 MB, update.json, gói app 7,7 MB, gói modules dùng lại `3ac4813e182a`; dựng với `HF_HUB_OFFLINE=1`, `cache/hf` chỉ snapshot 61b85e…). Kiểm `check` của mã 1.2.4 và 1.2.8 với GitHub thật → thấy 1.2.9, cập nhật thẳng, 7,7 MB. Theo lời người dùng chỉ máy LTTLAM bị chặn node.exe. Người dùng dặn **chưa xoá release v1.2.8** cho tới khi bàn giao xong; đã bàn giao 1.2.9 (main adeaa64) cho phiên Beta (gộp vào `beta`) và 3 phiên loại phim. Bẫy cài Claude Code đánh số #62 (beta đã dùng #60, #61). Nhánh cục bộ `tinh-nang/gioi-thieu` (805abd6) cũ, commit riêng đã ở `beta`. App máy gốc → 1.2.9.
- **Bản 1.2.10** (14/12, nhánh `hdsd/1.2.10` từ `main` sau v1.2.9; chưa phát hành). Máy LTTLAM cài đè bộ cài 1.2.9 khi ứng dụng đang chạy → "node.exe DeleteFile failed; code 5" (bẫy #63): bộ cài tự tắt chương trình chạy từ thư mục cài trước khi chép (`installer/tat-app-dang-chay.isi`, thử bằng `installer/thu-tat-app.ps1`: tái hiện đúng lỗi rồi hết lỗi). `setup.ps1` thấy Claude Code của Claude Desktop thì không tải npm, lỗi thì hướng dẫn hai cách.
- **Đã phát hành v1.2.10** (14/12, Latest, tag trỏ a165d7b, bộ cài 770 MB, update.json, gói app 7,7 MB, gói modules dùng lại `3ac4813e182a`; `cache/hf` chỉ snapshot 61b85e…). Hàm `cmp` của 1.2.0/1.2.4/1.2.9 đều so 1.2.10 > 1.2.9. Thử bộ cài thật (cấu hình riêng, không lối tắt/tự chạy): cài vào `D:\phim-hdsd-build\thu-1210` (221 giây), chạy node.exe trong đó, cài đè → mã 0 (130 giây), node.exe cũ đã tắt, log không có DeleteFile failed; gỡ im lặng sạch khoá gỡ cài đặt, đã xoá thư mục thử. Kiểm `check` của mã 1.2.4 và 1.2.9 với GitHub thật → thấy 1.2.10, cập nhật thẳng 7,7 MB. Release v1.2.8 và v1.2.9 còn giữ (người dùng chưa cho xoá). App máy gốc → 1.2.10.
- **Bản 1.2.11** (14/12, nhánh `hdsd/1.2.11` từ `main` sau v1.2.10; chưa phát hành). Máy NTNANH2 dựng phim "Tùy chỉnh theo dõi danh sách lượt chạy" lỗi, nhật ký chỉ có "✗ ffmpeg thoát với mã 4294967274" (= -22 Invalid argument). Sửa ba chỗ che lỗi (bẫy #64): khung nhật ký hiện đủ khi việc vừa xong, lỗi chương trình con kèm câu lỗi thật + mã dễ đọc, video nguồn hỏng báo rõ; tab Đường dẫn/Link cảnh báo còn video tải lên sẽ bị ghép thêm. Thử trên trình duyệt: tái hiện nhật ký thiếu ở bản cũ rồi hết ở bản sửa. Nguyên nhân gốc trên máy đó chờ `nhat-ky.log`. Test 111/111.
- **Đã phát hành v1.2.11** (14/12, Latest, tag trỏ 882072a, bộ cài 770 MB, update.json, gói app 7,7 MB, gói modules dùng lại `3ac4813e182a`; `cache/hf` chỉ snapshot 61b85e…). Kiểm `check` của mã 1.2.4 và 1.2.10 với GitHub thật → thấy 1.2.11, cập nhật thẳng 7,7 MB. Release v1.2.8, v1.2.9, v1.2.10 còn giữ (người dùng chưa cho xoá). App máy gốc → 1.2.11.
- **Bản 1.2.12** (15/12, nhánh `hdsd/1.2.12` từ `main` sau v1.2.11; chưa phát hành). Máy TW đã lên 1.2.11, phim "Chat với khách hàng trên phần mềm MISA ASP" vẫn lỗi; câu lỗi mới lộ "[mjpeg] Non full-range YUV" (bẫy #65). Gốc thật: trích ảnh phân tích sau khung hình cuối vì thời lượng lấy theo cả file (tiếng dài hơn hình). Sửa: `probe` lấy thời lượng phần hình, `analyze` chặn mốc cuối. Bản đầu (ép mjpeg nhận dải hẹp) đã revert vì che lỗi. Tái hiện mã cũ lỗi/mã mới qua trên máy chủ thử. Test 112/112.
- **Đã phát hành v1.2.12** (15/12, Latest, tag trỏ 922ef29, bộ cài 770 MB, update.json, gói app 7,7 MB, gói modules dùng lại `3ac4813e182a`). Kiểm `check` của mã 1.2.4 và 1.2.11 với GitHub thật → thấy 1.2.12, cập nhật thẳng 7,7 MB. Release v1.2.8–v1.2.11 còn giữ (người dùng chưa cho xoá). App máy gốc → 1.2.12.
- **Bản 1.2.13** (15/12, nhánh `hdsd/1.2.13` từ `main` sau v1.2.12). Máy Ánh: gõ chữ vào ô "Logo sản phẩm" (thực ra là ô link ảnh) làm mất logo của sản phẩm đã chọn; tải logo lên thì mất chữ đã gõ (bẫy #66). Người dùng chốt chỉ 2 cách: chọn sản phẩm có trong kho logo, hoặc gõ tên sản phẩm mới rồi tải logo lên. Bỏ ô link; MCombobox `create-on-blur` giữ tên đã gõ khi bấm ra ngoài; sửa luôn lỗi server có từ trước: lưu lại form làm mất logo đã tải lên. Thử trên trình duyệt (cổng 4722) đủ các kịch bản. Test 113/113.
- **Đã phát hành v1.2.13** (15/12, Latest, tag trỏ 017e0ca, bộ cài 770 MB, update.json, gói app 7,8 MB, gói modules dùng lại `3ac4813e182a`). Kiểm `check` của mã 1.2.4 và 1.2.12 với GitHub thật → thấy 1.2.13, cập nhật thẳng 7,8 MB. Release v1.2.8–v1.2.12 còn giữ (người dùng chưa cho xoá). App máy gốc → 1.2.13.
- **Bản 1.2.14** (15/12, nhánh `hdsd/1.2.14` từ `main` sau v1.2.13). (1) Máy LTTLAM: toast "Chưa cài được Claude Code (npm thoát với mã 1)" hiện lại liên tục (bẫy #67) — watch theo id/trạng thái việc xong gần nhất; tái hiện bản cũ 6 toast/12 s, bản sửa 0. (2) Người dùng góp ý: đang khai báo phim bấm nhầm mục khác là mất phần chưa lưu → hỏi Ở lại / Không lưu / Lưu (bẫy #68). Thử trên trình duyệt đủ cách rời form. Test 113/113.
- **Đã phát hành v1.2.14** (15/12, Latest, tag trỏ 221f558, bộ cài 770 MB, update.json, gói app 7,8 MB, gói modules dùng lại `3ac4813e182a`). Kiểm `check` của mã 1.2.4 và 1.2.13 với GitHub thật → thấy 1.2.14, cập nhật thẳng 7,8 MB. Release v1.2.8–v1.2.13 còn giữ (người dùng chưa cho xoá). App máy gốc → 1.2.14.
