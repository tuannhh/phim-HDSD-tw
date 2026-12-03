// Đẩy phim lên Vimeo bằng "Personal access token" của tài khoản Vimeo (tạo ở developer.vimeo.com/apps → Generate token,
// tích quyền Public, Private, Edit, Upload, Video Files). Token lưu NGOÀI repo: <thư mục cấu hình>/vimeo.json (quyền 600),
// không bao giờ trả về trình duyệt.
//   - Tải lên theo giao thức tus (khúc 32 MB, tự nối lại khi rớt mạng).
//   - Đã đẩy phim này trước đó (cùng tài khoản) → tải BẢN MỚI vào đúng video cũ (giữ nguyên link), rồi cập nhật tiêu đề/mô tả.
//   - Thư mục Vimeo (tuỳ chọn): link hoặc số của thư mục (project) trên Vimeo → phim được đưa vào thư mục đó.
//   - Ảnh thumbnail của phim (nếu TW đã chọn) được đặt làm ảnh đại diện video sau khi tải lên.
import fs from 'node:fs';
import { readConf, writeConf } from '../config.mjs';

const API = process.env.PHIM_VIMEO_BASE || 'https://api.vimeo.com';
const ACCEPT = 'application/vnd.vimeo.*+json;version=3.4';
const CHUNK = 32 * 1024 * 1024;
export const PRIVACY_LABEL = { anybody: 'Công khai', unlisted: 'Ai có link (cần gói trả phí)', nobody: 'Chỉ mình tôi', disable: 'Ẩn trên Vimeo (chỉ nhúng)' };

export class VimeoError extends Error {}
const load = () => readConf('vimeo.json', {});
const save = (c) => writeConf('vimeo.json', c, { secret: true });

async function api(method, p, { json, token = load().token, signal, headers = {} } = {}) {
  if (!token) throw new VimeoError('Chưa kết nối Vimeo — vào Thiết lập › Vimeo dán access token.');
  const r = await fetch(p.startsWith('http') ? p : `${API}${p}`, {
    method, signal,
    headers: { authorization: `bearer ${token}`, accept: ACCEPT, ...(json ? { 'content-type': 'application/json' } : {}), ...headers },
    body: json ? JSON.stringify(json) : undefined,
  });
  if (r.status === 204) return {};
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.developer_message || j.error || `Vimeo trả lỗi ${r.status}`;
    throw Object.assign(new VimeoError(r.status === 401 ? 'Token Vimeo không còn hiệu lực — tạo token mới và dán lại ở Thiết lập.' : msg), { status: r.status });
  }
  return j;
}

export function status() {
  const c = load();
  return { connected: !!c.token, account: c.account ?? null, link: c.link ?? null, scopes: c.scopes ?? [], privacy: c.privacy ?? 'anybody', folder: c.folder ?? '', folderName: c.folderName ?? '' };
}

export async function setToken(raw) {
  const token = String(raw ?? '').trim();
  if (!/^[a-f0-9]{32,64}$/i.test(token)) throw Object.assign(new VimeoError('Access token Vimeo là chuỗi 32 ký tự chữ-số (tạo ở developer.vimeo.com → My Apps → Generate access token).'), { status: 400 });
  const me = await api('GET', '/me?fields=name,link,uri', { token }).catch((e) => { throw Object.assign(e, { status: 400 }); });
  const scopes = await fetch(`${API}/oauth/verify`, { headers: { authorization: `bearer ${token}`, accept: ACCEPT } }).then((r) => r.json()).then((j) => String(j.scope ?? '').split(' ').filter(Boolean)).catch(() => []);
  if (scopes.length && !scopes.includes('upload')) throw Object.assign(new VimeoError('Token thiếu quyền "Upload" — tạo lại token, tích Upload + Edit + Video Files.'), { status: 400 });
  save({ ...load(), token, account: me.name, link: me.link, uri: me.uri, scopes });
  return status();
}

export async function setDefaults({ privacy, folder }) {
  const c = load();
  if (privacy !== undefined) c.privacy = PRIVACY_LABEL[privacy] ? privacy : 'anybody';
  if (folder !== undefined) {
    const id = /(?:projects|folder)\/(\d+)/.exec(String(folder))?.[1] ?? (/^\d+$/.test(String(folder).trim()) ? String(folder).trim() : '');
    if (String(folder).trim() && !id) throw Object.assign(new VimeoError('Thư mục Vimeo: dán link thư mục (…/folder/123456) hoặc số thư mục.'), { status: 400 });
    c.folder = id;
    c.folderName = '';
    if (id && c.token) { try { c.folderName = (await api('GET', `/me/projects/${id}?fields=name`)).name ?? ''; } catch { throw Object.assign(new VimeoError('Không mở được thư mục Vimeo này bằng tài khoản đang kết nối.'), { status: 400 }); } }
  }
  save(c);
  return status();
}

export function disconnect() { const c = load(); save({ privacy: c.privacy, folder: c.folder }); return status(); }

