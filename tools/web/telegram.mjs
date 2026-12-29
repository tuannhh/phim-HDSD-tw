// Bot Telegram của TW Film Agent: điều khiển từ xa + báo xong/lỗi lên điện thoại (cách làm giống Xưởng phim).
// - Máy chủ tự hỏi Telegram có tin mới không (getUpdates, long polling) → không mở cổng, không cần IP tĩnh.
// - Cấu hình theo MÁY: <thư mục cấu hình>/telegram.json (quyền 600, chứa mã bot — không đưa lên GitHub):
//     { token, botName, chatId, chatName, code, notify: { done, error, boot }, offset }
// - Liên kết: gửi "/start <mã 6 số>" (mã hiện ở trang Thiết lập) → chat đó thành chủ bot; chat khác bị bỏ qua.
// - Lệnh chạy cùng hàng đợi/kiểm tra với trang web (gọi thẳng runFilm của máy chủ).
// - Nút bấm mang mã ngắn của phim (8 ký tự băm của mã phim) vì callback_data tối đa 64 byte.
import { APP_NAME } from '../channel.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { CONF_DIR, PORT } from '../config.mjs';
import { run as runCmd, P, exists } from '../lib.mjs';
import * as films from '../films.mjs';
import * as jobs from '../jobs.mjs';
import * as voices from '../voices.mjs';
import * as script from '../steps/script.mjs';
import * as assets from '../assets.mjs';
import * as pipeline from '../pipeline.mjs';
import { KINDS, isScenes, kindOf } from '../kinds.mjs';
import { scan as adScan, TYPE_LABEL as AD_LABEL } from '../ad-rules.mjs';

const FILE = path.join(CONF_DIR, 'telegram.json');
const BASE = process.env.PHIM_TELEGRAM_BASE || 'https://api.telegram.org';
const VIDEO_MAX = 49 * 1024 * 1024; // bot chỉ được gửi file ≤ 50 MB
const TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/;
const NOTIFY_DEFAULT = { done: true, error: true, boot: true };
const COMMANDS = [
  ['phim', 'Danh sách phim gần đây'],
  ['moi', 'Tạo phim mới (hỏi từng bước)'],
  ['trangthai', 'Việc đang chạy và hàng đợi'],
  ['dung', 'Dừng việc đang chạy'],
  ['giup', 'Các lệnh'],
];
const HELP = [
  'Các lệnh:',
  '/phim — danh sách phim, bấm vào phim để dựng, xem, góp ý sửa, đổi giọng, đẩy Drive/Vimeo/YouTube',
  '/moi — tạo phim mới: chọn loại phim (Hướng dẫn sử dụng / Giới thiệu tính năng mới), rồi hỏi sản phẩm, tên phim, nguồn (link Google Drive hoặc thư mục trên máy), tư liệu, giọng, phụ đề',
  '   hoặc một dòng (phim HDSD): /moi Sản phẩm | Tên phim | link Drive nguồn | link help (tuỳ chọn)',
  '/trangthai — việc đang chạy',
  '/dung — dừng việc đang chạy',
].join('\n');

let ctx = { runFilm: null };
let gen = 0, polling = false, lastError = '', abort = null;
const waiting = new Map(); // chatId → { kind, ... } đang chờ người dùng gõ

const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
const write = (c) => {
  fs.mkdirSync(CONF_DIR, { recursive: true, mode: 0o700 });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(c, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
  return c;
};
const update = (patch) => write({ ...read(), ...patch });
const newCode = () => String(crypto.randomInt(100000, 1000000));
const sleep = (ms, signal) => new Promise((ok) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
class TgError extends Error { constructor(msg, code) { super(msg); this.code = code; this.status = code >= 400 && code < 600 ? code : 400; } }

async function call(method, params = {}, { token = read().token, timeout = 20000, form = null } = {}) {
  if (!token) throw new TgError('Chưa có mã bot Telegram.', 400);
  const signal = AbortSignal.timeout(timeout);
  const r = await fetch(`${BASE}/bot${token}/${method}`, form ? { method: 'POST', body: form, signal } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params), signal });
  const j = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
  if (!j.ok) throw new TgError(j.description || `Telegram báo lỗi ${r.status}`, j.error_code ?? r.status);
  return j.result;
}

