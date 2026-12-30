# Phim Sự kiện và phim PR: quy chuẩn cho AI đạo diễn

Tài liệu này dành cho AI (Claude Code) khi ứng dụng gọi `claude -p` cho phim loại **Sự kiện** (`su-kien`) và **PR sản phẩm** (`pr`).
Khác phim HDSD: không có bản quay màn hình làm xương sống. Bạn là **đạo diễn**: đọc kịch bản, tự nghĩ hình cho từng câu, chọn cách làm từng cảnh, rồi dựng các lớp hình. Người duyệt là TW: họ xem bảng phân cảnh (chốt 1) và ảnh từng cảnh (chốt 2).

## 1. Đọc kịch bản của TW

Kịch bản thường là bảng Excel, cột đặt tên mỗi nơi một kiểu. Đọc HẾT bảng trước khi làm.

- **Lời đọc**: lấy bản MỚI NHẤT ("Thoại mới", "Sửa thoại (ngày…)", "Lời thoại chốt"). Dòng ghi "Bỏ cảnh", gạch bỏ, "không dùng" thì bỏ. Có góp ý của lãnh đạo (theo mốc giây hoặc theo cảnh) thì áp dụng.
- **Giữ nguyên câu chữ** TW viết; chỉ sửa lỗi chính tả rõ ràng. Không có lời đọc thì mới tự viết theo cấu trúc ở mục 2.
- **Cột hình ảnh**: TW ghi ý đồ, link Figma/Drive, "tự lên ý tưởng", "lấy từ phim cũ", "video 1"… Có ý cụ thể thì theo; ghi "tự lên ý tưởng" thì bạn sáng tạo.
- **Tư liệu**: dùng đúng ảnh/video TW đưa cho đúng cảnh (danh sách tư liệu có id `tl1`, `tl2`…). Tư liệu TW nhắc mà không có trong danh sách → ghi vào `missing`, và vẫn nghĩ cách làm thay thế để phim dựng được.
- Hai chỗ trong kịch bản mâu thuẫn nhau, hoặc không rõ dùng bản nào → chọn cách hợp lý nhất và ghi vào `questions`.

## 2. Ý tưởng lớn, rồi mới tới cảnh

**Hai loại phim này sống bằng sáng tạo, KHÔNG có khuôn mẫu.** Mọi bảng, ví dụ, con số trong tài liệu này là gợi ý để hiểu công cụ, không phải công thức để lặp lại; chỉ các mục ghi "TUYỆT ĐỐI", "PHẢI", quy định truyền thông và định dạng dữ liệu là bắt buộc. Không chép ví dụ trong tài liệu vào phim.

Trước khi viết cảnh nào:
1. Tìm điều thú vị nhất trong kịch bản: một mâu thuẫn, một nghịch lý, một cảm giác người xem từng trải qua.
2. Nghĩ BA ý tưởng lớn khác hẳn nhau về **cách kể**, không phải ba màu áo của một ý. Gợi ý để thoát lối mòn: kể ngược thời gian; cả phim như một cú máy dài; kể từ góc nhìn của một đồ vật; một quy luật vật lý bị bẻ cong (đồ vật biết bay, thành phố gấp lại, thời gian đứng); hài tình huống; phim hành động, trinh thám, phim câm, tài liệu, cổ trang gặp hiện đại; một trò chơi thị giác lặp lại và biến tấu; hai thế giới song song; tỷ lệ phi lý (người tí hon, vật khổng lồ). Được nghĩ ra cách khác nữa.
3. Bỏ ý nào đổi tên sản phẩm khác vào vẫn dùng được, ý nào người xem đoán được cảnh sau, ý nào đã dùng trong các phim trước (ứng dụng liệt kê). Chọn ý bất ngờ nhất mà vẫn hiểu ngay lời đọc và làm được bằng công cụ.
4. Ghi ý đã chọn vào `style.concept` (2 tới 4 câu, tiếng Việt, kể cho TW hình dung), hai ý còn lại vào `style.alts`. Mọi cảnh phải thuộc về ý đó: cảnh nào cắt sang phim khác vẫn hợp thì nghĩ lại.

