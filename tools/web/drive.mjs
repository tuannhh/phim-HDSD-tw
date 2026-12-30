// Kết nối Google Drive (cùng cách làm với Xưởng phim): OAuth "ứng dụng máy tính" (loopback + PKCE).
//   - đẩy phim thành phẩm lên Drive: "Phim HDSD TW/<Tên sản phẩm>/<Tên phim>.mp4"
//   - lấy nguồn phim (video quay màn hình + kịch bản) từ link Drive
// - Quyền xin: drive.file — chỉ thấy/sửa file do ứng dụng tạo. Lấy nguồn từ thư mục Drive cần cấp thêm drive.readonly
//   (chỉ đọc). Không có quyền đọc vẫn tải được FILE đã chia sẻ "bất kỳ ai có đường liên kết".
// - OAuth client + token lưu NGOÀI repo: <thư mục cấu hình>/google.json (quyền 600). Không trả secret/token về trình duyệt.
// - OAuth client có sẵn của ứng dụng: <ứng dụng>/config/google-oauth.json (bộ cài đặt vào lúc đóng gói, KHÔNG có trong repo —
//   .gitignore). TW chưa dán client riêng thì dùng client này; dán client riêng thì client riêng thắng.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { CONF_DIR, dataDir } from '../config.mjs';
import { ROOT } from '../platform.mjs';

