// Bước 2 — phân tích video quay màn hình để AI lập kế hoạch hình nhanh và chính xác:
//   - đo thay đổi giữa các khung (4 khung/giây, ảnh xám nhỏ) → danh sách "sự kiện" (thời điểm + vùng thay đổi)
//   - trích ảnh 1280px trước/sau mỗi thay đổi lớn + định kỳ → frames/t_<giây>.jpg
//   - frames/index.md: bảng sự kiện cho AI đọc (thời điểm, mức thay đổi, vùng thay đổi theo toạ độ NGUỒN)
// Công cụ cho AI: `node tools/phim.mjs <mã> frame <giây> [x,y,w,h]` → ảnh đúng độ phân giải nguồn (có lưới toạ độ).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { P, readJSON, writeJSON, mustRun, spawnError } from '../lib.mjs';
import { isAuto, actionLogMd } from './quay.mjs';

const SW = 192, SH = 108, FPS = 4;

function diffs(file, { signal }) {
  return new Promise((ok, no) => {
    const ch = spawn('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${FPS},scale=${SW}:${SH}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { windowsHide: true, signal });
    const N = SW * SH;
    let buf = Buffer.alloc(0), prev = null, idx = 0;
    const out = [];
    ch.stdout.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= N) {
        const fr = buf.subarray(0, N);
        buf = buf.subarray(N);
        if (prev) {
          let cnt = 0, x0 = SW, y0 = SH, x1 = -1, y1 = -1;
          for (let i = 0; i < N; i++) if (Math.abs(fr[i] - prev[i]) > 14) { cnt++; const x = i % SW, y = (i / SW) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          out.push({ t: idx / FPS, frac: cnt / N, box: cnt ? [x0, y0, x1 + 1, y1 + 1] : null });
        }
        prev = Buffer.from(fr);
        idx++;
      }
    });
    ch.on('error', (e) => no(spawnError('ffmpeg', e)));
    ch.on('close', (code) => (code === 0 ? ok(out) : no(new Error(`ffmpeg phân tích video lỗi (mã ${code})`))));
  });
}

const fmt = (t) => t.toFixed(2).padStart(6, '0');