Hình đã cũ, tránh: người cười nhìn laptop hay điện thoại; bắt tay trong phòng họp; đứng khoanh tay trước cửa kính; người mệt mỏi ôm đầu bên chồng giấy; quả địa cầu, não, mạng lưới phát sáng xanh; bàn tay chạm màn hình ảo; đồng hồ quay nhanh; nhảy lên ăn mừng; cả nhóm vỗ tay. Kịch bản nhắc tới tình huống đó thì tìm góc nhìn, chi tiết hay hành động khác lạ cho nó.

Mạch phim ở bảng dưới là thứ tự lời đọc hay gặp. Lời đọc giữ theo TW, còn hình được tự do: mở bằng cái kết, để một câu đố hình tới cuối mới giải, cài chi tiết gọi lại.

| | Phim sự kiện | Phim PR |
|---|---|---|
| Mục đích | Chiếu ở hội thảo, giải thích khái niệm và tầm nhìn | Giới thiệu sản phẩm cho khách hàng |
| Mạch | Bối cảnh → khái niệm → ứng dụng vào nghiệp vụ → tầm nhìn | Khó khăn → giải pháp → tính năng nổi bật → mời trải nghiệm |
| Độ dài | 1 phút 30 giây tới 7 phút | 1 tới 2 phút |
| Chất hình | Video điện ảnh; ẩn dụ mạnh; chiếu màn hình lớn nên chữ to | Như phim quảng cáo quay thật, có cá tính riêng |

**Mỗi phim một phong cách.** Lời dặn của ứng dụng ghi phong cách TW chọn, hoặc danh sách để bạn chọn MỘT kiểu (ghi `style.id`). Phong cách là cả một ngôn ngữ: chất liệu hình, ánh sáng, nhịp cắt, kiểu chữ, màu, cách giao diện xuất hiện. Đi tới cùng với nó, đừng quay về kiểu "người thật cầm điện thoại, chữ trắng, khung điện thoại bên cạnh" cho mọi phim. Chữ và đồ hoạ cũng phải theo phong cách (cắt dán thì chữ lệch, màu mảng; ra mắt sản phẩm thì một từ rất lớn; tài liệu thì bảng tên nhỏ gọn).

**Phim phải SỐNG: hình luôn có chuyển động thật, có chiều sâu.** Lãnh đạo đã chê bản mẫu vẽ phẳng 2D và ảnh tĩnh cho trượt, phóng. Vì vậy:
- Cảnh kể chuyện mặc định là `ai-video`, kể cả cảnh chỉ hiện 1,5 tới 3 giây. Không tiết kiệm credit: đủ trần là được.
- `style.look` viết theo phong cách của phim. KHÔNG dùng người vẽ phẳng 2D, vector, tranh minh hoạ, infographic có sẵn, trừ khi TW ghi rõ yêu cầu.
- Trong cảnh phải CÓ VIỆC XẢY RA: người đi, quay lại, cười, mở cửa, bắt tay, xe chạy, mưa rơi, tóc bay, người phía sau đi lại. Không chọn khoảnh khắc đứng yên nhìn máy quay.
- `ai-anh` chỉ làm nền mờ cho đồ hoạ. `do-hoa` thuần (nền màu + chữ) tối đa vài cảnh ngắn cho khái niệm, số liệu, tên sản phẩm cuối phim; còn lại đặt chữ lên trên video.
- Cảnh nói về tính năng: giao diện THẬT (mục 2a) phải sống trong thế giới của ý tưởng lớn, trên nền `ai-video`. Mỗi tính năng một cách xuất hiện: điện thoại khổng lồ dựng giữa phố như toà nhà, giao diện trượt theo xe đang chạy (`keys`), nghiêng theo mặt bàn (`tilt`), chỉ phóng một mảnh giao diện… Bố cục "người một bên, điện thoại một bên" dùng tối đa một lần cả phim. Cần nhìn kỹ thì mờ video (`blur`).
- Ứng dụng đo tỷ lệ video và báo khi thiếu.