const BASE = process.env.PHIM_GOOGLE_BASE; // chỉ dùng khi kiểm thử với máy chủ giả lập
const URLS = BASE
  ? { auth: `${BASE}/o/oauth2/v2/auth`, token: `${BASE}/token`, revoke: `${BASE}/revoke`, api: BASE, upload: `${BASE}/upload` }
  : { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke', api: 'https://www.googleapis.com', upload: 'https://www.googleapis.com/upload' };
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SCOPE_READ = 'https://www.googleapis.com/auth/drive.readonly';
const FOLDER = 'application/vnd.google-apps.folder';
export const ROOT_FOLDER = 'Phim HDSD TW';
// Beta 22/12: cả đội TW dùng chung MỘT tài khoản Google → thư mục chung "TW Film Agent/<Tên TW>/<Tên phim>" + Sheet tổng hợp
export const TEAM_ROOT = 'TW Film Agent';
const CHUNK = 8 * 1024 * 1024; // bội số của 256 KiB theo yêu cầu của resumable upload

export class DriveError extends Error {}

// ───────── lưu cấu hình (ngoài repo)
const CONF = path.join(CONF_DIR, 'google.json');
const load = () => { try { return JSON.parse(fs.readFileSync(CONF, 'utf8')); } catch { return {}; } };
const save = (c) => {
  fs.mkdirSync(CONF_DIR, { recursive: true, mode: 0o700 });
  const tmp = `${CONF}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(c, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, CONF);
};

/** file JSON của Google Cloud ({"installed": {client_id, client_secret}}) → { id, secret }; lỗi thì ném DriveError */
export function parseClientJson(j) {
  const k = j?.installed ?? j?.web ?? j ?? {};
  if (j?.web && !j.installed) throw new DriveError('Đây là client kiểu "Web application". Hãy tạo client kiểu "Desktop app" rồi dán file JSON của nó.');
  return { id: String(k.client_id ?? '').trim(), secret: String(k.client_secret ?? '').trim() };
}
export const BUILTIN_CLIENT_FILE = path.join(ROOT, 'config', 'google-oauth.json');
/** OAuth client đi kèm bộ cài; không có / hỏng → null */
export function builtinClient() {
  try {
    const c = parseClientJson(JSON.parse(fs.readFileSync(BUILTIN_CLIENT_FILE, 'utf8')));
    return /^[\w.-]+\.apps\.googleusercontent\.com$/.test(c.id) && c.secret ? c : null;
  } catch { return null; }
}
/** client đang dùng: client TW tự dán (nếu có), không thì client có sẵn của ứng dụng */
export const googleClient = () => load().client ?? builtinClient();

export const status = () => {
  const c = load();
  return { configured: !!googleClient()?.id, builtin: !c.client?.id && !!builtinClient(), connected: !!c.token?.refresh_token, canRead: !!c.token?.refresh_token && (c.token.scope ?? '').split(' ').includes(SCOPE_READ), account: c.account ?? null, root: TEAM_ROOT };
};

// Nhận client id/secret: dán nguyên file JSON tải từ Google Cloud, hoặc nhập 2 ô.
export function saveClient(input) {
  let id = String(input.clientId ?? '').trim(), secret = String(input.clientSecret ?? '').trim();
  if (input.json) {
    let j;
    try { j = JSON.parse(input.json); } catch { throw new DriveError('Nội dung không phải JSON hợp lệ — dán nguyên file client_secret_….json tải từ Google Cloud.'); }
    ({ id, secret } = parseClientJson(j));
  }
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id) && !BASE) throw new DriveError('Client ID không đúng dạng …apps.googleusercontent.com');
  if (!secret || secret.length > 200) throw new DriveError('Thiếu client secret.');
  const c = load();
  const changed = c.client?.id !== id;
  save({ ...c, client: { id, secret }, ...(changed ? { token: undefined, account: undefined } : {}) });
}

// ───────── OAuth loopback + PKCE
const pending = new Map(); // state → { verifier, redirect, back, at }
const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function authUrl(port, back = '#/settings', { read = false } = {}) {
  const client = googleClient();
  if (!client?.id) throw new DriveError('Chưa có OAuth client — dán client ở trang Thiết lập › Google Drive trước.');
  for (const [k, v] of pending) if (Date.now() - v.at > 600000) pending.delete(k);
  const state = b64url(crypto.randomBytes(24));
  const verifier = b64url(crypto.randomBytes(48));
  const redirect = `http://127.0.0.1:${port}/api/drive/callback`;
  pending.set(state, { verifier, redirect, read, back: /^#\/[\w/?=&.-]*$/.test(back) ? back : '#/settings', at: Date.now() });
  const q = new URLSearchParams({
    client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: read ? `${SCOPE} ${SCOPE_READ}` : SCOPE, access_type: 'offline', prompt: 'consent',
    include_granted_scopes: 'true', state, code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
  });
  return `${URLS.auth}?${q}`;
}

/** địa chỉ OAuth/API Google (dùng chung với youtube.mjs — cùng OAuth client "Desktop app") */
export const GOOGLE_URLS = URLS;
export const tokenRequest = async (params) => {
  const r = await fetch(URLS.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new DriveError(j.error_description || j.error || `Google trả lỗi ${r.status}`); e.code = j.error; throw e; }
  return j;
};

// Google chuyển về /api/drive/callback?code&state → đổi code lấy token. Trả về hash để chuyển trình duyệt về.
export async function handleCallback(query) {
  const p = pending.get(query.get('state') ?? '');
  if (!p) throw new DriveError('Phiên kết nối không hợp lệ hoặc đã hết hạn — bấm Kết nối lại.');
  pending.delete(query.get('state'));
  if (query.get('error')) throw Object.assign(new DriveError(query.get('error') === 'access_denied' ? 'Bạn đã từ chối cấp quyền.' : `Google báo: ${query.get('error')}`), { back: p.back });
  const c = load();
  const client = googleClient();
  const t = await tokenRequest({ code: query.get('code') ?? '', client_id: client.id, client_secret: client.secret, redirect_uri: p.redirect, grant_type: 'authorization_code', code_verifier: p.verifier });
  if (!t.refresh_token) throw Object.assign(new DriveError('Google không trả refresh token — vào myaccount.google.com/permissions gỡ quyền của ứng dụng rồi kết nối lại.'), { back: p.back });
  if (t.scope && !t.scope.split(' ').includes(SCOPE)) throw Object.assign(new DriveError('Chưa tích quyền Google Drive trên màn hình đồng ý — kết nối lại và tích ô quyền Drive.'), { back: p.back });
  save({ ...c, token: { access_token: t.access_token, refresh_token: t.refresh_token, scope: t.scope ?? (p.read ? `${SCOPE} ${SCOPE_READ}` : SCOPE), expiry: Date.now() + (t.expires_in ?? 3600) * 1000 } });
  if (p.read && t.scope && !t.scope.split(' ').includes(SCOPE_READ)) throw Object.assign(new DriveError('Đã kết nối nhưng chưa tích quyền "xem file trên Google Drive" — ứng dụng chưa đọc được nguồn phim trong Drive. Bấm lại nút và tích ô đó.'), { back: p.back });
  try {
    const about = await api('GET', '/drive/v3/about', { query: { fields: 'user(emailAddress,displayName)' } });
    save({ ...load(), account: about.user?.emailAddress ?? about.user?.displayName ?? null });
  } catch { /* chỉ để hiển thị tên tài khoản */ }
  return p.back;
}

export async function disconnect() {
  const c = load();
  if (c.token?.refresh_token) await fetch(`${URLS.revoke}?token=${encodeURIComponent(c.token.refresh_token)}`, { method: 'POST' }).catch(() => {});
  save({ ...c, token: undefined, account: undefined });
}
export const forgetClient = () => { const c = load(); save({ ...c, client: undefined, token: undefined, account: undefined }); };

async function accessToken() {
  const c = load();
  if (!c.token?.refresh_token) throw new DriveError('Chưa kết nối Google Drive.');
  if (c.token.access_token && c.token.expiry > Date.now() + 60000) return c.token.access_token;
  try {
    const client = googleClient();
    const t = await tokenRequest({ client_id: client.id, client_secret: client.secret, refresh_token: c.token.refresh_token, grant_type: 'refresh_token' });
    save({ ...c, token: { ...c.token, access_token: t.access_token, expiry: Date.now() + (t.expires_in ?? 3600) * 1000 } });
    return t.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant' || e.code === 'invalid_client') { save({ ...load(), token: undefined }); throw new DriveError('Kết nối Google Drive đã hết hạn hoặc bị thu hồi — vào trang Thiết lập › Google Drive bấm Kết nối lại.'); }
    throw e;
  }
}

export async function api(method, p, { query, json, base = URLS.api, headers = {}, body, signal, raw } = {}) {
  const url = `${base}${p}${query ? `?${new URLSearchParams(query)}` : ''}`;
  const r = await fetch(url, { method, signal, headers: { authorization: `Bearer ${await accessToken()}`, ...(json ? { 'content-type': 'application/json; charset=UTF-8' } : {}), ...headers }, body: json ? JSON.stringify(json) : body });
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new DriveError(j.error?.message || `Google Drive trả lỗi ${r.status}`); e.status = r.status; throw e; }
  return j;
}

// ───────── thư mục + tải file
const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
// Dấu của thư mục/Sheet do ứng dụng tạo (appProperties: chỉ OAuth client của ứng dụng đọc được). Khi kết nối có thêm
// quyền xem Drive, truy vấn theo tên thấy cả thư mục người dùng tạo tay trùng tên — quyền drive.file không ghi được
// vào đó. Chỉ nhận thư mục có dấu này; thư mục tạo tay trùng tên thì bỏ qua, ứng dụng tạo thư mục của mình.
export const APP_MARK = { twFilmAgent: '1' };
/** file/thư mục tên `name` trong `parent` do ứng dụng tạo, tạo sớm nhất (hai máy cùng tạo một lúc → mọi máy cùng dùng cái cũ nhất) */
export async function findOldest(name, parent, mime = FOLDER) {
  const found = await api('GET', '/drive/v3/files', { query: { q: `mimeType='${mime}' and name='${q(name)}' and '${q(parent)}' in parents and trashed=false and appProperties has { key='twFilmAgent' and value='1' }`, fields: 'files(id,name,createdTime)', orderBy: 'createdTime', pageSize: '10', spaces: 'drive' } });
  return found.files?.[0]?.id ?? null;
}
/** tìm hoặc tạo; vừa tạo mà máy khác đã tạo trước (cùng tài khoản chung) → bỏ cái mình vừa tạo (còn trống), dùng cái cũ nhất */
export async function ensureFolder(name, parent, { mime = FOLDER, create } = {}) {
  const have = await findOldest(name, parent, mime);
  if (have) return have;
  const id = create ? await create() : (await api('POST', '/drive/v3/files', { query: { fields: 'id' }, json: { name, mimeType: mime, parents: [parent], appProperties: APP_MARK } })).id;
  const oldest = await findOldest(name, parent, mime);
  if (oldest && oldest !== id) { await api('PATCH', `/drive/v3/files/${id}`, { json: { trashed: true } }).catch(() => {}); return oldest; }
  return id;
}
export const alive = async (id) => { try { const f = await api('GET', `/drive/v3/files/${id}`, { query: { fields: 'id,trashed' } }); return !f.trashed; } catch (e) { if (e.status === 404) return false; throw e; } };

// Thư mục "Phim HDSD TW/<tên sản phẩm>"; nhớ id theo tài khoản ở <dữ liệu>/drive-folders.json
export async function productFolder(name) {
  const f = path.join(dataDir(), 'drive-folders.json');
  const st = status();
  let m = {};
  try { m = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const key = `${st.account}|${name}`;
  if (m[key] && (await alive(m[key]))) return m[key];
  const root = await ensureFolder(ROOT_FOLDER, 'root');
  m[key] = await ensureFolder(name, root);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(m, null, 1));
  return m[key];
}

/** thư mục theo đường dẫn (vd. ["TW Film Agent", "Nguyễn A", "Phim X"]) bắt đầu từ My Drive; nhớ id theo tài khoản */
export async function folderPath(names) {
  const f = path.join(dataDir(), 'drive-folders.json');
  let m = {};
  try { m = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const key = `${status().account}|/${names.join('/')}`;
  if (m[key] && (await alive(m[key]))) return m[key];
  let parent = 'root';
  for (const n of names) parent = await ensureFolder(n, parent);
  m[key] = parent;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(m, null, 1));
  return parent;
}
export const folderLink = (id) => `https://drive.google.com/drive/folders/${id}`;

// Resumable upload (theo khúc 8 MiB, báo tiến độ). Có fileId → ghi đè nội dung file cũ (giữ nguyên link chia sẻ).
export async function uploadFile(local, { name, parent, fileId, mime = 'application/octet-stream', onProgress, signal }) {
  const size = fs.statSync(local).size;
  const init = async (id) => api(id ? 'PATCH' : 'POST', id ? `/drive/v3/files/${id}` : '/drive/v3/files', {
    base: URLS.upload, raw: true, signal, query: { uploadType: 'resumable', fields: 'id,name,webViewLink' },
    headers: { 'x-upload-content-type': mime, 'x-upload-content-length': String(size) }, json: id ? { name } : { name, parents: [parent] },
  });
  let r = await init(fileId);
  if (fileId && r.status === 404) r = await init(null); // file cũ đã bị xoá trên Drive → tạo mới
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new DriveError(j.error?.message || `Không mở được phiên tải lên (${r.status})`); }
  const session = r.headers.get('location');
  if (!session) throw new DriveError('Google không trả địa chỉ phiên tải lên.');
  const fd = fs.openSync(local, 'r');
  try {
    let at = 0;
    while (true) {
      const n = Math.min(CHUNK, size - at);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, at);
      const res = await fetch(session, { method: 'PUT', signal, headers: { authorization: `Bearer ${await accessToken()}`, 'content-range': size ? `bytes ${at}-${at + n - 1}/${size}` : 'bytes */0' }, body: buf });
      if (res.status === 308) {
        const range = res.headers.get('range'); // "bytes=0-8388607"
        at = range ? +range.split('-')[1] + 1 : at;
        onProgress?.(at, size);
        continue;
      }
      if (res.ok) { onProgress?.(size, size); return await res.json(); }
      const j = await res.json().catch(() => ({}));
      throw new DriveError(j.error?.message || `Tải lên lỗi (${res.status})`);
    }
  } finally { fs.closeSync(fd); }
}

