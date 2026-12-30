// Máy chủ web của TW Film Agent — http://localhost:4720 (bản chính thức) hoặc :5720 (bản Beta; nghe thêm cổng cũ 4725 để chuyển tiếp), cố định theo kênh (tools/channel.mjs).
// - Chỉ nghe trên 127.0.0.1: trang web dùng trên chính máy này; điều khiển từ xa đi qua bot Telegram (không mở cổng).
// - Chống trang web lạ gọi API (CSRF/DNS rebinding): kiểm Host, kiểm Origin, và mọi lệnh ghi phải có header "x-phim: 1".
// - Việc nặng vào hàng đợi (tools/jobs.mjs), mỗi lúc chạy một việc.
// - Bí mật (token Telegram/Vimeo, OAuth Google) chỉ nằm trong thư mục cấu hình, không bao giờ trả về trình duyệt.
import '../win-hide.mjs'; // PHẢI đứng đầu: chương trình con trên Windows mặc định ẩn cửa sổ (bẫy #44)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { explainFetchErrors } from '../net.mjs';
import { pipeline as pipe } from 'node:stream/promises';
import { ROOT, IS_WIN, isMain, which } from '../platform.mjs';
import { PORT, LEGACY_PORTS, settings, saveSettings, VIENEU_PY, voicesDir, dataDir, hfHome } from '../config.mjs';
import { P, readJSON, writeJSON, exists, slugify } from '../lib.mjs';
import * as ai from '../ai.mjs';
import * as films from '../films.mjs';
import * as jobs from '../jobs.mjs';
import * as pipeline from '../pipeline.mjs';
import * as assets from '../assets.mjs';
import * as voices from '../voices.mjs';
import * as usage from '../usage.mjs';
import * as script from '../steps/script.mjs';
import * as ingest from '../steps/ingest.mjs';
import * as planStep from '../steps/plan.mjs';
import * as voiceUpload from '../steps/voice-upload.mjs';
import { perf, outName } from '../steps/render.mjs';
import * as drive from './drive.mjs';
import * as sheets from './sheets.mjs';
import * as oneai from '../tts/oneai.mjs';
import { autoSource, isMixed } from '../sources.mjs';
import * as vimeo from './vimeo.mjs';
import * as youtube from './youtube.mjs';
import * as thumb from '../thumb.mjs';
import * as versions from '../versions.mjs';
import * as feedback from '../feedback.mjs';
import * as attach from '../attachments.mjs';
import { kindOf, isScenes } from '../kinds.mjs';
import { ZIP } from '../unzip.mjs';
import * as adGate from '../ad-gate.mjs';
import * as voiceSample from '../voice-sample.mjs';
import * as dictionary from '../dictionary.mjs';
import * as quayStep from '../steps/quay.mjs';
import * as director from '../creative/director.mjs';
import * as figma from './figma.mjs';
import * as capacity from '../capacity.mjs';
import { hidden, openOnDesktop, NO_USER } from '../desktop.mjs';
import * as telegram from './telegram.mjs';
import * as autostart from '../autostart.mjs';
import * as updater from '../updater.mjs';
import { CHANNEL, APP_NAME } from '../channel.mjs';
import { listenLegacy } from './legacy-port.mjs';

const VERSION = readJSON(path.join(ROOT, 'package.json')).version;
const DIST = path.join(ROOT, 'web', 'dist');
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.srt': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const LIMIT = { script: 50 << 20, source: 8 * 1024 ** 3, logo: 10 << 20, music: 60 << 20, voice: 60 << 20, recording: 500 << 20 };
const UPLOAD_EXT = {
  script: /\.(xlsx|docx|txt|md|csv|srt|pdf)$/i,
  source: /\.(mp4|mov|mkv|webm|avi|m4v|xlsx|docx|txt|md|csv|srt|pdf)$/i,
  logo: /\.(png|jpe?g|webp)$/i,
  music: /\.(mp3|m4a|wav|aac|ogg)$/i,
  voice: /\.(wav|mp3|m4a|flac|ogg|webm|aac)$/i,
};

