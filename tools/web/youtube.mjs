// Đẩy phim lên YouTube (YouTube Data API v3) với tiêu đề, mô tả, quyền xem và ảnh thumbnail.
// - Dùng CHUNG OAuth client "Desktop app" với Google Drive (Thiết lập › Google Drive) nhưng token RIÊNG: kênh YouTube có thể
//   thuộc tài khoản Google khác tài khoản Drive. Token lưu NGOÀI repo: <thư mục cấu hình>/youtube.json (quyền 600).
// - Quyền xin: youtube.upload (tải video + đặt thumbnail), youtube.readonly (đọc tên kênh, playlist), youtube (thêm video vào playlist).
// - 2.1.0 nhiều kênh: mỗi lần kết nối Google cho MỘT kênh (kênh/tài khoản thương hiệu chọn trên màn hình Google); lưu danh sách
//   kênh, mỗi kênh một token. Người chỉ được mời (Manager hay Editor qua channel permissions) thì API không thấy kênh đó.
// - Dự án Google Cloud phải BẬT "YouTube Data API v3". Dự án chưa qua kiểm duyệt (audit) của YouTube: video tải lên bằng API
//   có thể bị khoá ở chế độ Riêng tư — báo rõ trên trang Thiết lập.
// - YouTube không cho thay file của video đã đăng → đẩy lại = tạo video mới (link mới); video cũ giữ nguyên trên kênh.
// - Ảnh thumbnail riêng: JPG/PNG ≤ 2 MB; kênh cần xác minh số điện thoại. Lỗi thumbnail không làm hỏng việc đẩy video.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readConf, writeConf, dataDir } from '../config.mjs';
import { googleClient, GOOGLE_URLS as URLS, tokenRequest } from './drive.mjs';

const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/youtube'];
const CHUNK = 8 * 1024 * 1024; // bội số 256 KiB theo yêu cầu resumable upload
export const PRIVACY_LABEL = { public: 'Công khai', unlisted: 'Không công khai (ai có link)', private: 'Riêng tư' };
export const CATEGORY = '27'; // Giáo dục

export class YoutubeError extends Error {}
const err = (msg, extra = {}) => Object.assign(new YoutubeError(msg), extra);
const save = (c) => writeConf('youtube.json', c, { secret: true });
/** { privacy, defaultId, channels: [{ id, title, token }] }. Bản cũ (≤ 2.0.x) chỉ có một kênh { token, channel, channelId }. */
function load() {
  const c = readConf('youtube.json', {});
  if (c.channels) return c;
  const one = c.token?.refresh_token ? [{ id: c.channelId ?? 'mac-dinh', title: c.channel ?? '', token: c.token }] : [];
  return { privacy: c.privacy, defaultId: one[0]?.id ?? '', channels: one };
}
const defaultOf = (c) => c.channels.find((x) => x.id === c.defaultId) ?? c.channels[0] ?? null;
const canPlaylist = (ch) => (ch.token?.scope ?? '').split(' ').includes(SCOPES[2]);
/** kênh theo id (bỏ trống: kênh mặc định). Kênh đã chọn mà máy này chưa kết nối → báo lỗi, KHÔNG đăng nhầm sang kênh khác */
function pick(channelId, c = load()) {
  if (!c.channels.length) throw err('Chưa kết nối YouTube (Thiết lập › YouTube).', { status: 409 });
  const ch = channelId ? c.channels.find((x) => x.id === channelId) : defaultOf(c);
  if (!ch) throw err('Kênh YouTube đã chọn cho phim chưa được kết nối trên máy này — vào Thiết lập › YouTube bấm "Thêm kênh", hoặc chọn kênh khác cho phim.', { status: 409 });
  return ch;
}

