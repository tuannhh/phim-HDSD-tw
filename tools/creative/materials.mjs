// Beta 29/12 — gom tư liệu cho phim Sự kiện, PR: kịch bản (Excel, Word, PDF, chữ dán), ảnh, video, link Drive, link Figma.
// Kết quả: <phim>/source/tu-lieu/index.json { items: [{ id, kind, name, path, width, height, duration, from, sheet? }], docs, links }
//   - id ngắn (tl1, tl2…) giữ nguyên qua các lần gom (khoá theo nguồn) vì bảng phân cảnh trỏ tới id này;
//   - ảnh chép vào thư mục phim, video có ảnh tổng hợp (contact sheet) để AI đạo diễn xem được;
//   - link nằm trong kịch bản cũng được mở: Drive tải về, Figma lấy từng khung; link khác (Vimeo…) ghi lại để báo TW.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, mustRun, exists, probe } from '../lib.mjs';
import * as drive from '../web/drive.mjs';
import * as figma from '../web/figma.mjs';
import * as script from '../steps/script.mjs';
import { pathSourceFiles, gatherScripts, normalizeVideo } from '../steps/ingest.mjs';
import { paths as quayPaths } from '../steps/quay.mjs';
import { autoSource } from '../sources.mjs';
import { xlsxImages } from '../xlsx.mjs';
import { products } from '../assets.mjs';
import { ZIP, unzip } from '../unzip.mjs';

const IMAGE = /\.(png|jpe?g|webp)$/i;
const VIDEO = /\.(mp4|mov|mkv|webm|avi|m4v)$/i;
const DOC = /\.(docx|xlsx|pptx|txt|md|csv|pdf)$/i;
export const MAX_LINKS = 40;
const MAX_ITEMS = 200;
const usable = (n) => IMAGE.test(n) || VIDEO.test(n) || DOC.test(n);
const sha = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12);
export const dirOf = (slug) => path.join(P(slug).source, 'tu-lieu');
const indexFile = (slug) => path.join(dirOf(slug), 'index.json');
export const load = (slug) => readJSON(indexFile(slug), { items: [], docs: [], links: [] });

/** Map(id → tư liệu) cho bước kiểm tra + dựng; phim có nguồn "AI quay" thì luôn có tư liệu "quay" (có thể chưa quay) */
export function mapOf(slug) {
  const m = new Map(load(slug).items.filter((x) => exists(x.path)).map((x) => [x.id, x]));
  const film = readJSON(P(slug).film, {});
  if (autoSource(film)) {
    const q = readJSON(path.join(dirOf(slug), 'quay.json'), null);
    const f = quayPaths(slug).video;
    m.set('quay', { id: 'quay', kind: 'video', name: 'Bản quay màn hình của AI', path: f, width: q?.width ?? 1600, height: q?.height ?? 900, duration: q?.duration ?? 0, pending: !exists(f) });
  }
  return m;
}
/** ghi kích thước, độ dài của bản quay AI để dựng cảnh */
export async function noteQuay(slug) {
  const f = quayPaths(slug).video;
  if (!exists(f)) return;
  fs.mkdirSync(dirOf(slug), { recursive: true });
  const v = await probe(f);
  writeJSON(path.join(dirOf(slug), 'quay.json'), { width: v.width, height: v.height, duration: +v.duration.toFixed(2) });
  await sheet(f, v.duration, path.join(dirOf(slug), 'quay-tong-hop.jpg'));
}

