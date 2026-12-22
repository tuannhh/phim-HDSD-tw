// Lời đọc từ voice thu sẵn (TW tự thu: giọng vùng miền riêng, đồng nhất cả series) — chạy THAY VieNeu cho phim nào chọn
// "Voice thu sẵn"; VieNeu vẫn là mặc định. TW đọc lần lượt các câu theo kịch bản, nghỉ ~1 giây giữa hai câu.
//
// Tải lên → ffmpeg đổi sang wav mono 48 kHz + chuẩn âm lượng CẢ FILE một lần (giữ độ to tự nhiên giữa các câu)
//        → dò khoảng lặng → chọn N−1 chỗ cắt (N = số câu) bằng quy hoạch động: ưu tiên chỗ nghỉ dài, độ dài từng đoạn
//          gần với độ dài ước theo số tiếng của câu → split.json { cuts: [{id, start, end}] }
// TW nghe thử từng đoạn và chỉnh điểm cắt trên trang nếu cần. Bước lời đọc cắt rec.wav theo cuts → voice/final/<id>.wav
// + manifest.json giống hệt đầu ra của VieNeu, nên timeline/render không phải biết lời đọc đến từ đâu.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { P, readJSON, writeJSON, exists, run, mustRun } from '../lib.mjs';
import { settings } from '../config.mjs';
import { speakable } from './script.mjs';

const RATE = 48000; // bằng lời đọc VieNeu (final/*.wav: pcm_s16le 48 kHz mono)
const FPS = 100; // khung phân tích 10 ms

// `sub`: thư mục chứa bản thu trong phim. Voice TW tải lên ở "voice-upload"; lời đọc OneAI (tools/tts/oneai.mjs) đi chung
// đường cắt câu nhưng ở thư mục RIÊNG "voice-oneai" — hai nguồn không ghi đè file thu, điểm cắt chỉnh tay của nhau.
export const UPLOAD_DIR = 'voice-upload';
export const dirOf = (slug, sub = UPLOAD_DIR) => path.join(P(slug).dir, sub);
const files = (slug, sub) => { const d = dirOf(slug, sub); return { dir: d, rec: path.join(d, 'rec.wav'), split: path.join(d, 'split.json') }; };
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const r3 = (x) => Math.round(x * 1000) / 1000;

// ───────── đọc/ghi wav PCM 16-bit mono
export function readPcm(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('rec.wav hỏng.');
  let o = 12;
  while (o + 8 <= buf.length) {
    const id = buf.toString('ascii', o, o + 4), size = buf.readUInt32LE(o + 4);
    // chép ra ArrayBuffer riêng: Int16Array cần vị trí bắt đầu chia hết cho 2, Buffer đọc từ file không bảo đảm điều đó
    if (id === 'data') { const n = Math.min(size, buf.length - o - 8) >> 1; return new Int16Array(Uint8Array.prototype.slice.call(buf, o + 8, o + 8 + n * 2).buffer); }
    o += 8 + size + (size & 1);
  }
  throw new Error('rec.wav không có dữ liệu âm thanh.');
}
function writeWav(file, pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length * 2, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length * 2, 40);
  fs.writeFileSync(file, Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.length * 2)]));
}

/** năng lượng (dB) từng khung 10 ms */
export function frameDb(pcm, rate = RATE) {
  const hop = Math.round(rate / FPS), n = Math.floor(pcm.length / hop);
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * hop, e = k + hop; k < e; k++) { const v = pcm[k] / 32768; s += v * v; }
    db[i] = 10 * Math.log10(s / hop + 1e-12);
  }
  return db;
}

const pct = (arr, p) => { const a = Float32Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.max(0, Math.floor(p * a.length)))]; };

