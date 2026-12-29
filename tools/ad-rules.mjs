// Kiểm từ ngữ quảng cáo cho phim giới thiệu tính năng mới (Luật Quảng cáo, Nghị định 342/2025/NĐ-CP, Thông tư 12/2026/TT-BVHTTDL
// theo quy tắc làm phim của đội TW): không dùng từ tuyệt đối/phóng đại, không đưa số liệu chưa có nguồn, hạn chế kêu gọi mua hàng.
// Phim tính năng: còn MỘT chỗ vi phạm là ứng dụng TỪ CHỐI dựng phim và đẩy lên (chốt chặn ở tools/ad-gate.mjs) — TW phải sửa.
// File này không dùng thư viện Node: dùng chung máy chủ, AI (qua lệnh check) và giao diện (kiểm ngay trên chữ đang sửa).

/** từ/cụm từ tuyệt đối bị cấm khi chưa có tài liệu chứng minh (nhãn hiện cho TW) */
export const BANNED_LABELS = ['tốt nhất', 'số 1', 'duy nhất', '100%', 'hoàn hảo', 'nhanh nhất', 'hiệu quả nhất', 'hàng đầu', 'vượt trội', 'tuyệt đối'];

const B = '(?<![\\p{L}\\p{N}])'; // đầu từ (chữ tiếng Việt có dấu nên không dùng \b)
const E = '(?![\\p{L}\\p{N}])'; // cuối từ
const rx = (s) => new RegExp(`${B}(?:${s})${E}`, 'giu');

// "<tính từ> nhất" là so sánh tuyệt đối — trừ các từ thường dùng không mang nghĩa so sánh
// (thống nhất, ít nhất, mới nhất, gần nhất…; "duy nhất" đã có ở luật từ tuyệt đối)
const NOT_SUPERLATIVE = new Set(['thống', 'hợp', 'đồng', 'ít', 'thứ', 'duy', 'mới', 'gần', 'sớm', 'muộn', 'trễ', 'đầu', 'cuối', 'không', 'là', 'thì', 'và']);

const RULES = [
  { type: 'absolute', re: rx('(?:hiệu\\s*quả|tốt|nhanh|rẻ|tiện\\s*lợi|dễ\\s*dùng|đơn\\s*giản|mạnh|thông\\s*minh|chính\\s*xác|an\\s*toàn|tối\\s*ưu)\\s*nhất|số\\s*(?:1|một)|top\\s*1|hàng\\s*đầu|duy\\s*nhất|hoàn\\s*hảo|tuyệt\\s*đối|vượt\\s*trội|100\\s*%|một\\s*trăm\\s*phần\\s*trăm|tuyệt\\s*vời\\s*nhất|đầu\\s*tiên\\s*(?:và\\s*duy\\s*nhất\\s*)?tại\\s*việt\\s*nam|không\\s*thể\\s*thay\\s*thế|cam\\s*kết\\s*hiệu\\s*quả'),
    hint: 'từ ngữ tuyệt đối/phóng đại — bỏ hoặc thay bằng mô tả cụ thể việc tính năng làm được' },
  { type: 'absolute', re: /(?<![\p{L}\p{N}])([\p{L}]+)\s+nhất(?![\p{L}\p{N}])(?!\s+(?:định|là|quán|thiết|trí)(?![\p{L}]))/giu, superlative: true,
    hint: 'so sánh nhất — không khẳng định hơn mọi sản phẩm khác khi chưa có tài liệu chứng minh' },
  { type: 'number', re: /(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:%|phần\s*trăm|lần(?![\p{L}])|x(?![\p{L}]))/giu,
    hint: 'số liệu, tỷ lệ — chỉ đưa vào khi đã có nguồn chính thức được đơn vị chuyên môn xác nhận' },
  { type: 'number', re: rx('(?:gấp|tăng|giảm|tiết\\s*kiệm|rút\\s*ngắn)\\s+(?:\\d+|hai|ba|bốn|năm|mười)\\s*(?:lần|%)'),
    hint: 'số liệu hiệu quả — chỉ đưa vào khi đã có nguồn chính thức' },
  { type: 'cta', re: rx('mua\\s*ngay|đăng\\s*ký\\s*ngay|liên\\s*hệ\\s*ngay|đặt\\s*mua|nhanh\\s*tay|ưu\\s*đãi|khuyến\\s*mãi|giảm\\s*giá|đừng\\s*bỏ\\s*lỡ'),
    hint: 'lời kêu gọi mua hàng/tiếp thị — hạn chế trong phim giới thiệu tính năng' },
];
export const TYPE_LABEL = { absolute: 'Từ tuyệt đối', number: 'Số liệu cần nguồn', cta: 'Kêu gọi mua hàng' };

/** các chỗ cần xem lại trong một đoạn chữ → [{ term, type, hint }] (mỗi cụm một lần) */
export function scan(text) {
  const s = String(text ?? '').normalize('NFC');
  const out = [], seen = new Set();
  for (const r of RULES) {
    r.re.lastIndex = 0;
    for (const m of s.matchAll(r.re)) {
      if (r.superlative && NOT_SUPERLATIVE.has(m[1].toLowerCase())) continue;
      const term = m[0].trim();
      const key = term.toLowerCase();
      // một cụm đã báo (vd "duy nhất", "tiết kiệm 50%") → không báo lại phần chồng lên ("50%")
      if ([...seen].some((k) => k.includes(key) || key.includes(k))) continue;
      seen.add(key);
      out.push({ term, type: r.type, hint: r.hint });
    }
  }
  return out;
}