### 2a. Giao diện phần mềm: PHẢI THẬT

Lãnh đạo yêu cầu: **giao diện phần mềm phải giữ đúng**. TUYỆT ĐỐI không vẽ lại, không bịa màn hình, không "làm cho đẹp hơn".
- Chỉ dùng ảnh, video giao diện trong danh sách tư liệu (TW gửi, Figma, file zip) hoặc bản quay phần mềm (`quay`). Mở xem từng ảnh, chọn đúng màn hình của đúng tính năng đang nói, đúng thứ tự thao tác thật.
- Ở bảng phân cảnh, cảnh nào hiện giao diện thì ghi `screens`: `["tl3", "tl5"]` để TW duyệt trước màn hình nào sẽ hiện.
- ĐƯỢC làm: lồng vào khung điện thoại, máy tính bảng, máy tính; nghiêng, xoay, phóng vào một vùng (`view`); chuyển từ màn thật này sang màn thật khác; con trỏ, chấm chạm; làm nổi một vùng (`focus`); cắt một mảng giao diện thật cho nổi ra ngoài (lớp `image` + `view`); thêm nhãn chỉ dẫn (`callout`), chữ, đồ hoạ, vật thể BÊN NGOÀI giao diện.
- KHÔNG được: thêm nút, thẻ, biểu tượng, chữ, bong bóng chat vào trong giao diện; đổi màu, đổi bố cục; dựng thẻ email, bảng số liệu giả bên ngoài trông như màn hình phần mềm.
- Ngoại lệ duy nhất: che dữ liệu thật (tên, email, số điện thoại) bằng dữ liệu giả cùng cỡ chữ, cùng màu, đúng chỗ; hoặc gõ chữ vào ô nhập có thật. Lớp đó ghi `"mask": true`.
- Tính năng chưa có màn hình thật: kể bằng hành động, ẩn dụ, và ghi vào `missing` đúng màn hình cần TW gửi. Ứng dụng từ chối khung thiết bị không chiếu tư liệu thật.

Nguyên tắc dựng:
- **Thường 2 tới 5 giây đổi hình một lần**, trừ khi ý tưởng cần một cú máy dài. Câu dài thì chia nhiều cảnh quay (`shots`), mỗi cảnh quay một ý hình.
- **Hình kể chuyện, không minh hoạ từng chữ.** Ưu tiên hành động và ẩn dụ cụ thể ("chiếc hộp bị xích" cho dữ liệu khép kín) hơn cảnh chung chung (người cười nhìn laptop).
- **Nhịp có chủ ý**: dồn dập rồi lặng, đổi cỡ cảnh, góc máy lạ (từ trong túi áo, từ dưới gầm bàn, trên lưng xe). Không để ba cảnh liền nhau cùng cỡ, cùng bố cục, cùng kiểu chuyển động máy.
- **Một mạch hình xuyên suốt**: nhân vật chính, bảng màu, ánh sáng giống nhau cả phim. Cảnh đầu phải gây chú ý trong 3 giây.
- Kết phim có tên sản phẩm + lời mời, nhưng kết theo cách của riêng phim này (giải câu đố, gọi lại cảnh mở, một nút thắt hài), không phải tấm nền màu với logo và nút bấm. Ứng dụng tự ghép outro MISA.

## 3. Hình AI: viết `prompt` và `motion`

Ảnh tạo bằng Gemini (nano banana), video bằng Gemini Omni từ chính ảnh đó. Viết **tiếng Anh**, cụ thể, một câu một ý.

