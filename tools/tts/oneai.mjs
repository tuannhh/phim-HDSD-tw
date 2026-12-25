// Beta 22/12 — lời đọc bằng AMIS OneAI AI Studio (nhân viên MISA được phép dùng).
// Ứng dụng điều khiển trang "Chuyển văn bản thành giọng nói" trong một Chrome hồ sơ riêng cho OneAI (data/chrome-oneai,
// tách khỏi Chrome quay vì Chrome quay đăng nhập tài khoản demo): TW đăng nhập tài khoản MISA MỘT lần trong cửa sổ đó (AI không nhập mật khẩu); chưa đăng nhập thì ứng dụng chờ,
// đăng nhập xong tự về trang tạo voice (do-duong.waitLogin). Mọi lệnh gọi API chạy NGAY TRONG trang (fetch cùng nguồn,
// cookie của phiên đăng nhập) — ứng dụng không đọc, không lưu cookie/mật khẩu.
// Danh sách giọng: POST /oneai/g1/api/business/v1/text-to-speech/voice-list/all, body {} →
//   SystemVoices (giọng OneAI/MISA), GoogleVoices (Google Gemini TTS), CloneVoices (giọng clone của tài khoản).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { launch, pages, connect, openWindow } from '../quay/chrome.mjs';
import { evalIn } from '../quay/quay.mjs';
import { waitLogin } from '../quay/do-duong.mjs';
import { dataDir } from '../config.mjs';

export const ONEAI_TTS_URL = 'https://misajsc.amis.vn/oneai/ai-studio/text-to-speech';
export const ONEAI_VIDEO_URL = 'https://misajsc.amis.vn/oneai/ai-studio/generate-video';
const API = '/oneai/g1/api/business/v1';
export const GROUPS = { oneai: 'Giọng OneAI', google: 'Giọng Google', clone: 'Giọng của tôi' }; // như các tab của trang OneAI

const dir = () => path.join(dataDir(), 'oneai');
/** hồ sơ Chrome RIÊNG cho OneAI (khác Chrome quay): TW đăng nhập OneAI bằng tài khoản nhân viên MISA, còn Chrome quay
 *  đăng nhập tài khoản demo của sản phẩm — đổi tài khoản demo không làm mất phiên OneAI và ngược lại */
export const oneaiProfile = () => process.env.PHIM_ONEAI_PROFILE || path.join(dataDir(), 'chrome-oneai');
const stateFile = () => path.join(dir(), 'cua-so.json');
const voicesFile = () => path.join(dir(), 'voices.json');
const bad = (m, extra = {}) => Object.assign(new Error(m), { status: 409, ...extra });

/** giọng trả về từ trang → dạng gọn cho form. Giọng clone chưa xử lý xong (Status khác 1/"done") vẫn liệt kê nhưng ghi chú */
export function normalizeVoices(j) {
  const G = ['nữ', 'nam'];
  const one = (v, group) => {
    const name = String(v.NameVoice ?? v.Name ?? '').trim();
    // giọng clone Status = 1 là đã xử lý xong (thử thật 22/12: cả 9 giọng clone đều 1)
    const pending = group === 'clone' && v.Status !== undefined && v.Status !== 1;
    const bits = [G[v.Gender] ? `Giọng ${G[v.Gender]}` : '', v.Region ?? '', group === 'clone' ? '' : v.Domain ?? '', v.ShortDescription ?? '', pending ? 'OneAI đang xử lý giọng này' : ''].filter(Boolean);
    // file nghe thử OneAI có sẵn (không tốn credit): giọng OneAI/Google là SourceVoice, giọng riêng là bản xem trước của lúc tạo giọng
    const sample = String((group === 'clone' ? v.PreviewFileId || v.AudioFileId : v.SourceVoice) ?? '') || undefined;
    return { id: String(v.Id), sample, type: v.TypeVoice ?? null, name, group, gender: v.Gender === 1 ? 'nam' : v.Gender === 0 ? 'nu' : '', region: v.Region ?? '', lang: v.Language ?? '', model: v.ModelCode ?? null, desc: bits.join(' · '), ...(pending ? { pending: true } : {}), styles: Array.isArray(v.Styles) ? v.Styles.slice(0, 20) : undefined };
  };
  const vi = (v) => !v.Language || /^vi$|Việt/i.test(v.Language);
  return [
    ...(j?.SystemVoices ?? []).filter(vi).map((v) => one(v, 'oneai')),
    ...(j?.GoogleVoices ?? []).filter(vi).map((v) => one(v, 'google')),
    ...(j?.CloneVoices ?? []).map((v) => one(v, 'clone')),
  ].filter((v) => v.id && v.name);
}

