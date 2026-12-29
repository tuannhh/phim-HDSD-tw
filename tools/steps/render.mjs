// Render bằng Remotion: ảnh duyệt (stills) và phim hoàn chỉnh, rồi chuẩn âm lượng -15 LUFS.
// Tối ưu cho máy yếu (i5 thế hệ 10, 16 GB RAM, có/không GPU rời):
//   - bundle Remotion MỘT lần cho mọi phim (khoá theo mã nguồn), không bundle lại mỗi lần render
//   - file đọc qua máy chủ file tạm trên 127.0.0.1 (không chép video nguồn vào bundle)
//   - số luồng render tự chọn theo CPU + RAM; GPU (ANGLE) trước, lỗi thì tự chuyển CPU (SwANGLE)
//   - "chỉ sửa giọng": render riêng phần tiếng rồi ghép vào hình cũ (vài chục giây thay vì render lại cả phim)
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../platform.mjs';
import { dataDir, settings } from '../config.mjs';
import { P, readJSON, writeJSON, mustRun, run, exists, safeName } from '../lib.mjs';
import { brandDir } from '../assets.mjs';
import { resolveRel } from '../attachments.mjs';
import { kindOf, isScenes } from '../kinds.mjs';
import { musicFile } from '../creative/generate.mjs';
import { mapOf as materialsOf } from '../creative/materials.mjs';
import { assertClean } from '../ad-gate.mjs';
import { lane } from '../jobs.mjs';

/** composition theo loại phim: Sự kiện, PR dựng theo cảnh (remotion/Scenes.tsx); còn lại theo video quay (Tutorial.tsx) */
const compOf = (film) => (isScenes(film) ? 'Scenes' : 'Tutorial');
const musicOf = (slug, film) => (isScenes(film) ? musicFile(slug, film) : kindOf(film).music && film.options?.music ? film.musicPath : null);
const MIME = { '.mp4': 'video/mp4', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ogg': 'audio/ogg' };

/** máy chủ file tạm cho một phim: /screen.mp4, /voice/*, /brand/*, /tags/*, /sfx/*, /logo.png, /music.* */
export function fileServer(slug) {
  const p = P(slug);
  const film = readJSON(p.film);
  const scenes = isScenes(film), mats = scenes ? materialsOf(slug) : null, music = musicOf(slug, film);
  const map = (u) => {
    const rel = decodeURIComponent(u.split('?')[0]).replace(/^\/+/, '');
    if (rel.includes('..')) return null;
    if (rel === 'screen.mp4') return film.video?.path ?? null;
    if (rel === 'logo.png') return film.logoPath ?? null;
    if (rel.startsWith('music')) return music ?? null;
    if (scenes && rel.startsWith('mat/')) return mats.get(rel.slice(4))?.path ?? null; // tư liệu của phim Sự kiện, PR
    if (scenes && rel.startsWith('gen/')) return path.join(p.dir, rel); // ảnh, video OneAI đã tạo
    if (rel.startsWith('voice/')) return path.join(p.voice, rel.slice(6));
    if (rel.startsWith('att/')) return resolveRel(slug, rel); // ảnh TW gửi kèm góp ý (thẻ callout/picture)
    if (rel.startsWith('brand/')) return path.join(brandDir(), rel.slice(6));
    if (rel.startsWith('sfx/')) return path.join(ROOT, 'assets/sfx', rel.slice(4));
    if (rel.startsWith('tags/')) return path.join(ROOT, 'assets/tags', rel.slice(5)); // tag vẽ sẵn trong repo (tools/brand/make-tag.mjs)
    return null;
  };
  const server = http.createServer((req, res) => {
    const f = map(req.url ?? '');
    let st;
    try { st = f && fs.statSync(f); } catch { st = null; }
    if (!st?.isFile()) { res.writeHead(404); return res.end(); }
    const type = MIME[path.extname(f).toLowerCase()] ?? 'application/octet-stream';
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
    if (m) {
      const a = m[1] ? +m[1] : 0, b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      res.writeHead(206, { 'content-type': type, 'content-length': b - a + 1, 'content-range': `bytes ${a}-${b}/${st.size}`, 'accept-ranges': 'bytes' });
      return fs.createReadStream(f, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'accept-ranges': 'bytes' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) })));
}

