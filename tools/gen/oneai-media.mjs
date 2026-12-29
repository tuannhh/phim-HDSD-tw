// Beta 29/12 — tạo ảnh, video, nhạc bằng AMIS OneAI AI Studio cho phim Sự kiện và phim PR (tools/creative/).
// Cùng cách với lời đọc OneAI (tools/tts/oneai.mjs): mọi lệnh gọi API chạy ngay trong trang OneAI của Chrome hồ sơ riêng,
// dùng phiên đăng nhập TW đã tự đăng nhập — ứng dụng không đọc, không lưu cookie/mật khẩu.
//
// Ảnh/video:
//   1) POST business/v1/conversation {Title, FeatureType: 2 ảnh | 7 video} → Data = mã hội thoại
//   2) POST chat/v1/chats/streaming, `message` là chuỗi JSON tham số, `attachedFiles` là ảnh tham chiếu (FileId của OneAI)
//   3) GET business/v1/message/by-conversation/new/<mã> → ObjectImages[] / ObjectVideos[] (GenerationStatus 1 đang tạo, 2 xong)
//      Video: OneAI chỉ chốt kết quả khi có người hỏi tiến độ → POST chat/v1/chats/polling {OperationId…} (trang chi tiết làm vậy;
//      không gọi thì video treo mãi ở trạng thái đang tạo — thử thật 29/12)
//   4) tải file về qua file/v1
// Ảnh TW đưa (mascot, bối cảnh…): POST file/v1/files/multi (multipart "files") → FileId để làm ảnh tham chiếu.
// Nhạc: POST chat/v1/music/generate, trả thẳng bài nhạc.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openPage } from '../tts/oneai.mjs';
import { evalIn } from '../quay/quay.mjs';

const APP_ID = '91832299-ff12-11ef-aa4c-005056b30fff';
export const IMAGE_MODEL = 'gemini-nano-banana-3';
export const VIDEO_MODEL = 'gemini-omni-1.2-flash';
export const MUSIC_MODEL = 'lyria-3-pro-preview';
export const VIDEO_SECONDS = [3, 10]; // giới hạn OneAI khai cho Gemini Omni 1.2 Flash (models/7 → DurationSeconds)
export const MAX_REFS = { image: 10, video: 6 };

// giá đo/đọc trên trang OneAI 29/12/2026 — dùng để dự toán trước khi sinh; số thật là phần credit còn lại giảm đi
const IMAGE_COST = { '1K': 2, '2K': 3, '4K': 5 };
const VIDEO_COST = { '360p': 2, '720p': 2, '1080p': 2, '4K': 2 }; // credit mỗi giây (bảng giá của trang ghi một mức chung)
export const MUSIC_COST = 4.2;
export const imageCost = (resolution = '2K') => IMAGE_COST[resolution] ?? 3;
export const videoCost = (seconds, resolution = '1080p') => Math.round((VIDEO_COST[resolution] ?? 2) * videoSeconds(seconds) * 10) / 10;
/** số giây gửi cho OneAI: đủ phủ cảnh, trong giới hạn của mô hình */
export const videoSeconds = (s) => Math.max(VIDEO_SECONDS[0], Math.min(VIDEO_SECONDS[1], Math.ceil((+s || 0) - 1e-6)));

const fail = (m, extra = {}) => Object.assign(new Error(m), { status: 409, ...extra });
const stopped = () => Object.assign(new Error('Đã dừng'), { aborted: true });
const uid = () => crypto.randomUUID().replaceAll('-', '');
const nap = (ms, signal) => new Promise((ok, no) => {
  if (signal?.aborted) return no(stopped());
  const t = setTimeout(() => { signal?.removeEventListener('abort', off); ok(); }, ms);
  const off = () => { clearTimeout(t); no(stopped()); };
  signal?.addEventListener('abort', off, { once: true });
});

/** lời báo lỗi cho TW từ câu trả lời thô của OneAI */
export function explain(status, raw) {
  const t = String(raw ?? '');
  if (status === 401 || status === 403) return fail('Phiên đăng nhập OneAI đã hết: đăng nhập lại trong cửa sổ Chrome OneAI rồi chạy lại. Cảnh đã tạo vẫn được giữ.', { code: 'oneai-login' });
  if (/QuotaExceeded|out of credit|hết credit/i.test(t)) return fail('Tài khoản OneAI đã hết credit. Xin thêm credit rồi chạy lại. Cảnh đã tạo vẫn được giữ.', { code: 'oneai-quota' });
  if (/safety|policy|vi phạm|sensitive|prohibited|blocked/i.test(t)) return fail('OneAI từ chối nội dung này theo chính sách an toàn. Sửa mô tả hình của cảnh rồi tạo lại.', { code: 'oneai-safety' });
  return fail(`OneAI trả lỗi${status ? ` ${status}` : ''}: ${t.replace(/\s+/g, ' ').slice(0, 200) || 'không có nội dung'}`, { code: 'oneai-error' });
}