export const cachedVoices = () => { try { return JSON.parse(fs.readFileSync(voicesFile(), 'utf8')); } catch { return { voices: [], at: null }; } };

/** mở trang tạo voice trong Chrome OneAI (chờ TW đăng nhập nếu cần) → { cdp } đang ở trang tạo voice */
export async function openPage({ log = () => {}, signal, timeoutMs } = {}) {
  fs.mkdirSync(dir(), { recursive: true });
  const r = await waitLogin({ profile: oneaiProfile(), stateFile: stateFile(), url: ONEAI_TTS_URL, signal, timeoutMs,
    log: (m) => log(m.replace('Phần mềm', 'OneAI').replace('cửa sổ Chrome quay vừa mở (hồ sơ riêng của ứng dụng, khác Chrome thường ngày)', 'cửa sổ Chrome OneAI vừa mở (hồ sơ riêng của ứng dụng cho OneAI)')) });
  if (r.timeout) throw bad('Chưa đăng nhập OneAI: đăng nhập tài khoản MISA trong cửa sổ Chrome OneAI đang mở, rồi thử lại.', { code: 'oneai-login' });
  const { port } = await launch({ profile: oneaiProfile(), url: 'about:blank' });
  const st = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  const tab = (await pages(port)).find((p) => p.id === st.targetId);
  if (!tab) throw bad('Cửa sổ Chrome OneAI vừa bị đóng — thử lại.');
  const cdp = await connect(tab.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  const href = await evalIn(cdp, 'location.href');
  if (!href.startsWith(ONEAI_TTS_URL)) { await cdp.send('Page.navigate', { url: ONEAI_TTS_URL }); await new Promise((ok) => setTimeout(ok, 4000)); }
  return { cdp };
}

/** gọi API của OneAI ngay trong trang (cookie của phiên đăng nhập); lỗi 401/403 = hết phiên */
export async function callInPage(cdp, method, p, body) {
  const r = await evalIn(cdp, `(async () => { const r = await fetch(${JSON.stringify(API + p)}, { method: ${JSON.stringify(method)}, credentials: 'include',
    headers: { 'Content-Type': 'application/json', DeviceName: 'Web', 'x-culture': 'vi' }, ${body === undefined ? '' : `body: ${JSON.stringify(JSON.stringify(body))},`} });
    let j = null; try { j = await r.json(); } catch {} return { status: r.status, j }; })()`);
  if (r.status === 401 || r.status === 403) throw bad('Phiên đăng nhập OneAI đã hết: đăng nhập lại trong cửa sổ Chrome OneAI rồi thử lại.', { code: 'oneai-login' });
  if (r.status >= 400) throw bad(`OneAI trả lỗi ${r.status}${r.j?.Message || r.j?.message ? `: ${r.j.Message || r.j.message}` : ''}.`);
  return r.j;
}

/** danh sách giọng (mở Chrome OneAI, chờ đăng nhập nếu cần), lưu bản nhớ cho form */
export async function voices({ log, signal, timeoutMs } = {}) {
  const { cdp } = await openPage({ log, signal, timeoutMs });
  try {
    const list = normalizeVoices(await callInPage(cdp, 'POST', '/text-to-speech/voice-list/all', {}));
    if (!list.length) throw bad('OneAI không trả giọng tiếng Việt nào — mở trang tạo voice kiểm tra lại.');
    const out = { voices: list, at: new Date().toISOString() };
    fs.writeFileSync(voicesFile(), JSON.stringify(out, null, 1));
    return out;
  } finally { try { cdp.close(); } catch { /* đã đóng */ } }
}

// ───── nghe thử giọng: tải file mẫu OneAI một lần rồi giữ trên máy
/** đường dẫn file mẫu trong OneAI (5006 = mẫu giọng hệ thống/Google, 5003 = tệp đính kèm của giọng riêng) */
export const sampleApi = (voice) => `/oneai/g1/api/file/v1/files/audio/${voice.group === 'clone' ? 5003 : 5006}?fileId=${encodeURIComponent(voice.sample)}&isTemp=false${voice.group === 'clone' ? '' : '&tenantCode=system'}`;
const samplesDir = () => path.join(dir(), 'mau-giong');
const sampleBase = (voice) => path.join(samplesDir(), crypto.createHash('sha1').update(`${voice.id}|${voice.sample ?? ''}`).digest('hex').slice(0, 20));
const knownVoice = (id) => cachedVoices().voices.find((v) => v.id === id) ?? null;

/** file mẫu đã tải của một giọng (chỉ giọng có trong danh sách đã lưu), chưa có → null */
export function sampleFile(id) {
  const v = knownVoice(id);
  if (!v?.sample) return null;
  return ['.mp3', '.wav'].map((e) => sampleBase(v) + e).find((f) => fs.existsSync(f)) ?? null;
}

/** tải file mẫu về máy (mở Chrome OneAI, chờ đăng nhập nếu cần). Trả đường dẫn file */
export async function fetchSample(id, { log, signal, timeoutMs = 60e3 } = {}) {
  const have = sampleFile(id);
  if (have) return have;
  let v = knownVoice(id);
  if (!v?.sample) { await voices({ log, signal, timeoutMs }); v = knownVoice(id); } // danh sách lưu từ bản cũ chưa có tên file mẫu
  if (!v) throw bad('Không thấy giọng này trong danh sách OneAI: bấm "Lấy danh sách giọng" rồi chọn lại.');
  if (!v.sample) throw bad(`Giọng "${v.name}" chưa có file nghe thử trên OneAI.`);
  const { cdp } = await openPage({ log, signal, timeoutMs });
  try {
    const r = await evalIn(cdp, `(async () => { const r = await fetch(${JSON.stringify(sampleApi(v))}, { credentials: 'include' });
      if (!r.ok) return { status: r.status };
      const blob = await r.blob(); if (/json|html/i.test(blob.type) || !blob.size) return { status: r.status, empty: true };
      const b64 = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
      return { status: r.status, type: blob.type, b64 }; })()`);
    if (r.status === 401 || r.status === 403) throw bad('Phiên đăng nhập OneAI đã hết: đăng nhập lại trong cửa sổ Chrome OneAI rồi thử lại.', { code: 'oneai-login' });
    if (!r.b64) throw bad(`OneAI không trả file nghe thử của giọng "${v.name}" (HTTP ${r.status}).`);
    const f = sampleBase(v) + (/wav/i.test(r.type) ? '.wav' : '.mp3');
    fs.mkdirSync(samplesDir(), { recursive: true });
    fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
    return f;
  } finally { try { cdp.close(); } catch { /* đã đóng */ } }
}

/** mở cửa sổ Chrome OneAI tại trang tạo voice để TW đăng nhập (không chờ) */
export async function openLogin() {
  const r = await launch({ profile: oneaiProfile(), url: ONEAI_TTS_URL });
  if (r.unseen) throw bad(r.unseen);
  if (r.reused) { // Chrome OneAI đang chạy: launch không mở gì thêm → đưa cửa sổ OneAI lên trước, không còn thì mở cửa sổ mới
    const st = (() => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return {}; } })();
    const list = await pages(r.port);
    let tab = list.find((p) => p.id === st.targetId) ?? list.find((p) => /\/oneai\//.test(p.url ?? ''));
    if (!tab) {
      tab = await openWindow(r.port, ONEAI_TTS_URL);
      fs.mkdirSync(dir(), { recursive: true });
      fs.writeFileSync(stateFile(), JSON.stringify({ targetId: tab.id, openedAt: new Date().toISOString() }));
    } else {
      const cdp = await connect(tab.webSocketDebuggerUrl);
      try {
        if (!/\/oneai\/|\/login/i.test(tab.url ?? '')) await cdp.send('Page.navigate', { url: ONEAI_TTS_URL });
        await cdp.send('Page.bringToFront');
      } finally { try { cdp.close(); } catch { /* đã đóng */ } }
    }
  }
  return { opened: true, reused: !!r.reused, url: ONEAI_TTS_URL };
}

