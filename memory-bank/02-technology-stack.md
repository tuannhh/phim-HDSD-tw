# 02 — Công nghệ

| Lớp | Công nghệ | Lý do |
|---|---|---|
| Máy chủ | Node.js ≥ 20, `node:http` thuần (`tools/web/app-server.mjs`) | Ít phụ thuộc, chạy được từ Task Scheduler không cần đăng nhập |
| CLI / pipeline | ES modules trong `tools/` | Web, Telegram và AI dùng chung các bước |
| AI | Claude Code CLI (`claude -p`), cấu hình model/effort theo vai trò (`tools/ai.mjs`) | Dùng tài khoản Claude của người dùng, không cần API key |
| Giọng đọc | VieNeu-TTS v3 Turbo (Python, chạy CPU) qua `tools/py/tts_lines.py`, `clone_voice.py` | Yêu cầu toàn cục: TTS tiếng Việt chạy trên máy, không dùng dịch vụ online |
| Chuẩn hoá cách đọc | `tools/tts/normalize.mjs` + `lexicon.json` + `lexicon-tw.json` | Đọc đúng số, viết tắt, tên tiếng Anh |
| Dựng phim | Remotion 4.0.290 (React 18) — `remotion/Tutorial.tsx`, render bằng `@remotion/renderer` | Camera, thẻ chữ, highlight, blur đều viết bằng code |
| Video | ffmpeg / ffprobe | Chuẩn hoá nguồn 30 fps, phân tích khung hình, ghép tiếng, loudnorm |
| Giao diện | Vue 3.5 + Vite 6 + Tailwind 4, bộ control MDS (copy-in) | Quy chuẩn MISA Design System |
| Icon | MDS registry + icon Tabler (MIT) bổ sung qua `web/scripts/build-icons.mjs` | MDS chỉ có 82 icon, thiếu film/micro/telegram… |
| Đọc file kịch bản | `fflate` (giải nén xlsx/docx) | Nhẹ, không cần thư viện Office |
| Kết nối | Google Drive REST (OAuth Desktop), Vimeo API (tus upload), Telegram Bot API (long polling) | Không cần máy chủ công khai |

Không dùng cơ sở dữ liệu: mọi thứ lưu bằng file JSON (xem `03-database-schema.md`).
