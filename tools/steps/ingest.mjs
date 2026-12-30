// Bước 1 — nhận nguồn: video quay màn hình + kịch bản/tư liệu từ thư mục trên máy hoặc link Google Drive.
// - Nguồn quay: thư mục/file/link Drive (film.sourcePath) + tên file (film.sourceFile, không bắt buộc).
//   Bỏ trống tên file → lấy TẤT CẢ video trong thư mục, ghép lần lượt theo tên. Nhập tên (cách nhau bằng ";")
//   → chỉ lấy đúng các file đó, ghép theo thứ tự đã nhập.
// - Kịch bản: mặc định lấy file kịch bản nằm trong thư mục nguồn quay. Nếu nhập đường dẫn kịch bản riêng
//   (film.scriptPath + film.scriptFile) thì chỉ lấy kịch bản ở đó.
// Video chuẩn (H.264, khung hình đều, yuv420p) dùng thẳng, không chép; video khác chuẩn hoặc nhiều video được
// chuyển một lần sang H.264 30 fps (GOP ngắn để Remotion tua nhanh).
// Phim giới thiệu tính năng mới (kinds.images) nhận thêm ẢNH chụp màn hình (png/jpg/webp, kể cả ảnh xuất từ Figma): mỗi ảnh thành
// một đoạn hình tĩnh IMAGE_SECONDS giây, ghép chung với video theo tên/thứ tự nhập → các bước sau (phân tích, AI, render) giữ nguyên.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { P, readJSON, writeJSON, mustRun, run, exists, probe } from '../lib.mjs';
import * as drive from '../web/drive.mjs';
import { dataDir } from '../config.mjs';
import { sheetNames } from '../xlsx.mjs';
import { resolveSheets } from './script.mjs';
import { kindOf } from '../kinds.mjs';
import { paths as quayPaths, speedOf } from './quay.mjs';
import { AUTO_PART, sourcesOf, autoSource } from '../sources.mjs';

const VIDEO = /\.(mp4|mov|mkv|webm|avi|m4v)$/i;
export const IMAGE = /\.(png|jpe?g|webp)$/i;
/** mỗi ảnh chụp màn hình thành đoạn hình tĩnh dài chừng này (AI dùng "hold"/camera để trình bày, timeline tự giữ khung) */
export const IMAGE_SECONDS = 5;
/** khung khi nguồn bắt đầu bằng ảnh (ảnh Figma có cỡ tuỳ ý): Full HD, ảnh thu vừa khung, viền trắng như nền phim */
export const IMAGE_FRAME = [1920, 1080];
export const SCRIPT_FILE = /\.(xlsx|xls|docx|txt|md|csv|srt|pdf)$/i;
const bad = (msg, hint) => Object.assign(new Error(msg), { status: 400, hint });

function walk(dir, depth = 0, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth < 3 && !e.name.startsWith('.')) walk(f, depth + 1, out); } else if (!e.name.startsWith('.') && !e.name.startsWith('~$')) out.push(f);
  }
  return out;
}

