// Phim = một thư mục <dữ liệu>/projects/<mã>/ ; film.json là thông tin TW nhập trên form.
// Mọi chỗ ghi film.json đi qua đây để kiểm tra dữ liệu một lần (form web, Telegram, CLI).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, slugify, exists, SLUG_RE } from './lib.mjs';
import { projectsDir, dataDir, settings } from './config.mjs';
import { logoFor } from './assets.mjs';
import * as voices from './voices.mjs';
import { cleanMask } from './mask.mjs';
import { KINDS, DEFAULT_KIND, isScenes, kindOf } from './kinds.mjs';
import { MODES as THUMB_MODES } from './thumb.mjs';
import { parseLink } from './web/drive.mjs';
import { MAX_SOURCES, sourcesOf, sourceKey } from './sources.mjs';

const str = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
/** danh sách tên file "a.mp4; b.mp4" — chỉ tên/đường dẫn con, không cho "..", tối đa 50 file */
function fileNames(v) {
  const names = String(v ?? '').split(/[;\r\n]+/).map((x) => str(x, 260).replace(/^"(.*)"$/, '$1')).filter(Boolean);
  if (names.length > 50) throw bad('Tối đa 50 tên file.');
  if (names.some((n) => n.split(/[\\/]/).includes('..') || path.isAbsolute(n))) throw bad('Tên file chỉ ghi tên (ví dụ buoc1.mp4), không ghi cả đường dẫn. Đường dẫn thư mục nhập ở ô bên cạnh.');
  return names.join('; ');
}

/** tên sheet Excel "Sheet1; Kịch bản": bỏ trống = đọc mọi sheet; tối đa 30 sheet, mỗi tên ≤ 31 ký tự (giới hạn của Excel) */
function sheetList(v) {
  const names = String(v ?? '').split(/[;\r\n]+/).map((x) => str(x, 100)).filter(Boolean);
  if (names.length > 30) throw bad('Tối đa 30 sheet.');
  if (names.some((n) => n.length > 31)) throw bad('Tên sheet Excel dài tối đa 31 ký tự.');
  return [...new Set(names)].join('; ');
}

export const SIZES = { fhd: '16:9 Full HD (1920×1080)', source: 'Theo kích thước quay gốc (16:9)' };
export const PRIVACY = ['anybody', 'unlisted', 'nobody', 'disable'];
export const YT_PRIVACY = ['public', 'unlisted', 'private'];
/** nền phía sau thẻ tóm tắt/các bước/lưu ý: light = phủ trắng nhẹ (vẫn thấy giao diện), none = không phủ, strong = phủ đậm + làm nhoè (bản cũ) */
export const BACKDROPS = ['light', 'none', 'strong'];

/** link http(s) trong ô nguồn quay / kịch bản phải là link Google Drive tới một thư mục hoặc một file.
 *  (Bản 1.0.0–1.2.7 kiểm bằng /(^|\.)(drive|docs)\.google\.com\// trên CẢ chuỗi: trước "drive" là "//" nên mọi link Drive đều bị từ chối.) */
