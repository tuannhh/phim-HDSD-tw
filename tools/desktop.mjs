// Windows, chế độ "Chạy ngay khi bật máy": máy chủ nằm ở phiên ẩn (session 0, tác vụ S4U) nên cửa sổ do nó mở
// (đăng nhập Claude, Chrome quay, Chrome OneAI, Explorer, hộp hỏi quyền quản trị) người ngồi máy KHÔNG thấy (bẫy #82).
// Cách mở lên màn hình: tạo một tác vụ tạm kiểu "Interactive" (chạy trong phiên đang đăng nhập Windows, không cần
// quyền quản trị), chạy một lần rồi xoá ngay — chương trình đã mở vẫn chạy tiếp.
import { spawn } from 'node:child_process';
import { IS_WIN } from './platform.mjs';
import { ID } from './channel.mjs';

/** máy chủ đang ở phiên ẩn (boot-tw.mjs đặt PHIM_BOOT=1) */
export const hidden = (env = process.env) => IS_WIN && env.PHIM_BOOT === '1';

export const NO_USER = 'Chưa có ai đăng nhập Windows trên máy này nên không mở được cửa sổ lên màn hình. Đăng nhập Windows rồi bấm lại.';

/** một đối số theo quy tắc dòng lệnh Windows (CommandLineToArgvW) */
export function quoteArg(s) {
  const v = String(s);
  if (v && !/[\s"]/.test(v)) return v;
  return `"${v.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}
export const commandLine = (args) => args.map(quoteArg).join(' ');

// Giá trị truyền qua biến môi trường PHIM_W_* (không ghép vào câu lệnh). Đoạn lệnh không dùng ngoặc kép.
const OWN_DESKTOP = `$me = [Security.Principal.WindowsIdentity]::GetCurrent()
$here = @(Get-CimInstance Win32_Process -Filter 'Name=''explorer.exe''' | Where-Object { $_.SessionId -ne 0 -and (Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid).Sid -eq $me.User.Value })`;

const OPEN = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
try {
${OWN_DESKTOP}
if (-not $here) { 'NOUSER'; exit 0 }
$p = @{ Execute = $env:PHIM_W_EXE }
if ($env:PHIM_W_ARGS) { $p.Argument = $env:PHIM_W_ARGS }
if ($env:PHIM_W_CWD) { $p.WorkingDirectory = $env:PHIM_W_CWD }
$a = New-ScheduledTaskAction @p
$u = New-ScheduledTaskPrincipal -UserId $me.Name -LogonType Interactive -RunLevel Limited
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -Priority 4
$n = $env:PHIM_W_NAME
Register-ScheduledTask -TaskName $n -Action $a -Principal $u -Settings $s -Force | Out-Null
try {
  Start-ScheduledTask -TaskName $n
  $ran = $false
  for ($i = 0; $i -lt 50 -and -not $ran; $i++) {
    Start-Sleep -Milliseconds 200
    $ran = (Get-ScheduledTask -TaskName $n).State -eq 'Running' -or (Get-ScheduledTaskInfo -TaskName $n).LastTaskResult -ne 267011
  }
  if ($ran) { 'OK' } else { 'ERR Windows khong chay duoc tac vu' }
} finally { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction SilentlyContinue }
} catch { 'ERR ' + $_.Exception.Message }`;

const HAS_DESKTOP = `${OWN_DESKTOP}
if ($here) { 'YES' }`;

const LISTENER_SESSION = `$c = Get-NetTCPConnection -State Listen -LocalPort ([int]$env:PHIM_W_PORT) -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { (Get-Process -Id $c.OwningProcess).SessionId }`;

/** chạy một đoạn PowerShell ẩn, trả stdout đã cắt khoảng trắng */
function powershell(script, env = {}, timeoutMs = 40000) {
  return new Promise((ok) => {
    const ch = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, ...env }, windowsHide: true });
    let out = '';
    const timer = setTimeout(() => ch.kill(), timeoutMs);
    ch.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    ch.stderr.resume();
    ch.on('error', (e) => { clearTimeout(timer); ok(`ERR ${e.message}`); });
    ch.on('close', () => { clearTimeout(timer); ok(out.trim()); });
  });
}

let seq = 0;
/** mở `exe` (kèm chuỗi đối số đã ghép) lên màn hình người đang đăng nhập.
 *  true = đã mở; false = chưa ai đăng nhập Windows; Windows không cho tạo tác vụ → ném lỗi */
export async function openOnDesktop(exe, args = '', { cwd = '', run = powershell } = {}) {
  const out = await run(OPEN, { PHIM_W_EXE: exe, PHIM_W_ARGS: args, PHIM_W_CWD: cwd, PHIM_W_NAME: `${ID.task} - mo cua so ${process.pid}-${++seq}` });
  if (out === 'OK') return true;
  if (out === 'NOUSER') return false;
  throw Object.assign(new Error(`Không mở được cửa sổ lên màn hình (Windows báo: ${out.replace(/^ERR /, '').slice(0, 200) || 'không trả lời'}).`), {
    status: 409, hint: 'Tắt "Chạy ngay khi bật máy" ở Thiết lập › Tự khởi động, rồi khởi động lại máy.',
  });
}

/** có người (cùng tài khoản) đang đăng nhập Windows không */
export const hasDesktop = async ({ run = powershell } = {}) => (await run(HAS_DESKTOP)) === 'YES';

/** tiến trình đang nghe cổng này có nằm ở phiên ẩn không */
export const listenerHidden = async (port, { run = powershell } = {}) => (await run(LISTENER_SESSION, { PHIM_W_PORT: String(port) })) === '0';
