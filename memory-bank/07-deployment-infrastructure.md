# 07 — Cài đặt và vận hành

## Cài đặt trên Windows

- `setup.cmd` → `tools/windows/setup.ps1`. Tham số: `-Yes` (không hỏi), `-DataDir <thư mục>` (chỉ áp dụng khi máy chưa chọn thư mục dữ liệu), `-Autostart` (bật tự mở khi đăng nhập), `-FromInstaller` (bộ cài gọi: dừng cho đọc thông báo; lỗi thì chờ Enter). Clone repo về rồi chạy là đủ:
  0. Thư mục lưu dữ liệu (`tools/folders.mjs`): lần đầu hỏi một thư mục gốc, đặt `<gốc>\data`, `<gốc>\output`, `<gốc>\hf-cache` vào `settings.json`. Đã chọn rồi (hoặc TW đổi ở Thiết lập) thì giữ nguyên.
  1. Cài bằng winget nếu thiếu: Node.js LTS, ffmpeg (Gyan, bản full có rubberband), git, uv. Claude Code cài bằng npm -g.
  2. `npm install`, sau đó `npm run build:web`.
  3. `node tools/doctor.mjs --fix`:
     - trình duyệt render Remotion (tự giải nén bằng `tar` nếu bước giải nén của Remotion treo);
     - VieNeu-TTS (`tools/vieneu-setup.mjs`): clone `pnnbao97/VieNeu-TTS` đúng commit `VIENEU_REF` vào `<ứng dụng>/VieNeu-TTS` (gitignore), `uv sync`, nạp thử `Vieneu()` để tải model v3 Turbo về `hfHome()`;
     - kho intro/outro/tag "Dữ liệu mẫu" (misa-video-assets).
  4. Hỏi có bật tự khởi động không.
- Có sẵn trong repo: logo sản phẩm (`assets/logos`), font (`remotion/fonts-inline.json`, Inter của giao diện), mẫu nghe thử 25 giọng (`assets/voice-samples`), hiệu ứng âm (`assets/sfx`).
- Không đi kèm repo: `data/` (phim, giọng clone, kho tải về), cấu hình và mã bí mật ở `PHIM_CONFIG_DIR`.
- VieNeu-TTS: ứng dụng tìm ở `VIENEU_DIR`, `D:/MISA-project/vieneu-tts/VieNeu-TTS`, `../VieNeu-TTS` hoặc `./VieNeu-TTS` (thư mục có `.venv`). Đổi bản VieNeu: sửa `VIENEU_REF` sau khi đã thử giọng.
- `start.cmd`: chạy máy chủ ẩn nếu cổng 4720 chưa mở, rồi mở trình duyệt. PATH chưa có `node` (vừa cài Node xong) thì dùng `%ProgramFiles%\nodejs\node.exe`.
- Thư mục model giọng đọc `hfHome()` (`config.mjs`): biến `HF_HOME` › Thiết lập `modelDir` › chỗ đã có model (`D:/hf-cache` của máy gốc, `~/.cache/huggingface`) › `<ứng dụng>/hf-cache` (gitignore). Mọi script Python của VieNeu chạy với `pyEnv()` để dùng đúng thư mục này. `setBaseDir` không đặt `modelDir` khi máy đã có model ở chỗ khác (khỏi tải lại ~1 GB).

## Bộ cài .exe (`installer/phim-hdsd-tw.iss`)

