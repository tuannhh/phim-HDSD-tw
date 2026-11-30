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
