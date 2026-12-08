#!/usr/bin/env node
// Thay file khi cập nhật ứng dụng — chạy RIÊNG, sau khi máy chủ đã tắt (máy chủ không tự thay file của chính mình):
//   node apply-update.mjs <plan.json>
// tools/updater.mjs tải + kiểm tra bản mới, giải nén vào <ứng dụng>/.cap-nhat/<bản>/, ghi plan.json, chép file này ra
// .cap-nhat/apply.mjs, mở nó ngoài cây tiến trình của máy chủ rồi tắt máy chủ. Script này:
//   1. chờ máy chủ cũ tắt hẳn (nhả cổng);
//   2. chuyển file cũ (theo danh sách .app-files.txt cũ + mới) vào .cap-nhat/backup-<bản cũ>, đưa file mới vào chỗ;
//      thư viện npm (node_modules) chỉ thay khi bản mới có package-lock khác;
//   3. mở lại máy chủ đúng cách đã chạy (tác vụ "chạy khi bật máy", file .vbs khi đăng nhập, hoặc chạy ẩn);
//   4. hỏi /api/health tới khi bản mới trả lời (tối đa 2 phút). Không lên → trả lại file cũ, mở lại bản cũ.
// KHÔNG bao giờ đụng data/, output/, hf-cache/, VieNeu-TTS/, bin/ (phim, model, công cụ kèm bộ cài).
// Không import file nào của ứng dụng: file của ứng dụng đang bị thay trong lúc script chạy.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LIST = '.app-files.txt';
const PROTECTED = /^(data|output|hf-cache|VieNeu-TTS|bin|node_modules|\.cap-nhat|\.git|dist-installer)(\/|$)/i;
const REPLACE_DIRS = ['web/dist'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** danh sách file của một bản (mỗi dòng một đường dẫn tương đối, dấu /). Dòng lạ (tuyệt đối, "..", thư mục được bảo vệ) bị loại. */
export function readList(file) {
  let txt = '';
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return []; }
  return [...new Set(txt.split(/\r?\n/).map((l) => l.trim().replace(/\\/g, '/')).filter((l) => l && !l.startsWith('/') && !/^[a-z]:/i.test(l) && !l.split('/').includes('..') && !PROTECTED.test(l)))];
}

// đổi tên có thử lại: phần mềm diệt virus / Explorer có thể đang giữ file vài trăm mili giây
function move(a, b) {
  fs.mkdirSync(path.dirname(b), { recursive: true });
  for (let i = 0; ; i++) {
    try { fs.renameSync(a, b); return; } catch (e) {
      if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},250)']);
    }
  }
}
const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };

/** thay file: trả hàm rollback(). stage = thư mục bản mới đã giải nén; modules = thư mục chứa node_modules mới (hoặc null) */
export function swap({ root, stage, modules = null, backup }) {
  const next = readList(path.join(stage, LIST));
  if (!next.length || !next.includes('package.json')) throw new Error('Gói cập nhật thiếu danh sách file hoặc package.json.');
  for (const rel of next) if (!exists(path.join(stage, rel))) throw new Error(`Gói cập nhật thiếu file ${rel}.`);
  const prev = readList(path.join(root, LIST));
  const moved = [], placed = [], dirs = [];
  let modMoved = false, modPlaced = false;
  const rollback = () => {
    for (const rel of placed.reverse()) { try { fs.rmSync(path.join(root, rel), { force: true }); } catch { /* bỏ qua */ } }
    for (const d of dirs.reverse()) { fs.rmSync(path.join(root, d), { recursive: true, force: true }); move(path.join(backup, d), path.join(root, d)); }
    if (modPlaced) { try { move(path.join(root, 'node_modules'), path.join(modules, 'node_modules')); } catch { /* bỏ qua */ } }
    if (modMoved) move(path.join(backup, 'node_modules'), path.join(root, 'node_modules'));
    for (const rel of moved.reverse()) move(path.join(backup, rel), path.join(root, rel));
  };
  try {
    // giao diện đã build: tên file đổi theo mỗi bản → thay cả thư mục (bản cài cũ chưa có danh sách file)
    for (const d of REPLACE_DIRS) {
      if (exists(path.join(root, d))) { move(path.join(root, d), path.join(backup, d)); dirs.push(d); }
    }
    for (const rel of new Set([...prev, ...next])) {
      const f = path.join(root, rel);
      if (exists(f) && fs.lstatSync(f).isFile()) { move(f, path.join(backup, rel)); moved.push(rel); }
    }
    for (const rel of next) { move(path.join(stage, rel), path.join(root, rel)); placed.push(rel); }
    if (modules) {
      if (!exists(path.join(modules, 'node_modules'))) throw new Error('Gói thư viện thiếu thư mục node_modules.');
      if (exists(path.join(root, 'node_modules'))) { move(path.join(root, 'node_modules'), path.join(backup, 'node_modules')); modMoved = true; }
      move(path.join(modules, 'node_modules'), path.join(root, 'node_modules')); modPlaced = true;
    }
  } catch (e) { rollback(); throw e; }
  return { rollback, moved: moved.length, placed: placed.length, modules: modPlaced };
}