/** ngưỡng (dB) phân biệt tiếng nói với lặng/nền ồn, tính theo nền ồn của chính file */
export function speechThr(db) {
  // Đoạn im tuyệt đối (lặng chèn khi biên tập, noise gate) kéo nền xuống -120 dB → chặn nền ở -90 dB và không cho
  // ngưỡng thấp hơn đỉnh tiếng nói 40 dB, kẻo tiếng ồn giữa hai câu bị tính là lời
  const floor = Math.max(-90, pct(db, 0.1)), loud = pct(db, 0.95);
  return Math.max(floor + Math.max(6, 0.25 * (loud - floor)), loud - 40);
}

/** khoảng lặng bên trong phần có tiếng: [{start, end}] (giây) + đầu/cuối phần có tiếng */
export function findGaps(db, { minGap = 0.18 } = {}) {
  if (!db.length) return { speechStart: 0, speechEnd: 0, gaps: [] };
  const thr = speechThr(db);
  let first = -1, last = -1;
  for (let i = 0; i < db.length; i++) if (db[i] >= thr) { if (first < 0) first = i; last = i; }
  if (first < 0) return { speechStart: 0, speechEnd: 0, gaps: [] };
  const gaps = [];
  for (let i = first; i <= last;) {
    if (db[i] >= thr) { i++; continue; }
    let j = i;
    while (j <= last && db[j] < thr) j++;
    if ((j - i) / FPS >= minGap) gaps.push({ start: i / FPS, end: j / FPS });
    i = j;
  }
  return { speechStart: first / FPS, speechEnd: (last + 1) / FPS, gaps };
}

/** "trọng lượng" đọc của một câu ≈ số tiếng + chỗ ngắt (tiếng Việt: mỗi chữ cách nhau là một tiếng) */
export const weightOf = (say) => {
  const s = String(say ?? '');
  return Math.max(1, s.split(/\s+/).filter(Boolean).length + 1.5 * (s.match(/[.!?…]/g) ?? []).length + 0.8 * (s.match(/[,;:]/g) ?? []).length);
};

/**
 * Chọn N−1 chỗ cắt trong các khoảng lặng. Chi phí = Σ (ln(độ dài đoạn / độ dài ước))² − λ·Σ điểm khoảng lặng (dài hơn = tốt hơn).
 * Trả về chỉ số khoảng lặng được chọn (tăng dần). Ném lỗi nếu không đủ khoảng lặng.
 */
export function chooseCuts({ speechStart, speechEnd, gaps }, weights, { lambda = 0.6 } = {}) {
  const N = weights.length, G = gaps.length;
  if (N <= 1) return [];
  if (G < N - 1) throw bad(`Chỉ tìm thấy ${G} chỗ nghỉ trong file thu, kịch bản có ${N} câu (cần ít nhất ${N - 1} chỗ nghỉ). Đọc lại và nghỉ khoảng 1 giây giữa hai câu, hoặc gộp bớt câu trong kịch bản.`);
  const total = speechEnd - speechStart, W = weights.reduce((a, b) => a + b, 0);
  const E = weights.map((w) => (total * w) / W);
  const mid = gaps.map((g) => (g.start + g.end) / 2);
  const score = gaps.map((g) => Math.min(g.end - g.start, 1.5) / 1.5);
  const seg = (a, b, i) => { const d = b - a; return d <= 0.05 ? 1e6 : Math.log(d / E[i]) ** 2; };
  // f[i][j]: chi phí tốt nhất khi chỗ cắt thứ i (0-based, kết thúc câu i) nằm ở khoảng lặng j
  const f = Array.from({ length: N - 1 }, () => new Float64Array(G).fill(Infinity));
  const from = Array.from({ length: N - 1 }, () => new Int32Array(G).fill(-1));
  for (let j = 0; j < G; j++) if (j <= G - (N - 1)) f[0][j] = seg(speechStart, mid[j], 0) - lambda * score[j];
  for (let i = 1; i < N - 1; i++) {
    for (let j = i; j <= G - (N - 1 - i); j++) {
      let best = Infinity, arg = -1;
      for (let k = i - 1; k < j; k++) {
        if (f[i - 1][k] === Infinity) continue;
        const c = f[i - 1][k] + seg(mid[k], mid[j], i);
        if (c < best) { best = c; arg = k; }
      }
      if (arg >= 0) { f[i][j] = best - lambda * score[j]; from[i][j] = arg; }
    }
  }
  let best = Infinity, arg = -1;
  for (let j = N - 2; j < G; j++) {
    const c = f[N - 2][j] + seg(mid[j], speechEnd, N - 1);
    if (c < best) { best = c; arg = j; }
  }
  const picks = [];
  for (let i = N - 2, j = arg; i >= 0; j = from[i][j], i--) picks.unshift(j);
  return picks;
}