/** mọi link http(s) trong đoạn chữ (bỏ dấu câu dính cuối) */
export const linksIn = (t) => [...new Set([...String(t ?? '').matchAll(/https?:\/\/[^\s"'<>|⏎]+/g)].map((m) => m[0].replace(/[),.;:\]}]+$/, '')))];
/** loại link: drive | figma | khac */
export const linkKind = (u) => (figma.parseLink(u) ? 'figma' : drive.parseLink(u) ? 'drive' : 'khac');

/** logo có tên xuất hiện nguyên từ trong đoạn chữ; tên dài trước ("MISA AMIS" thắng "AMIS"), tối đa 8 */
export function logosIn(text, list) {
  const t = ` ${String(text ?? '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const out = [];
  for (const g of [...list].map((x) => ({ ...x, say: x.name.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/ Icon$/, '').trim() })).sort((a, b) => b.say.length - a.say.length)) {
    if (g.say.length < 3 || out.length >= 8) continue;
    // tên thương hiệu (AMIS, MISA, AVA, CRM…) nhắc là lấy; tên chung ("Công việc", "Chat") phải viết kèm "AMIS"
    const brand = /amis|misa/i.test(g.say) ? t.toLowerCase().includes(` ${g.say.toLowerCase()} `) : /^\p{Lu}[\p{Lu}\d]{2,}/u.test(g.say) && t.includes(` ${g.say} `);
    if (brand || t.toLowerCase().includes(` amis ${g.say.toLowerCase()} `)) out.push(g);
  }
  return out;
}

/** ảnh tổng hợp của video: 12 khung đều nhau, 4 cột — AI xem một ảnh là biết nội dung */
export async function sheet(file, duration, dest, { n = 12, cols = 4, w = 480 } = {}) {
  const step = Math.max(0.05, duration / n);
  await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `fps=1/${step.toFixed(4)},scale=${w}:-2,tile=${cols}x${Math.ceil(n / cols)}:padding=6:color=white`, '-frames:v', '1', '-update', '1', '-q:v', '4', dest]);
  return dest;
}

/** gom tư liệu. links: thêm link ngoài form (nếu có). Trả { items, docs, links } */
export async function collect(slug, { log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  const dir = dirOf(slug);
  fs.mkdirSync(dir, { recursive: true });
  const prev = load(slug);
  const idOf = new Map(prev.items.map((x) => [x.key, x.id]));
  let next = Math.max(0, ...prev.items.map((x) => +/^tl(\d+)$/.exec(x.id)?.[1] || 0));
  const items = [], docs = [], links = [];

  const add = async (file, { from, name = path.basename(file), key = sha(`${from}|${name}`) }) => {
    if (items.length >= MAX_ITEMS || items.some((x) => x.key === key)) return;
    const st = fs.statSync(file);
    const stamp = `${st.size}|${Math.round(st.mtimeMs)}`;
    const id = idOf.get(key) ?? `tl${++next}`;
    const old = prev.items.find((x) => x.id === id);
    if (old?.stamp === stamp && exists(old.path)) { items.push({ ...old, name, from }); return; }
    if (IMAGE.test(file)) {
      const to = path.join(dir, `${id}${path.extname(file).toLowerCase()}`);
      fs.copyFileSync(file, to);
      const v = await probe(to);
      if (!v.width) { log(`  ! Không đọc được ảnh "${name}", bỏ qua.`); return; }
      items.push({ id, key, stamp, kind: 'image', name, path: to, width: v.width, height: v.height, from });
    } else {
      let use, v;
      try { use = await normalizeVideo(file, path.join(dir, `${id}-30fps.mp4`), { log, signal }); v = await probe(use); } catch (e) { if (signal?.aborted) throw e; log(`  ! Không đọc được video "${name}" (${e.message}), bỏ qua.`); return; }
      const sh = path.join(dir, `${id}-tong-hop.jpg`);
      await sheet(use, v.duration, sh).catch(() => {});
      items.push({ id, key, stamp, kind: 'video', name, path: use, width: v.width, height: v.height, duration: +v.duration.toFixed(2), from, sheet: exists(sh) ? sh : null });
    }
  };
  /** file .zip TW đưa → các file bên trong (giải một lần, zip đổi thì giải lại) */
  const openZip = async (f) => {
    const st = fs.statSync(f), to = path.join(dir, 'zip', sha(`${path.resolve(f)}|${st.size}|${Math.round(st.mtimeMs)}`)), mark = path.join(to, 'xong.json');
    let got = readJSON(mark, null);
    if (!got?.every((x) => exists(x.file))) {
      log(`Giải nén ${path.basename(f)}…`);
      try { got = await unzip(f, to, { accept: usable, signal, log }); } catch (e) { if (signal?.aborted) throw Object.assign(new Error('Đã dừng'), { aborted: true }); log(`  ! Không mở được "${path.basename(f)}": ${e.message}`); return []; }
      writeJSON(mark, got);
      log(got.length ? `  ${got.length} file tư liệu trong zip.` : '  ! Trong zip không có ảnh, video hay tài liệu nào dùng được.');
    }
    return got;
  };
  /** thêm một file bất kỳ: ảnh, video thành tư liệu; tài liệu để AI đọc; zip thì mở ra thêm từng file */
  const take = async (f, o) => {
    if (signal?.aborted) throw Object.assign(new Error('Đã dừng'), { aborted: true });
    if (ZIP.test(f)) { for (const x of await openZip(f)) if (!ZIP.test(x.file)) await take(x.file, { from: `${path.basename(f)}`, name: x.name }); }
    else if (IMAGE.test(f) || VIDEO.test(f)) await add(f, o);
    else if (DOC.test(f)) docs.push(f);
  };
  const addAll = async (files, from) => { for (const f of files) await take(f, { from }); };

  // 1) thư mục / link Drive ở mục Nguồn tư liệu + file tải lên
  const own = await pathSourceFiles(slug, { log, signal });
  await addAll(own, 'nguồn tư liệu');
  const up = path.join(p.source, 'upload');
  if (exists(up)) await addAll(fs.readdirSync(up).filter((f) => !f.endsWith('.part')).map((f) => path.join(up, f)), 'tải lên');
  // 2) kịch bản (đọc cả link nằm trong kịch bản)
  await gatherScripts(slug, own, { log, signal });
  const texts = script.materials(slug).filter((f) => /\.(txt|md)$/i.test(f)).map((f) => fs.readFileSync(f, 'utf8'));
  const hidden = (readJSON(p.film).sourceFiles ?? []).filter((f) => /\.xlsx$/i.test(f) && exists(f)).flatMap((f) => script.hyperlinks(f, film.scriptSheet));
  // ảnh TW dán thẳng vào ô Excel
  const books = [...new Set([...(readJSON(p.film).sourceFiles ?? []), ...(exists(path.join(p.source, 'upload')) ? fs.readdirSync(path.join(p.source, 'upload')).map((f) => path.join(p.source, 'upload', f)) : [])])].filter((f) => /\.xlsx$/i.test(f) && exists(f));
  for (const f of books) {
    let pics = [];
    try { pics = xlsxImages(fs.readFileSync(f), { only: film.scriptSheet }); } catch { /* file lạ: bỏ qua ảnh */ }
    for (const [i, x] of pics.entries()) {
      const tmp = path.join(dir, `nhung-${sha(`${path.basename(f)}|${x.name}|${i}`)}${x.ext}`);
      if (!exists(tmp)) fs.writeFileSync(tmp, x.data);
      await add(tmp, { from: `kịch bản ${path.basename(f)}`, name: x.name, key: sha(`${path.basename(f)}|${x.name}|${i}`) });
    }
  }
  // logo trong kho của các sản phẩm được nhắc tên (đúng hoa thường) trong kịch bản
  const said = [film.title, film.product, film.aiNote, ...texts].join('\n');
  for (const g of logosIn(said, products())) await add(g.path, { from: 'kho logo', name: `Logo ${g.name}`, key: sha(`logo|${g.file}`) });
  const asked = String(film.creative?.links ?? '');
  const all = [...new Set([...linksIn(asked), ...linksIn(texts.join('\n')), ...hidden, ...linksIn(film.aiNote)])];
  for (const [i, url] of all.slice(0, MAX_LINKS).entries()) {
    const kind = linkKind(url);
    const rec = { url, kind, own: asked.includes(url), ok: false, ids: [] };
    links.push(rec);
    if (kind === 'khac') { rec.error = /vimeo|youtu/i.test(url) ? 'Không tự tải được phim từ Vimeo, YouTube: gửi file gốc hoặc link Drive nếu cần dùng lại hình.' : 'Loại link này ứng dụng không tự mở.'; continue; }
    const cache = path.join(dir, 'link', sha(url));
    const mark = path.join(cache, 'xong.json');
    try {
      let got = readJSON(mark, null);
      if (!got || !got.files.every((f) => exists(f.file))) {
        log(`Tải tư liệu ${i + 1}/${Math.min(all.length, MAX_LINKS)} từ ${kind === 'figma' ? 'Figma' : 'Google Drive'}…`);
        if (kind === 'figma') got = { files: await figma.fetchFrames(url, cache, { log, signal }) };
        else {
          const files = await drive.fetchMaterial(url, cache, { log, signal, maxBytes: 2 * 1024 ** 3, accept: (n) => usable(n) || ZIP.test(n) });
          const flat = (f) => (fs.statSync(f).isDirectory() ? fs.readdirSync(f).flatMap((x) => flat(path.join(f, x))) : [f]);
          got = { files: files.flatMap(flat).filter((f) => f !== mark).map((file) => ({ file, name: path.basename(file) })) };
        }
        fs.mkdirSync(cache, { recursive: true });
        writeJSON(mark, got);
      }
      const n0 = items.length;
      for (const f of got.files) await take(f.file, { from: url, name: f.name, key: sha(`${url}|${f.node ?? f.name}`) });
      rec.ok = true; rec.ids = items.slice(n0).map((x) => x.id);
    } catch (e) { if (signal?.aborted) throw e; rec.error = String(e.message).slice(0, 300); log(`  ! ${rec.error}`); }
  }
  // 3) tài liệu tải từ link: đổi ra chữ để AI đọc
  const known = new Set(readJSON(p.film).sourceFiles ?? []);
  const out = [];
  for (const f of [...new Set(docs)].filter((x) => !known.has(x))) {
    if (/\.pdf$/i.test(f)) { const to = path.join(dir, `tai-lieu-${sha(f)}.pdf`); fs.copyFileSync(f, to); out.push({ name: path.basename(f), path: to }); continue; }
    let t = null;
    try { t = script.extractText(f); } catch { /* file hỏng: bỏ qua */ }
    if (t) { const to = path.join(dir, `tai-lieu-${sha(f)}.txt`); fs.writeFileSync(to, t); out.push({ name: path.basename(f), path: to }); }
  }
  const res = { items, docs: out, links, at: new Date().toISOString() };
  writeJSON(indexFile(slug), res);
  log(`Tư liệu: ${items.filter((x) => x.kind === 'image').length} ảnh, ${items.filter((x) => x.kind === 'video').length} video, ${out.length} tài liệu kèm${links.some((l) => !l.ok) ? `; ${links.filter((l) => !l.ok).length} link chưa mở được` : ''}.`);
  return res;
}

/** ảnh một tư liệu (cắt vùng nếu có) + lưới 100 điểm ảnh, để AI đọc toạ độ chính xác */
export async function look(slug, id, { t = 0, crop = null } = {}) {
  const m = mapOf(slug).get(id);
  if (!m || !exists(m.path)) throw new Error(`Không có tư liệu "${id}".`);
  const f = path.join(dirOf(slug), `xem-${id}${m.kind === 'video' ? `-${t}` : ''}${crop ? `-${crop.join('-')}` : ''}.png`);
  const vf = [];
  if (crop) vf.push(`crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}`);
  const ox = crop ? crop[0] % 100 : 0, oy = crop ? crop[1] % 100 : 0;
  vf.push(`drawgrid=x=${(100 - ox) % 100}:y=${(100 - oy) % 100}:w=100:h=100:t=1:c=red@0.35`);
  await mustRun('ffmpeg', ['-v', 'error', '-y', ...(m.kind === 'video' ? ['-ss', String(t)] : []), '-i', m.path, '-frames:v', '1', '-update', '1', '-vf', vf.join(','), f]);
  return f;
}
