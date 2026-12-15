// Tiện ích dùng chung: đọc/ghi JSON, slug tiếng Việt, đường dẫn dự án phim, chạy lệnh con.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { projectsDir } from './config.mjs';

export const readJSON = (f, fallback) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (fallback !== undefined) return fallback; throw e; }
};
const LOCKED = new Set(['EPERM', 'EBUSY', 'EACCES']);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** ghi JSON an toàn: ghi file tạm rồi đổi tên. Trên Windows, Google Drive/antivirus hay giữ khoá file vừa ghi
 *  vài trăm ms → rename báo EPERM. Thử lại tới ~3 giây; vẫn khoá thì ghi đè trực tiếp (bẫy #13). */
export function writeJSON(f, v, pretty = true) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const data = JSON.stringify(v, null, pretty ? 1 : 0);
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, f); return v; } catch (e) {
      if (!LOCKED.has(e.code)) { fs.rmSync(tmp, { force: true }); throw e; }
      if (i < 12) { pause(50 * (i + 1)); continue; }
      fs.writeFileSync(f, data);
      fs.rmSync(tmp, { force: true });
      return v;
    }
  }
}

// "Hướng dẫn kết nối Zimbra" → "huong-dan-ket-noi-zimbra"
export const slugify = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'phim';
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
// tên file an toàn trên Windows/Drive
export const safeName = (s) => String(s ?? '').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'phim';

export function projectDir(slug) {
  if (!SLUG_RE.test(String(slug))) throw Object.assign(new Error(`Mã phim không hợp lệ: ${slug}`), { status: 400 });
  return path.join(projectsDir(), slug);
}
// các file/thư mục trong một dự án phim
export function P(slug) {
  const d = projectDir(slug);
  return {
    dir: d,
    film: path.join(d, 'film.json'),          // form của TW (nguồn sự thật về thông tin phim)
    script: path.join(d, 'script.json'),      // lời thoại: [{id, text, say}]
    storyboard: path.join(d, 'storyboard.json'), // kế hoạch hình do AI lập (đoạn nguồn, camera, highlight, thẻ chữ, vùng che)
    source: path.join(d, 'source'),           // video quay màn hình, kịch bản, tư liệu tải từ Drive
    frames: path.join(d, 'frames'),           // ảnh trích để AI phân tích
    voice: path.join(d, 'voice'),             // raw/ + final/ + manifest.json
    pub: path.join(d, 'public'),              // thư mục public của Remotion cho phim này
    timeline: path.join(d, 'public', 'timeline.json'),
    stills: path.join(d, 'stills'),
    out: path.join(d, 'out'),
    notes: path.join(d, 'gop-y.md'),          // góp ý của TW cho AI sửa
    log: path.join(d, 'nhat-ky.log'),
  };
}

export const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

/** chạy lệnh con, đẩy từng dòng stdout/stderr ra onLine; trả Promise<code>. signal để dừng. */
export function run(cmd, args, { cwd, env, onLine = (l) => process.stdout.write(`${l}\n`), signal } = {}) {
  return new Promise((ok, no) => {
    const ch = spawn(cmd, args, { cwd, env: env ?? process.env, windowsHide: true, signal });
    const pipe = (s) => { let buf = ''; s.setEncoding('utf8'); s.on('data', (d) => { buf += d; const parts = buf.split(/\r?\n|\r/); buf = parts.pop(); parts.forEach((l) => l && onLine(l)); }); s.on('end', () => buf && onLine(buf)); };
    pipe(ch.stdout); pipe(ch.stderr);
    ch.on('error', (e) => (e.name === 'AbortError' ? no(Object.assign(new Error('Đã dừng'), { aborted: true })) : no(spawnError(cmd, e))));
    ch.on('close', (code) => ok(code));
  });
}