export function status() {
  const c = load(), def = defaultOf(c);
  return {
    configured: !!googleClient()?.id, connected: c.channels.length > 0, channel: def?.title || null, channelId: def?.id ?? null, privacy: c.privacy ?? 'unlisted',
    channels: c.channels.map((x) => ({ id: x.id, title: x.title || x.id, playlists: canPlaylist(x) })),
  };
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
  const token = { access_token: t.access_token, refresh_token: t.refresh_token, scope: t.scope ?? SCOPES.join(' '), expiry: Date.now() + (t.expires_in ?? 3600) * 1000 };
  let it;
  try {
    const ch = await api('GET', '/youtube/v3/channels', { bearer: token.access_token, query: { part: 'snippet', mine: 'true' } });
    it = ch.items?.[0];
  } catch (e) {
    if (/has not been used|is disabled|accessNotConfigured|chưa bật/i.test(e.message)) throw err('Dự án Google Cloud chưa bật "YouTube Data API v3" — vào console.cloud.google.com › APIs & Services › Library, bật API đó rồi kết nối lại.', { back: p.back });
    throw err(`Không đọc được kênh vừa chọn: ${e.message}`, { back: p.back });
  }
  if (!it) throw err('Tài khoản Google này chưa có kênh YouTube — tạo kênh (youtube.com › Tạo kênh) hoặc chọn kênh khác.', { back: p.back });
  const c = load();
  const entry = { id: it.id, title: it.snippet?.title ?? '', token };
  const i = c.channels.findIndex((x) => x.id === it.id);
  if (i >= 0) c.channels[i] = entry; else c.channels.push(entry); // kết nối lại cùng kênh: thay token
  save({ privacy: c.privacy, defaultId: defaultOf(c).id, channels: c.channels });
  return p.back;
}

/** ngắt một kênh (bỏ trống: ngắt tất cả) */
export async function disconnect(channelId) {
  const c = load();
  const gone = c.channels.filter((x) => !channelId || x.id === channelId);
  for (const x of gone) if (x.token?.refresh_token) await fetch(`${URLS.revoke}?token=${encodeURIComponent(x.token.refresh_token)}`, { method: 'POST' }).catch(() => {});
  const channels = load().channels.filter((x) => !gone.some((g) => g.id === x.id));
  save({ privacy: c.privacy, defaultId: defaultOf({ ...c, channels })?.id ?? '', channels });
  return status();
}

export function setDefaults({ privacy, channelId }) {
  const c = load();
  if (privacy !== undefined) c.privacy = PRIVACY_LABEL[privacy] ? privacy : 'unlisted';
  if (channelId !== undefined) c.defaultId = pick(channelId, c).id;
  save(c);
  return status();
}

/** ghi lại kênh theo id trên bản mới nhất của file (việc khác có thể vừa thêm kênh) */
function patchChannel(id, patch) {
  const c = load();
  c.channels = patch ? c.channels.map((x) => (x.id === id ? { ...x, ...patch } : x)) : c.channels.filter((x) => x.id !== id);
  save(c);
}

async function accessToken(channelId) {
  const ch = pick(channelId);
  const client = googleClient();
  if (!client?.id) throw err('OAuth client Google đã bị xoá ở Thiết lập › Google Drive — dán lại client rồi kết nối lại YouTube.', { status: 409 });
  if (ch.token.access_token && ch.token.expiry > Date.now() + 60000) return ch.token.access_token;
  try {
    const t = await tokenRequest({ client_id: client.id, client_secret: client.secret, refresh_token: ch.token.refresh_token, grant_type: 'refresh_token' });
    patchChannel(ch.id, { token: { ...ch.token, access_token: t.access_token, expiry: Date.now() + (t.expires_in ?? 3600) * 1000 } });
    return t.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant' || e.code === 'invalid_client') { patchChannel(ch.id, null); throw err(`Kết nối YouTube của kênh "${ch.title || ch.id}" đã hết hạn hoặc bị thu hồi — vào Thiết lập › YouTube bấm "Thêm kênh" rồi chọn lại kênh đó.`); }
    throw e;
  }
}

// ───────── playlist của một kênh (nhớ 10 phút trên máy để form mở nhanh, bớt tốn hạn mức)
const listFile = () => path.join(dataDir(), 'youtube-playlists.json');
const readLists = () => { try { return JSON.parse(fs.readFileSync(listFile(), 'utf8')); } catch { return {}; } };
export async function playlists(channelId, { fresh = false } = {}) {
  const ch = pick(channelId);
  const saved = readLists()[ch.id];
  if (!fresh && saved && Date.now() - saved.at < 600000) return saved.list;
  const list = [];
  let page = '';
  do {
    const j = await api('GET', '/youtube/v3/playlists', { channelId: ch.id, query: { part: 'snippet,contentDetails,status', mine: 'true', maxResults: '50', ...(page ? { pageToken: page } : {}) } });
    for (const x of j.items ?? []) list.push({ id: x.id, title: x.snippet?.title ?? x.id, count: x.contentDetails?.itemCount ?? 0, privacy: x.status?.privacyStatus ?? '' });
    page = j.nextPageToken ?? '';
  } while (page && list.length < 1000);
  try { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(listFile(), JSON.stringify({ ...readLists(), [ch.id]: { at: Date.now(), list } })); } catch { /* không lưu đệm được: vẫn trả danh sách */ }
  return list;
}

