// File đính kèm khi góp ý cho AI sửa phim (1.3.0):
//   - ảnh (png/jpg/webp/svg): AI mở ra xem; muốn hiện trong phim thì dùng ở thẻ chữ ("image": "att/<...>"), ví dụ avatar mascot
//   - video: bản quay màn hình mới THAY CHO một file quay cũ của phim (ứng dụng ghép + phân tích lại, AI sửa lại các câu
//     dùng đoạn đó), hoặc chỉ để AI xem tham khảo.
// Tải lên trước (nháp, <phim>/dinh-kem/nhap/), bấm "Gửi AI sửa" thì chuyển sang <phim>/dinh-kem/<lần gửi>/ và đưa vào việc sửa.
// Bản quay thay thế lưu ĐÚNG TÊN file cũ (…/<lần gửi>/thay/<tên cũ>) để phần ghép video giữ tên đoạn như trước.
import fs from 'node:fs';
import path from 'node:path';
import { P, exists } from './lib.mjs';

export const IMAGE = /\.(png|jpe?g|webp|svg)$/i;
export const VIDEO = /\.(mp4|mov|mkv|webm|avi|m4v)$/i;
export const LIMIT = { image: 20 << 20, video: 8 * 1024 ** 3 };
export const MAX_FILES = 10;
const bad = (status, msg, hint) => Object.assign(new Error(msg), { status, ...(hint ? { hint } : {}) });

export const dirOf = (slug) => path.join(P(slug).dir, 'dinh-kem');
const draftDir = (slug) => path.join(dirOf(slug), 'nhap');
export const kindOf = (name) => (IMAGE.test(name) ? 'image' : VIDEO.test(name) ? 'video' : null);

/** tên file an toàn (giữ chữ tiếng Việt), không đường dẫn */
export function cleanName(name) {
  const n = path.basename(String(name ?? '')).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!n || n.startsWith('.')) throw bad(400, 'Tên file không hợp lệ.');
  if (!kindOf(n)) throw bad(400, 'Chỉ đính kèm được ảnh (PNG, JPG, WebP, SVG) hoặc video quay màn hình (MP4, MOV, MKV, WebM, AVI).');
  return n;
}

const inside = (root, name) => {
  const f = path.resolve(root, name);
  if (!f.startsWith(path.resolve(root) + path.sep)) throw bad(403, 'Đường dẫn không hợp lệ.');
  return f;
};

/** đường dẫn lưu file nháp (máy chủ ghi vào đây khi TW tải lên) */
export function draftPath(slug, name) {
  const n = cleanName(name);
  const now = listDraft(slug);
  if (now.length >= MAX_FILES && !now.some((x) => x.name === n)) throw bad(400, `Mỗi lần góp ý đính kèm tối đa ${MAX_FILES} file.`);
  fs.mkdirSync(draftDir(slug), { recursive: true });
  return inside(draftDir(slug), n);
}

export function listDraft(slug) {
  const d = draftDir(slug);
  if (!exists(d)) return [];
  return fs.readdirSync(d).filter((n) => !n.endsWith('.part') && kindOf(n)).sort()
    .map((name) => ({ name, kind: kindOf(name), size: fs.statSync(path.join(d, name)).size }));
}
export const draftFile = (slug, name) => inside(draftDir(slug), cleanName(name));
export function removeDraft(slug, name) { fs.rmSync(draftFile(slug, name), { force: true }); }

/** tên các file quay màn hình của phim (đoạn trong video ghép), để chọn "thay cho file nào" */
export function recordings(film) {
  const v = film.video;
  if (!v) return [];
  if (v.parts?.length) return v.parts.map((x) => ({ name: x.name, start: x.start, end: x.end }));
  return [{ name: path.basename(v.original ?? v.path), start: 0, end: v.duration }];
}

/** lúc gửi góp ý: chuyển file nháp sang thư mục của lần gửi.
 *  picks: [{ name, replace? }] — replace = tên file quay cũ mà video này thay thế (phải là một trong recordings()).
 *  Trả [{ name, kind, abs, rel, replace }]; rel = đường dẫn dùng trong storyboard ("att/<lần gửi>/<tên>"). */
export function take(slug, picks, film) {
  const draft = new Map(listDraft(slug).map((x) => [x.name, x]));
  const names = new Set(recordings(film).map((x) => x.name));
  const list = (Array.isArray(picks) ? picks : []).slice(0, MAX_FILES);
  const seen = new Set();
  for (const p of list) {
    const n = cleanName(p?.name);
    if (!draft.has(n)) throw bad(400, `Không thấy file đính kèm "${n}" — tải lên lại.`);
    if (p.replace != null && p.replace !== '') {
      if (draft.get(n).kind !== 'video') throw bad(400, `"${n}" không phải video nên không thay được bản quay.`);
      if (!names.has(p.replace)) throw bad(400, `Phim không có file quay "${p.replace}".`, 'Chọn lại file quay cần thay trong danh sách.');
      if (seen.has(p.replace)) throw bad(400, `Hai video cùng thay cho "${p.replace}" — mỗi file quay chỉ thay bằng một video.`);
      seen.add(p.replace);
    }
  }
  if (!list.length) return [];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const out = [];
  for (const p of list) {
    const n = cleanName(p.name);
    const it = draft.get(n);
    const sub = p.replace ? path.join(stamp, 'thay') : stamp;
    const fileName = p.replace ? p.replace : n; // bản quay thay thế mang đúng tên file cũ
    const abs = path.join(dirOf(slug), sub, fileName);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.renameSync(path.join(draftDir(slug), n), abs);
    out.push({ name: n, kind: it.kind, abs, rel: `att/${sub.split(path.sep).join('/')}/${fileName}`, replace: p.replace || null });
  }
  return out;
}

/** "att/<...>" trong storyboard → file thật trong <phim>/dinh-kem (null nếu sai/không có) */
export function resolveRel(slug, rel) {
  if (typeof rel !== 'string' || !rel.startsWith('att/')) return null;
  const parts = rel.slice(4).split('/');
  if (parts.some((x) => !x || x === '.' || x === '..')) return null;
  const f = path.join(dirOf(slug), ...parts);
  return exists(f) && fs.statSync(f).isFile() ? f : null;
}