/** Lỗi khởi chạy chương trình (spawn ENOENT/UNKNOWN/EACCES) → nói rõ chương trình nào và cách sửa, thay vì "spawn UNKNOWN" */
export function spawnError(cmd, e) {
  if (!/^spawn\b/.test(e?.syscall ?? '') && !/^spawn /.test(e?.message ?? '')) return e;
  const name = path.basename(String(cmd));
  const why = e.code === 'ENOENT' ? 'chưa cài hoặc không có trong PATH' : e.code === 'EACCES' ? 'không có quyền chạy' : `Windows không mở được file chạy (${e.code ?? e.message})`;
  return Object.assign(new Error(`Không chạy được ${name}: ${why}. Mở Thiết lập › Máy và hiệu năng xem công cụ nào còn đỏ, rồi chạy "TW Film Agent - cài lại thành phần" (hoặc setup.cmd).`), { code: e.code, cause: e });
}
/** tham số ffmpeg khi ghi ảnh JPG từ video: mjpeg của ffmpeg mới từ chối dải màu hẹp (TV)
 *  "Non full-range YUV is non-standard" → mã -22 (máy TW 15/12, video "…_Final.mp4" dùng thẳng làm nguồn).
 *  Đổi hẳn sang dải đầy đủ ở bộ lọc, và nếu vẫn lọt dải hẹp thì cho bộ mã hoá chấp nhận. Dùng: ['-vf', jpegVf('scale=…'), ...JPEG_OUT] */
export const jpegVf = (vf) => `${vf ? `${vf},` : ''}scale=out_range=full`;
export const JPEG_OUT = ['-strict', 'unofficial'];

// mã thoát Windows của chương trình trả số âm (ffmpeg trả AVERROR = -errno): 4294967274 → -22
const ERRNO = { 1: 'Operation not permitted', 2: 'No such file or directory', 5: 'I/O error', 12: 'Out of memory', 13: 'Permission denied', 22: 'Invalid argument', 28: 'No space left on device' };
export function exitText(code) {
  const s = code > 0x7fffffff ? code - 0x100000000 : code;
  return s < 0 ? `${s}${ERRNO[-s] ? `, ${ERRNO[-s]}` : ''}` : String(code);
}
/** như run, lỗi thì ném Error kèm vài dòng cuối chương trình in ra (trước đây chỉ có mã thoát: TW không biết lỗi gì — máy NTNANH2 14/12,
 *  "ffmpeg thoát với mã 4294967274"). Bỏ dòng tiến độ (frame=/time=/size=) khỏi phần trích. */
export async function mustRun(cmd, args, opts = {}) {
  // giữ 3 dòng đầu (ffmpeg in nguyên nhân trước, vd "Invalid value NaN for volume") + 2 dòng cuối
  const head = [], tail = [];
  const onLine = opts.onLine ?? ((l) => process.stdout.write(`${l}\n`));
  const keep = (l) => {
    const t = l.trim().replace(/ @ (0x)?[0-9a-f]{8,}\]/gi, ']');
    if (!t || /^\s*(frame|size)=|time=\d/.test(t)) return;
    if (head.length < 3) head.push(t); else { tail.push(t); if (tail.length > 2) tail.shift(); }
  };
  const code = await run(cmd, args, { ...opts, onLine: (l) => { onLine(l); keep(l); } });
  if (code !== 0) {
    const out = [...head, ...(tail.length ? ['…', ...tail] : [])];
    const why = out.join(' | ').slice(0, 600);
    throw Object.assign(new Error(`${path.basename(cmd)} thoát với mã ${exitText(code)}${why ? `: ${why}` : ''}`), { exitCode: code, output: out });
  }
}

/** ffprobe: { width, height, duration, fps } của video đầu tiên trong file */
export async function probe(file) {
  let out = '';
  await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate:format=duration', '-of', 'json', file], { onLine: (l) => { out += l; } });
  const j = JSON.parse(out || '{}');
  const s = j.streams?.[0] ?? {};
  const [a, b] = String(s.avg_frame_rate ?? '30/1').split('/').map(Number);
  return { width: s.width ?? 0, height: s.height ?? 0, duration: +(j.format?.duration ?? 0), fps: b ? a / b : 30 };
}