// ───── sinh lời đọc (đã thử thật 22/12 với giọng Google "Cố vấn chuyên nghiệp 1", 17 ký tự = 0,1 credit):
// 1) POST business/v1/conversation {Title, FeatureType: 10} → Data = mã hội thoại (mỗi lần chuyển đổi một hội thoại, hiện ở Lịch sử OneAI)
// 2) POST chat/v1/text-to-speech/convert-single/<mã> — giọng Google/clone trả thẳng MP3 (stream), giọng OneAI trả JSON
// 3) GET business/v1/message/by-conversation/new/<mã> → câu trả lời của bot: MessageContent = "<id>.mp3"
// 4) GET file/v1/files/audio/stream-v2/<id>.mp3 → MP3 đầy đủ
const PT = { '.': 0.6, ',': 0.25, ';': 0.25, n: 0.6 }; // khoảng nghỉ theo dấu câu, như mặc định của trang
export const ONEAI_DIR = 'voice-oneai';
export const MAX_BLOCK = +process.env.PHIM_ONEAI_BLOCK || 4000; // mỗi lần chuyển đổi ≤ 4 000 ký tự (trang cho tới 30 000) — file trả về qua CDP nhỏ, lỗi giữa chừng mất ít

/** chia các câu thành khối ≤ max ký tự, mỗi câu một dòng (xuống dòng = nghỉ 0,6 giây → dễ cắt theo câu) */
export function blocks(lines, max = MAX_BLOCK) {
  const out = [];
  let cur = [];
  let n = 0;
  for (const l of lines) {
    const t = String(l).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (cur.length && n + t.length + 1 > max) { out.push(cur.join('\n')); cur = []; n = 0; }
    cur.push(t); n += t.length + 1;
  }
  if (cur.length) out.push(cur.join('\n'));
  return out;
}