const HEAD = "{ 'Content-Type': 'application/json', DeviceName: 'Web', 'x-culture': 'vi' }";
/** gọi API trong trang → { status, text } */
const call = (cdp, method, p, body) => evalIn(cdp, `fetch(${JSON.stringify(`/oneai/g1/api${p}`)}, { method: ${JSON.stringify(method)}, credentials: 'include', headers: ${HEAD}${body === undefined ? '' : `, body: ${JSON.stringify(JSON.stringify(body))}`} }).then(async (r) => ({ status: r.status, text: await r.text() }))`);
async function json(cdp, method, p, body) {
  const r = await call(cdp, method, p, body);
  if (r.status >= 400) throw explain(r.status, r.text);
  try { return JSON.parse(r.text); } catch { throw explain(r.status, r.text); }
}

/** tải file nhị phân trong trang, chia khúc 3 MB để không nghẽn cổng điều khiển Chrome */
async function download(cdp, url) {
  const key = `__tw_${uid()}`;
  const h = await evalIn(cdp, `fetch(${JSON.stringify(url)}, { credentials: 'include' }).then(async (r) => { const b = await r.blob(); if (r.ok) window.${key} = b; return { status: r.status, size: b.size, type: b.type }; })`);
  if (h.status >= 400 || !h.size || /json|html/i.test(h.type)) throw fail(`Không tải được file từ OneAI (HTTP ${h.status}).`, { code: 'oneai-download' });
  const out = [];
  const STEP = 3 << 20;
  try {
    for (let a = 0; a < h.size; a += STEP) {
      out.push(Buffer.from(await evalIn(cdp, `new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.readAsDataURL(window.${key}.slice(${a}, ${a + STEP})); })`), 'base64'));
    }
  } finally { await evalIn(cdp, `delete window.${key}`).catch(() => {}); }
  return { buf: Buffer.concat(out), type: h.type };
}

/** mở phiên làm việc với OneAI (chờ TW đăng nhập nếu cần) */
export async function open({ log, signal, timeoutMs } = {}) { return (await openPage({ log, signal, timeoutMs })).cdp; }

/** credit còn lại của tài khoản đang đăng nhập (null nếu trang không trả) */
export async function balance(cdp) {
  const j = await json(cdp, 'GET', '/business/v1/licenses/summary').catch(() => null);
  const c = j?.LicenseConfig;
  return c ? { left: c.RemainingUserCredit ?? null, total: c.TotalUserCredit ?? null, unlimited: !!c.Unlimited } : null;
}

/** đưa ảnh trên máy lên OneAI làm ảnh tham chiếu → { FileId, FileName, Size, FileType } */
export async function upload(cdp, file) {
  const buf = fs.readFileSync(file);
  if (buf.length > 15 << 20) throw fail(`Ảnh tham chiếu "${path.basename(file)}" quá 15 MB.`);
  const ext = path.extname(file).toLowerCase();
  const type = { '.png': 'image/png', '.webp': 'image/webp' }[ext] ?? 'image/jpeg';
  const name = `tham-chieu-${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10)}${ext}`;
  const r = await evalIn(cdp, `(async () => { const s = atob(${JSON.stringify(buf.toString('base64'))}); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    const f = new FormData(); f.append('files', new File([u], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }));
    const r = await fetch('/oneai/g1/api/file/v1/files/multi?isTemp=false', { method: 'POST', credentials: 'include', headers: { DeviceName: 'Web', 'x-culture': 'vi' }, body: f });
    return { status: r.status, text: await r.text() }; })()`);
  if (r.status >= 400) throw explain(r.status, r.text);
  const id = findFileId(JSON.parse(r.text));
  if (!id) throw fail('OneAI nhận ảnh tham chiếu nhưng không trả mã file.', { code: 'oneai-error' });
  return { FileId: id, FileName: name, Size: buf.length, FileType: type };
}
/** mã file trong câu trả lời của API tải lên (mảng hoặc bọc trong Data) */
export function findFileId(j) {
  const o = Array.isArray(j) ? j[0] : Array.isArray(j?.Data) ? j.Data[0] : j?.Data ?? j;
  if (typeof o === 'string') return o;
  return o?.FileId ?? o?.fileId ?? o?.FileID ?? o?.Id ?? null;
}