/** kiểm các câu lời đọc [{ id, text }] → [{ id, text, issues }] (chỉ câu có vấn đề) */
export const scanLines = (lines) => (lines ?? []).map((l) => ({ id: l.id, text: l.text, issues: scan(l.text) })).filter((l) => l.issues.length);

// phim Sự kiện, PR: chữ nằm trong các lớp hình của bảng phân cảnh (tools/creative/scenes.mjs)
/** mọi cảnh quay của bảng phân cảnh, kèm mã cảnh */
export const allShots = (sb) => (sb?.scenes ?? []).flatMap((s) => (s.shots ?? []).map((x) => ({ ...x, scene: s.id })));
/** duyệt mọi lớp hình, kể cả lớp con trong khung điện thoại, nhóm… */
export function eachLayer(list, fn, at = '') {
  for (const [i, l] of (list ?? []).entries()) { fn(l, `${at}${i}`); if (Array.isArray(l?.children)) eachLayer(l.children, fn, `${at}${i}.`); }
}

/** mọi chữ hiện trên hình (cho chốt quảng cáo): [{ id: "<cảnh quay>.<lớp>", text }] */
export function screenTexts(sb) {
  const out = [];
  for (const s of allShots(sb)) {
    eachLayer(s.layers, (l, at) => {
      const t = [l.text, l.name, l.role, l.title, ...(l.messages ?? []).map((m) => m?.text), ...(l.items ?? []).flatMap((x) => (typeof x === 'string' ? [x] : [x?.title, x?.text])),
        l.type === 'counter' ? `${l.prefix ?? ''}${l.to ?? ''}${l.suffix ?? ''}` : null,
        l.type === 'svg' ? [...String(l.svg ?? '').matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi)].map((m) => m[1].replace(/<[^>]+>/g, ' ')).join(' · ') : null].filter((x) => typeof x === 'string' && x.trim());
      if (t.length) out.push({ id: `${s.id}.${at}`, text: t.join(' · ') });
    });
  }
  return out;
}

/** mọi chữ hiện trên hình của storyboard (thẻ chữ, nhãn bước, highlight) — chữ trên hình cũng là nội dung quảng cáo */
export function storyboardTexts(sb) {
  if (Array.isArray(sb?.scenes)) return screenTexts(sb);
  const out = [];
  const add = (where, t) => { if (typeof t === 'string' && t.trim()) out.push({ id: where, text: t }); };
  for (const [k, c] of Object.entries(sb?.cards ?? {})) {
    add(`cards.${k}`, [c.title, c.subtitle, c.footer].filter(Boolean).join(' · '));
    for (const st of c.steps ?? []) add(`cards.${k}`, typeof st === 'string' ? st : [st.title, st.desc].filter(Boolean).join(' · '));
    for (const it of c.items ?? []) { add(`cards.${k}`, it.text); for (const x of it.compare ?? []) add(`cards.${k}`, `${x.head} ${x.val}`); }
  }
  for (const L of sb?.lines ?? []) { add(`${L.id}.chip`, L.chip); add(`${L.id}.case`, L.case); for (const h of L.hl ?? []) add(`${L.id}.hl`, h.label); }
  return out;
}

/** một dòng cảnh báo ngắn cho log / lệnh check */
export const describe = (row) => `${row.id}: ${row.issues.map((i) => `"${i.term}" (${TYPE_LABEL[i.type]})`).join(', ')} — ${row.issues[0].hint}.`;

// ───────── toàn bộ nội dung một phim tính năng phải sạch trước khi dựng / đẩy lên
const PUBLISH_FIELDS = { vimeoTitle: 'Tiêu đề Vimeo', vimeoDescription: 'Mô tả Vimeo', youtubeTitle: 'Tiêu đề YouTube', youtubeDescription: 'Mô tả YouTube' };

/** chỗ hiện cho TW: tên phim, câu lời đọc, chữ trên hình, thông tin đẩy lên */
export function whereOf(id) {
  if (id === 'title') return 'Tên phim';
  if (id.startsWith('publish.')) return PUBLISH_FIELDS[id.slice(8)] ?? id;
  return id.includes('.') ? `Chữ trên hình (${id})` : `Câu ${id}`;
}

/** mọi chữ của phim cần kiểm. lines: [{id, text}] (script.json), storyboard: storyboard.json, publish: kiểm cả tiêu đề/mô tả đẩy lên */
export function filmTexts({ film, lines = [], storyboard = null, publish = false } = {}) {
  const out = [];
  if (film?.title) out.push({ id: 'title', text: film.title });
  for (const l of lines ?? []) if (l?.text) out.push({ id: l.id, text: l.text });
  out.push(...storyboardTexts(storyboard));
  if (publish) for (const k of Object.keys(PUBLISH_FIELDS)) if (String(film?.publish?.[k] ?? '').trim()) out.push({ id: `publish.${k}`, text: film.publish[k] });
  return out;
}

/** các chỗ vi phạm của phim → [{ id, where, text, issues }] */
export const violations = (args) => scanLines(filmTexts(args)).map((r) => ({ ...r, where: whereOf(r.id) }));
