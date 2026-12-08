// Chốt chặn quy định quảng cáo cho phim giới thiệu tính năng mới (loại phim có `adBlock` trong tools/kinds.mjs).
// Luật Quảng cáo, NĐ 342/2025/NĐ-CP, TT 12/2026/TT-BVHTTDL: chỉ cần MỘT chỗ vi phạm (tên phim, lời đọc, chữ trên hình,
// tiêu đề/mô tả đẩy lên) là ứng dụng từ chối dựng phim và đẩy lên, để TW phải sửa trước. Phim loại khác (HDSD…) không bị chặn.
// Gọi ở: hàng đợi (app-server runFilm — từ chối ngay, cả web lẫn Telegram), pipeline (sau bước viết lời, trước sinh giọng,
// sau AI sửa), render (trước mọi lần render, kể cả CLI) và mọi lần đẩy lên Drive/Vimeo/YouTube.
import { P, readJSON } from './lib.mjs';
import { kindOf } from './kinds.mjs';
import { violations, TYPE_LABEL } from './ad-rules.mjs';

/** phim có bị chốt chặn quảng cáo không */
export const blocks = (film) => kindOf(film).adBlock === true;

/** các chỗ vi phạm hiện tại của phim (phim không bị chặn → []).
 *  storyboard=false: bỏ qua chữ trên hình (trước khi AI lập kế hoạch hình — AI phải tự sửa chữ của mình qua lệnh check). */
export function collect(slug, { publish = false, storyboard = true } = {}) {
  const p = P(slug);
  const film = readJSON(p.film, null);
  if (!film || !blocks(film)) return [];
  const lines = readJSON(p.script, { lines: [] }).lines ?? [];
  return violations({ film, lines, storyboard: storyboard ? readJSON(p.storyboard, null) : null, publish });
}

const FIX_AT = {
  title: 'tên phim: Sửa thông tin',
  line: 'lời đọc: tab Kịch bản và giọng',
  screen: 'chữ trên hình: bấm Dựng phim để AI lập lại kế hoạch hình (bắt buộc sửa), hoặc góp ý cho AI ở tab Góp ý cho AI',
  publish: 'tiêu đề/mô tả: tab Xuất bản',
};
const groupOf = (id) => (id === 'title' ? 'title' : id.startsWith('publish.') ? 'publish' : id.includes('.') ? 'screen' : 'line');

/** lỗi từ chối thực thi: message ngắn + hint (danh sách chỗ vi phạm, nơi sửa) + adRules (đủ để giao diện hiện) */
export function refusal(rows, what = 'dựng phim') {
  const list = rows.slice(0, 6).map((r) => `${r.where}: ${r.issues.map((i) => `"${i.term}" (${TYPE_LABEL[i.type]})`).join(', ')}`);
  if (rows.length > 6) list.push(`… và ${rows.length - 6} chỗ khác`);
  const at = [...new Set(rows.map((r) => FIX_AT[groupOf(r.id)]))];
  const e = new Error(`Từ chối ${what}: còn ${rows.length} chỗ vi phạm quy định quảng cáo (Luật Quảng cáo — không dùng từ tuyệt đối, số liệu chưa có nguồn, lời kêu gọi mua hàng). Sửa hết rồi chạy lại.`);
  return Object.assign(e, { status: 422, code: 'AD_RULES', adRules: rows, hint: `${list.join('; ')}. Sửa ở ${at.join('; ')}.` });
}

/** ném lỗi từ chối nếu phim còn chỗ vi phạm. what: việc bị từ chối (hiện cho TW) */
export function assertClean(slug, { what = 'dựng phim', publish = false, storyboard = true } = {}) {
  const rows = collect(slug, { publish, storyboard });
  if (rows.length) throw refusal(rows, what);
}
