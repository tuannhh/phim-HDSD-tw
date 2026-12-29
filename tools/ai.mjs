// Claude Code — "bộ não" của ứng dụng (viết kịch bản, lập kế hoạch hình, sửa theo góp ý).
// Ứng dụng BẮT BUỘC máy đã đăng nhập Claude Code: mọi bước AI gọi `claude -p` bằng chính tài khoản đó
// (gói Claude của người dùng, không cần API key riêng). Trạng thái lấy từ `claude auth status --json`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { which, spawnBin, spawnBinSync, IS_WIN, ROOT, pathFirst } from './platform.mjs';
import { run } from './lib.mjs';
import { readConf, writeConf, projectsDir, dataDir } from './config.mjs';
import * as usage from './usage.mjs';
import { jobContext } from './jobs.mjs';
import { hidden, openOnDesktop, NO_USER } from './desktop.mjs';

const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
const verCmp = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

/** Claude Code đi kèm Claude Desktop (tab Code tải về) — 1.2.9. Máy TW cài npm bị chặn mạng (EACCES) nhưng đã có Claude Desktop:
 *  dùng luôn bản đó, không cần cài. Bản Store/MSIX: %LOCALAPPDATA%\Claude-Data\claude_<gói>\claude-code\<bản>\<mã>\claude.exe;
 *  bản cài kiểu cũ: %APPDATA%\Claude\claude-code\<bản>\[<mã>\]claude.exe. Lấy bản mới nhất; Desktop tự cập nhật và xoá bản cũ,
 *  nên mỗi lần đều tìm lại. */
export function desktopClaude(env = process.env) {
  if (!IS_WIN) return null;
  const roots = [];
  if (env.LOCALAPPDATA) for (const x of ls(path.join(env.LOCALAPPDATA, 'Claude-Data'))) roots.push(path.join(env.LOCALAPPDATA, 'Claude-Data', x, 'claude-code'));
  if (env.APPDATA) roots.push(path.join(env.APPDATA, 'Claude', 'claude-code'));
  const found = [];
  for (const r of roots) {
    for (const v of ls(r).filter((x) => /^\d+\.\d+\.\d+$/.test(x))) {
      const vd = path.join(r, v);
      const f = [path.join(vd, 'claude.exe'), ...ls(vd).map((h) => path.join(vd, h, 'claude.exe'))].find(isFile);
      if (f) found.push({ v, f });
    }
  }
  return found.sort((a, b) => verCmp(b.v, a.v))[0]?.f ?? null;
}

/** lệnh claude: biến PHIM_CLAUDE_BIN › PATH (gồm <ứng dụng>/runtime/claude) › bản đi kèm Claude Desktop (đưa thư mục lên đầu PATH để
 *  cửa sổ đăng nhập "claude auth login" và các tiến trình con cùng tìm thấy) */
export const BIN = () => {
  if (process.env.PHIM_CLAUDE_BIN) return process.env.PHIM_CLAUDE_BIN;
  const w = which('claude');
  if (w) return w;
  const d = desktopClaude();
  if (d) pathFirst(path.dirname(d));
  return d;
};