/** chỗ cắt → đoạn [start, end] từng câu: giữ chút hơi thở trước câu và đuôi tiếng sau câu, không lấn sang câu khác */
export function cutsFrom(an, picks, ids, duration) {
  const { speechStart, speechEnd, gaps } = an;
  return ids.map((id, i) => {
    const gPrev = i ? gaps[picks[i - 1]] : null, gNext = i < ids.length - 1 ? gaps[picks[i]] : null;
    // phần đuôi câu nhỏ dần dưới ngưỡng lặng (nhất là file có tiếng ồn nền) → lấy dư về cuối nhiều hơn về đầu
    const start = gPrev ? gPrev.end - Math.min(0.15, (gPrev.end - gPrev.start) * 0.4) : Math.max(0, speechStart - 0.12);
    const end = gNext ? gNext.start + Math.min(0.3, (gNext.end - gNext.start) * 0.6) : Math.min(duration, speechEnd + 0.3);
    return { id, start: r3(start), end: r3(end) };
  });
}

// ───────── trạng thái cho trang
export function info(slug) {
  const f = files(slug);
  const s = readJSON(f.split, null);
  if (!s || !exists(f.rec)) return null;
  const ids = safeIds(slug);
  const text = Object.fromEntries(safeLines(slug).map((l) => [l.id, l.text]));
  return {
    name: s.name, size: s.size, duration: s.duration, uploadedAt: s.uploadedAt, manual: !!s.manual,
    cuts: s.cuts.map((c) => ({ ...c, text: text[c.id] ?? '' })),
    stale: ids.join(',') !== s.cuts.map((c) => c.id).join(','), // kịch bản đã thêm/bớt câu sau lần cắt
    gaps: s.gaps?.length ?? 0,
  };
}
const safeLines = (slug) => { try { return speakable(slug); } catch { return []; } };
const safeIds = (slug) => safeLines(slug).map((l) => l.id);

async function analyze(slug, sub) {
  const f = files(slug, sub);
  const pcm = readPcm(f.rec);
  const an = findGaps(frameDb(pcm));
  if (an.speechEnd - an.speechStart < 0.5) throw bad('File thu gần như im lặng — kiểm tra lại file.');
  return { an, duration: pcm.length / RATE };
}

/** cắt tự động theo kịch bản hiện tại (ghi đè điểm cắt đã chỉnh tay) */
// lời đọc OneAI (tools/tts/oneai.mjs) đi chung đường cắt câu này: nhật ký ghi đúng nguồn
const tag = (name) => (/^OneAI/.test(name ?? '') ? 'Lời đọc OneAI' : 'Voice thu sẵn');

export async function autoSplit(slug, { log = () => {}, sub } = {}) {
  const f = files(slug, sub);
  const s = readJSON(f.split, null);
  if (!s || !exists(f.rec)) throw bad('Chưa tải voice thu sẵn.');
  const lines = speakable(slug);
  if (!lines.length) throw bad('Phim chưa có kịch bản — cần kịch bản để biết cắt voice thành mấy câu.');
  const { an, duration } = await analyze(slug, sub);
  const picks = chooseCuts(an, lines.map((l) => weightOf(l.say)));
  const cuts = cutsFrom(an, picks, lines.map((l) => l.id), duration);
  writeJSON(f.split, { ...s, duration: r3(duration), gaps: an.gaps, cuts, manual: false, splitAt: new Date().toISOString() });
  log(`${tag(s.name)}: ${an.gaps.length} chỗ nghỉ, đã cắt thành ${cuts.length} câu.`);
  return cuts;
}