// ───────── bundle dùng chung (khoá theo nội dung remotion/ + phiên bản)
async function getBundle(log) {
  const files = fs.readdirSync(path.join(ROOT, 'remotion')).sort();
  const h = crypto.createHash('sha1');
  for (const f of files) h.update(f).update(fs.readFileSync(path.join(ROOT, 'remotion', f)));
  h.update(readJSON(path.join(ROOT, 'package.json')).dependencies?.remotion ?? '');
  const out = path.join(dataDir(), '.cache', `bundle-${h.digest('hex').slice(0, 12)}`);
  if (exists(path.join(out, 'index.html'))) return out;
  log('Đóng gói phần dựng hình (lần đầu sau khi cập nhật, ~30 giây)…');
  const { bundle } = await import('@remotion/bundler');
  const tmp = `${out}.tmp-${process.pid}`;
  await bundle({ entryPoint: path.join(ROOT, 'remotion/index.ts'), outDir: tmp, enableCaching: true });
  fs.rmSync(out, { recursive: true, force: true });
  fs.renameSync(tmp, out);
  // dọn bản cũ
  for (const d of fs.readdirSync(path.dirname(out))) if (d.startsWith('bundle-') && path.join(path.dirname(out), d) !== out) fs.rmSync(path.join(path.dirname(out), d), { recursive: true, force: true });
  return out;
}

// Bộ đệm khung hình của compositor Remotion (giải mã video quay màn hình cho <OffthreadVideo>).
// Mặc định Remotion cho phép tới NỬA RAM trống lúc bắt đầu dựng và giữ gần như mọi khung đã giải mã:
// đo phim 151 giây phình ~17 GB, máy 16 GB hết bộ nhớ → "Compositor quit: memory allocation … failed" (bẫy #42).
// Giới hạn 1 GB: đỉnh ~1 GB, tốc độ dựng không đổi (video nguồn đọc gần như tuần tự).
export const FRAME_CACHE_BYTES = 1024 ** 3;
const MEM = { offthreadVideoCacheSizeInBytes: FRAME_CACHE_BYTES };

export function perf() {
  const s = settings().render;
  const cpus = os.cpus().length, gb = os.totalmem() / 2 ** 30;
  // mỗi tab Chrome render 1080p + giải mã video nguồn ăn ~1,2–1,8 GB → giới hạn theo RAM
  const auto = Math.max(1, Math.min(8, Math.floor(cpus / 2), Math.floor((gb - 4) / 1.6)));
  return {
    concurrency: s.concurrency || auto,
    gl: s.gl === 'auto' ? (process.platform === 'win32' ? 'angle' : 'swangle') : s.gl,
    x264: { fast: ['veryfast', 21], balanced: ['faster', 18], quality: ['medium', 17] }[s.preset] ?? ['faster', 18],
  };
}

function inputProps(slug, base) {
  const p = P(slug);
  const film = readJSON(p.film);
  const tl = readJSON(p.timeline);
  const script = readJSON(p.script, { lines: [] }), music = musicOf(slug, film);
  return {
    tl, base,
    film: {
      product: film.product, title: film.title, icon: film.logoPath ? 'logo.png' : null, dataTag: film.options?.dataTag !== false,
      // loại phim: tag dữ liệu (file + góc) và có intro hay không (tools/kinds.mjs)
      kind: kindOf(film).id, tag: kindOf(film).tag,
      subtitles: film.options?.subtitles ?? 'none', backdrop: film.options?.backdrop ?? 'light', music: music ? `music${path.extname(music)}` : null, aiLabel: film.creative?.aiLabel === true,
      musicVolume: film.options?.musicVolume ?? 0.08, captions: script.lines.map((l) => ({ id: l.id, text: l.text })),
    },
  };
}

async function withGlFallback(fn, log) {
  const pf = perf();
  try { return await fn(pf.gl); } catch (e) {
    if (pf.gl === 'swangle' || e.aborted || !/gl|gpu|webgl|context|angle|crash/i.test(String(e.message))) throw e;
    log(`  GPU không dùng được (${String(e.message).split('\n')[0].slice(0, 120)}) → chuyển sang CPU`);
    return fn('swangle');
  }
}

