// Loại phim của TW Film Agent. Chọn loại khi TẠO phim (không đổi sau đó); mỗi loại đi theo nhánh riêng của pipeline:
// quy chuẩn AI (skill), lời dặn viết lời, có intro hay không, tag dữ liệu, che thông tin, nhạc nền, tên phim khi đẩy lên.
// Dùng chung cho máy chủ, CLI, Telegram và giao diện (không phụ thuộc thư viện nào).

// ───── Phong cách phim Sự kiện, PR (Beta 30/12): dùng chung cho cả hai loại. "ai" = AI tự chọn, tránh kiểu của các phim gần đây.
//   live: tỷ lệ thời lượng tối thiểu là video chuyển động thật (director.check nhắc khi thiếu)
//   look: gợi ý "style.look" (tiếng Anh, AI viết lại cho hợp phim); how: cách kể, nhịp, cách giao diện THẬT xuất hiện
export const STYLES = [
  { id: 'ai', live: 0, label: 'AI đề xuất', desc: 'AI đọc kịch bản rồi chọn kiểu hợp nhất, khác các phim gần đây; bạn xem ở bước duyệt phân cảnh.' },
  { id: 'dien-anh', live: 0.7, label: 'Điện ảnh, viễn tưởng', desc: 'Như phim chiếu rạp: không gian tương lai, ánh sáng mạnh, ẩn dụ lớn.',
    look: 'Cinematic science-fiction feature film, photorealistic, anamorphic lens, volumetric light, deep contrast', how: 'Cảnh rộng hoành tráng xen cận cảnh; giao diện thật hiện trên màn hình lớn trong không gian hoặc nổi giữa không trung, giữ phẳng và rõ.' },
  { id: 'nguoi-that', live: 0.7, label: 'Đời thường, như quay thật', desc: 'Câu chuyện của một nhân vật, như phim quảng cáo có diễn viên.',
    look: 'Photorealistic live-action commercial, full-frame cinema camera, natural light, candid', how: 'Kể theo tình huống, có hài hoặc cảm xúc; giao diện thật trong khung điện thoại đặt cạnh nhân vật.' },
  { id: 'tai-lieu', live: 0.6, label: 'Tài liệu, phóng sự', desc: 'Máy cầm tay, bối cảnh nghề nghiệp thật, bảng tên và số liệu như phóng sự truyền hình.',
    look: 'Handheld observational documentary, available light, real workplaces, 35mm film grain', how: 'Đi theo người làm việc thật, câu ngắn, bảng tên, mốc giờ; giao diện thật hiện như tư liệu chứng minh, phóng vào chi tiết.' },
  { id: 'ket-hop', live: 0.5, label: 'Video AI kết hợp giao diện phần mềm', desc: 'Video mở đầu và nối mạch, giữa phim là giao diện phần mềm thật.',
    look: 'Photorealistic modern corporate film, clean light, shallow depth of field', how: 'Mỗi nghiệp vụ: một cảnh đời thực rồi một đoạn giao diện thật có phóng, con trỏ, nhãn chú thích.' },
  { id: '3d', live: 0.6, label: 'Thế giới 3D và mascot', desc: 'Hoạt hình 3D như phim chiếu rạp, mascot dẫn chuyện.',
    look: 'High-end 3D animated feature film, expressive characters, soft global illumination, rich materials', how: 'Mascot có tính cách, có mục tiêu, gặp trở ngại; giao diện thật là vật thể khổng lồ trong thế giới đó.' },
  { id: 'mo-hinh', live: 0.55, label: 'Mô hình thu nhỏ', desc: 'Thành phố, văn phòng tí hon làm bằng tay, quay cận như đồ chơi thật.',
    look: 'Handcrafted miniature diorama, stop-motion feel, tilt-shift macro photography, visible paper, wood, felt and clay textures, warm practical lights', how: 'Người tí hon bằng gỗ, đất sét; điện thoại thật khổng lồ dựng như công trình giữa mô hình, giao diện thật sáng trên đó.' },
  { id: 'cat-dan', live: 0.4, label: 'Cắt dán, tạp chí', desc: 'Ảnh cắt rời, giấy xé, chữ lớn, nhịp nhanh như tạp chí chuyển động.',
    look: 'Mixed-media photo collage in motion, cut-out photography, torn paper edges, halftone print, bold flat color blocks, stop-motion jitter', how: 'Chữ rất lớn, bố cục lệch, màu mảng; giao diện thật như tấm ảnh dán lên trang, có băng dính, mũi tên vẽ tay, vòng khoanh.' },
  { id: 'sieu-thuc', live: 0.7, label: 'Siêu thực, bẻ cong thực tế', desc: 'Vật khổng lồ, trọng lực đảo ngược, không gian gập lại.',
    look: 'Surreal photorealistic art film, impossible scale and gravity, minimal sets, bold single-color backdrops, crisp studio light', how: 'Mỗi cảnh một quy luật bị bẻ cong; giao diện thật mở ra từ cửa, bể nước, bầu trời.' },
  { id: 'san-pham', live: 0.2, label: 'Ra mắt sản phẩm', desc: 'Kiểu sân khấu công nghệ: giao diện thật là ngôi sao, thiết bị xoay, ánh sáng quét, chữ lớn.',
    look: 'Premium product launch film, dark or pure studio environment, precise rim light, glossy materials, slow confident camera', how: 'Thiết bị xoay 3D (keys rx, ry), phóng sát giao diện thật, bóc từng mảng giao diện nổi ra (image + view), chữ lớn một ý mỗi nhịp; vài cảnh video AI vật liệu, ánh sáng để nối.' },
  { id: 'chu-dong', live: 0.15, label: 'Đồ hoạ chuyển động, nhịp nhanh', desc: 'Chữ và khối hình bóng bẩy chạy theo nhạc, giao diện thật xen giữa.',
    look: 'Glossy abstract 3D shapes, glass and gradient light, high-energy brand film', how: 'Mỗi nhịp nhạc một ý; chữ động lớn, chuyển cảnh khớp nhịp, có chiều sâu và ánh sáng; không vẽ người phẳng 2D; giao diện thật lướt, nghiêng, phóng theo nhịp.' },
  { id: 'hoai-co', live: 0.6, label: 'Hoài cổ', desc: 'Phim nhựa, truyền hình xưa, đồ vật cũ gặp công nghệ mới.',
    look: 'Vintage film look, warm faded colors, halation, period sets and props, 4:3-era broadcast mood', how: 'Tương phản xưa và nay: việc làm bằng tay ngày trước, giao diện thật hiện đại sắc nét đối lập với nền cũ.' },
];