/** thân yêu cầu ảnh/video đúng như trang OneAI gửi */
export function chatBody({ kind, params, conversationId, model, refs = [] }) {
  const video = kind === 'video';
  return {
    message: JSON.stringify(params), appId: APP_ID, messageId: uid(), answerMessageId: uid(), env: '', fullName: 'unknown', gender: 1, employeeCode: '',
    appName: 'OneAI', appCode: 'Default', index: 0, agentType: video ? 12 : 5, isReleaseChat: false, isWs: false, modelName: '', modelCode: model, provider: 'google',
    conversationId, statusCode: 1, attachedFiles: refs.map((r) => ({ ...r, Type: r.FileType })), featureType: video ? 7 : 2, isFisrtMessage: true, Module: 2,
  };
}
export const imageParams = ({ prompt, ratio = '16:9', resolution = '2K' }) => ({ AspectRatio: ratio, NumberOfImages: 1, MessageContent: prompt, Resolution: resolution });
export const videoParams = ({ prompt, ratio = '16:9', resolution = '1080p', seconds }) => ({
  MessageContent: prompt, AspectRatio: ratio, DurationSeconds: videoSeconds(seconds), Resolution: resolution, KeepOriginalAudio: true,
  ReferenceImageMode: 'reference', ReferenceVideos: [], Voices: '[]', StartImageFileId: null, EndImageFileId: null,
});

/** đọc kết quả trong hội thoại: { fileId } | { error } | { pending } (video đang tạo, cần hỏi tiến độ) | null (chưa có gì) */
export function readAnswer(j, kind) {
  for (const q of j?.Data?.Item2 ?? []) {
    for (const a of q.AnswerMessages ?? []) {
      const o = (kind === 'video' ? a.ObjectVideos : a.ObjectImages)?.[0];
      if (o?.FileId && (o.GenerationStatus === undefined || o.GenerationStatus === null || o.GenerationStatus === 2)) return { fileId: o.FileId };
      const e = o?.ErrorMessage || o?.ErrorCode;
      if (e || (o && o.GenerationStatus > 2)) return { error: String(e || 'không tạo được') };
      if (o?.OperationId) return { pending: { OperationId: o.OperationId, MessageId: q.MessageId, AnswerMessageId: a.MessageId } };
    }
  }
  return null;
}

async function generate(cdp, { kind, params, model, refs, title, signal, timeoutMs, everyMs }) {
  const conv = await json(cdp, 'POST', '/business/v1/conversation', { Title: String(title ?? 'TW Film Agent').slice(0, 120), FeatureType: kind === 'video' ? 7 : 2 });
  const cid = conv?.Data;
  if (!cid) throw fail('OneAI không tạo được phiên làm việc mới.', { code: 'oneai-error' });
  // không chờ hết luồng trả lời: gửi xong thì hỏi kết quả qua hội thoại (luồng có thể mở tới lúc tạo xong)
  const sent = await evalIn(cdp, `Promise.race([fetch('/oneai/g1/api/chat/v1/chats/streaming', { method: 'POST', credentials: 'include', headers: ${HEAD}, body: ${JSON.stringify(JSON.stringify(chatBody({ kind, params, conversationId: cid, model, refs })))} }).then(async (r) => ({ status: r.status, text: (await r.text()).slice(0, 4000) })), new Promise((ok) => setTimeout(() => ok({ status: 0, text: '' }), 15000))])`);
  if (sent.status >= 400 || /QuotaExceeded/.test(sent.text)) throw explain(sent.status, sent.text);
  const end = Date.now() + timeoutMs;
  for (;;) {
    if (signal?.aborted) throw stopped();
    const r = await call(cdp, 'GET', `/business/v1/message/by-conversation/new/${cid}?maxMessages=3`);
    if (r.status === 401 || r.status === 403) throw explain(r.status, r.text);
    let got = null;
    try { got = r.status < 400 ? readAnswer(JSON.parse(r.text), kind) : null; } catch { /* trả lời dở: hỏi lại */ }
    if (got?.error) throw explain(0, got.error);
    if (got?.fileId) return { cid, fileId: got.fileId };
    if (got?.pending) {
      const p = await call(cdp, 'POST', '/chat/v1/chats/polling', { ConversationId: cid, ...got.pending, Model: model, Provider: 'google', OperationType: 'video' });
      let j = null;
      try { j = JSON.parse(p.text); } catch { /* hỏi lại sau */ }
      j = j?.Data ?? j;
      if (j?.Success && j.FileId) return { cid, fileId: j.FileId };
      if (j?.ErrorMessage || j?.ErrorCode) throw explain(0, j.ErrorMessage || j.ErrorCode);
    }
    if (Date.now() > end) throw fail(`OneAI chưa trả ${kind === 'video' ? 'video' : 'ảnh'} sau ${Math.round(timeoutMs / 60000)} phút.`, { code: 'oneai-timeout', cid });
    await nap(everyMs, signal);
  }
}

