// Đẩy phim lên YouTube (YouTube Data API v3) với tiêu đề, mô tả, quyền xem và ảnh thumbnail.
// - Dùng CHUNG OAuth client "Desktop app" với Google Drive (Thiết lập › Google Drive) nhưng token RIÊNG: kênh YouTube có thể
//   thuộc tài khoản Google khác tài khoản Drive. Token lưu NGOÀI repo: <thư mục cấu hình>/youtube.json (quyền 600).
// - Quyền xin: youtube.upload (tải video + đặt thumbnail) và youtube.readonly (đọc tên kênh để hiển thị).
// - Dự án Google Cloud phải BẬT "YouTube Data API v3". Dự án chưa qua kiểm duyệt (audit) của YouTube: video tải lên bằng API
//   có thể bị khoá ở chế độ Riêng tư — báo rõ trên trang Thiết lập.
// - YouTube không cho thay file của video đã đăng → đẩy lại = tạo video mới (link mới); video cũ giữ nguyên trên kênh.
// - Ảnh thumbnail riêng: JPG/PNG ≤ 2 MB; kênh cần xác minh số điện thoại. Lỗi thumbnail không làm hỏng việc đẩy video.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { readConf, writeConf } from '../config.mjs';
import { googleClient, GOOGLE_URLS as URLS, tokenRequest } from './drive.mjs';

const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly'];
const CHUNK = 8 * 1024 * 1024; // bội số 256 KiB theo yêu cầu resumable upload
export const PRIVACY_LABEL = { public: 'Công khai', unlisted: 'Không công khai (ai có link)', private: 'Riêng tư' };
export const CATEGORY = '27'; // Giáo dục

export class YoutubeError extends Error {}
const err = (msg, extra = {}) => Object.assign(new YoutubeError(msg), extra);
const load = () => readConf('youtube.json', {});
const save = (c) => writeConf('youtube.json', c, { secret: true });

export function status() {
  const c = load();
  return { configured: !!googleClient()?.id, connected: !!c.token?.refresh_token, channel: c.channel ?? null, channelId: c.channelId ?? null, privacy: c.privacy ?? 'unlisted' };
}

