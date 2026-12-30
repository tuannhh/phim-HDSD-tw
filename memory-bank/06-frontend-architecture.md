# 06 — Giao diện (web/)

Vue 3 SPA build bằng Vite (`npm run build:web` → `web/dist`). Máy chủ phục vụ thư mục `web/dist`, có CSP chặt và trả `index.html` cho mọi đường dẫn không phải file. Chạy dev: `npm run dev:web` (cổng 5174, proxy `/api` sang 4720).

## Quy chuẩn MDS áp dụng

- Control lấy từ bộ MDS (copy-in) trong `web/src/components/mds/`. Không dùng control HTML thô.
- Token màu, font, khoảng cách import trong `web/src/style.css`. Theme `blue` (`data-mds-theme="blue"`), font Inter tự host.
- Khung app khoá một viewport: `html, body, #app { height:100%; overflow:hidden }`. Vùng cuộn dùng `relative min-h-0 flex-1 overflow-y-auto`.
- **Header** `MHeaderBar`, biến thể brand:
  - logo MISA (`web/public/logo-misa-header.png`, cắt từ `D:\Logo`), tên app "TW Film Agent" (trước 12/2026 là "Phim HDSD TW"), ô tìm phim (Ctrl+K);
  - cụm tiện ích chỉ giữ Trợ giúp → Thiết lập → avatar tài khoản Claude, các mục khác ẩn, thứ tự giữ nguyên.
- **Sidebar** `MSidebar`: Phim · Giọng đọc · Thiết lập.
- **Danh sách**: nền xám `--mds-bg-page`, `MDataTable`. Primary (Thêm phim / Clone giọng mới) ở ngoài cùng bên phải toolbar.
- **Form Thêm/Sửa**: Lưu/Hủy ghim cuối trang, Primary "Lưu và dựng phim" ngoài cùng phải, Ctrl+S để lưu. Lỗi nhập hiện dưới ô và tự focus ô lỗi đầu tiên (`useFormValidation`).
- **Chi tiết**: nút thao tác ghim góc trên phải: Sửa thông tin, Primary Dựng phim, More ⋯.
- **Box trắng**: class `.mds-card` (shadow `--mds-shadow-card`, bo 8 px).
- **Icon**: chỉ qua `MIcon`. Icon thiếu trong MDS lấy từ Tabler outline, đặt trong `web/icons/*.svg`. Chạy `npm run icons` để chuẩn hoá về stroke 1.5 và gộp vào `iconRegistry.generated.js`.
- **Chỉ làm desktop**: người dùng đã chốt bỏ giao diện mobile.

## Routing (hash, `App.vue`)

