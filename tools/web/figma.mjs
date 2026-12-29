// Beta 29/12 — lấy màn hình thiết kế từ Figma cho phim Sự kiện, PR (cảnh "Màn hình phần mềm").
// TW dán link Figma (trong form hoặc trong kịch bản) → tải từng khung (frame) thành ảnh PNG ×2 qua REST API của Figma.
// Dùng "Personal access token" chỉ cần quyền đọc nội dung file (File content: Read). Token lưu NGOÀI repo:
// <thư mục cấu hình>/figma.json (quyền 600), không bao giờ trả về trình duyệt.
import fs from 'node:fs';
import path from 'node:path';
import { readConf, writeConf } from '../config.mjs';

const API = () => process.env.PHIM_FIGMA_BASE || 'https://api.figma.com';
export const MAX_FRAMES = 40;
export class FigmaError extends Error {}
const load = () => readConf('figma.json', {});
const err = (m, extra = {}) => Object.assign(new FigmaError(m), { status: 409, ...extra });

/** link Figma → { key, node } (node: "12:34" hoặc null); không phải link Figma → null */
export function parseLink(link) {
  let u;
  try { u = new URL(String(link).trim()); } catch { return null; }
  if (!/(^|\.)figma\.com$/.test(u.hostname)) return null;
  const m = /^\/(?:file|design|proto|board)\/([A-Za-z0-9]{10,})(?:\/branch\/([A-Za-z0-9]{10,}))?/.exec(u.pathname);
  if (!m) return null;
  const node = u.searchParams.get('node-id') ?? u.searchParams.get('starting-point-node-id');
  return { key: m[2] ?? m[1], node: node && /^\d+[-:]\d+$/.test(node) ? node.replace('-', ':') : null };
}

async function api(p, { token = load().token, signal } = {}) {
  if (!token) throw err('Chưa kết nối Figma: vào Thiết lập › Kết nối dán access token Figma, hoặc xuất màn hình ra ảnh PNG rồi tải lên phim.', { code: 'figma-token' });
  const r = await fetch(`${API()}${p}`, { headers: { 'X-Figma-Token': token }, signal: signal ?? AbortSignal.timeout(90000) });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 403 || r.status === 401) throw err('Figma từ chối: access token sai, hết hạn hoặc tài khoản không được mở file này.', { code: 'figma-access' });
  if (r.status === 404) throw err('Figma không thấy file này: kiểm tra lại link, hoặc tài khoản chưa được chia sẻ file.', { code: 'figma-access' });
  if (r.status === 429) throw err('Figma báo gọi quá nhiều lần, đợi vài phút rồi thử lại.');
  throw err(`Figma trả lỗi ${r.status}${j.err || j.message ? `: ${j.err || j.message}` : ''}.`);
}

export const status = () => { const c = load(); return { connected: !!c.token, account: c.account ?? '' }; };
export async function setToken(raw) {
  const token = String(raw ?? '').trim();
  if (!/^[\w-]{20,200}$/.test(token)) throw Object.assign(new FigmaError('Access token Figma không đúng dạng (thường bắt đầu bằng "figd_").'), { status: 400 });
  // token chỉ có quyền đọc file thì /v1/me có thể bị từ chối → vẫn lưu, báo tài khoản trống
  const me = await api('/v1/me', { token }).catch((e) => { if (e.code === 'figma-access') return null; throw e; });
  writeConf('figma.json', { token, account: me?.handle || me?.email || '' }, { secret: true });
  return status();
}
export function disconnect() { writeConf('figma.json', {}, { secret: true }); return status(); }

const isFrame = (n) => ['FRAME', 'COMPONENT', 'INSTANCE', 'COMPONENT_SET'].includes(n?.type);
/** các khung màn hình dưới một nút: chính nó nếu là khung; trang/section → các khung con (theo vị trí trái→phải, trên→dưới) */
export function framesOf(node) {
  if (!node) return [];
  if (isFrame(node)) return [node];
  const out = [];
  for (const c of node.children ?? []) { if (isFrame(c)) out.push(c); else if (['SECTION', 'GROUP', 'CANVAS'].includes(c.type)) out.push(...framesOf(c)); }
  const b = (n) => n.absoluteBoundingBox ?? { x: 0, y: 0 };
  return out.sort((x, y) => (Math.abs(b(x).y - b(y).y) > 200 ? b(x).y - b(y).y : b(x).x - b(y).x));
}

/** tải các khung của một link Figma về `dir` → [{ file, name, node, width, height }] */
export async function fetchFrames(link, dir, { log = () => {}, signal } = {}) {
  const ref = parseLink(link);
  if (!ref) throw err(`Không hiểu link Figma: ${link}`);
  let node;
  if (ref.node) node = Object.values((await api(`/v1/files/${ref.key}/nodes?ids=${encodeURIComponent(ref.node)}&depth=3`, { signal })).nodes ?? {})[0]?.document;
  else node = (await api(`/v1/files/${ref.key}?depth=3`, { signal })).document?.children?.[0]; // không chỉ khung nào → trang đầu tiên
  const all = framesOf(node);
  if (!all.length) throw err('Link Figma không có khung màn hình nào (chọn đúng khung hoặc trang rồi chép link).');
  const list = all.slice(0, MAX_FRAMES);
  if (all.length > list.length) log(`  ! Link Figma có ${all.length} khung, chỉ lấy ${MAX_FRAMES} khung đầu.`);
  const j = await api(`/v1/images/${ref.key}?ids=${encodeURIComponent(list.map((n) => n.id).join(','))}&format=png&scale=2`, { signal });
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const n of list) {
    const url = j.images?.[n.id];
    if (!url) { log(`  ! Figma không xuất được khung "${n.name}".`); continue; }
    const r = await fetch(url, { signal: signal ?? AbortSignal.timeout(90000) });
    if (!r.ok) { log(`  ! Không tải được khung "${n.name}" (${r.status}).`); continue; }
    const file = path.join(dir, `${n.id.replace(/\W+/g, '-')}.png`);
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    const b = n.absoluteBoundingBox ?? {};
    out.push({ file, name: String(n.name ?? '').slice(0, 120), node: n.id, width: Math.round(b.width ?? 0), height: Math.round(b.height ?? 0) });
  }
  return out;
}