// ───────── OAuth loopback + PKCE (giống Drive, callback riêng /api/youtube/callback)
const pending = new Map();
const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function authUrl(port, back = '#/settings') {
  const client = googleClient();
  if (!client?.id) throw err('Chưa có OAuth client Google — dán client ở Thiết lập › Google Drive trước (YouTube dùng chung client đó).', { status: 409 });
  for (const [k, v] of pending) if (Date.now() - v.at > 600000) pending.delete(k);
  const state = b64url(crypto.randomBytes(24));
  const verifier = b64url(crypto.randomBytes(48));
  const redirect = `http://127.0.0.1:${port}/api/youtube/callback`;
  pending.set(state, { verifier, redirect, back: /^#\/[\w/?=&.-]*$/.test(back) ? back : '#/settings', at: Date.now() });
  const q = new URLSearchParams({
    client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent select_account',
    state, code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
  });
  return `${URLS.auth}?${q}`;
}

export async function handleCallback(query) {
  const p = pending.get(query.get('state') ?? '');
  if (!p) throw err('Phiên kết nối YouTube không hợp lệ hoặc đã hết hạn — bấm Kết nối lại.');
  pending.delete(query.get('state'));
  if (query.get('error')) throw err(query.get('error') === 'access_denied' ? 'Bạn đã từ chối cấp quyền YouTube.' : `Google báo: ${query.get('error')}`, { back: p.back });
  const client = googleClient();
  const t = await tokenRequest({ code: query.get('code') ?? '', client_id: client.id, client_secret: client.secret, redirect_uri: p.redirect, grant_type: 'authorization_code', code_verifier: p.verifier });
  if (!t.refresh_token) throw err('Google không trả refresh token — vào myaccount.google.com/permissions gỡ quyền của ứng dụng rồi kết nối lại.', { back: p.back });
  const granted = (t.scope ?? SCOPES.join(' ')).split(' ');
  if (!granted.includes(SCOPES[0])) throw err('Chưa tích quyền "Quản lý video YouTube" trên màn hình đồng ý — kết nối lại và tích ô đó.', { back: p.back });
  save({ ...load(), token: { access_token: t.access_token, refresh_token: t.refresh_token, scope: t.scope, expiry: Date.now() + (t.expires_in ?? 3600) * 1000 } });
  try {
    const ch = await api('GET', '/youtube/v3/channels', { query: { part: 'snippet', mine: 'true' } });
    const it = ch.items?.[0];
    if (!it) { save({ ...load(), token: undefined }); throw err('Tài khoản Google này chưa có kênh YouTube — tạo kênh (youtube.com › Tạo kênh) hoặc chọn tài khoản khác.', { back: p.back }); }
    save({ ...load(), channel: it.snippet?.title ?? null, channelId: it.id });
  } catch (e) {
    if (e instanceof YoutubeError && e.back) throw e;
    if (/has not been used|is disabled|accessNotConfigured/i.test(e.message)) { save({ ...load(), token: undefined }); throw err('Dự án Google Cloud chưa bật "YouTube Data API v3" — vào console.cloud.google.com › APIs & Services › Library, bật API đó rồi kết nối lại.', { back: p.back }); }
    /* tên kênh chỉ để hiển thị */
  }
  return p.back;
}

export async function disconnect() {
  const c = load();
  if (c.token?.refresh_token) await fetch(`${URLS.revoke}?token=${encodeURIComponent(c.token.refresh_token)}`, { method: 'POST' }).catch(() => {});
  save({ privacy: c.privacy });
  return status();
}

export function setDefaults({ privacy }) {
  const c = load();
  if (privacy !== undefined) c.privacy = PRIVACY_LABEL[privacy] ? privacy : 'unlisted';
  save(c);
  return status();
}

async function accessToken() {
  const c = load();
  const client = googleClient();
  if (!c.token?.refresh_token) throw err('Chưa kết nối YouTube (Thiết lập › YouTube).', { status: 409 });
  if (!client?.id) throw err('OAuth client Google đã bị xoá ở Thiết lập › Google Drive — dán lại client rồi kết nối lại YouTube.', { status: 409 });
  if (c.token.access_token && c.token.expiry > Date.now() + 60000) return c.token.access_token;
  try {
    const t = await tokenRequest({ client_id: client.id, client_secret: client.secret, refresh_token: c.token.refresh_token, grant_type: 'refresh_token' });
    save({ ...c, token: { ...c.token, access_token: t.access_token, expiry: Date.now() + (t.expires_in ?? 3600) * 1000 } });
    return t.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant' || e.code === 'invalid_client') { save({ ...load(), token: undefined }); throw err('Kết nối YouTube đã hết hạn hoặc bị thu hồi — vào Thiết lập › YouTube bấm Kết nối lại.'); }
    throw e;
  }
}

async function api(method, p, { query, json, base = URLS.api, headers = {}, body, signal, raw } = {}) {
  const url = `${base}${p}${query ? `?${new URLSearchParams(query)}` : ''}`;
  const r = await fetch(url, { method, signal, headers: { authorization: `Bearer ${await accessToken()}`, ...(json ? { 'content-type': 'application/json; charset=UTF-8' } : {}), ...headers }, body: json ? JSON.stringify(json) : body });
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(explain(j, r.status), { status: r.status, reason: j.error?.errors?.[0]?.reason });
  return j;
}
function explain(j, status) {
  const reason = j.error?.errors?.[0]?.reason ?? '';
  const msg = j.error?.message ?? `YouTube trả lỗi ${status}`;
  if (/quotaExceeded|uploadLimitExceeded/.test(reason)) return 'Đã hết hạn mức tải lên YouTube trong ngày (của dự án Google Cloud hoặc của kênh) — thử lại ngày mai.';
  if (/youtubeSignupRequired/.test(reason)) return 'Tài khoản Google chưa có kênh YouTube — tạo kênh trước.';
  if (/accessNotConfigured|has not been used|is disabled/i.test(reason + msg)) return 'Dự án Google Cloud chưa bật "YouTube Data API v3" (console.cloud.google.com › APIs & Services › Library).';
  return msg;
}

// YouTube từ chối dấu < > trong tiêu đề/mô tả; tiêu đề ≤ 100 ký tự, mô tả ≤ 5000 byte
const clean = (s) => String(s ?? '').replace(/[<>]/g, '').trim();
const cutBytes = (s, n) => { let b = Buffer.from(s, 'utf8'); if (b.length <= n) return s; b = b.subarray(0, n); return b.toString('utf8').replace(/�+$/, ''); };

/** đặt ảnh thumbnail cho video. Trả null nếu xong, hoặc chuỗi cảnh báo (không ném lỗi: video đã lên rồi) */
export async function setThumbnail(videoId, image, { signal } = {}) {
  const buf = fs.readFileSync(image);
  if (buf.length > 2 * 1024 * 1024) return 'Ảnh thumbnail lớn hơn 2 MB — YouTube không nhận.';
  const r = await api('POST', '/youtube/v3/thumbnails/set', { base: URLS.upload, raw: true, signal, query: { videoId }, headers: { 'content-type': /\.png$/i.test(image) ? 'image/png' : 'image/jpeg' }, body: buf });
  if (r.ok) return null;
  const j = await r.json().catch(() => ({}));
  if (r.status === 403) return 'YouTube chưa cho kênh này đặt ảnh thumbnail riêng — xác minh kênh bằng số điện thoại (youtube.com/verify) rồi bấm "Cập nhật thumbnail".';
  if (r.status === 429) return 'Kênh vừa đổi thumbnail quá nhiều lần — đợi một lúc rồi bấm "Cập nhật thumbnail".';
  return `Không đặt được thumbnail: ${explain(j, r.status)}`;
}

/** tải phim lên YouTube (luôn tạo video mới). Trả bản ghi {channel, id, link, uploadedAt, title, privacy, thumbnail, warning} */
export async function upload({ file, title, description = '', privacy, thumbnail = null, log = () => {}, signal }) {
  const c = load();
  if (!c.token?.refresh_token) throw err('Chưa kết nối YouTube.');
  const size = fs.statSync(file).size;
  const view = PRIVACY_LABEL[privacy] ? privacy : c.privacy ?? 'unlisted';
  const meta = {
    snippet: { title: cutBytes(clean(title), 300).slice(0, 100) || 'Video hướng dẫn', description: cutBytes(clean(description), 5000), categoryId: CATEGORY, defaultLanguage: 'vi', defaultAudioLanguage: 'vi' },
    status: { privacyStatus: view, selfDeclaredMadeForKids: false, embeddable: true },
  };
  log(`YouTube: kênh ${c.channel ?? '(đã kết nối)'} — tạo video mới (${PRIVACY_LABEL[view]})`);
  const init = await api('POST', '/youtube/v3/videos', {
    base: URLS.upload, raw: true, signal, query: { uploadType: 'resumable', part: 'snippet,status' },
    headers: { 'x-upload-content-type': 'video/mp4', 'x-upload-content-length': String(size) }, json: meta,
  });
  if (!init.ok) { const j = await init.json().catch(() => ({})); throw err(explain(j, init.status), { status: init.status }); }
  const session = init.headers.get('location');
  if (!session) throw err('YouTube không trả địa chỉ phiên tải lên.');
  const video = await sendChunks(session, file, size, { log, signal });
  const id = video.id;
  const link = `https://youtu.be/${id}`;
  let warning = null;
  if (thumbnail && fs.existsSync(thumbnail)) {
    warning = await setThumbnail(id, thumbnail, { signal }).catch((e) => `Không đặt được thumbnail: ${e.message}`);
    log(warning ? `  ! ${warning}` : '  Đã đặt ảnh thumbnail.');
  }
  const locked = video.status?.privacyStatus && video.status.privacyStatus !== view;
  if (locked) { warning = [warning, `YouTube đặt video ở chế độ "${PRIVACY_LABEL[video.status.privacyStatus] ?? video.status.privacyStatus}" (dự án Google Cloud chưa được YouTube kiểm duyệt).`].filter(Boolean).join(' '); log(`  ! ${warning}`); }
  log(`Link YouTube: ${link} (YouTube xử lý video thêm vài phút mới xem được)`);
  return { channel: c.channel, channelId: c.channelId, id, link, uploadedAt: new Date().toISOString(), title: meta.snippet.title, privacy: video.status?.privacyStatus ?? view, thumbnail: !!thumbnail && !warning?.includes('thumbnail'), warning };
}

// gửi file theo khúc; rớt mạng thì hỏi YouTube đã nhận tới đâu rồi gửi tiếp (tối đa 5 lần liên tiếp)
async function sendChunks(session, file, size, { log, signal }) {
  const fd = fs.openSync(file, 'r');
  try {
    let at = 0, last = -1, tries = 0;
    while (true) {
      const n = Math.min(CHUNK, size - at);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, at);
      let res;
      try {
        res = await fetch(session, { method: 'PUT', signal, headers: { authorization: `Bearer ${await accessToken()}`, 'content-range': `bytes ${at}-${at + n - 1}/${size}` }, body: buf });
      } catch (e) {
        if (signal?.aborted || ++tries > 5) throw e;
        log(`  rớt kết nối, thử lại (${tries}/5)…`);
        await new Promise((ok) => setTimeout(ok, 3000 * tries));
        const q = await fetch(session, { method: 'PUT', signal, headers: { authorization: `Bearer ${await accessToken()}`, 'content-range': `bytes */${size}` } }).catch(() => null);
        if (q?.status === 308) { const range = q.headers.get('range'); at = range ? +range.split('-')[1] + 1 : 0; continue; }
        if (q?.ok) return q.json();
        continue;
      }
      if (res.status === 308) {
        const range = res.headers.get('range');
        at = range ? +range.split('-')[1] + 1 : at;
        tries = 0;
      } else if (res.ok) {
        log('  YouTube 100%');
        return res.json();
      } else {
        const j = await res.json().catch(() => ({}));
        throw err(explain(j, res.status), { status: res.status });
      }
      const pc = Math.floor((100 * at) / size);
      if (pc >= last + 10) { last = pc; log(`  YouTube ${pc}% (${(at / 1e6).toFixed(0)}/${(size / 1e6).toFixed(0)} MB)`); }
    }
  } finally { fs.closeSync(fd); }
}