/** render ảnh duyệt tại các giây; trả danh sách file jpg */
export async function stills(slug, times, { log = console.log, scale = 0.5, dir = null, names = null } = {}) {
  const p = P(slug);
  const { renderStill, selectComposition } = await import('@remotion/renderer');
  const serveUrl = await getBundle(log);
  const fsrv = await fileServer(slug);
  fs.mkdirSync(dir ?? p.stills, { recursive: true });
  try {
    const props = inputProps(slug, fsrv.base);
    return await withGlFallback(async (gl) => {
      const comp = await selectComposition({ serveUrl, id: compOf(readJSON(p.film)), inputProps: props, chromiumOptions: { gl }, logLevel: 'error', ...MEM });
      const out = [];
      for (const [i, s] of times.entries()) {
        const frame = Math.max(0, Math.min(comp.durationInFrames - 1, Math.round(s * comp.fps)));
        const f = path.join(dir ?? p.stills, names ? `${names[i]}.jpg` : `s_${(frame / comp.fps).toFixed(1)}.jpg`);
        await renderStill({ composition: comp, serveUrl, output: f, frame, scale, imageFormat: 'jpeg', jpegQuality: 85, inputProps: props, chromiumOptions: { gl }, logLevel: 'error', ...MEM });
        out.push(f);
      }
      return out;
    }, log);
  } finally { await fsrv.close(); }
}

async function measure(file) {
  let I = null, TP = null;
  await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { onLine: (l) => {
    let m = /^\s+I:\s+(-?[\d.]+) LUFS/.exec(l); if (m) I = +m[1];
    m = /^\s+Peak:\s+(-?[\d.]+) dBFS/.exec(l); if (m) TP = +m[1];
  } });
  return { I, TP };
}
// một mức tăng/giảm cố định về -15 LUFS (giữ tương quan lời/SFX/intro/outro) + chặn đỉnh có lấy mẫu vượt
// (không dùng loudnorm: không đạt True Peak là nó tự chuyển chế độ động, làm lệch mức outro — bẫy đã gặp)
async function master(raw, out, log) {
  const { I } = await measure(raw);
  const g = I == null ? 0 : Math.round((settings().voice.lufs - I) * 100) / 100;
  log(`Âm lượng: đo ${I} LUFS → chỉnh ${g >= 0 ? '+' : ''}${g} dB`);
  await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-c:v', 'copy', '-af', `volume=${g}dB,aresample=192000,alimiter=limit=0.79:level=false:attack=1:release=60,aresample=48000`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out]);
  const m = await measure(out);
  log(`  sau chuẩn hoá: ${m.I} LUFS, đỉnh ${m.TP} dBTP`);
}