| Hash | Màn hình |
|---|---|
| `#/` | `pages/FilmList.vue` — cột "Loại phim" (MTag success = tính năng, brand = HDSD), tìm theo cả tên loại |
| `#/phim/moi`, `#/phim/<mã>/sua` | `pages/FilmForm.vue` — phim mới có mục "Loại phim" (MRadioGroup) đầu form; phim đã lưu chỉ hiện thẻ loại ở tiêu đề. Đổi loại (phim mới) thì đặt lại mặc định che và tắt nhạc. Phim tính năng: gợi ý cách đặt tên, báo đỏ ngay khi tên phim / kịch bản dán / kịch bản AI viết có chữ vi phạm quy định quảng cáo ("phim sẽ bị từ chối dựng"; vẫn lưu được), mục "Nguồn hình" nhận ảnh, tab "AI viết từ release note, trang help" có ô release note (≤ 20 000), nhãn "Dữ liệu minh họa ở góc dưới phải", ẩn công tắc nhạc nền, tên mặc định Vimeo/YouTube theo `publishTitles`. mục Kịch bản (tab Tải file / Đường dẫn) có ô "Sheet kịch bản trong file Excel": MCombobox nhiều giá trị + gõ thêm; nút "Lấy danh sách sheet" (và khi bấm vào ô) gọi `/api/script-sheets`, file chọn để tải lên mà chưa lưu thì đọc ngay trên trình duyệt bằng `tools/xlsx.mjs` (dùng chung với máy chủ, chỉ phụ thuộc fflate). Tab "Sinh từ trang help": bấm "Sinh kịch bản hướng dẫn" thì lưu phim (phim mới: tạo rồi `history.replaceState` sang `#/phim/<mã>/sua`, `createdSlug`, không rời form), chạy việc `script` mode help, theo dõi id việc qua `store.job` (current/queue/last), xong thì hiện lời thoại trong ô sửa (mỗi dòng một câu). Lưu form thì `PUT /script`: câu không đổi giữ id (và cách đọc riêng), câu mới id `n…` Mục nguồn (không chọn AI quay): mục Bản quay màn hình (1.2.8, như mục Kịch bản) có 3 tab pill: "Tải video lên" / "Đường dẫn trên máy" / "Link Google Drive"; hai tab sau cùng ghi `form.sourcePath` qua computed `sourceLocal`/`sourceLink` (dán link vào ô đường dẫn hoặc `D:\…` vào ô Drive thì tự chuyển tab, giữ con trỏ; chỉ chuyển khi đã rõ loại để gõ tay không nhảy tab). Tab chọn theo dữ liệu đã lưu; link một file thì ẩn ô "Tên file video"; chưa kết nối Drive thì nhắc; lưu lỗi ở tab đang ẩn thì mở tab đó. `pathRule` báo link Drive không trỏ tới thư mục/file. Mục Kịch bản mục Kịch bản (tab Tải file / Đường dẫn) có ô "Sheet kịch bản trong file Excel": MCombobox nhiều giá trị + gõ thêm; nút "Lấy danh sách sheet" (và khi bấm vào ô) gọi `/api/script-sheets`, file chọn để tải lên mà chưa lưu thì đọc ngay trên trình duyệt bằng `tools/xlsx.mjs` (dùng chung với máy chủ, chỉ phụ thuộc fflate). Tab "Sinh từ trang help": bấm "Sinh kịch bản hướng dẫn" thì lưu phim (phim mới: tạo rồi `history.replaceState` sang `#/phim/<mã>/sua`, `createdSlug`, không rời form), chạy việc `script` mode help, theo dõi id việc qua `store.job` (current/queue/last), xong thì hiện lời thoại trong ô sửa (mỗi dòng một câu). Lưu form thì `PUT /script`: câu không đổi giữ id (và cách đọc riêng), câu mới id `n…` |
| `#/phim/<mã>[?tab=script]` | `pages/FilmDetail.vue` (tab: Phim · Kịch bản và giọng · Góp ý cho AI · Xuất bản). Thẻ loại phim cạnh tên. Phim tính năng: còn chỗ vi phạm quy định quảng cáo thì thẻ đỏ "Từ chối dựng phim: còn N chỗ vi phạm…" ở đầu tab Phim (từ `adWarnings`, ghi rõ chỗ: tên phim, câu, chữ trên hình, tiêu đề/mô tả); bấm Dựng phim nhận toast từ chối của máy chủ; tab Xuất bản gắn thẻ đỏ dưới tiêu đề/mô tả đang sửa; tab Kịch bản gắn thẻ đỏ cho từng câu vi phạm, kiểm ngay trên chữ đang sửa bằng `tools/ad-rules.mjs` (dùng chung với máy chủ), hover thấy gợi ý sửa; ghi chú AI cũ "Từ ngữ quảng cáo — …" bị ẩn vì danh sách luôn mới |
| `#/giong` | `pages/Voices.vue` |
| `#/tu-dien` | `pages/Dictionary.vue` — một danh sách: từ có sẵn (gom biến thể hoa/thường, sửa một lần ghi mọi biến thể) + từ đội thêm; sửa tại dòng, Lưu/Enter lưu ngay `PUT /api/dictionary`; ô "Thử cách đọc" gọi `/api/dictionary/preview` với từ điển + dòng đang sửa |
| `#/thong-ke` | `pages/Usage.vue` — thống kê token AI: KPI (trung bình mỗi lần dựng phim, tổng token, quy đổi USD, theo bước), khối "Hạn mức gói Claude" (gói + % hiện tại, nút Đo lại, % mỗi phim, số phim mỗi 5 giờ / tuần cho Pro, Max 5x, Max 20x), bảng theo lần dựng (có cột % khung 5 giờ, % khung tuần) / theo phim, lọc 7/30/90 ngày, Tải CSV |
| `#/settings[?tab=connect&loi=…]` | `pages/Settings.vue` (AI · Kết nối · Tự khởi động · Máy và hiệu năng · Thư mục và kho logo) |

## Trạng thái và gọi API

- `lib/api.js`:
  - `api/get/post/put/del` luôn gửi `x-phim: 1` cho lệnh ghi;
  - `upload()` dùng XHR để có tiến độ;
  - hàm định dạng ngày, giờ, dung lượng.