// ───────── trang Thiết lập
export function status() {
  const c = read();
  return { configured: !!c.token, bot: c.botName ?? '', linked: !!c.chatId, chatName: c.chatName ?? '', code: c.token && !c.chatId ? c.code : '', notify: { ...NOTIFY_DEFAULT, ...c.notify }, polling, error: lastError };
}
export async function setToken(raw) {
  const token = String(raw ?? '').trim();
  if (!TOKEN_RE.test(token)) throw new TgError('Mã bot không đúng dạng. Mã do @BotFather gửi có dạng 123456789:ABC… (số, dấu hai chấm, rồi một chuỗi dài).', 400);
  let me;
  try { me = await call('getMe', {}, { token }); } catch (e) { throw new TgError(e.code === 401 || e.code === 404 ? 'Telegram không nhận mã bot này — chép lại mã từ @BotFather.' : `Không gọi được Telegram: ${e.message}`, 400); }
  const old = read();
  const same = old.token === token;
  write({ ...old, token, botName: me.username, chatId: same ? old.chatId : null, chatName: same ? old.chatName : '', code: newCode(), offset: same ? old.offset : 0 });
  await call('setMyCommands', { commands: COMMANDS.map(([command, description]) => ({ command, description })) }, { token }).catch(() => {});
  restart();
  return status();
}
export function setNotify(n) {
  const cur = { ...NOTIFY_DEFAULT, ...read().notify };
  for (const k of Object.keys(NOTIFY_DEFAULT)) if (typeof n?.[k] === 'boolean') cur[k] = n[k];
  update({ notify: cur });
  return status();
}
export function unlink() { update({ chatId: null, chatName: '', code: newCode() }); return status(); }
export function forget() { gen++; abort?.abort(); polling = false; lastError = ''; fs.rmSync(FILE, { force: true }); return status(); }
export async function sendTest() {
  const c = read();
  if (!c.chatId) throw new TgError('Chưa liên kết — mở bot trên Telegram và gửi mã liên kết trước.', 400);
  await call('sendMessage', { chat_id: c.chatId, text: `✓ ${APP_NAME} trên máy ${os.hostname()} gửi thử. Gõ /giup để xem các lệnh.` });
  return status();
}

// ───────── gửi tin
const kb = (rows) => (rows?.length ? { reply_markup: { inline_keyboard: rows } } : {});
const btn = (text, data) => ({ text, callback_data: data });
async function say(chatId, text, rows = null) {
  const parts = [];
  let cur = '';
  for (const line of String(text).split('\n')) {
    if (cur && (cur + '\n' + line).length > 3800) { parts.push(cur); cur = ''; }
    cur = cur ? `${cur}\n${line}` : line.slice(0, 3800);
  }
  parts.push(cur || '…');
  for (const [i, p] of parts.entries())
    await call('sendMessage', { chat_id: chatId, text: p, disable_web_page_preview: true, ...(i === parts.length - 1 ? kb(rows) : {}) }).catch((e) => { lastError = `Gửi tin lỗi: ${e.message}`; });
}
async function notify(kind, text, rows) {
  const c = read();
  if (!c.token || !c.chatId || !{ ...NOTIFY_DEFAULT, ...c.notify }[kind]) return;
  await say(c.chatId, text, rows);
}
async function sendFile(method, field, chatId, file, extra = {}, type = '') {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  for (const [k, v] of Object.entries(extra)) form.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  form.append(field, await fs.openAsBlob(file, type ? { type } : {}), path.basename(file));
  return call(method, {}, { form, timeout: 10 * 60000 });
}

