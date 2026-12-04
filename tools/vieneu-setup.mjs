#!/usr/bin/env node
// VieNeu-TTS (giọng đọc tiếng Việt chạy trên máy).
// Bộ cài .exe kèm sẵn bản "mang theo được" ở <ứng dụng>/VieNeu-TTS: mã nguồn đúng VIENEU_REF, Python 3.12 riêng (.python),
// thư viện (.venv, cài không editable) và model ở <ứng dụng>/hf-cache. Cài vào thư mục khác thì relocate() sửa .venv cho đúng chỗ.
// Cài từ git (setup.cmd) khi chưa có bản nào chạy được:
//   1. git clone đúng VIENEU_REF vào <ứng dụng>/VieNeu-TTS (đã .gitignore)
//   2. `uv sync`: tạo .venv (uv tự tải Python 3.12 nếu máy chưa có; bản lõi không cần PyTorch)
//   3. nạp thử model VieNeu v3 Turbo một lần để tải model về hfHome()
// Chạy: node tools/vieneu-setup.mjs   (doctor --fix và setup.cmd gọi tự động)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, IS_WIN, which, isMain } from './platform.mjs';
import { settings, hfHome, pyEnv, hasModel, VIENEU_MODEL } from './config.mjs';
import { run, mustRun } from './lib.mjs';

export const VIENEU_REPO = 'https://github.com/pnnbao97/VieNeu-TTS.git';
export const VIENEU_TAG = 'v3.8.6';
export const VIENEU_REF = '5a0fd464543d0c734c350740207fdec32ba35b9a'; // = VIENEU_TAG; đổi bản: sửa cả hai sau khi đã thử giọng
export const venvPy = (d) => path.join(d, IS_WIN ? '.venv/Scripts/python.exe' : '.venv/bin/python');

export { hfHome, VIENEU_MODEL }; // nơi lưu model: tools/config.mjs (biến HF_HOME › Thiết lập › nơi có model dùng được › <ứng dụng>/hf-cache)
export const modelReady = () => hasModel(hfHome());

/** Bản mang theo được: .venv trỏ về Python riêng trong <dir>/.python. Chạy được ở thư mục bất kỳ:
 *  - sửa dòng `home` của pyvenv.cfg theo vị trí hiện tại;
 *  - Windows: python.exe uv tạo trong .venv\Scripts là "trampoline" ghi cứng đường dẫn Python lúc build (sửa pyvenv.cfg
 *    không ăn thua), nên thay bằng python.exe/pythonw.exe + DLL thật của Python riêng (kiểu `venv --copies`).
 *  Trả true nếu đã sửa. Bản cài bằng uv bình thường (không có .python) thì để nguyên. */
export function relocate(dir) {
  const pyRoot = path.join(dir, '.python');
  const cfg = path.join(dir, '.venv', 'pyvenv.cfg');
  if (!fs.existsSync(pyRoot) || !fs.existsSync(cfg)) return false;
  const exe = IS_WIN ? 'python.exe' : 'bin/python3';
  // ưu tiên thư mục có số bản đầy đủ (cpython-3.12.16-…) hơn thư mục junction cpython-3.12-…
  const full = (d) => (/^cpython-\d+\.\d+\.\d+/.test(d) ? 1 : 0);
  const base = fs.readdirSync(pyRoot).filter((d) => /^cpython-/i.test(d)).sort((x, y) => full(y) - full(x))
    .map((d) => path.join(pyRoot, d)).find((d) => fs.existsSync(path.join(d, exe)));
  if (!base) return false;
  let changed = false;
  const txt = fs.readFileSync(cfg, 'utf8');
  const next = txt.replace(/^home\s*=.*$/m, () => `home = ${IS_WIN ? base : path.join(base, 'bin')}`);
  if (next !== txt) { fs.writeFileSync(cfg, next); changed = true; }
  if (IS_WIN) {
    const scripts = path.join(dir, '.venv', 'Scripts');
    const files = fs.readdirSync(base).filter((f) => /^pythonw?\.exe$/i.test(f) || /\.dll$/i.test(f));
    for (const f of files) {
      const src = path.join(base, f), dst = path.join(scripts, f);
      const same = fs.existsSync(dst) && fs.statSync(dst).size === fs.statSync(src).size;
      if (!same) { fs.copyFileSync(src, dst); changed = true; }
    }
  }
  return changed;
}

/** Python của VieNeu chạy được và import được thư viện vieneu (lâu vài giây) */
export function works(dir) {
  if (!dir || !fs.existsSync(venvPy(dir))) return false;
  const r = spawnSync(venvPy(dir), ['-X', 'utf8', '-c', 'import vieneu'], { cwd: dir, env: pyEnv(), windowsHide: true, timeout: 180000 });
  return r.status === 0;
}

/** Bộ đóng gói gọi: tạo .python + .venv mang theo được trong thư mục mã nguồn `dir` (đã checkout VIENEU_REF) */
export async function buildPortable(dir, { log = console.log } = {}) {
  const uv = which('uv');
  if (!uv) throw new Error('Chưa có uv. Cài: winget install astral-sh.uv');
  const env = { ...process.env, UV_PYTHON_INSTALL_DIR: path.join(dir, '.python'), UV_PYTHON_PREFERENCE: 'only-managed', UV_LINK_MODE: 'copy', UV_PYTHON_DOWNLOADS: 'automatic' };
  await mustRun(uv, ['sync', '--no-editable', '--python', '3.12'], { cwd: dir, env, onLine: log });
  if (!fs.existsSync(venvPy(dir))) throw new Error(`uv sync xong nhưng chưa thấy ${venvPy(dir)}`);
  relocate(dir);
}