async function tus(link, file, size, { log, signal }) {
  const fd = fs.openSync(file, 'r');
  try {
    let at = 0, last = -1, tries = 0;
    while (at < size) {
      const n = Math.min(CHUNK, size - at);
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, at);
      try {
        const r = await fetch(link, { method: 'PATCH', signal, headers: { 'tus-resumable': '1.0.0', 'upload-offset': String(at), 'content-type': 'application/offset+octet-stream' }, body: buf });
        if (r.status !== 204 && !r.ok) throw new VimeoError(`Tải lên Vimeo lỗi (${r.status})`);
        at = +(r.headers.get('upload-offset') ?? at + n);
        tries = 0;
      } catch (e) {
        if (signal?.aborted || ++tries > 5) throw e;
        log(`  rớt kết nối, thử lại (${tries}/5)…`);
        await new Promise((ok) => setTimeout(ok, 3000 * tries));
        const h = await fetch(link, { method: 'HEAD', signal, headers: { 'tus-resumable': '1.0.0' } }).catch(() => null);
        if (h?.ok) at = +(h.headers.get('upload-offset') ?? at);
      }
      const pc = Math.floor((100 * at) / size);
      if (pc >= last + 10 || at >= size) { last = pc; log(`  Vimeo ${pc}% (${(at / 1e6).toFixed(0)}/${(size / 1e6).toFixed(0)} MB)`); }
    }
  } finally { fs.closeSync(fd); }
}

/** đặt ảnh thumbnail cho video Vimeo: tạo picture → PUT ảnh vào link Vimeo cấp → bật active. Trả null hoặc chuỗi cảnh báo. */
export async function setThumbnail(uri, image, { signal } = {}) {
  try {
    const pic = await api('POST', `${uri}/pictures`, { json: { active: false }, signal });
    if (!pic.link || !pic.uri) return 'Vimeo không trả địa chỉ tải ảnh thumbnail.';
    const r = await fetch(pic.link, { method: 'PUT', signal, headers: { 'content-type': /\.png$/i.test(image) ? 'image/png' : 'image/jpeg', accept: ACCEPT }, body: fs.readFileSync(image) });
    if (!r.ok) return `Vimeo không nhận ảnh thumbnail (${r.status}).`;
    await api('PATCH', pic.uri, { json: { active: true }, signal });
    return null;
  } catch (e) {
    if (signal?.aborted) throw e;
    return `Không đặt được thumbnail Vimeo: ${e.status === 403 ? 'token thiếu quyền Edit — tạo lại token có tích Edit.' : e.message}`;
  }
}

/** tải phim lên Vimeo. prev = bản ghi lần trước {account, uri, link}. Trả bản ghi mới. */
export async function upload({ file, title, description = '', privacy, thumbnail = null, prev = {}, log = () => {}, signal }) {
  const c = load();
  if (!c.token) throw new VimeoError('Chưa kết nối Vimeo.');
  const size = fs.statSync(file).size;
  const view = PRIVACY_LABEL[privacy] ? privacy : c.privacy ?? 'anybody';
  const meta = { name: String(title).slice(0, 128), description: String(description).slice(0, 5000), privacy: { view } };
  let uri = prev.account === c.account ? prev.uri : null, link = prev.link ?? null, uploadLink;
  log(`Vimeo: ${c.account} — ${uri ? 'tải bản mới vào video cũ (giữ link)' : 'tạo video mới'}`);
  if (uri) {
    try {
      const v = await api('POST', `${uri}/versions`, { json: { file_name: `${meta.name}.mp4`, upload: { status: 'in_progress', size, approach: 'tus' } }, signal });
      uploadLink = v.upload?.upload_link;
    } catch (e) { if (e.status !== 404 && e.status !== 403) throw e; uri = null; log('  video cũ không còn — tạo video mới'); }
  }
  if (!uri) {
    const v = await api('POST', '/me/videos?fields=uri,link,upload', { json: { upload: { approach: 'tus', size }, ...meta }, signal });
    uri = v.uri; link = v.link; uploadLink = v.upload?.upload_link;
  }
  if (!uploadLink) throw new VimeoError('Vimeo không trả địa chỉ tải lên.');
  await tus(uploadLink, file, size, { log, signal });
  try { await api('PATCH', uri, { json: meta, signal }); }
  catch (e) { if (view === 'unlisted' && /privacy|upgrade|plan/i.test(e.message)) { log('  ! Gói Vimeo này không cho chế độ "Ai có link" — để Công khai.'); await api('PATCH', uri, { json: { ...meta, privacy: { view: 'anybody' } }, signal }); } else throw e; }
  if (c.folder) await api('PUT', `/me/projects/${c.folder}${uri.replace(/^\/videos/, '/videos')}`, { signal }).catch((e) => log(`  ! Không đưa được vào thư mục Vimeo: ${e.message}`));
  if (!link) link = (await api('GET', `${uri}?fields=link`, { signal })).link;
  let warning = null;
  if (thumbnail && fs.existsSync(thumbnail)) {
    warning = await setThumbnail(uri, thumbnail, { signal });
    log(warning ? `  ! ${warning}` : '  Đã đặt ảnh thumbnail.');
  }
  log(`Link Vimeo: ${link} (Vimeo xử lý video thêm vài phút mới xem được)`);
  return { account: c.account, uri, link, uploadedAt: new Date().toISOString(), title: meta.name, privacy: view, thumbnail: !!thumbnail && !warning, warning };
}
