// Tự cập nhật ứng dụng từ GitHub Release (chỉ bản cài bằng bộ cài trên Windows; máy có .git cập nhật bằng git pull).
// Mỗi release (tools/windows/build-installer.mjs dựng) có thêm:
//   update.json                         { format, version, vieneuTag, lockHash, minFrom, app:{name,size,sha256}, modules:{…} }
//   TWFilmAgent-app-<bản>.tar.gz          mã nguồn + giao diện đã build + .app-files.txt (vài MB)
//   TWFilmAgent-modules-<lock>.tar.gz     node_modules (chỉ tải khi package-lock đổi)
// check(): đọc các release CỦA KÊNH đang dùng (tools/channel.mjs: bản chính thức = release thường, bản Beta = pre-release -rc.N),
//   lấy bản mới nhất + ghi chú của mọi bản mới hơn bản đang dùng (6 giờ một lần + khi người dùng bấm "Kiểm tra"). Không tự tải.
//   Kênh nào chỉ cập nhật trong kênh đó: bản chính thức không thấy bản Beta và ngược lại.
// apply(): (việc trong hàng đợi) tải gói, kiểm SHA-256, giải nén vào <ứng dụng>/.cap-nhat/<bản>/, ghi plan.json,
//   mở tools/apply-update.mjs ngoài cây tiến trình của máy chủ rồi tắt máy chủ; script đó thay file, mở lại, lỗi thì trả bản cũ.
// Không đụng data/, output/, hf-cache/, VieNeu-TTS/, bin/ (phim, model). VieNeu/Node đổi bản → cần bộ cài đầy đủ.
// Thử không cần GitHub: PHIM_UPDATE_FEED=<thư mục có update.json + các gói + notes.md>.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline as pipe } from 'node:stream/promises';
import { ROOT, IS_WIN, TAR } from './platform.mjs';
import { CONF_DIR, PORT, readConf } from './config.mjs';
import { VIENEU_TAG } from './vieneu-setup.mjs';
import { CHANNEL, ID, APP_NAME, REG_KEY, VERSION, isPrerelease } from './channel.mjs';
import * as jobs from './jobs.mjs';

export const REPO = process.env.PHIM_UPDATE_REPO || 'tuannhh/phim-HDSD-tw';
const FEED = process.env.PHIM_UPDATE_FEED || '';
export const WORK = path.join(ROOT, '.cap-nhat');
const RESULT = path.join(CONF_DIR, 'cap-nhat.json');
const TASK = ID.task; // tên tác vụ, khoá gỡ cài đặt, tệp tự mở: theo kênh (tools/channel.mjs) — tools/autostart.mjs
const STARTUP_VBS = IS_WIN ? path.join(process.env.APPDATA ?? '', `Microsoft/Windows/Start Menu/Programs/Startup/${ID.startup}.vbs`) : '';
const MAX_CHANGES = 10; // số bản tối đa hiện trong "có gì mới so với bản đang dùng"
const UA = { 'user-agent': 'phim-hdsd-tw-updater', accept: 'application/vnd.github+json' };

export const currentVersion = () => VERSION;
export { CHANNEL };

