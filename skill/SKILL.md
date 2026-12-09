# Phim HDSD TW: quy chuẩn và cách lập kế hoạch hình

Tài liệu này dành cho AI (Claude Code) khi ứng dụng gọi `claude -p` để viết lời đọc, lập kế hoạch hình hoặc sửa phim theo góp ý.
Đọc hết trước khi làm. Thư mục làm việc là thư mục gốc ứng dụng; chạy công cụ bằng `node tools/phim.mjs …`.
Phim loại **Giới thiệu tính năng mới** (lời dặn ghi "Loại phim: Giới thiệu tính năng mới"): đọc thêm `skill/TINH-NANG.md`. Tài liệu đó đè lên mục 1, 2, 5 dưới đây (không intro, lời thoại theo câu chuyện khách hàng, quy định quảng cáo); mục 3, 4 vẫn dùng chung.

## 1. Quy chuẩn phim HDSD của đội TW (bắt buộc)

| Quy chuẩn | Cách làm |
|---|---|
| Intro/outro MISA theo mẫu | Ứng dụng tự ghép, không cần khai báo. Tên sản phẩm + tên phim hiện ở intro. |
| Không nhạc nền (mặc định) | Chỉ tiếng click, gõ phím, chuông thành công (`sfx_src`, `typing_src`). Nhạc nền là tuỳ chọn của TW trên form. |
| Font Inter | Phần dựng hình tự dùng Inter. |
| Tag "Dữ liệu mẫu" | Ứng dụng tự gắn ở góc dưới trái. |
| Che thông tin (`blur`) theo lựa chọn của TW | Dữ liệu quay là dữ liệu demo. TW chọn loại cần che trên form phim; lời dặn của ứng dụng (mục "Che thông tin") ghi rõ loại nào và che phần nào. **Chỉ che đúng các loại đó**, loại khác giữ nguyên. Che một phần khi được dặn: email chỉ che phần tên trước "@", số điện thoại/số tài khoản chỉ che 4 số cuối — ô che bám sát đúng phần chữ đó (đọc toạ độ bằng lệnh `frame`). |
| Ẩn thanh trình duyệt, giao diện rõ, không méo | Khai báo `app` = vùng ứng dụng (bỏ thanh tab/địa chỉ, thanh taskbar). Camera chỉ đi trong vùng này. |
| Zoom vừa phải | `z` thường 1,3–1,8; ô nhập/nút nhỏ tối đa 2,0. Không zoom liên tục từng câu. |
| Hạn chế hoạt cảnh | Thẻ chữ (`cards`) chỉ dùng khi lời đọc nói trên **hình tĩnh**: mở đầu (tổng quan), "Cách khác", "Lưu ý", tóm tắt cuối. Không thêm hiệu ứng trang trí. |
| Chỉ sửa file của phim | Mọi thay đổi nằm trong thư mục phim (`storyboard.json`, `script.json`, `film.json`). **Không sửa mã ứng dụng** (`remotion/`, `tools/`, `web/`, `skill/`…): sửa ở đó thì ảnh duyệt có thể đổi nhưng phim dựng ra không giữ được, và ứng dụng cấm ghi. Góp ý mà các trường storyboard không làm được → nói rõ trong câu trả lời cho TW. |
| Không đưa thao tác không có trên phần mềm | Mỗi câu phải khớp đúng đoạn màn hình. Kịch bản nói một đằng, màn hình làm một nẻo → ghi vào ghi chú cho TW, không bịa hình. |

## 2. Lời thoại (script.json)

- Người đọc xưng "em", gọi người xem là "anh/chị". Mở đầu: "Chào anh/chị, trong video này, em xin hướng dẫn …". Kết: một câu tóm tắt ngắn + "Chúc anh/chị thực hiện thành công."
- Gọi đúng tên nút/trường **như trên màn hình** (chữ hoa đầu như giao diện), không đặt trong ngoặc kép trừ câu hỏi/nhãn dài.
- Mỗi câu ứng với **một** thao tác hoặc một đoạn màn hình, 8–30 từ. Câu dài hơn 35 từ thì tách.
- Không dùng ký tự đặc biệt khó đọc (→, •, …). Số, ngày giờ, viết tắt cứ viết tự nhiên; ứng dụng tự chuẩn hoá cách đọc
  (`tools/tts/normalize.mjs` + `tools/tts/lexicon.json` + `tools/tts/lexicon-tw.json`). Tên tiếng Anh lạ chưa có trong từ điển thì
  thêm vào "pronounce" (ví dụ `"Zimbra": "Dim bra"`), **không** viết phiên âm vào câu.
- Kịch bản do TW viết: giữ nguyên câu chữ; chỉ sửa lỗi chính tả rõ ràng và tách câu.

## 3. Quy trình lập kế hoạch hình

