// Ảnh thumbnail của phim (dùng cho YouTube và Vimeo). Cách lấy ảnh đặt ngay trên form phim (publish.thumbMode), để phim
// dựng xong tự đẩy lên đã có thumbnail đúng kế hoạch:
//   intro  — khung hình tiêu đề phim ở intro (mặc định): tự chụp lại sau mỗi lần render
//   frame  — khung hình ở giây publish.thumbAt của phim: tự chụp lại sau mỗi lần render
//   upload — ảnh TW tải lên (giữ nguyên qua các lần render)
//   none   — không đặt thumbnail (Vimeo/YouTube tự chọn)
// Mọi ảnh đều được ffmpeg vẽ lại thành JPEG 1280×720 (16:9, chuẩn YouTube; ảnh khác tỉ lệ thì thêm viền đen) và ≤ 2 MB
// (giới hạn của YouTube). Vẽ lại cũng loại bỏ dữ liệu lạ trong file ảnh tải lên. Lưu ở <thư mục phim>/thumbnail.jpg.
import fs from 'node:fs';
import path from 'node:path';
import { P, exists, run, probe, readJSON } from './lib.mjs';

const MAX = 2 * 1024 * 1024;
const VF = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,format=yuvj420p';
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
export const MODES = ['intro', 'frame', 'upload', 'none'];

export const thumbPath = (slug) => path.join(P(slug).dir, 'thumbnail.jpg');
export const has = (slug) => exists(thumbPath(slug));

/** cách lấy thumbnail của phim. Phim tạo trước khi có lựa chọn này: đã có ảnh thì coi như ảnh tải lên, chưa có thì lấy ở intro */
export function modeOf(film, slug) {
  const m = film.publish?.thumbMode;
  return MODES.includes(m) ? m : has(slug) ? 'upload' : 'intro';
}

async function render(args, out) {
  const tmp = `${out}.tmp.jpg`;
  for (const q of [2, 4, 7]) {
    // lỗi chi tiết của ffmpeg chỉ ghi ra log máy chủ; người dùng thấy câu dễ hiểu
    const code = await run('ffmpeg', ['-v', 'error', '-y', ...args, '-frames:v', '1', '-vf', VF, '-q:v', String(q), tmp], { onLine: (l) => console.warn(`thumbnail: ${l}`) });
    if (code !== 0 || !exists(tmp)) { fs.rmSync(tmp, { force: true }); throw bad('Không đọc được ảnh: file hỏng hoặc không phải ảnh. Dùng ảnh JPG, PNG hoặc WebP.'); }
    if (fs.statSync(tmp).size <= MAX) { fs.renameSync(tmp, out); return out; }
  }
  fs.rmSync(tmp, { force: true });
  throw bad('Ảnh quá chi tiết, nén vẫn lớn hơn 2 MB — chọn ảnh khác.');
}

/** ảnh TW tải lên (đã lưu ở src) → thumbnail.jpg */
export const fromImage = (slug, src) => render(['-i', src], thumbPath(slug));

/** khung hình ở giây t của phim thành phẩm → thumbnail.jpg */
export async function fromFrame(slug, video, t) {
  const s = Number(t);
  if (!Number.isFinite(s) || s < 0) throw bad('Nhập số giây hợp lệ (ví dụ 12.5).');
  if (!video || !exists(video)) throw bad('Phim chưa có bản thành phẩm — dựng phim trước.');
  const { duration } = await probe(video);
  if (duration && s >= duration) throw bad(`Phim chỉ dài ${duration.toFixed(1)} giây — nhập số giây nhỏ hơn.`);
  return render(['-ss', s.toFixed(3), '-i', video], thumbPath(slug));
}

/** giây có tên sản phẩm + tên phim hiện rõ trong intro (tiêu đề hiện từ giây ~4,6; intro mờ dần 0,5 giây cuối).
 *  Phim không có intro (phim giới thiệu tính năng mới): giữa thẻ tiêu đề (lower-third) đầu tiên của phim, không có thẻ thì giây 2. */
export function introAt(slug) {
  const tl = readJSON(P(slug).timeline, {});
  if (Number.isFinite(tl?.intro) && tl.intro > 3) return Math.max(5.5, +(tl.intro - 1.5).toFixed(2));
  if (tl?.lines?.length) {
    const L = tl.lines.find((l) => l.card && tl.cards?.[l.card]?.type === 'lower-third');
    // thẻ lower-third hiện sau ~0,5 giây đầu câu: lấy khoảng 60% câu, tối đa 3 giây sau đầu câu
    if (L) return +Math.min(L.start + 3, L.start + (L.end - L.start) * 0.6).toFixed(2);
    return 2;
  }
  return 6;
}

/** sau khi render xong: chụp lại thumbnail theo cách đã chọn trên form. Trả câu báo cho nhật ký (hoặc null). */
export async function auto(slug, film, video) {
  const mode = modeOf(film, slug);
  if (mode === 'none') return null;
  if (mode === 'upload') return has(slug) ? null : 'chưa có ảnh thumbnail tải lên — Vimeo/YouTube tự chọn ảnh.';
  const t = mode === 'intro' ? introAt(slug) : Math.max(0, +film.publish?.thumbAt || 0);
  try {
    await fromFrame(slug, video, t);
    return `thumbnail: khung hình ${mode === 'intro' ? 'tiêu đề phim' : ''} giây ${t}.`.replace('  ', ' ');
  } catch (e) {
    return `chưa chụp được thumbnail (${e.message})`;
  }
}

export const remove = (slug) => fs.rmSync(thumbPath(slug), { force: true });
