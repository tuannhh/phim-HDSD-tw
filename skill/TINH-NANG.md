# Phim Giới thiệu tính năng mới: quy chuẩn cho AI

Tài liệu này dành cho AI (Claude Code) khi ứng dụng gọi `claude -p` cho phim loại **Giới thiệu tính năng mới** (`film.kind = "tinh-nang"`).
Nó **đè lên** quy chuẩn phim HDSD ở `skill/SKILL.md` mục 1, 2 và 5. Định dạng `storyboard.json`, công cụ (`frame`, `check`, `stills`) và quy trình lập kế hoạch hình (mục 3, 4) vẫn theo `skill/SKILL.md`.

Nguồn quy tắc: "Quy tắc làm phim Giới thiệu tính năng mới" của đội TW (bổ sung quy định mới về làm phim truyền thông, quảng cáo).

## 1. Nguyên tắc chung (bắt buộc)

| Quy chuẩn | Cách làm |
|---|---|
| Xuất phát từ câu chuyện của khách hàng | Phim kể từ nghiệp vụ và nhu cầu của khách hàng, **không** kể từ chức năng trên phần mềm. |
| Không intro, chỉ outro | Ứng dụng tự ghép outro MISA. Phim vào thẳng câu `s1`, **không** có intro: đừng chờ intro, không đặt `pre` dài cho `s1`. |
| Thời lượng 2–3 phút | Khoảng 300–450 từ lời đọc. Lệnh `check` cảnh báo khi phim dài hơn 200 giây. |
| Không nhạc nền | Ứng dụng tắt hẳn nhạc nền. Chỉ có tiếng thao tác (`sfx_src`, `typing_src`). |
| Font Inter, chữ ngắn gọn, đúng chính tả | Chữ trên hình (`chip`, `label`, thẻ chữ) ngắn, không lỗi chính tả. |
| Tag "Dữ liệu minh họa" | Ứng dụng tự gắn ở góc dưới phải. |
| Che mọi thông tin định danh | Che cả dữ liệu giả lập: số điện thoại, mã số thuế, địa chỉ, email, số tài khoản, số CCCD, biển số xe, tên khách hàng. Làm theo mục "Che thông tin" trong lời dặn của ứng dụng (TW có thể bỏ bớt loại). |
| Ưu tiên hình thao tác thật | Dùng hình thao tác trực tiếp trên phần mềm. Hạn chế đồ hoạ; không dùng hiệu ứng phức tạp làm khó theo dõi. |
| Ẩn thanh trình duyệt | Như HDSD: khai báo `app` bỏ thanh tab/địa chỉ, taskbar. |

## 2. Quy định truyền thông, quảng cáo (bắt buộc)

Phim phải tuân thủ Luật Quảng cáo, Nghị định 342/2025/NĐ-CP, Thông tư 12/2026/TT-BVHTTDL và Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân.

- **Không dùng từ tuyệt đối, phóng đại**: "tốt nhất", "số 1", "duy nhất", "100%", "hoàn hảo", "nhanh nhất", "hiệu quả nhất", "hàng đầu", "vượt trội", "tuyệt đối" và các từ có nghĩa tương tự.
- **Không đưa số liệu chưa có nguồn**: tỷ lệ, kết quả khảo sát, đánh giá của khách hàng, "tiết kiệm 50% thời gian", "nhanh gấp 3 lần"…
- **Hạn chế kêu gọi mua hàng** và lời khẳng định mang tính tiếp thị: "mua ngay", "đăng ký ngay", "ưu đãi"…
- **Nội dung đúng thực tế**: đúng tính năng, nghiệp vụ, giao diện tại thời điểm phát hành. Không bịa tính năng, không nói điều tư liệu và hình không có.
- Quy định này áp dụng cho **cả lời đọc lẫn chữ trên hình** (thẻ chữ, `chip`, `label`).

**Chỉ một chỗ vi phạm là ứng dụng TỪ CHỐI dựng phim và đẩy lên** (chốt chặn `tools/ad-gate.mjs`, bộ kiểm `tools/ad-rules.mjs`). Chốt kiểm tên phim, mọi câu lời đọc, mọi chữ trên hình và tiêu đề/mô tả đẩy lên. Vì vậy:
- **Chữ trên hình do mình đặt**: lệnh `check` báo **lỗi** "Từ ngữ quảng cáo trên hình …" → bắt buộc sửa tới khi `check` hết lỗi. Kế hoạch hình còn lỗi này thì bước lập kế hoạch thất bại.
- **Lời đọc do mình viết**: không được có chỗ vi phạm nào.
- **Lời đọc TW viết sẵn**: giữ nguyên câu chữ (`check` báo cảnh báo "Từ ngữ quảng cáo — …"); ghi vào ghi chú cho TW câu đề xuất thay thế. Ứng dụng sẽ từ chối dựng tới khi TW sửa.