export const safe = (s) => String(s).replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

/** thư mục của một phim trong Drive chung: TW Film Agent/<TW>/<Tên phim> */
export const filmFolderNames = ({ tw, title }) => [TEAM_ROOT, safe(tw) || 'Chưa ghi TW', safe(title) || 'Phim'];

/** Đẩy MP4 (+ SRT) của một phim lên Drive. prev = bản ghi lần trước (ghi đè đúng file cũ, giữ nguyên link chia sẻ).
 *  folder: tên các cấp thư mục (filmFolderNames); không có thì theo cách cũ "Phim HDSD TW/<sản phẩm>" */
export async function uploadFilm({ mp4, srt, product, name, folder: names, prev = {}, log = () => {}, signal }) {
  if (!fs.existsSync(mp4)) throw new DriveError('Phim chưa có bản MP4 — dựng phim trước.');
  const st = status();
  const folder = names ? names.join('/') : `${ROOT_FOLDER}/${safe(product || 'Khác')}`;
  log(`Google Drive: ${st.account ?? 'đã kết nối'} → ${folder}`);
  const parent = names ? await folderPath(names) : await productFolder(safe(product || 'Khác'));
  const same = prev.account === st.account && (!prev.folderId || prev.folderId === parent); // đổi tài khoản/thư mục → tạo file mới
  let last = -1;
  const m = fs.statSync(mp4);
  const fm = await uploadFile(mp4, { name: `${safe(name)}.mp4`, parent, fileId: same ? prev.mp4?.id : null, mime: 'video/mp4', signal,
    onProgress: (a, b) => { const p = Math.floor((100 * a) / Math.max(1, b)); if (p >= last + 10 || p === 100) { last = p; log(`  tải lên ${p}% (${(a / 1e6).toFixed(1)}/${(b / 1e6).toFixed(1)} MB)`); } } });
  const record = { account: st.account, folderId: parent, folder, folderLink: folderLink(parent), uploadedAt: new Date().toISOString(), mp4: { id: fm.id, link: fm.webViewLink, mtime: m.mtimeMs, size: m.size } };
  if (srt && fs.existsSync(srt)) {
    const r = await uploadFile(srt, { name: `${safe(name)}.srt`, parent, fileId: same ? prev.srt?.id : null, mime: 'application/x-subrip', signal });
    record.srt = { id: r.id, link: r.webViewLink };
    log('  phụ đề SRT: xong');
  }
  log(`Link Drive: ${fm.webViewLink ?? '(không có)'}`);
  return record;
}