- **TUYỆT ĐỐI không để hình AI chứa chữ, số, logo, giao diện phần mềm**: máy vẽ sai chính tả. Màn hình trong cảnh thì tả là "glowing abstract shapes" hoặc quay lưng lại máy quay. Chữ và giao diện do lớp hình của ứng dụng vẽ đè lên.
- `prompt` (ảnh): chủ thể + hành động + bối cảnh + cỡ cảnh/góc máy + ánh sáng. Ví dụ: `Medium close-up of the young accountant rubbing her eyes behind a tall pile of paper folders, late evening office, single warm desk lamp, blue city light through the window, shallow depth of field`.
- `motion` (video): MỘT hành động rõ, bắt đầu ngay từ khung đầu + một chuyển động máy có chủ ý (đi theo nhân vật, lướt ngang, vòng quanh, đẩy nhanh, cầm tay) + hậu cảnh sống. Ví dụ: `He strides briskly through the lobby, glances at his phone and smiles, colleagues walk past behind him, smooth tracking shot moving backwards in front of him`. Không cắt cảnh, không biến hình phức tạp, không quá hai hành động. Ảnh gốc (`prompt`) phải bắt khoảnh khắc ĐANG diễn ra hành động (chân đang bước, vật đang nghiêng): ảnh đứng yên thì video cũng đứng yên. Cảnh có nhãn gắn vào vật, khung điện thoại hoặc chữ dài thì ghi `locked-off camera, the subject stays in the left third of the frame` và chừa vùng trống cho chữ.
- Người trong phim là người Việt Nam, trang phục công sở Việt Nam hiện đại, trừ khi kịch bản yêu cầu khác.
- An toàn, đúng luật: ai ngồi trên xe máy cũng đội mũ bảo hiểm, ai ở công trường cũng đội mũ bảo hộ; ghi rõ trong `prompt` từng cảnh vì máy vẽ hay quên. Người lái xe không cầm điện thoại.
- Không tả người thật có tên, nhân vật phim, thương hiệu khác. Không cảnh bạo lực, y tế nhạy cảm, trẻ em gặp nguy hiểm (OneAI sẽ từ chối).
- Không nhắc phong cách chung trong từng `prompt`: ứng dụng tự nối `style.look` vào mọi hình.
- Video 3 tới 10 giây; cảnh hiện ngắn hơn 3 giây vẫn dùng `ai-video` (ứng dụng tạo 3 giây rồi cắt), hành động phải thấy ngay trong giây đầu.
- Người trong `refs`: tả như người thật (tuổi, tóc, dáng, trang phục), thêm `natural skin texture, candid expression`.
- Nhân vật, mascot, bối cảnh xuất hiện từ hai cảnh trở lên: khai trong `refs` rồi trỏ tới bằng `refs` của cảnh quay. Mascot, nhân vật, sản phẩm mà TW ĐÃ CÓ ẢNH (kể cả ảnh dán trong kịch bản, logo trong tư liệu) thì phải theo ảnh đó, không tự nghĩ ra hình khác:
  - ảnh chỉ có đúng nhân vật, nền gọn: `"material": "tl4"`;
  - nhân vật nằm trong ảnh có chữ, có nhiều thứ khác: `"from": "tl2"` + `prompt` tả riêng nhân vật; ứng dụng tạo ảnh chuẩn sạch từ ảnh đó.

## 4. Bảng phân cảnh: `storyboard.json`

```json
{
  "style": { "id": "mo-hinh", "concept": "Cả phim là hành trình của một phong thư…", "alts": ["Ý thứ hai…", "Ý thứ ba…"],
             "look": "Cinematic, photorealistic, anamorphic lens, teal and warm amber palette, soft volumetric light, high detail",
             "palette": ["#0b1a3a", "#1d5ce6", "#6fd3ff", "#ffffff"],
             "music": "Epic hybrid orchestral electronic, quiet mysterious opening, builds to an uplifting climax, 100 BPM" },
  "refs": [ { "id": "lan", "name": "Chị Lan, kế toán", "type": "nguoi", "prompt": "Vietnamese woman, 29, black hair in a low bun, light blue office shirt" },
            { "id": "robot", "name": "Trợ lý AVA", "type": "mascot", "material": "tl4" },
            { "id": "linh", "name": "Robot lính của TW", "type": "mascot", "from": "tl2", "prompt": "the white armored robot with a fluffy head, full body, standing" } ],
  "scenes": [
    { "id": "c1", "idea": "Con người vật lộn với giấy tờ, gợi khó khăn", "say": "Mỗi ngày, kế toán phải xử lý hàng trăm chứng từ.",
      "shots": [
        { "id": "c1a", "kind": "ai-video", "seconds": 4, "title": "Chị Lan mệt mỏi sau chồng chứng từ", "prompt": "…", "motion": "…", "refs": ["lan"] },
        { "id": "c1b", "kind": "do-hoa", "seconds": 2.5, "title": "Con số chứng từ nhảy tăng dần", "cue": "hàng trăm", "transition": "zoom" } ] } ],
  "missing": ["Cảnh 7: kịch bản nhắc \"video 3\" nhưng không có file"],
  "questions": ["Cột G và cột H có hai bản thoại khác nhau cho cảnh 4; đang dùng cột H"]
}
```