// model + effort theo vai trò (lưu ở settings.json → ai)
export const ROLES = {
  script: { label: 'Viết kịch bản lời thoại', model: 'sonnet', effort: 'medium' },
  plan: { label: 'Lập kế hoạch hình (xem video, đặt camera, thẻ chữ, vùng che)', model: 'opus', effort: 'high' },
  fix: { label: 'Sửa phim theo góp ý', model: 'opus', effort: 'medium' },
  quay: { label: 'Quay màn hình tự động (AI dò đường trên phần mềm)', model: 'sonnet', effort: 'medium' },
  canh: { label: 'Đạo diễn phim Sự kiện, PR (phân cảnh, dựng lớp hình)', model: 'opus', effort: 'high' },
  soat: { label: 'Soát cảnh AI của phim Sự kiện, PR (ảnh, video OneAI tạo)', model: 'sonnet', effort: 'medium' },
  quick: { label: 'Gợi ý nhanh (mô tả Vimeo, tên phim)', model: 'haiku', effort: 'low' },
};
export const MODELS = ['opus', 'sonnet', 'haiku'];
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
export function aiConfig() {
  const s = readConf('settings.json').ai ?? {};
  return Object.fromEntries(Object.entries(ROLES).map(([k, d]) => [k, {
    model: MODELS.includes(s[k]?.model) ? s[k].model : d.model,
    effort: EFFORTS.includes(s[k]?.effort) ? s[k].effort : d.effort,
  }]));
}
export function saveAiConfig(v) {
  const cur = readConf('settings.json');
  const ai = {};
  for (const k of Object.keys(ROLES)) ai[k] = { model: MODELS.includes(v?.[k]?.model) ? v[k].model : ROLES[k].model, effort: EFFORTS.includes(v?.[k]?.effort) ? v[k].effort : ROLES[k].effort };
  writeConf('settings.json', { ...cur, ai });
  return aiConfig();
}

// máy chủ có thể được mở từ trong một phiên Claude (app desktop) → bỏ biến của phiên đó để `claude` dùng đăng nhập của máy
export function childEnv() {
  const env = { ...process.env, FORCE_COLOR: '0' };
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT)
    for (const k of Object.keys(env)) if ((/^CLAUDE/.test(k) && k !== 'CLAUDE_CONFIG_DIR' && k !== 'CLAUDE_CODE_OAUTH_TOKEN') || k === 'ANTHROPIC_BASE_URL') delete env[k];
  return env;
}

// ───────── trạng thái đăng nhập (giữ 20 giây để trang hỏi liên tục không tốn)
let cache = { at: 0, v: null };
export function authStatus({ fresh = false } = {}) {
  if (!fresh && cache.v && Date.now() - cache.at < 20000) return cache.v;
  const bin = BIN();
  let v;
  if (!bin) v = { installed: false, loggedIn: false };
  else {
    const r = spawnBinSync(bin, ['auth', 'status', '--json'], { encoding: 'utf8', timeout: 20000, env: childEnv(), windowsHide: true });
    let j = null;
    try { j = JSON.parse(r.stdout || ''); } catch { /* bản claude cũ không có lệnh auth, hoặc lệnh lỗi */ }
    v = { installed: true, loggedIn: !!j?.loggedIn, email: j?.email ?? '', org: j?.orgName ?? '', plan: j?.subscriptionType ?? '', tier: j?.planTier ?? '', method: j?.authMethod ?? '', expires: j?.loginExpiresAt ?? '' };
    // chưa đăng nhập: claude trả mã lỗi kèm JSON {"loggedIn": false} — không phải lỗi, không hiện gì (trước đây hiện "{").
    // Chỉ báo lỗi khi không đọc được JSON (lệnh hỏng, bản quá cũ…)
    if (!j && r.status !== 0) v.error = (r.stderr || r.stdout || r.error?.message || '').trim().split('\n')[0].slice(0, 200);
  }
  cache = { at: Date.now(), v };
  return v;
}

/** dòng lệnh cmd.exe mở cửa sổ console riêng chạy `cmd`, giữ cửa sổ lại để người dùng đọc kết quả */
const AFTER_LOGIN = 'echo. & echo Xong thi dong cua so nay, quay lai trang TW Film Agent va bam Kiem tra lai.';
export const loginLine = (cmd) => `/d /c start "Dang nhap Claude Code" cmd /k "${cmd} & ${AFTER_LOGIN}"`;
/** đối số cho cmd.exe khi mở cửa sổ đăng nhập từ máy chủ ở phiên ẩn (PATH của phiên người dùng có thể khác → dùng đường dẫn đầy đủ).
 *  cmd /k bỏ đúng cặp ngoặc kép ngoài cùng, giữ ngoặc quanh đường dẫn. */
export const desktopLoginArgs = (bin) => `/d /k "title Dang nhap Claude Code & ${/\.[cm]?js$/i.test(bin) ? `"${process.execPath}" ` : ''}"${bin}" auth login & ${AFTER_LOGIN}"`;

