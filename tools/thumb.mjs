// Ảnh thumbnail của phim (dùng cho YouTube và Vimeo): TW tải ảnh lên, hoặc lấy một khung hình của phim thành phẩm.
// Mọi ảnh đều được ffmpeg vẽ lại thành JPEG 1280×720 (16:9, chuẩn YouTube; ảnh khác tỉ lệ thì thêm viền đen) và ≤ 2 MB
// (giới hạn của YouTube). Vẽ lại cũng loại bỏ dữ liệu lạ trong file ảnh tải lên. Lưu ở <thư mục phim>/thumbnail.jpg.
import fs from 'node:fs';
import path from 'node:path';
import { P, exists, run, probe } from './lib.mjs';

const MAX = 2 * 1024 * 1024;
const VF = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black,format=yuvj420p';
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

export const thumbPath = (slug) => path.join(P(slug).dir, 'thumbnail.jpg');
export const has = (slug) => exists(thumbPath(slug));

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

export const remove = (slug) => fs.rmSync(thumbPath(slug), { force: true });