/** so phiên bản kiểu semver: >0 nếu a mới hơn b. 1.3.0-rc.2 > 1.3.0-rc.1, 1.3.0 > 1.3.0-rc.9, 1.3.10 > 1.3.9 */
export function cmp(a, b) {
  const parse = (v) => {
    const [core, ...pre] = String(v ?? '').trim().replace(/^v/i, '').split('-');
    return { n: core.split('.').slice(0, 3).map((x) => parseInt(x, 10) || 0), pre: pre.length ? pre.join('-').split('.') : [] };
  };
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if ((x.n[i] ?? 0) !== (y.n[i] ?? 0)) return (x.n[i] ?? 0) - (y.n[i] ?? 0);
  if (!x.pre.length || !y.pre.length) return (x.pre.length ? -1 : 0) + (y.pre.length ? 1 : 0); // bản không hậu tố mới hơn bản -rc
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    const [np, nq] = [/^\d+$/.test(p), /^\d+$/.test(q)];
    if (np && nq && +p !== +q) return +p - +q;
    if (np !== nq) return np ? -1 : 1;
    if (!np && p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

/** release này thuộc kênh nào: pre-release có số bản -rc.N = beta; release thường không hậu tố = stable; còn lại bỏ qua */
export function channelOf(rel) {
  if (!rel || rel.draft) return '';
  const v = String(rel.tag_name ?? '').replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+(-rc\.\d+)?$/.test(v)) return '';
  if (rel.prerelease) return isPrerelease(v) ? 'beta' : '';
  return isPrerelease(v) ? '' : 'stable';
}

/** các release cùng kênh, mới → cũ: [{ version, notes, publishedAt, url, rel }] */
export function pickChannel(list, channel = CHANNEL) {
  return (list ?? []).filter((r) => channelOf(r) === channel)
    .map((r) => ({ version: String(r.tag_name).replace(/^v/i, ''), notes: String(r.body ?? '').slice(0, 8000), publishedAt: r.published_at, url: r.html_url, rel: r }))
    .sort((a, b) => cmp(b.version, a.version));
}

/** ghi chú của các bản mới hơn bản đang dùng (mới → cũ, tối đa MAX_CHANGES): "có gì mới so với bản đang dùng" */
export const changesSince = (rels, current) => rels.filter((r) => cmp(r.version, current) > 0).slice(0, MAX_CHANGES).map(({ version, notes, publishedAt, url }) => ({ version, notes, publishedAt, url }));

/** dấu của package-lock (bỏ khác biệt xuống dòng CRLF/LF) — đổi thì phải thay node_modules */
export function lockHash(file = path.join(ROOT, 'package-lock.json')) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex'); } catch { return ''; }
}

export const sha256 = (file) => new Promise((ok, no) => {
  const h = crypto.createHash('sha256');
  fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no);
});

/** cách chạy bản này: git (máy phát triển) | release (bản cài) | unsupported */
export function mode() {
  if (fs.existsSync(path.join(ROOT, '.git'))) return 'git';
  if (!IS_WIN && !FEED) return 'unsupported';
  return 'release';
}

const SAFE_NAME = /^[\w.-]{1,120}$/;
function checkManifest(u) {
  if (!u || u.format !== 1 || !u.version || !u.app?.name || !SAFE_NAME.test(u.app.name) || !/^[0-9a-f]{64}$/.test(u.app.sha256 ?? '') || !(u.app.size > 0)) throw new Error('update.json của bản mới không hợp lệ.');
  if (u.modules && (!SAFE_NAME.test(u.modules.name ?? '') || !/^[0-9a-f]{64}$/.test(u.modules.sha256 ?? '') || !(u.modules.size > 0))) throw new Error('update.json: mục modules không hợp lệ.');
  if ((u.channel || 'stable') !== CHANNEL) throw new Error(`Gói cập nhật là của kênh ${u.channel || 'stable'}, máy này đang dùng kênh ${CHANNEL}.`);
  return u;
}

