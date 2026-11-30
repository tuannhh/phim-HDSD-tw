// Bước 1 — nhận nguồn: video quay màn hình + kịch bản/tư liệu từ thư mục trên máy hoặc link Google Drive.
// Video chuẩn (H.264, khung hình đều, yuv420p) dùng thẳng, không chép; video khác chuẩn được chuyển một lần
// sang H.264 30 fps (GOP ngắn để Remotion tua nhanh).
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, mustRun, run, exists, probe } from '../lib.mjs';
import * as drive from '../web/drive.mjs';

const VIDEO = /\.(mp4|mov|mkv|webm|avi|m4v)$/i;
export const SCRIPT_FILE = /\.(xlsx|xls|docx|txt|md|csv|srt|pdf)$/i;

function walk(dir, depth = 0, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth < 3 && !e.name.startsWith('.')) walk(f, depth + 1, out); } else out.push(f);
  }
  return out;
}

async function streamInfo(file) {
  let out = '';
  await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,pix_fmt,r_frame_rate,avg_frame_rate', '-of', 'json', file], { onLine: (l) => { out += l; } });
  return JSON.parse(out || '{}').streams?.[0] ?? {};
}
const rate = (s) => { const [a, b] = String(s ?? '0/1').split('/').map(Number); return b ? a / b : 0; };

export async function ingest(slug, { log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  fs.mkdirSync(p.source, { recursive: true });
  const src = String(film.sourcePath ?? '').trim();
  let files = [];
  if (!src) throw Object.assign(new Error('Chưa nhập nguồn phim (thư mục trên máy hoặc link Google Drive).'), { status: 400 });
  if (/^https?:\/\//i.test(src)) {
    log(`Tải nguồn từ Google Drive…`);
    const got = await drive.fetchMaterial(src, path.join(p.source, 'drive'), { log, signal, maxBytes: 4 * 1024 ** 3 });
    for (const g of got) files.push(...(fs.statSync(g).isDirectory() ? walk(g) : [g]));
  } else {
    if (!exists(src)) throw Object.assign(new Error(`Không thấy "${src}" trên máy.`), { status: 400 });
    files = fs.statSync(src).isDirectory() ? walk(src) : [src];
  }
  // tệp đính kèm/kịch bản tải lên qua form
  if (exists(path.join(p.source, 'upload'))) files.push(...walk(path.join(p.source, 'upload')));

  const videos = files.filter((f) => VIDEO.test(f) && !f.includes(`${path.sep}.`)).sort();
  if (!videos.length) throw new Error('Không tìm thấy video quay màn hình (mp4, mov, mkv, webm) trong nguồn.');
  // nhiều video: lấy file lớn nhất (bản quay chính); các file khác bỏ qua và ghi rõ trong nhật ký
  const sizes = videos.map((f) => [f, fs.statSync(f).size]).sort((a, b) => b[1] - a[1]);
  const main = sizes[0][0];
  if (videos.length > 1) log(`Có ${videos.length} video — dùng file lớn nhất: ${path.basename(main)}`);
  const info = await streamInfo(main);
  const cfr = Math.abs(rate(info.r_frame_rate) - rate(info.avg_frame_rate)) < 0.5;
  let videoPath = main;
  if (info.codec_name !== 'h264' || info.pix_fmt !== 'yuv420p' || !cfr || rate(info.avg_frame_rate) > 31) {
    const out = path.join(p.source, 'screen-30fps.mp4');
    const stamp = `${main}|${fs.statSync(main).mtimeMs}`;
    if (readJSON(path.join(p.source, 'convert.json'), {}).stamp !== stamp || !exists(out)) {
      log(`Chuyển video về H.264 30 fps (${info.codec_name}, ${info.pix_fmt}, ${rate(info.avg_frame_rate).toFixed(1)} fps)…`);
      await mustRun('ffmpeg', ['-v', 'error', '-stats', '-y', '-i', main, '-vf', 'fps=30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-g', '60', '-pix_fmt', 'yuv420p', '-an', out], { onLine: (l) => /time=/.test(l) && log(`  ${l.trim().replace(/\s+/g, ' ').slice(0, 100)}`), signal });
      writeJSON(path.join(p.source, 'convert.json'), { stamp });
    }
    videoPath = out;
  }
  const v = await probe(videoPath);
  const scripts = files.filter((f) => SCRIPT_FILE.test(f) && !/(^|[\\/])~\$/.test(f));
  film.video = { path: videoPath, original: main, width: v.width, height: v.height, duration: Math.round(v.duration * 100) / 100 };
  film.sourceFiles = scripts;
  writeJSON(p.film, film);
  log(`Video: ${path.basename(main)} · ${v.width}×${v.height} · ${v.duration.toFixed(1)} giây`);
  if (scripts.length) log(`Tư liệu/kịch bản: ${scripts.map((f) => path.basename(f)).join(', ')}`);
  return film.video;
}