class HttpError extends Error { constructor(status, msg, extra = {}) { super(msg); this.status = status; Object.assign(this, extra); } }
const send = (res, status, body, headers = {}) => {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length, 'cache-control': 'no-store', ...headers });
  res.end(data);
};
async function body(req, max = 2 << 20) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw new HttpError(413, 'Dữ liệu gửi lên quá lớn.'); chunks.push(c); }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Dữ liệu không phải JSON hợp lệ.'); }
}
/** nhận file tải lên dạng thân request thô (trình duyệt gửi fetch(file)) → ghi vào dest; giới hạn dung lượng */
async function receive(req, dest, max) {
  const len = +(req.headers['content-length'] ?? 0);
  if (len > max) throw new HttpError(413, `File quá lớn (tối đa ${Math.round(max / 2 ** 20)} MB).`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  let size = 0;
  const guard = new (await import('node:stream')).Transform({ transform(c, _e, cb) { size += c.length; if (size > max) cb(new HttpError(413, 'File quá lớn.')); else cb(null, c); } });
  try { await pipe(req, guard, fs.createWriteStream(tmp)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  if (!size) { fs.rmSync(tmp, { force: true }); throw new HttpError(400, 'File rỗng.'); }
  fs.renameSync(tmp, dest);
  return { size };
}
const fileName = (q) => {
  const n = path.basename(String(q.get('name') ?? '')).replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ').trim().slice(0, 150);
  if (!n || n.startsWith('.')) throw new HttpError(400, 'Thiếu tên file.');
  return n;
};

/** gửi file (hỗ trợ Range để tua video/âm thanh trên trang) */
function serveFile(req, res, f, { download = false, name = path.basename(f) } = {}) {
  let st;
  try { st = fs.statSync(f); } catch { throw new HttpError(404, 'Không thấy file.'); }
  if (!st.isFile()) throw new HttpError(404, 'Không thấy file.');
  const type = TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream';
  const base = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...(download || name !== path.basename(f) ? { 'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}` } : {}) };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m && (m[1] || m[2])) {
    let a = m[1] ? +m[1] : st.size - +m[2], b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (a < 0) a = 0;
    if (a >= st.size || a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...base, 'content-length': b - a + 1, 'content-range': `bytes ${a}-${b}/${st.size}` });
    return fs.createReadStream(f, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...base, 'content-length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(f).pipe(res);
}

const within = (root, rel) => {
  const f = path.resolve(root, rel);
  if (f !== root && !f.startsWith(root + path.sep)) throw new HttpError(403, 'Đường dẫn không hợp lệ.');
  return f;
};

// ───────── dữ liệu trả cho trang
function filmDetail(slug) {
  const f = films.get(slug);
  const p = P(slug);
  const st = films.getStatus(slug);
  const stills = exists(p.stills) ? fs.readdirSync(p.stills).filter((x) => /\.jpg$/i.test(x)).sort((a, b) => parseFloat(a.slice(2)) - parseFloat(b.slice(2))) : [];
  let lines = [];
  try { lines = script.speakable(slug); } catch { /* chưa có kịch bản */ }
  const man = readJSON(path.join(p.voice, 'manifest.json'), { lines: [] });
  const vd = Object.fromEntries(man.lines.map((l) => [l.id, l.duration]));
  const tl = readJSON(p.timeline, null);
  const at = tl ? Object.fromEntries(tl.lines.map((l) => [l.id, +l.voice.toFixed(2)])) : {};
  const { scriptText: _s, ...form } = f;
  const vlist = versions.list(slug);
  return {
    film: { ...form, kind: kindOf(f).id, scriptText: f.scriptText ?? '', logoUrl: f.logoUrl ?? '', hasLogo: !!(f.logoPath && exists(f.logoPath)), hasMusic: !!(f.musicPath && exists(f.musicPath)), musicName: f.musicPath ? path.basename(f.musicPath) : '' },
    status: { ...st, file: undefined, output: st.output ?? null, hasVideo: !!(st.file && exists(st.file)) },
    lines: lines.map((l) => ({ ...l, duration: vd[l.id] ?? null, at: at[l.id] ?? null })),
    scriptSource: readJSON(p.script, {}).source ?? null, // help: AI viết từ trang help (form hiện lại để sửa) | tw
    // phim tính năng: còn chỗ nào thì ứng dụng từ chối dựng/đẩy lên (tools/ad-gate.mjs) — [{ id, where, text, issues }]
    adWarnings: adGate.collect(slug, { publish: true }),

    // Beta — quay tự động: trạng thái kịch bản thao tác / bản quay của AI
    quay: quayStep.isAuto(f) ? quayStep.info(slug) : null,
    hasStoryboard: exists(p.storyboard),
    sceneGate: isScenes(f) ? director.gate(slug) : null, // 'storyboard' | 'images' = đang chờ TW duyệt chốt đó
    maskStale: planStep.maskStale(slug),
    scriptNotes: readJSON(path.join(p.dir, 'script-notes.json'), { notes: [] }).notes,
    planNotes: readJSON(path.join(p.dir, 'plan-notes.json'), { text: '' }).text,
    feedback: feedback.history(slug, { versions: vlist, running: st.state === 'running' }), // các lần góp ý cho AI, mới → cũ
    voiceUpload: voiceUpload.info(slug),
    hasThumbnail: thumb.has(slug),
    thumbMode: thumb.modeOf(f, slug), thumbIntroAt: thumb.introAt(slug),
    uploads: exists(path.join(p.source, 'upload')) ? fs.readdirSync(path.join(p.source, 'upload')).filter((x) => !x.endsWith('.part')) : [],
    stills,
    publish: pipeline.publishInfo(slug),
    versions: vlist, // lịch sử bản dựng, mới → cũ; current = bản đang dùng
    pending: versions.pending(slug), // đã lưu nhưng chưa có trong phim: { labels, action: voice|replan }
    attachDraft: attach.listDraft(slug), // file đã tải lên để gửi kèm góp ý (chưa gửi)
    recordings: attach.recordings(f).map((x) => x.name), // tên các file quay màn hình — để chọn "video này thay cho file nào"
    usage: usage.forFilm(slug),
    log: jobs.lastLogOf(slug).slice(-400),
  };
}

async function machineInfo() {
  const pf = perf();
  const { execFileSync } = await import('node:child_process');
  let gpu = '';
  const smi = which('nvidia-smi');
  if (smi) { try { gpu = execFileSync(smi, ['--query-gpu=name,memory.total', '--format=csv,noheader'], { encoding: 'utf8', timeout: 5000, windowsHide: true }).trim().split('\n')[0]; } catch { /* không có driver */ } }
  let freeGB = null;
  try { const s = fs.statfsSync(dataDir()); freeGB = Math.round((s.bavail * s.bsize) / 2 ** 30); } catch { /* thư mục chưa có */ }
  return { cpu: os.cpus()[0]?.model?.trim() ?? '', cores: os.cpus().length, ramGB: Math.round(os.totalmem() / 2 ** 30), gpu, render: pf, freeGB, host: os.hostname() };
}

function presetSample(id) {
  try { return voices.presetSamplePath(id); } catch (e) { throw new HttpError(e.status ?? 500, e.message); }
}

function needClaude() {
  const a = ai.authStatus();
  if (!a.installed) throw new HttpError(409, 'Máy chưa cài Claude Code.', { hint: 'Chạy setup.cmd để cài.' });
  if (!a.loggedIn) throw new HttpError(401, 'Claude Code trên máy này chưa đăng nhập.', { hint: 'Bấm "Đăng nhập Claude Code" ở đầu trang.' });
}

const PUBLISH_ACTIONS = ['drive', 'vimeo', 'youtube', 'thumb']; // việc xuất bản: không đổi trạng thái dựng của phim
/** thêm việc của một phim vào hàng đợi */
export function runFilm(slug, action, { note = '', mode = 'auto', by = 'web', attachments = [], scene = null } = {}) {
  const f = films.get(slug);
  const scenes = isScenes(f);
  const T = { make: 'Dựng phim', script: 'Sinh kịch bản', voice: 'Sửa lời/giọng', fix: 'Sửa theo góp ý', render: 'Render lại', remask: 'AI che lại thông tin theo lựa chọn mới', drive: 'Đẩy lên Google Drive', vimeo: 'Đẩy lên Vimeo', youtube: 'Đẩy lên YouTube', thumb: 'Cập nhật thumbnail', replan: 'AI lập lại kế hoạch hình + dựng' };
  if (!T[action]) throw new HttpError(400, 'Thao tác không hợp lệ.');
  if (['make', 'script', 'fix', 'replan', 'remask'].includes(action)) needClaude();
  if (action === 'remask' && !exists(P(slug).storyboard)) throw new HttpError(409, 'Phim chưa có kế hoạch hình — bấm "Dựng phim" trước.');
  if (action === 'drive' && !drive.status().connected) throw new HttpError(409, 'Chưa kết nối Google Drive (Thiết lập › Google Drive).');
  // Beta 22/12: phim dựng ra phải lên Drive chung + Sheet tổng hợp của đội TW → chưa kết nối thì không cho dựng
  // (PHIM_DRIVE_OPTIONAL=1 chỉ dùng khi kiểm thử trên máy phát triển)
  if (action === 'make' && !drive.status().connected && process.env.PHIM_DRIVE_OPTIONAL !== '1') throw new HttpError(409, 'Chưa kết nối Google Drive chung của TW: phim dựng xong phải được đẩy lên Drive và ghi vào Sheet tổng hợp. Vào Thiết lập › Kết nối để kết nối, rồi dựng lại.');
  if (action === 'vimeo' && !vimeo.status().connected) throw new HttpError(409, 'Chưa kết nối Vimeo (Thiết lập › Vimeo).');
  if (action === 'youtube' && !youtube.status().connected) throw new HttpError(409, 'Chưa kết nối YouTube (Thiết lập › YouTube).');
  if (action === 'thumb' && !thumb.has(slug)) throw new HttpError(400, 'Phim chưa có ảnh thumbnail — chọn ảnh trước.');
  if (action === 'fix' && !String(note).trim()) throw new HttpError(400, 'Nhập góp ý cần sửa.');
  // phim tính năng: còn chỗ vi phạm quy định quảng cáo → từ chối ngay, không xếp hàng (tools/ad-gate.mjs).
  // make/replan chưa xét chữ trên hình (AI lập kế hoạch hình phải tự sửa); fix/remask/script được chạy vì đó là cách sửa.
  const AD_GATE = { make: { storyboard: false }, replan: { storyboard: false }, voice: {}, render: {}, drive: { publish: true, what: 'đẩy lên Google Drive' }, vimeo: { publish: true, what: 'đẩy lên Vimeo' }, youtube: { publish: true, what: 'đẩy lên YouTube' } };
  if (AD_GATE[action]) adGate.assertClean(slug, AD_GATE[action]);
  if (scenes && ['voice', 'render'].includes(action) && director.gate(slug)) action = 'make'; // còn chốt chưa duyệt: chạy tiếp tới chốt đó
  if (scenes && ['script', 'remask'].includes(action)) throw new HttpError(400, 'Phim Sự kiện, PR lập lời đọc cùng bảng phân cảnh: bấm "Dựng phim".');
  if (scenes && action === 'fix' && !director.hasScenes(slug)) throw new HttpError(409, 'Phim chưa có bảng phân cảnh — bấm "Dựng phim" trước.');
  if (action === 'fix' && attachments?.length && !exists(P(slug).storyboard)) throw new HttpError(409, 'Phim chưa có kế hoạch hình — bấm "Dựng phim" trước.');
  // file kèm góp ý: chuyển khỏi nháp ngay lúc xếp hàng (việc giữ đường dẫn của lần gửi này)
  const att = action === 'fix' ? attach.take(slug, attachments, f) : [];
  if (action === 'make' || action === 'replan') {
    if (quayStep.isAuto(f)) {
      if (!/^https?:\/\//i.test(f.appUrl ?? '')) throw new HttpError(400, 'Phim quay tự động: nhập link phần mềm (trang bắt đầu quay).');
      if (isMixed(f) && !autoSource(f).part) throw new HttpError(400, 'Phim vừa AI quay vừa dùng video có sẵn: ghi "AI quay phần nào" ở nguồn AI quay.');
    } else if (scenes) { /* tư liệu không bắt buộc: AI tự nghĩ hình từ kịch bản, link, yêu cầu */
      const has = f.scriptText?.trim() || f.scriptPath || f.aiNote?.trim() || f.creative?.links || f.sourcePath || exists(path.join(P(slug).source, 'upload')) || director.hasScenes(slug);
      if (!has) throw new HttpError(400, 'Chưa có kịch bản hay tư liệu nào: dán kịch bản, tải file, thêm link hoặc ghi yêu cầu cho AI.');
    } else if (!f.sourcePath && !exists(path.join(P(slug).source, 'upload'))) throw new HttpError(400, 'Chưa có nguồn phim: nhập thư mục/link Drive chứa bản quay màn hình, hoặc tải video lên.');
  }
  const run = action === 'make' ? pipeline.make(slug) : action === 'replan' ? pipeline.make(slug, { replan: true }) : action === 'script' ? pipeline.genScript(slug, mode)
    : action === 'voice' ? pipeline.voiceFix(slug) : action === 'fix' ? pipeline.aiFix(slug, note, { attachments: att, scene }) : action === 'remask' ? pipeline.aiFix(slug, planStep.REMASK_NOTE, { action: 'remask' }) : action === 'render' ? pipeline.rerender(slug)
      : action === 'drive' ? (ctx) => pipeline.publishDrive(slug, ctx) : action === 'youtube' ? (ctx) => pipeline.publishYoutube(slug, ctx)
        : action === 'thumb' ? (ctx) => pipeline.pushThumbnail(slug, ctx) : (ctx) => pipeline.publishVimeo(slug, ctx);
  const job = jobs.enqueue({ kind: action, slug, title: `${T[action]}: ${f.title}`, by, run });
  if (!PUBLISH_ACTIONS.includes(action)) films.setStatus(slug, { state: 'queued', error: null });
  return job;
}

// ───────── định tuyến
const routes = [];
const on = (method, pattern, fn) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });

const health = () => ({ ok: true, version: VERSION, channel: CHANNEL, busy: jobs.busy() });
on('GET', '/api/health', health);
on('GET', '/api/auth', (req, q) => ai.authStatus({ fresh: q.get('fresh') === '1' }));
on('POST', '/api/auth/login', () => ai.openLogin());
// máy chưa có Claude Code (setup lỗi giữa chừng): cài ngay từ trang đăng nhập, tiến độ ở dải việc dưới cùng
on('POST', '/api/auth/install', () => {
  if (ai.authStatus({ fresh: true }).installed) throw new HttpError(409, 'Máy đã có Claude Code. Bấm "Đăng nhập Claude Code".');
  return jobs.findActive('claude') ?? jobs.enqueue({ kind: 'claude', front: true, title: 'Cài Claude Code', run: (ctx) => ai.installClaude(ctx) });
});

on('GET', '/api/meta', () => ({
  version: VERSION, channel: CHANNEL, appName: APP_NAME, products: assets.products().map(({ name, file }) => ({ name, file })), assets: assets.status(), voices: voices.all(), defaults: voices.defaults(), builtinDefaults: voices.DEFAULT_BY_GENDER,
  regions: voices.REGION_LABEL, sizes: films.SIZES, privacy: vimeo.PRIVACY_LABEL, ytPrivacy: youtube.PRIVACY_LABEL,
  connections: { figma: figma.status().connected, drive: drive.status().connected, vimeo: vimeo.status().connected, youtube: youtube.status().connected, telegram: telegram.status().linked },
  ytChannels: youtube.status().channels, ytDefault: youtube.status().channelId,
}));

// ───────── từ điển cách đọc dùng chung (mọi phim)
on('GET', '/api/dictionary', () => ({ ...dictionary.info(), builtin: dictionary.builtin() }));
on('PUT', '/api/dictionary', async (req) => dictionary.save((await body(req, 4 << 20)).entries));
on('POST', '/api/dictionary/merge', async (req) => dictionary.merge((await body(req, 1 << 20)).entries));
// cách đọc riêng đang ghi trong các phim, chưa có trong từ điển chung (để gom vào từ điển chung một lần)
on('GET', '/api/dictionary/from-films', () => {
  const have = new Set(dictionary.entries().map((e) => e.src));
  const m = new Map();
  for (const s of films.list()) {
    for (const [src, say] of Object.entries(films.get(s.slug).pronounce ?? {})) {
      if (have.has(src)) continue;
      const k = `${src}\u0000${say}`;
      const e = m.get(k) ?? { src, say, films: [] };
      e.films.push(s.title);
      m.set(k, e);
    }
  }
  return { entries: [...m.values()].sort((a, b) => b.films.length - a.films.length || a.src.localeCompare(b.src, 'vi')) };
});
on('POST', '/api/dictionary/preview', async (req) => { const b = await body(req, 4 << 20); const r = dictionary.preview(b.text, b.entries); return { say: r.say, warnings: r.warnings }; });

on('GET', '/api/films', () => films.list());
on('POST', '/api/films', async (req) => { const f = films.create(await body(req)); noteMember(f.tw); return f; });
/** TW gõ tên mới trên form → thêm vào tab "Danh sách TW" của Sheet (chạy nền, lỗi chỉ ghi nhật ký) */
function noteMember(name) {
  if (!name || !drive.status().connected || sheets.cachedTeam().names?.some((n) => n.toLowerCase() === name.toLowerCase())) return;
  sheets.addMember(name).catch((e) => console.warn(`Danh sách TW: chưa thêm được "${name}" — ${e.message}`));
}
// Beta 22/12 — danh sách TW (tab "Danh sách TW" của Sheet tổng hợp), TW của máy này, link Sheet + thư mục Drive chung
on('GET', '/api/team', async (req, q) => {
  const base = { connected: drive.status().connected, me: settings().tw ?? '', ...sheets.cachedTeam() };
  if (q.get('cache') === '1') return base;
  // chưa kết nối Drive vẫn lấy được tên từ Sheet danh sách TW của quản lý (đọc qua link công khai)
  try { return { ...base, ...(await sheets.team()), error: null }; } catch (e) { return { ...base, ...sheets.cachedTeam(), error: base.connected ? e.message : null }; }
});
// tên sheet trong file Excel kịch bản (form chưa lưu cũng dùng được). Chỉ đọc mục lục file, không gọi AI.
on('POST', '/api/script-sheets', async (req) => {
  const b = await body(req);
  if (b.slug) films.get(b.slug); // phim không có → 404
  return { files: await ingest.listSheets(b, { signal: AbortSignal.timeout(120000) }) };
});
on('GET', '/api/films/:slug', (req, q, m) => filmDetail(m.slug));
on('PUT', '/api/films/:slug', async (req, q, m) => { const f = films.update(m.slug, await body(req, 4 << 20)); noteMember(f?.tw); return filmDetail(m.slug); });
on('DELETE', '/api/films/:slug', (req, q, m) => {
  if (jobs.isRunning(m.slug)) throw new HttpError(409, 'Phim đang chạy việc — bấm Dừng trước.');
  return films.remove(m.slug);
});
on('PUT', '/api/films/:slug/script', async (req, q, m) => {
  const b = await body(req, 4 << 20);
  if (isScenes(films.get(m.slug)) && director.hasScenes(m.slug)) { // mỗi câu là một cảnh: thêm/bỏ câu làm lệch bảng phân cảnh
    const ids = (list) => (list ?? []).map((l) => l.id).join();
    if (ids(b.lines) !== ids(readJSON(P(m.slug).script, { lines: [] }).lines)) throw new HttpError(400, 'Phim này mỗi câu là một cảnh: thêm hoặc bỏ câu bằng cách góp ý cho AI, hoặc xoá lời của cảnh ở tab Phân cảnh.');
  }
  script.saveScript(m.slug, b.lines); if (b.pronounce) films.update(m.slug, { pronounce: b.pronounce }); return filmDetail(m.slug); });
// Beta — quay tự động: mở Chrome quay (hồ sơ riêng của ứng dụng) tại link phần mềm để TW đăng nhập; AI quay xong thì
// "Quay lại" xoá kịch bản thao tác + bản quay để lần Dựng phim sau AI dò đường lại từ đầu
on('POST', '/api/quay/login', async (req) => quayStep.openLogin((await body(req)).url));
// Beta 22/12 — giọng AMIS OneAI: mở trang tạo voice trong Chrome quay để TW đăng nhập; danh sách giọng (bản nhớ / hỏi lại trang)
on('POST', '/api/oneai/login', () => oneai.openLogin());
on('GET', '/api/oneai/voices', async (req, q) => {
  if (q.get('fresh') !== '1') return { ...oneai.cachedVoices(), groups: oneai.GROUPS, url: oneai.ONEAI_TTS_URL };
  return { ...(await oneai.voices({ timeoutMs: 3 * 60e3 })), groups: oneai.GROUPS, url: oneai.ONEAI_TTS_URL };
});
// nghe thử giọng OneAI: GET phát file đã tải; chưa có (404) thì trang gọi POST để tải từ OneAI rồi phát
on('GET', '/api/oneai/voices/:id/sample', (req, q, m, res) => {
  const f = oneai.sampleFile(decodeURIComponent(m.id));
  if (!f) throw new HttpError(404, 'Chưa tải file nghe thử của giọng này.');
  return serveFile(req, res, f);
});
on('POST', '/api/oneai/voices/:id/sample', async (req, q, m) => {
  await oneai.fetchSample(decodeURIComponent(m.id));
  return { ready: true };
});
on('DELETE', '/api/films/:slug/quay', (req, q, m) => {
  films.get(m.slug);
  if (jobs.isRunning(m.slug)) throw new HttpError(409, 'Phim đang chạy việc — bấm Dừng trước.');
  const d = quayStep.paths(m.slug).dir;
  fs.rmSync(d, { recursive: true, force: true });
  return filmDetail(m.slug);
});
// TW xem bản quay của AI (chưa đổi tốc độ — trang tự tua theo tốc độ chọn), rồi duyệt + chọn tốc độ thao tác → dựng tiếp,
// hoặc góp ý → AI dò đường lại theo góp ý, quay lại, dừng chờ duyệt lần nữa
on('GET', '/api/films/:slug/quay/video', (req, q, m, res) => { films.get(m.slug); serveFile(req, res, quayStep.paths(m.slug).video); return undefined; });
on('POST', '/api/films/:slug/quay/approve', async (req, q, m) => {
  const b = await body(req);
  notBusy(m.slug);
  const r = quayStep.approve(m.slug, { speed: b.speed });
  return { ...r, job: runFilm(m.slug, r.replan ? 'replan' : 'make') };
});
on('POST', '/api/films/:slug/quay/redo', async (req, q, m) => {
  const b = await body(req);
  notBusy(m.slug);
  quayStep.redo(m.slug, b.note);
  return { job: runFilm(m.slug, 'make') };
});
// ───────── phim Sự kiện, PR: bảng phân cảnh, hai chốt duyệt, sửa từng cảnh (tools/creative/)
const needScenes = (slug) => { const f = films.get(slug); if (!isScenes(f)) throw new HttpError(400, 'Chỉ phim Sự kiện, PR có bảng phân cảnh.'); return f; };
on('GET', '/api/films/:slug/scenes', (req, q, m) => { needScenes(m.slug); return director.info(m.slug); });
on('PUT', '/api/films/:slug/scenes/:id', async (req, q, m) => { needScenes(m.slug); const b = await body(req, 1 << 20); notBusy(m.slug); await director.editScene(m.slug, m.id, b); return director.info(m.slug); });
on('POST', '/api/films/:slug/scenes/approve', async (req, q, m) => {
  const b = await body(req);
  needScenes(m.slug); notBusy(m.slug); needClaude();
  adGate.assertClean(m.slug, { storyboard: b.gate === 'images' });
  const r = director.approve(m.slug, b.gate);
  return { ...r, job: runFilm(m.slug, 'make') };
});
on('POST', '/api/films/:slug/scenes/:id/fix', async (req, q, m) => {
  const b = await body(req);
  needScenes(m.slug); notBusy(m.slug);
  if (!director.sceneIds(m.slug).includes(m.id)) throw new HttpError(404, 'Không thấy cảnh này trong bảng phân cảnh.');
  return { job: runFilm(m.slug, 'fix', { note: b.note, scene: m.id }) };
});
on('GET', '/api/films/:slug/gen/:name', (req, q, m, res) => { needScenes(m.slug); serveFile(req, res, within(path.join(P(m.slug).dir, 'gen'), decodeURIComponent(m.name))); return undefined; });
on('GET', '/api/films/:slug/gen/duyet/:name', (req, q, m, res) => { needScenes(m.slug); serveFile(req, res, within(path.join(P(m.slug).dir, 'gen', 'duyet'), decodeURIComponent(m.name))); return undefined; });
on('GET', '/api/films/:slug/material/:id', (req, q, m, res) => { needScenes(m.slug); const f = director.materialFile(m.slug, m.id); if (!f) throw new HttpError(404, 'Không thấy tư liệu.'); serveFile(req, res, f); return undefined; });
on('POST', '/api/figma/token', async (req) => figma.setToken((await body(req)).token));
on('POST', '/api/figma/disconnect', () => figma.disconnect());
on('POST', '/api/films/:slug/run', async (req, q, m) => { const b = await body(req); return runFilm(m.slug, b.action, { note: b.note, mode: b.mode, attachments: b.attachments }); });
// ───────── file đính kèm khi góp ý cho AI: ảnh (mascot, logo…) hoặc bản quay màn hình mới thay cho file quay cũ
on('POST', '/api/films/:slug/attach', async (req, q, m) => {
  films.get(m.slug);
  const dest = attach.draftPath(m.slug, q.get('name'));
  await receive(req, dest, attach.LIMIT[attach.kindOf(dest)]);
  return { attachDraft: attach.listDraft(m.slug) };
});
on('DELETE', '/api/films/:slug/attach', (req, q, m) => { films.get(m.slug); attach.removeDraft(m.slug, q.get('name')); return { attachDraft: attach.listDraft(m.slug) }; });
on('POST', '/api/films/:slug/upload', async (req, q, m) => {
  const kind = q.get('kind');
  if (!LIMIT[kind] || kind === 'voice') throw new HttpError(400, 'Loại file không hợp lệ.');
  const name = fileName(q);
  const p = P(m.slug);
  const f0 = films.get(m.slug);
  // phim giới thiệu tính năng mới: nguồn nhận cả ảnh chụp màn hình (steps/ingest.mjs ghép thành đoạn hình tĩnh)
  const img = kind === 'source' && kindOf(f0).images;
  const zip = kind === 'source' && isScenes(f0) && ZIP.test(name); // Beta 30/12: TW gửi cả gói giao diện phần mềm
  if (!UPLOAD_EXT[kind].test(name) && !zip && !(img && ingest.IMAGE.test(name))) throw new HttpError(400, `File không đúng loại cho mục này (${UPLOAD_EXT[kind].source.replace(/\\\.|\(|\)|\$|\/|i$/g, '').replace(/\|/g, ', ')}${img ? ', png, jpg, webp' : ''}${isScenes(f0) ? ', zip' : ''}).`);
  if (kind === 'script' || kind === 'source') {
    const dest = path.join(p.source, 'upload', name);
    await receive(req, dest, LIMIT[kind]);
    if (kind === 'script') writeJSON(p.film, { ...films.get(m.slug), scriptFiles: [...new Set([...(f0.scriptFiles ?? []), dest])] });
  } else if (kind === 'logo') {
    const dest = path.join(p.dir, `logo-tai-len${path.extname(name).toLowerCase()}`);
    await receive(req, dest, LIMIT.logo);
    writeJSON(p.film, { ...films.get(m.slug), logoUrl: '', logoPath: dest, logoAuto: false });
  } else if (kind === 'music') {
    const dest = path.join(p.dir, `nhac-nen${path.extname(name).toLowerCase()}`);
    for (const x of fs.readdirSync(p.dir)) if (x.startsWith('nhac-nen.')) fs.rmSync(path.join(p.dir, x), { force: true });
    await receive(req, dest, LIMIT.music);
    writeJSON(p.film, { ...films.get(m.slug), musicPath: dest });
  }
  return filmDetail(m.slug);
});
on('DELETE', '/api/films/:slug/upload', (req, q, m) => {
  const p = P(m.slug);
  const f = within(path.join(p.source, 'upload'), fileName(q));
  fs.rmSync(f, { force: true });
  const film = films.get(m.slug);
  writeJSON(p.film, { ...film, scriptFiles: (film.scriptFiles ?? []).filter((x) => x !== f) });
  return filmDetail(m.slug);
});
// ───────── ảnh thumbnail cho YouTube/Vimeo: tải ảnh lên, hoặc lấy khung hình của phim (ffmpeg vẽ lại thành JPEG 1280×720 ≤ 2 MB)
on('POST', '/api/films/:slug/thumbnail', async (req, q, m) => {
  films.get(m.slug);
  const name = fileName(q);
  if (!UPLOAD_EXT.logo.test(name)) throw new HttpError(400, 'Ảnh thumbnail phải là JPG, PNG hoặc WebP.');
  const tmp = path.join(P(m.slug).dir, `thumbnail-tai-len${path.extname(name).toLowerCase()}`);
  await receive(req, tmp, LIMIT.logo);
  try { await thumb.fromImage(m.slug, tmp); } finally { fs.rmSync(tmp, { force: true }); }
  films.patchPublish(m.slug, { thumbMode: 'upload' }); // giữ ảnh này qua các lần render
  return filmDetail(m.slug);
});
on('POST', '/api/films/:slug/thumbnail/frame', async (req, q, m) => {
  const b = await body(req);
  const video = films.getStatus(m.slug).file;
  // intro=true: khung tiêu đề phim ở intro (chưa dựng phim thì chỉ ghi lựa chọn, dựng xong tự chụp)
  if (b.intro) { if (video && exists(video)) await thumb.fromFrame(m.slug, video, thumb.introAt(m.slug)); else thumb.remove(m.slug); films.patchPublish(m.slug, { thumbMode: 'intro' }); return filmDetail(m.slug); }
  await thumb.fromFrame(m.slug, video, b.t);
  films.patchPublish(m.slug, { thumbMode: 'frame', thumbAt: +b.t }); // render lại thì chụp lại đúng giây này
  return filmDetail(m.slug);
});
on('DELETE', '/api/films/:slug/thumbnail', (req, q, m) => { films.get(m.slug); thumb.remove(m.slug); films.patchPublish(m.slug, { thumbMode: 'none' }); return filmDetail(m.slug); });

// ───────── voice thu sẵn (thay VieNeu cho riêng phim này; VieNeu vẫn là mặc định)
const notBusy = (slug) => { if (jobs.hasFilm(slug)) throw new HttpError(409, 'Phim đang có việc chạy hoặc chờ — đợi xong (hoặc bấm Dừng) rồi làm lại.'); };
on('POST', '/api/films/:slug/voice-upload', async (req, q, m) => {
  films.get(m.slug);
  notBusy(m.slug);
  const name = fileName(q);
  if (!UPLOAD_EXT.voice.test(name)) throw new HttpError(400, 'File voice phải là âm thanh: wav, mp3, m4a, flac, ogg, aac.');
  const tmp = path.join(voiceUpload.dirOf(m.slug), `tai-len${path.extname(name).toLowerCase()}`);
  await receive(req, tmp, LIMIT.recording);
  let r;
  try { r = await voiceUpload.ingestRecording(m.slug, tmp, { name }); } finally { fs.rmSync(tmp, { force: true }); }
  films.update(m.slug, { voiceSource: 'upload' });
  return { ...filmDetail(m.slug), warning: r.warning ?? null };
});
on('PUT', '/api/films/:slug/voice-upload', async (req, q, m) => {
  notBusy(m.slug);
  const b = await body(req, 1 << 20);
  if (b.auto) await voiceUpload.autoSplit(m.slug); else voiceUpload.saveCuts(m.slug, b.cuts);
  return filmDetail(m.slug);
});
on('DELETE', '/api/films/:slug/voice-upload', (req, q, m) => {
  notBusy(m.slug);
  voiceUpload.remove(m.slug);
  films.update(m.slug, { voiceSource: 'vieneu' });
  return filmDetail(m.slug);
});
// video thành phẩm. Đường dẫn kết thúc bằng "<tên phim>.mp4" để nút tải của trình phát video (và Lưu thành…) đặt đúng tên phim,
// không ra "file". Tên lấy từ tên phim hiện tại, kể cả bản render cũ mang tên khác.
on('GET', '/api/films/:slug/video/:name', (req, q, m, res) => {
  const f = films.getStatus(m.slug).file;
  if (!f || !exists(f)) throw new HttpError(404, 'Chưa có phim.');
  serveFile(req, res, f, { download: q.get('dl') === '1', name: `${outName(films.get(m.slug))}.mp4` });
  return undefined;
});
// ───────── lịch sử bản dựng: xem lại, dùng lại, xoá một bản
on('GET', '/api/films/:slug/versions/:id/:name', (req, q, m, res) => {
  const f = versions.file(m.slug, m.id);
  const n = versions.list(m.slug).find((x) => x.id === m.id)?.n;
  serveFile(req, res, f, { download: q.get('dl') === '1', name: `${outName(films.get(m.slug))}${n ? ` - ban ${n}` : ''}.mp4` });
  return undefined;
});
on('POST', '/api/films/:slug/versions/:id/use', async (req, q, m) => {
  notBusy(m.slug);
  const r = versions.use(m.slug, m.id);
  const t = await thumb.auto(m.slug, films.get(m.slug), r.final); // ảnh thumbnail theo bản vừa chọn
  if (t) console.log(`${m.slug}: ${t}`);
  return { ...filmDetail(m.slug), restored: r.restored, sameSource: r.sameSource };
});
on('DELETE', '/api/films/:slug/versions/:id', (req, q, m) => { notBusy(m.slug); versions.remove(m.slug, m.id); return filmDetail(m.slug); });
// file trong thư mục phim cho trang xem: video thành phẩm, ảnh duyệt, lời đọc từng câu, logo
on('GET', '/api/films/:slug/file', (req, q, m, res) => {
  const p = P(m.slug);
  const what = String(q.get('p') ?? '');
  let f;
  if (what === 'video') { f = films.getStatus(m.slug).file; if (!f) throw new HttpError(404, 'Chưa có phim.'); }
  else if (what === 'logo') f = films.get(m.slug).logoPath;
  else if (what === 'music') f = films.get(m.slug).musicPath;
  else if (what === 'voice-upload') f = path.join(voiceUpload.dirOf(m.slug), 'rec.wav');
  else if (what === 'thumbnail') f = thumb.thumbPath(m.slug);
  else if (/^stills\/s_[\d.]+\.jpg$/.test(what)) f = within(p.stills, what.slice(7));
  else if (/^voice\/[\w-]+$/.test(what)) f = within(path.join(p.voice, 'final'), `${what.slice(6)}.wav`);
  else throw new HttpError(400, 'Không hỗ trợ.');
  if (!f) throw new HttpError(404, 'Không thấy file.');
  serveFile(req, res, f, { download: q.get('dl') === '1' });
  return undefined;
});
on('POST', '/api/films/:slug/reveal', async (req, q, m) => {
  const st = films.getStatus(m.slug);
  const f = st.output && exists(st.output) ? st.output : null;
  if (!f) throw new HttpError(404, 'Chưa có phim thành phẩm.');
  if (hidden()) {
    if (!(await openOnDesktop('explorer.exe', `/select,"${f}"`))) throw new HttpError(409, NO_USER);
  } else if (IS_WIN) spawn('explorer.exe', [`/select,${f}`], { detached: true, stdio: 'ignore' }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [path.dirname(f)], { detached: true, stdio: 'ignore' }).unref();
  return { ok: true };
});
on('POST', '/api/films/:slug/suggest', async (req, q, m) => {
  needClaude();
  return { description: await pipeline.describe(m.slug) };
});

// ───────── thống kê token AI (để ước lượng tài khoản Claude cho các TW)
const filmTitle = (slug) => { try { const f = films.get(slug); return { title: f.title, product: f.product }; } catch { return slug ? { title: `${slug} (đã xoá)`, product: '' } : null; } };
on('GET', '/api/usage', (req, q) => usage.summary({ days: Math.max(0, Math.min(3650, +(q.get('days') ?? 0) || 0)), titleOf: filmTitle }));
// % hạn mức gói Claude hiện tại của tài khoản đang đăng nhập (đo bằng một câu Haiku rất ngắn; giữ 2 phút để mở trang liên tục không tốn)
on('GET', '/api/usage/limits', async (req, q) => {
  const a = ai.authStatus();
  if (!a.installed || !a.loggedIn) return { plan: null, now: null };
  const key = usage.planKey({ type: a.plan, tier: a.tier });
  const now = await ai.planLimits({ maxAgeMs: q.get('fresh') === '1' ? 0 : 120000 });
  return { plan: key, label: usage.planLabel(key), convertible: usage.PLANS.some((x) => x.key === key), now };
});
on('GET', '/api/usage.csv', (req, q, m, res) => {
  const data = Buffer.from(usage.csv(filmTitle), 'utf8');
  res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-length': data.length, 'cache-control': 'no-store', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`thong-ke-token-${new Date().toISOString().slice(0, 10)}.csv`)}` });
  res.end(data);
});

on('GET', '/api/job', (req, q) => jobs.snapshot(+(q.get('from') ?? 0) || 0));
on('POST', '/api/job/stop', async (req) => { const b = await body(req); return { stopped: jobs.stop(b.id) }; });
on('GET', '/api/jobs/recent', () => jobs.recent(20));

// ───────── giọng đọc
on('GET', '/api/voices', () => ({ voices: voices.all().map((v) => ({ ...v, sample: v.kind === 'clone' ? exists(voices.samplePath(v.id)) : exists(presetSample(v.id)) })), regions: voices.REGION_LABEL, sampleText: voices.SAMPLE_TEXT }));
// file mẫu clone: tải lên thành bản nháp → chọn đoạn 3–8 giây + mức khử ồn, nghe thử → clone (voice-sample.mjs)
on('POST', '/api/voices/draft', async (req, q) => {
  const file = fileName(q);
  if (!UPLOAD_EXT.voice.test(file)) throw new HttpError(400, 'File mẫu phải là âm thanh: wav, mp3, m4a, flac, ogg, aac.');
  const tmp = path.join(voicesDir(), '.tai-len', `${crypto.randomBytes(6).toString('hex')}${path.extname(file).toLowerCase()}`);
  await receive(req, tmp, LIMIT.voice);
  try { return { ...(await voiceSample.createDraft(tmp, { name: file })), denoiseOptions: voiceSample.DENOISE, min: voiceSample.MIN, max: voiceSample.MAX }; }
  finally { fs.rmSync(tmp, { force: true }); }
});
on('POST', '/api/voices/draft/:token/preview', async (req, q, m) => voiceSample.preview(m.token, await body(req)));
on('GET', '/api/voices/draft/:token/audio', (req, q, m, res) => serveFile(req, res, voiceSample.audioPath(m.token, q.get('p'))));
on('DELETE', '/api/voices/draft/:token', (req, q, m) => { voiceSample.remove(m.token); return { ok: true }; });

on('POST', '/api/voices', async (req, q) => {
  const name = String(q.get('label') ?? '').trim();
  if (!name) throw new HttpError(400, 'Đặt tên cho giọng.');
  if (voices.all().some((v) => v.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, `Đã có giọng tên "${name}".`);
  if (q.get('draft')) { // clone từ bản nháp đã chọn đoạn — không có body
    const draft = { token: q.get('draft'), start: q.get('start'), end: q.get('end'), denoise: q.get('denoise') };
    voiceSample.checkParams(draft.token, draft); // báo lỗi ngay trên trang, không đợi tới lượt chạy
    const opts = { draft, name, gender: q.get('gender'), region: q.get('region'), note: q.get('note') ?? '' };
    return jobs.enqueue({ kind: 'clone', title: `Clone giọng: ${name}`, run: async ({ log, signal }) => {
      try { return await jobs.lane('voice', () => voices.createClone(opts, { log, signal }), { signal }); } finally { voiceSample.remove(draft.token); }
    } });
  }
  const file = fileName(q);
  if (!UPLOAD_EXT.voice.test(file)) throw new HttpError(400, 'File mẫu phải là âm thanh: wav, mp3, m4a, flac.');
  const tmp = path.join(voicesDir(), '.tai-len', `${crypto.randomBytes(6).toString('hex')}${path.extname(file).toLowerCase()}`);
  await receive(req, tmp, LIMIT.voice);
  const opts = { file: tmp, name, gender: q.get('gender'), region: q.get('region'), note: q.get('note') ?? '' };
  return jobs.enqueue({ kind: 'clone', title: `Clone giọng: ${name}`, run: async ({ log, signal }) => {
    try { return await jobs.lane('voice', () => voices.createClone(opts, { log, signal }), { signal }); } finally { fs.rmSync(tmp, { force: true }); }
  } });
});
// giọng mặc định nữ/nam. Phim đang theo giọng mặc định mà đã có lời đọc được giữ giọng cũ (films.pinVoice)
on('PUT', '/api/voices/defaults', async (req) => {
  const b = await body(req);
  const old = voices.defaults();
  const next = voices.setDefaults(b);
  const pinned = ['nu', 'nam'].reduce((n, g) => n + (old[g] !== next[g] ? films.pinVoice(g, old[g]) : 0), 0);
  return { defaults: next, pinned };
});
// sửa thông tin giọng: giọng có sẵn chỉ sửa phong cách; giọng clone sửa tên, giới tính, vùng miền, phong cách
on('PUT', '/api/voices/:id', async (req, q, m) => voices.updateVoice(decodeURIComponent(m.id), await body(req)));
on('DELETE', '/api/voices/:id', (req, q, m) => {
  const id = decodeURIComponent(m.id);
  const d = voices.defaults();
  if (d.nu === id || d.nam === id) throw new HttpError(409, 'Giọng này đang là giọng mặc định — chọn giọng mặc định khác trước khi xoá.');
  const used = films.list().filter((f) => films.get(f.slug).voice === id);
  if (used.length) throw new HttpError(409, `Giọng đang dùng ở ${used.length} phim (${used.slice(0, 3).map((f) => f.title).join(', ')}…) — đổi giọng các phim đó trước.`);
  voices.deleteClone(id);
  return { ok: true };
});
on('GET', '/api/voices/:id/sample', (req, q, m, res) => {
  const id = decodeURIComponent(m.id);
  serveFile(req, res, id.startsWith('clone:') ? voices.samplePath(id) : presetSample(id));
});
// nghe thử giọng có sẵn: VieNeu đọc câu mẫu cho TẤT CẢ giọng còn thiếu trong một lần, lưu lại dùng mãi.
// Việc này xếp đầu hàng (front) và không xếp trùng; trả kèm tên việc đang chạy để trang báo người dùng phải chờ.
const enqueueSamples = (by) => jobs.findActive('sample') ?? jobs.enqueue({ kind: 'sample', by, front: true, title: 'Đọc câu mẫu cho các giọng có sẵn', run: (ctx) => jobs.lane('voice', () => voices.makePresetSamples(ctx), ctx) });
on('POST', '/api/voices/:id/sample', (req, q, m) => {
  const id = decodeURIComponent(m.id);
  if (exists(presetSample(id))) return { ready: true };
  const j = enqueueSamples('web');
  const cur = jobs.snapshot(Number.MAX_SAFE_INTEGER).current;
  return { ...j, ready: false, behind: cur && cur.kind !== 'sample' ? cur.title : null };
});

// ───────── thiết lập
on('GET', '/api/settings', async () => ({
  settings: settings(), hfHome: hfHome(), ai: ai.aiConfig(), roles: ai.ROLES, models: ai.MODELS, efforts: ai.EFFORTS,
  machine: await machineInfo(), vieneu: { python: VIENEU_PY(), ok: !!VIENEU_PY() && exists(VIENEU_PY()) },
  figma: figma.status(), drive: drive.status(), vimeo: vimeo.status(), youtube: youtube.status(), telegram: telegram.status(),
  autostart: { ...autostart.status(), boot: autostart.bootStatus() }, assets: assets.status(),
  tools: { ffmpeg: !!which('ffmpeg'), git: !!which('git'), claude: !!ai.BIN() },
  url: `http://localhost:${PORT}`,
  capacity: capacity.info(), // Beta — số phim dựng cùng lúc: thiết lập + đề xuất theo máy
}));
on('PUT', '/api/settings', async (req) => { const r = saveSettings(await body(req)); jobs.kick(); return r; });
on('PUT', '/api/settings/ai', async (req) => ai.saveAiConfig(await body(req)));
on('POST', '/api/assets/sync', () => jobs.enqueue({ kind: 'assets', title: 'Cập nhật kho logo/intro/outro', run: ({ log }) => assets.sync({ log }) }));
on('GET', '/api/assets/logo/:file', (req, q, m, res) => { const f = assets.logoPath(decodeURIComponent(m.file)); if (!f) throw new HttpError(404, 'Không có logo.'); serveFile(req, res, f); });

// ───────── cập nhật ứng dụng (GitHub Release)
on('GET', '/api/update', (req, q) => updater.check({ fresh: q.get('fresh') === '1' }));
on('POST', '/api/update/apply', () => {
  if (jobs.busy()) throw new HttpError(409, 'Đang có việc chạy hoặc đang chờ — đợi xong (hoặc bấm Dừng) rồi cập nhật.');
  return jobs.enqueue({ kind: 'update', title: 'Cập nhật ứng dụng', run: (ctx) => updater.apply(ctx) });
});

on('POST', '/api/drive/client', async (req) => { drive.saveClient(await body(req)); return drive.status(); });
on('POST', '/api/drive/connect', async (req) => { const b = await body(req); return { url: drive.authUrl(PORT, '#/settings', { read: !!b.read }) }; });
on('GET', '/api/drive/callback', async (req, q, m, res) => {
  let back = '#/settings', err = '';
  try { back = await drive.handleCallback(q); } catch (e) { err = e.message; back = e.back ?? back; }
  res.writeHead(302, { location: `/${back}${err ? `${back.includes('?') ? '&' : '?'}loi=${encodeURIComponent(err)}` : ''}` });
  res.end();
});
on('POST', '/api/drive/disconnect', async () => { await drive.disconnect(); return drive.status(); });
on('POST', '/api/drive/forget', () => { drive.forgetClient(); return drive.status(); });

on('POST', '/api/vimeo/token', async (req) => vimeo.setToken((await body(req)).token));
on('PUT', '/api/vimeo/defaults', async (req) => vimeo.setDefaults(await body(req)));
on('POST', '/api/vimeo/disconnect', () => vimeo.disconnect());

// YouTube: OAuth dùng chung client Google với Drive, token riêng (kênh có thể ở tài khoản khác)
on('POST', '/api/youtube/connect', () => ({ url: youtube.authUrl(PORT, '#/settings') }));
on('GET', '/api/youtube/callback', async (req, q, m, res) => {
  let back = '#/settings', err = '';
  try { back = await youtube.handleCallback(q); } catch (e) { err = `YouTube: ${e.message}`; back = e.back ?? back; }
  res.writeHead(302, { location: `/${back}${err ? `${back.includes('?') ? '&' : '?'}loi=${encodeURIComponent(err)}` : ''}` });
  res.end();
});
on('PUT', '/api/youtube/defaults', async (req) => youtube.setDefaults(await body(req)));
on('POST', '/api/youtube/disconnect', async (req) => youtube.disconnect((await body(req))?.channelId));
on('GET', '/api/youtube/playlists', async (req, q) => ({ playlists: await youtube.playlists(q.get('channel') ?? '', { fresh: q.get('fresh') === '1' }) }));

on('POST', '/api/telegram/token', async (req) => telegram.setToken((await body(req)).token));
on('POST', '/api/telegram/notify', async (req) => telegram.setNotify(await body(req)));
on('POST', '/api/telegram/test', () => telegram.sendTest());
on('POST', '/api/telegram/unlink', () => telegram.unlink());
on('POST', '/api/telegram/forget', () => telegram.forget());

on('POST', '/api/autostart', async (req) => {
  const b = await body(req);
  if (b.boot === true) return autostart.bootEnable();
  if (b.boot === false) return autostart.bootDisable();
  return b.on ? autostart.enable() : autostart.disable();
});

// ───────── máy chủ
function guard(req) {
  const host = String(req.headers.host ?? '');
  if (!HOSTS.has(host)) throw new HttpError(403, 'Chỉ mở được qua http://localhost:' + PORT);
  const origin = req.headers.origin;
  if (origin && !ORIGINS.has(origin)) throw new HttpError(403, 'Yêu cầu từ trang khác bị chặn.');
  if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-phim'] !== '1') throw new HttpError(403, 'Thiếu header x-phim.');
}

function staticFile(req, res, pathname) {
  if (!exists(DIST)) {
    res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
    return res.end('<meta charset="utf-8"><p style="font:14px Inter,Arial;padding:24px">Chưa build giao diện. Chạy <b>setup.cmd</b> (hoặc <code>npm run build:web</code>) rồi tải lại trang.</p>');
  }
  let f = within(DIST, decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html');
  if (!exists(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  const isAsset = f.includes(`${path.sep}assets${path.sep}`);
  const type = TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream';
  const data = fs.readFileSync(f);
  res.writeHead(200, {
    'content-type': type, 'content-length': data.length, 'cache-control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
    ...(type.startsWith('text/html') ? { 'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'" } : {}),
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

async function handle(req, res) {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  try {
    guard(req);
    if (!u.pathname.startsWith('/api/')) {
      if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'Không hỗ trợ.');
      return staticFile(req, res, u.pathname);
    }
    for (const r of routes) {
      if (r.method !== req.method && !(r.method === 'GET' && req.method === 'HEAD')) continue;
      const m = r.re.exec(u.pathname);
      if (!m) continue;
      const out = await r.fn(req, u.searchParams, m.groups ?? {}, res);
      if (out !== undefined && !res.headersSent) send(res, 200, out);
      return;
    }
    throw new HttpError(404, 'Không có API này.');
  } catch (e) {
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) send(res, status, { error: String(e.message ?? e), hint: e.hint ?? '' });
    else res.destroy();
  }
}

export function main() {
  explainFetchErrors(); // "fetch failed" → kèm máy chủ đích và mã lỗi (bẫy #79)
  const server = http.createServer((req, res) => { handle(req, res); });
  server.requestTimeout = 0; // tải video nguồn lớn
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') { console.error(`Cổng ${PORT} đang bận — ${APP_NAME} đã chạy rồi? Mở http://localhost:${PORT}`); process.exit(2); }
    throw e;
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`${APP_NAME} ${VERSION}: http://localhost:${PORT}`);
    listenLegacy({ ports: LEGACY_PORTS, target: PORT, health });
    telegram.init({ port: PORT, runFilm, filmDetail });
    if (process.env.PHIM_AUTOSTART === '1') telegram.bootNotice();
    // máy mới cài: sinh sẵn câu mẫu các giọng để "Nghe thử" phát ngay, không phải chờ việc dựng phim
    const py = VIENEU_PY();
    if (py && exists(py) && voices.missingPresetSamples().length) enqueueSamples('auto');
    // lần dựng phim trước khi có thống kê token: nhập lại từ transcript của Claude Code (chỉ phiên chưa có)
    try { const n = usage.importTranscripts(); if (n) console.log(`Thống kê token: nhập ${n} lần gọi AI cũ từ transcript Claude Code.`); } catch (e) { console.error('Không nhập được transcript:', e.message); }
    // kho logo và bản ứng dụng mới trên GitHub: hỏi sau khi mở 20 giây, rồi 6 giờ một lần (chỉ đọc, không tự tải)
    const poll = () => { assets.checkRemote(); updater.check().catch(() => {}); };
    setTimeout(poll, 20000).unref();
    setInterval(poll, 6 * 3600e3).unref();
  });
  jobs.onFinish((j, log) => telegram.jobFinished(j, log));
  const stop = () => { console.log('Dừng máy chủ…'); jobs.stop(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return server;
}

if (isMain(import.meta.url)) main();