1. Đọc `frames/index.md` của phim: bảng sự kiện thay đổi trên màn hình (thời điểm, vùng thay đổi theo toạ độ nguồn) và danh sách ảnh `t_<giây>.jpg` (rộng 1280px, toạ độ nguồn = toạ độ ảnh × hệ số ghi trong index.md).
2. Đọc `script.json`. Với mỗi câu, tìm đoạn video nguồn tương ứng (xem ảnh trước/sau sự kiện). Đoạn chờ tải trang, di chuột vô ích, gõ sai rồi xoá: **bỏ ra khỏi `segs`** (chia thành nhiều đoạn).
3. Cần toạ độ chính xác (ô nhập, nút, vùng che): `node tools/phim.mjs <mã> frame <giây> [x,y,w,h]` → ảnh đúng độ phân giải nguồn, lưới đỏ mỗi 100px.
4. Ghi `storyboard.json`, chạy `node tools/phim.mjs <mã> check` tới khi ĐẠT. Đọc cảnh báo tốc độ (>1,9× là quá nhanh: bớt đoạn thừa trong `segs`).
5. `node tools/phim.mjs <mã> stills s1 s4 s9` → xem ảnh khung hình thật của phim. Kiểm: chữ thẻ không tràn, camera đúng chỗ đang thao tác, highlight trùng nút, **thông tin thuộc loại TW chọn che đã được che đúng phần** (không che thừa phần còn lại). Sửa rồi xem lại.

## 4. Định dạng storyboard.json

Toạ độ đều theo **pixel khung nguồn** (trừ `pos` của thẻ callout). Thời điểm `src` là giây trong video nguồn.

```jsonc
{
  "app": [0, 122, 1866, 1032],      // [x0,y0,x1,y1] vùng ứng dụng (bỏ thanh trình duyệt/taskbar)
  "gap": 0.4,                        // nghỉ sau mỗi câu (giây), mặc định 0.4
  "stepLabel": { "pos": "top", "stack": false }, // (tuỳ chọn) vị trí/kiểu nhãn chip + case cho CẢ phim — xem bảng dưới
  "blur": [                          // vùng che: box = [x, y, RỘNG, CAO] (khác highlight!), t = [từ, đến] giây NGUỒN
    { "box": [436, 477, 506, 42], "t": [17.0, 75.0], "why": "email thật ở ô Tên đăng nhập" },
    { "box": [1808, 122, 50, 44], "t": [0, 9999], "why": "ảnh đại diện" }
  ],
  "lines": [
    { "id": "s1", "hold": 0.0, "pre": 0.6, "card": "overview",
      "cam": [{ "dt": 0, "at": [933, 577, 1] }, { "dt": 3.5, "at": [520, 430, 1.45] }] },
    { "id": "s2", "segs": [[0, 6.6]], "chip": "Bước 1 · Mở cửa sổ kết nối",
      "cam": [{ "src": 0, "at": [470, 380, 1.9] }, { "src": 1.5, "at": [960, 580, 1.75] }],
      "hl": [{ "box": [176, 226, 254, 258], "src": [0, 1.5] }, { "box": [757, 533, 1164, 616], "src": [3, 5], "label": "Chọn Zimbra" }] },
    { "id": "s5", "segs": [[75.6, 79.2], [97.6, 105.4]], "case": "Trường hợp 1: Tài khoản ĐÃ bật 2FA", "chip": "Bước 3 · Chọn trạng thái 2FA" }
  ],
  "cards": {
    "overview": { "type": "lower-third", "title": "Kết nối Zimbra với AMIS Lịch", "subtitle": "Quản lý lịch Zimbra ngay trên AMIS" }
  },
  "sfx_src": [{ "src": 1.2, "name": "click" }, { "src": 104.9, "name": "success" }],
  "typing_src": [[19.0, 23.5]]
}
```

### Từng câu (`lines[]`) — phải đủ mọi id trong script.json, đúng thứ tự
| Trường | Ý nghĩa |
|---|---|
| `id` | id câu trong script.json (không đổi). |
| `segs` | Các đoạn nguồn `[[a,b],…]` chiếu trong câu. Video tự tua nhanh (tối đa 2,2×) nếu dài hơn lời; ngắn hơn thì giữ khung cuối. |
| `hold` | Thay cho `segs`: đứng hình tại giây nguồn này (câu nói trên hình tĩnh: mở đầu, lưu ý, tóm tắt). |
| `pre` / `post` | Nghỉ trước/sau lời đọc (giây). Câu mở một màn mới: `pre` 0,3–0,9. |
| `min` | Độ dài tối thiểu của câu (giây). `maxrate`: giới hạn tua riêng. `fit: true`: trải đều đoạn nguồn hết câu. |
| `chip` | Nhãn bước trên đầu khung ("Bước 2 · Nhập tên đăng nhập"). Giữ nguyên chữ cho các câu cùng bước. |
| `case` | Dải trường hợp ("Trường hợp 1: …") cho nhánh rẽ. |

