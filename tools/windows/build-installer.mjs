#!/usr/bin/env node
// Đóng gói bộ cài Windows: <thư mục build>/TWFilmAgent-Setup-<phiên bản>.exe (không commit, không để trong thư mục Drive đồng bộ).
//   npm run build:installer            (thư mục build: biến PHIM_BUILD_DIR, mặc định <ứng dụng>/dist-installer)
// Gồm:
//   - mã nguồn ứng dụng (file git theo dõi + file mới chưa bị .gitignore), logo sản phẩm, font, mẫu 23 giọng;
//   - thư viện npm theo package-lock (`npm ci`, gồm Remotion), giao diện web đã build, trình duyệt render của Remotion;
//   - kho logo/intro/outro MISA đã tải trên máy này (<dữ liệu>/assets);
//   - ffmpeg + ffprobe bản release mới nhất của gyan.dev (bản full, có rubberband), kiểm SHA-256 → {app}\bin;
//   - VieNeu-TTS VIENEU_TAG mang theo được: mã nguồn + Python 3.12 riêng + thư viện → {app}\VieNeu-TTS;
//   - model giọng đọc (tải bằng chính VieNeu đó, đọc thử một câu) → {app}\hf-cache;
//   - Node.js (zip chính thức, đúng bản đang chạy script, kiểm SHA-256) → {app}\runtime\node;
//   - Git bản rút gọn MinGit (git-for-windows, kiểm SHA-256) → {app}\runtime\git.
// Phần tải về được giữ ở <thư mục build>/cache, lần sau chỉ tải lại khi có bản mới.
// KHÔNG gồm: phim đã làm, giọng clone, cấu hình/mã bí mật; Claude Code (phần mềm của Anthropic, không phát tán lại trong bộ
// cài công khai — setup.ps1 cài bằng npm đi kèm vào {app}\runtime\claude). Máy cài không cần winget.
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
import { CHANNEL, ID } from '../channel.mjs';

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

/** giải nén zip (tar.exe của Windows) vào thư mục tạm, trả thư mục chứa file `probe` */
function unzipTo(zip, x, probe) {
  fs.rmSync(x, { recursive: true, force: true });
  fs.mkdirSync(x, { recursive: true });
  if (spawnSync(TAR, ['-xf', zip, '-C', x], { stdio: 'inherit' }).status !== 0) throw new Error(`Giải nén ${path.basename(zip)} lỗi`);
  if (fs.existsSync(path.join(x, probe))) return x;
  const top = fs.readdirSync(x).map((d) => path.join(x, d)).find((d) => fs.existsSync(path.join(d, probe)));
  if (!top) throw new Error(`Không thấy ${probe} trong ${path.basename(zip)}`);
  return top;
}