/** nhận file thu (đã lưu ở `src`): đổi sang wav 48 kHz mono, chuẩn âm lượng, cắt tự động nếu đã có kịch bản */
export async function ingestRecording(slug, src, { name, log = () => {}, signal, sub } = {}) {
  const f = files(slug, sub);
  fs.mkdirSync(f.dir, { recursive: true });
  const tmp = path.join(f.dir, 'rec.tmp.wav');
  // đo độ to cả file (EBU R128) rồi chỉnh một mức chung + chặn đỉnh — cùng mức -15 LUFS với lời đọc VieNeu và intro/outro
  let I = null, err = '';
  const code = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', src, '-vn', '-ac', '1', '-af', 'highpass=f=70,ebur128', '-f', 'null', '-'], {
    signal, onLine: (l) => { const m = /^\s+I:\s+(-?[\d.]+) LUFS/.exec(l); if (m) I = +m[1]; if (/Invalid data|could not find|does not contain/i.test(l)) err = l; },
  });
  if (code !== 0 || I === null || !Number.isFinite(I) || I < -70) throw bad(`Không đọc được file âm thanh${err ? ` (${err.slice(0, 120)})` : ''}. Thử xuất lại dạng wav, mp3 hoặc m4a.`);
  const gain = (settings().voice?.lufs ?? -15) - I;
  await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-af', `highpass=f=70,volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=false:attack=2:release=60`, '-ar', String(RATE), '-c:a', 'pcm_s16le', '-f', 'wav', tmp], { signal, onLine: log });
  fs.renameSync(tmp, f.rec);
  const st = fs.statSync(src);
  const id = crypto.createHash('sha1').update(fs.readFileSync(f.rec)).digest('hex').slice(0, 12);
  const { an, duration } = await analyze(slug, sub);
  writeJSON(f.split, { name, size: st.size, uploadedAt: new Date().toISOString(), id, duration: r3(duration), gaps: an.gaps, cuts: [], manual: false });
  log(`${tag(name)}: ${duration.toFixed(1)} giây, chỉnh âm lượng ${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB.`);
  if (safeIds(slug).length) {
    try { await autoSplit(slug, { log, sub }); } catch (e) { if (e.status !== 400) throw e; log(`  ! ${e.message}`); return { warning: e.message }; }
  }
  return {};
}

/** TW chỉnh điểm cắt trên trang: [{id, start, end}] đúng thứ tự câu, không chồng nhau, nằm trong file */
export function saveCuts(slug, cuts) {
  const f = files(slug);
  const s = readJSON(f.split, null);
  if (!s) throw bad('Chưa tải voice thu sẵn.');
  const ids = safeIds(slug);
  if (!Array.isArray(cuts) || cuts.map((c) => c?.id).join(',') !== ids.join(',')) throw bad('Danh sách câu không khớp kịch bản hiện tại — tải lại trang rồi thử lại.');
  const out = cuts.map((c, i) => {
    const start = +c.start, end = +c.end;
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw bad(`Câu ${i + 1}: điểm cắt phải là số giây.`);
    if (start < 0 || end > s.duration + 0.01) throw bad(`Câu ${i + 1}: điểm cắt nằm ngoài file thu (0–${s.duration.toFixed(1)} giây).`);
    if (end - start < 0.2) throw bad(`Câu ${i + 1}: đoạn quá ngắn (kết thúc phải sau bắt đầu ít nhất 0,2 giây).`);
    return { id: c.id, start: r3(start), end: r3(Math.min(end, s.duration)) };
  });
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].end - 0.001) throw bad(`Câu ${i + 1} bắt đầu trước khi câu ${i} kết thúc — chỉnh lại để hai đoạn không chồng nhau.`);
  writeJSON(f.split, { ...s, cuts: out, manual: true });
  return out;
}

