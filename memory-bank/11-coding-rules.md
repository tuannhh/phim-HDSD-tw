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

## Nhánh, kênh Beta và bản chính thức (người dùng chốt 09/12/2026)

Hai dòng phát triển, mỗi dòng có phiên Claude riêng (mục sidebar "TW Film Agent"):

| Dòng | Nhánh git | Chỗ làm | Phiên Claude | Phát hành |
|---|---|---|---|---|
| Beta (thử nghiệm) | `beta` | worktree `D:\phim-hdsd-build\wt-beta` | "TW Film Agent · Nhánh Beta" | GitHub Pre-release `vX.Y.Z-rc.N`, app "TW Film Agent Beta", cổng 5720 (máy chủ thử worktree: 5721) |
| Chính thức (ổn định) | `main` | repo chính `D:\MISA-project\phim-HDSD-tw` | 4 phiên loại phim: HDSD, Giới thiệu tính năng mới, PR, Sự kiện | release thường `vX.Y.Z` (Latest), app "TW Film Agent", cổng 4720 |

1. **Mọi thứ mới hoặc đang thử** (tính năng mới, thay đổi lớn, loại phim mới, ý tưởng TW đề xuất) làm trên `beta` trong phiên Nhánh Beta, kể cả khi nó thuộc một loại phim cụ thể. Phiên loại phim nhận yêu cầu kiểu này thì chuyển sang phiên Nhánh Beta, không làm tại chỗ.
2. **Phiên loại phim chỉ làm cho bản chính thức**: sửa lỗi TW gặp trên bản đang dùng, chỉnh nhỏ an toàn, trên `main` (hoặc nhánh ngắn tách từ `main`), phát hành bản vá `2.0.x`.
3. Sau mỗi bản chính thức, phiên Nhánh Beta gộp `main` vào `beta` để bản Beta có luôn các bản sửa lỗi.
4. **Lên chính thức**: TW dùng bản RC thấy ổn và người dùng đồng ý → phiên Nhánh Beta gộp `beta` vào `main`, bỏ hậu tố (`1.3.0-rc.N` → `1.3.0`), phát hành release thường. Từ đó các phiên loại phim làm tiếp trên bản mới.
5. Từ 23/12/2026 bản chính thức là **2.1.0** (nhiều nguồn quay, YouTube nhiều kênh + playlist, nghe thử giọng OneAI, thời gian làm phim; người dùng cho lên thẳng, không qua RC): bản vá của 4 phiên loại phim đánh số `2.1.x`, Beta đợt sau là `2.2.0-rc.N`; không đưa tính năng đang thử vào số bản chính thức.
   - Phiên loại phim bắt đầu việc mới từ `main` mới nhất (`git pull` rồi tách nhánh từ `main`). Các nhánh cũ `hdsd/1.2.x` và `tinh-nang/gioi-thieu` chỉ để tra cứu, không làm tiếp trên đó (thiếu toàn bộ code 2.0.0).
6. Ghi chú phát hành theo nhóm `### Tính năng mới` / `### Cải tiến` / `### Sửa lỗi` (thêm `### Lưu ý` khi cần) — ứng dụng hiện nguyên văn cho người dùng.
7. Repo chính là bản chạy thật của máy (cổng 4720, tác vụ "Phim HDSD TW" khi bật máy): đổi nhánh ở đó là đổi app đang chạy — sau khi đổi phải `npm run build:web` và khởi động lại máy chủ. Thử nghiệm làm ở worktree, không đổi nhánh repo chính.
8. Không phát hành gì khi người dùng chưa đồng ý.
9. **Bàn giao sau mỗi lần phát hành** (người dùng chốt 23/12/2026, áp dụng cả bản chính thức lẫn RC): nhánh nào chốt phát hành lên GitHub thì phiên đó bàn giao code sang mọi nhánh còn lại ngay, để các nhánh khác phát triển tiếp đã gồm code đã phát hành. Cách làm: gửi tin cho phiên Nhánh Beta và các phiên loại phim, ghi rõ commit, nội dung đổi và số bẫy; phiên đang giữ nhánh tự gộp.
   - RC của Beta (người dùng chốt 23/12/2026): **chỉ báo** cho các phiên loại phim, **chưa gộp** code RC vào `main`. Code đó vào `main` khi Beta lên chính thức (mục 4).

## Hoàn tất một thay đổi

- Chạy `node --check` cho các file `.mjs` đã sửa, build web, chạy lệnh CLI liên quan trên phim mẫu.
- Cập nhật `memory-bank/`: sửa tệp chuyên đề và `10-development-history.md`. Bẫy kỹ thuật mới ghi vào `09-technical-traps.md`.
