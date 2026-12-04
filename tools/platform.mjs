// Tiện ích chạy đa nền tảng (macOS · Linux · Windows) dùng chung cho tools/.
//  - isMain(import.meta.url): thay cho `import.meta.url === file://${process.argv[1]}` (sai trên Windows: file:///C:/…)
//  - which(bin): tìm lệnh trong PATH (Windows: .exe/.cmd, tự lần theo shim npm/pnpm tới .exe hoặc .js thật)
//  - spawnBin / spawnBinSync: chạy lệnh đã `which` (script .js → chạy bằng node, .cmd → cmd.exe) mà không cần shell
//  - ttsVi(): lệnh tts-vi (Windows: gọi thẳng python của VieNeu theo tools/tts-vi/config.env, không cần file thực thi)
// Import file này sớm: nó đặt PYTHONUTF8=1 để các script Python in được tiếng Việt khi chạy qua ống (Windows mặc định cp1252).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const IS_WIN = process.platform === 'win32';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

process.env.PYTHONUTF8 ??= '1';
process.env.PYTHONIOENCODING ??= 'utf-8';

const real = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
const norm = (p) => (IS_WIN ? p.toLowerCase() : p);

/** true khi file này là script đang được chạy trực tiếp (node file.mjs), không phải được import. */
export const isMain = (metaUrl) => !!process.argv[1] && norm(real(fileURLToPath(metaUrl))) === norm(real(process.argv[1]));

// symlink không đọc được đích (link của winget trong WinGet\Links) KHÔNG tính là có: Node chạy nó sẽ lỗi "spawn UNKNOWN" (bẫy #27)
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const SCRIPT = /\.(c|m)?js$/i;
const SHELL = /\.(cmd|bat)$/i;

// shim .cmd của npm/pnpm: dòng cuối có "%dp0%\đường\dẫn\tới\claude.exe | cli.js" → trả về file thật
function resolveShim(p) {
  if (!SHELL.test(p)) return p;
  let txt = '';
  try { txt = fs.readFileSync(p, 'utf8'); } catch { return p; }
  const hits = [...txt.matchAll(/"%~?dp0%?\\([^"]+?\.(?:exe|c?js|mjs))"/gi)];
  if (!hits.length) return p;
  const target = path.join(path.dirname(p), hits[hits.length - 1][1]);
  return isFile(target) ? target : p;
}

/** Đường dẫn đầy đủ của lệnh `bin` (hoặc null). Trên Windows có thể trả về .exe, .js (chạy bằng node) hoặc .cmd. */
export function which(bin) {
  if (!bin) return null;
  if (path.isAbsolute(bin)) return isFile(bin) ? resolveShim(bin) : null;
  const dirs = (process.env.PATH ?? process.env.Path ?? '').split(path.delimiter).filter(Boolean);
  const exts = IS_WIN ? ['.exe', '.cmd', '.bat', '.com'] : [''];
  for (const d of dirs)
    for (const e of exts) {
      const p = path.join(d, bin + e);
      if (isFile(p)) return IS_WIN ? resolveShim(p) : p;
    }
  return null;
}