const portBusy = (port) => new Promise((ok) => {
  const s = net.connect({ host: '127.0.0.1', port });
  s.once('connect', () => { s.destroy(); ok(true); });
  s.once('error', () => ok(false));
  s.setTimeout(1500, () => { s.destroy(); ok(false); });
});
const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
async function waitStopped({ port, pid }, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (!(pid && pidAlive(pid)) && !(await portBusy(port))) return true;
    await sleep(500);
  }
  return false;
}
async function health(port, want, ms = 120000, dead = () => false) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (dead()) return null; // máy chủ vừa mở đã thoát (lỗi khi nạp) — khỏi chờ đủ 2 phút
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(3000) });
      const j = await r.json();
      if (j.ok && (!want || j.version === want)) return j;
    } catch { /* chưa lên */ }
    await sleep(1500);
  }
  return null;
}

// Windows: mở máy chủ với cửa sổ lệnh ẨN giống start.cmd (Start-Process -WindowStyle Hidden, qua cmd /c … >> nhật ký).
// KHÔNG dùng spawn detached: khi đó node.exe không có cửa sổ lệnh nào, nên mỗi chương trình console mà Remotion mở
// (remotion.exe, ffmpeg — không đặt windowsHide) bật một cửa sổ đen riêng trong lúc dựng phim (bẫy #44).
function startHiddenWin(plan, env, logPath, log) {
  const node = plan.node ?? process.execPath;
  const script = path.join(plan.root, 'tools', 'web', 'app-server.mjs');
  const args = `/d /s /c ""${node}" "${script}" >> "${logPath}" 2>&1"`;
  const ps = '$p = Start-Process -FilePath $env:ComSpec -ArgumentList $env:PHIM_SRV_ARGS -WorkingDirectory $env:PHIM_SRV_CWD -WindowStyle Hidden -PassThru; [string]$p.Id';
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, env: { ...env, PHIM_SRV_ARGS: args, PHIM_SRV_CWD: plan.root }, timeout: 30000 });
  const pid = +String(r.stdout ?? '').trim();
  if (!(pid > 0)) { log(`  không mở ẩn qua PowerShell được (${String(r.stderr || r.error?.message || r.status).trim().slice(0, 200)}) → chạy thẳng`); return null; }
  log(`  chạy máy chủ ẩn qua cmd (pid ${pid})`);
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  return { pid, dead: () => !alive() };
}