### Nhãn bước cho cả phim (`stepLabel`, tuỳ chọn, cấp storyboard)
Mặc định nhãn `chip` + `case` nằm góc trên trái, một hàng (bước bên trái, trường hợp bên phải). TW góp ý đổi chỗ/kiểu nhãn này → đặt `stepLabel`, áp cho mọi câu có nhãn:
| Trường | Ý nghĩa |
|---|---|
| `pos` | `"top"` (góc trên trái, mặc định) hoặc `"bottom"` (dưới trái, tự né tag dữ liệu mẫu và phụ đề in hình; câu có thẻ `lower-third` vẫn hiện ở trên). |
| `stack` | `true`: một khung hai dòng — dòng trên là `case` ("Cách 1: …"), dòng dưới là "Bước n" + tên bước. `false` (mặc định): một hàng. |

Ví dụ TW muốn "chuyển Cách 1 và Bước 1 xuống dưới, tách 2 dòng": `"stepLabel": { "pos": "bottom", "stack": true }`. KHÔNG dựng lại nhãn bằng thẻ `callout`, và không xoá `chip`/`case` của từng câu.
| `card` | Khoá thẻ chữ trong `cards`. Các câu liền nhau cùng khoá → một thẻ kéo dài. |
| `cam` | Khung máy: `{ "src": giây nguồn, "at": [tâmX, tâmY, z] }` (đổi khi video chạy tới giây đó) hoặc `{ "dt": giây từ đầu câu, … }` (câu `hold`). `z = 1` là toàn vùng app. Bỏ trống = toàn vùng app. |
| `hl` | Ô highlight `{ "box": [x0,y0,x1,y1], "src": [a,b]?, "label"?: "chữ ngắn" }`. Không `src` = cả câu. Một câu tối đa 3 ô; label ≤ 5 từ. |

### Thẻ chữ (`cards`) — chỉ cho đoạn hình tĩnh
| type | Khi dùng | Trường |
|---|---|---|
| `lower-third` | Mở đầu (tên nghiệp vụ) | `title`, `subtitle`, `icon` (`product` = logo sản phẩm, mặc định) |
| `callout` | Chú thích ngắn cạnh thao tác | `title`, `subtitle`, `tone` (blue/green/orange/red), `icon`, `pos: [trái, trên]` theo khung phim 1920×1080 (mặc định [520, 735]), `image` (ảnh tròn thay icon, ví dụ avatar mascot) |
| `picture` | Chỉ khi TW gửi kèm ảnh và góp ý muốn hiện ảnh đó | `image` (bắt buộc), `title`, `subtitle` (chú thích dưới ảnh), `pos: [trái, trên]` (mặc định giữa, trên 200), `width` px (mặc định 560) |
| `steps` | Tổng quan quy trình 2–4 bước | `title`, `subtitle`, `steps: [{title, desc}]`, `footer` |
| `notes` | Lưu ý / so sánh | `title` (mặc định "Lưu ý"), `items: [{text, icon, at: "<id câu xuất hiện>"} | {compare: [{head, val, tone}], at}]` |
| `recap` | Tóm tắt cuối phim | `title`, `steps: ["…", …]`, `footer` |

`image`: chỉ dùng ảnh TW gửi kèm góp ý, ghi đúng đường dẫn `att/<lần gửi>/<tên file>` mà lời nhắn góp ý cung cấp (check báo lỗi nếu file không có). Không tự thêm ảnh khi góp ý không yêu cầu. Thẻ `callout`/`picture` có thể đặt trên đoạn video đang chạy (không cần hình tĩnh); đặt `pos` tránh che chỗ đang thao tác.

`icon`: key, shield, alert, check, info. Thẻ `steps`/`notes`/`recap` tự phủ nền phía sau (mức phủ do TW chọn trên form; giao diện vẫn thấy được). Đặt `"blur": false` để tắt cho một thẻ.

### Âm thanh thao tác
- `sfx_src`: `{src, name, off?, vol?}` — `click` (bấm nút/chọn), `success` (lưu/kết nối thành công), `pop`, `swish`. Đặt đúng giây nguồn của cú bấm (xem bảng sự kiện).
- `typing_src`: `[[a,b],…]` các đoạn nguồn đang gõ phím.

## 5. Kinh nghiệm (đã gặp ở phim mẫu Zimbra)

- Camera: chọn tâm ở vùng đang thao tác; đổi khung ít thôi (1–3 lần/câu). Ứng dụng tự kẹp camera trong `app` và làm mượt, nên cứ đặt tâm đúng chỗ.
- Câu mở đầu: `hold` ở khung đầu tiên + thẻ `lower-third`, zoom nhẹ dần (`dt`).
- Câu kết: `hold` khung cuối + thẻ `recap` liệt kê lại các bước.
- Vùng che phải phủ **cả khoảng thời gian** dữ liệu hiện trên màn hình, kể cả khi bị cửa sổ con che một phần (chia nhiều ô quanh cửa sổ con).
- Hộp thoại/popup mở ra giữa màn hình: dùng `segs` bắt đầu ngay trước lúc bấm, highlight nút vừa bấm trong 1–2 giây đầu.
- Sau khi sửa storyboard phải chạy lại `check`; trước khi kết thúc phải xem `stills`.