/** bản mới nhất CỦA KÊNH: { version, notes, changes, publishedAt, url, manifest, assets:{name→url}, installer } */
async function latest(current) {
  if (FEED) {
    // thư mục thử: update.json + gói + notes.md; releases.json (tuỳ chọn) = [{ version, notes, publishedAt }] cho mục "có gì mới"
    const u = checkManifest(JSON.parse(fs.readFileSync(path.join(FEED, 'update.json'), 'utf8')));
    let notes = '';
    try { notes = fs.readFileSync(path.join(FEED, 'notes.md'), 'utf8'); } catch { /* không có ghi chú */ }
    let hist;
    try { hist = JSON.parse(fs.readFileSync(path.join(FEED, 'releases.json'), 'utf8')); } catch { hist = [{ version: u.version, notes }]; }
    const files = Object.fromEntries(fs.readdirSync(FEED).map((n) => [n, path.join(FEED, n)]));
    const at = fs.statSync(path.join(FEED, 'update.json')).mtime.toISOString();
    const rels = hist.map((h) => ({ version: h.version, notes: h.notes ?? '', publishedAt: h.publishedAt ?? at, url: FEED })).sort((x, y) => cmp(y.version, x.version));
    return { version: u.version, notes, changes: changesSince(rels, current), publishedAt: at, url: FEED, manifest: u, assets: files, installer: null };
  }
  // danh sách release (gồm cả pre-release) rồi lọc theo kênh — releases/latest không bao giờ trả pre-release
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=50`, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (r.status === 403 || r.status === 429) throw new Error('GitHub tạm chặn vì hỏi quá nhiều lần — thử lại sau ít phút.');
  if (!r.ok) throw new Error(`GitHub trả lỗi HTTP ${r.status}.`);
  const rels = pickChannel(await r.json());
  if (!rels.length) throw new Error(CHANNEL === 'beta' ? 'Chưa có bản Beta nào trên GitHub.' : 'Chưa có bản phát hành nào trên GitHub.');
  const top = rels[0], rel = top.rel;
  const assets = Object.fromEntries((rel.assets ?? []).map((x) => [x.name, x.browser_download_url]));
  const setupRe = CHANNEL === 'beta' ? /^TWFilmAgent-Beta-Setup-.*\.exe$/i : /^(TWFilmAgent|PhimHDSD-TW)-Setup-.*\.exe$/i;
  const installer = (rel.assets ?? []).find((x) => setupRe.test(x.name));
  const base = { version: top.version, notes: top.notes, changes: changesSince(rels, current), publishedAt: top.publishedAt, url: top.url, assets, installer: installer ? { url: installer.browser_download_url, size: installer.size } : null };
  if (!assets['update.json']) return { ...base, manifest: null };
  const m = await fetch(assets['update.json'], { headers: { 'user-agent': UA['user-agent'] }, signal: AbortSignal.timeout(15000) });
  if (!m.ok) throw new Error(`Không tải được update.json (HTTP ${m.status}).`);
  return { ...base, manifest: checkManifest(await m.json()) };
}

let state = null;  // kết quả lần hỏi gần nhất
let inflight = null;

/** hỏi bản mới nhất. Lỗi mạng không ném ra: trả { error }. fresh=false dùng kết quả trong 10 phút gần nhất. */
export async function check({ fresh = false } = {}) {
  if (!fresh && state && Date.now() - Date.parse(state.checkedAt) < 10 * 60e3) return status();
  if (inflight) return inflight;
  inflight = (async () => {
    const current = currentVersion();
    const s = { current, channel: CHANNEL, appName: APP_NAME, mode: mode(), checkedAt: new Date().toISOString(), error: '' };
    try {
      const l = await latest(current);
      Object.assign(s, { latest: l.version, notes: l.notes, changes: l.changes, publishedAt: l.publishedAt, url: l.url, installer: l.installer, available: cmp(l.version, current) > 0 });
      const u = l.manifest;
      if (!u) {
        s.canApply = false;
        s.reason = 'Bản phát hành này chưa có gói cập nhật — tải bộ cài để cài đè.';
      } else {
        const needModules = !!u.modules && u.lockHash !== lockHash();
        const needInstaller = (u.vieneuTag && u.vieneuTag !== VIENEU_TAG) || (u.minFrom && cmp(current, u.minFrom) < 0);
        Object.assign(s, { needModules, needInstaller: !!needInstaller, size: u.app.size + (needModules ? u.modules.size : 0) });
        for (const a of [u.app, needModules && u.modules].filter(Boolean)) if (!l.assets[a.name]) { s.needInstaller = true; s.reason = `Bản phát hành thiếu gói ${a.name}.`; }
        s.canApply = s.mode === 'release' && !s.needInstaller;
        if (needInstaller) s.reason = u.vieneuTag !== VIENEU_TAG ? `Bản ${u.version} đổi bộ đọc giọng (VieNeu ${u.vieneuTag}) — cần cài bằng bộ cài đầy đủ.` : `Từ bản ${current} cần cài bằng bộ cài đầy đủ.`;
        s._manifest = u; s._assets = l.assets;
      }
      if (s.mode === 'git') s.reason = 'Ứng dụng đang chạy từ mã nguồn (git) — cập nhật bằng git pull.';
      if (s.mode === 'unsupported') s.reason = 'Tự cập nhật chỉ dùng cho bản cài trên Windows.';
    } catch (e) {
      s.error = String(e.message ?? e);
      if (state?.latest) Object.assign(s, { latest: state.latest, notes: state.notes, changes: state.changes, publishedAt: state.publishedAt, url: state.url, installer: state.installer, available: cmp(state.latest, current) > 0, canApply: false });
    }
    state = s;
    return status();
  })().finally(() => { inflight = null; });
  return inflight;
}

/** trạng thái cho trang web (không có dữ liệu nội bộ) */
export function status() {
  const { _manifest, _assets, ...s } = state ?? { current: currentVersion(), channel: CHANNEL, appName: APP_NAME, mode: mode() };
  return { ...s, last: readConf('cap-nhat.json', null) };
}

async function download(src, file, { size, sha, log, signal, label }) {
  if (fs.existsSync(file) && fs.statSync(file).size === size && (await sha256(file)) === sha) { log(`  ${label}: đã tải ở lần trước, dùng lại`); return; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.part`;
  if (FEED) fs.copyFileSync(src, part);
  else {
    const r = await fetch(src, { headers: { 'user-agent': UA['user-agent'] }, redirect: 'follow', signal });
    if (!r.ok) throw new Error(`Tải ${label} lỗi HTTP ${r.status}.`);
    let got = 0, mark = 0;
    const body = Readable.fromWeb(r.body);
    body.on('data', (d) => {
      got += d.length;
      const pct = Math.floor((got / size) * 100);
      if (pct >= mark + 10) { mark = pct - (pct % 10); log(`  ${label}: ${mark}% (${(got / 2 ** 20).toFixed(1)}/${(size / 2 ** 20).toFixed(1)} MB)`); }
    });
    await pipe(body, fs.createWriteStream(part), { signal });
  }
  const real = fs.statSync(part).size;
  if (real !== size) throw new Error(`${label} tải về thiếu (${real}/${size} byte) — thử lại.`);
  if ((await sha256(part)) !== sha) throw new Error(`${label} tải về không khớp mã kiểm tra SHA-256 — thử lại.`);
  fs.renameSync(part, file);
}