/** "a.mp4; b.mp4" → ['a.mp4','b.mp4'] (dấu ";" hoặc xuống dòng; tên file có thể chứa dấu phẩy nên không tách theo ","). */
export const splitNames = (s) => String(s ?? '').split(/[;\r\n]+/).map((x) => x.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
/** sắp xếp theo tên như Explorer: "buoc 2" trước "buoc 10" */
const natural = (a, b) => path.basename(a).localeCompare(path.basename(b), 'vi', { numeric: true, sensitivity: 'base' }) || a.localeCompare(b);

/** mọi file trong một nguồn: thư mục trên máy, một file trên máy, hoặc link Google Drive (tải về cacheDir) */
async function collect(src, cacheDir, { log, signal, what, accept }) {
  src = String(src ?? '').trim();
  if (/^https?:\/\//i.test(src)) {
    log(`Tải ${what} từ Google Drive…`);
    const got = await drive.fetchMaterial(src, cacheDir, { log, signal, maxBytes: 4 * 1024 ** 3, accept });
    return got.flatMap((g) => (fs.statSync(g).isDirectory() ? walk(g) : [g]));
  }
  if (!exists(src)) throw bad(`Không thấy "${src}" trên máy.`, `Kiểm tra lại đường dẫn ${what}.`);
  return fs.statSync(src).isDirectory() ? walk(src) : [src];
}

/** so tên: không phân biệt hoa/thường, chuẩn Unicode NFC (tiếng Việt gõ dựng sẵn/tổ hợp), gạch "/" */
const norm = (s) => String(s).normalize('NFC').replaceAll('\\', '/').toLowerCase();
const stem = (f) => { const b = path.basename(f); return b.slice(0, b.length - path.extname(b).length); };

/** lọc theo tên file người dùng nhập (đúng thứ tự nhập); không nhập → tất cả, xếp theo tên.
 *  Chấp nhận tên THIẾU ĐUÔI: Explorer mặc định ẩn đuôi file nên TW chép tên thường không có ".xlsx"/".mp4". */
export function pick(files, names, { what, where }) {
  const want = splitNames(names);
  if (!want.length) return [...files].sort(natural);
  return want.map((n) => {
    const key = norm(n);
    const hit = files.find((f) => norm(path.basename(f)) === key)
      ?? files.find((f) => norm(f).endsWith(`/${key}`));
    if (hit) return hit;
    const byStem = files.filter((f) => norm(stem(f)) === key || norm(f).slice(0, -path.extname(f).length).endsWith(`/${key}`));
    if (byStem.length === 1) return byStem[0];
    if (byStem.length > 1) throw bad(`Có ${byStem.length} file tên "${n}": ${byStem.map((f) => path.basename(f)).join(', ')}.`, 'Ghi thêm phần đuôi để chọn đúng một file.');
    const seen = files.map((f) => path.basename(f)).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    throw bad(`Không thấy ${what} "${n}" trong ${where}.`,
      seen.length ? `Các file đang có: ${seen.slice(0, 8).join('; ')}${seen.length > 8 ? '; …' : ''}` : `Trong ${where} không có ${what} nào.`);
  });
}

async function streamInfo(file) {
  // ffprobe in lỗi (stderr) lẫn vào cùng luồng với JSON: tách riêng, video hỏng thì báo rõ thay vì "Unexpected token … is not valid JSON"
  let out = '';
  const errs = [];
  await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt,r_frame_rate,avg_frame_rate', '-of', 'json', file], { onLine: (l) => { if (/^\s*[[{}\]"]/.test(l)) out += l; else errs.push(l.trim()); } });
  let j;
  try { j = JSON.parse(out || '{}'); } catch { j = {}; }
  const st = j.streams?.[0];
  if (!st) throw bad(`Không đọc được video "${path.basename(file)}"${errs.length ? ` (${errs[0].replace(/ @ (0x)?[0-9a-f]{8,}\]/gi, ']').slice(0, 200)})` : ''}.`, 'File quay bị hỏng hoặc chưa tải/chép xong. Mở thử bằng trình xem video; hỏng thì xuất/quay lại rồi dựng lại.');
  return st;
}
const rate = (s) => { const [a, b] = String(s ?? '0/1').split('/').map(Number); return b ? a / b : 0; };
const stampOf = (list) => list.map((f) => { const s = fs.statSync(f); return `${f}|${s.size}|${s.mtimeMs}`; }).join(';');
const ffLog = (log) => (l) => /time=/.test(l) && log(`  ${l.trim().replace(/\s+/g, ' ').slice(0, 100)}`);