- `lib/store.js`:
  - `meta` (danh mục) và `auth` (Claude Code);
  - polling `/api/job` (1,2 giây khi có việc, 3 giây khi rảnh);
  - Beta: `job.running` (các việc đang chạy), `job.logs[id]` (nhật ký theo việc, giữ việc đang chạy + việc vừa xong), `job.log` = nhật ký việc đầu; `runningOf(slug)`, `filmBusy(slug)`. Không dùng `job.current` để hỏi "phim có đang chạy" (bẫy #61);
  - mỗi khi một việc kết thúc (id biến khỏi `running`), `jobTick` tăng và trang đang mở tự tải lại.
- **Cổng đăng nhập**: Claude Code chưa cài hoặc chưa đăng nhập thì mọi màn hình (trừ Thiết lập) hiện thẻ "Đăng nhập Claude Code".
- `pages/JobBar.vue`: dải trạng thái dưới cùng — Beta: mỗi việc đang chạy một dòng (bước hoặc lý do chờ, log mới nhất, thời gian, Dừng riêng), "n/limit phim", "Chờ: k"; drawer nhật ký có tab từng việc; toast khi phim AI quay xong chờ duyệt.
- `components/QuayReview.vue` (Beta): khung "Bản quay của AI" ở tab Phim (05 §9c).
- `lib/sample.js`: nghe thử giọng.
  - Tạo `Audio` và gọi `play()` NGAY trong cú bấm (GET `/api/voices/:id/sample`). Không chờ máy chủ trước, vì trình duyệt chặn phát âm thanh ngoài cú bấm.
  - File mẫu 23 giọng có sẵn đóng gói trong `assets/voice-samples`.
  - Chỉ khi chưa có file (404, ra `NotSupportedError`) mới POST để máy chủ xếp việc đọc câu mẫu lên đầu hàng đợi. Trang chờ xong rồi phát, tối đa 30 phút rồi báo lỗi.
  - Trạng thái dùng chung `sample = reactive({id, state: ''|'wait'|'playing', pos, dur})`. Nút hiện loading hoặc "Đang phát 0:02 / 0:04 · bấm để dừng"; bấm lại thì dừng; rời trang thì `stopSample()`.
  - Thời gian không chạy 6 giây → dừng và báo lỗi (trình duyệt kẹt).
  - `components/SampleButton.vue` (nút) + `components/SampleHint.vue` (lời nhắc khi đang phát: kiểm tra tab bị tắt tiếng, âm lượng Windows, loa; link mở file mẫu ở tab mới). Dùng ở form phim và tab Kịch bản; trang Giọng đọc hiện đồng hồ + lời nhắc phía trên bảng.
- Video thành phẩm dùng đường dẫn `/api/films/<mã>/video/<tên phim>.mp4` để nút tải của trình phát đặt đúng tên phim.
- `components/mds/MUpload.vue`: đã sửa `@click.stop` trên input (bẫy #11) và thêm prop tuỳ chọn `limitText` (1.3.0, chữ giới hạn dung lượng khi mỗi loại file có giới hạn khác nhau). Đây là chỗ duy nhất sửa file MDS gốc. Lưu ý: `remove`/`retry` phát **id** của mục, `oversized` phát **mảng File**.

### Chi tiết phim (1.3.0)

- **Lưu theo từng phần** (tab Kịch bản và giọng): Giọng đọc, Lời thoại, Cách đọc riêng mỗi phần có Lưu/Hủy + thẻ "Chưa lưu" riêng (`voiceDirty`, `linesDirty`, `pronDirty`); Lưu chỉ ghi phần đó (`saveVoice` PUT film `{voice, voiceSource}`, `saveLines` PUT script, `savePron` PUT film `{pronounce}`), không chạy gì. `load()` sau mỗi việc (`jobTick`) giữ nguyên phần đang sửa dở (`setDetail(x, keep)`).
- **Các lần góp ý** (1.2.7, `components/FeedbackHistory.vue`, tab Góp ý cho AI; TW: "khó theo dõi, cả AI đã làm gì sửa gì"): mỗi lần một dòng gọn (Lần n, trạng thái, giờ, "ra bản n", số file kèm, tóm tắt các ý) — bấm để mở. Mở ra: từng ý TW nêu → AI đã làm gì (dấu đã sửa/một phần/chưa làm được) + "Cần TW xác nhận"; lần cũ chưa có kết quả theo ý thì hiện góp ý thành gạch đầu dòng và nguyên văn câu trả lời AI (bỏ ** và ``). Nút "Xem bản n" (về tab Phim, mở bản đó trên trình phát) và "Gửi lại" (chép góp ý lên ô nhập). Mặc định mở lần mới nhất.
- **Lưu từng câu** (09/12, TW muốn nút Lưu nằm ngay cạnh chỗ vừa sửa): câu đã sửa mà chưa lưu (`lineDirty`, so với `d.lines` theo id) có vạch cam bên trái (`.line-dirty`) và cụm "Chưa lưu · Hủy · Lưu" ngay dưới câu. `saveLine(i)` gửi `PUT /script` với lời thoại đã lưu + riêng câu đó (các câu khác đang sửa dở giữ nguyên trên trang); khi đã thêm/xoá/đổi thứ tự câu (`sameOrder` sai) thì Lưu ở câu lưu cả lời thoại. `resetLine(i)` trả câu về bản đã lưu (câu mới thêm: bỏ câu). Đầu mục vẫn có "Hủy tất cả / Lưu tất cả".
- **Chặn dựng khi chưa lưu**: Dựng lại / Áp dụng / Gửi AI sửa đi qua `guarded()`: còn phần chưa lưu thì hộp "Còn thay đổi chưa lưu" (Hủy · "Lưu tất cả rồi dựng"); rời trang khi còn phần chưa lưu thì trình duyệt hỏi (`beforeunload`).
- **Băng "Đã lưu nhưng phim chưa cập nhật"** (tab Phim và Kịch bản) theo `detail.pending`, nút "Áp dụng vào phim" chạy `voice` hoặc `replan`.
- **Lịch sử bản dựng**: `components/VersionHistory.vue` (Xem · Dùng bản này (hỏi lại) · Tải về · Xoá (hỏi, khoá với bản đang dùng)). Trình phát có dải "Đang dùng bản N" hoặc "Đang xem bản N — chưa phải phim chính · Về bản đang dùng · Dùng bản này"; khung Thông tin có dòng "Bản đang dùng".
- **Đính kèm khi góp ý**: `components/FixAttachments.vue` (MUpload vào nháp, mỗi video một MSelect "Để AI xem tham khảo" / "Thay cho bản quay: X"; phim chỉ có một file quay thì mặc định thay). Gửi góp ý kèm `attachments: [{name, replace}]`.

## Nhánh Beta 22/12 — form phim và Thiết lập

- Form phim: ô "TW thực hiện" bắt buộc (MCombobox `allow-create create-on-blur`, danh sách từ `/api/team`, phim mới tự điền "TW của máy này" TRƯỚC `markClean` để mở form rồi rời không bị hỏi). Ô "Yêu cầu, góp ý cho AI" cuối mục Kịch bản (gợi ý theo loại phim). Mục Giọng đọc có "Lời đọc lấy từ" VieNeu / Voice thu sẵn (MUpload, `pendingVoice`, lỗi `voiceErr`). Mục che có thêm 3 ô (lặp theo `MASKS`). Mục xuất bản: Drive là dòng cố định "luôn đẩy" kèm thẻ Đã/Chưa kết nối; chưa kết nối thì chân form báo đỏ + link "Kết nối" (`#/settings?tab=connect`) và khoá "Lưu và dựng phim".
- `FeedbackHistory.vue`: mục `initial` hiện "Khi tạo phim", thẻ "Yêu cầu khi tạo phim".
- Trang phim tab Phim: chưa kết nối Drive chung thì có thẻ cảnh báo ngay đầu tab (`data-section="drive-required"`), không chỉ toast khi bấm Dựng phim.
- `FilmForm.vue`: `pendingVoice` phải khai báo TRƯỚC `watch` đọc nó (bẫy #72). Nút × ở file voice đã tải lên từ trước không xoá file, chỉ báo cách thay/bỏ (`removeVoice`).
- `Settings.vue`: link "Mở Sheet danh sách TW (N TW)" hiện cả khi chưa kết nối Drive (`data-section="team-source"`). Icon phải có trong `iconRegistry.generated.js` (icon `table` không có → dùng `chart-bar`).
- Trang phim tab Xuất bản: câu thư mục Drive chung, dòng trạng thái Sheet tổng hợp (đã ghi / lần đăng thứ N / lỗi + "Đẩy lại").
- `Settings.vue` thẻ Google Drive: ô "TW của máy này" + nút Lưu (`PUT /api/settings { tw }`), link Sheet tổng hợp và thư mục chung, lỗi đọc Sheet.

## Nhánh Beta 29/12 — phim Sự kiện, PR

- `FilmForm.vue`: chọn loại Sự kiện/PR thì hiện mục "Phong cách phim" (phong cách, trần credit, mở OneAI đăng nhập) và "Tư liệu hình" (link Figma/Drive + các nguồn sẵn có). Ẩn mục chỉ dành cho phim bám bản quay.
- `FilmDetail.vue`: thêm tab "Phân cảnh" (`?tab=scenes`), thẻ trạng thái "Chờ duyệt".
- `components/SceneBoard.vue`: nhãn phong cách cạnh ý tưởng của phim, nút duyệt hai chốt, credit, tư liệu thiếu và câu hỏi của AI, nhân vật chuẩn, từng cảnh (sửa lời, góp ý riêng, ngăn sửa cảnh quay, làm lại ảnh/video). Lời đọc sửa chưa lưu thì khoá nút duyệt.
- `Settings.vue` › Kết nối: thẻ Figma.