/** nội dung gửi convert-single theo nhóm giọng (đúng như trang OneAI gửi) */
export function convertBody(voice, text, title) {
  const base = { Text: text, Speed: 1, Language: 'vi', PunctuationTiming: PT, AutoSetConversationTitle: false, ConversationTitle: title };
  if (voice.group === 'google') return { ...base, VoiceType: voice.type, VoiceSource: 'google', SpeedLevel: 2, StyleName: 'Tự nhiên', UseStreaming: true };
  if (voice.group === 'clone') return { ...base, VoiceType: voice.id, VoiceSource: 'clone', CloneVoiceId: voice.id };
  return { ...base, VoiceType: voice.type, VoiceSource: 'system' };
}

export const convertScript = (body, title) => `(async () => {
  const H = { 'Content-Type': 'application/json', DeviceName: 'Web', 'x-culture': 'vi' };
  const api = (p, o = {}) => fetch('/oneai/g1/api' + p, { credentials: 'include', headers: H, ...o });
  const c = await api('/business/v1/conversation', { method: 'POST', body: JSON.stringify({ Title: ${JSON.stringify(title)}, FeatureType: 10 }) });
  if (c.status === 401 || c.status === 403) return { login: true };
  const cid = (await c.json().catch(() => ({}))).Data;
  if (!cid) return { err: 'Không tạo được phiên chuyển đổi (HTTP ' + c.status + ').' };
  const r = await api('/chat/v1/text-to-speech/convert-single/' + cid, { method: 'POST', body: ${JSON.stringify(JSON.stringify(body))} });
  const ct = r.headers.get('content-type') || '';
  const raw = ct.includes('json') || !r.ok ? await r.text() : (await r.arrayBuffer(), '');
  if (r.status === 401 || r.status === 403) return { login: true };
  if (/QuotaExceeded/.test(raw)) return { quota: true };
  if (!r.ok) return { err: 'OneAI trả lỗi ' + r.status + ': ' + raw.slice(0, 200) };
  let file = null;
  for (let i = 0; i < 90 && !file; i++) {
    const m = await api('/business/v1/message/by-conversation/new/' + cid + '?maxMessages=3').then((x) => x.json()).catch(() => null);
    for (const q of m?.Data?.Item2 ?? []) for (const a of q.AnswerMessages ?? []) if (/\\.(mp3|wav|m4a)$/i.test(a.MessageContent ?? '')) file = a.MessageContent;
    if (!file) await new Promise((ok) => setTimeout(ok, 2000));
  }
  if (!file) return { err: 'OneAI chưa trả file âm thanh sau 3 phút.', cid };
  const a = await fetch('/oneai/g1/api/file/v1/files/audio/stream-v2/' + file + '?temp=false', { credentials: 'include' });
  if (!a.ok) return { err: 'Không tải được file âm thanh (HTTP ' + a.status + ').', cid };
  const blob = await a.blob();
  const b64 = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  return { cid, file, b64 };
})()`;

/** bước lời đọc bằng OneAI: chuyển cả kịch bản (theo khối), ghép, rồi cắt theo câu như voice thu sẵn.
 *  Kịch bản và giọng không đổi so với lần trước → dùng lại bản cũ, không tốn thêm credit. */
