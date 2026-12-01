# Phim HDSD TW

Ứng dụng chạy trên máy tính để đội Technical Writer (TW) của MISA dựng phim hướng dẫn sử dụng từ bản quay màn hình, không cần biết kỹ thuật.

- Phía trên là trang web theo MISA Design System (desktop) tại địa chỉ cố định **http://localhost:4720**.
- Phía dưới là bộ lệnh CLI (`node tools/phim.mjs`) làm các bước: nhận nguồn, xem video, viết hoặc tách lời thoại, sinh giọng đọc VieNeu, lập kế hoạch hình bằng AI, render bằng Remotion, đẩy lên Google Drive/Vimeo.
- AI chạy bằng **Claude Code** đăng nhập trên máy (không cần API key).
- Điều khiển từ xa qua **Telegram**. Có thể tự chạy ngay khi bật máy, không cần đăng nhập Windows.
- Chạy thẳng trên máy, **không dùng Docker**.

## Cài đặt (Windows)

1. Tải mã nguồn về ổ D, ví dụ `D:\MISA-project\phim-HDSD-tw`.
2. Cài VieNeu-TTS (giọng đọc tiếng Việt). Xem mục [Cài VieNeu-TTS](#cài-vieneu-tts).
3. Bấm đúp **`setup.cmd`**. Script này:
   - cài Node.js, ffmpeg và Claude Code nếu máy chưa có;
   - cài thư viện, trình duyệt render của Remotion, build giao diện và tải kho logo MISA;
   - hỏi có bật chế độ tự chạy khi bật máy không.
4. Bấm đúp **`start.cmd`**. Trình duyệt mở http://localhost:4720. Bấm **Đăng nhập Claude Code** ở lần đầu.

Kiểm tra máy bất cứ lúc nào bằng lệnh:

```powershell
node tools/doctor.mjs
```

Thêm `--fix` để tự sửa những gì sửa được.

### Cài VieNeu-TTS

Ứng dụng tự tìm VieNeu-TTS ở `D:\MISA-project\vieneu-tts\VieNeu-TTS`, hoặc thư mục `VieNeu-TTS` nằm cạnh/bên trong thư mục ứng dụng. Thư mục đó cần có `.venv\Scripts\python.exe`.

Nếu cài ở chỗ khác, khai báo trong **Thiết lập › Thư mục và kho logo › Thư mục VieNeu-TTS**. Cách cài VieNeu-TTS xem trong README của repo VieNeu-TTS: tạo `.venv` bằng `uv sync` và tải model VieNeu v3 Turbo.

Model nên lưu ở ổ D: đặt biến `HF_HOME=D:\hf-cache`.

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
4. **Nghe thử giọng**: câu mẫu của 25 giọng VieNeu có sẵn trong repo (`assets/voice-samples`), bấm là nghe ngay; bấm lần nữa để dừng. Nút hiện giây đang phát; nếu giây chạy mà không nghe tiếng, kiểm tra tab có bị tắt tiếng và âm lượng Windows.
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

- **Chạy ngay khi bật máy**: dùng tác vụ Task Scheduler "Phim HDSD TW" kiểu S4U, không lưu mật khẩu. Windows hỏi quyền quản trị một lần. Sau đó chỉ cần bật nguồn máy là điều khiển được từ Telegram.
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
