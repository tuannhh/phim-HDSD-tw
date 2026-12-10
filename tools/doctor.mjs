#!/usr/bin/env node
// Kiểm tra máy có đủ thứ để chạy TW Film Agent. `node tools/doctor.mjs --fix` tự sửa những gì sửa được
// (tải trình duyệt render của Remotion, cài VieNeu-TTS + model giọng đọc, build giao diện, tải kho logo MISA).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PORT, settings, dataDir } from './config.mjs';
import { ROOT, IS_WIN, which, isMain, TAR } from './platform.mjs';
import { authStatus } from './ai.mjs';

const ok = (m) => console.log(`  ✓ ${m}`);
const bad = (m, hint) => { console.log(`  ✗ ${m}${hint ? `\n      → ${hint}` : ''}`); return 1; };
const warn = (m, hint) => console.log(`  ! ${m}${hint ? `\n      → ${hint}` : ''}`);

const HEADLESS = path.join(ROOT, 'node_modules', '.remotion', 'chrome-headless-shell');
const HEADLESS_EXE = path.join(HEADLESS, IS_WIN ? 'win64/chrome-headless-shell-win64/chrome-headless-shell.exe' : 'linux64/chrome-headless-shell-linux64/chrome-headless-shell');

/** Trình duyệt render của Remotion. Trên thư mục có Google Drive đồng bộ, bước giải nén của Remotion có thể treo:
 *  tải bằng Remotion, nếu đã có file zip mà chưa có exe thì tự giải nén bằng tar (có sẵn trên Windows 10+). */
async function ensureHeadless(fix) {
  if (fs.existsSync(HEADLESS_EXE)) return ok('Trình duyệt render (chrome-headless-shell) đã có');
  if (!fix) return bad('Chưa có trình duyệt render của Remotion', 'Chạy: node tools/doctor.mjs --fix');
  const zip = path.join(HEADLESS, `chrome-headless-shell-${IS_WIN ? 'win64' : 'linux64'}.zip`);
  if (!fs.existsSync(zip)) {
    console.log('    Đang tải chrome-headless-shell (~100 MB)…');
    const { ensureBrowser } = await import('@remotion/renderer');
    try {
      await Promise.race([ensureBrowser(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 10 * 60 * 1000))]);
    } catch (e) { if (!fs.existsSync(zip)) return bad(`Không tải được trình duyệt render: ${e.message}`, 'Kiểm tra mạng rồi chạy lại.'); }
  }
  if (!fs.existsSync(HEADLESS_EXE) && fs.existsSync(zip)) {
    const out = path.join(HEADLESS, IS_WIN ? 'win64' : 'linux64');
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    const r = spawnSync(TAR, ['-xf', zip, '-C', out], { stdio: 'inherit' });
    if (r.status !== 0) return bad('Giải nén chrome-headless-shell lỗi');
  }
  return fs.existsSync(HEADLESS_EXE) ? ok('Đã cài trình duyệt render') : bad('Chưa cài được trình duyệt render');
}

/** thư viện Microsoft Visual C++ của Windows: thiếu/cũ thì --fix cài bản mới (tools/vcredist.mjs).
 *  Chỉ cảnh báo, không tính là lỗi: VieNeu đã dùng bộ DLL đi kèm ứng dụng (tools/py/vcrt.py). */
async function vcCheck(fix) {
  const vc = await import('./vcredist.mjs');
  let v = vc.systemVersion();
  if (vc.enough(v)) return ok(`Thư viện Microsoft Visual C++ ${v}`);
  const what = v ? `Thư viện Microsoft Visual C++ của Windows cũ (${v}, cần ${vc.MIN} trở lên)` : 'Windows chưa có thư viện Microsoft Visual C++';
  if (!fix) return warn(what, 'Chạy "TW Film Agent - cài lại thành phần" (hoặc node tools/doctor.mjs --fix) để cài bản mới');
  console.log(`  … ${what}: cài bản mới`);
  const r = await vc.install({ log: (l) => console.log(`    ${l}`) });
  v = vc.systemVersion();
  if (r.ok && vc.enough(v)) return ok(`Thư viện Microsoft Visual C++ ${v}${r.note ? ` (${r.note})` : ''}`);
  warn(`Chưa cập nhật được thư viện Visual C++ (${r.note || `vẫn là ${v ?? 'chưa có'}`})`, `Ứng dụng vẫn chạy bằng bản đi kèm. Muốn cài cho cả máy: tải ${vc.DOWNLOAD} rồi chạy`);
}