const imageUrl = (id) => `/oneai/g1/api/file/v1/files/public/5003/misa/${encodeURIComponent(id)}?v=2`;
const videoUrl = (id) => `/oneai/g1/api/file/v1/videos/stream-v2/${encodeURIComponent(id)}?storageType=5003&temp=false&tenantCode=misa`;

/** tạo một ảnh → ghi ra `dest` (đuôi theo loại file thật). Trả { file, fileId, ref, credits } */
export async function image(cdp, { prompt, refs = [], ratio, resolution = '2K', title, dest, model = IMAGE_MODEL, signal }) {
  const { fileId, cid } = await generate(cdp, { kind: 'image', params: imageParams({ prompt, ratio, resolution }), model, refs: refs.slice(0, MAX_REFS.image), title, signal, timeoutMs: 5 * 60e3, everyMs: 2500 });
  const { buf, type } = await download(cdp, imageUrl(fileId));
  const file = `${dest}${/png/i.test(type) ? '.png' : /webp/i.test(type) ? '.webp' : '.jpg'}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return { file, fileId, cid, ref: { FileId: fileId, FileName: path.basename(file), Size: buf.length, FileType: type || 'image/jpeg' }, credits: imageCost(resolution) };
}

/** tạo một video từ mô tả + ảnh tham chiếu → ghi ra `dest`.mp4 */
export async function video(cdp, { prompt, refs = [], ratio, resolution = '1080p', seconds, title, dest, model = VIDEO_MODEL, signal }) {
  const { fileId, cid } = await generate(cdp, { kind: 'video', params: videoParams({ prompt, ratio, resolution, seconds }), model, refs: refs.slice(0, MAX_REFS.video), title, signal, timeoutMs: 15 * 60e3, everyMs: 5000 });
  const { buf } = await download(cdp, videoUrl(fileId));
  const file = `${dest}.mp4`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return { file, fileId, cid, credits: videoCost(seconds, resolution) };
}

/** tìm đường dẫn/mã file âm thanh trong câu trả lời tạo nhạc (tên trường có thể đổi theo bản OneAI) */
export function findAudio(j) {
  const seen = [];
  const walk = (o, k = '') => {
    if (typeof o === 'string') { if (/\.(mp3|wav|m4a|ogg)(\?|$)/i.test(o) || /(audio|music|file)(url|fileid|id)$/i.test(k)) seen.push([k, o]); return; }
    if (o && typeof o === 'object') for (const [a, b] of Object.entries(o)) walk(b, a);
  };
  walk(j);
  return (seen.find(([, v]) => /\.(mp3|wav|m4a|ogg)(\?|$)/i.test(v)) ?? seen[0])?.[1] ?? null;
}

/** các đoạn của bài nhạc (giây bắt đầu + mô tả) để canh cao trào theo cảnh */
export const musicSections = (t) => [...String(t ?? '').matchAll(/\[([\d.]+):\]\s*([^\n]+)/g)].map((m) => ({ at: +m[1], text: m[2].slice(0, 160) }))
  .filter((x) => x.text.length > 30).sort((a, b) => a.at - b.at);

/** tạo nhạc nền không lời (Lyria 3 Pro, tối đa khoảng 3 phút) → ghi ra `dest`.mp3 */
export async function music(cdp, { description, dest, model = MUSIC_MODEL }) {
  const j = await json(cdp, 'POST', '/chat/v1/music/generate', { modelCode: model, isInstrumental: true, description: String(description).slice(0, 1500), voiceGender: null });
  const a = j?.AudioUrl ?? findAudio(j);
  if (!a) throw fail('OneAI tạo nhạc xong nhưng không trả file âm thanh.', { code: 'oneai-error', reply: j });
  const url = /^https?:|^\//.test(a) ? a : `/oneai/g1/api/file/v1/files/audio/stream-v2/${encodeURIComponent(a)}?temp=false`;
  const { buf, type } = await download(cdp, url);
  const file = `${dest}${/wav/i.test(type) ? '.wav' : '.mp3'}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return { file, credits: MUSIC_COST, sections: musicSections(j?.LyricsReturned) };
}