export async function setupVieneu({ log = console.log } = {}) {
  let dir = settings().vieneuDir;
  if (dir && fs.existsSync(venvPy(dir))) {
    if (relocate(dir)) log(`Đã chỉnh đường dẫn Python của VieNeu theo thư mục ${dir}`);
    if (!works(dir)) {
      // bản kèm bộ cài (không có .git): không tự xoá rồi clone lại, báo cài lại bằng bộ cài
      if (fs.existsSync(path.join(dir, '.python')) && !fs.existsSync(path.join(dir, '.git'))) throw new Error(`VieNeu kèm bộ cài ở ${dir} không chạy được. Chạy lại bộ cài TWFilmAgent-Setup.exe vào đúng thư mục ứng dụng.`);
      log(`VieNeu ở ${dir} không chạy được, cài lại vào thư mục ứng dụng…`); dir = '';
    }
  } else dir = '';
  if (!dir) {
    dir = path.join(ROOT, 'VieNeu-TTS');
    const git = which('git'), uv = which('uv');
    if (!git) throw new Error('Chưa có git. Cài: winget install Git.Git, mở lại cửa sổ rồi chạy lại setup.cmd');
    if (!uv) throw new Error('Chưa có uv. Cài: winget install astral-sh.uv, mở lại cửa sổ rồi chạy lại setup.cmd');
    if (!fs.existsSync(path.join(dir, '.git'))) {
      log(`Tải mã nguồn VieNeu-TTS vào ${dir}…`);
      fs.rmSync(dir, { recursive: true, force: true });
      await mustRun(git, ['clone', '--filter=blob:none', VIENEU_REPO, dir], { onLine: log });
    }
    await mustRun(git, ['-C', dir, 'fetch', '--quiet', 'origin', VIENEU_REF], { onLine: log }).catch(() => {});
    await mustRun(git, ['-C', dir, 'checkout', '--quiet', VIENEU_REF], { onLine: log });
    log('Cài thư viện Python của VieNeu (uv sync, lần đầu vài phút)…');
    await mustRun(uv, ['sync'], { cwd: dir, onLine: log });
    if (!works(dir)) throw new Error(`Cài xong nhưng Python của VieNeu chưa chạy được (${venvPy(dir)})`);
  } else log(`VieNeu-TTS đã có: ${dir}`);

  const home = hfHome({ create: true });
  if (!modelReady()) {
    // có model nhưng hỏng (tải dở, link Windows không mở được: bẫy #29): đổi tên để tải lại sạch. Đổi tên, không xoá.
    const cur = path.join(home, 'hub', VIENEU_MODEL);
    if (fs.existsSync(cur)) {
      const bad = `${cur}.hong-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`;
      fs.renameSync(cur, bad);
      log(`Model ở ${home} bị hỏng (có file không đọc được): đã đổi tên thành ${path.basename(bad)}, tải lại.`);
    }
    log(`Tải model VieNeu v3 Turbo về ${home} (lần đầu vài trăm MB)…`);
    const env = pyEnv({ HF_HOME: home, PYTHONIOENCODING: 'utf-8' });
    const code = await run(venvPy(dir), ['-X', 'utf8', '-c', 'from vieneu import Vieneu; Vieneu(); print("model OK")'], { cwd: dir, env, onLine: log });
    if (code !== 0 || !modelReady()) throw new Error('Chưa tải được model VieNeu. Kiểm tra mạng rồi chạy lại.');
  } else log(`Model VieNeu v3 Turbo đã có (${home})`);
  return dir;
}

/** Đọc thử một câu bằng đúng đường đi của bước sinh giọng (tts_lines.py: VieNeu → chỉnh nhịp, chuẩn âm lượng bằng ffmpeg).
 *  Trả thời lượng (giây). `node tools/vieneu-setup.mjs --test` */
export async function smokeTest({ dir = settings().vieneuDir, log = console.log } = {}) {
  const { resolve } = await import('./voices.mjs');
  const os = await import('node:os');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-tts-'));
  try {
    const job = path.join(out, 'job.json');
    fs.writeFileSync(job, JSON.stringify({ voice: resolve('nu'), temperature: 0.5, gap_scale: 1.62, tempo: 0.964, lufs: -15, out, lines: [{ id: 's1', say: 'Xin chào, đây là câu đọc thử của TW Film Agent.' }] }));
    let err = '';
    const code = await run(venvPy(dir), ['-X', 'utf8', path.join(ROOT, 'tools/py/tts_lines.py'), job], { cwd: dir, env: pyEnv(), onLine: (l) => { if (/Error|Traceback|LỖI/.test(l)) err = l; } });
    const man = (() => { try { return JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8')); } catch { return null; } })();
    const d = man?.lines?.[0]?.duration ?? 0;
    if (code !== 0 || !d) throw new Error(`Đọc thử lỗi${err ? `: ${err.slice(0, 200)}` : ` (mã ${code})`}`);
    log(`Đọc thử được ${d.toFixed(1)} giây âm thanh.`);
    return d;
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
}

if (isMain(import.meta.url)) {
  (process.argv.includes('--test') ? smokeTest() : setupVieneu().then(() => console.log('VieNeu-TTS sẵn sàng.')))
    .catch((e) => { console.error(`Lỗi: ${e.message}`); process.exit(1); });
}
