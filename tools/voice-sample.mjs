// Bản nháp file giọng mẫu khi clone: TW tải file lên (dài bao nhiêu cũng được, tối đa 3 phút) → ứng dụng đề xuất đoạn
// 3–8 giây nhiều tiếng nói nhất → TW kéo chỉnh đoạn trên dạng sóng, chọn mức khử ồn, nghe thử → clone đúng đoạn đó.
// Không phải cắt file ở phần mềm khác nữa.
//
// Khử ồn (mức chọn được, nghe thử trước khi clone):
//   off    — giữ nguyên (file thu phòng thu, đã sạch)
//   ai     — bộ khử nhiễu AI của VieNeu (resemble-enhance, ONNX): mặc định, như trước đây
//   strong — tiếng ồn hiện trường: ffmpeg lọc tần thấp (ù, rung bàn) + afftdn (giảm nhiễu đều: quạt, điều hoà, xì)
//            rồi mới qua bộ khử nhiễu AI
// Nháp lưu ở <giọng>/.nhap/<mã>/ (src.wav 44,1 kHz mono + draft.json), tự xoá sau 1 ngày hoặc khi clone xong.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { voicesDir, VIENEU_PY, pyEnv } from './config.mjs';
import { readJSON, writeJSON, exists, run } from './lib.mjs';
import { ROOT } from './platform.mjs';
import { readPcm, frameDb, speechThr } from './steps/voice-upload.mjs';

export const MIN = 3, MAX = 8, MAX_SRC = 180;
const RATE = 44100;
const FPS = 100;
export const DENOISE = { off: 'Không khử ồn', ai: 'Khử ồn AI (mặc định)', strong: 'Khử ồn mạnh (tiếng ồn hiện trường)' };
const STRONG_AF = 'highpass=f=70,afftdn=nr=18:nf=-42:tn=1';
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const r2 = (x) => Math.round(x * 100) / 100;

const root = () => path.join(voicesDir(), '.nhap');
export function dirOf(token) {
  if (!/^[a-f0-9]{16}$/.test(String(token))) throw bad('Bản nháp file mẫu không hợp lệ — tải file lên lại.');
  const d = path.join(root(), token);
  if (!exists(path.join(d, 'draft.json'))) throw bad('Bản nháp file mẫu đã hết hạn — tải file lên lại.', 404);
  return d;
}
export const audioPath = (token, which) => path.join(dirOf(token), which === 'preview' ? 'preview.wav' : 'src.wav');

/** xoá nháp cũ hơn maxAge (mặc định 1 ngày) — gọi mỗi lần tạo nháp mới */
export function cleanupOld(maxAge = 24 * 3600e3) {
  let names = [];
  try { names = fs.readdirSync(root()); } catch { return; }
  for (const n of names) {
    const d = path.join(root(), n);
    try { if (Date.now() - fs.statSync(d).mtimeMs > maxAge) fs.rmSync(d, { recursive: true, force: true }); } catch { /* đang dùng */ }
  }
}
export function remove(token) { try { fs.rmSync(dirOf(token), { recursive: true, force: true }); } catch { /* đã xoá */ } }

/** đoạn đề xuất: cửa sổ ≤ 8 giây có nhiều khung tiếng nói nhất; không bắt đầu/kết thúc giữa một tiếng */
export function suggest(db, duration) {
  const n = db.length;
  if (!n) return { start: 0, end: Math.min(duration, MAX) };
  const thr = speechThr(db);
  const v = Uint8Array.from(db, (x) => (x >= thr ? 1 : 0));
  const W = Math.min(n, MAX * FPS);
  let sum = 0;
  for (let i = 0; i < W; i++) sum += v[i];
  let best = sum, a = 0;
  for (let i = W; i < n; i++) { sum += v[i] - v[i - W]; if (sum > best) { best = sum; a = i - W + 1; } }
  let s = a, e = a + W; // [s, e) theo khung
  // cửa sổ cắt ngang một tiếng ở đầu → lùi điểm đầu tới chỗ lặng kế tiếp (trong 1,5 giây đầu); cuối cũng vậy
  if (s > 0 && v[s] && v[s - 1]) { let k = s; while (k < s + 150 && k < e && v[k]) k++; if (k < s + 150 && k < e) s = k; }
  if (e < n && v[e - 1] && v[e]) { let k = e - 1; while (k > e - 150 && k > s && v[k]) k--; if (k > e - 150 && k > s) e = k + 1; }
  // bỏ lặng thừa hai đầu, chừa 0,15 giây
  let f = s; while (f < e && !v[f]) f++;
  let l = e - 1; while (l > f && !v[l]) l--;
  if (f >= e) return { start: 0, end: r2(Math.min(duration, MAX)) };
  let start = Math.max(0, f / FPS - 0.15), end = Math.min(duration, (l + 1) / FPS + 0.15, start + MAX);
  if (end - start < MIN) { // ít tiếng nói: nới đều hai bên cho đủ 3 giây
    const need = MIN - (end - start);
    start = Math.max(0, start - need / 2); end = Math.min(duration, start + MIN); start = Math.max(0, end - MIN);
  }
  return { start: r2(start), end: r2(end) };
}