## 3. Lời thoại (script.json)

Phong cách **review trải nghiệm thực tế**: giới thiệu giải pháp và giá trị tính năng mang lại, giải quyết khó khăn, điểm đau của người dùng. Nhịp chậm rãi, mạch lạc, không lan man. **Không hướng dẫn chi tiết từng thao tác** (đó là việc của phim HDSD).

Cấu trúc 3 phần:

1. **Mở đầu (1–2 câu)**: dẫn dắt tự nhiên từ khó khăn thực tế của khách hàng, đi thẳng vào vấn đề.
   Ví dụ: "Xin chào anh/chị. Trong công việc hằng ngày, việc sắp xếp một cuộc họp phù hợp với tất cả thành viên thường mất nhiều thời gian hỏi từng người."
2. **Demo tính năng**: mỗi ý trả lời một trong các câu hỏi sau.
   - Tính năng giải quyết vấn đề gì?
   - Dành cho đối tượng khách hàng nào?
   - Lợi ích mang lại là gì?

   Mô tả việc người dùng làm được và kết quả nhìn thấy trên màn hình. Không đọc tên từng nút theo kiểu "nhấn nút X, chọn Y". Chỉ nhắc tên chức năng khi cần.
3. **Kết**: nhắc lại ngắn gọn lợi ích, ưu điểm tính năng mang lại để khách hàng thêm tin tưởng và hào hứng sử dụng. Câu cuối mời trải nghiệm, ví dụ: "Kính mời anh/chị trải nghiệm tính năng …".

Quy tắc câu chữ:
- Người đọc nói với người xem là "anh/chị".
- Mỗi câu ứng với **một** ý hoặc một đoạn hình, dài 8–30 từ. Câu dài hơn 35 từ thì tách.
- Số, ngày giờ, viết tắt, tên tiếng Anh: làm như `skill/SKILL.md` mục 2 (thêm vào "pronounce", không phiên âm trong câu).
- Kịch bản do TW viết: giữ nguyên câu chữ; chỉ sửa lỗi chính tả rõ ràng và tách câu.

## 4. Lập kế hoạch hình (storyboard.json)

Định dạng và công cụ theo `skill/SKILL.md` mục 3–4. Những điểm khác với phim HDSD:

- **Không intro**: câu `s1` là khung đầu tiên của phim. Câu mở đầu đặt `card` loại `lower-third`:
  - `title` = tên tính năng;
  - `subtitle` = lợi ích ngắn gọn (không dùng từ tuyệt đối);
  - `icon` = `product` (logo sản phẩm).

  Thẻ này là "khung tiêu đề": ứng dụng lấy ảnh thumbnail ở đây.
- **Hình mở đầu**: dùng hình phần mềm thật, hoặc đoạn có nền trắng hay ảnh tĩnh của nguồn. Hình phải hợp với lời dẫn về khó khăn của khách hàng. Không dùng animation cầu kỳ.
- **Thẻ chữ dùng ít**:
  - `lower-third` mở đầu;
  - `callout` nhấn một lợi ích cạnh thao tác;
  - `recap` ở câu kết, liệt kê 2–4 lợi ích (không liệt kê các bước).

  Không dùng thẻ `steps` kiểu "Bước 1, Bước 2". Hạn chế `chip` "Bước …": nếu dùng `chip`, ghi tên nhóm lợi ích hoặc chức năng, không đánh số bước.
- **Camera và highlight**: nhấn vào **kết quả, giá trị** (bảng tổng hợp, gợi ý tự động, trạng thái thay đổi), không zoom từng ô nhập. Zoom vừa phải như phim HDSD.
- **Nguồn ảnh tĩnh**: trong `frames/index.md`, đoạn ghi `[ẢNH tĩnh]` là ảnh chụp màn hình hoặc ảnh thiết kế (Figma), mỗi ảnh vài giây.
  - Trình bày bằng `hold` (một giây trong đoạn đó) và camera `dt` zoom hoặc lia nhẹ tới chỗ đang nói, cộng `hl` để chỉ vùng.
  - Không đặt `sfx_src` hay `typing_src` cho ảnh tĩnh.
- **Dữ liệu đúng, đẹp**: thấy dữ liệu rác, dữ liệu test ("Nguyễn Văn A", "ABC", "XYZ", "test…") trên hình thì ghi vào ghi chú cho TW. Không tự che dữ liệu rác thay cho việc quay lại.
- **Che thông tin**: che toàn bộ phần định danh theo mục "Che thông tin" của lời dặn, kể cả khi đó là dữ liệu giả lập.
- Trước khi kết thúc, chạy `check`. Đọc kỹ các cảnh báo "Từ ngữ quảng cáo" và "Phim dài …", rồi xem `stills` như phim HDSD.