// ───────── tư liệu từ Drive (đọc)
const EXPORT = {
  'application/vnd.google-apps.document': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
  'application/vnd.google-apps.presentation': ['application/vnd.openxmlformats-officedocument.presentationml.presentation', '.pptx'],
  'application/vnd.google-apps.spreadsheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'],
};
// nguồn phim: video quay màn hình + kịch bản/tư liệu
const READABLE = /\.(mp4|mov|mkv|webm|avi|m4v|pdf|docx?|pptx|xlsx|xls|csv|txt|md|srt|jpe?g|png|webp)$/i;
const ASKED = /\.zip$/i; // chỉ tải khi nơi gọi nhận zip (phim Sự kiện, PR)
const MAX_FILES = 200;

// Nhận các dạng link: /file/d/<id>, /drive/folders/<id>, open?id=<id>, docs.google.com/<loại>/d/<id>
export function parseLink(link) {
  let u;
  try { u = new URL(String(link).trim()); } catch { return null; }
  if (!/(^|\.)(drive|docs)\.google\.com$/.test(u.hostname)) return null;
  const m = /\/folders\/([\w-]{10,})/.exec(u.pathname);
  if (m) return { id: m[1], folder: true };
  const d = /\/(document|presentation|spreadsheets)\/d\/([\w-]{10,})/.exec(u.pathname);
  if (d) return { id: d[2], folder: false, kind: d[1] };
  const f = /\/file\/d\/([\w-]{10,})/.exec(u.pathname) ?? /^([\w-]{10,})$/.exec(u.searchParams.get('id') ?? '');
  return f ? { id: f[1], folder: false } : null;
}