/** Node.js mang theo được (zip chính thức, đúng bản đang chạy script này — bản đã thử với ứng dụng), kiểm SHA-256 → cache/node-<bản>/ */
async function nodeRuntime() {
  const ver = process.version;
  const dir = path.join(CACHE, `node-${ver}`);
  if (fs.existsSync(path.join(dir, 'node.exe')) && fs.existsSync(path.join(dir, 'npm.cmd'))) { log(`Node.js ${ver}: đã có trong cache`); return { dir, ver }; }
  const name = `node-${ver}-win-x64.zip`;
  const base = `https://nodejs.org/dist/${ver}`;
  const tmp = path.join(CACHE, `node-${ver}-tai`);
  fs.rmSync(tmp, { recursive: true, force: true });
  log(`Tải Node.js ${ver}…`);
  await download(`${base}/${name}`, path.join(tmp, name));
  const sums = await (await fetch(`${base}/SHASUMS256.txt`)).text();
  const want = (sums.split('\n').find((l) => l.trim().endsWith(`  ${name}`)) ?? '').split(/\s+/)[0].toLowerCase();
  const got = await sha256(path.join(tmp, name));
  if (!/^[0-9a-f]{64}$/.test(want) || got !== want) throw new Error(`SHA-256 của Node.js không khớp (cần ${want || '?'}, được ${got})`);
  log('  SHA-256 khớp. Giải nén…');
  const top = unzipTo(path.join(tmp, name), path.join(tmp, 'x'), 'node.exe');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(top, dir, { recursive: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  return { dir, ver };
}

/** Git cho Windows bản rút gọn MinGit (release mới nhất của git-for-windows, kiểm digest SHA-256 của GitHub) → cache/mingit-<bản>/ */
async function minGit() {
  const rel = await (await fetch('https://api.github.com/repos/git-for-windows/git/releases/latest', { headers: { accept: 'application/vnd.github+json' } })).json();
  const a = (rel.assets ?? []).find((x) => /^MinGit-[\d.]+-64-bit\.zip$/.test(x.name));
  if (!a) throw new Error('Không thấy gói MinGit 64-bit trong bản phát hành mới nhất của git-for-windows');
  const ver = a.name.replace(/^MinGit-|-64-bit\.zip$/g, '');
  const dir = path.join(CACHE, `mingit-${ver}`);
  if (fs.existsSync(path.join(dir, 'cmd', 'git.exe'))) { log(`MinGit ${ver}: đã có trong cache`); return { dir, ver }; }
  const want = String(a.digest ?? '').replace(/^sha256:/, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(want)) throw new Error('GitHub không trả SHA-256 của gói MinGit — không dùng gói chưa kiểm được');
  const tmp = path.join(CACHE, `mingit-${ver}-tai`);
  fs.rmSync(tmp, { recursive: true, force: true });
  log(`Tải MinGit ${ver}…`);
  await download(a.browser_download_url, path.join(tmp, a.name));
  const got = await sha256(path.join(tmp, a.name));
  if (got !== want) throw new Error(`SHA-256 của MinGit không khớp (cần ${want}, được ${got})`);
  log('  SHA-256 khớp. Giải nén…');
  const top = unzipTo(path.join(tmp, a.name), path.join(tmp, 'x'), path.join('cmd', 'git.exe'));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(top, dir, { recursive: true });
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

// chỉ tải/kiểm Node.js + MinGit vào cache rồi dừng (thử nhanh, hoặc tải trước khi đóng gói)
if (process.argv.includes('--chi-runtime')) {
  fs.mkdirSync(CACHE, { recursive: true });
  try { const a = await nodeRuntime(), b = await minGit(); log(`Node.js ${a.ver}: ${a.dir}\nMinGit ${b.ver}: ${b.dir}`); } catch (e) { die(e.message); }
  process.exit(0);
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
// OAuth client Google (Desktop app) đi kèm bộ cài: đọc từ file trên máy đóng gói (biến PHIM_GOOGLE_OAUTH), không có trong repo.
// File có thể là JSON tải từ Google Cloud, hoặc ghi chú có một dòng JSON {"installed":…}. Chỉ giữ client_id + client_secret.
{
  const src = process.env.PHIM_GOOGLE_OAUTH;
  if (!src) log('Chưa đặt PHIM_GOOGLE_OAUTH: bộ cài không kèm OAuth client Google (TW tự dán ở Thiết lập).');
  else {
    const text = fs.readFileSync(src, 'utf8');
    const line = [text, ...text.split(/\r?\n/)].map((l) => l.trim()).find((l) => { try { return !!JSON.parse(l).installed; } catch { return false; } });
    if (!line) die(`Không thấy JSON {"installed": …} trong ${src}`);
    const k = JSON.parse(line).installed;
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(k.client_id ?? '') || !k.client_secret) die(`OAuth client trong ${src} thiếu client_id/client_secret`);
    const dst = path.join(STAGE, 'app', 'config', 'google-oauth.json');
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, `${JSON.stringify({ installed: { client_id: k.client_id, client_secret: k.client_secret } })}\n`);
    log('OAuth client Google: đã kèm vào bộ cài (config/google-oauth.json).');
  }
}
// Sheet danh sách TW của quản lý (form thêm phim lấy tên TW từ đây, tools/web/sheets.mjs): link/mã lấy từ biến
// PHIM_TEAM_SHEET, không đặt thì đọc file team-sheet.txt trong thư mục đóng gói. Không có trong repo (repo công khai).
{
  const noteFile = path.join(OUT, 'team-sheet.txt');
  const ref = (process.env.PHIM_TEAM_SHEET ?? (fs.existsSync(noteFile) ? fs.readFileSync(noteFile, 'utf8') : '')).trim().split(/\s+/)[0] ?? '';
  const id = /\/spreadsheets\/d\/([\w-]{20,})/.exec(ref)?.[1] ?? (/^[\w-]{20,}$/.test(ref) ? ref : null);
  if (!ref) log('Chưa có PHIM_TEAM_SHEET / team-sheet.txt: bộ cài không kèm Sheet danh sách TW (form chỉ có tên TW tự gõ).');
  else if (!id) die(`Link Sheet danh sách TW không đúng dạng: ${ref}`);
  else {
    const dst = path.join(STAGE, 'app', 'config', 'team-sheet.json');
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, `${JSON.stringify({ sheet: id })}\n`);
    log('Sheet danh sách TW: đã kèm vào bộ cài (config/team-sheet.json).');
  }
}
let vcRedist = null;
// Thư viện C++ của Microsoft cho VieNeu (tools/py/vcrt.py nạp trước onnxruntime): máy có Visual C++ Redistributable cũ
// thì onnxruntime 1.24 báo "DLL initialization routine failed". Lấy bản được phép phân phối kèm app trong thư mục Redist
// của Visual Studio (Build Tools) trên máy đóng gói, bản mới nhất. Nằm trong gói app nên máy cập nhật cũng nhận được.
{
  const VC_DLLS = ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'msvcp140_1.dll', 'msvcp140_2.dll'];
  const vsRoots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => path.join(d, 'Microsoft Visual Studio'));
  const crts = [];
  for (const vs of vsRoots.filter((d) => fs.existsSync(d))) {
    for (const year of fs.readdirSync(vs).filter((y) => /^\d{4}$/.test(y))) for (const ed of fs.readdirSync(path.join(vs, year))) {
      const redist = path.join(vs, year, ed, 'VC', 'Redist', 'MSVC');
      if (!fs.existsSync(redist)) continue;
      for (const v of fs.readdirSync(redist).filter((x) => /^\d+\.\d+\.\d+$/.test(x))) {
        const x64 = path.join(redist, v, 'x64');
        const crt = fs.existsSync(x64) && fs.readdirSync(x64).find((x) => /^Microsoft\.VC\d+\.CRT$/.test(x));
        if (crt && VC_DLLS.every((f) => fs.existsSync(path.join(x64, crt, f)))) crts.push({ v, dir: path.join(x64, crt) });
      }
    }
  }
  const num = (v) => v.split('.').map(Number);
  crts.sort((a, b) => { const [x, y] = [num(a.v), num(b.v)]; return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  const best = crts.at(-1);
  // bộ cài Visual C++ cùng bản (VC\Redist\MSVC\<bản>\vc_redist.x64.exe): bộ cài .exe kèm vào runtime\, doctor.mjs --fix cài khi máy thiếu/cũ
  const redistExe = best && path.join(best.dir, '..', '..', 'vc_redist.x64.exe');
  if (redistExe && fs.existsSync(redistExe)) { vcRedist = redistExe; log(`Bộ cài Visual C++: ${redistExe}`); }
  else log('Không thấy vc_redist.x64.exe cùng thư mục Redist: bộ cài không kèm (máy thiếu thì doctor tải từ Microsoft).');
  if (!best) die('Không thấy thư mục VC\\Redist\\MSVC\\<bản>\\x64\\Microsoft.VC143.CRT của Visual Studio Build Tools (cần cho VieNeu trên máy có Visual C++ cũ). Cài: winget install Microsoft.VisualStudio.2022.BuildTools');
  const dst = path.join(STAGE, 'app', 'tools', 'py', 'vcrt');
  fs.mkdirSync(dst, { recursive: true });
  for (const f of VC_DLLS) fs.copyFileSync(path.join(best.dir, f), path.join(dst, f));
  log(`Thư viện C++ cho VieNeu: ${VC_DLLS.length} DLL bản ${best.v} (tools/py/vcrt).`);
}
const assets = assetsDir();
if (fs.existsSync(path.join(assets, 'repo'))) {
  const out = path.join(STAGE, 'data', 'assets');
  const tep = (s) => path.basename(s).toLowerCase() !== 'desktop.ini'; // Google Drive chèn vào thư mục đồng bộ
  fs.cpSync(assets, out, { recursive: true, filter: (s) => tep(s) && path.basename(s) !== '.git' });
  // .git của kho trên máy build có thể chỉ là tệp trỏ ra ngoài (git --separate-git-dir): máy TW không có đường dẫn đó,
  // nên chép đúng thư mục git thật vào repo\.git để "Cập nhật kho logo" chạy được
  const src = path.join(assets, 'repo');
  if (fs.existsSync(path.join(src, '.git'))) {
    const head = (d) => spawnSync('git', ['-C', d, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim();
    const real = spawnSync('git', ['-C', src, 'rev-parse', '--absolute-git-dir'], { encoding: 'utf8' });
    if (real.status !== 0) die(`Không đọc được dữ liệu git của kho logo: ${real.stderr}`);
    const dst = path.join(out, 'repo', '.git');
    fs.cpSync(real.stdout.trim(), dst, { recursive: true, filter: tep });
    spawnSync('git', ['config', '--file', path.join(dst, 'config'), '--unset', 'core.worktree']);
    if (!head(src) || head(path.join(out, 'repo')) !== head(src)) die('Bản chép kho logo trong bộ cài không đọc được bằng git.');
    log(`Kho logo/intro/outro: ${assets} (kèm dữ liệu git, commit ${head(src).slice(0, 7)})`);
  } else log(`Kho logo/intro/outro: ${assets}`);
} else log('Máy này chưa tải kho logo/intro/outro: bộ cài sẽ tải khi cài.');

// 2. Remotion + thư viện npm, ffmpeg, VieNeu, model
let rv, ff, vdir, hf, nd, mg;
try {
  rv = await npmBundle(path.join(STAGE, 'app'));
  nd = await nodeRuntime();
  mg = await minGit();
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
// tar.exe của Windows trên máy TW (libarchive 3.8.6+) bỏ qua file tên có dấu → gói tự cập nhật chỉ được có tên không dấu
const coDau = appFiles.filter((f) => /[^\x20-\x7e]/.test(f));
if (coDau.length) die(`Gói cập nhật có ${coDau.length} file tên có dấu (đổi sang không dấu): ${coDau.slice(0, 5).join(', ')}`);
appFiles.push('.app-files.txt');
fs.writeFileSync(path.join(appDir, '.app-files.txt'), `${appFiles.sort().join('\n')}\n`);
const lock = lockHash(path.join(appDir, 'package-lock.json'));
const appTar = path.join(OUT, `TWFilmAgent-app-${version}.tar.gz`);
const modTar = path.join(OUT, `TWFilmAgent-modules-${lock.slice(0, 12)}.tar.gz`);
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
const manifest = { format: 1, version, vieneuTag: vn.VIENEU_TAG, remotion: rv, lockHash: lock, channel: CHANNEL, minFrom: '1.2.0', app: await asset(appTar), modules: { ...(await asset(modTar)), lockHash: lock } };
fs.writeFileSync(path.join(OUT, 'update.json'), `${JSON.stringify(manifest, null, 1)}\n`);
log(`Gói cập nhật: ${manifest.app.name} (${(manifest.app.size / 2 ** 20).toFixed(1)} MB), ${manifest.modules.name} (${Math.round(manifest.modules.size / 2 ** 20)} MB), update.json`);

// 4. Inno Setup
const r = spawnSync(iscc, ['/Qp', `/DAppVersion=${version}`, `/DChannel=${CHANNEL}`, `/DStage=${STAGE}`, `/DOutDir=${OUT}`, `/DFfmpegSrc=${ff.dir}`, `/DFfmpegVer=${ff.ver}`, `/DVieneuSrc=${vdir}`, `/DVieneuTag=${vn.VIENEU_TAG}`, `/DRemotionVer=${rv}`, `/DNodeSrc=${nd.dir}`, `/DNodeVer=${nd.ver}`, `/DGitSrc=${mg.dir}`, `/DGitVer=${mg.ver}`, `/DHfSrc=${path.join(hf, 'hub')}`, ...(vcRedist ? [`/DVcRedistSrc=${vcRedist}`] : []), path.join(ROOT, 'installer', 'phim-hdsd-tw.iss')], { stdio: 'inherit' });
if (r.status !== 0) die('ISCC lỗi.');
fs.rmSync(STAGE, { recursive: true, force: true });
const exe = path.join(OUT, `${ID.setup}${version}.exe`);
log(`Xong: ${exe} (${Math.round(fs.statSync(exe).size / 2 ** 20)} MB) — Remotion ${rv}, ffmpeg ${ff.ver}, VieNeu ${vn.VIENEU_TAG}, Node.js ${nd.ver}, MinGit ${mg.ver}`);
log(`Kênh ${CHANNEL}. Phát hành: gh release create v<bản>${CHANNEL === 'beta' ? ' --prerelease' : ''} kèm bộ cài .exe, update.json, gói app-<bản>.tar.gz và gói modules-<lock>.tar.gz (xem memory-bank/07-deployment-infrastructure.md).`);