/** bản ≤ 49 MB để gửi qua Telegram (nén lại nếu cần, giữ trong thư mục phim) */
async function phoneFile(slug, file) {
  const st = fs.statSync(file);
  if (st.size <= VIDEO_MAX) return file;
  const small = path.join(P(slug).out, '.telegram.mp4');
  if (exists(small)) { const s2 = fs.statSync(small); if (s2.mtimeMs > st.mtimeMs && s2.size <= VIDEO_MAX) return small; }
  let sec = 120;
  await runCmd('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { onLine: (l) => { sec = parseFloat(l) || sec; } });
  for (const k of [1, 0.85, 0.7]) {
    const v = Math.max(600, Math.floor(((46 * 8 * 1024 * 1024) / sec / 1000) * k) - 128);
    const code = await runCmd('ffmpeg', ['-y', '-v', 'error', '-i', file, '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', `${v}k`, '-maxrate', `${Math.floor(v * 1.4)}k`, '-bufsize', `${v * 2}k`, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', small], { onLine: () => {} });
    if (code === 0 && fs.statSync(small).size <= VIDEO_MAX) return small;
  }
  throw new TgError('Nén phim vẫn quá 50 MB — không gửi được qua Telegram. Mở trang ứng dụng trên máy để lấy phim.', 413);
}

// ───────── phim
const sk = (slug) => crypto.createHash('sha1').update(String(slug)).digest('base64url').slice(0, 8);
const bySk = (k) => films.list().find((f) => sk(f.slug) === k) ?? null;
const STATE = { draft: 'Nháp', queued: 'Đang chờ', running: 'Đang chạy', done: 'Đã dựng', error: 'Lỗi', stopped: 'Đã dừng' };
const filmButtons = (slug, state) => {
  const k = sk(slug);
  const rows = [[btn(state === 'done' ? '▶ Dựng lại' : '▶ Dựng phim', `f:${k}:make`)]];
  if (state === 'done') rows[0].push(btn('🎬 Gửi phim', `f:${k}:send`));
  rows.push([btn('✍ Góp ý sửa', `f:${k}:fix`), btn('🔊 Đổi giọng', `f:${k}:voice`)]);
  rows.push([btn('📝 Kịch bản', `f:${k}:script`), btn('☁ Drive', `f:${k}:drive`), btn('Vimeo', `f:${k}:vimeo`), btn('YouTube', `f:${k}:youtube`)]);
  return rows;
};
async function filmView(chatId, slug) {
  const s = films.summary(slug);
  const f = films.get(slug);
  const pub = pipeline.publishInfo(slug);
  const lines = [
    `🎞 ${s.title}`, `Loại phim: ${kindOf(f).label}`, `Sản phẩm: ${s.product || '(không)'}`, `Trạng thái: ${STATE[s.state] ?? s.state}${s.step ? ` — ${s.step}` : ''}`,
    s.duration ? `Thời lượng: ${Math.floor(s.duration / 60)} phút ${Math.round(s.duration % 60)} giây` : '',
    `Giọng: ${voices.labelOf(f.voice || 'nu')}`,
    s.error ? `Lỗi gần nhất: ${s.error.slice(0, 300)}` : '',
    pub.drive?.mp4?.link ? `Drive: ${pub.drive.mp4.link}` : '', pub.vimeo?.link ? `Vimeo: ${pub.vimeo.link}` : '',
    pub.youtube?.link ? `YouTube: ${pub.youtube.link}` : '',
  ].filter(Boolean);
  await say(chatId, lines.join('\n'), filmButtons(slug, s.state));
}
async function listView(chatId) {
  const list = films.list().slice(0, 12);
  if (!list.length) return say(chatId, 'Chưa có phim nào. Gõ /moi để tạo phim mới.');
  await say(chatId, 'Phim gần đây (bấm để mở):', list.map((f) => [btn(`${f.state === 'done' ? '✓' : f.state === 'error' ? '✗' : '•'} ${f.kind === 'tinh-nang' ? '[Tính năng] ' : isScenes(f) ? `[${kindOf(f).label}] ` : ''}${f.title}${f.product ? ` — ${f.product}` : ''}`.slice(0, 60), `f:${sk(f.slug)}:view`)]));
}
function statusText() {
  const s = jobs.snapshot(Number.MAX_SAFE_INTEGER);
  const out = [];
  if (s.running.length) out.push(`▶ Đang chạy (${s.running.length}; tối đa ${s.limit.limit} phim cùng lúc):`, ...s.running.map((r) => `• ${r.title}${r.step ? `\n   ${r.step}` : ''}${r.waiting ? `\n   ⏳ ${r.waiting}` : ''}`));
  else out.push('Không có việc nào đang chạy.');
  if (s.queue.length) out.push(`Hàng đợi (${s.queue.length}):`, ...s.queue.map((q, i) => `${i + 1}. ${q.title}`));
  if (!s.current && s.last) out.push(`Việc gần nhất: ${s.last.title} — ${s.last.state === 'done' ? 'xong' : s.last.state === 'error' ? `lỗi: ${s.last.error?.slice(0, 200)}` : s.last.state}`);
  return out.join('\n');
}
const start = (chatId, slug, action, opts = {}) => {
  const j = ctx.runFilm(slug, action, { ...opts, by: 'telegram' });
  const s = jobs.snapshot(Number.MAX_SAFE_INTEGER);
  const later = s.running.filter((r) => !jobs.LIGHT.has(r.kind)).length >= s.limit.limit;
  return say(chatId, `Đã thêm vào hàng đợi: ${j.title}${later ? ` (đang dựng đủ ${s.limit.limit} phim cùng lúc — chờ tới lượt)` : ''}. Xong sẽ báo vào đây.`);
};

// ───────── tạo phim mới (hỏi từng bước)
const ask = (chatId, st) => waiting.set(chatId, { ...st, at: Date.now() });
const waitingFor = (chatId) => { const w = waiting.get(chatId); if (w && Date.now() - w.at > 30 * 60000) { waiting.delete(chatId); return null; } return w ?? null; };
// lời nhắc theo loại phim (mỗi loại một nhánh hỏi)
const SOURCE_ASK = {
  hdsd: 'Nguồn phim: dán link Google Drive (thư mục/file chứa bản quay màn hình + kịch bản) hoặc đường dẫn thư mục trên máy.',
  'tinh-nang': 'Nguồn phim: dán link Google Drive hoặc đường dẫn thư mục trên máy chứa video quay màn hình và/hoặc ảnh chụp màn hình (png, jpg — kể cả ảnh xuất từ Figma), kèm kịch bản nếu có.',
};
const DEFAULTS_TEXT = {
  hdsd: 'Mặc định: 16:9 Full HD, có intro/outro MISA, tag Dữ liệu mẫu, không nhạc nền.',
  'tinh-nang': 'Mặc định: 16:9 Full HD, không intro (chỉ outro MISA), tag Dữ liệu minh họa, che mọi thông tin định danh, không nhạc nền. Lời đọc theo quy tắc phim tính năng mới (không dùng từ ngữ quảng cáo).',
};
const SUBS = { none: 'Không có phụ đề', burn: 'In phụ đề lên hình', srt: 'Kèm file phụ đề .srt' };
// phim Sự kiện, PR cần duyệt bảng phân cảnh trên trang web nên không tạo từ Telegram
const typeButtons = () => [Object.values(KINDS).filter((k) => !k.scenes).map((k) => btn(k.label, `n:type:${k.id}`))];

async function newStep(chatId, w, input) {
  const v = String(input ?? '').trim();
  if (w.step === 'type') {
    if (!KINDS[v]) return say(chatId, 'Chọn loại phim:', typeButtons());
    ask(chatId, { ...w, filmKind: v, step: 'product' });
    return say(chatId, `Phim ${KINDS[v].label.toLowerCase()}. ${KINDS[v].desc}
Tên sản phẩm? (ví dụ: AMIS Lịch, CRM, AMIS Kế toán; gõ - để bỏ qua)`);
  }
  if (w.step === 'product') {
    if (!v) return say(chatId, 'Nhập tên sản phẩm (ví dụ: AMIS Lịch), hoặc gõ - để bỏ qua.');
    if (v === '-') { ask(chatId, { ...w, product: '', step: 'title' }); return say(chatId, 'Không ghi sản phẩm. Tên phim?'); }
    const lg = assets.logoFor(v);
    ask(chatId, { ...w, product: v, step: 'title' });
    return say(chatId, `${lg ? '✓ Có logo sản phẩm trong kho.' : `! Kho logo chưa có logo cho tên này — ${kindOf({ kind: w.filmKind }).intro ? 'intro chỉ hiện chữ' : 'thẻ tiêu đề không có logo'}.`}\n${w.filmKind === 'tinh-nang' ? 'Tên phim? (tên tính năng + ngắn gọn lợi ích, ví dụ: Kiểm tra bận rảnh, tìm giờ họp phù hợp chỉ với một thao tác)' : 'Tên phim?'}`);
  }
  if (w.step === 'title') {
    if (!v) return say(chatId, 'Nhập tên phim.');
    // phim tính năng: tên phim vi phạm quy định quảng cáo → không nhận, hỏi lại (ứng dụng sẽ từ chối dựng phim có tên này)
    const bad = kindOf({ kind: w.filmKind }).adBlock ? adScan(v) : [];
    if (bad.length) return say(chatId, `✗ Tên phim vi phạm quy định quảng cáo: ${bad.map((i) => `"${i.term}" (${AD_LABEL[i.type]})`).join(', ')} — ${bad[0].hint}.
Phim có tên này sẽ bị từ chối dựng. Nhập lại tên phim:`);
    ask(chatId, { ...w, title: v, step: 'source' });
    return say(chatId, SOURCE_ASK[w.filmKind] ?? SOURCE_ASK.hdsd);
  }
  if (w.step === 'source') {
    // phim tính năng: hỏi thêm release note / mô tả tính năng (AI viết lời từ đó khi chưa có kịch bản)
    if (w.filmKind === 'tinh-nang') {
      ask(chatId, { ...w, sourcePath: v, step: 'note' });
      return say(chatId, 'Dán release note / mô tả tính năng (vấn đề của khách hàng, tính năng giải quyết gì, lợi ích) để AI viết lời — hoặc bỏ qua nếu nguồn đã có kịch bản.', [[btn('Bỏ qua', 'n:note:-')]]);
    }
    ask(chatId, { ...w, sourcePath: v, step: 'help' });
    return say(chatId, 'Link trang help (để AI hiểu nghiệp vụ, hoặc sinh kịch bản nếu nguồn không có kịch bản)?', [[btn('Bỏ qua', 'n:help:-')]]);
  }
  if (w.step === 'note') {
    ask(chatId, { ...w, featureNote: v === '-' ? '' : String(input ?? '').slice(0, 20000), step: 'help' });
    return say(chatId, 'Link trang help của tính năng (tuỳ chọn)?', [[btn('Bỏ qua', 'n:help:-')]]);
  }
  if (w.step === 'help') {
    ask(chatId, { ...w, helpUrl: v === '-' ? '' : v, step: 'voice' });
    return say(chatId, 'Chọn giọng đọc:', [[btn('Nữ — Trúc Ly', 'n:voice:0'), btn('Nam — Hải Đăng', 'n:voice:1')], ...newVoices().slice(2).map((c, i) => [btn(`Giọng clone: ${c.name}`.slice(0, 60), `n:voice:${i + 2}`)])]);
  }
  if (w.step === 'voice') {
    const voice = newVoices()[+v]?.id ?? 'nu';
    ask(chatId, { ...w, voice, step: 'subs' });
    return say(chatId, 'Phụ đề:', [Object.entries(SUBS).map(([k, label]) => btn(label, `n:subs:${k}`))]);
  }
  if (w.step === 'subs') {
    const subtitles = SUBS[v] ? v : 'none';
    ask(chatId, { ...w, subtitles, step: 'confirm' });
    const fk = w.filmKind ?? 'hdsd';
    return say(chatId, ['Tạo phim:', `• Loại phim: ${KINDS[fk].label}`, `• Sản phẩm: ${w.product || '(không)'}`, `• Tên phim: ${w.title}`, `• Nguồn: ${w.sourcePath || '(chưa có)'}`,
      ...(fk === 'tinh-nang' ? [`• Release note: ${w.featureNote ? `${w.featureNote.slice(0, 80)}${w.featureNote.length > 80 ? '…' : ''}` : '(không)'}`] : []),
      `• Trang help: ${w.helpUrl || '(không)'}`, `• Giọng: ${voices.labelOf(w.voice)}`, `• Phụ đề: ${SUBS[subtitles]}`, DEFAULTS_TEXT[fk]].join('\n'),
      [[btn('✓ Tạo và dựng phim', 'n:go:make'), btn('Chỉ tạo', 'n:go:save')], [btn('Huỷ', 'n:go:cancel')]]);
  }
  return undefined;
}
async function newDone(chatId, how) {
  const w = waitingFor(chatId);
  waiting.delete(chatId);
  if (!w || w.kind !== 'new' || how === 'cancel') return say(chatId, 'Đã huỷ.');
  const f = films.create({ kind: w.filmKind ?? 'hdsd', product: w.product, title: w.title, sourcePath: w.sourcePath, helpUrl: w.helpUrl, featureNote: w.featureNote ?? '', voice: w.voice, options: { subtitles: w.subtitles ?? 'none' } });
  if (how === 'make') return start(chatId, f.slug, 'make');
  return filmView(chatId, f.slug);
}

// giọng khi tạo phim mới qua Telegram: nữ, nam mặc định + tối đa 6 giọng clone (nút mang số thứ tự — callback_data ≤ 64 byte)
const newVoices = () => [{ id: 'nu' }, { id: 'nam' }, ...voices.clones().slice(0, 6)];
// giọng gợi ý cho Telegram: 2 giọng mặc định + vài giọng có sẵn + giọng clone của đội
const voiceChoices = () => {
  const pick = ['Trúc Ly', 'Hải Đăng', 'Mai Anh', 'Ngọc Linh', 'Minh Đức', 'Thùy Dung', 'Minh Triết'];
  return [...voices.PRESETS.filter((v) => pick.includes(v.name)), ...voices.clones()];
};

// ───────── lệnh, nút, tin nhắn
async function command(chatId, text) {
  const [cmd0, ...rest] = text.trim().split(/\s+/);
  const cmd = cmd0.split('@')[0].toLowerCase();
  const arg = rest.join(' ');
  waiting.delete(chatId);
  if (cmd === '/start' || cmd === '/giup' || cmd === '/help') return say(chatId, HELP);
  if (cmd === '/phim') return listView(chatId);
  if (cmd === '/trangthai') return say(chatId, statusText());
  if (cmd === '/dung') return say(chatId, jobs.stop() ? 'Đã gửi lệnh dừng.' : 'Không có việc nào đang chạy.');
  if (cmd === '/moi') {
    if (arg.includes('|')) {
      const [product, title, sourcePath = '', helpUrl = ''] = arg.split('|').map((x) => x.trim());
      const f = films.create({ product, title, sourcePath, helpUrl, voice: 'nu' });
      return start(chatId, f.slug, 'make');
    }
    ask(chatId, { kind: 'new', step: 'type' });
    return say(chatId, 'Tạo phim mới. Chọn loại phim:', typeButtons());
  }
  return say(chatId, `Không hiểu lệnh ${cmd}.\n\n${HELP}`);
}

async function callback(q) {
  const chatId = q.message.chat.id;
  await call('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  const data = String(q.data ?? '');
  const [ns, a, b] = data.split(':');
  if (ns === 'n') {
    if (a === 'go') return newDone(chatId, b);
    const w = waitingFor(chatId);
    if (!w || w.kind !== 'new') return say(chatId, 'Phiên tạo phim đã hết hạn — gõ /moi để bắt đầu lại.');
    return newStep(chatId, w, b);
  }
  if (ns === 'v') { // đổi giọng: v:<mã ngắn phim>:<số thứ tự giọng>
    const f = bySk(a);
    if (!f) return say(chatId, 'Không thấy phim.');
    const v = voiceChoices()[+b];
    if (!v) return say(chatId, 'Giọng không còn.');
    films.update(f.slug, { voice: v.id });
    return start(chatId, f.slug, films.summary(f.slug).state === 'done' ? 'voice' : 'make');
  }
  if (ns !== 'f') return undefined;
  const f = bySk(a);
  if (!f) return say(chatId, 'Không thấy phim (có thể đã bị xoá).');
  if (b === 'view') return filmView(chatId, f.slug);
  if (['make', 'drive', 'vimeo', 'youtube'].includes(b)) return start(chatId, f.slug, b);
  if (b === 'fix') { ask(chatId, { kind: 'fix', slug: f.slug }); return say(chatId, `Gõ góp ý cần sửa cho "${f.title}" (ví dụ: "câu s4 zoom vào ô Mật khẩu", "che thêm email ở phút 1:20", "câu s2 đổi thành …"):`); }
  if (b === 'voice') {
    return say(chatId, `Chọn giọng mới cho "${f.title}" (chỉ sinh lại tiếng, giữ hình nếu được):`, voiceChoices().slice(0, 14).map((v, i) => [btn(`${v.kind === 'clone' ? 'Clone: ' : ''}${v.name} (${v.gender === 'nam' ? 'nam' : 'nữ'}, ${voices.REGION_LABEL[v.region] ?? ''})`.slice(0, 60), `v:${a}:${i}`)]));
  }
  if (b === 'script') {
    let lines = [];
    try { lines = script.speakable(f.slug); } catch { /* chưa có kịch bản */ }
    if (!lines.length) return say(chatId, 'Phim chưa có kịch bản.');
    return say(chatId, [`Kịch bản "${f.title}" (${lines.length} câu):`, ...lines.map((l) => `${l.id}. ${l.text}`), '', 'Muốn sửa lời: bấm "Góp ý sửa" và ghi rõ câu + nội dung mới.'].join('\n'), [[btn('✍ Góp ý sửa', `f:${a}:fix`)]]);
  }
  if (b === 'send') {
    const st = films.getStatus(f.slug);
    if (!st.file || !exists(st.file)) return say(chatId, 'Phim chưa có bản thành phẩm.');
    await say(chatId, 'Đang chuẩn bị phim để gửi…');
    const file = await phoneFile(f.slug, st.file);
    await sendFile('sendVideo', 'video', chatId, file, { caption: `${f.title}${f.product ? ` — ${f.product}` : ''}`, supports_streaming: 'true' }, 'video/mp4');
  }
  return undefined;
}

async function onText(chatId, text) {
  const w = waitingFor(chatId);
  if (!w) return say(chatId, 'Gõ /phim để xem danh sách phim, /moi để tạo phim mới, /giup để xem các lệnh.');
  if (w.kind === 'new') return newStep(chatId, w, text);
  if (w.kind === 'fix') { waiting.delete(chatId); return start(chatId, w.slug, 'fix', { note: text }); }
  return undefined;
}

async function handle(u) {
  const c = read();
  const msg = u.message, q = u.callback_query;
  const chatId = msg?.chat?.id ?? q?.message?.chat?.id;
  if (!chatId) return undefined;
  if (!c.chatId) {
    if (msg?.chat?.type !== 'private') return undefined;
    const code = /(\d{6})/.exec(msg.text ?? '')?.[1];
    if (code && code === c.code) {
      update({ chatId, chatName: [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || msg.from?.username || '', code: '' });
      return say(chatId, `✓ Đã liên kết với ${APP_NAME} trên máy ${os.hostname()}. Phim dựng xong hoặc lỗi sẽ báo vào đây.\n\n${HELP}`);
    }
    return say(chatId, 'Gửi mã liên kết 6 số hiện ở trang Thiết lập › Telegram của TW Film Agent (ví dụ: /start 123456).');
  }
  if (chatId !== c.chatId) return msg?.chat?.type === 'private' ? say(chatId, 'Đây là bot riêng — không nhận lệnh từ tài khoản này.') : undefined;
  try {
    if (q) return await callback(q);
    if (msg?.text?.startsWith('/')) return await command(chatId, msg.text);
    if (msg?.text) return await onText(chatId, msg.text);
  } catch (e) {
    return say(chatId, `✗ ${e.message}${e.hint ? `\n→ ${e.hint}` : ''}`);
  }
  return undefined;
}

async function loop(my) {
  polling = true;
  let wait = 0;
  while (my === gen) {
    const c = read();
    if (!c.token) break;
    abort = new AbortController();
    try {
      const ups = await fetch(`${BASE}/bot${c.token}/getUpdates`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ offset: c.offset || undefined, timeout: 50, allowed_updates: ['message', 'callback_query'] }),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(65000)]),
      }).then(async (r) => { const j = await r.json(); if (!j.ok) throw new TgError(j.description, j.error_code); return j.result; });
      if (my !== gen) break;
      for (const u of ups) {
        update({ offset: u.update_id + 1 }); // ghi trước khi xử lý → lệnh lỗi không bị chạy lại mãi
        handle(u).catch((e) => { lastError = e.message; });
      }
      lastError = ''; wait = 0;
    } catch (e) {
      if (my !== gen) break;
      if (e.code === 401 || e.code === 404) { lastError = 'Mã bot không còn hiệu lực — nhập lại mã ở trang Thiết lập.'; break; }
      lastError = e.code === 409 ? 'Có chương trình khác đang dùng bot này (vd Xưởng phim hoặc máy khác) — mỗi bot chỉ dùng cho một ứng dụng.' : `Mất kết nối Telegram: ${e.message}`;
      wait = Math.min(60000, wait ? wait * 2 : 3000);
      await sleep(e.code === 409 ? 30000 : wait, abort.signal);
    }
  }
  if (my === gen) polling = false;
}
function restart() { gen++; abort?.abort(); if (read().token) loop(gen); }

