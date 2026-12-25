# 07 — Cài đặt và vận hành

> **Tên ứng dụng (12/2026): TW Film Agent** (HDSD chỉ là một loại phim). Tên hiển thị, shortcut, bộ cài `TWFilmAgent-Setup-<phiên bản>.exe`, thư mục cài mặc định `TWFilmAgent` đã đổi. GIỮ NGUYÊN các định danh nội bộ để máy đã cài chạy tiếp: tác vụ Task Scheduler "Phim HDSD TW", `~/.config/phim-hdsd-tw`, `phim-hdsd-tw.vbs`, tên package, thư mục Drive "Phim HDSD TW", AppId của bộ cài. Bộ cài xoá shortcut tên cũ ([InstallDelete]); cập nhật qua trình tự cập nhật thì shortcut cũ vẫn giữ tên cũ tới lần cài bằng bộ cài.

## Cài đặt trên Windows

- `setup.cmd` → `tools/windows/setup.ps1`. Tham số: `-Yes` (không hỏi), `-DataDir <thư mục>` (chỉ áp dụng khi máy chưa chọn thư mục dữ liệu), `-Autostart` (bật tự mở khi đăng nhập), `-FromInstaller` (bộ cài gọi: dừng cho đọc thông báo; lỗi thì chờ Enter). Clone repo về rồi chạy là đủ:
  0. Thư mục lưu dữ liệu (`tools/folders.mjs`): lần đầu hỏi một thư mục gốc, đặt `<gốc>\data`, `<gốc>\output`, `<gốc>\hf-cache` vào `settings.json`. Đã chọn rồi (hoặc TW đổi ở Thiết lập) thì giữ nguyên.
  1. Node.js và git: dùng bản kèm bộ cài (`runtime\node`, `runtime\git`); chỉ bản clone repo (không có `runtime`) mới cài bằng winget khi thiếu. ffmpeg (Gyan, bản full có rubberband; bỏ qua khi có `<ứng dụng>\bin\ffmpeg.exe` kèm bộ cài), uv (bỏ qua khi có VieNeu kèm bộ cài `VieNeu-TTS\.python`). Claude Code: `npm install -g --prefix runtime\claude @anthropic-ai/claude-code` bằng npm kèm bộ cài (lỗi mạng thì chỉ cảnh báo, cài lại bằng "cài lại thành phần"). Claude Code KHÔNG đóng gói sẵn vì giấy phép của Anthropic không cho phát hành lại trong bộ cài công khai.
  2. `npm install`, sau đó `npm run build:web`. Bỏ qua khi có `node_modules\.phim-bundled` và `web\dist\index.html` (bộ cài .exe kèm sẵn).
  3. `node tools/doctor.mjs --fix`:
     - trình duyệt render Remotion (tự giải nén bằng `tar` nếu bước giải nén của Remotion treo);
     - VieNeu-TTS (`tools/vieneu-setup.mjs`): `relocate()` sửa `home` trong `.venv/pyvenv.cfg` của bản mang theo được và thay `python.exe` trampoline của uv bằng `python.exe` + DLL thật của `.python` (bẫy #28), `works()` thử `import vieneu` thật. Bản kèm bộ cài (có `.python`, không có `.git`) không chạy được thì báo lỗi, không tự xoá. Bản khác không chạy được thì clone `pnnbao97/VieNeu-TTS` đúng commit `VIENEU_REF` vào `<ứng dụng>/VieNeu-TTS` (gitignore), `uv sync`, nạp thử `Vieneu()` để tải model v3 Turbo về `hfHome()`;
     - kho intro/outro/tag "Dữ liệu mẫu" (misa-video-assets).
  4. Đọc thử một câu (`node tools/vieneu-setup.mjs --test` → `smokeTest()`: đúng đường đi `tts_lines.py`, dùng cả ffmpeg). Lỗi thì setup báo chưa xong.
  5. Hỏi có bật tự khởi động không.
- Có sẵn trong repo: logo sản phẩm (`assets/logos`), font (`remotion/fonts-inline.json`, Inter của giao diện), mẫu nghe thử 23 giọng (`assets/voice-samples`), hiệu ứng âm (`assets/sfx`).
- Không đi kèm repo: `data/` (phim, giọng clone, kho tải về), cấu hình và mã bí mật ở `PHIM_CONFIG_DIR`.
- VieNeu-TTS: ứng dụng tìm ở `VIENEU_DIR`, `./VieNeu-TTS`, `D:/MISA-project/vieneu-tts/VieNeu-TTS`, `../VieNeu-TTS` (thư mục có `.venv`). Đổi bản VieNeu: sửa `VIENEU_TAG` + `VIENEU_REF` (`tools/vieneu-setup.mjs`), đóng gói lại (bước đóng gói tự đọc thử một câu).
- ffmpeg kèm bộ cài ở `<ứng dụng>/bin` (gitignore `/bin/`): `platform.mjs` đưa thư mục này lên ĐẦU PATH khi có `ffmpeg.exe`, thắng bản cài ngoài.
- `start.cmd`: chạy máy chủ ẩn nếu cổng 4720 chưa mở, rồi mở trình duyệt. PATH chưa có `node` (vừa cài Node xong) thì dùng `%ProgramFiles%\nodejs\node.exe`.
- Thư mục model giọng đọc `hfHome()` (`config.mjs`): biến `HF_HOME` › Thiết lập `modelDir` › chỗ có model dùng được (`hasModel()`: mở, đọc được mọi file trong snapshot), xét lần lượt `<ứng dụng>/hf-cache` (bộ cài chép sẵn), `D:/hf-cache` của máy gốc, `~/.cache/huggingface` › `<ứng dụng>/hf-cache` (gitignore). Mọi script Python của VieNeu chạy với `pyEnv()` để dùng đúng thư mục này. `setBaseDir` đặt `modelDir = <gốc>\hf-cache` khi chỗ đó có model; chưa có mà máy có model dùng được ở chỗ khác thì không đặt (khỏi tải lại ~1 GB). Bẫy #29.

## Bộ cài .exe (`installer/phim-hdsd-tw.iss`)

- Đóng gói: `npm run build:installer` (`tools/windows/build-installer.mjs`, cần Inno Setup 6, git, uv). Thư mục build: biến `PHIM_BUILD_DIR` (máy gốc dùng `D:\phim-hdsd-build`, ngoài vùng Google Drive đồng bộ), mặc định `dist-installer/`. Các bước:
  1. Chép file git theo dõi và file mới chưa bị .gitignore vào `stage/app`, `<dữ liệu>/assets` (kho logo/intro/outro, kể cả `.git`) vào `stage/data`.
  2. Thư viện npm: `npm ci` trong `stage/app` (gọi `npm-cli.js` bằng node, Node 20+ không spawn thẳng `npm.cmd`), `npm run build:web`, trình duyệt render của Remotion (`ensureBrowser()`, giữ ở `cache/remotion-browser-<bản Remotion>`) → `node_modules/.remotion/chrome-headless-shell`, ghi dấu `node_modules/.phim-bundled`.
  3. ffmpeg: đọc bản mới nhất ở `gyan.dev/ffmpeg/builds/release-version`, tải `ffmpeg-release-full.7z`, so SHA-256 với file `.sha256` của gyan.dev, giải nén bằng tar.exe của Windows (đọc được 7z), giữ `ffmpeg.exe`, `ffprobe.exe` + giấy phép GPL → `cache/ffmpeg-<bản>`.
  4. VieNeu: `git clone --depth 1 --branch VIENEU_TAG`, đối chiếu `VIENEU_REF`, `buildPortable()` = `uv sync --no-editable --python 3.12` với `UV_PYTHON_INSTALL_DIR=<dir>/.python`, `UV_PYTHON_PREFERENCE=only-managed`, `UV_LINK_MODE=copy`, rồi `relocate()` thay trampoline → `cache/vieneu-<tag>` (Python riêng, không phụ thuộc máy build).
  5. Model: chạy `Vieneu()` với `HF_HOME=cache/hf`, rồi `smokeTest()` đọc thử một câu. Model trên Hugging Face có thể có bản mới giữa hai lần đóng gói: kho `cache/hf` sẽ có 2 snapshot và bộ cài phình thêm ~180 MB. Giữ nguyên model đã dùng: đặt `HF_HUB_OFFLINE=1` khi dựng và để `refs/main` trỏ đúng snapshot cũ.
  6. Gói tự cập nhật (từ 1.2.0): ghi `stage/app/.app-files.txt` (mọi file trừ `node_modules`), nén `PhimHDSD-TW-app-<bản>.tar.gz` (cả thư mục, `--exclude ./node_modules`: truyền danh sách file `-T` thì tar.exe của Windows hỏng tên tiếng Việt), `PhimHDSD-TW-modules-<12 ký tự đầu lockHash>.tar.gz` (node_modules + trình duyệt render; lock không đổi thì dùng lại file đã có), `update.json` `{ format:1, version, vieneuTag, remotion, lockHash, minFrom, app:{name,size,sha256}, modules:{…} }`.
  7. Node.js + Git cho máy TW: `nodeRuntime()` tải `node-<bản đang chạy>-win-x64.zip` từ nodejs.org, so SHA-256 với `SHASUMS256.txt` → `cache/node-<bản>`; `minGit()` đọc release mới nhất của git-for-windows trên GitHub, lấy `MinGit-<bản>-64-bit.zip`, so `digest` sha256 của asset → `cache/mingit-<bản>`. Thử riêng: `node tools/windows/build-installer.mjs --chi-runtime`.
  8b. Sheet danh sách TW: link để ở `<PHIM_BUILD_DIR>/team-sheet.txt` (hoặc biến `PHIM_TEAM_SHEET`) → bộ cài và gói app kèm `config/team-sheet.json`. Thiếu thì bộ cài vẫn đóng được, form chỉ có tên TW tự gõ (nhật ký đóng gói có dòng báo).
  8. OAuth client Google: đặt biến `PHIM_GOOGLE_OAUTH=<đường dẫn file JSON hoặc file ghi chú có một dòng JSON {"installed":…}>` trên máy đóng gói; bước đóng gói chỉ giữ client_id + client_secret, ghi `stage/app/config/google-oauth.json`. Không đặt thì bộ cài không kèm (TW tự dán ở Thiết lập). File và đường dẫn của nó không đưa vào repo (repo công khai).
  8b. Thư viện C++ cho VieNeu (1.2.8, bẫy #58): chép 5 DLL `vcruntime140*/msvcp140*` từ `VC\Redist\MSVC\<bản mới nhất>\x64\Microsoft.VC1xx.CRT` của Visual Studio (Build Tools) vào `stage/app/tools/py/vcrt` (~1 MB, đi trong gói app). Máy đóng gói phải có Visual Studio Build Tools (có sẵn ở máy gốc: 14.44.35112). Cùng thư mục Redist có `vc_redist.x64.exe` → ISCC `/DVcRedistSrc` → `{app}\runtime\vc_redist.x64.exe`. Lúc cài, `setup.ps1` → `doctor.mjs --fix` → `tools/vcredist.mjs`: msvcp140/vcruntime140 trong System32 thiếu hoặc dưới 14.40 thì chạy `vc_redist.x64.exe /install /quiet /norestart` qua UAC (bộ cài chạy quyền thường nên Windows hỏi quyền quản trị); không có file kèm (máy lên bản bằng tự cập nhật, chạy "cài lại thành phần") thì tải `https://aka.ms/vs/17/release/vc_redist.x64.exe`. Cả hai đều kiểm chữ ký Authenticode của Microsoft trước khi chạy. Từ chối UAC/lỗi chỉ là cảnh báo: VieNeu vẫn chạy nhờ bộ DLL đi kèm.
  9. ISCC với `/DFfmpegSrc /DVieneuSrc /DHfSrc /DNodeSrc /DNodeVer /DGitSrc /DGitVer` (và bản Remotion, ffmpeg, tag VieNeu cho trang chào). Bộ cài ~0,9 GB.
- Phát hành: GitHub Releases của repo (đang **công khai** — tự cập nhật hỏi API GitHub không cần đăng nhập; repo chuyển riêng tư thì máy TW báo "Chưa có bản phát hành"), tag `v<version>` trỏ đúng commit đã đóng gói. `gh release create --target` cần mã commit đầy đủ (mã rút gọn báo lỗi 422). Đính kèm: bộ cài `.exe`, `update.json`, gói app, gói modules (bắt buộc kèm khi lockHash khác bản trước; kèm luôn cho chắc). Ghi chú phát hành (Markdown) hiện trong ứng dụng ở Thiết lập › Phiên bản và cập nhật. **Chỉ giữ release mới nhất của mỗi kênh** (người dùng chốt 09/12/2026): phát hành bản chính thức mới xong và kiểm `releases/latest` thì xoá release chính thức cũ bằng `gh release delete <tag> --yes` (giữ tag), xoá bộ cài/gói app cũ trong `D:\phim-hdsd-build`. Không sao vì máy tự cập nhật chỉ đọc release mới nhất; gói modules phải đính kèm lại vào release mới (kể cả khi dùng lại). Kênh Beta giữ rc mới nhất của nó: ra rc mới thì xoá release rc cũ (giữ tag) và bộ cài/gói app rc cũ (đã làm khi ra rc.2, 09/12). v1.0.0 (fff1559) chưa kèm ffmpeg/VieNeu; từ v1.1.0 kèm sẵn; từ v1.2.0 có tự cập nhật, kèm Node.js + MinGit (máy không cần winget) và OAuth client Google. Bộ cài 1.2.0: 793 MB (Node.js v26.13.1, MinGit 2.56.1.2, ffmpeg 9.1, VieNeu v3.8.6, Remotion 4.0.290); gói app 7,3 MB, gói modules 147 MB. Đã phát hành v1.2.0 (04/12, tag trỏ da04d3c).

## Kênh phát hành: Beta và chính thức (từ 1.3.0-rc.1, `tools/channel.mjs`)

- Kênh suy ra từ số phiên bản trong `package.json`: có hậu tố `-rc.N` (ví dụ `1.3.0-rc.1`) là **beta**, còn lại là **stable** (chính thức). Biến `PHIM_CHANNEL=stable|beta` ghi đè (để test).
- Mỗi kênh có định danh riêng nên TW cài **song song** hai bản, dữ liệu cấu hình, cổng, tác vụ chạy nền không đụng nhau:

  | | Chính thức (giữ nguyên định danh cũ) | Beta |
  |---|---|---|
  | Tên | TW Film Agent | TW Film Agent Beta |
  | Cổng | 4720 | 5720 (từ rc.2; rc.1 dùng 4725 — vẫn nghe thêm 4725 để chuyển tiếp) |
  | Thư mục cấu hình | `~/.config/phim-hdsd-tw` | `~/.config/phim-hdsd-tw-beta` |
  | Tác vụ khi bật máy | "Phim HDSD TW" | "TW Film Agent Beta" |
  | Mục tự mở khi đăng nhập | `phim-hdsd-tw.vbs` | `tw-film-agent-beta.vbs` |
  | AppId Inno Setup | 94115128-44C9-498C-9A61-E7A392A68EC9 | 6F1D0C52-6A4B-4C1E-9E0B-2B7E5B1C8B21 |
  | Thư mục cài mặc định | `TWFilmAgent` | `TWFilmAgentBeta` |
  | Bộ cài | `TWFilmAgent-Setup-<bản>.exe` | `TWFilmAgent-Beta-Setup-<bản>.exe` |

- **Đổi cổng Beta 4725 → 5720** (09/12, người dùng: "Tạo cổng mới để dùng cho beta nhé. Tránh bị nhầm với chính thức"): 4725 sát 4720 dễ nhầm. Dải 5xxx = Beta (máy chủ thử của worktree beta: 5721, cấu hình preview "beta-wt"). Máy chủ Beta nghe thêm cổng cũ `legacyPorts` (`[4725]`, `tools/web/legacy-port.mjs`): `/api/health` trả như cổng chính kèm `movedTo`, trang khác chuyển 307 sang cổng mới, API khác 410; cổng cũ bận thì bỏ qua. Lý do: bẫy #51. Bỏ `legacyPorts` khi lên 1.3.0 chính thức (TW đều đã qua rc.2). Mô tả tác vụ khi bật máy vẫn ghi cổng cũ tới khi TW bật lại chế độ chạy khi bật máy — chỉ là chữ, tác vụ đọc cổng từ `channel.mjs`. Trang mở ở cổng mới là origin mới: mất localStorage cũ (dấu "đã xem bản mới" — hộp "Có bản mới" hiện lại một lần, và chế độ sáng/tối).
- `start.cmd` đọc cổng bằng `node tools\channel.mjs port`. `autostart.mjs` chỉ dừng máy chủ đang nghe đúng cổng của kênh mình hoặc tiến trình có ROOT/CONF_DIR của mình (bẫy #50).
- Tự cập nhật theo kênh: đọc `GET /repos/<repo>/releases?per_page=50`, giữ release cùng kênh (`channelOf`: pre-release + tag `-rc.N` → beta; release thường, tag không hậu tố → stable; bản nháp và tag khác bỏ qua). So bản theo semver có RC (`1.3.0 > 1.3.0-rc.9`, `rc.10 > rc.9`). `update.json` có `channel`; gói khác kênh bị từ chối (thiếu `channel` = stable). Máy 1.2.4 trở về trước hỏi `releases/latest` — GitHub không bao giờ trả pre-release ở đó, nên bản chính thức cũ không bao giờ nhận nhầm bản Beta.
- "Có gì mới": máy chủ trả `changes` = ghi chú của **mọi** bản cùng kênh mới hơn bản đang dùng (tối đa 10). Giao diện hiện hộp "Có bản mới X" một lần cho mỗi bản (nhớ theo kênh trong localStorage) và mục "Có gì mới so với bản … đang dùng" ở Thiết lập › Phiên bản.
- Ghi chú phát hành viết Markdown theo nhóm, giao diện tô màu theo tiêu đề: `### Tính năng mới`, `### Cải tiến`, `### Sửa lỗi`, `### Lưu ý`.
- Thử không cần GitHub: `PHIM_UPDATE_FEED` thêm được `releases.json` = `[{ version, notes, publishedAt }]` để giả lập nhiều bản.
- Phát hành Beta: `npm run build:installer` (kênh tự theo số bản), rồi `gh release create v<bản>-rc.N --prerelease --target <mã commit đầy đủ>`. Lên chính thức: gộp `beta` vào `main`, bỏ hậu tố (`1.3.0`), phát hành release thường (Latest). Ai làm gì: `11-coding-rules.md` mục "Nhánh, kênh Beta và bản chính thức".

- **Lên 2.0.0** (23/12/2026, người dùng: "phát hành bản beta thành bản chính thức r2.0.0, đảm bảo những người đang dùng bản r.1x update lên được"): `beta` gộp vào `main`, `package.json` 2.0.0 (`package-lock.json` giữ nguyên số bản như mọi lần để `lockHash` không đổi, máy 1.2.x chỉ tải gói app vài MB). `minFrom` vẫn 1.2.0: máy 1.2.x bấm Cập nhật; máy 1.0.x/1.1.x chưa có tự cập nhật nên chạy bộ cài. Bản 2.0.0 phải là **Latest** (bản ≤ 1.2.4 đọc `releases/latest`).
- **2.1.0** (23/12/2026, người dùng: "cập nhật tất cả vào bản phát hành chính thức"): lên thẳng từ `beta`, không qua RC; tag `v2.1.0` trỏ b431838; `lockHash` không đổi nên máy 2.0.x chỉ tải gói app ~8 MB. Đã thử tự cập nhật 2.0.1 → 2.1.0 trên bản cài tạm (cổng 4791). Đóng gói từ worktree cần `PHIM_DATA_DIR` (bẫy #76). `main` trên GitHub đã tiến tới bản này; repo chính trên máy gốc kéo về sau (mục 11 quy tắc 7).

## Tự cập nhật (`tools/updater.mjs`, `tools/apply-update.mjs`)

- Máy chủ hỏi danh sách release của kênh mình (bản ≤ 1.2.4: `releases/latest`) 20 giây sau khi mở rồi 6 giờ một lần (chỉ đọc, không tự tải); có bản mới thì nút "Tính năng mới" (loa) trên header có chấm đỏ, bấm vào mở Thiết lập › Phiên bản và cập nhật.
- Chỉ bản cài (không có `.git`) mới cập nhật; máy phát triển (`mode: git`) chỉ xem. Cần bộ cài đầy đủ khi `vieneuTag` đổi hoặc bản đang dùng < `minFrom` (nút tải bộ cài).
- Bấm Cập nhật → việc `update` trong hàng đợi (từ chối khi có việc khác): `jobs.lock()` không nhận việc mới; tải gói vào `<ứng dụng>/.cap-nhat/tai` (kiểm kích thước + SHA-256, lần sau dùng lại gói đúng), kiểm ổ trống, giải nén vào `.cap-nhat/<bản>` (và `modules-<bản>` nếu lock đổi), ghi `plan.json`, chép `apply-update.mjs` ra `.cap-nhat/apply.mjs`, mở nó bằng WMI `Win32_Process.Create` (ngoài job object của Task Scheduler — tác vụ dừng thì Windows tắt cả cây tiến trình), rồi `process.exit(0)` sau 1,5 giây.
- `apply-update.mjs` (chỉ dùng thư viện có sẵn của Node, không import file ứng dụng): chờ máy chủ cũ nhả cổng; chuyển file cũ (danh sách `.app-files.txt` cũ + mới) và cả thư mục `web/dist` vào `.cap-nhat/backup-<bản cũ>`, đưa file mới vào; không bao giờ đụng `data/ output/ hf-cache/ VieNeu-TTS/ bin/`; mở lại theo cách đang chạy (`PHIM_BOOT` → `schtasks /run`, `PHIM_AUTOSTART` + .vbs → wscript, còn lại → node ẩn, log `.cap-nhat/server.log`); chờ `/api/health` trả đúng bản mới (tối đa 2 phút; máy chủ tự mở thoát sớm thì biết ngay). Không lên → trả lại file cũ, mở lại bản cũ. Ghi `CONF_DIR/cap-nhat.json` và `.cap-nhat/apply.log`; thành công thì sửa `DisplayVersion` trong khoá gỡ cài đặt (chỉ khi `InstallLocation` trùng thư mục ứng dụng).
- Trang web hiện màn chờ, hỏi `/api/health` tới khi bản đổi thì tải lại trang; bản cũ quay lại → báo lỗi từ `cap-nhat.json`.
- Thử không cần GitHub: `PHIM_UPDATE_FEED=<thư mục có update.json, gói .tar.gz, notes.md>` trên một bản chép của ứng dụng (không có `.git`), cổng khác 4720/4730 (4730 là của Xưởng phim). Đã thử 04/12: 1.2.0 → 1.2.1 (~4 giây), bản hỏng 1.2.4 tự trả về 1.2.1 (~5 giây), luồng giao diện 1.2.1 → 1.2.3.
- Không cần quyền quản trị (`PrivilegesRequired=lowest`). Từ bản sau 1.1.1 không cần winget (Node.js, Git kèm bộ cài ở `{app}\runtime`; winget không đóng gói được vì là thành phần của Windows).
- Kiểm tra máy trước khi cài (`[Code]`): `MinVersion=10.0.17763` + `x64compatible`; RAM lắp đặt qua `GetPhysicallyInstalledSystemMemory` (dự phòng `GlobalMemoryStatusEx` làm tròn lên), chỉ so với mức tối thiểu 8 GB, không còn hỏi "nên có 16 GB" (bẫy #38); luồng CPU `NUMBER_OF_PROCESSORS` (dưới 4: không cài, dưới 8: hỏi); ổ trống ở thư mục chọn (dưới 15 GB: không cài, cài lại vào thư mục đã có VieNeu thì 11 GB; dưới 30 GB: hỏi). Kiểm ổ ở trang chọn thư mục và lại ở `PrepareToInstall` (chạy cả khi `/VERYSILENT`).
- Thư mục mặc định: `PhimHDSD` ở ổ không phải ổ hệ thống còn trống nhiều nhất (tối thiểu 15 GB), không có thì ổ hệ thống. TW đổi được ở trang chọn thư mục.
- `[InstallDelete]` xoá `{app}\VieNeu-TTS`, `{app}\bin`, `{app}\node_modules`, `{app}\web\dist` trước khi chép: bản kèm bộ cài thay hẳn bản cũ (kể cả bản tự clone, tự `npm install` của lần cài 1.0.x). Model `hf-cache` chỉ chép khi chưa có, giữ khi gỡ.
- Sau khi chép file: chạy `setup.ps1 -Yes -FromInstaller -DataDir {app}` (thêm `-Autostart` nếu chọn). Kho `data\assets` chỉ chép khi chưa có (`onlyifdoesntexist`), không gỡ khi gỡ ứng dụng.
- Biểu tượng menu Start/màn hình nền trỏ `start.cmd`; thêm mục "cài lại thành phần" trỏ `setup.cmd`. Icon `assets/app.ico` (cắt từ logo MISA).
- Gỡ: xoá `node_modules`, `web\dist`, `VieNeu-TTS`, `bin`, `runtime`, `.cap-nhat`; giữ `data`, `output`, `hf-cache`. Chạy `autostart.mjs off-mine`: chỉ xoá mục tự mở khi đăng nhập nếu nó trỏ đúng bản đang gỡ. Chế độ chạy khi bật máy phải tắt ở Thiết lập trước khi gỡ.
- Thử bộ cài trên máy đang dùng: đặt `PHIM_CONFIG_DIR` sang thư mục tạm trước khi chạy, không thì bộ cài ghi đè `settings.json` thật. Không đặt `HF_HOME` (che mất cách chọn thư mục model, bẫy #29); đổi tên tạm `<build>\cache\vieneu-<tag>` để chắc VieNeu chạy từ bản đã cài.
- `node tools/doctor.mjs`: kiểm tra Node, ffmpeg, Claude Code (cả trạng thái đăng nhập), thư viện, trình duyệt render, VieNeu và model v3 Turbo, bản build web, dung lượng ổ trống.

## Tự khởi động (`tools/autostart.mjs`)

| Chế độ | Cách làm | Khi nào chạy |
|---|---|---|
| Khi đăng nhập | File `phim-hdsd-tw.vbs` trong thư mục Startup, chạy ẩn `node tools/web/app-server.mjs` | Đăng nhập Windows |
| Khi bật máy | Task Scheduler "Phim HDSD TW", kiểu S4U (không lưu mật khẩu), trigger AtStartup. Tạo bằng `tools/windows/quan-tri.ps1` qua UAC | Bật nguồn máy, chưa cần đăng nhập |

- `boot-tw.mjs` đọc `<CONF_DIR>/chay-nen.json` (root, log, env PATH), đặt `PHIM_AUTOSTART=1` và `PHIM_BOOT=1`, ghi log ra file riêng, rồi mở máy chủ ngay trong tiến trình đó (không qua cmd.exe, để Task Scheduler dừng hoặc chạy lại đúng tiến trình). Khi máy chủ lên, Telegram báo "máy đã sẵn sàng".
- Máy chủ chạy kiểu này ở session 0: cửa sổ (đăng nhập Claude, Chrome, Explorer, UAC) phải mở qua `tools/desktop.mjs` (tác vụ tạm Interactive), nếu không người ngồi máy không thấy (bẫy #82).
- Kill-regex chỉ khớp `tools/(web/app-server|boot-tw).mjs`, nên không đụng tới Xưởng phim (`server.mjs`/`boot.mjs`).

## Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| PORT | Cổng máy chủ, mặc định 4720 (Beta: 5720). Đặt PORT thì máy chủ không nghe cổng cũ 4725 |
| PHIM_CONFIG_DIR | Thư mục cấu hình và mã bí mật, mặc định `~/.config/phim-hdsd-tw` (Beta: `phim-hdsd-tw-beta`) |
| PHIM_CHANNEL | Ép kênh `stable` hoặc `beta` (mặc định theo số bản) |
| PHIM_DATA_DIR, PHIM_OUTPUT_DIR | Ghi đè thư mục dữ liệu và thư mục thành phẩm |
| VIENEU_DIR | Thư mục VieNeu-TTS |
| HF_HOME | Ghi đè thư mục model VieNeu (mặc định xem `hfHome()` ở trên) |
| PHIM_GOOGLE_BASE | Ghi đè địa chỉ API Google (để test) |
| PHIM_AUTOSTART, PHIM_BOOT | Do `boot-tw.mjs` đặt |
| PHIM_UPDATE_REPO | Repo GitHub để tự cập nhật, mặc định `tuannhh/phim-HDSD-tw` |
| PHIM_UPDATE_FEED | Thư mục thay cho GitHub Release (thử tự cập nhật; thêm `releases.json` để giả lập nhiều bản) |

## Hiệu năng (máy tầm trung i5 thế hệ 10, RAM 16 GB)

- **Luồng render**: `perf()` chọn `min(8, số luồng CPU / 2, (RAM − 4) / 1,6)`. Máy 16 GB, 8 luồng CPU ra 4 luồng render.
- **Đồ hoạ**: ANGLE trên Windows. Máy không có GPU có thể chọn SwANGLE.
- **Mức nén x264**: fast = veryfast/crf 21, balanced = faster/18, quality = medium/17.
- **Đo được** trên i7-12700K, RTX 3050, 8 luồng, phim 151 giây (4536 khung):
  - giọng đọc 22 câu: 2 phút 17 giây;
  - render: 13 phút (785 giây, khoảng 5,8 khung/giây).