// Mở cửa sổ đăng nhập Claude Code cho người ngồi tại máy (trình duyệt mở trang đăng nhập Anthropic).
// Chạy trong cửa sổ console riêng vì quy trình đăng nhập có thể cần dán mã.
export function openLogin() {
  const bin = BIN();
  if (!bin) throw Object.assign(new Error('Máy chưa cài Claude Code. Bấm "Cài Claude Code" ở trang đăng nhập của ứng dụng.'), { status: 409 });
  cache = { at: 0, v: null };
  if (hidden()) {
    return openOnDesktop(process.env.ComSpec || 'cmd.exe', desktopLoginArgs(bin)).then((ok) => {
      if (!ok) throw Object.assign(new Error(NO_USER), { status: 409 });
      return { opened: true };
    });
  }
  if (IS_WIN) {
    // Tự ghép dòng lệnh (windowsVerbatimArguments): để Node tự thêm ngoặc kép thì tiêu đề "Dang nhap Claude Code" bị bọc
    // thành \"...\" — lệnh start tách sai và chạy chữ "nhap" ("Windows cannot find 'nhap'", bẫy #24)
    const ch = spawn('cmd.exe', [loginLine('claude auth login')], { detached: true, stdio: 'ignore', env: childEnv(), windowsHide: false, windowsVerbatimArguments: true });
    ch.unref();
  } else {
    const ch = spawnBin(bin, ['auth', 'login'], { detached: true, stdio: 'ignore', env: childEnv() });
    ch.unref();
  }
  return { opened: true };
}

// ───────── cài Claude Code ngay trong ứng dụng (khi setup chưa cài được: mất mạng, máy thiếu Node.js/winget ở bản 1.1.1…)
// Dùng npm đi cùng chính Node.js đang chạy máy chủ, cài vào <ứng dụng>/runtime/claude như setup.ps1 — không cần quyền quản trị.
export const CLAUDE_DIR = path.join(ROOT, 'runtime', 'claude');
// Lỗi kết nối của Node → lời giải thích cho TW. EACCES/EPERM khi mở kết nối = Windows (tường lửa, phần mềm diệt virus) không cho
// chương trình này ra Internet — KHÔNG phải lỗi quyền ghi file như npm gợi ý (máy LTTLAM 14/12, có Kaspersky). Node 20+ thử cả
// IPv4/IPv6 nên lỗi là AggregateError, message rỗng ("reason: " trống trong log npm), mã nằm ở errors[].
const NET_CODES = /\b(EACCES|EPERM|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|UNABLE_TO_GET_ISSUER_CERT_LOCALLY|SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|CERT_HAS_EXPIRED)\b/;
export function explainNet(code, host = 'registry.npmjs.org') {
  const exe = process.execPath;
  const desktop = 'Cách khác: cài Claude Desktop (claude.ai/download), mở tab Code một lần rồi bấm "Kiểm tra lại" — ứng dụng tự dùng Claude Code của Claude Desktop.';
  if (/^(EACCES|EPERM)$/.test(code)) return {
    message: `Windows chặn chương trình ${exe} kết nối Internet (lỗi ${code}) — thường do tường lửa hoặc phần mềm diệt virus (Kaspersky…), không phải do mạng hay quyền ghi file.`,
    hint: `Nhờ IT cho phép ${exe} (hoặc cả thư mục ${ROOT}) ra Internet trong tường lửa/phần mềm diệt virus rồi bấm cài lại. ${desktop}`,
  };
  if (/^(ENOTFOUND|EAI_AGAIN)$/.test(code)) return { message: `Không tìm thấy máy chủ ${host} (lỗi ${code}): máy đang mất mạng hoặc DNS lỗi.`, hint: `Kiểm tra mạng rồi bấm cài lại. ${desktop}` };
  if (/CERT/.test(code)) return { message: `Kết nối HTTPS tới ${host} bị chặn kiểm tra (lỗi chứng chỉ ${code}) — thường do proxy công ty hoặc phần mềm diệt virus quét HTTPS.`, hint: `Nhờ IT cho phép ${host} không qua quét HTTPS rồi bấm cài lại. ${desktop}` };
  return { message: `Không kết nối được ${host} (lỗi ${code}): mạng chặn hoặc cần proxy.`, hint: `Kiểm tra mạng/proxy (máy cần vào được ${host}) rồi bấm cài lại. ${desktop}` };
}
/** thử mở kết nối HTTPS bằng chính Node của ứng dụng (cùng chương trình npm dùng). Trả null nếu được, không thì mã lỗi */
export function probe(url, { timeout = 15000 } = {}) {
  return new Promise((ok) => {
    import('node:https').then(({ request }) => {
      const req = request(url, { method: 'HEAD', timeout }, (res) => { res.resume(); ok(null); });
      req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
      req.on('error', (e) => ok(e.code ?? e.errors?.find((x) => x.code)?.code ?? 'ELOI'));
      req.end();
    });
  });
}