/** dạng sóng thu gọn: n cột, mỗi cột là biên độ đỉnh (0–1) */
export function peaksOf(pcm, n = 600) {
  const out = new Array(n).fill(0), per = pcm.length / n;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let k = Math.floor(i * per), e = Math.min(pcm.length, Math.floor((i + 1) * per)); k < e; k++) { const x = Math.abs(pcm[k]); if (x > m) m = x; }
    out[i] = Math.round((m / 32768) * 1000) / 1000;
  }
  const top = Math.max(...out) || 1;
  return out.map((x) => Math.round((x / top) * 1000) / 1000);
}

/** file TW tải lên (đã lưu ở src) → nháp: { token, name, duration, start, end, peaks } */
export async function createDraft(src, { name = '', signal } = {}) {
  cleanupOld();
  const token = crypto.randomBytes(8).toString('hex');
  const dir = path.join(root(), token);
  fs.mkdirSync(dir, { recursive: true });
  const wav = path.join(dir, 'src.wav');
  const code = await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-ar', String(RATE), '-sample_fmt', 's16', '-t', String(MAX_SRC + 1), wav], { onLine: (l) => console.warn(`giọng mẫu: ${l}`), signal });
  const fail = (msg) => { fs.rmSync(dir, { recursive: true, force: true }); throw bad(msg); };
  if (code !== 0 || !exists(wav)) fail('Không đọc được file âm thanh — file hỏng hoặc không phải audio. Dùng wav, mp3, m4a hoặc flac.');
  const pcm = readPcm(wav);
  const duration = pcm.length / RATE;
  if (duration < MIN) fail(`File chỉ dài ${duration.toFixed(1)} giây — cần ít nhất ${MIN} giây giọng nói.`);
  if (duration > MAX_SRC) fail(`File dài hơn ${MAX_SRC / 60} phút — cắt bớt hoặc chọn file ngắn hơn (chỉ cần 3–8 giây giọng nói).`);
  const db = frameDb(pcm, RATE);
  if (Math.max(...db) < -60) fail('File gần như im lặng — không nghe thấy giọng nói.');
  const meta = { name: String(name).slice(0, 200), duration: r2(duration), ...suggest(db, duration), peaks: peaksOf(pcm), createdAt: new Date().toISOString() };
  writeJSON(path.join(dir, 'draft.json'), meta);
  return { token, ...meta };
}

/** kiểm tra đoạn chọn + mức khử ồn; trả bộ tham số đã làm tròn */
export function checkParams(token, { start, end, denoise } = {}) {
  const d = readJSON(path.join(dirOf(token), 'draft.json'), {});
  const s = Number(start), e = Number(end);
  if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e > d.duration + 0.01 || e <= s) throw bad('Đoạn chọn không hợp lệ — kéo lại vùng chọn trên dạng sóng.');
  const len = e - s;
  if (len < MIN - 0.01) throw bad(`Đoạn chọn dài ${len.toFixed(1)} giây — cần ít nhất ${MIN} giây.`);
  if (len > MAX + 0.01) throw bad(`Đoạn chọn dài ${len.toFixed(1)} giây — tối đa ${MAX} giây.`);
  return { start: r2(s), end: r2(Math.min(e, d.duration)), denoise: DENOISE[denoise] ? denoise : 'ai' };
}

const busy = new Set();
/** cắt đoạn + khử ồn theo tham số → file wav out (44,1 kHz mono). Dùng cho nghe thử và cho clone */
export async function render(token, params, out, { log = () => {}, signal } = {}) {
  const p = checkParams(token, params);
  const dir = dirOf(token);
  const len = p.end - p.start;
  const fade = `afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, len - 0.04).toFixed(3)}:d=0.04`;
  const cut = path.join(dir, `cat-${crypto.randomBytes(3).toString('hex')}.wav`);
  try {
    const af = p.denoise === 'strong' ? `${STRONG_AF},${fade}` : fade;
    const code = await run('ffmpeg', ['-v', 'error', '-y', '-ss', p.start.toFixed(3), '-t', len.toFixed(3), '-i', path.join(dir, 'src.wav'), '-af', af, '-ar', String(RATE), '-ac', '1', '-sample_fmt', 's16', cut], { onLine: (l) => log(l), signal });
    if (code !== 0 || !exists(cut)) throw new Error('Không cắt được đoạn mẫu (ffmpeg lỗi).');
    if (p.denoise === 'off') { fs.renameSync(cut, out); return p; }
    const py = VIENEU_PY();
    if (!py || !exists(py)) throw new Error('Chưa cài VieNeu-TTS trên máy (chạy setup.cmd) — chọn "Không khử ồn" hoặc cài VieNeu.');
    let errLine = '';
    const c2 = await run(py, ['-X', 'utf8', path.join(ROOT, 'tools/py/clean_sample.py'), cut, out], { env: pyEnv(), onLine: (l) => { if (/^LỖI/.test(l)) errLine = l.slice(5); if (!/HF_TOKEN|unauthenticated/.test(l)) log(l); }, signal });
    if (c2 !== 0 || !exists(out)) throw new Error(errLine || 'Khử ồn không thành công — thử mức "Không khử ồn".');
    return p;
  } finally { fs.rmSync(cut, { force: true }); }
}

/** bản nghe thử (preview.wav) — mỗi nháp chỉ xử lý một bản một lúc */
export async function preview(token, params) {
  if (busy.has(token)) throw bad('Đang xử lý bản nghe thử trước — chờ vài giây.', 409);
  busy.add(token);
  try {
    const p = await render(token, params, path.join(dirOf(token), 'preview.wav'));
    writeJSON(path.join(dirOf(token), 'preview.json'), p);
    return { ...p, v: Date.now() };
  } finally { busy.delete(token); }
}
