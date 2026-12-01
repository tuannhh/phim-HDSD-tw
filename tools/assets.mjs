// Kho tài sản dùng chung của đội TW: https://github.com/sdctw-bot/misa-video-assets
//   - logo sản phẩm (<Tên sản phẩm>.png) → chọn tên sản phẩm trên form là tự có logo
//     (bản sao kèm repo ứng dụng ở assets/logos, dùng khi kho chưa tải hoặc thiếu file)
//   - intro/outro mẫu "MISA_PhimTinhNang_*" và tag "Dữ liệu mẫu" (stamp-dlm-opacity25.png)
// Tải về <dữ liệu>/assets/repo (git clone --depth 1; không có git thì tải zip), chuẩn bị bản brand đã chuẩn âm lượng
// ở <dữ liệu>/assets/brand. Bấm "Cập nhật kho logo" trên trang Thiết lập để kéo bản mới.
import fs from 'node:fs';
import path from 'node:path';
import { assetsDir } from './config.mjs';
import { run, mustRun, exists, readJSON, writeJSON } from './lib.mjs';
import { which, ROOT, TAR } from './platform.mjs';

export const REPO = 'https://github.com/sdctw-bot/misa-video-assets';
const repoDir = () => path.join(assetsDir(), 'repo');
export const brandDir = () => path.join(assetsDir(), 'brand');
const NOT_PRODUCT = /^(stamp-|rectangle |download\.png$)/i;
// tên file → tên hiển thị khi file không đặt theo tên sản phẩm
const RENAME = { 'amis-lich': 'AMIS Lịch' };

// logo kèm sẵn trong repo ứng dụng (assets/logos): máy mới chưa tải kho vẫn có logo; kho đã tải (bản mới hơn) được ưu tiên
const BUNDLED = path.join(ROOT, 'assets', 'logos');

export function products() {
  const seen = new Map();
  for (const d of [repoDir(), BUNDLED]) {
    if (!exists(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (!/\.png$/i.test(f) || NOT_PRODUCT.test(f) || seen.has(f.toLowerCase())) continue;
      const base = f.replace(/\.png$/i, '');
      seen.set(f.toLowerCase(), { name: RENAME[base] ?? base, file: f, path: path.join(d, f) });
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}
/** đường dẫn logo theo tên sản phẩm (khớp không phân biệt hoa thường), null nếu kho không có */
export function logoFor(name) {
  const n = String(name ?? '').trim().toLowerCase();
  if (!n) return null;
  const p = products().find((x) => x.name.toLowerCase() === n || x.file.toLowerCase() === `${n}.png`)
    ?? products().find((x) => n.endsWith(` ${x.name.toLowerCase()}`)); // "MISA AMIS CRM" → CRM.png
  return p ? p.path : null;
}
export const logoPath = (file) => {
  const f = path.basename(String(file)).toLowerCase();
  return /\.png$/i.test(f) ? products().find((x) => x.file.toLowerCase() === f)?.path ?? null : null;
};

export function status() {
  const meta = readJSON(path.join(assetsDir(), 'sync.json'), {});
  return { synced: exists(repoDir()), at: meta.at ?? null, products: products().length, brandReady: exists(path.join(brandDir(), 'brand.json')), repo: REPO };
}

async function measureLufs(file) {
  let I = null;
  await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { onLine: (l) => { const m = /^\s+I:\s+(-?[\d.]+) LUFS/.exec(l); if (m) I = +m[1]; } });
  return I;
}

// intro giữ nguyên hình + tiếng (đã đúng -15 LUFS); outro: hình tắt tiếng + tiếng chuẩn hoá riêng về -15 LUFS
async function prepareBrand(log) {
  const src = repoDir(), out = brandDir();
  fs.mkdirSync(out, { recursive: true });
  const files = fs.readdirSync(src);
  const intro = files.find((f) => /intro.*\.mp4$/i.test(f)), outro = files.find((f) => /outro.*\.mp4$/i.test(f));
  const stamp = files.find((f) => /^stamp-dlm.*\.png$/i.test(f));
  if (!intro || !outro) throw new Error('Kho tài sản thiếu intro/outro mẫu (MISA_PhimTinhNang_*.mp4).');
  const gainTo = async (file, target = -15) => { const I = await measureLufs(file); return I == null ? 0 : Math.round((target - I) * 100) / 100; };
  log('  chuẩn bị intro…');
  const gi = await gainTo(path.join(src, intro));
  await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', path.join(src, intro), '-c:v', 'copy', '-af', `volume=${gi}dB,alimiter=limit=0.84:level=false`, '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', path.join(out, 'intro.mp4')]);
  log('  chuẩn bị outro…');
  await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', path.join(src, outro), '-c:v', 'copy', '-an', path.join(out, 'outro.mp4')]);
  const go = await gainTo(path.join(src, outro));
  await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', path.join(src, outro), '-vn', '-af', `volume=${go}dB,alimiter=limit=0.84:level=false`, '-ar', '48000', '-c:a', 'pcm_s16le', path.join(out, 'outro_audio.wav')]);
  if (stamp) fs.copyFileSync(path.join(src, stamp), path.join(out, 'tag-du-lieu-mau.png'));
  const probeDur = async (f) => { let d = 0; await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { onLine: (l) => { d = +l || d; } }); return Math.round(d * 100) / 100; };
  writeJSON(path.join(out, 'brand.json'), { intro: await probeDur(path.join(out, 'intro.mp4')), outro: await probeDur(path.join(out, 'outro.mp4')), stamp: !!stamp, from: { intro, outro, stamp } });
}

/** tải/cập nhật kho + chuẩn bị brand. log(dòng) để báo tiến độ. */
export async function sync({ log = console.log } = {}) {
  const d = repoDir();
  fs.mkdirSync(assetsDir(), { recursive: true });
  const git = which('git');
  if (git && exists(path.join(d, '.git'))) {
    log('Cập nhật kho misa-video-assets (git pull)…');
    await mustRun(git, ['-C', d, 'pull', '--ff-only', '--depth', '1'], { onLine: log });
  } else if (git) {
    log('Tải kho misa-video-assets (git clone)…');
    fs.rmSync(d, { recursive: true, force: true });
    await mustRun(git, ['clone', '--depth', '1', `${REPO}.git`, d], { onLine: log });
  } else {
    log('Máy chưa có git — tải bản zip của kho…');
    const r = await fetch(`${REPO}/archive/refs/heads/main.zip`);
    if (!r.ok) throw new Error(`Không tải được kho (${r.status})`);
    const zip = path.join(assetsDir(), 'repo.zip');
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    fs.rmSync(d, { recursive: true, force: true });
    const tmp = path.join(assetsDir(), 'unzip');
    fs.rmSync(tmp, { recursive: true, force: true });
    await mustRun(TAR, ['-xf', zip, '-C', assetsDir()]); // tar của Windows 10+ giải nén được zip
    fs.renameSync(path.join(assetsDir(), 'misa-video-assets-main'), d);
    fs.rmSync(zip, { force: true });
  }
  await prepareBrand(log);
  writeJSON(path.join(assetsDir(), 'sync.json'), { at: new Date().toISOString() });
  log(`Xong: ${products().length} logo sản phẩm.`);
  return status();
}

/** brand đã sẵn? chưa thì tải (bước dựng phim gọi trước khi render) */
export async function ensure(log) {
  if (!exists(path.join(brandDir(), 'brand.json'))) await sync({ log });
  return readJSON(path.join(brandDir(), 'brand.json'));
}