/** mã lỗi kết nối trong log npm, hoặc null. npm báo "code EACCES" cho cả lỗi ghi file lẫn lỗi kết nối:
 *  chỉ coi là lỗi mạng khi có dòng FetchError / "request to https://… failed" */
export function npmNetCode(lines) {
  if (!lines.some((l) => /FetchError|request to https?:\S+ failed/.test(l))) return null;
  const m = lines.map((l) => /^npm (?:error|ERR!) code (\w+)/.exec(l)).find(Boolean);
  return m && NET_CODES.test(m[1]) ? m[1] : null;
}

export async function installClaude({ log = console.log, signal } = {}) {
  log('Kiểm tra kết nối tới registry.npmjs.org…');
  const pre = await probe('https://registry.npmjs.org/@anthropic-ai%2fclaude-code');
  if (pre) { const x = explainNet(pre); throw Object.assign(new Error(x.message), { hint: x.hint }); }
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (!fs.existsSync(npmCli)) throw Object.assign(new Error('Không thấy npm đi cùng Node.js của ứng dụng.'), { hint: 'Chạy "TW Film Agent - cài lại thành phần" (setup.cmd) để cài lại Node.js và Claude Code.' });
  log('Đang tải Claude Code (khoảng 200 MB)…');
  const out = [];
  const code = await run(process.execPath, [npmCli, 'install', '-g', '--prefix', CLAUDE_DIR, '--no-fund', '--no-audit', '--allow-scripts=@anthropic-ai/claude-code', '@anthropic-ai/claude-code'], {
    signal, onLine: (l) => { log(l); if (out.length < 400) out.push(l); },
  });
  const netErr = npmNetCode(out);
  const bin = path.join(CLAUDE_DIR, IS_WIN ? 'claude.cmd' : path.join('bin', 'claude'));
  if (code !== 0 && netErr) { const x = explainNet(netErr); throw Object.assign(new Error(`Chưa cài được Claude Code: ${x.message}`), { hint: x.hint }); }
  if (code !== 0 || !fs.existsSync(bin)) throw Object.assign(new Error(`Chưa cài được Claude Code (npm thoát với mã ${code}).`), { hint: 'Kiểm tra mạng (máy cần vào được registry.npmjs.org) rồi bấm cài lại. Cách khác: cài Claude Desktop (claude.ai/download), mở tab Code một lần rồi bấm "Kiểm tra lại".' });
  pathFirst(path.dirname(bin));
  cache = { at: 0, v: null };
  log('✓ Đã cài Claude Code. Bấm "Đăng nhập Claude Code" để đăng nhập.');
  return { bin };
}

