#!/usr/bin/env node
// Đóng gói bộ cài Windows: <thư mục build>/PhimHDSD-TW-Setup-<phiên bản>.exe (không commit, không để trong thư mục Drive đồng bộ).
//   npm run build:installer            (thư mục build: biến PHIM_BUILD_DIR, mặc định <ứng dụng>/dist-installer)
// Gồm:
//   - mã nguồn ứng dụng (file git theo dõi + file mới chưa bị .gitignore), logo sản phẩm, font, mẫu 25 giọng;
//   - thư viện npm theo package-lock (`npm ci`, gồm Remotion), giao diện web đã build, trình duyệt render của Remotion;
//   - kho logo/intro/outro MISA đã tải trên máy này (<dữ liệu>/assets);
//   - ffmpeg + ffprobe bản release mới nhất của gyan.dev (bản full, có rubberband), kiểm SHA-256 → {app}\bin;
//   - VieNeu-TTS VIENEU_TAG mang theo được: mã nguồn + Python 3.12 riêng + thư viện → {app}\VieNeu-TTS;
//   - model giọng đọc (tải bằng chính VieNeu đó, đọc thử một câu) → {app}\hf-cache.
// Phần tải về được giữ ở <thư mục build>/cache, lần sau chỉ tải lại khi có bản mới.
// KHÔNG gồm: phim đã làm, giọng clone, cấu hình/mã bí mật; Node.js, git, Claude Code (setup.ps1 cài bằng winget/npm).
// Cần: Inno Setup 6 (winget install JRSoftware.InnoSetup), git, uv.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ROOT, which, TAR } from '../platform.mjs';
import { assetsDir, pyEnv } from '../config.mjs';
import { mustRun } from '../lib.mjs';
import * as vn from '../vieneu-setup.mjs';
import { lockHash } from '../updater.mjs';

const OUT = path.resolve(process.env.PHIM_BUILD_DIR || path.join(ROOT, 'dist-installer'));
const STAGE = path.join(OUT, 'stage');
const CACHE = path.join(OUT, 'cache');
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const log = (m) => console.log(m);
const die = (m) => { console.error(`Lỗi: ${m}`); process.exit(1); };

function findIscc() {
  const c = [
    which('ISCC'),
    path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'Programs/Inno Setup 6/ISCC.exe'),
    path.join(process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', 'Inno Setup 6/ISCC.exe'),
    path.join(process.env.ProgramFiles ?? 'C:/Program Files', 'Inno Setup 6/ISCC.exe'),
  ].filter(Boolean);
  return c.find((p) => fs.existsSync(p)) ?? null;
}