async function api(method, p, { query, json, base = URLS.api, headers = {}, body, signal, raw, channelId, bearer } = {}) {
  const url = `${base}${p}${query ? `?${new URLSearchParams(query)}` : ''}`;
  const r = await fetch(url, { method, signal, headers: { authorization: `Bearer ${bearer ?? (await accessToken(channelId))}`, ...(json ? { 'content-type': 'application/json; charset=UTF-8' } : {}), ...headers }, body: json ? JSON.stringify(json) : body });
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(explain(j, r.status), { status: r.status, reason: j.error?.errors?.[0]?.reason });
  return j;
}
function explain(j, status) {
  const reason = j.error?.errors?.[0]?.reason ?? '';
  const msg = j.error?.message ?? `YouTube trả lỗi ${status}`;
  if (/insufficientPermissions|insufficient authentication scopes/i.test(reason + msg)) return 'Kênh này chưa được cấp đủ quyền — vào Thiết lập › YouTube bấm "Thêm kênh", chọn lại kênh và tích đủ các ô quyền.';
  if (/quotaExceeded|uploadLimitExceeded/.test(reason)) return 'Đã hết hạn mức tải lên YouTube trong ngày (của dự án Google Cloud hoặc của kênh) — thử lại ngày mai.';
  if (/youtubeSignupRequired/.test(reason)) return 'Tài khoản Google chưa có kênh YouTube — tạo kênh trước.';
  if (/accessNotConfigured|has not been used|is disabled/i.test(reason + msg)) return 'Dự án Google Cloud chưa bật "YouTube Data API v3" (console.cloud.google.com › APIs & Services › Library).';
  return msg;
}

// YouTube từ chối dấu < > trong tiêu đề/mô tả; tiêu đề ≤ 100 ký tự, mô tả ≤ 5000 byte
const clean = (s) => String(s ?? '').replace(/[<>]/g, '').trim();
const cutBytes = (s, n) => { let b = Buffer.from(s, 'utf8'); if (b.length <= n) return s; b = b.subarray(0, n); return b.toString('utf8').replace(/�+$/, ''); };

/** đặt ảnh thumbnail cho video. Trả null nếu xong, hoặc chuỗi cảnh báo (không ném lỗi: video đã lên rồi) */
export async function setThumbnail(videoId, image, { signal, channelId } = {}) {
  const buf = fs.readFileSync(image);
  if (buf.length > 2 * 1024 * 1024) return 'Ảnh thumbnail lớn hơn 2 MB — YouTube không nhận.';
  const r = await api('POST', '/youtube/v3/thumbnails/set', { base: URLS.upload, raw: true, signal, channelId, query: { videoId }, headers: { 'content-type': /\.png$/i.test(image) ? 'image/png' : 'image/jpeg' }, body: buf });
  if (r.ok) return null;
  const j = await r.json().catch(() => ({}));
  if (r.status === 403) return 'YouTube chưa cho kênh này đặt ảnh thumbnail riêng — xác minh kênh bằng số điện thoại (youtube.com/verify) rồi bấm "Cập nhật thumbnail".';
  if (r.status === 429) return 'Kênh vừa đổi thumbnail quá nhiều lần — đợi một lúc rồi bấm "Cập nhật thumbnail".';
  return `Không đặt được thumbnail: ${explain(j, r.status)}`;
}