// ───────── chạy claude -p
// Mẫu "Bash(x:*)" khớp tiền tố THEO TỪ: "node tools/:*" KHÔNG khớp "node tools/phim.mjs …" (đã thử: bị từ chối,
// AI không chạy được check/stills). Dùng dạng "*" và chỉ mở đúng CLI của ứng dụng.
// Không cho cat/ls: AI đọc file qua Read/Glob/Grep để luật chặn otherFilmsDeny có hiệu lực.
// Windows không có Git Bash (bộ cài chỉ kèm MinGit, không có bash.exe): Claude Code chạy lệnh bằng công cụ PowerShell,
// luật "Bash(…)" không áp dụng → mọi lệnh bị "requires approval" (bẫy #43). Mở đúng các lệnh đó cho PowerShell.
const TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep',
  'Bash(node tools/phim.mjs *)', 'Bash(node tools\\phim.mjs *)', 'Bash(ffmpeg:*)', 'Bash(ffprobe:*)', 'Bash(mkdir:*)',
  'PowerShell(node tools/phim.mjs *)', 'PowerShell(node tools\\phim.mjs *)', 'PowerShell(ffmpeg *)', 'PowerShell(ffprobe *)', 'PowerShell(mkdir *)'];

/** Đường dẫn trong luật quyền Claude Code: trong thư mục app → "./tương-đối"; ngoài → "//d/…" (Windows: ổ chữ thường, gạch xuôi — đã thử "//D:/…" không ăn). */
export function permPath(abs) {
  const r = path.relative(ROOT, abs);
  if (r && !r.startsWith('..') && !path.isAbsolute(r)) return './' + r.replaceAll('\\', '/');
  const p = path.resolve(abs).replaceAll('\\', '/');
  return IS_WIN ? '//' + p[0].toLowerCase() + p.slice(2) : '/' + p;
}

/** Luật chặn: AI làm phim nào chỉ đọc/ghi thư mục của phim đó — không chép storyboard, vùng che… của phim khác
 *  (video khác thì toạ độ khác; phim mới hoàn toàn không có bản mẫu nào để chép). */
export function otherFilmsDeny(slug) {
  const dirs = [];
  try { for (const d of fs.readdirSync(projectsDir(), { withFileTypes: true })) if (d.isDirectory() && d.name !== slug) dirs.push(path.join(projectsDir(), d.name)); } catch {}
  dirs.push(path.join(dataDir(), '.thung-rac'));
  return dirs.flatMap((d) => [`Read(${permPath(d)}/**)`, `Edit(${permPath(d)}/**)`]);
}

/** Luật chặn: AI chỉ ghi vào dữ liệu phim, KHÔNG sửa mã ứng dụng (remotion/, tools/, web/, skill/, runtime/…) hay bộ đệm dựng hình.
 *  Bẫy đã gặp: TW góp ý đổi chỗ nhãn bước, AI sửa thẳng remotion/Tutorial.tsx → ảnh duyệt đúng nhưng phim dựng ra vẫn như cũ
 *  (và bản cập nhật sau cũng ghi đè). Luật Edit(...) áp cho mọi công cụ ghi file (Edit, Write…). */
export function appCodeDeny() {
  const data = path.resolve(dataDir());
  const inside = (dir, f) => { const r = path.relative(dir, f); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
  const out = [];
  let ents = [];
  try { ents = fs.readdirSync(ROOT, { withFileTypes: true }); } catch {}
  for (const d of ents) {
    const abs = path.join(ROOT, d.name);
    if (inside(abs, data)) continue; // thư mục chứa dữ liệu phim (bản chạy từ mã nguồn: <app>/data)
    out.push(d.isDirectory() ? `Edit(${permPath(abs)}/**)` : `Edit(${permPath(abs)})`);
  }
  out.push(`Edit(${permPath(path.join(data, '.cache'))}/**)`);
  return out;
}

/** Tham số `claude -p` cho một vai trò. web=true cho phép WebFetch/WebSearch (đọc trang help). film=mã phim → chặn phim khác. */
export function claudeArgs(prompt, role, { web = false, addDirs = [], film } = {}) {
  const c = aiConfig()[role] ?? ROLES[role];
  return ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits',
    '--allowedTools', ...TOOLS, ...(web ? ['WebFetch', 'WebSearch'] : []),
    '--disallowedTools', ...appCodeDeny(), ...(film ? otherFilmsDeny(film) : []),
    ...addDirs.flatMap((d) => ['--add-dir', d]),
    '--model', c.model, '--effort', c.effort];
}