function srt(slug, file) {
  const p = P(slug);
  const tl = readJSON(p.timeline), script = readJSON(p.script);
  const ts = (s) => { const ms = Math.round(s * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, x = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const text = Object.fromEntries(script.lines.map((l) => [l.id, l.text]));
  fs.writeFileSync(file, tl.lines.map((l, i) => `${i + 1}\n${ts(l.voice)} --> ${ts(l.voice + l.vdur)}\n${text[l.id] ?? ''}\n`).join('\n'));
}

// tên file phim = đúng tên phim người dùng đặt (thư mục output đã chia theo sản phẩm)
export const outName = (film) => safeName(film.title);

/** render cả phim → out/<tên>.mp4 (+ .srt nếu chọn). audioOnly: ghép tiếng mới vào hình của bản trước. */
/** render phim. Nhiều phim dựng cùng lúc thì render LẦN LƯỢT (Remotion đã dùng hết nhân CPU) — tools/jobs.mjs lane */
export const video = async (slug, opts = {}) => { assertClean(slug); return lane('render', () => renderVideo(slug, opts), { signal: opts.signal }); };
async function renderVideo(slug, { log = console.log, signal, audioOnly = false } = {}) {
  assertClean(slug); // phim tính năng còn chỗ vi phạm quy định quảng cáo → từ chối render (mọi đường: web, Telegram, CLI)
  const p = P(slug);
  const film = readJSON(p.film);
  const tl = readJSON(p.timeline);
  const { renderMedia, selectComposition } = await import('@remotion/renderer');
  const serveUrl = await getBundle(log);
  const fsrv = await fileServer(slug);
  fs.mkdirSync(p.out, { recursive: true });
  const name = outName(film);
  const final = path.join(p.out, `${name}.mp4`);
  const raw = path.join(p.out, '.raw.mp4');
  const pf = perf();
  const rendered = readJSON(path.join(p.out, 'rendered.json'), null);
  let cancel = () => {};
  const { makeCancelSignal } = await import('@remotion/renderer');
  if (signal) { const c = makeCancelSignal(); cancel = c.cancel; signal.addEventListener('abort', cancel, { once: true }); var cancelSignal = c.cancelSignal; }
  try {
    const props = inputProps(slug, fsrv.base);
    // tỉ lệ đầu ra: 16:9 Full HD, hoặc theo kích thước quay gốc (2K/4K) nếu chọn
    const scale = film.size === 'source' && tl.src?.w > 1920 ? Math.round((tl.src.w / 1920) * 1000) / 1000 : 1;
    const t0 = Date.now();
    if (audioOnly && rendered?.video && exists(rendered.video)) {
      log('Chỉ sửa giọng: render phần tiếng mới…');
      const aac = path.join(p.out, '.audio.aac');
      await withGlFallback(async (gl) => {
        const comp = await selectComposition({ serveUrl, id: compOf(readJSON(p.film)), inputProps: props, chromiumOptions: { gl }, logLevel: 'error', ...MEM });
        await renderMedia({ composition: comp, serveUrl, codec: 'aac', outputLocation: aac, inputProps: props, chromiumOptions: { gl }, logLevel: 'error', cancelSignal, ...MEM });
      }, log);
      await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', rendered.video, '-i', aac, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', raw]);
      fs.rmSync(aac, { force: true });
    } else {
      log(`Render ${tl.frames} khung hình (${(tl.total).toFixed(1)} giây phim) · ${pf.concurrency} luồng · GPU ${pf.gl === 'angle' ? 'bật' : 'tắt'}${scale !== 1 ? ` · xuất ${Math.round(1920 * scale)}×${Math.round(1080 * scale)}` : ''}`);
      let last = -1;
      await withGlFallback(async (gl) => {
        const comp = await selectComposition({ serveUrl, id: compOf(readJSON(p.film)), inputProps: props, chromiumOptions: { gl }, logLevel: 'error', ...MEM });
        await renderMedia({
          composition: comp, serveUrl, codec: 'h264', outputLocation: raw, inputProps: props, chromiumOptions: { gl }, logLevel: 'error',
          concurrency: pf.concurrency, scale, crf: pf.x264[1], x264Preset: pf.x264[0], pixelFormat: 'yuv420p', timeoutInMilliseconds: 120000, cancelSignal, ...MEM,
          onProgress: ({ progress, renderedFrames }) => {
            const pc = Math.floor(progress * 100);
            if (pc !== last && pc % 2 === 0) { last = pc; const el = (Date.now() - t0) / 1000; const eta = progress > 0.03 ? el / progress - el : 0; log(`render ${pc}% · ${renderedFrames}/${tl.frames} khung${eta ? ` · còn ~${Math.ceil(eta / 60)} phút` : ''}`); }
          },
        });
      }, log);
      log(`Render xong sau ${Math.round((Date.now() - t0) / 1000)} giây.`);
    }
    await master(raw, final, log);
    if (!audioOnly) {
      const keep = path.join(p.out, '.video-only.mp4'); // giữ hình của bản này cho lần "chỉ sửa giọng" sau
      fs.renameSync(raw, keep);
      writeJSON(path.join(p.out, 'rendered.json'), { video: keep, at: new Date().toISOString(), visual: visualKey(tl, film) });
    } else fs.rmSync(raw, { force: true });
    if (film.options?.subtitles === 'srt') { srt(slug, path.join(p.out, `${name}.srt`)); log('Đã xuất phụ đề .srt kèm phim.'); }
    // dọn bản cũ khác tên
    for (const f of fs.readdirSync(p.out)) if (/\.(mp4|srt)$/i.test(f) && !f.startsWith('.') && !f.startsWith(name)) fs.rmSync(path.join(p.out, f), { force: true });
    return final;
  } finally {
    signal?.removeEventListener('abort', cancel);
    await fsrv.close();
  }
}

/** khoá phần HÌNH của phim (timeline + tuỳ chọn hiển thị trên form): giống nhau thì có thể chỉ thay tiếng */
export function visualKey(tl, film) {
  const o = film?.options ?? {};
  if (isScenes(film)) return crypto.createHash('sha1').update(JSON.stringify([tl.shots, tl.palette, tl.outro, film.options?.dataTag !== false, film.creative?.aiLabel === true, film.logoPath ?? null])).digest('hex').slice(0, 16);
  const v = { runs: tl.runs, camera: tl.camera, hl: tl.highlights, blur: tl.blur, cards: tl.cards, lines: tl.lines.map((l) => [l.start, l.end, l.chip, l.case, l.card]), intro: tl.intro, outro: tl.outro, stepLabel: tl.stepLabel ?? null,
    show: [o.dataTag !== false, o.backdrop ?? 'light', film?.size ?? 'fhd', film?.logoPath ?? null, ...(kindOf(film).id === 'hdsd' ? [] : [kindOf(film).id])] }; // phim HDSD giữ khoá cũ
  return crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 16);
}
