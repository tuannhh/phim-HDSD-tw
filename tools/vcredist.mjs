// Thư viện Microsoft Visual C++ (msvcp140.dll, vcruntime140.dll) của Windows — 1.2.8, bẫy #58.
// VieNeu (onnxruntime 1.24) và numpy cần bản 14.40 trở lên. Máy có bản cũ (cài theo phần mềm khác) thì
// sinh giọng lỗi "DLL initialization routine failed". Ứng dụng đã tự nạp bản đi kèm (tools/py/vcrt.py) nên vẫn chạy được;
// ở đây cập nhật luôn bản của Windows để các phần khác cũng dùng bản mới.
//   - doctor.mjs --fix (bộ cài gọi qua setup.ps1, và lối tắt "cài lại thành phần") kiểm phiên bản, thiếu/cũ thì cài.
//   - Bộ cài kèm vc_redist.x64.exe (runtime\vc_redist.x64.exe, lấy từ Redist của Visual Studio lúc đóng gói);
//     không có (máy lên bản mới bằng tự cập nhật) thì tải từ Microsoft. Cả hai đều kiểm chữ ký số của Microsoft trước khi chạy.
//   - Cài cho cả máy nên Windows hỏi quyền quản trị (UAC). Từ chối thì ứng dụng vẫn dùng bản đi kèm.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, IS_WIN } from './platform.mjs';

export const MIN = '14.40';
export const DOWNLOAD = 'https://aka.ms/vs/17/release/vc_redist.x64.exe';
const OK_CODES = new Map([[0, ''], [3010, 'cần khởi động lại máy để xong hẳn'], [1638, 'máy đã có bản mới hơn']]);

const ps = (cmd) => spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { encoding: 'utf8', windowsHide: true });
const psq = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** so phiên bản "a.b.c" */
export function cmp(a, b) {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
}
export const enough = (v) => !!v && cmp(v, MIN) >= 0;

/** phiên bản thấp nhất của msvcp140/vcruntime140 trong System32 (null = thiếu file) */
export function systemVersion() {
  if (!IS_WIN) return null;
  const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  const files = ['msvcp140.dll', 'msvcp140_1.dll', 'vcruntime140.dll', 'vcruntime140_1.dll'].map((f) => path.join(sys, f));
  if (files.some((f) => !fs.existsSync(f))) return null;
  const r = ps(`${files.map(psq).join(',')} | ForEach-Object { $v=[Diagnostics.FileVersionInfo]::GetVersionInfo($_); '{0}.{1}.{2}' -f $v.FileMajorPart,$v.FileMinorPart,$v.FileBuildPart }`);
  const vs = String(r.stdout ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => /^\d+\.\d+\.\d+$/.test(s));
  if (vs.length !== files.length) return null;
  return vs.sort(cmp)[0];
}

/** file có chữ ký số hợp lệ của Microsoft không */
export function signedByMicrosoft(file) {
  const r = ps(`$s = Get-AuthenticodeSignature -LiteralPath ${psq(file)}; if ($s.Status -eq 'Valid' -and $s.SignerCertificate.Subject -match 'O=Microsoft Corporation') { 'OK' } else { $s.Status }`);
  return String(r.stdout ?? '').trim() === 'OK';
}

export const bundled = () => { const f = path.join(ROOT, 'runtime', 'vc_redist.x64.exe'); return fs.existsSync(f) ? f : null; };

async function download(log) {
  const dest = path.join(os.tmpdir(), `tw-vc_redist.x64-${process.pid}.exe`);
  log(`Tải bộ cài Visual C++ từ Microsoft (khoảng 25 MB)…`);
  const res = await fetch(DOWNLOAD, { redirect: 'follow' });
  if (!res.ok) throw new Error(`tải lỗi HTTP ${res.status}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return dest;
}

/** cài/cập nhật Visual C++ Redistributable x64 (hỏi quyền quản trị). Trả { ok, note } */
export async function install({ log = () => {} } = {}) {
  if (!IS_WIN) return { ok: false, note: 'chỉ dùng trên Windows' };
  let exe = bundled();
  let temp = null;
  try {
    if (!exe) exe = temp = await download(log);
    if (!signedByMicrosoft(exe)) return { ok: false, note: 'file cài không có chữ ký số hợp lệ của Microsoft — bỏ qua' };
    log('Cài thư viện Microsoft Visual C++ (Windows sẽ hỏi quyền quản trị, bấm Có)…');
    const r = ps(`try { $p = Start-Process -FilePath ${psq(exe)} -ArgumentList '/install','/quiet','/norestart' -Verb RunAs -Wait -PassThru; exit $p.ExitCode } catch { exit 1223 }`);
    const code = r.status ?? 1;
    if (OK_CODES.has(code)) return { ok: true, note: OK_CODES.get(code) };
    return { ok: false, note: code === 1223 || code === 1602 ? 'chưa được cấp quyền quản trị' : `bộ cài báo mã ${code}` };
  } catch (e) {
    return { ok: false, note: e.message };
  } finally {
    if (temp) fs.rmSync(temp, { force: true });
  }
}