/** tải phim lên YouTube (luôn tạo video mới). Trả bản ghi {channel, id, link, uploadedAt, title, privacy, thumbnail, warning} */
export async function upload({ file, title, description = '', privacy, thumbnail = null, channelId = '', playlists: lists = [], log = () => {}, signal }) {
  const c = load(), ch = pick(channelId, c);
  const size = fs.statSync(file).size;
  const view = PRIVACY_LABEL[privacy] ? privacy : c.privacy ?? 'unlisted';
  const meta = {
    snippet: { title: cutBytes(clean(title), 300).slice(0, 100) || 'Video hướng dẫn', description: cutBytes(clean(description), 5000), categoryId: CATEGORY, defaultLanguage: 'vi', defaultAudioLanguage: 'vi' },
    status: { privacyStatus: view, selfDeclaredMadeForKids: false, embeddable: true },
  };
  log(`YouTube: kênh ${ch.title || '(đã kết nối)'} — tạo video mới (${PRIVACY_LABEL[view]})`);
  const init = await api('POST', '/youtube/v3/videos', {
    base: URLS.upload, raw: true, signal, channelId: ch.id, query: { uploadType: 'resumable', part: 'snippet,status' },
    headers: { 'x-upload-content-type': 'video/mp4', 'x-upload-content-length': String(size) }, json: meta,
  });
  if (!init.ok) { const j = await init.json().catch(() => ({})); throw err(explain(j, init.status), { status: init.status }); }
  const session = init.headers.get('location');
  if (!session) throw err('YouTube không trả địa chỉ phiên tải lên.');
  const video = await sendChunks(session, file, size, { log, signal, channelId: ch.id });
  const id = video.id;
  const link = `https://youtu.be/${id}`;
  let warning = null;
  if (thumbnail && fs.existsSync(thumbnail)) {
    warning = await setThumbnail(id, thumbnail, { signal, channelId: ch.id }).catch((e) => `Không đặt được thumbnail: ${e.message}`);
    log(warning ? `  ! ${warning}` : '  Đã đặt ảnh thumbnail.');
  }
  const locked = video.status?.privacyStatus && video.status.privacyStatus !== view;
  if (locked) { warning = [warning, `YouTube đặt video ở chế độ "${PRIVACY_LABEL[video.status.privacyStatus] ?? video.status.privacyStatus}" (dự án Google Cloud chưa được YouTube kiểm duyệt).`].filter(Boolean).join(' '); log(`  ! ${warning}`); }
  const added = [];
  for (const pl of lists) { // video đã lên rồi: lỗi playlist chỉ cảnh báo, không làm mất bản ghi video
    try {
      await api('POST', '/youtube/v3/playlistItems', { channelId: ch.id, signal, query: { part: 'snippet' }, json: { snippet: { playlistId: pl.id, resourceId: { kind: 'youtube#video', videoId: id } } } });
      added.push({ id: pl.id, title: pl.title });
      log(`  Đã thêm vào playlist "${pl.title}".`);
    } catch (e) {
      const w = `Chưa thêm được vào playlist "${pl.title}": ${e.message}`;
      warning = [warning, w].filter(Boolean).join(' ');
      log(`  ! ${w}`);
    }
  }
  log(`Link YouTube: ${link} (YouTube xử lý video thêm vài phút mới xem được)`);
  return { channel: ch.title, channelId: ch.id, playlists: added, id, link, uploadedAt: new Date().toISOString(), title: meta.snippet.title, privacy: video.status?.privacyStatus ?? view, thumbnail: !!thumbnail && !warning?.includes('thumbnail'), warning };
}

// gửi file theo khúc; rớt mạng thì hỏi YouTube đã nhận tới đâu rồi gửi tiếp (tối đa 5 lần liên tiếp)
async function sendChunks(session, file, size, { log, signal, channelId }) {
  const fd = fs.openSync(file, 'r');
  try {
    let at = 0, last = -1, tries = 0;
    while (true) {
      const n = Math.min(CHUNK, size - at);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, at);
      let res;
      try {
        res = await fetch(session, { method: 'PUT', signal, headers: { authorization: `Bearer ${await accessToken(channelId)}`, 'content-range': `bytes ${at}-${at + n - 1}/${size}` }, body: buf });
      } catch (e) {
        if (signal?.aborted || ++tries > 5) throw e;
        log(`  rớt kết nối, thử lại (${tries}/5)…`);
        await new Promise((ok) => setTimeout(ok, 3000 * tries));
        const q = await fetch(session, { method: 'PUT', signal, headers: { authorization: `Bearer ${await accessToken(channelId)}`, 'content-range': `bytes */${size}` } }).catch(() => null);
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