export const KINDS = {
  hdsd: {
    id: 'hdsd',
    label: 'Hướng dẫn sử dụng',
    short: 'HDSD',
    color: 'brand', // màu nhãn loại phim trên giao diện
    desc: 'Hướng dẫn từng bước thao tác trên phần mềm; có intro và outro MISA.',
    skill: 'skill/SKILL.md',
    intro: true, // intro mẫu MISA + tên sản phẩm, tên phim
    tag: { file: 'brand/tag-du-lieu-mau.png', side: 'left' }, // tag lấy từ kho misa-video-assets
    music: true, // TW bật được nhạc nền
    images: false, // nguồn chỉ là video quay màn hình
    maskAll: false, // TW chọn loại thông tin cần che
    role: 'phim hướng dẫn sử dụng (HDSD)',
  },
  'tinh-nang': {
    id: 'tinh-nang',
    label: 'Giới thiệu tính năng mới',
    short: 'Tính năng mới',
    color: 'success', // màu nhãn loại phim trên giao diện
    desc: 'Giới thiệu giá trị của tính năng mới từ câu chuyện của khách hàng; không intro, chỉ outro MISA.',
    skill: 'skill/TINH-NANG.md',
    intro: false, // quy tắc: phim không dùng intro, chỉ có outro
    tag: { file: 'tags/tag-du-lieu-minh-hoa.png', side: 'right' }, // tag "Dữ liệu minh họa" góc dưới phải
    music: false, // quy tắc: không dùng nhạc nền
    images: true, // nhận cả ảnh chụp màn hình (ảnh xuất từ Figma…), ghép thành đoạn hình tĩnh
    maskAll: true, // che mọi thông tin định danh, kể cả dữ liệu giả lập
    adBlock: true, // quy định quảng cáo: còn một chỗ vi phạm là TỪ CHỐI dựng phim và đẩy lên (tools/ad-gate.mjs)
    role: 'phim giới thiệu tính năng mới',
  },
  // ───── Beta 29/12: hai loại phim SÁNG TẠO (scenes: true) đi theo pipeline phân cảnh riêng (tools/creative/):
  // AI đạo diễn lập bảng phân cảnh → TW duyệt → tạo ảnh OneAI → TW duyệt → tạo video → dựng từng cảnh.
  'su-kien': {
    id: 'su-kien',
    label: 'Phim sự kiện',
    short: 'Sự kiện',
    color: 'info', // màu nhãn loại phim trên giao diện
    desc: 'Phim chiếu hội thảo, sự kiện: giải thích khái niệm, nghiệp vụ bằng cảnh AI điện ảnh, kết hợp giao diện phần mềm.',
    skill: 'skill/SANG-TAO.md',
    intro: false,
    tag: { file: 'tags/tag-du-lieu-minh-hoa.png', side: 'right' },
    music: true,
    images: true,
    maskAll: true,
    scenes: true,
    adWarn: true, // chữ vi phạm quy định quảng cáo chỉ nhắc, không chặn (phim chiếu nội bộ sự kiện)
    seconds: [90, 420],
    styles: STYLES,
    role: 'phim chiếu sự kiện',
  },
  pr: {
    id: 'pr',
    label: 'Phim PR sản phẩm',
    short: 'PR',
    color: 'warning', // màu nhãn loại phim trên giao diện
    desc: 'Phim quảng bá sản phẩm: khó khăn của doanh nghiệp, giải pháp, tính năng nổi bật, lời mời trải nghiệm.',
    skill: 'skill/SANG-TAO.md',
    intro: false,
    tag: { file: 'tags/tag-du-lieu-minh-hoa.png', side: 'right' },
    music: true,
    images: true,
    maskAll: true,
    scenes: true,
    adBlock: true,
    seconds: [60, 150],
    styles: STYLES,
    role: 'phim PR sản phẩm',
  },
};
export const KIND_IDS = Object.keys(KINDS);
export const DEFAULT_KIND = 'hdsd';

