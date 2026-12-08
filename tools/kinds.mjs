// Loại phim của TW Film Agent. Chọn loại khi TẠO phim (không đổi sau đó); mỗi loại đi theo nhánh riêng của pipeline:
// quy chuẩn AI (skill), lời dặn viết lời, có intro hay không, tag dữ liệu, che thông tin, nhạc nền, tên phim khi đẩy lên.
// Dùng chung cho máy chủ, CLI, Telegram và giao diện (không phụ thuộc thư viện nào).

export const KINDS = {
  hdsd: {
    id: 'hdsd',
    label: 'Hướng dẫn sử dụng',
    short: 'HDSD',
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
};
export const KIND_IDS = Object.keys(KINDS);
export const DEFAULT_KIND = 'hdsd';

/** loại phim của một phim (phim tạo trước khi có loại phim = HDSD) */
export const kindOf = (film) => KINDS[film?.kind] ?? KINDS[DEFAULT_KIND];

/** độ dài intro/outro dùng khi dựng timeline theo loại phim */
export const brandFor = (film, brand) => ({ intro: kindOf(film).intro ? brand.intro : 0, outro: brand.outro });

// ───────── tên mặc định khi đẩy lên (TW để trống ô tiêu đề). HDSD: "Tên phim | Sản phẩm" cho cả hai.
// Phim tính năng mới theo quy tắc của đội:
//   Vimeo:   [Tên sản phẩm] Tên tính năng + lợi ích
//   YouTube: Tên tính năng + lợi ích | Tên sản phẩm
export function publishTitles(film) {
  const title = String(film?.title ?? '').trim(), product = String(film?.product ?? '').trim();
  if (kindOf(film).id !== 'tinh-nang') { const t = product ? `${title} | ${product}` : title; return { vimeo: t.slice(0, 128), youtube: t.slice(0, 100) }; }
  return {
    vimeo: (product ? `[${product}] ${title}` : title).slice(0, 128),
    youtube: (product ? `${title} | ${product}` : title).slice(0, 100),
  };
}