// [lệnh, đối số] thực sự cần gọi cho `bin` (script .js → node; .cmd/.bat → cmd.exe)
export function cmdOf(bin, args = []) {
  if (SCRIPT.test(bin)) return [process.execPath, [bin, ...args]];
  if (IS_WIN && SHELL.test(bin)) return [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', bin, ...args]];
  return [bin, args];
}
export const spawnBin = (bin, args = [], opts = {}) => { const [c, a] = cmdOf(bin, args); return spawn(c, a, opts); };
export const spawnBinSync = (bin, args = [], opts = {}) => { const [c, a] = cmdOf(bin, args); return spawnSync(c, a, opts); };

// đọc tools/tts-vi/config.env (KEY=VALUE, # là chú thích)
function ttsConfig() {
  const cfg = {};
  try {
    for (const line of fs.readFileSync(path.join(ROOT, 'tools/tts-vi/config.env'), 'utf8').split(/\r?\n/))
      if (line.trim() && !line.trimStart().startsWith('#') && line.includes('=')) { const i = line.indexOf('='); cfg[line.slice(0, i).trim()] = line.slice(i + 1); }
  } catch {}
  return cfg;
}

/** Lệnh sinh giọng: { cmd, pre } — chạy `cmd ...pre ...đốiSố`. null nếu chưa cài tts-vi. */
export function ttsVi() {
  const direct = () => { const p = which('tts-vi'); return p && !SHELL.test(p) && !/\.ps1$/i.test(p) ? { cmd: p, pre: [] } : null; };
  const viaConfig = () => {
    let dir = ttsConfig().VIENEU_DIR?.trim();
    if (!dir) return null;
    if (dir === '~' || dir.startsWith('~/')) dir = path.join(os.homedir(), dir.slice(1));
    const py = [path.join(dir, '.venv/Scripts/python.exe'), path.join(dir, '.venv/bin/python')].find(isFile);
    return py ? { cmd: py, pre: ['-X', 'utf8', '-I', path.join(ROOT, 'tools/tts-vi/tts_vi.py')] } : null;
  };
  return (IS_WIN ? viaConfig() ?? direct() : direct() ?? viaConfig());
}

/** Chạy lệnh trong thư mục rồi trả stdout dòng đầu, hoặc null nếu lỗi/không có. */
export function probe(name, args = []) {
  const bin = which(name);
  if (!bin) return null;
  const r = spawnBinSync(bin, args, { encoding: 'utf8', timeout: 15000 });
  return r.status === 0 ? (r.stdout || r.stderr || '').trim().split('\n')[0] : null;
}

/** tar giải nén được .zip: trên Windows dùng đúng tar.exe (bsdtar) của hệ thống — tar của Git (GNU) hiểu "D:\..." là máy ở xa
 *  ("Cannot connect to D: resolve failed") khi Git\usr\bin đứng trước trong PATH */
const SYS_TAR = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe');
export const TAR = IS_WIN && fs.existsSync(SYS_TAR) ? SYS_TAR : 'tar';

/** Chữ không dấu (cửa sổ lệnh của bộ cài dùng font thiếu ư, ệ, ✓…): bỏ dấu, đổi ký hiệu sang ASCII, ký tự khác thành "?" */
export const ascii = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/[✓✔]/g, 'OK').replace(/[✗✘]/g, 'X').replace(/⚠/g, '!').replace(/→/g, '->').replace(/…/g, '...')
  .replace(/[—–]/g, '-').replace(/[·•]/g, '-').replace(/›/g, '>').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
  .replace(/[^\x00-\x7f]/g, '?');
// setup.ps1 đặt PHIM_ASCII=1: mọi dòng in ra (cả tiến trình con qua onLine → console.log) thành không dấu
if (process.env.PHIM_ASCII === '1') {
  for (const st of [process.stdout, process.stderr]) {
    const write = st.write.bind(st);
    st.write = (chunk, ...rest) => write(typeof chunk === 'string' ? ascii(chunk) : chunk, ...rest);
  }
}