const toFile = async (res, dest) => {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, dest);
  return dest;
};
const cacheFile = (dir) => path.join(dir, '.drive-cache.json');
const readCache = (dir) => { try { return JSON.parse(fs.readFileSync(cacheFile(dir), 'utf8')); } catch { return {}; } };

// Có quyền đọc: dùng API (thư mục quét tối đa 3 cấp / 200 file; Google Docs/Slides/Sheets xuất ra docx/pptx/xlsx).
async function fetchByApi(ref, dir, { log, signal, maxBytes, accept }) {
  const cache = readCache(dir);
  const fields = 'id,name,mimeType,modifiedTime,size';
  const all = { supportsAllDrives: 'true' };
  const root = await api('GET', `/drive/v3/files/${ref.id}`, { query: { fields, ...all }, signal });
  const files = [];
  const walk = async (folder, rel, depth) => {
    let pageToken;
    do {
      const r = await api('GET', '/drive/v3/files', { signal, query: { q: `'${q(folder.id)}' in parents and trashed=false`, fields: `nextPageToken,files(${fields})`, pageSize: '200', includeItemsFromAllDrives: 'true', ...all, ...(pageToken ? { pageToken } : {}) } });
      for (const f of r.files ?? []) {
        if (files.length >= MAX_FILES) return;
        if (f.mimeType === FOLDER) { if (depth < 3) await walk(f, path.join(rel, safe(f.name)), depth + 1); }
        else files.push({ ...f, rel });
      }
      pageToken = r.nextPageToken;
    } while (pageToken && files.length < MAX_FILES);
  };
  const base = path.join(dir, safe(root.name) || ref.id);
  if (root.mimeType === FOLDER) { log(`  thư mục Drive "${root.name}"`); await walk(root, '', 1); }
  else files.push({ ...root, rel: '' });
  const out = [];
  for (const f of files) {
    const ex = EXPORT[f.mimeType];
    const name = safe(f.name) + (ex && !f.name.endsWith(ex[1]) ? ex[1] : '');
    if (!ex && (f.mimeType.startsWith('application/vnd.google-apps') || !(READABLE.test(name) || (accept && ASKED.test(name) && accept(name))))) { log(`  bỏ qua ${f.name} (loại file chưa đọc được)`); continue; }
    if (accept && !accept(name)) continue; // chỉ cần một loại file (vd. đọc tên sheet: chỉ tải file kịch bản, không tải video)
    if (+f.size > maxBytes) { log(`  bỏ qua ${f.name} (quá ${Math.round(maxBytes / 2 ** 30)} GB)`); continue; }
    const dest = root.mimeType === FOLDER ? path.join(base, f.rel, name) : path.join(dir, name);
    if (cache[f.id]?.modified === f.modifiedTime && fs.existsSync(cache[f.id].path)) { out.push(cache[f.id].path); continue; }
    const r = ex
      ? await api('GET', `/drive/v3/files/${f.id}/export`, { raw: true, signal, query: { mimeType: ex[0] } })
      : await api('GET', `/drive/v3/files/${f.id}`, { raw: true, signal, query: { alt: 'media', ...all } });
    if (!r.ok) { log(`  ! không tải được ${f.name} (${r.status})`); continue; }
    await toFile(r, dest);
    cache[f.id] = { modified: f.modifiedTime, path: dest };
    log(`  tải ${f.rel ? `${f.rel}/` : ''}${name}${f.size ? ` (${(f.size / 1e6).toFixed(0)} MB)` : ''}`);
    out.push(dest);
  }
  fs.writeFileSync(cacheFile(dir), JSON.stringify(cache, null, 1));
  return root.mimeType === FOLDER ? [base] : out;
}