export async function voiceFromOneai(slug, { log = console.log, signal } = {}) {
  const { P, readJSON, writeJSON, exists, mustRun } = await import('../lib.mjs');
  const { speakable } = await import('../steps/script.mjs');
  const up = await import('../steps/voice-upload.mjs');
  const film = readJSON(P(slug).film);
  const v = film.oneaiVoice;
  if (!v?.id) throw bad('Phim chọn giọng OneAI nhưng chưa chọn giọng — vào Sửa thông tin phim › Giọng đọc, bấm "Lấy danh sách giọng" rồi chọn.');
  if (v.group !== 'clone' && !v.type) throw bad('Giọng OneAI đã chọn thiếu mã giọng — bấm "Lấy danh sách giọng" rồi chọn lại.');
  const lines = speakable(slug);
  if (!lines.length) throw bad('Chưa có kịch bản.');
  const parts = blocks(lines.map((l) => l.say));
  const hash = crypto.createHash('sha1').update(JSON.stringify([v.id, v.group, parts])).digest('hex').slice(0, 16);
  const sub = ONEAI_DIR; // thư mục riêng, không đụng file voice thu sẵn của TW (voice-upload)
  const d = up.dirOf(slug, sub);
  const mark = path.join(d, 'oneai.json');
  const prev = readJSON(mark, null);
  if (prev?.hash === hash && exists(path.join(d, 'rec.wav'))) {
    log(`Lời đọc OneAI (giọng ${v.name}): kịch bản không đổi → dùng lại bản đã tạo.`);
    return up.voiceFromUpload(slug, { log, sub });
  }
  const chars = parts.reduce((n, t) => n + t.length, 0);
  log(`Lời đọc OneAI: giọng ${v.name} (${GROUPS[v.group] ?? v.group}), ${lines.length} câu, ${chars} ký tự, ${parts.length} lần chuyển đổi — khoảng ${(Math.ceil(chars / 500) * 0.1).toFixed(1)} credit.`);
  const { cdp } = await openPage({ log, signal });
  const tmp = path.join(d, 'oneai-tmp');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const files = [];
  // bấm Dừng giữa lúc OneAI đang chuyển đổi: thôi chờ ngay (phần đang chuyển đổi dở OneAI vẫn tính credit)
  const stop = () => Object.assign(new Error('Đã dừng'), { aborted: true });
  let onAbort = null;
  const aborted = new Promise((_, no) => { onAbort = () => no(stop()); signal?.addEventListener('abort', onAbort, { once: true }); });
  aborted.catch(() => {});
  try {
    for (const [i, text] of parts.entries()) {
      if (signal?.aborted) throw stop();
      const title = `TW Film Agent – ${film.title}`.slice(0, 120) + (parts.length > 1 ? ` (${i + 1}/${parts.length})` : '');
      log(`  Chuyển đổi phần ${i + 1}/${parts.length} (${text.length} ký tự)…`);
      const r = await Promise.race([evalIn(cdp, convertScript(convertBody(v, text, title), title)), aborted]);
      if (r?.login) throw bad('Phiên đăng nhập OneAI đã hết: đăng nhập lại trong cửa sổ Chrome OneAI rồi bấm Dựng lại.', { code: 'oneai-login' });
      if (r?.quota) throw bad('Tài khoản OneAI đã hết credit chuyển văn bản thành giọng nói. Nạp thêm credit hoặc chọn giọng VieNeu / Voice thu sẵn.', { code: 'oneai-quota' });
      if (!r?.b64) throw bad(`OneAI: ${r?.err ?? 'không nhận được file âm thanh'}${r?.cid ? ` (xem ở Lịch sử OneAI)` : ''}`);
      const f = path.join(tmp, `${String(i + 1).padStart(2, '0')}${path.extname(r.file) || '.mp3'}`);
      fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
      files.push(f);
    }
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
  finally { signal?.removeEventListener('abort', onAbort); try { cdp.close(); } catch { /* đã đóng */ } }
  let src = files[0];
  if (files.length > 1) { // ghép các phần, chèn 0,6 giây lặng giữa hai phần (như xuống dòng)
    src = path.join(tmp, 'all.wav');
    const inputs = files.flatMap((f) => ['-i', f]);
    const graph = files.map((_, i) => `[${i}:a]aresample=24000,aformat=channel_layouts=mono,apad=pad_dur=0.6[a${i}]`).join(';') + `;${files.map((_, i) => `[a${i}]`).join('')}concat=n=${files.length}:v=0:a=1[o]`;
    await mustRun('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', graph, '-map', '[o]', '-c:a', 'pcm_s16le', src], { signal, onLine: log });
  }
  await up.ingestRecording(slug, src, { name: `OneAI – ${v.name}`, log, signal, sub });
  writeJSON(mark, { hash, voice: v, parts: parts.length, chars, at: new Date().toISOString() });
  fs.rmSync(tmp, { recursive: true, force: true });
  return up.voiceFromUpload(slug, { log, sub });
}