// Windows: tiến trình mở từ cửa sổ/biểu tượng cũ mang PATH cũ, nên phần mềm vừa cài bằng winget (ffmpeg, uv, Node)
// chưa thấy. Bổ sung PATH đang lưu trong registry (máy + người dùng), thư mục Links của winget và thư mục bin của
// gói ffmpeg winget (phòng khi winget chưa kịp ghi PATH). Chỉ thêm, không bỏ gì.
function regPath(key) {
  const reg = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'reg.exe');
  const r = spawnSync(reg, ['query', key, '/v', 'Path'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
  const m = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(r.stdout || '');
  return m ? m[1].trim().replace(/%([^%]+)%/g, (all, v) => process.env[v] ?? all) : '';
}
function wingetBins() {
  const pk = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'Microsoft/WinGet/Packages');
  const out = [];
  let dirs = [];
  try { dirs = fs.readdirSync(pk).filter((d) => /^Gyan\.FFmpeg/i.test(d)); } catch { return out; }
  for (const d of dirs) {
    let subs = [];
    try { subs = fs.readdirSync(path.join(pk, d)); } catch { continue; }
    for (const s of subs) { const b = path.join(pk, d, s, 'bin'); if (isFile(path.join(b, 'ffmpeg.exe'))) out.push(b); }
  }
  return out;
}
/** chỗ Claude Code hay nằm khi cài ngoài ứng dụng: npm -g (%APPDATA%\npm), bộ cài riêng của Anthropic (~\.local\bin) */
export const CLAUDE_HOMES = () => [
  path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData/Roaming'), 'npm'),
  path.join(os.homedir(), '.local', 'bin'),
];
export function fixWinPath() {
  if (!IS_WIN) return;
  const cur = (process.env.PATH ?? '').split(';').filter(Boolean);
  const key = (p) => p.toLowerCase().replace(/[\\/]+$/, '');
  const seen = new Set(cur.map(key));
  const links = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'Microsoft/WinGet/Links');
  const extra = [
    // String.raw: khoá registry có dấu \ (chuỗi thường làm mất hết dấu \, đọc sai khoá — lỗi từ 1.0.1, bẫy #39)
    ...regPath(String.raw`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment`).split(';'),
    ...regPath(String.raw`HKCU\Environment`).split(';'),
    links, path.join(process.env.ProgramFiles ?? 'C:/Program Files', 'nodejs'), ...wingetBins(),
    ...CLAUDE_HOMES(),
  ].map((p) => p.trim()).filter((p) => p && !p.includes('%') && !seen.has(key(p)) && fs.existsSync(p));
  for (const p of extra) seen.add(key(p));
  if (extra.length) process.env.PATH = [...cur, ...new Set(extra)].join(';');
}
if (IS_WIN && process.env.PHIM_NO_PATH_FIX !== '1') fixWinPath();
// thư mục hệ thống luôn có trong PATH: nhiều chỗ gọi thẳng powershell.exe, reg.exe (PATH lạ thì trang Thiết lập lỗi "reading 'trim'")
if (IS_WIN) {
  const sys = process.env.SystemRoot ?? 'C:\\Windows';
  const have = new Set((process.env.PATH ?? '').split(';').map((p) => p.toLowerCase().replace(/[\\/]+$/, '')));
  const add = [path.join(sys, 'System32'), sys, path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0')].filter((p) => !have.has(p.toLowerCase()) && fs.existsSync(p));
  if (add.length) process.env.PATH = [...(process.env.PATH ?? '').split(';').filter(Boolean), ...add].join(';');
}

/** Công cụ đi kèm bộ cài đứng ĐẦU PATH, thắng bản cài ngoài (kể cả link winget hỏng):
 *  <ứng dụng>/bin (ffmpeg, ffprobe), runtime/node (Node.js + npm), runtime/git/cmd (MinGit), runtime/claude (Claude Code cài bằng npm đi kèm) */
export const BUNDLED_BIN = path.join(ROOT, 'bin');
const RUNTIME = path.join(ROOT, 'runtime');
const bundled = [
  [BUNDLED_BIN, IS_WIN ? 'ffmpeg.exe' : 'ffmpeg'],
  [path.join(RUNTIME, 'node'), 'node.exe'],
  [path.join(RUNTIME, 'git', 'cmd'), 'git.exe'],
  [path.join(RUNTIME, 'claude'), 'claude.cmd'],
].filter(([d, f]) => isFile(path.join(d, f))).map(([d]) => d);
/** đưa các thư mục lên đầu PATH của tiến trình (bỏ bản trùng) */
export function pathFirst(...dirs) {
  const low = new Set(dirs.map((d) => d.toLowerCase()));
  const cur = (process.env.PATH ?? '').split(path.delimiter).filter((p) => p && !low.has(p.toLowerCase()));
  process.env.PATH = [...dirs, ...cur].join(path.delimiter);
}
if (bundled.length) pathFirst(...bundled);
