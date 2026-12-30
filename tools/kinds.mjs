// Loại phim của TW Film Agent. Chọn loại khi TẠO phim (không đổi sau đó); mỗi loại đi theo nhánh riêng của pipeline:
// quy chuẩn AI (skill), lời dặn viết lời, có intro hay không, tag dữ liệu, che thông tin, nhạc nền, tên phim khi đẩy lên.
// Dùng chung cho máy chủ, CLI, Telegram và giao diện (không phụ thuộc thư viện nào).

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
    styles: [
      // live: tỷ lệ thời lượng tối thiểu là video chuyển động thật (director.check nhắc khi thiếu)
      { id: 'dien-anh', live: 0.7, label: 'Điện ảnh, viễn tưởng', desc: 'Gần như toàn video AI như phim chiếu rạp: người, robot, không gian tương lai; chữ và đồ hoạ khái niệm phủ lên.' },
      { id: 'ket-hop', live: 0.5, label: 'Video AI kết hợp giao diện phần mềm', desc: 'Video AI mở đầu và nối mạch, giữa phim là màn hình phần mềm trong khung điện thoại, máy tính.' },
    ],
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
    styles: [
      { id: 'nguoi-that', live: 0.7, label: 'Người thật (video AI) và giao diện', desc: 'Câu chuyện của nhân vật như phim quảng cáo quay thật; giao diện phần mềm nổi trên cảnh quay.' },
      { id: '3d', live: 0.6, label: 'Thế giới 3D và mascot', desc: 'Video 3D sinh động như phim hoạt hình chiếu rạp, có mascot dẫn chuyện; không vẽ phẳng 2D, không ảnh tĩnh.' },
    ],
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