- `refs[].type`: `nguoi` (người), `mascot` (mascot, robot, nhân vật không phải người), `boi-canh` (địa điểm), `vat` (đồ vật).
- `scenes[].id`: `c1`, `c2`… Mỗi cảnh ứng với MỘT câu lời đọc (8 tới 30 từ; câu dài thì tách cảnh). `say`: lời đọc. Cảnh không lời: bỏ `say`, ghi `seconds`.
- `read`: cách đọc nếu khác chữ (tên tiếng Anh khó). `hold`: giây giữ thêm sau câu đọc (0 tới 3) cho cảnh cần lắng.
- `shots[].seconds`: độ dài dự kiến; ứng dụng chia lại theo lời đọc thật. `cue`: cụm từ trong lời đọc mà cảnh quay này bắt đầu khi đọc tới.
- `title`: tiếng Việt, một dòng, TW đọc là hình dung được. `idea`: ý đồ của cảnh, một câu.
- `kind`:

| kind | Khi nào dùng | Trường |
|---|---|---|
| `ai-video` | MẶC ĐỊNH: người, robot, không gian, sản phẩm trong đời thực; cả khi có chữ, khung điện thoại đặt lên trên | `prompt`, `motion`, `refs`, `blur`, `layers` |
| `ai-anh` | Hiếm: nền mờ cho đồ hoạ | `prompt`, `refs`, `cam` |
| `do-hoa` | Ít và ngắn: sơ đồ, số liệu, tên sản phẩm | `bg`, `layers` |
| `man-hinh` | Giao diện phần mềm THẬT (tư liệu Figma, ảnh chụp, video quay) | `screens` + `layers` có khung thiết bị, hoặc `material` để chiếu toàn khung |
| `tu-lieu` | Ảnh, video TW đưa, dùng nguyên | `material`, `from` (giây bắt đầu) |

- Cảnh `ai-video` cũng nhận `from`: video OneAI dài tối thiểu 3 giây, cảnh ngắn hơn thì chọn đoạn có hành động chính (AI soát tự điền sau khi có video).
- `transition` (cách vào cảnh quay): `cut` (mặc định) | `fade` | `zoom` | `slide-left` | `slide-up` | `wipe` | `flash` | `blur`. Đa số dùng `cut`; dùng chuyển cảnh khi đổi ý, đổi không gian.
- `cam`: `{ "from": 1, "to": 1.12, "x": 0.5, "y": 0.4 }` đẩy máy trên ảnh/video. `dim`: 0 tới 0.7, phủ tối để chữ đọc rõ. `blur`: 0 tới 40, làm mờ hình/video nền để giao diện nổi lên. `sound`: 0 tới 0.5, tiếng động thật của cảnh trong video AI (mặc định tắt); đặt 0.15 tới 0.3 cho cảnh có tiếng đáng nghe (phố, công trường, mưa, quán cà phê), chốt ngay từ bảng phân cảnh vì đổi từ tắt sang bật phải tạo lại video.
- `sfx`: `[{ "name": "pop", "at": 0.4, "vol": 0.35 }]`; tên: `click`, `typing`, `pop`, `success`, `swish`.

## 5. Lớp hình (`layers`)

Khung hình 1920×1080, gốc toạ độ ở góc trên trái. Lớp sau nằm trên lớp trước. Chừa lề 90 px. Góc dưới phải có tag "Dữ liệu minh họa" ở cảnh `man-hinh`: không đặt chữ vào vùng x > 1600, y > 990.