// ───────── hạn mức gói Claude (Pro/Max/Team): % đã dùng của khung 5 giờ và khung tuần
// Claude Code chỉ báo % một lần ở đầu mỗi lần gọi (sự kiện rate_limit_event), nên đo bằng một câu rất ngắn (Haiku)
// ngay trước và ngay sau mỗi bước AI lớn; chênh lệch = phần hạn mức bước đó dùng. Đăng nhập bằng API key: không có hạn mức → null.
const LIMIT_ROLES = new Set(['script', 'plan', 'fix', 'quay', 'canh', 'soat']);
let limitCache = { at: 0, v: null };
const toWin = (w) => (w && Number.isFinite(w.utilization) ? { u: w.utilization, resetsAt: w.resetsAt ?? null } : null);
export function planLimits({ signal, maxAgeMs = 0 } = {}) {
  if (maxAgeMs && limitCache.v && Date.now() - limitCache.at < maxAgeMs) return Promise.resolve(limitCache.v);
  const bin = BIN();
  if (!bin) return Promise.resolve(null);
  return new Promise((ok) => {
    let info = null, buf = '', done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(timer); const v = info ? { five: toWin(info.unifiedWindows?.five_hour), week: toWin(info.unifiedWindows?.seven_day), at: new Date().toISOString() } : null; if (v) limitCache = { at: Date.now(), v }; ok(v); };
    const ch = spawnBin(bin, ['-p', 'Trả lời đúng một chữ: OK', '--no-session-persistence', '--output-format', 'stream-json', '--verbose', '--model', 'haiku', '--effort', 'low', '--max-turns', '1', '--disallowedTools', 'Bash', 'PowerShell', 'Edit', 'Write', 'Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch'], { env: childEnv(), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, signal });
    const timer = setTimeout(() => { ch.kill(); finish(); }, 60000);
    ch.stdout.setEncoding('utf8');
    ch.stdout.on('data', (d) => {
      buf += d;
      const lines = buf.split(/\r?\n/); buf = lines.pop();
      for (const l of lines) if (l.includes('rate_limit_event')) { try { info = JSON.parse(l).rate_limit_info ?? info; } catch { /* dòng hỏng */ } }
    });
    ch.on('error', finish);
    ch.on('close', finish);
  });
}
/** gói của tài khoản đang đăng nhập (pro/max/team…) để biết số đo thuộc gói nào */
export const planOf = () => { const a = authStatus(); return { type: a.plan || '', tier: a.tier || '' }; };

/** Chạy Claude, chuyển luồng stream-json thành dòng nhật ký dễ đọc. Trả { summary }. Lỗi đăng nhập → Error có hint.
 *  Ghi token vào usage.jsonl; bước viết lời / kế hoạch hình / sửa còn đo % hạn mức gói trước và sau. */
export async function runClaude(prompt, role, opts = {}) {
  const job = jobContext();
  const before = LIMIT_ROLES.has(role) && BIN() ? await planLimits({ signal: opts.signal }).catch(() => null) : null;
  let rec = null;
  try {
    const r = await runOnce(prompt, role, opts);
    rec = r.rec;
    return { summary: r.summary };
  } catch (e) {
    rec = e.rec ?? null;
    throw e;
  } finally {
    if (rec) {
      const after = before && !opts.signal?.aborted ? await planLimits().catch(() => null) : null;
      usage.record({ ...rec, job, limits: before && after ? { plan: planOf(), before, after } : null });
    }
  }
}