function extract(archive, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const r = spawnSync(TAR, ['-xzf', archive, '-C', dir], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`Giải nén ${path.basename(archive)} lỗi: ${(r.stderr || r.error?.message || '').slice(0, 300)}`);
}

const ENV_KEYS = ['PORT', 'PHIM_CONFIG_DIR', 'PHIM_DATA_DIR', 'PHIM_OUTPUT_DIR', 'PHIM_CLAUDE_BIN', 'VIENEU_DIR', 'HF_HOME', 'PATH', 'Path', 'PHIM_UPDATE_FEED', 'PHIM_UPDATE_REPO', 'PHIM_AUTOSTART', 'PHIM_BOOT', 'PHIM_CHANNEL'];

/** cách mở lại máy chủ sau khi thay file — giống cách nó đang chạy */
export function restartPlan(env = process.env) {
  if (env.PHIM_BOOT === '1') return { mode: 'task', task: TASK };
  if (env.PHIM_AUTOSTART === '1' && STARTUP_VBS && fs.existsSync(STARTUP_VBS)) return { mode: 'vbs', vbs: STARTUP_VBS };
  return { mode: 'spawn' };
}

/** mở script thay file NGOÀI cây tiến trình của máy chủ (Task Scheduler tắt cả cây khi tác vụ dừng) */
function launch(node, script, plan, cwd) {
  if (IS_WIN) {
    const cmd = `"${node}" "${script}" "${plan}"`;
    const ps = "$si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0}; $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$env:PHIM_UPD_CMD; CurrentDirectory=$env:PHIM_UPD_CWD; ProcessStartupInformation=$si}; [string]$r.ReturnValue + '|' + [string]$r.ProcessId";
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PHIM_UPD_CMD: cmd, PHIM_UPD_CWD: cwd }, timeout: 30000 });
    const [code, pid] = String(r.stdout ?? '').trim().split('|');
    if (code === '0' && +pid > 0) return `WMI pid ${pid}`;
  }
  const ch = spawn(node, [script, plan], { cwd, detached: true, stdio: 'ignore', windowsHide: true });
  ch.unref();
  return `pid ${ch.pid}`;
}

