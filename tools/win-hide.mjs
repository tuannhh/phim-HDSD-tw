// Windows: mọi chương trình con mở từ máy chủ mặc định ẨN cửa sổ (windowsHide: true) — kể cả của thư viện (Remotion
// mở remotion.exe/ffmpeg không đặt windowsHide). Máy chủ được mở không có cửa sổ lệnh (bản cập nhật cũ mở lại bằng
// spawn detached) thì mỗi chương trình console con bật một cửa sổ đen; tắt cửa sổ là hỏng việc đang chạy (bẫy #44).
// Nạp file này TRƯỚC mọi import khác của máy chủ. Lời gọi đặt rõ windowsHide: false (cửa sổ đăng nhập claude) giữ nguyên.
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { promisify } from 'node:util';

/** chèn { windowsHide: true } vào đúng chỗ tham số options của spawn/execFile/exec/fork (…Sync) */
export function hideArgs(argv) {
  const a = [...argv];
  const i = Array.isArray(a[1]) ? 2 : 1;
  if (typeof a[i] === 'function') a.splice(i, 0, { windowsHide: true });
  else if (a[i] == null) a[i] = { windowsHide: true };
  else if (typeof a[i] === 'object') a[i] = { windowsHide: true, ...a[i] };
  return a;
}

const NAMES = ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork'];
const MARK = Symbol.for('phim.winHide');

export function install() {
  const cp = createRequire(import.meta.url)('node:child_process');
  if (cp[MARK]) return false;
  for (const k of NAMES) {
    const orig = cp[k];
    const wrapped = function (...argv) { return orig.apply(this, hideArgs(argv)); };
    // util.promisify(execFile/exec) trả { stdout, stderr } nhờ hàm custom — giữ đúng hành vi đó
    if (orig[promisify.custom]) wrapped[promisify.custom] = (...argv) => orig[promisify.custom](...hideArgs(argv));
    Object.defineProperty(wrapped, 'name', { value: orig.name });
    cp[k] = wrapped;
  }
  cp[MARK] = true;
  syncBuiltinESMExports(); // cập nhật cả `import { spawn } from 'node:child_process'` của các module khác
  return true;
}

if (process.platform === 'win32') install();