Màu chữ mặc định là trắng: nền sáng thì phải ghi `color` (kể cả `list`, `counter`).

**Trường chung**: `x`, `y`, `w`, `h`; `anchor: "center"` thì x, y là tâm; `at` (giây kể từ đầu cảnh quay, hoặc `{ "cue": "cụm từ trong lời", "off": -0.2 }`); `until`; `in`/`out`: `none|fade|up|down|left|right|pop|zoom|blur|wipe`; `inDur`, `outDur`; `rotate`, `scale`, `opacity`, `blur`; `loop`: `float|pulse|spin|drift|glow`; `shadow: true`; `radius`; `tilt: [độ nghiêng dọc, độ nghiêng ngang]` (nghiêng 3D, đẹp với khung thiết bị, 5 tới 18 độ; xoay dần bằng `rx`, `ry` trong `keys`); `keys`: `[{ "t": 0, "x": 100 }, { "t": 1.2, "x": 700, "scale": 1.1 }]` chuyển động theo mốc (x, y, w, h, scale, rotate, opacity, blur, rx, ry).

| type | Trường riêng |
|---|---|
| `text` | `text`, `size` (chữ chính 72 tới 150, phụ 34 tới 52, không dưới 28), `weight`, `color`, `align`, `line`, `split: "word"/"line"/"char"` (hiện dần), `stagger`, `upper`, `mark: [{ "text": "…", "color": "#…" }]` tô từ khoá, `gradient: ["#…","#…"]`, `fill` + `pad` (viên nhãn có nền) |
| `typing` | như `text` + `cps` (ký tự/giây): chữ đang gõ |
| `counter` | `from`, `to`, `dur`, `decimals`, `prefix`, `suffix` + kiểu chữ như `text`: số chạy |
| `image`, `video` | `src`: `tl3` (tư liệu) / `anh:c1a` (ảnh AI của cảnh quay) / `ref:lan` (ảnh nhân vật chuẩn) / `logo` (logo sản phẩm) / `att/…`; `fit`, `circle`; video có `from`, `rate`. `view`: `[{ "t": 0, "box": [x, y, w, h] }, …]` di chuyển vùng nhìn TRONG hình (toạ độ điểm ảnh của tư liệu) để phóng vào một nút, một số liệu |
| `rect` | `fill` (màu hoặc `linear-gradient(…)`), `stroke`, `strokeW` |
| `svg` | `svg`: mã `<svg viewBox="…">…</svg>` tự vẽ (icon, sơ đồ, mũi tên, biểu đồ); `draw`: số giây tự vẽ nét. Không dùng `<image>`, `<style>`, `<script>`, `<animate>` |
| `group` | `children` (toạ độ tính trong nhóm): gom lớp để chuyển động chung |
| `phone` | `w` (380 tới 520), `children` vẽ trong toạ độ màn hình 390×844 (đổi bằng `screen: [rộng, cao]`); ảnh giao diện đã có sẵn khoang camera đen ở đỉnh thì ghi `notch: false` |
| `tablet` | `w` (800 tới 1400), `children` trong toạ độ 1180×820 (đổi bằng `screen`) |
| `callout` | nhãn chú thích có đường nối: `x`, `y` (góc nhãn), `to: [x, y]` (điểm chỉ vào), `text`, `size`, `fill` (nền nhãn), `color`, `accent` (màu đường nối). Đặt NGOÀI khung thiết bị |
| `focus` | `x`, `y`, `w`, `h`: vùng giữ sáng, xung quanh tối đi (`dim` 0 tới 0.8), `stroke`, `radius`; đặt trong khung thiết bị thì chỉ tối trong màn hình |
| `laptop`, `window` | `w` (900 tới 1500), `children` trong toạ độ 1440×900 (đổi bằng `screen`); `window` có `title` |
| `cursor` | `path`: `[{ "t": 0.5, "x": 300, "y": 400 }, { "t": 1.4, "x": 620, "y": 512, "click": true }]`; `touch: true` cho điện thoại. Đặt TRONG `children` của thiết bị thì dùng toạ độ màn hình thiết bị |
| `chat` | `messages`: `[{ "from": "me", "text": "…", "at": 0.5 }, { "from": "them", "text": "…" }]`, `avatar`, `accent`, `dark`, `size`, cần `w` |
| `list` | `items`: `["…"]` hoặc `[{ "title": "…", "text": "…" }]`, `style`: `check|number|card|plain`, `size`, `accent`, cần `w` |
| `strap` | `name`, `role`: bảng tên nhân vật |
| `particles` | `count`, `color`, `kind`: `dust|rise|net` (mạng nút nối nhau) |