/** một video: dùng thẳng nếu đã chuẩn, không thì chuyển H.264 30 fps */
async function single(main, p, { log, signal }) {
  const info = await streamInfo(main);
  const cfr = Math.abs(rate(info.r_frame_rate) - rate(info.avg_frame_rate)) < 0.5;
  if (info.codec_name === 'h264' && info.pix_fmt === 'yuv420p' && cfr && rate(info.avg_frame_rate) <= 31) return main;
  const out = path.join(p.source, 'screen-30fps.mp4');
  const stamp = stampOf([main]);
  if (readJSON(path.join(p.source, 'convert.json'), {}).stamp !== stamp || !exists(out)) {
    log(`Chuyển video về H.264 30 fps (${info.codec_name}, ${info.pix_fmt}, ${rate(info.avg_frame_rate).toFixed(1)} fps)…`);
    // H.264 yuv420p chỉ nhận chiều chẵn: video quay cửa sổ trình duyệt hay lẻ (máy TW 23/12: 1861×930) → cắt 1 điểm ảnh
    await mustRun('ffmpeg', ['-v', 'error', '-stats', '-y', '-i', main, '-vf', 'fps=30,crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '60', '-pix_fmt', 'yuv420p', '-an', out], { onLine: ffLog(log), signal });
    writeJSON(path.join(p.source, 'convert.json'), { stamp });
  }
  return out;
}

/** video tư liệu của phim Sự kiện, PR: dùng thẳng nếu đã chuẩn, không thì chuyển H.264 30 fps ra `out` (tools/creative/materials.mjs) */
export async function normalizeVideo(file, out, { log = () => {}, signal } = {}) {
  const info = await streamInfo(file);
  const r = rate(info.avg_frame_rate);
  if (info.codec_name === 'h264' && info.pix_fmt === 'yuv420p' && Math.abs(rate(info.r_frame_rate) - r) < 0.5 && r <= 31) return file;
  if (exists(out) && fs.statSync(out).mtimeMs >= fs.statSync(file).mtimeMs) return out;
  log(`Chuyển "${path.basename(file)}" về H.264 30 fps…`);
  await mustRun('ffmpeg', ['-v', 'error', '-stats', '-y', '-i', file, '-vf', 'fps=30,crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '60', '-pix_fmt', 'yuv420p', '-an', out], { onLine: ffLog(log), signal });
  return out;
}

/** nhiều video (và/hoặc ảnh): ghép lần lượt thành một (khung theo video đầu, video khác cỡ thì thu vừa + viền đen;
 *  ảnh thành đoạn tĩnh IMAGE_SECONDS giây, viền trắng; nguồn bắt đầu bằng ảnh thì khung Full HD). Trả { path, parts } */
async function join(list, p, { log, signal, names = [], frame = null }) {
  const infos = [];
  for (const f of list) {
    const i = await probe(f);
    if (IMAGE.test(f)) i.duration = IMAGE_SECONDS;
    if (!i.width || !i.height || !(i.duration > 0)) throw bad(`Không đọc được file "${path.basename(f)}".`, 'File có thể hỏng hoặc chưa tải xong; mở thử bằng trình xem ảnh/video rồi chép lại.');
    infos.push(i);
  }
  const [w0, h0] = frame ?? (IMAGE.test(list[0]) ? IMAGE_FRAME : [infos[0].width, infos[0].height]);
  const W = w0 - (w0 % 2), H = h0 - (h0 % 2);
  let t = 0;
  const parts = list.map((f, i) => { const s = { name: names[i] ?? path.basename(f), start: +t.toFixed(2), end: +(t + infos[i].duration).toFixed(2), ...(IMAGE.test(f) ? { image: true } : {}) }; t += infos[i].duration; return s; });
  const out = path.join(p.source, 'screen-ghep.mp4');
  const stamp = stampOf(list);
  if (readJSON(path.join(p.source, 'convert.json'), {}).stamp !== stamp || !exists(out)) {
    const nImg = list.filter((f) => IMAGE.test(f)).length, nVid = list.length - nImg;
    log(`Ghép ${[nVid ? `${nVid} video` : '', nImg ? `${nImg} ảnh (mỗi ảnh ${IMAGE_SECONDS} giây)` : ''].filter(Boolean).join(' + ')} thành một (khung ${W}×${H}, 30 fps)…`);
    const chains = list.map((f, i) => `[${i}:v]fps=30,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${IMAGE.test(f) ? 'white' : 'black'},setsar=1,format=yuv420p${IMAGE.test(f) ? `,trim=duration=${IMAGE_SECONDS},setpts=PTS-STARTPTS` : ''}[v${i}]`);
    const filter = `${chains.join(';')};${list.map((_, i) => `[v${i}]`).join('')}concat=n=${list.length}:v=1:a=0[v]`;
    const inputs = list.flatMap((f) => (IMAGE.test(f) ? ['-loop', '1', '-framerate', '30', '-t', String(IMAGE_SECONDS), '-i', f] : ['-i', f]));
    await mustRun('ffmpeg', ['-v', 'error', '-stats', '-y', ...inputs, '-filter_complex', filter, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '60', '-an', out], { onLine: ffLog(log), signal });
    writeJSON(path.join(p.source, 'convert.json'), { stamp });
  }
  return { path: out, parts, width: W, height: H, infos };
}

/** video AI vừa quay, đổi theo tốc độ thao tác TW chọn khi duyệt (tua đều cả video, không tiếng) */
async function autoVideo(slug, film, p, { log, signal }) {
  const q = quayPaths(slug).video;
  if (!exists(q)) throw bad('Chưa có bản quay tự động.', 'Bấm "Dựng phim" để AI quay màn hình trước.');
  const videoPath = await single(q, p, { log, signal });
  const sp = speedOf(film);
  if (sp === 1) return { q, videoPath, sp };
  const out = path.join(path.dirname(q), `video-x${sp}.mp4`);
  if (!exists(out) || fs.statSync(out).mtimeMs < fs.statSync(videoPath).mtimeMs) {
    log(`Đổi tốc độ thao tác ×${sp}…`);
    await mustRun('ffmpeg', ['-v', 'error', '-stats', '-y', '-i', videoPath, '-vf', `setpts=PTS/${sp},fps=30`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '60', '-pix_fmt', 'yuv420p', '-an', out], { onLine: ffLog(log), signal });
  }
  return { q, videoPath: out, sp };
}

/** thư mục đệm tải Drive của một nguồn (nguồn đường dẫn đầu tiên giữ thư mục "drive" như trước) */
const driveCache = (p, src, first) => path.join(p.source, first ? 'drive' : `drive-${crypto.createHash('sha1').update(src).digest('hex').slice(0, 8)}`);

/** mọi file trong các nguồn đường dẫn / link của phim (để tìm kịch bản nằm cùng thư mục khi chưa ghép video) */
export async function pathSourceFiles(slug, { log = console.log, signal } = {}) {
  const p = P(slug);
  const out = [];
  let n = 0;
  for (const s of sourcesOf(readJSON(p.film))) {
    if (s.type !== 'path' || !String(s.path ?? '').trim()) continue;
    out.push(...await collect(s.path, driveCache(p, s.path, n++ === 0), { log, signal, what: 'nguồn quay màn hình', ...(kindOf(readJSON(p.film)).scenes ? { accept: () => true } : {}) }));
  }
  return out;
}

export async function ingest(slug, { log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  fs.mkdirSync(p.source, { recursive: true });
  const sources = sourcesOf(film);
  if (sources.length === 1 && autoSource(film)) { // chỉ có nguồn "AI quay": dùng thẳng video máy vừa quay
    const { q, videoPath, sp } = await autoVideo(slug, film, p, { log, signal });
    const v = await probe(videoPath);
    film.video = { path: videoPath, original: q, auto: true, speed: sp, width: v.width, height: v.height, duration: Math.round(v.duration * 100) / 100, fps: Math.round(v.fps * 100) / 100 };
    writeJSON(p.film, film);
    log(`Video quay tự động${sp !== 1 ? ` (tốc độ ×${sp})` : ''} · ${v.width}×${v.height} · ${v.duration.toFixed(1)} giây`);
    await gatherScripts(slug, [], { log, signal });
    return film.video;
  }
  const up = path.join(p.source, 'upload');
  const uploads = exists(up) ? walk(up) : []; // tệp tải lên qua form
  // phim tính năng mới: nguồn là video và/hoặc ảnh chụp màn hình; phim HDSD: chỉ video
  const images = kindOf(film).images;
  const isMedia = (f) => VIDEO.test(f) || (images && IMAGE.test(f));
  const media = uploads.filter(isMedia).sort(natural);
  if (!media.length && !sources.some((s) => s.type === 'auto' || (s.type === 'path' && String(s.path ?? '').trim()))) throw bad('Chưa nhập nguồn phim (thư mục trên máy hoặc link Google Drive).');
  const none = images ? 'Không tìm thấy video quay màn hình (mp4, mov, mkv, webm) hay ảnh chụp màn hình (png, jpg, webp)' : 'Không tìm thấy video quay màn hình (mp4, mov, mkv, webm)';

  // ghép các nguồn theo đúng thứ tự trong danh sách; video tải lên mà danh sách không nêu thì đứng cuối
  const items = []; // { file, name, auto? }
  const files = [];
  let nth = 0;
  // phim kiểu cũ (một đường dẫn + video tải lên) không phải "nhiều nguồn": nguồn tải lên rỗng được bỏ qua, lời báo lỗi như trước
  const multi = (film.sources?.length ?? 0) > 1;
  for (const [i, s] of sources.entries()) {
    const where = multi ? `nguồn ${i + 1}` : 'nguồn';
    if (s.type === 'auto') {
      items.push({ file: (await autoVideo(slug, film, p, { log, signal })).videoPath, name: AUTO_PART, auto: true });
    } else if (s.type === 'upload') {
      if (!media.length && multi) throw bad(`${none} ở ${where} (tải video lên).`, 'Tải video lên nguồn đó hoặc xoá nguồn đó đi.');
      items.push(...media.map((f) => ({ file: f, name: path.basename(f) })));
    } else if (String(s.path ?? '').trim()) {
      const got = await collect(s.path, driveCache(p, s.path, nth++ === 0), { log, signal, what: 'nguồn quay màn hình' });
      files.push(...got);
      const chosen = pick(got.filter(isMedia), s.file, { what: images ? 'video/ảnh' : 'video', where: multi ? `thư mục của ${where}` : 'thư mục nguồn quay' });
      if (!chosen.length && multi) throw bad(`${none} ở ${where}.`);
      items.push(...chosen.map((f) => ({ file: f, name: path.basename(f) })));
    }
  }
  if (!sources.some((s) => s.type === 'upload')) items.push(...media.map((f) => ({ file: f, name: path.basename(f) })));
  if (!items.length) throw bad(`${none} trong nguồn.`);

  // bản quay mới TW gửi kèm góp ý thay cho file cùng tên (steps/swap.mjs); file thay mang đúng tên cũ nên tên đoạn giữ nguyên
  const rep = film.replace ?? {};
  for (const it of items) {
    const r = rep[it.name];
    if (!r) continue;
    if (exists(r)) { log(`Dùng bản quay mới thay cho ${it.name}.`); it.file = r; }
    else log(`  ! Không thấy bản quay thay cho ${it.name} (${r}) — dùng bản gốc.`);
  }
  const videos = items.map((x) => x.file);
  const autoAt = items.findIndex((x) => x.auto);
  let videoPath, parts = null, joined = null;
  if (videos.length === 1 && !IMAGE.test(videos[0])) videoPath = await single(videos[0], p, { log, signal });
  else {
    // có đoạn AI quay (cửa sổ 1600×900) ghép với video TW quay: lấy khung của video lớn nhất để không thu nhỏ video của TW
    let frame = null;
    if (autoAt >= 0) for (const f of videos.filter((x) => !IMAGE.test(x))) { const i = await probe(f); if (!frame || i.width * i.height > frame[0] * frame[1]) frame = [i.width, i.height]; }
    joined = await join(videos, p, { log, signal, names: items.map((x) => x.name), frame });
    ({ path: videoPath, parts } = joined);
  }
  const v = await probe(videoPath);

  film.video = { path: videoPath, original: videos.length === 1 ? videos[0] : videoPath, ...(parts ? { parts } : {}), width: v.width, height: v.height, duration: Math.round(v.duration * 100) / 100, fps: Math.round(v.fps * 100) / 100 };
  if (autoAt >= 0 && joined) { // nhật ký thao tác của AI quay tính theo video riêng của nó: ghi độ lệch giây và toạ độ trong video ghép
    const i = joined.infos[autoAt], scale = Math.min(joined.width / i.width, joined.height / i.height);
    film.video.autoStart = parts[autoAt].start;
    film.video.autoBox = { scale, x: (joined.width - i.width * scale) / 2, y: (joined.height - i.height * scale) / 2 };
  }
  writeJSON(p.film, film);
  if (parts) log(`Video ghép từ ${parts.length} file: ${parts.map((x) => `${x.name}${x.image ? ' [ảnh]' : ''} (${x.start}–${x.end}s)`).join(', ')}`);
  else log(`Video: ${path.basename(videos[0])} · ${v.width}×${v.height} · ${v.duration.toFixed(1)} giây`);
  await gatherScripts(slug, files, { log, signal });
  return film.video;
}

/** kịch bản/tư liệu → film.sourceFiles: đường dẫn kịch bản riêng (nếu có), nếu không thì file kịch bản trong
 *  thư mục nguồn quay (sourceFiles); cộng file tải lên qua form. Chạy được cả khi chưa có video (nút "Sinh kịch bản"). */
export async function gatherScripts(slug, sourceFiles = [], { log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  let scripts;
  if (String(film.scriptPath ?? '').trim()) {
    const all = await collect(film.scriptPath, path.join(p.source, 'drive-kich-ban'), { log, signal, what: 'kịch bản' });
    scripts = pick(all.filter((f) => SCRIPT_FILE.test(f)), film.scriptFile, { what: 'file kịch bản', where: 'thư mục kịch bản' });
    if (!scripts.length) throw bad('Không thấy file kịch bản (Excel, Word, txt, pdf) ở đường dẫn kịch bản.', 'Kiểm tra lại đường dẫn hoặc tên file kịch bản.');
  } else scripts = sourceFiles.filter((f) => SCRIPT_FILE.test(f)).sort(natural);
  const up = path.join(p.source, 'upload');
  if (exists(up)) scripts.push(...walk(up).filter((f) => SCRIPT_FILE.test(f)));
  film.sourceFiles = [...new Set(scripts)];
  writeJSON(p.film, film);
  if (film.sourceFiles.length) log(`Tư liệu/kịch bản: ${film.sourceFiles.map((f) => path.basename(f)).join(', ')}`);
  const sheets = resolveSheets(film.sourceFiles, film.scriptSheet); // sai tên sheet → báo ngay, chưa tốn lượt AI
  for (const [f, names] of sheets) log(`  ${path.basename(f)}: ${names.length ? `đọc sheet ${names.join(', ')}` : 'không có sheet đã chọn, bỏ qua'}`);
  return film.sourceFiles;
}

/** tên sheet của các file Excel kịch bản, theo đúng cách bước dựng phim tìm kịch bản (gatherScripts):
 *  đường dẫn kịch bản riêng + tên file, nếu không có thì file kịch bản nằm cùng thư mục nguồn quay; cộng file đã tải lên của phim.
 *  Link Drive: chỉ tải file kịch bản (không tải video) vào bộ nhớ đệm. Không gọi AI.
 *  Trả [{ name, sheets: [{ name, hidden }] | null, error? }]. */
export async function listSheets({ slug, sourcePath, scriptPath, scriptFile } = {}, { signal } = {}) {
  const cacheFor = (src) => path.join(dataDir(), 'cache', 'sheets', crypto.createHash('sha1').update(src).digest('hex').slice(0, 16));
  const accept = (n) => SCRIPT_FILE.test(n);
  const quiet = () => {};
  let files = [];
  scriptPath = String(scriptPath ?? '').trim();
  sourcePath = String(sourcePath ?? '').trim();
  if (scriptPath) {
    const all = await collect(scriptPath, cacheFor(scriptPath), { log: quiet, signal, what: 'kịch bản', accept });
    files = pick(all.filter((f) => SCRIPT_FILE.test(f)), scriptFile, { what: 'file kịch bản', where: 'thư mục kịch bản' });
  } else if (sourcePath && !(/^https?:/i.test(sourcePath) && !drive.parseLink(sourcePath)?.folder)) {
    // link Drive tới MỘT file trong ô nguồn quay là video: không tải về chỉ để tìm sheet
    files = (await collect(sourcePath, cacheFor(sourcePath), { log: quiet, signal, what: 'nguồn quay màn hình', accept })).filter((f) => SCRIPT_FILE.test(f)).sort(natural);
  }
  if (slug) {
    const up = path.join(P(slug).source, 'upload');
    if (exists(up)) files.push(...walk(up).filter((f) => SCRIPT_FILE.test(f)));
  }
  return files.filter((f) => /\.xlsx$/i.test(f)).map((f) => {
    try { return { name: path.basename(f), sheets: sheetNames(fs.readFileSync(f)) }; }
    catch (e) { return { name: path.basename(f), sheets: null, error: e.code === 'EBUSY' ? 'File đang mở trong Excel, đóng file rồi thử lại.' : 'Không đọc được file Excel này.' }; }
  });
}