export async function doctor({ fix = false } = {}) {
  let fails = 0;
  console.log(`TW Film Agent — kiểm tra máy (${os.hostname()})\n`);
  const [maj] = process.versions.node.split('.').map(Number);
  fails += maj >= 20 ? (ok(`Node.js ${process.versions.node}`), 0) : bad(`Node.js ${process.versions.node} quá cũ`, 'Cài Node.js 20 LTS trở lên: https://nodejs.org');
  if (IS_WIN) await vcCheck(fix);
  const ff = which('ffmpeg');
  fails += ff ? (ok(`ffmpeg${ff.toLowerCase().startsWith(path.join(ROOT, 'bin').toLowerCase()) ? ' (kèm bộ cài)' : ''}`), 0) : bad('Chưa có ffmpeg', IS_WIN ? 'Chạy "TW Film Agent - cài lại thành phần", hoặc: winget install Gyan.FFmpeg (rồi mở lại cửa sổ)' : 'Cài ffmpeg bằng trình quản lý gói');
  if (!which('ffprobe')) fails += bad('Chưa có ffprobe (đi kèm ffmpeg)');
  const claude = which('claude');
  fails += claude ? (ok('Claude Code'), 0) : bad('Chưa cài Claude Code', 'npm install -g @anthropic-ai/claude-code');
  if (claude) {
    const a = authStatus({ fresh: true });
    if (a.loggedIn) ok(`Claude Code đã đăng nhập (${a.plan || a.method || 'ok'})`); else warn('Claude Code chưa đăng nhập', 'Mở ứng dụng và bấm "Đăng nhập Claude Code", hoặc chạy: claude auth login');
  }
  if (!which('git')) warn('Chưa có git (chỉ cần khi tải kho logo bằng git)');

  fails += fs.existsSync(path.join(ROOT, 'node_modules', 'remotion')) ? (ok('Thư viện npm'), 0) : bad('Chưa cài thư viện', 'npm install');
  if (fs.existsSync(path.join(ROOT, 'node_modules', '@remotion', 'renderer'))) fails += (await ensureHeadless(fix)) ?? 0;

  const vn = await import('./vieneu-setup.mjs');
  // bản kèm bộ cài: sửa đường dẫn Python theo thư mục cài, rồi thử import thật (có python.exe chưa chắc đã chạy được)
  if (settings().vieneuDir) vn.relocate(settings().vieneuDir);
  let vOk = vn.works(settings().vieneuDir);
  if ((!vOk || !vn.modelReady()) && fix) {
    try { await vn.setupVieneu({ log: (l) => console.log(`    ${l}`) }); } catch (e) { warn(`Chưa cài xong VieNeu-TTS: ${e.message}`); }
    vOk = vn.works(settings().vieneuDir);
  }
  const vieneuOk = () => vOk;
  fails += vieneuOk() ? (ok(`VieNeu-TTS: ${settings().vieneuDir}`), 0) : bad('Chưa có VieNeu-TTS (giọng đọc tiếng Việt) hoặc chưa chạy được', 'Chạy: node tools/doctor.mjs --fix (hoặc "TW Film Agent - cài lại thành phần")');
  if (vieneuOk()) fails += vn.modelReady() ? (ok(`Model VieNeu v3 Turbo (${vn.hfHome()})`), 0) : bad('Chưa tải model VieNeu v3 Turbo', 'Chạy: node tools/doctor.mjs --fix');

  const dist = path.join(ROOT, 'web', 'dist', 'index.html');
  if (!fs.existsSync(dist) && fix) spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', 'web/vite.config.js'], { cwd: ROOT, stdio: 'inherit' });
  fails += fs.existsSync(dist) ? (ok('Giao diện web đã build'), 0) : bad('Chưa build giao diện', 'npm run build:web');

  try {
    fs.mkdirSync(dataDir(), { recursive: true });
    const st = fs.statfsSync(dataDir());
    const free = Math.round((st.bavail * st.bsize) / 2 ** 30);
    if (free < 10) warn(`Ổ chứa dữ liệu còn ${free} GB (nên còn trên 10 GB)`, dataDir()); else ok(`Ổ dữ liệu còn ${free} GB (${dataDir()})`);
  } catch (e) { fails += bad(`Không ghi được thư mục dữ liệu ${dataDir()}: ${e.message}`); }

  if (fix) {
    const { sync, status } = await import('./assets.mjs');
    if (!status().synced) { console.log('    Đang tải kho logo/intro/outro MISA…'); try { await sync({ log: (l) => console.log(`    ${l}`) }); } catch (e) { warn(`Chưa tải được kho logo: ${e.message}`); } }
  }
  const gpu = which('nvidia-smi') ? spawnSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { encoding: 'utf8' }).stdout.trim().split('\n')[0] : '';
  console.log(`\nMáy: ${os.cpus()[0]?.model?.trim()} · ${os.cpus().length} luồng · RAM ${Math.round(os.totalmem() / 2 ** 30)} GB · ${gpu ? `GPU ${gpu}` : 'không có GPU rời'}`);
  console.log(fails ? `\nCòn ${fails} mục cần xử lý.` : `\nMáy đã sẵn sàng. Mở http://localhost:${PORT}`);
  return fails;
}

if (isMain(import.meta.url)) doctor({ fix: process.argv.includes('--fix') }).then((n) => process.exit(n ? 1 : 0));