/** tải + chuẩn bị bản mới rồi tắt máy chủ để script ngoài thay file. Chạy trong hàng đợi việc (kind 'update'). */
export async function apply({ log = console.log, signal, step = () => {} } = {}) {
  step('Kiểm tra bản mới');
  const s = await check({ fresh: true });
  if (s.error) throw new Error(`Không kiểm tra được bản mới: ${s.error}`);
  if (!s.available) throw new Error(`Đang dùng bản mới nhất (${s.current}).`);
  if (!s.canApply) throw new Error(s.reason || 'Bản này không cập nhật tự động được — tải bộ cài để cài đè.');
  const u = state._manifest, assets = state._assets;
  const need = u.app.size + (s.needModules ? u.modules.size * 4 : 0) + u.app.size * 4;
  try {
    const st = fs.statfsSync(ROOT);
    if (st.bavail * st.bsize < need + 200 * 2 ** 20) throw new Error(`Ổ đĩa chứa ứng dụng không đủ chỗ: cần khoảng ${Math.ceil(need / 2 ** 20) + 200} MB trống.`);
  } catch (e) { if (!e.code) throw e; }
  jobs.lock('Ứng dụng đang cập nhật — đợi ứng dụng khởi động lại rồi làm tiếp.');
  try {
    // dọn lần cập nhật dở dang trước (giữ gói đã tải đúng để dùng lại)
    fs.mkdirSync(WORK, { recursive: true });
    // server.log đang được chính máy chủ này ghi (lần cập nhật trước mở nó) — Windows không cho xoá
    for (const n of fs.readdirSync(WORK)) if (!['tai', 'apply.log', 'server.log'].includes(n)) { try { fs.rmSync(path.join(WORK, n), { recursive: true, force: true }); } catch (e) { log(`  chưa dọn được ${n}: ${e.code ?? e.message}`); } }
    const dl = path.join(WORK, 'tai');
    step(`Tải bản ${u.version}`);
    log(`Bản ${s.current} → ${u.version}: tải ${(s.size / 2 ** 20).toFixed(1)} MB${s.needModules ? ' (gồm thư viện npm vì bản mới đổi thư viện)' : ''}`);
    const appZip = path.join(dl, u.app.name);
    await download(assets[u.app.name], appZip, { size: u.app.size, sha: u.app.sha256, log, signal, label: 'Gói ứng dụng' });
    let modZip = null;
    if (s.needModules) {
      modZip = path.join(dl, u.modules.name);
      await download(assets[u.modules.name], modZip, { size: u.modules.size, sha: u.modules.sha256, log, signal, label: 'Gói thư viện npm' });
    }
    if (signal?.aborted) throw Object.assign(new Error('Đã dừng.'), { aborted: true });
    step('Giải nén và kiểm tra');
    const stage = path.join(WORK, u.version);
    extract(appZip, stage);
    const pkg = JSON.parse(fs.readFileSync(path.join(stage, 'package.json'), 'utf8'));
    if (pkg.version !== u.version) throw new Error(`Gói ứng dụng là bản ${pkg.version}, không phải ${u.version}.`);
    if (!fs.existsSync(path.join(stage, '.app-files.txt')) || !fs.existsSync(path.join(stage, 'tools', 'web', 'app-server.mjs')) || !fs.existsSync(path.join(stage, 'web', 'dist', 'index.html'))) throw new Error('Gói ứng dụng thiếu file chính.');
    let modules = null;
    if (modZip) {
      modules = path.join(WORK, `modules-${u.version}`);
      extract(modZip, modules);
      if (!fs.existsSync(path.join(modules, 'node_modules', 'remotion', 'package.json'))) throw new Error('Gói thư viện npm thiếu Remotion.');
    }
    log(`  gói hợp lệ: ${fs.readFileSync(path.join(stage, '.app-files.txt'), 'utf8').split(/\r?\n/).filter(Boolean).length} file`);
    if (jobs.snapshot().queue.length) throw new Error('Có việc đang chờ trong hàng — đợi chạy xong rồi cập nhật.');
    step('Khởi động lại để thay file');
    const env = Object.fromEntries(ENV_KEYS.filter((k) => process.env[k] != null).map((k) => [k, process.env[k]]));
    const plan = {
      root: ROOT, from: s.current, to: u.version, stage, modules, port: PORT, pid: process.pid,
      restart: restartPlan(), node: process.execPath, env, resultFile: RESULT, regKey: REG_KEY, appName: APP_NAME,
      serverLog: path.join(WORK, 'server.log'), cleanup: [dl],
    };
    const planFile = path.join(WORK, 'plan.json');
    fs.writeFileSync(planFile, JSON.stringify(plan, null, 1));
    const script = path.join(WORK, 'apply.mjs');
    fs.copyFileSync(path.join(ROOT, 'tools', 'apply-update.mjs'), script);
    fs.rmSync(RESULT, { force: true });
    log(`  mở trình thay file (${launch(process.execPath, script, planFile, WORK)}), cách mở lại: ${plan.restart.mode}`);
    log('Máy chủ tắt trong giây lát rồi tự mở lại bản mới (khoảng 10–30 giây).');
    setTimeout(() => process.exit(0), 1500); // sau khi việc ghi "xong" vào lịch sử
    return { restarting: true, from: s.current, to: u.version };
  } catch (e) {
    jobs.lock('');
    throw e;
  }
}