- Đóng gói: `npm run build:installer` (`tools/windows/build-installer.mjs`, cần Inno Setup 6). Chép file git theo dõi và file mới chưa bị .gitignore vào `dist-installer/stage/app`, chép `<dữ liệu>/assets` (kho logo/intro/outro, kể cả `.git`) vào `stage/data`, gọi ISCC. Ra `dist-installer/PhimHDSD-TW-Setup-<version>.exe` (~56 MB, gitignore). Phiên bản lấy từ `package.json`.
- Phát hành: GitHub Releases của repo (riêng tư), tag `v<version>` trỏ đúng commit đã đóng gói. `gh release create --target` cần mã commit đầy đủ (mã rút gọn báo lỗi 422). Bản đầu: v1.0.0 (commit fff1559).
- Không cần quyền quản trị (`PrivilegesRequired=lowest`); winget tự hỏi UAC khi cài Node.js/ffmpeg.
- Thư mục mặc định: `PhimHDSD` ở ổ không phải ổ hệ thống còn trống nhiều nhất (tối thiểu 10 GB), không có thì ổ hệ thống. TW đổi được ở trang chọn thư mục.
- Sau khi chép file: chạy `setup.ps1 -Yes -FromInstaller -DataDir {app}` (thêm `-Autostart` nếu chọn). Kho `data\assets` chỉ chép khi chưa có (`onlyifdoesntexist`), không gỡ khi gỡ ứng dụng.
- Biểu tượng menu Start/màn hình nền trỏ `start.cmd`; thêm mục "cài lại thành phần" trỏ `setup.cmd`. Icon `assets/app.ico` (cắt từ logo MISA).
- Gỡ: xoá `node_modules`, `web\dist`, `VieNeu-TTS`; giữ `data`, `output`, `hf-cache`. Chạy `autostart.mjs off-mine`: chỉ xoá mục tự mở khi đăng nhập nếu nó trỏ đúng bản đang gỡ. Chế độ chạy khi bật máy phải tắt ở Thiết lập trước khi gỡ.
- Thử bộ cài trên máy đang dùng: đặt `PHIM_CONFIG_DIR` sang thư mục tạm trước khi chạy, không thì bộ cài ghi đè `settings.json` thật.
- `node tools/doctor.mjs`: kiểm tra Node, ffmpeg, Claude Code (cả trạng thái đăng nhập), thư viện, trình duyệt render, VieNeu và model v3 Turbo, bản build web, dung lượng ổ trống.

## Tự khởi động (`tools/autostart.mjs`)

| Chế độ | Cách làm | Khi nào chạy |
|---|---|---|
| Khi đăng nhập | File `phim-hdsd-tw.vbs` trong thư mục Startup, chạy ẩn `node tools/web/app-server.mjs` | Đăng nhập Windows |
| Khi bật máy | Task Scheduler "Phim HDSD TW", kiểu S4U (không lưu mật khẩu), trigger AtStartup. Tạo bằng `tools/windows/quan-tri.ps1` qua UAC | Bật nguồn máy, chưa cần đăng nhập |

- `boot-tw.mjs` đọc `<CONF_DIR>/chay-nen.json` (root, log, env PATH), đặt `PHIM_AUTOSTART=1` và `PHIM_BOOT=1`, ghi log ra file riêng, rồi mở máy chủ ngay trong tiến trình đó (không qua cmd.exe, để Task Scheduler dừng hoặc chạy lại đúng tiến trình). Khi máy chủ lên, Telegram báo "máy đã sẵn sàng".
- Kill-regex chỉ khớp `tools/(web/app-server|boot-tw).mjs`, nên không đụng tới Xưởng phim (`server.mjs`/`boot.mjs`).

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| PORT | Cổng máy chủ, mặc định 4720 |
| PHIM_CONFIG_DIR | Thư mục cấu hình và mã bí mật, mặc định `~/.config/phim-hdsd-tw` |
| PHIM_DATA_DIR, PHIM_OUTPUT_DIR | Ghi đè thư mục dữ liệu và thư mục thành phẩm |
| VIENEU_DIR | Thư mục VieNeu-TTS |
| HF_HOME | Ghi đè thư mục model VieNeu (mặc định xem `hfHome()` ở trên) |
| PHIM_GOOGLE_BASE | Ghi đè địa chỉ API Google (để test) |
| PHIM_AUTOSTART, PHIM_BOOT | Do `boot-tw.mjs` đặt |

## Hiệu năng (máy tầm trung i5 thế hệ 10, RAM 16 GB)

- **Luồng render**: `perf()` chọn `min(8, số luồng CPU / 2, (RAM − 4) / 1,6)`. Máy 16 GB, 8 luồng CPU ra 4 luồng render.
- **Đồ hoạ**: ANGLE trên Windows. Máy không có GPU có thể chọn SwANGLE.
- **Mức nén x264**: fast = veryfast/crf 21, balanced = faster/18, quality = medium/17.
- **Đo được** trên i7-12700K, RTX 3050, 8 luồng, phim 151 giây (4536 khung):
  - giọng đọc 22 câu: 2 phút 17 giây;
  - render: 13 phút (785 giây, khoảng 5,8 khung/giây).