/** loại phim của một phim (phim tạo trước khi có loại phim = HDSD) */
export const kindOf = (film) => KINDS[film?.kind] ?? KINDS[DEFAULT_KIND];

/** phim dựng theo bảng phân cảnh (Sự kiện, PR) — pipeline tools/creative/ */
export const isScenes = (film) => kindOf(film).scenes === true;
/** phong cách TW chọn (thiếu = phong cách đầu tiên của loại phim) */
export const styleOf = (film) => { const l = kindOf(film).styles ?? []; return l.find((s) => s.id === film?.creative?.style) ?? l[0] ?? null; };
/** phong cách thật của phim: TW để "AI đề xuất" thì lấy kiểu AI ghi trong bảng phân cảnh (style.id) */
export const styleUsed = (film, sb) => { const s = styleOf(film); return s?.id !== 'ai' ? s : STYLES.find((x) => x.id === sb?.style?.id && x.id !== 'ai') ?? s; };

/** độ dài intro/outro dùng khi dựng timeline theo loại phim */
export const brandFor = (film, brand) => ({ intro: kindOf(film).intro ? brand.intro : 0, outro: film?.creative?.outro === false && kindOf(film).scenes ? 0 : brand.outro });

// ───────── tên mặc định khi đẩy lên (TW để trống ô tiêu đề). HDSD: "Tên phim | Sản phẩm" cho cả hai.
// Phim tính năng mới theo quy tắc của đội:
//   Vimeo:   [Tên sản phẩm] Tên tính năng + lợi ích
//   YouTube: Tên tính năng + lợi ích | Tên sản phẩm
export function publishTitles(film) {
  const title = String(film?.title ?? '').trim(), product = String(film?.product ?? '').trim();
  if (!['tinh-nang', 'pr'].includes(kindOf(film).id)) { const t = product ? `${title} | ${product}` : title; return { vimeo: t.slice(0, 128), youtube: t.slice(0, 100) }; }
  return {
    vimeo: (product ? `[${product}] ${title}` : title).slice(0, 128),
    youtube: (product ? `${title} | ${product}` : title).slice(0, 100),
  };
}