function checkDriveLink(v, what) {
  if (!/^https?:\/\//i.test(v) || parseLink(v)) return;
  let host = '';
  try { host = new URL(v).hostname; } catch { /* link hỏng */ }
  if (!/(^|\.)(drive|docs)\.google\.com$/i.test(host)) throw bad(`Link ${what} phải là link Google Drive.`);
  throw bad(`Link Google Drive ${what} chưa đúng dạng: dán link thư mục (…/drive/folders/…) hoặc link file (…/file/d/…) lấy từ nút "Chia sẻ" › "Sao chép đường liên kết".`);
}

/** đường dẫn trên máy (đầy đủ) hoặc link Google Drive của một nguồn phim */
function sourcePathIn(v) {
  const s = str(v, 1000).replace(/^"(.*)"$/, '$1');
  if (s && !/^https?:\/\//i.test(s) && !path.isAbsolute(s)) throw bad('Nguồn phim: nhập đường dẫn đầy đủ (ví dụ D:\\Quay\\Phim1) hoặc link Google Drive.');
  checkDriveLink(s, 'nguồn phim');
  return s;
}

/** danh sách nguồn phim từ form (tools/sources.mjs) → sources + các trường cũ suy ra từ đó (nơi khác trong mã còn đọc) */
function cleanSources(list) {
  if (!Array.isArray(list) || !list.length) throw bad('Thêm ít nhất một nguồn phim.');
  if (list.length > MAX_SOURCES) throw bad(`Tối đa ${MAX_SOURCES} nguồn phim.`);
  const sources = list.map((s, i) => {
    if (s?.type === 'auto') return { type: 'auto', part: String(s.part ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000) };
    if (s?.type === 'upload') return { type: 'upload' };
    if (s?.type === 'path') return { type: 'path', path: sourcePathIn(s.path), file: fileNames(s.file) };
    throw bad(`Nguồn ${i + 1}: loại nguồn không đúng.`);
  });
  for (const [type, name] of [['auto', 'AI quay'], ['upload', 'tải video lên']]) if (sources.filter((s) => s.type === type).length > 1) throw bad(`Mỗi phim chỉ có một nguồn "${name}".`);
  const first = sources.find((s) => s.type === 'path' && s.path);
  return { sources, sourceMode: sources.some((s) => s.type === 'auto') ? 'auto' : 'file', sourcePath: first?.path ?? '', sourceFile: first?.file ?? '' };
}

/** tên TW: gọn khoảng trắng, bỏ ký tự không dùng được làm tên thư mục Drive (/ \ : * ? " < > |) */
export const twName = (v) => String(v ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

/** mã phim cho Sheet tổng hợp: phim tạo trước Beta 22/12 chưa có → tạo một lần, ghi vào film.json */
export function ensureUid(slug) {
  const f = get(slug);
  if (f.uid) return f.uid;
  const uid = crypto.randomUUID();
  writeJSON(P(slug).film, { ...f, uid });
  return uid;
}

/** chuẩn hoá các trường form; partial=true khi sửa một phần. kind: loại phim (chọn lúc tạo, không đổi khi sửa) */
function clean(input, partial = false, kind = DEFAULT_KIND) {
  const o = {};
  const has = (k) => input[k] !== undefined || !partial;
  const K = KINDS[kind] ?? KINDS[DEFAULT_KIND];
  if (has('product')) o.product = str(input.product, 80); // không bắt buộc: trống thì intro chỉ hiện tên phim, phim xuất vào thư mục "Khac"
  if (has('title')) { o.title = str(input.title, 150); if (!o.title) throw bad('Nhập tên phim.'); }
  // Beta 22/12: TW thực hiện phim — thư mục Drive chung "TW Film Agent/<TW>/<phim>" + dòng trong Sheet tổng hợp (tools/web/sheets.mjs)
  if (has('tw')) o.tw = twName(input.tw);
  if (has('sourcePath')) o.sourcePath = sourcePathIn(input.sourcePath);
  // nguồn phim: 'file' (TW quay sẵn — sourcePath) hoặc 'auto' (Beta: AI quay màn hình phần mềm tại appUrl, steps/quay.mjs)
  if (has('sourceMode')) o.sourceMode = input.sourceMode === 'auto' ? 'auto' : 'file';
  if (has('appUrl')) { o.appUrl = str(input.appUrl, 1000); if (o.appUrl && !/^https?:\/\/[^\s]+$/i.test(o.appUrl)) throw bad('Link phần mềm phải bắt đầu bằng http:// hoặc https://'); }
  // tên file trong thư mục nguồn quay / thư mục kịch bản: bỏ trống = lấy tất cả; nhiều file cách nhau bằng ";"
  if (has('sourceFile')) o.sourceFile = fileNames(input.sourceFile);
  if (has('scriptPath')) {
    o.scriptPath = str(input.scriptPath, 1000).replace(/^"(.*)"$/, '$1');
    if (o.scriptPath && !/^https?:\/\//i.test(o.scriptPath) && !path.isAbsolute(o.scriptPath)) throw bad('Đường dẫn kịch bản: nhập đường dẫn đầy đủ (ví dụ D:\\Kich ban) hoặc link Google Drive.');
    checkDriveLink(o.scriptPath, 'kịch bản');
  }
  if (has('scriptFile')) o.scriptFile = fileNames(input.scriptFile);
  if (has('scriptSheet')) o.scriptSheet = sheetList(input.scriptSheet);
  if (input.sources !== undefined) Object.assign(o, cleanSources(input.sources)); // danh sách nguồn thắng các trường một nguồn ở trên
  if (has('helpUrl')) { o.helpUrl = str(input.helpUrl, 1000); if (o.helpUrl && !/^https?:\/\/[^\s]+$/i.test(o.helpUrl)) throw bad('Link trang help phải bắt đầu bằng http:// hoặc https://'); }
  if (has('size')) o.size = input.size === 'source' ? 'source' : 'fhd';
  if (has('scriptText')) o.scriptText = String(input.scriptText ?? '').slice(0, 100000);
  // phim tính năng mới: release note / mô tả tính năng TW dán vào để AI viết lời (steps/script.mjs)
  // Beta 22/12: yêu cầu/góp ý cho AI ngay khi tạo phim — AI áp dụng mỗi lần viết kịch bản, lập kế hoạch hình, quay, sửa phim
  if (has('aiNote')) o.aiNote = String(input.aiNote ?? '').replace(/\r\n/g, '\n').trim().slice(0, 20000);
  // Beta 29/12 — phim Sự kiện, PR: phong cách, link tư liệu (Figma, Drive…), nhạc, trần credit OneAI
  if (has('creative')) {
    const x = K.scenes ? input.creative ?? {} : {};
    o.creative = K.scenes ? {
      style: K.styles.some((s) => s.id === x.style) ? x.style : K.styles[0].id,
      links: String(x.links ?? '').replace(/\r\n/g, '\n').trim().slice(0, 20000),
      music: ['oneai', 'file', 'none'].includes(x.music) ? x.music : 'oneai',
      cap: Math.max(20, Math.min(20000, Math.round(+x.cap) || 2000)),
      aiLabel: bool(x.aiLabel, false),
    } : null;
  }
  if (has('featureNote')) o.featureNote = K.id === 'tinh-nang' ? String(input.featureNote ?? '').slice(0, 20000) : '';
  if (has('logoUrl')) { o.logoUrl = str(input.logoUrl, 1000); if (o.logoUrl && !/^https?:\/\//i.test(o.logoUrl) && !path.isAbsolute(o.logoUrl)) throw bad('Logo: nhập link ảnh (https://…) hoặc đường dẫn file trên máy.'); }
  if (has('voice')) {
    o.voice = voices.migrate(str(input.voice || 'nu', 120));
    if (!['nu', 'nam'].includes(o.voice) && !voices.all().some((v) => v.id === o.voice)) throw bad('Giọng đọc không có trong danh sách.');
  }
  // nguồn lời đọc: 'vieneu' (mặc định, máy đọc) hoặc 'upload' (cắt từ voice TW thu sẵn — steps/voice-upload.mjs)
  // Beta 22/12: 'oneai' = giọng AMIS OneAI AI Studio (tools/tts/oneai.mjs); oneaiVoice = giọng TW chọn (OneAI / Google / clone)
  if (has('voiceSource')) o.voiceSource = ['upload', 'oneai'].includes(input.voiceSource) ? input.voiceSource : 'vieneu';
  if (input.oneaiVoice !== undefined) {
    const v = input.oneaiVoice;
    o.oneaiVoice = v && typeof v === 'object' && v.id ? { id: str(v.id, 80), name: str(v.name, 120), group: ['oneai', 'google', 'clone'].includes(v.group) ? v.group : 'oneai', type: v.type ? str(v.type, 120) : null } : null;
  }
  if (input.options !== undefined || !partial) {
    const x = input.options ?? {};
    o.options = {
      dataTag: bool(x.dataTag, true),
      subtitles: ['none', 'srt', 'burn'].includes(x.subtitles) ? x.subtitles : 'none',
      music: K.scenes ? (input.creative ? input.creative.music !== 'none' : bool(x.music, true)) : K.music ? bool(x.music, false) : false, // phim tính năng mới: không dùng nhạc nền
      musicVolume: Math.min(0.3, Math.max(0.02, +x.musicVolume || 0.08)),
      backdrop: BACKDROPS.includes(x.backdrop) ? x.backdrop : 'light',
      mask: cleanMask(x.mask, K.id),
    };
  }
  if (input.pronounce !== undefined) {
    const p = input.pronounce ?? {};
    if (typeof p !== 'object' || Array.isArray(p)) throw bad('Cách đọc riêng phải là danh sách "từ → cách đọc".');
    o.pronounce = Object.fromEntries(Object.entries(p).slice(0, 200).map(([k, v]) => [str(k, 60), str(v, 120)]).filter(([k, v]) => k && v));
  }
  if (input.publish !== undefined || !partial) {
    const x = input.publish ?? {};
    o.publish = {
      drive: bool(x.drive, false), vimeo: bool(x.vimeo, false), youtube: bool(x.youtube, false),
      vimeoTitle: str(x.vimeoTitle, 128), vimeoDescription: String(x.vimeoDescription ?? '').slice(0, 5000),
      vimeoPrivacy: PRIVACY.includes(x.vimeoPrivacy) ? x.vimeoPrivacy : '',
      // YouTube: tiêu đề ≤ 100 ký tự, mô tả ≤ 5000; trống = dùng chung tiêu đề/mô tả Vimeo
      youtubeTitle: str(x.youtubeTitle, 100), youtubeDescription: String(x.youtubeDescription ?? '').slice(0, 5000),
      youtubePrivacy: YT_PRIVACY.includes(x.youtubePrivacy) ? x.youtubePrivacy : '',
      // 2.1.0: kênh ('' = kênh mặc định của máy) và các playlist của kênh đó
      youtubeChannelId: /^[\w-]{1,64}$/.test(x.youtubeChannelId ?? '') ? x.youtubeChannelId : '',
      youtubeChannel: str(x.youtubeChannel, 100),
      youtubePlaylists: (Array.isArray(x.youtubePlaylists) ? x.youtubePlaylists : []).filter((l) => /^[\w-]{1,64}$/.test(l?.id ?? '')).slice(0, 20).map((l) => ({ id: l.id, title: str(l.title, 150) })),
      // thumbnail khi tự đẩy lên (tools/thumb.mjs): intro | frame (giây thumbAt) | upload | none; '' = phim cũ, tự đoán
      thumbMode: THUMB_MODES.includes(x.thumbMode) ? x.thumbMode : '',
      thumbAt: Math.max(0, Math.min(36000, Math.round((+x.thumbAt || 0) * 10) / 10)),
      // mô tả trống lúc đẩy lên → AI viết từ lời thoại (mặc định bật)
      autoDescribe: bool(x.autoDescribe, true),
    };
  }
  return o;
}

export function list() {
  const d = projectsDir();
  if (!exists(d)) return [];
  return fs.readdirSync(d).filter((s) => SLUG_RE.test(s) && exists(path.join(d, s, 'film.json'))).map(summary).filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function summary(slug) {
  const p = P(slug);
  const f = readJSON(p.film, null);
  if (!f) return null;
  const st = readJSON(path.join(p.dir, 'status.json'), {});
  return { slug, kind: kindOf(f).id, title: f.title, product: f.product, updatedAt: f.updatedAt, createdAt: f.createdAt, state: st.state ?? 'draft', step: st.step ?? null, error: st.error ?? null, output: st.output ?? null, renderedAt: st.renderedAt ?? null, duration: st.duration ?? null };
}

export function get(slug) {
  const p = P(slug);
  const f = readJSON(p.film, null);
  if (!f) throw Object.assign(new Error('Không thấy phim.'), { status: 404 });
  if (f.voice && voices.REMOVED.has(f.voice)) f.voice = voices.migrate(f.voice); // giọng đã bỏ khỏi danh sách → giọng nam mặc định
  return f;
}

/** loại phim lúc tạo: thiếu = HDSD; loại lạ → lỗi (không lặng lẽ dựng nhầm nhánh) */
function kindIn(v) {
  if (v === undefined || v === null || v === '') return DEFAULT_KIND;
  if (!KINDS[v]) throw bad(`Loại phim không đúng (chọn một trong: ${Object.values(KINDS).map((k) => k.label).join(', ')}).`);
  return v;
}

export function create(input) {
  const kind = kindIn(input.kind);
  const o = { kind, ...clean(input, false, kind) };
  fs.mkdirSync(projectsDir(), { recursive: true });
  let slug = slugify(o.title).slice(0, 50);
  for (let i = 2; exists(path.join(projectsDir(), slug)); i++) slug = `${slugify(o.title).slice(0, 46)}-${i}`;
  const now = new Date().toISOString();
  if (!o.tw) o.tw = twName(settings().tw); // tạo qua Telegram / dòng lệnh (không có ô TW): lấy "TW của máy này" ở Thiết lập
  const film = { slug, uid: crypto.randomUUID(), ...o, createdAt: now, updatedAt: now }; // uid: mã phim trong Sheet tổng hợp (slug hai máy có thể trùng)
  const lg = logoFor(o.product);
  if (lg && !o.logoUrl) { film.logoPath = lg; film.logoAuto = true; }
  writeJSON(P(slug).film, film);
  setStatus(slug, { state: 'draft' });
  return film;
}

export function update(slug, input) {
  const f = get(slug);
  // loại phim chọn lúc tạo, không đổi được (mỗi loại một nhánh pipeline: kịch bản, kế hoạch hình đã lập theo loại cũ)
  if (input.kind !== undefined && input.kind !== kindOf(f).id) throw bad('Không đổi được loại phim sau khi đã tạo. Tạo phim mới với loại phim cần dùng.');
  const o = clean(input, true, kindOf(f).id);
  const next = { ...f, ...o, updatedAt: new Date().toISOString() };
  // logo tự theo sản phẩm. Logo riêng đã tải lên (logoAuto false) giữ nguyên khi lưu lại form; chỉ thay khi
  // đổi sang sản phẩm có trong kho logo, khi bỏ link logo, hoặc khi TW bấm "Dùng logo trong kho" (logoReset)
  const productChanged = o.product !== undefined && o.product !== f.product;
  const linkCleared = o.logoUrl !== undefined && !o.logoUrl && !!f.logoUrl;
  const ownLogo = f.logoAuto === false && !f.logoUrl && !!f.logoPath && exists(f.logoPath);
  if (!next.logoUrl && (input?.logoReset === true || linkCleared || (productChanged && (!ownLogo || logoFor(next.product))))) {
    const lg = logoFor(next.product); next.logoPath = lg ?? null; next.logoAuto = !!lg;
  }
  if (o.logoUrl !== undefined && o.logoUrl && o.logoUrl !== f.logoUrl) { next.logoPath = null; next.logoAuto = false; } // tải ở bước dựng
  // sửa bằng các trường một nguồn (Telegram, dòng lệnh) trên phim đã có danh sách nguồn → bỏ danh sách cũ
  if (o.sources === undefined && ['sourcePath', 'sourceFile', 'sourceMode'].some((k) => o[k] !== undefined && o[k] !== (f[k] ?? (k === 'sourceMode' ? 'file' : '')))) delete next.sources;
  // đổi nguồn quay → ghép lại từ đầu; bỏ cả các bản quay thay thế đã gửi kèm góp ý (tên file có thể trùng file khác)
  if (sourceKey(f) !== sourceKey(next)) { delete next.video; delete next.replace; }
  writeJSON(P(slug).film, next);
  return next;
}

/** sửa một vài trường xuất bản (giữ các trường khác) */
export const patchPublish = (slug, patch) => update(slug, { publish: { ...get(slug).publish, ...patch } });

/** trước khi đổi giọng mặc định nữ/nam: phim đang theo "giọng mặc định" mà ĐÃ có lời đọc thì giữ đúng giọng cũ
 *  (ghi id giọng cụ thể), để sửa một câu sau này không đổi giọng cả phim. Phim chưa sinh lời đọc thì theo giọng mặc định mới. */
export function pinVoice(gender, voiceId) {
  let n = 0;
  for (const s of list()) {
    const p = P(s.slug);
    const f = readJSON(p.film, null);
    if (!f || (f.voice || 'nu') !== gender || f.voiceSource === 'upload' || !exists(path.join(p.voice, 'manifest.json'))) continue;
    writeJSON(p.film, { ...f, voice: voiceId });
    n++;
  }
  return n;
}

/** xoá phim: chuyển cả thư mục vào <dữ liệu>/.thung-rac (không xoá hẳn) */
export function remove(slug) {
  const p = P(slug);
  if (!exists(p.film)) throw Object.assign(new Error('Không thấy phim.'), { status: 404 });
  const bin = path.join(dataDir(), '.thung-rac');
  fs.mkdirSync(bin, { recursive: true });
  const to = path.join(bin, `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.renameSync(p.dir, to);
  return { trashed: to };
}

export const getStatus = (slug) => readJSON(path.join(P(slug).dir, 'status.json'), { state: 'draft' });
export function setStatus(slug, patch) {
  const f = path.join(P(slug).dir, 'status.json');
  return writeJSON(f, { ...readJSON(f, {}), ...patch, at: new Date().toISOString() });
}

/** logo: link ảnh → tải về <phim>/logo.<đuôi>; đường dẫn trên máy → dùng thẳng; không có → logo theo sản phẩm */
export async function resolveLogo(slug, log = () => {}) {
  const p = P(slug);
  const f = get(slug);
  if (f.logoUrl && /^https?:\/\//i.test(f.logoUrl)) {
    const dest = path.join(p.dir, 'logo.png');
    if (f.logoFrom !== f.logoUrl || !exists(dest)) {
      log('Tải logo từ link…');
      let url = f.logoUrl;
      const gh = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/(.+)$/.exec(url); // link GitHub thường → link file thô
      if (gh) url = `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}`;
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
      const type = r.headers.get('content-type') ?? '';
      if (!r.ok || !/^image\/(png|jpe?g|webp|svg)/.test(type)) throw new Error(`Không tải được logo (${r.status} ${type || ''}) — link phải trỏ thẳng tới file ảnh PNG/JPG.`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 10 * 1024 * 1024) throw new Error('Logo quá lớn (tối đa 10 MB).');
      fs.writeFileSync(dest, buf);
    }
    return writeJSON(p.film, { ...get(slug), logoPath: dest, logoFrom: f.logoUrl, logoAuto: false });
  }
  if (f.logoUrl && exists(f.logoUrl)) return writeJSON(p.film, { ...f, logoPath: f.logoUrl, logoAuto: false });
  if (!f.logoPath || f.logoAuto || !exists(f.logoPath)) {
    const lg = logoFor(f.product);
    if (!lg && f.product) log(`  ! Kho logo chưa có logo "${f.product}"${isScenes(f) ? '' : ' — intro chỉ hiện tên sản phẩm'}. Có thể dán link logo trên form.`);
    return writeJSON(p.film, { ...f, logoPath: lg ?? null, logoAuto: !!lg });
  }
  return f;
}