export function remove(slug) { fs.rmSync(dirOf(slug), { recursive: true, force: true }); }

/** bước lời đọc khi phim dùng voice thu sẵn: cắt rec.wav thành voice/final/<id>.wav + manifest.json (như VieNeu) */
export async function voiceFromUpload(slug, { log = console.log, sub } = {}) {
  const p = P(slug), f = files(slug, sub);
  let s = readJSON(f.split, null);
  if (!s || !exists(f.rec)) throw bad('Phim chọn "Voice thu sẵn" nhưng chưa tải file thu. Tải file ở mục Giọng đọc (Sửa thông tin phim) hoặc tab Kịch bản và giọng, hoặc chuyển lại giọng VieNeu.');
  const lines = speakable(slug);
  if (!lines.length) throw bad('Chưa có kịch bản.');
  if (lines.map((l) => l.id).join(',') !== s.cuts.map((c) => c.id).join(',')) {
    log(s.manual ? '  ! Kịch bản đã thêm/bớt câu → bỏ điểm cắt chỉnh tay, cắt lại tự động. Nghe lại từng câu ở tab Kịch bản và giọng.' : 'Kịch bản đã thêm/bớt câu → cắt lại voice thu sẵn tự động.');
    await autoSplit(slug, { log, sub });
    s = readJSON(f.split);
  }
  const pcm = readPcm(f.rec);
  const fin = path.join(p.voice, 'final');
  fs.mkdirSync(fin, { recursive: true });
  const mf = path.join(p.voice, 'manifest.json');
  const old = Object.fromEntries(readJSON(mf, { lines: [] }).lines.map((x) => [x.id, x]));
  const fadeIn = Math.round(0.012 * RATE), fadeOut = Math.round(0.04 * RATE);
  const items = s.cuts.map((c) => {
    const hash = `u${crypto.createHash('sha1').update(JSON.stringify([s.id, c.start, c.end])).digest('hex').slice(0, 11)}`;
    const file = path.join(fin, `${c.id}.wav`);
    const a = Math.round(c.start * RATE), b = Math.min(pcm.length, Math.round(c.end * RATE));
    const prev = old[c.id] ?? {};
    if (!(exists(file) && prev.hash === hash)) {
      const seg = pcm.slice(a, b);
      for (let k = 0; k < Math.min(fadeIn, seg.length); k++) seg[k] = Math.round((seg[k] * k) / fadeIn);
      for (let k = 0; k < Math.min(fadeOut, seg.length); k++) { const i = seg.length - 1 - k; seg[i] = Math.round((seg[i] * k) / fadeOut); }
      writeWav(file, seg);
    }
    // giữ "raw" của VieNeu (nếu có): chuyển lại giọng VieNeu thì khỏi sinh lại bản gốc, chỉ hoàn thiện lại từng câu
    return { id: c.id, file: `final/${c.id}.wav`, duration: r3((b - a) / RATE), hash, ...(prev.raw ? { raw: prev.raw } : {}) };
  });
  const keep = new Set(items.map((x) => `${x.id}.wav`));
  for (const x of fs.readdirSync(fin)) if (x.endsWith('.wav') && !keep.has(x)) fs.rmSync(path.join(fin, x), { force: true });
  writeJSON(mf, { voice: 'upload', lines: items });
  log(`${tag(s.name) === 'Voice thu sẵn' ? `Lời đọc từ voice thu sẵn "${s.name}"` : `Lời đọc ${s.name}`}: ${items.length} câu, tổng ${items.reduce((t, x) => t + x.duration, 0).toFixed(1)} giây.`);
  return readJSON(mf);
}