// ───────── thông báo
export function bootNotice() { notify('boot', `🟢 ${APP_NAME} đã chạy trên máy ${os.hostname()} (${new Date().toLocaleString('vi-VN')}). Trang: http://localhost:${PORT}`); }

export function jobFinished(j, log = []) {
  const dur = j.startedAt && j.endedAt ? Math.round((Date.parse(j.endedAt) - Date.parse(j.startedAt)) / 1000) : 0;
  const took = dur ? ` (${dur < 60 ? `${dur} giây` : `${Math.floor(dur / 60)} phút ${dur % 60} giây`})` : '';
  if (j.state === 'done' && j.result?.gate) { // phim Sự kiện, PR: chờ TW duyệt phân cảnh / ảnh
    return notify('done', `⏸ ${j.result.gate === 'images' ? 'Đã có ảnh từng cảnh' : 'Đã có bảng phân cảnh'}: ${j.title}${took}\nMời xem và duyệt ở tab Phân cảnh: http://localhost:${PORT}/#/phim/${encodeURIComponent(j.slug)}`, j.slug ? [[btn('Mở phim', `f:${sk(j.slug)}:view`)]] : null);
  }
  if (j.state === 'done' && j.result?.review) { // quay tự động: máy quay xong, chờ TW xem + duyệt trên trang phim
    return notify('done', `⏸ Đã quay xong: ${j.title}${took}
Mời xem bản quay của AI và duyệt (chọn tốc độ thao tác) trên trang phim: http://localhost:${PORT}/#/phim/${encodeURIComponent(j.slug)}`, j.slug ? [[btn('Mở phim', `f:${sk(j.slug)}:view`)]] : null);
  }
  if (j.state === 'done') {
    const k = j.slug ? sk(j.slug) : '';
    const rows = j.slug && ['make', 'voice', 'fix', 'render', 'replan'].includes(j.kind) ? [[btn('🎬 Gửi phim', `f:${k}:send`), btn('☁ Drive', `f:${k}:drive`), btn('Vimeo', `f:${k}:vimeo`), btn('YouTube', `f:${k}:youtube`)], [btn('✍ Góp ý sửa', `f:${k}:fix`)]] : null;
    const link = j.kind === 'drive' ? j.result?.mp4?.link : ['vimeo', 'youtube'].includes(j.kind) ? j.result?.link : '';
    return notify('done', `✓ Xong: ${j.title}${took}${j.result?.duration ? `\nPhim dài ${Math.round(j.result.duration)} giây.` : ''}${link ? `\n${link}` : ''}`, rows);
  }
  if (j.state === 'error') {
    const tail = log.slice(-6).map((x) => x.l).join('\n');
    return notify('error', `✗ Lỗi: ${j.title}\n${String(j.error ?? '').slice(0, 600)}${j.hint ? `\n→ ${j.hint}` : ''}\n\nNhật ký cuối:\n${tail.slice(0, 1200)}`, j.slug ? [[btn('▶ Chạy lại', `f:${sk(j.slug)}:make`), btn('Mở phim', `f:${sk(j.slug)}:view`)]] : null);
  }
  return undefined;
}

/** gọi một lần khi máy chủ mở */
export function init({ runFilm }) {
  ctx = { runFilm };
  if (read().token) call('setMyCommands', { commands: COMMANDS.map(([command, description]) => ({ command, description })) }).catch(() => {});
  restart();
}