async function download(url, file) {
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`Tải ${url} lỗi HTTP ${r.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(`${file}.part`));
  fs.renameSync(`${file}.part`, file);
  return r.url;
}
const sha256 = (file) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });

/** ffmpeg.exe + ffprobe.exe bản release mới nhất (gyan.dev, full build) → cache/ffmpeg-<bản>/ */
async function ffmpeg() {
  const ver = (await (await fetch('https://www.gyan.dev/ffmpeg/builds/release-version')).text()).trim();
  if (!/^\d+(\.\d+)*$/.test(ver)) throw new Error(`Không đọc được bản ffmpeg mới nhất ("${ver.slice(0, 40)}")`);
  const dir = path.join(CACHE, `ffmpeg-${ver}`);
  if (['ffmpeg.exe', 'ffprobe.exe'].every((f) => fs.existsSync(path.join(dir, f)))) { log(`ffmpeg ${ver}: đã có trong cache`); return { dir, ver }; }
  const tmp = path.join(CACHE, `ffmpeg-${ver}-tai`);
  fs.rmSync(tmp, { recursive: true, force: true });
  const archive = path.join(tmp, 'ffmpeg-release-full.7z');
  log(`Tải ffmpeg ${ver} (bản full) từ gyan.dev…`);
  const finalUrl = await download('https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-full.7z', archive);
  if (!finalUrl.includes(ver)) throw new Error(`File tải về (${finalUrl}) không khớp bản ${ver}`);
  const want = (await (await fetch('https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-full.7z.sha256')).text()).trim().split(/\s+/)[0].toLowerCase();
  const got = await sha256(archive);
  if (!/^[0-9a-f]{64}$/.test(want) || got !== want) throw new Error(`SHA-256 của ffmpeg không khớp (cần ${want}, được ${got})`);
  log('  SHA-256 khớp. Giải nén…');
  const x = path.join(tmp, 'x');
  fs.mkdirSync(x, { recursive: true });
  const r = spawnSync(TAR, ['-xf', archive, '-C', x], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('Giải nén ffmpeg lỗi');
  const top = fs.readdirSync(x).map((d) => path.join(x, d)).find((d) => fs.existsSync(path.join(d, 'bin', 'ffmpeg.exe')));
  if (!top) throw new Error('Không thấy bin/ffmpeg.exe trong gói tải về');
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ['ffmpeg.exe', 'ffprobe.exe']) fs.copyFileSync(path.join(top, 'bin', f), path.join(dir, f));
  if (fs.existsSync(path.join(top, 'LICENSE'))) fs.copyFileSync(path.join(top, 'LICENSE'), path.join(dir, 'FFMPEG-LICENSE.txt'));
  fs.writeFileSync(path.join(dir, 'FFMPEG-README.txt'), `ffmpeg ${ver} full build của gyan.dev (https://www.gyan.dev/ffmpeg/builds/), giấy phép GPL v3 (xem FFMPEG-LICENSE.txt).\r\nMã nguồn: https://ffmpeg.org\r\n`);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { dir, ver };
}

/** VieNeu-TTS VIENEU_TAG mang theo được → cache/vieneu-<tag>/ */
async function vieneu() {
  const dir = path.join(CACHE, `vieneu-${vn.VIENEU_TAG}`);
  if (fs.existsSync(dir)) vn.relocate(dir); // cache dựng trước khi có relocate() bản mới: thay trampoline của uv
  if (vn.works(dir)) { log(`VieNeu ${vn.VIENEU_TAG}: đã có trong cache`); return dir; }
  const git = which('git');
  if (!git) throw new Error('Chưa có git');
  fs.rmSync(dir, { recursive: true, force: true });
  log(`Tải VieNeu-TTS ${vn.VIENEU_TAG}…`);
  await mustRun(git, ['clone', '--depth', '1', '--branch', vn.VIENEU_TAG, vn.VIENEU_REPO, dir], { onLine: log });
  const head = spawnSync(git, ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  if (head !== vn.VIENEU_REF) throw new Error(`Tag ${vn.VIENEU_TAG} trỏ ${head}, khác VIENEU_REF ${vn.VIENEU_REF}`);
  log('Dựng Python 3.12 riêng + thư viện (uv sync --no-editable)…');
  await vn.buildPortable(dir, { log: (l) => log(`  ${l}`) });
  if (!vn.works(dir)) throw new Error('VieNeu vừa dựng chưa import được');
  return dir;
}

/** Model giọng đọc: chạy VieNeu một lần với HF_HOME riêng → cache/hf, rồi đọc thử một câu */
async function model(vdir) {
  const home = path.join(CACHE, 'hf');
  const ready = () => fs.existsSync(path.join(home, 'hub', vn.VIENEU_MODEL, 'snapshots'));
  if (!ready()) {
    log('Tải model giọng đọc (khoảng 0,8 GB)…');
    await mustRun(vn.venvPy(vdir), ['-X', 'utf8', '-c', 'from vieneu import Vieneu; Vieneu(); print("model OK")'], { cwd: vdir, env: pyEnv({ HF_HOME: home, PYTHONIOENCODING: 'utf-8' }), onLine: (l) => !/HF_TOKEN|unauthenticated|Warning/.test(l) && log(`  ${l}`) });
    if (!ready()) throw new Error('Chưa tải được model');
  } else log('Model giọng đọc: đã có trong cache');
  const saved = process.env.HF_HOME;
  process.env.HF_HOME = home;
  try { await vn.smokeTest({ dir: vdir, log: (l) => log(`  ${l}`) }); } finally { if (saved === undefined) delete process.env.HF_HOME; else process.env.HF_HOME = saved; }
  return home;
}

/** Thư viện npm (Remotion, Vite…) + giao diện web đã build + trình duyệt render của Remotion, ngay trong stage/app.
 *  Trình duyệt (chrome-headless-shell, ~250 MB giải nén) giữ ở cache/remotion-browser-<bản Remotion>. Trả bản Remotion. */
async function npmBundle(app) {
  const npmCli = [path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')].find((p) => fs.existsSync(p));
  if (!npmCli) throw new Error('Không thấy npm đi kèm Node.js');
  const npm = (args) => mustRun(process.execPath, [npmCli, ...args], { cwd: app, onLine: (l) => log(`  ${l}`) });
  log('Thư viện npm (npm ci, gồm Remotion)…');
  await npm(['ci', '--no-fund', '--no-audit']);
  log('Build giao diện web…');
  await npm(['run', 'build:web']);
  const rv = JSON.parse(fs.readFileSync(path.join(app, 'node_modules/remotion/package.json'), 'utf8')).version;
  const exeIn = (d) => path.join(d, 'win64', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
  const cached = path.join(CACHE, `remotion-browser-${rv}`);
  const dst = path.join(app, 'node_modules', '.remotion', 'chrome-headless-shell');
  if (!fs.existsSync(exeIn(cached))) {
    log(`Tải trình duyệt render cho Remotion ${rv}…`);
    await mustRun(process.execPath, ['-e', "import('@remotion/renderer').then((r) => r.ensureBrowser()).then(() => console.log('browser OK'))"], { cwd: app, onLine: (l) => log(`  ${l}`) });
    const zip = path.join(dst, 'chrome-headless-shell-win64.zip');
    if (!fs.existsSync(exeIn(dst)) && fs.existsSync(zip)) { // bước giải nén của Remotion có lúc treo/hỏng: tự giải nén
      fs.mkdirSync(path.join(dst, 'win64'), { recursive: true });
      if (spawnSync(TAR, ['-xf', zip, '-C', path.join(dst, 'win64')], { stdio: 'inherit' }).status !== 0) throw new Error('Giải nén chrome-headless-shell lỗi');
    }
    if (!fs.existsSync(exeIn(dst))) throw new Error('Chưa tải được trình duyệt render');
    fs.cpSync(path.join(dst, 'win64'), path.join(cached, 'win64'), { recursive: true, filter: (s) => !/debug\.log$/i.test(s) });
  } else log(`Trình duyệt render Remotion ${rv}: đã có trong cache`);
  fs.rmSync(dst, { recursive: true, force: true });
  fs.cpSync(cached, dst, { recursive: true });
  // setup.ps1 thấy dấu này thì bỏ qua npm install + build:web
  fs.writeFileSync(path.join(app, 'node_modules', '.phim-bundled'), `${version}\n`);
  return rv;
}

const iscc = findIscc();
if (!iscc) die('Chưa có Inno Setup 6. Cài: winget install JRSoftware.InnoSetup rồi chạy lại.');
fs.mkdirSync(CACHE, { recursive: true });

// 1. mã nguồn + kho logo (thư mục stage của chính script này nên xoá làm lại được)
fs.rmSync(STAGE, { recursive: true, force: true });
const git = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
if (git.status !== 0) die(`git ls-files lỗi: ${git.stderr}`);
let n = 0;
for (const f of git.stdout.split('\0').filter(Boolean)) {
  const src = path.join(ROOT, f);
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue; // file đã xoá nhưng chưa commit
  const dst = path.join(STAGE, 'app', f);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  n++;
}
log(`Mã nguồn: ${n} file`);
const assets = assetsDir();
if (fs.existsSync(path.join(assets, 'repo'))) {
  fs.cpSync(assets, path.join(STAGE, 'data', 'assets'), { recursive: true });
  log(`Kho logo/intro/outro: ${assets}`);
} else log('Máy này chưa tải kho logo/intro/outro: bộ cài sẽ tải khi cài.');

// 2. Remotion + thư viện npm, ffmpeg, VieNeu, model
let rv, ff, vdir, hf;
try {
  rv = await npmBundle(path.join(STAGE, 'app'));
  ff = await ffmpeg();
  vdir = await vieneu();
  hf = await model(vdir);
} catch (e) { die(e.message); }

// 3. gói tự cập nhật (tools/updater.mjs): mã nguồn + web đã build, và node_modules riêng (chỉ tải khi package-lock đổi)
const appDir = path.join(STAGE, 'app');
const appFiles = [];
(function walk(d, rel = '') {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const r2 = rel ? `${rel}/${e.name}` : e.name;
    if (!rel && e.name === 'node_modules') continue;
    if (e.isDirectory()) walk(path.join(d, e.name), r2);
    else if (e.isFile()) appFiles.push(r2);
  }
})(appDir);
appFiles.push('.app-files.txt');
fs.writeFileSync(path.join(appDir, '.app-files.txt'), `${appFiles.sort().join('\n')}\n`);
const lock = lockHash(path.join(appDir, 'package-lock.json'));
const appTar = path.join(OUT, `PhimHDSD-TW-app-${version}.tar.gz`);
const modTar = path.join(OUT, `PhimHDSD-TW-modules-${lock.slice(0, 12)}.tar.gz`);
const tar = (args, what) => { const x = spawnSync(TAR, args, { stdio: 'inherit', windowsHide: true }); if (x.status !== 0) die(`Nén ${what} lỗi.`); };
log('Gói cập nhật: mã nguồn…');
fs.rmSync(appTar, { force: true });
// nén cả thư mục (truyền danh sách file thì tar.exe của Windows hỏng tên tiếng Việt)
tar(['-czf', appTar, '-C', appDir, '--exclude', './node_modules', '.'], 'gói mã nguồn');
if (!fs.existsSync(modTar)) {
  log('Gói cập nhật: thư viện npm (vài phút)…');
  tar(['-czf', `${modTar}.part`, '-C', appDir, 'node_modules'], 'gói thư viện npm');
  fs.renameSync(`${modTar}.part`, modTar);
} else log(`Gói thư viện npm ${path.basename(modTar)}: đã có (package-lock không đổi)`);
const asset = async (f) => ({ name: path.basename(f), size: fs.statSync(f).size, sha256: await sha256(f) });
const manifest = { format: 1, version, vieneuTag: vn.VIENEU_TAG, remotion: rv, lockHash: lock, minFrom: '1.2.0', app: await asset(appTar), modules: { ...(await asset(modTar)), lockHash: lock } };
fs.writeFileSync(path.join(OUT, 'update.json'), `${JSON.stringify(manifest, null, 1)}\n`);
log(`Gói cập nhật: ${manifest.app.name} (${(manifest.app.size / 2 ** 20).toFixed(1)} MB), ${manifest.modules.name} (${Math.round(manifest.modules.size / 2 ** 20)} MB), update.json`);

// 4. Inno Setup
const r = spawnSync(iscc, ['/Qp', `/DAppVersion=${version}`, `/DStage=${STAGE}`, `/DOutDir=${OUT}`, `/DFfmpegSrc=${ff.dir}`, `/DFfmpegVer=${ff.ver}`, `/DVieneuSrc=${vdir}`, `/DVieneuTag=${vn.VIENEU_TAG}`, `/DRemotionVer=${rv}`,`/DHfSrc=${path.join(hf, 'hub')}`, path.join(ROOT, 'installer', 'phim-hdsd-tw.iss')], { stdio: 'inherit' });
if (r.status !== 0) die('ISCC lỗi.');
fs.rmSync(STAGE, { recursive: true, force: true });
const exe = path.join(OUT, `PhimHDSD-TW-Setup-${version}.exe`);
log(`Xong: ${exe} (${Math.round(fs.statSync(exe).size / 2 ** 20)} MB) — Remotion ${rv}, ffmpeg ${ff.ver}, VieNeu ${vn.VIENEU_TAG}`);
log('Phát hành: gh release create v<bản> kèm bộ cài .exe, update.json, gói app-<bản>.tar.gz và gói modules-<lock>.tar.gz (xem memory-bank/07-deployment.md).');
