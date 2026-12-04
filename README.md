# TW Film Agent

Ứng dụng chạy trên máy tính để đội Technical Writer (TW) của MISA dựng phim hướng dẫn sử dụng từ bản quay màn hình, không cần biết kỹ thuật.

- Phía trên là trang web theo MISA Design System (desktop) tại địa chỉ cố định **http://localhost:4720**.
- Phía dưới là bộ lệnh CLI (`node tools/phim.mjs`) làm các bước: nhận nguồn, xem video, viết hoặc tách lời thoại, sinh giọng đọc VieNeu, lập kế hoạch hình bằng AI, render bằng Remotion, đẩy lên Google Drive/Vimeo.
- AI chạy bằng **Claude Code** đăng nhập trên máy (không cần API key).
- Điều khiển từ xa qua **Telegram**. Có thể tự chạy ngay khi bật máy, không cần đăng nhập Windows.
- Chạy thẳng trên máy, **không dùng Docker**.

## Cài đặt (Windows)

Máy mới chỉ cần mạng và quyền cài phần mềm (winget có sẵn trên Windows 10/11). Có hai cách, kết quả như nhau.

### Cách 1: bộ cài .exe (dễ nhất)

1. Tải file **`TWFilmAgent-Setup-<phiên bản>.exe`** ở [Releases](https://github.com/tuannhh/phim-HDSD-tw/releases/latest) (repo riêng tư: cần tài khoản GitHub có quyền), hoặc chép file từ máy khác, rồi bấm đúp.
2. Bộ cài kiểm tra máy trước. Máy dưới mức tối thiểu thì báo không cài được; dưới mức khuyến nghị thì hỏi có cài tiếp không.

   | | Tối thiểu | Khuyến nghị |
   |---|---|---|
   | Windows | 10 bản 1809 trở lên, 64-bit | Windows 11 |
   | RAM | 8 GB | 16 GB |
   | CPU | 4 luồng | 8 luồng |
   | Ổ trống ở thư mục cài | 15 GB | 30 GB |

3. Chọn **thư mục cài**. Mặc định là `TWFilmAgent` ở ổ (không phải ổ C) còn nhiều chỗ trống nhất, ví dụ `E:\PhimHDSD`; đổi được sang chỗ khác. Ứng dụng, phim đang làm, phim thành phẩm, VieNeu-TTS và model giọng đọc đều nằm trong thư mục này.
4. Bấm **Cài đặt**. Sau khi chép file, một cửa sổ lệnh mở ra để cài phần còn lại (bảng dưới) và đọc thử một câu bằng VieNeu. Đừng đóng cửa sổ đó.
5. Mở ứng dụng bằng biểu tượng **TW Film Agent** (menu Start hoặc màn hình nền). Lần đầu bấm **Đăng nhập Claude Code**.

Bộ cài có sẵn: mã nguồn, logo sản phẩm, font, mẫu 23 giọng, kho intro/outro/tag "Dữ liệu mẫu" của MISA, **Remotion** (thư viện npm đã cài, giao diện web đã build, trình duyệt render chrome-headless-shell), **ffmpeg** (bản release mới nhất lúc đóng gói, bản full của gyan.dev), **VieNeu-TTS** (Python 3.12 riêng và thư viện, không cần uv hay git để cài) và **model giọng đọc**. Khi cài chỉ còn tải Node.js, git và Claude Code. Cài bản mới: chạy bộ cài mới vào đúng thư mục cũ; phim và model được giữ, VieNeu, ffmpeg, thư viện npm và giao diện web được thay bằng bản kèm bộ cài. Gỡ cài đặt (Settings › Apps) giữ lại `data\`, `output\`, `hf-cache\`.

Đóng gói bộ cài (trên máy có mã nguồn, Inno Setup 6, git và uv):

```powershell
$env:PHIM_BUILD_DIR = 'D:\phim-hdsd-build'
npm run build:installer
```

Script cài thư viện npm theo `package-lock.json` (`npm ci`, gồm Remotion), build giao diện web, tải trình duyệt render của Remotion, tải ffmpeg release mới nhất (kiểm SHA-256), dựng VieNeu `VIENEU_TAG` (trong `tools/vieneu-setup.mjs`), tải model, đọc thử một câu rồi đóng gói (bộ cài khoảng 0,9 GB). Phần tải về giữ ở `<PHIM_BUILD_DIR>\cache`. Đặt `PHIM_BUILD_DIR` ra ngoài thư mục Google Drive đồng bộ; mặc định là `dist-installer\` trong thư mục ứng dụng.

Phát hành bản mới: tăng `version` trong `package.json`, commit, push, đóng gói, rồi đưa lên Releases:

```powershell
gh release create v1.1.1 D:\phim-hdsd-build\TWFilmAgent-Setup-1.1.1.exe --title "TW Film Agent 1.1.1" --notes "Thay đổi chính…"
```

### Cách 2: clone từ GitHub

1. Tải mã nguồn về thư mục bạn chọn, ở ổ nào cũng được (repo riêng tư, cần tài khoản GitHub có quyền):

   ```powershell
   git clone https://github.com/tuannhh/phim-HDSD-tw.git E:\PhimHDSD
   ```

   Máy chưa có git thì tải file zip của repo trên GitHub rồi giải nén vào đó.
2. Bấm đúp **`setup.cmd`** trong thư mục đó. Lần đầu script hỏi **thư mục lưu dữ liệu** (Enter = ngay trong thư mục ứng dụng). Sau đó script tự cài mọi thứ còn thiếu, chạy lại bao nhiêu lần cũng được.
3. Bấm đúp **`start.cmd`**. Trình duyệt mở http://localhost:4720. Bấm **Đăng nhập Claude Code** ở lần đầu.

### Những gì được cài

| Thành phần | Bộ cài .exe | Cách 2 (setup.cmd) |
|---|---|---|
| Node.js LTS, git | winget | winget |
| ffmpeg (bản full, có rubberband) | có sẵn (`bin\`) | winget |
| uv | không cần | winget |
| Claude Code | npm | npm |
| Thư viện Remotion, giao diện web | có sẵn (`node_modules\`, `web\dist\`) | `npm install`, `npm run build:web` |
| Trình duyệt render của Remotion (~100 MB) | có sẵn (`node_modules\.remotion\`) | `doctor --fix` |
| VieNeu-TTS (Python 3.12, thư viện), model v3 Turbo | có sẵn (`VieNeu-TTS\`, `hf-cache\`) | `tools/vieneu-setup.mjs`: git clone đúng `VIENEU_REF`, `uv sync`, tải model |
| Intro/outro mẫu MISA, tag "Dữ liệu mẫu" | có sẵn | tải từ kho misa-video-assets |
| Logo sản phẩm, font Inter, mẫu 23 giọng nghe thử | có sẵn trong repo | có sẵn trong repo |

Cuối cùng setup đọc thử một câu bằng VieNeu (`node tools/vieneu-setup.mjs --test`) để chắc giọng đọc và ffmpeg chạy được. Bộ cài .exe mất khoảng 10 phút; cách 2 lâu hơn vì phải tải VieNeu và model (~1,6 GB). Kiểm tra máy bất cứ lúc nào:

```powershell
node tools/doctor.mjs
```

Thêm `--fix` để tự sửa những gì sửa được.

Không đi kèm (là dữ liệu riêng của từng máy): phim đã làm, giọng đã clone, kết nối Google Drive/Vimeo/Telegram.

### Thư mục lưu dữ liệu

- Đổi ở **Thiết lập › Thư mục và kho logo**: thư mục phim thành phẩm, dữ liệu làm việc, model giọng đọc, VieNeu-TTS.
- Hoặc bằng lệnh, đặt cả ba thư mục `data`, `output`, `hf-cache` vào một chỗ:

  ```powershell
  node tools/folders.mjs "E:\PhimHDSD"
  ```

  Chạy `node tools/folders.mjs` không kèm thư mục để xem thư mục đang dùng.
- Đổi thư mục dữ liệu không tự chuyển phim cũ: chép thư mục `data` cũ sang chỗ mới rồi khởi động lại ứng dụng.

### VieNeu-TTS

- Ứng dụng dùng VieNeu theo thứ tự: chỉ định ở **Thiết lập › Thư mục và kho logo › Thư mục VieNeu-TTS** (hoặc biến `VIENEU_DIR`), `VieNeu-TTS\` trong thư mục ứng dụng (bộ cài kèm sẵn, hoặc setup cài vào đây; không đưa lên GitHub), `D:\MISA-project\vieneu-tts\VieNeu-TTS`, cạnh thư mục ứng dụng.
- Bản kèm bộ cài có Python riêng trong `VieNeu-TTS\.python`. Chuyển thư mục ứng dụng sang chỗ khác thì chạy `node tools/doctor.mjs --fix`: doctor sửa `.venv` cho đúng chỗ mới.
- Đọc thử một câu: `node tools/vieneu-setup.mjs --test`.
- Model lưu ở thư mục model giọng đọc đã chọn. Bỏ trống thì dùng chỗ có model đọc được, xét lần lượt: biến `HF_HOME`, `hf-cache\` trong thư mục ứng dụng (bộ cài chép sẵn), `D:\hf-cache`, `~\.cache\huggingface`. Không chỗ nào có thì tải về `hf-cache\` trong thư mục ứng dụng. Bản model hỏng (file không đọc được) bị bỏ qua.
- Cài riêng VieNeu: `node tools/vieneu-setup.mjs`.

## Dùng hằng ngày

1. **Phim › Thêm phim**. Điền:
   - sản phẩm (logo tự lấy theo sản phẩm);
   - tên phim;
   - thư mục hoặc link Google Drive chứa bản quay màn hình, và tên file video (bỏ trống thì lấy tất cả video trong thư mục, ghép theo tên; nhiều file cách nhau bằng dấu `;`);
   - link trang help;
   - kịch bản: dán, tải file Excel/Word, nhập **đường dẫn thư mục + tên file** kịch bản trên máy (file Excel nhiều sheet: chọn **sheet kịch bản** từ danh sách hoặc gõ tên; để trống thì đọc mọi sheet), hoặc bấm **Sinh kịch bản hướng dẫn** từ trang help. Không nhập gì thì ứng dụng tự lấy file kịch bản nằm cùng thư mục bản quay;
   - giọng đọc;
   - tuỳ chọn hiển thị: nhãn "Dữ liệu mẫu", phụ đề, **nền phía sau thẻ tóm tắt/các bước** (phủ trắng nhẹ, không phủ, hoặc đậm), **che thông tin** (ảnh mặt người, email chỉ che phần tên, số điện thoại chỉ che 4 số cuối, mật khẩu/OTP, số tài khoản/mã QR; bỏ chọn hết thì không che), nhạc nền;
   - nơi đẩy lên.
2. Bấm **Lưu và dựng phim**. Có thể đóng trang, việc vẫn chạy. Dải dưới cùng hiện tiến độ.
3. Xem phim ở trang chi tiết:
   - **Kịch bản và giọng**: sửa lời, nghe từng câu, sửa cách đọc, đổi giọng rồi bấm "Lưu và sinh lại giọng". Ứng dụng chỉ sinh lại câu đã đổi. Nếu hình không đổi thì chỉ render lại phần tiếng.
   - **Góp ý cho AI**: viết góp ý như góp ý cho người dựng; AI sửa và dựng lại.
   - **Xuất bản**: đẩy lên Google Drive hoặc Vimeo (đặt tiêu đề, mô tả, quyền xem). Đẩy lại sẽ giữ nguyên link.
4. **Nghe thử giọng**: câu mẫu của 23 giọng VieNeu có sẵn trong repo (`assets/voice-samples`), bấm là nghe ngay; bấm lần nữa để dừng. Nút hiện giây đang phát; nếu giây chạy mà không nghe tiếng, kiểm tra tab có bị tắt tiếng và âm lượng Windows.
5. **Thống kê token**: menu trái › Thống kê token cho biết mỗi lần dựng phim tốn bao nhiêu token Claude (và quy đổi theo giá API), theo bước và theo phim; bấm "Tải CSV" để gửi số liệu. Dùng để ước lượng gói tài khoản Claude cho từng TW. Khối "Hạn mức gói Claude" cho biết mỗi phim dùng mấy % khung 5 giờ và khung tuần, và dựng được khoảng bao nhiêu phim với gói Pro (20 USD), Max 5x (100 USD), Max 20x (200 USD). Số quy đổi chỉ có sau khi đã dựng phim trên máy đăng nhập gói Pro hoặc Max; khi đo, để máy chỉ dựng phim.
6. **Giọng đọc › Clone giọng mới**: tải file ghi âm 3–8 giây của một người nói, đặt tên để dùng cho các phim sau.

### Telegram

**Thiết lập › Kết nối › Telegram**:

1. Tạo bot bằng @BotFather, dán mã bot vào ô.
2. Gửi `/start <mã 6 số>` cho bot.

Các lệnh trên bot:

| Lệnh | Việc làm |
|---|---|
| `/phim` | Danh sách phim, có nút dựng, gửi phim, góp ý sửa, đổi giọng, đẩy Drive/Vimeo |
| `/moi` | Tạo phim mới |
| `/trangthai` | Việc đang chạy |
| `/dung` | Dừng việc đang chạy |
| `/giup` | Hướng dẫn |

### Tự khởi động

**Thiết lập › Tự khởi động**:

- **Chạy ngay khi bật máy**: dùng tác vụ Task Scheduler "Phim HDSD TW" (tên cũ, giữ nguyên để máy đã cài không mất chế độ này) kiểu S4U, không lưu mật khẩu. Windows hỏi quyền quản trị một lần. Sau đó chỉ cần bật nguồn máy là điều khiển được từ Telegram.
- **Tự mở khi đăng nhập Windows**: phương án dự phòng.

## Cấu hình máy và tốc độ

Ứng dụng được thiết kế cho máy tầm trung: i5 thế hệ 10, RAM 16 GB, có hoặc không có GPU rời.

- **Render**: số luồng tự chọn theo CPU/RAM, tối đa 8 luồng, mỗi luồng cần khoảng 1,6 GB RAM. Máy 16 GB dùng 4 luồng. Có GPU thì dùng ANGLE; không có GPU thì chọn SwANGLE ở Thiết lập › Máy và hiệu năng. Chọn mức nén "Nhanh" khi máy yếu.
- **Giọng đọc**: VieNeu chạy trên CPU, khoảng 1 giây xử lý cho 1 giây lời. Chỉ câu đã đổi mới phải đọc lại.
- **Song song**: sinh giọng và AI lập kế hoạch hình chạy cùng lúc.
- **Sửa nhanh**: sửa lời mà độ dài vừa chỗ cũ thì chỉ render lại phần tiếng (vài giây).
- **Hàng đợi**: mỗi lúc chỉ chạy một việc nặng để máy không quá tải.

Đo thực tế trên máy phát triển (i7-12700K, RTX 3050, 8 luồng), phim Zimbra dài 2 phút 31 giây:

| Bước | Thời gian |
|---|---|
| Giọng đọc 22 câu | 2 phút 17 giây |
| Render | 13 phút (785 giây) |

Máy i5 thế hệ 10 dự kiến chậm hơn 2–2,5 lần.

## Lệnh CLI

```text
node tools/phim.mjs list
node tools/phim.mjs new --product "AMIS Lịch" --title "Kết nối Zimbra" --source "D:\Quay\zimbra" [--source-file "b1.mp4; b2.mp4"] [--script "D:\Kich ban" --script-file "zimbra.xlsx" --script-sheet "Kịch bản"]
node tools/phim.mjs <mã> make | script [tw|help] | voicefix | fix "góp ý" | render | publish drive|vimeo
node tools/phim.mjs <mã> check | stills s3 12.5 | frame 63.2 [x,y,w,h]   (công cụ AI dùng khi lập kế hoạch hình)
node tools/doctor.mjs [--fix]
node tools/build-voice-samples.mjs [--force]   (sinh lại file Nghe thử của giọng có sẵn, khi đổi câu mẫu hoặc thêm giọng)
node tools/autostart.mjs status | on | off | boot-on | boot-off
```

## Dữ liệu và bảo mật

- **Phim đang làm**: `data/projects/<mã phim>/`.
- **Giọng clone**: `data/voices/`.
- **Kho logo**: `data/assets/` (tải từ kho misa-video-assets). Bản sao logo sản phẩm kèm repo ở `assets/logos/`, dùng khi chưa tải kho hoặc kho thiếu file.
- **Phim thành phẩm**: `output/<sản phẩm>/`.
- Đổi các thư mục này ở **Thiết lập**.
- **Mã bí mật** (token Telegram, Vimeo, Google) nằm ở `%USERPROFILE%\.config\phim-hdsd-tw\`, ngoài repo. Không bao giờ trả các mã này về trình duyệt.
- **Truy cập**: máy chủ chỉ nghe ở `127.0.0.1`. Máy chủ kiểm tra Host/Origin và yêu cầu header `x-phim: 1` cho mọi lệnh ghi.
- **Xoá phim**: phim bị chuyển vào `data/.thung-rac`, không xoá hẳn.

Tài liệu kỹ thuật đầy đủ nằm trong [memory-bank/](memory-bank/README.md).