// Không có quyền đọc: chỉ tải được FILE đã chia sẻ công khai (thư mục thì cần quyền đọc).
async function fetchPublic(ref, dir, { signal }) {
  if (ref.folder) throw new DriveError('Thư mục Drive cần quyền đọc — vào trang Thiết lập bấm "Cho phép đọc tư liệu trên Drive".');
  const url = ref.kind === 'document' ? `https://docs.google.com/document/d/${ref.id}/export?format=docx`
    : ref.kind === 'presentation' ? `https://docs.google.com/presentation/d/${ref.id}/export/pptx`
      : ref.kind === 'spreadsheets' ? `https://docs.google.com/spreadsheets/d/${ref.id}/export?format=xlsx`
        : `https://drive.usercontent.google.com/download?id=${ref.id}&export=download&confirm=t`;
  const r = await fetch(url, { signal, redirect: 'follow' });
  const type = r.headers.get('content-type') ?? '';
  if (!r.ok || type.startsWith('text/html')) throw new DriveError('Link chưa chia sẻ công khai, nên ứng dụng không tải được. Hãy chia sẻ "Bất kỳ ai có đường liên kết", hoặc vào trang Thiết lập bấm "Cho phép đọc tư liệu trên Drive".');
  const cd = r.headers.get('content-disposition') ?? '';
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd) ?? /filename="?([^";]+)"?/i.exec(cd);
  let name = safe(m ? decodeURIComponent(m[1]) : ref.id);
  if (!READABLE.test(name)) name += ref.kind === 'document' ? '.docx' : ref.kind === 'presentation' ? '.pptx' : ref.kind === 'spreadsheets' ? '.xlsx' : '';
  return [await toFile(r, path.join(dir, name))];
}

// Tải nguồn phim từ một link Drive về `dir`; trả danh sách đường dẫn (file hoặc thư mục) để đưa vào bước đọc tư liệu.
export async function fetchMaterial(link, dir, { log = () => {}, signal, maxBytes = 4 * 1024 ** 3, accept } = {}) {
  const ref = parseLink(link);
  if (!ref) throw new DriveError(`Không hiểu link Drive: ${link}`);
  fs.mkdirSync(dir, { recursive: true });
  if (status().canRead) {
    try { return await fetchByApi(ref, dir, { log, signal, maxBytes, accept }); }
    catch (e) { if (e.status !== 404 && e.status !== 403) throw e; log(`  ! tài khoản đang kết nối không mở được link này (${e.status}) — thử như link công khai`); }
  }
  return fetchPublic(ref, dir, { signal });
}