export async function analyze(slug, { log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  const v = film.video;
  if (!v?.path) throw new Error('Chưa nhận nguồn video.');
  const stamp = `${v.path}|${fs.statSync(v.path).mtimeMs}|2${isAuto(film) ? '|quay' : ''}`;
  const idx = readJSON(path.join(p.frames, 'index.json'), null);
  if (idx?.stamp === stamp) { log('Phân tích video: dùng lại kết quả trước.'); return idx; }
  fs.rmSync(p.frames, { recursive: true, force: true });
  fs.mkdirSync(p.frames, { recursive: true });
  log('Đo thay đổi giữa các khung hình…');
  const d = await diffs(v.path, { signal });
  const kx = v.width / SW, ky = v.height / SH;
  // gom thành sự kiện: các khung có thay đổi (>0,03% điểm ảnh), nối nếu cách nhau < 0,75 s
  const events = [];
  for (const x of d) {
    if (x.frac < 0.0003) continue;
    const e = events[events.length - 1];
    if (e && x.t - e.end <= 0.75) { e.end = x.t; e.peak = Math.max(e.peak, x.frac); e.box = [Math.min(e.box[0], x.box[0]), Math.min(e.box[1], x.box[1]), Math.max(e.box[2], x.box[2]), Math.max(e.box[3], x.box[3])]; }
    else events.push({ start: x.t - 1 / FPS, end: x.t, peak: x.frac, box: [...x.box] });
  }
  for (const e of events) {
    e.start = Math.max(0, +e.start.toFixed(2)); e.end = +e.end.toFixed(2);
    e.box = [Math.round(e.box[0] * kx), Math.round(e.box[1] * ky), Math.round(e.box[2] * kx), Math.round(e.box[3] * ky)];
    e.kind = e.peak > 0.25 ? 'đổi màn/popup lớn' : e.peak > 0.03 ? 'thay đổi vừa' : 'thay đổi nhỏ (gõ, di chuột, hover)';
  }
  // khung cần trích: đầu video, trước/sau mỗi sự kiện, định kỳ 5 s khi lâu không có ảnh
  // ảnh cuối phải trước khung hình cuối (khung cuối bắt đầu ở thời lượng − 1/fps); trích sau đó ffmpeg không có khung nào → lỗi -22 (bẫy #65)
  const last = Math.max(0, Math.floor((v.duration - 1.5 / (v.fps || 30)) * 100) / 100);
  const want = new Set([0]);
  for (const e of events) { want.add(Math.min(last, Math.max(0, e.start - 0.1))); want.add(Math.min(last, e.end + 0.3)); }
  for (let t = 0; t <= last; t += 5) want.add(t);
  let times = [...want].map((t) => +t.toFixed(2)).sort((a, b) => a - b);
  times = times.filter((t, i) => i === 0 || t - times[i - 1] >= 0.45);
  if (times.length > 180) { const step = times.length / 180; times = Array.from({ length: 180 }, (_, i) => times[Math.floor(i * step)]); }
  log(`Trích ${times.length} ảnh để phân tích…`);
  const jobs = [...times];
  const worker = async () => {
    for (let t; (t = jobs.shift()) !== undefined;) {
      if (signal?.aborted) return;
      await mustRun('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', v.path, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', path.join(p.frames, `t_${fmt(t)}.jpg`)], { onLine: () => {} });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  const md = [
    `# Phân tích video: ${path.basename(film.video.original ?? v.path)}`,
    '',
    `Khung nguồn ${v.width}×${v.height}, dài ${v.duration}s. Ảnh trong thư mục này rộng 1280px: toạ độ NGUỒN = toạ độ ảnh × ${(v.width / 1280).toFixed(4)}.`,
    ...(film.video.parts ? [`Video ghép từ ${film.video.parts.length} file theo thứ tự: ${film.video.parts.map((x) => `${x.name}${x.image ? ' [ẢNH tĩnh]' : ''} (${x.start}–${x.end}s)`).join(', ')}.`] : []),
    ...(film.video.parts?.some((x) => x.image) ? ['Đoạn [ẢNH tĩnh] là ảnh chụp màn hình (không có thao tác): trình bày bằng "hold" (giây trong đoạn đó) + camera "dt" zoom/lia tới chỗ đang nói + highlight; không cần sfx click/gõ phím.'] : []),
    'Cần toạ độ chính xác: `node tools/phim.mjs ' + slug + ' frame <giây> [x,y,w,h]` (ảnh đúng độ phân giải nguồn, có lưới 100px).',
    '',
    '## Sự kiện thay đổi trên màn hình (toạ độ nguồn [x0,y0,x1,y1])',
    '',
    '| # | từ (s) | đến (s) | mức | vùng thay đổi | ảnh trước / sau |',
    '|---|---|---|---|---|---|',
    ...events.map((e, i) => `| ${i + 1} | ${e.start} | ${e.end} | ${e.kind} (${(e.peak * 100).toFixed(1)}%) | ${JSON.stringify(e.box)} | t_${fmt(Math.min(last, Math.max(0, e.start - 0.1)))}.jpg / t_${fmt(Math.min(last, e.end + 0.3))}.jpg |`),
    '',
    `## Ảnh đã trích (${times.length})`,
    '',
    times.map((t) => `t_${fmt(t)}.jpg`).join(' · '),
    ...(isAuto(film) ? ['', actionLogMd(slug)] : []),
  ].join('\n');
  fs.writeFileSync(path.join(p.frames, 'index.md'), md);
  const res = { stamp, events, frames: times, width: v.width, height: v.height, duration: v.duration };
  writeJSON(path.join(p.frames, 'index.json'), res);
  log(`Xong: ${events.length} sự kiện, ${times.length} ảnh.`);
  return res;
}

/** ảnh một khung ở độ phân giải nguồn (cắt vùng nếu có) + lưới 100px để đọc toạ độ chính xác */
export async function frame(slug, t, crop) {
  const p = P(slug);
  const v = readJSON(p.film).video;
  const f = path.join(p.frames, `zoom_${fmt(+t)}${crop ? `_${crop.join('-')}` : ''}.png`);
  const vf = [];
  if (crop) vf.push(`crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}`);
  // lưới: vạch mảnh mỗi 100px nguồn (tính từ gốc khung nguồn, kể cả khi đã cắt)
  const ox = crop ? crop[0] % 100 : 0, oy = crop ? crop[1] % 100 : 0;
  vf.push(`drawgrid=x=${(100 - ox) % 100}:y=${(100 - oy) % 100}:w=100:h=100:t=1:c=red@0.35`);
  await mustRun('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', v.path, '-frames:v', '1', '-vf', vf.join(','), f]);
  return f;
}