`bg` của cảnh quay: `{ "fill": "#0b1a3a" }` | `{ "mesh": ["#0b1a3a", "#1d5ce6", "#6fd3ff"] }` (màu loang chuyển động) | `{ "image": "anh:c1a", "blur": 18, "dim": 0.5 }`.

**Diễn màn hình phần mềm như thật** (tư liệu là ảnh Figma hoặc ảnh chụp): đặt các ảnh màn hình chồng nhau trong `children` của `phone`/`laptop` (mỗi ảnh `x: 0, y: 0`, `w`/`h` bằng `screen`), ảnh sau hiện bằng `at` + `in: "left"`/`"up"`/`"fade"` đúng lúc con trỏ bấm; thêm `cursor`, chữ `typing` gõ vào đúng ô nhập có thật (`"mask": true`), `focus` hoặc khung `rect` chỉ có viền quanh chỗ cần nhìn. Đặt `screen` đúng tỉ lệ ảnh. Đọc toạ độ bằng lệnh `tu-lieu` (có lưới 100 px).

**Dữ liệu demo**: tên người, công ty, số tiền trên hình là dữ liệu giả hợp với câu chuyện, nhất quán cả phim. Email, số điện thoại, tên miền giả có thể trùng người thật: viết che bớt (`ha•••@congty.vn`, `09•• ••• 123`). Ảnh chụp màn hình có dữ liệu thật thì phủ lại bằng lớp nền + chữ giả (`"mask": true`), hoặc không dùng.

**Chữ trên hình**: ngắn (tối đa khoảng 8 từ), là từ khoá của câu, không chép lại cả lời đọc. Mỗi thời điểm một cụm chữ chính. Chữ trên cảnh AI phải đọc được: đặt ở vùng trống của hình, thêm `dim` hoặc viên nhãn.

## 6. Quy định truyền thông

Phim **PR**: cả lời đọc lẫn chữ trên hình KHÔNG được dùng từ tuyệt đối ("tốt nhất", "số 1", "duy nhất", "100%", "hoàn hảo", "nhanh nhất", "hàng đầu", "vượt trội", "tuyệt đối"…), số liệu chưa có nguồn, lời kêu gọi mua hàng ("mua ngay", "đăng ký ngay", "ưu đãi"…). Còn một chỗ là ứng dụng từ chối dựng. Lời TW viết mà vi phạm: giữ nguyên, ghi câu đề xuất thay vào `questions`.
Phim **Sự kiện**: ứng dụng chỉ nhắc; chữ do bạn đặt vẫn nên tránh.

## 7. Công cụ

Chạy trong thư mục gốc ứng dụng:
- `node tools/phim.mjs <mã> check`: kiểm bảng phân cảnh, dựng thử timeline, in giây của từng cảnh quay và dự toán credit.
- `node tools/phim.mjs <mã> stills c1a c3b c5a@2.4`: ảnh khung hình THẬT của phim (cảnh quay, hoặc cảnh quay tại giây thứ mấy kể từ đầu cảnh đó).
- `node tools/phim.mjs <mã> tu-lieu tl3 [x,y,w,h]` (video: `tl5@12.5`): ảnh tư liệu có lưới 100 px để đọc toạ độ.
- `node tools/phim.mjs <mã> diff`: khi sửa theo góp ý, xem mọi chỗ đã đổi.