/** mở lại máy chủ đúng cách nó đã chạy trước khi cập nhật */
export function start(plan, log) {
  const env = { ...process.env, ...plan.env };
  const r = plan.restart ?? {};
  if (r.mode === 'task') {
    const x = spawnSync('schtasks.exe', ['/run', '/tn', r.task], { encoding: 'utf8', windowsHide: true, env });
    log(`  schtasks /run "${r.task}": ${x.status === 0 ? 'ok' : (x.stderr || x.stdout || x.status)}`);
    if (x.status === 0) return null;
  }
  if (r.mode === 'vbs' && r.vbs && exists(r.vbs)) {
    spawn('wscript.exe', [r.vbs], { env, detached: true, stdio: 'ignore', windowsHide: true }).unref();
    log(`  chạy ${r.vbs}`);
    return null;
  }
  const logPath = plan.serverLog ?? path.join(plan.root, '.cap-nhat', 'server.log');
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  if (process.platform === 'win32') { const h = startHiddenWin(plan, env, logPath, log); if (h) return h; }
  const out = fs.openSync(logPath, 'a');
  const ch = spawn(plan.node ?? process.execPath, [path.join(plan.root, 'tools', 'web', 'app-server.mjs')], { cwd: plan.root, env, detached: true, stdio: ['ignore', out, out], windowsHide: true });
  let exited = null;
  ch.on('exit', (code) => { exited = code ?? -1; log(`  máy chủ (pid ${ch.pid}) thoát, mã ${exited}`); });
  ch.unref();
  log(`  chạy máy chủ ẩn (pid ${ch.pid})`);
  return { pid: ch.pid, dead: () => exited !== null };
}
function stopStarted(plan, pid) {
  if (plan.restart?.mode === 'task') spawnSync('schtasks.exe', ['/end', '/tn', plan.restart.task], { windowsHide: true });
  if (pid) { try { process.kill(pid); } catch { /* đã tắt */ } }
  // máy chủ mở qua .vbs: tìm theo cổng
  if (process.platform === 'win32') spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Get-NetTCPConnection -LocalPort ${+plan.port} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }`], { windowsHide: true });
}

function registry(plan, log) {
  if (process.platform !== 'win32' || !plan.regKey) return;
  for (const hive of ['HKCU', 'HKLM']) {
    const key = `${hive}\\${plan.regKey}`;
    const q = spawnSync('reg.exe', ['query', key, '/v', 'InstallLocation'], { encoding: 'utf8', windowsHide: true });
    const loc = /InstallLocation\s+REG_\w+\s+(.+)/i.exec(q.stdout ?? '')?.[1]?.trim();
    const norm = (p) => path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
    if (q.status !== 0 || !loc || norm(loc) !== norm(plan.root)) continue; // bộ cài khác thư mục (hoặc bản thử) — không ghi
    spawnSync('reg.exe', ['add', key, '/v', 'DisplayVersion', '/d', plan.to, '/f'], { windowsHide: true });
    spawnSync('reg.exe', ['add', key, '/v', 'DisplayName', '/d', `${plan.appName || 'TW Film Agent'} ${plan.to}`, '/f'], { windowsHide: true });
    log(`  ghi phiên bản ${plan.to} vào ${hive} (Cài đặt › Ứng dụng)`);
  }
}

export async function main(planFile) {
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const dir = path.dirname(planFile);
  const logFile = path.join(dir, 'apply.log');
  const log = (m) => { try { fs.appendFileSync(logFile, `${new Date().toLocaleString('vi-VN')} ${m}\n`); } catch { /* bỏ qua */ } };
  const result = (r) => { try { fs.mkdirSync(path.dirname(plan.resultFile), { recursive: true }); fs.writeFileSync(plan.resultFile, JSON.stringify({ ...r, from: plan.from, to: plan.to, at: new Date().toISOString(), log: logFile }, null, 1)); } catch { /* bỏ qua */ } };
  log(`— Cập nhật ${plan.from} → ${plan.to} (${plan.root})`);
  if (!(await waitStopped(plan))) { log('Máy chủ cũ không tắt sau 60 giây — huỷ cập nhật.'); result({ ok: false, error: 'Máy chủ cũ không tắt được — chưa cập nhật. Thử lại sau.' }); start(plan, log); return 1; }
  const backup = path.join(plan.root, '.cap-nhat', `backup-${plan.from}`);
  fs.rmSync(backup, { recursive: true, force: true });
  let done;
  try {
    done = swap({ root: plan.root, stage: plan.stage, modules: plan.modules, backup });
    log(`  đã thay ${done.placed} file${done.modules ? ' + thư viện npm' : ''} (cất ${done.moved} file cũ ở ${backup})`);
  } catch (e) {
    log(`  thay file lỗi: ${e.stack ?? e.message} — giữ nguyên bản cũ`);
    result({ ok: false, error: `Không thay được file (${e.message}) — vẫn dùng bản ${plan.from}.` });
    start(plan, log);
    return 1;
  }
  let run = start(plan, log);
  // tác vụ chạy khi bật máy / .vbs: không theo dõi được tiến trình → chờ tối đa 2 phút
  if (await health(plan.port, plan.to, 120000, run?.dead)) {
    log(`✓ Bản ${plan.to} đã chạy.`);
    registry(plan, log);
    result({ ok: true });
    for (const d of [backup, plan.stage, plan.modules, ...(plan.cleanup ?? [])].filter(Boolean)) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* lần sau dọn */ } }
    return 0;
  }
  log(`✗ Bản ${plan.to} không mở được — trả lại bản ${plan.from}.`);
  stopStarted(plan, run?.pid);
  await waitStopped({ port: plan.port, pid: run?.pid }, 30000);
  try { done.rollback(); log('  đã trả lại file cũ'); } catch (e) { log(`  trả lại file cũ lỗi: ${e.message}`); }
  result({ ok: false, error: `Bản ${plan.to} không mở được nên đã trả lại bản ${plan.from}. Chi tiết: ${logFile}` });
  run = start(plan, log);
  log((await health(plan.port, plan.from, 60000, run?.dead)) ? `  bản ${plan.from} đã chạy lại.` : `  ! bản ${plan.from} chưa lên — mở lại ứng dụng bằng biểu tượng TW Film Agent.`);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv[2]).then((c) => process.exit(c), (e) => { console.error(e); process.exit(1); });
}