function runOnce(prompt, role, { log = console.log, signal, web = false, addDirs = [], cwd = ROOT, film } = {}) {
  const bin = BIN();
  if (!bin) return Promise.reject(Object.assign(new Error('Máy chưa cài Claude Code.'), { hint: 'Chạy setup.cmd để cài Claude Code rồi đăng nhập.' }));
  return new Promise((ok, no) => {
    const child = spawnBin(bin, claudeArgs(prompt, role, { web, addDirs, film }), { cwd, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const kill = () => child.kill();
    signal?.addEventListener('abort', kill, { once: true });
    let summary = '', failed = '', result = null;
    const msgs = new Map(); // usage từng tin nhắn — dự phòng khi bị dừng giữa chừng (không có dòng result)
    const rel = (s) => String(s).replaceAll(ROOT + path.sep, '').replaceAll(ROOT + '/', '');
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      const lines = buf.split(/\r?\n/); buf = lines.pop();
      for (const line of lines) {
        let m; try { m = JSON.parse(line); } catch { if (line.trim()) log(line); continue; }
        if (m.type === 'assistant' && m.message?.usage) msgs.set(m.message.id, { model: m.message.model, usage: m.message.usage });
        if (m.type === 'assistant')
          for (const c of m.message?.content ?? []) {
            if (c.type === 'text' && c.text.trim()) log(c.text.trim());
            if (c.type === 'tool_use') {
              const i = c.input ?? {};
              const d = c.name === 'Bash' ? i.command : i.file_path ?? i.path ?? i.pattern ?? i.url ?? i.query ?? '';
              log(`  ▸ ${c.name}${d ? `: ${rel(String(d)).split('\n')[0].slice(0, 160)}` : ''}`);
            }
          }
        if (m.type === 'result') { result = m; if (m.is_error) failed = m.result || 'Claude báo lỗi'; else summary = m.result ?? ''; }
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => log(l)));
    child.on('error', no);
    child.on('close', (code) => {
      signal?.removeEventListener('abort', kill);
      const u = result ? usage.fromResult(result) : { models: usage.fromMessages(msgs), turns: msgs.size, ms: 0, session: '' };
      const rec = { role, film: film ?? null, ...u, ok: !failed && code === 0 && !signal?.aborted };
      if (signal?.aborted) return no(Object.assign(new Error('Đã dừng'), { aborted: true, rec }));
      if (failed || code !== 0) {
        const msg = failed || `claude dừng với mã ${code}`;
        const hint = /authenticat|oauth|log ?in|api key|credit|expired/i.test(msg) ? 'Claude Code trên máy này chưa đăng nhập hoặc phiên đã hết hạn. Mở trang ứng dụng, bấm "Đăng nhập Claude Code", rồi chạy lại.' : '';
        return no(Object.assign(new Error(msg), { hint, rec }));
      }
      // chạy được = đang đăng nhập. Chưa có bản đọc đầy đủ thì để trống, lần sau authStatus() tự đọc (giữ gói, tài khoản)
      if (cache.v) cache = { at: Date.now(), v: { ...cache.v, installed: true, loggedIn: true } };
      ok({ summary, rec });
    });
  });
}

/** Hỏi nhanh một câu (không công cụ), trả văn bản. Dùng cho gợi ý mô tả Vimeo… */
export function ask(prompt, { role = 'quick', signal, film = null } = {}) {
  const bin = BIN();
  if (!bin) return Promise.reject(new Error('Máy chưa cài Claude Code.'));
  const c = aiConfig()[role];
  return new Promise((ok, no) => {
    const ch = spawnBin(bin, ['-p', prompt, '--output-format', 'json', '--model', c.model, '--effort', c.effort, '--max-turns', '1', '--disallowedTools', 'Bash', 'PowerShell', 'Edit', 'Write', 'WebFetch', 'WebSearch'], { env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, signal });
    let out = '';
    ch.stdout.setEncoding('utf8'); ch.stdout.on('data', (d) => { out += d; });
    ch.on('error', no);
    ch.on('close', () => { try { const j = JSON.parse(out); usage.record({ role, film, job: jobContext(), ...usage.fromResult(j), ok: !j.is_error }); if (j.is_error) no(new Error(j.result || 'Claude báo lỗi')); else ok(String(j.result ?? '').trim()); } catch { no(new Error('Claude không trả lời đúng dạng.')); } });
  });
}

export const skillPath = () => path.join(ROOT, 'skill', 'SKILL.md');
export const exists = (p) => fs.existsSync(p);
