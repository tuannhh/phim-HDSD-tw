// Bước 3 — kịch bản lời thoại (script.json).
//   Nguồn: kịch bản TW đưa (file Excel/Word/txt/PDF tải lên, dán vào form, hoặc nằm trong thư mục nguồn)
//          hoặc trang help (nút "Sinh kịch bản từ trang help").
//   AI (Claude Code) chuyển thành danh sách câu đọc khớp với bản quay màn hình. TW sửa lại được trên form.
//   Cách đọc: normalize.mjs (luật TTS của Xưởng phim) + lexicon-tw.json + "cách đọc riêng" của từng phim.
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { P, readJSON, writeJSON, exists } from '../lib.mjs';
import { ROOT } from '../platform.mjs';
import { runClaude, skillPath } from '../ai.mjs';
import { normalize } from '../tts/normalize.mjs';
import { dataDir } from '../config.mjs';

export const LINE_ID = /^[a-z0-9_-]{1,24}$/i;
const TW_LEXICON = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/tts/lexicon-tw.json'), 'utf8'));

// ───────── đọc chữ từ file kịch bản (không cần Office). xlsx/docx là file zip chứa XML.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
const tagText = (xml) => unxml(xml.replace(/<[^>]+>/g, ''));

function xlsxText(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => /^xl\/(sharedStrings\.xml|workbook\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name) });
  const shared = [...strFromU8(z['xl/sharedStrings.xml'] ?? new Uint8Array()).matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unxml(t[1])).join(''));
  const names = [...strFromU8(z['xl/workbook.xml'] ?? new Uint8Array()).matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => unxml(m[1]));
  const sheets = Object.keys(z).filter((k) => k.startsWith('xl/worksheets/')).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
  const out = [];
  sheets.forEach((k, i) => {
    const rows = [];
    for (const r of strFromU8(z[k]).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /r="([A-Z]+)\d+"/.exec(c[1])?.[1] ?? '';
        const col = [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const t = /t="(\w+)"/.exec(c[1])?.[1];
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1];
        let val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? tagText(/<is>([\s\S]*?)<\/is>/.exec(c[2] ?? '')?.[1] ?? '') : v != null ? unxml(v) : '';
        val = String(val).replace(/\r?\n/g, ' ⏎ ').trim();
        if (col >= 0) cells[col] = val;
      }
      if (cells.some(Boolean)) rows.push(Array.from(cells, (x) => x ?? '').join(' | '));
    }
    if (rows.length) out.push(`## Sheet: ${names[i] ?? i + 1}\n${rows.join('\n')}`);
  });
  return out.join('\n\n');
}

function docxText(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' });
  const xml = strFromU8(z['word/document.xml'] ?? new Uint8Array());
  return unxml(xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** chữ của một file kịch bản; null nếu để AI tự đọc (PDF) hoặc không đọc được */
export function extractText(file) {
  const ext = path.extname(file).toLowerCase();
  try {
    if (ext === '.xlsx') return xlsxText(fs.readFileSync(file));
    if (ext === '.docx') return docxText(fs.readFileSync(file));
    if (['.txt', '.md', '.csv', '.srt'].includes(ext)) return fs.readFileSync(file, 'utf8');
  } catch { /* file hỏng/khóa → để AI báo */ }
  return null;
}

/** gom tư liệu kịch bản của phim thành các file chữ trong source/kich-ban/ để AI đọc; trả danh sách đường dẫn */
export function materials(slug) {
  const p = P(slug);
  const film = readJSON(p.film);
  const dir = path.join(p.source, 'kich-ban');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  if (String(film.scriptText ?? '').trim()) {
    const f = path.join(dir, 'kich-ban-dan-vao-form.txt');
    fs.writeFileSync(f, film.scriptText);
    out.push(f);
  }
  const files = [...new Set([...(film.sourceFiles ?? []), ...(film.scriptFiles ?? [])])].filter(exists);
  for (const f of files) {
    const txt = extractText(f);
    if (txt != null) {
      const g = path.join(dir, `${path.basename(f)}.txt`);
      fs.writeFileSync(g, txt);
      out.push(g);
    } else if (/\.pdf$/i.test(f)) out.push(f); // Claude đọc được PDF trực tiếp
  }
  return out;
}

// ───────── cách đọc
export function lexiconOf(film) {
  const own = Object.entries(film.pronounce ?? {}).filter(([k, v]) => k.trim() && String(v).trim()).map(([src, say]) => ({ src: src.trim(), say: String(say).trim() }));
  return [...own, ...TW_LEXICON];
}
/** từng câu → lời sẽ đọc (say) + cảnh báo (chữ viết tắt/ số chưa biết đọc) */
export function speakable(slug) {
  const p = P(slug);
  const film = readJSON(p.film);
  const lex = lexiconOf(film);
  return readJSON(p.script, { lines: [] }).lines.map((l) => {
    const r = normalize(l.say?.trim() || l.text, { engine: 'vieneu', lexicon: lex });
    return { id: l.id, text: l.text, say: r.say, manual: !!l.say?.trim(), warnings: r.warnings };
  });
}

/** kiểm tra + lưu kịch bản (từ form hoặc AI). lines: [{id?, text, say?}] */
export function saveScript(slug, lines, { source } = {}) {
  if (!Array.isArray(lines) || !lines.length) throw Object.assign(new Error('Kịch bản chưa có câu nào.'), { status: 400 });
  if (lines.length > 300) throw Object.assign(new Error('Kịch bản quá dài (tối đa 300 câu).'), { status: 400 });
  const seen = new Set();
  let n = 0;
  const clean = lines.map((l) => {
    const text = String(l?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (!text) return null;
    let id = String(l?.id ?? '').trim();
    if (!LINE_ID.test(id) || seen.has(id)) { do id = `s${++n}`; while (seen.has(id)); }
    seen.add(id);
    const say = String(l?.say ?? '').replace(/\s+/g, ' ').trim().slice(0, 1500);
    return say ? { id, text, say } : { id, text };
  }).filter(Boolean);
  if (!clean.length) throw Object.assign(new Error('Kịch bản chưa có câu nào.'), { status: 400 });
  const p = P(slug);
  const prev = readJSON(p.script, {});
  writeJSON(p.script, { lines: clean, source: source ?? prev.source ?? 'tw', at: new Date().toISOString() });
  return clean;
}

// ───────── AI viết kịch bản
export async function write(slug, { mode = 'auto', log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  const mats = materials(slug);
  const help = String(film.helpUrl ?? '').trim();
  if (mode === 'auto') mode = mats.length ? 'tw' : help ? 'help' : null;
  if (!mode) throw Object.assign(new Error('Chưa có kịch bản: tải file kịch bản, dán vào form, hoặc nhập link trang help rồi bấm "Sinh kịch bản".'), { status: 400 });
  if (mode === 'help' && !/^https?:\/\//i.test(help)) throw Object.assign(new Error('Nhập link trang help (http…) trước khi sinh kịch bản.'), { status: 400 });
  const rel = (f) => path.relative(ROOT, f).replaceAll('\\', '/');
  const hasVideo = exists(path.join(p.frames, 'index.md'));
  const tmp = path.join(p.dir, 'script.ai.json');
  fs.rmSync(tmp, { force: true });
  const prompt = [
    `Bạn là biên tập viên phim hướng dẫn sử dụng (HDSD) phần mềm MISA của đội Technical Writer. Đọc ${rel(skillPath())} (mục "Lời thoại") trước.`,
    `Phim: "${film.title}" — sản phẩm ${film.product}.`,
    mode === 'tw'
      ? `Kịch bản do TW viết (đọc hết): ${mats.map(rel).join(', ')}.
Nhiệm vụ: chuyển kịch bản này thành các câu lời đọc. GIỮ NGUYÊN ý và câu chữ của TW; chỉ được sửa lỗi chính tả rõ ràng, bỏ phần ghi chú không phải lời đọc (cột "hình ảnh", "ghi chú", số thứ tự), tách câu quá dài thành câu ngắn hơn.`
      : `Không có kịch bản. Đọc trang help bằng WebFetch: ${help}
Nhiệm vụ: viết lời đọc hướng dẫn đúng các bước trên trang help${hasVideo ? ' VÀ khớp với những gì bản quay màn hình thực sự làm' : ''}. Không thêm thao tác không có trên phần mềm.`,
    hasVideo ? `Bản quay màn hình đã được phân tích: ${rel(path.join(p.frames, 'index.md'))} (sự kiện + ảnh trích). Xem các ảnh cần thiết để lời đọc khớp thứ tự thao tác và đúng tên nút/trường trên màn hình. Chỗ kịch bản khác màn hình thì ghi vào "notes".` : '',
    help && mode === 'tw' ? `Trang help tham khảo (chỉ để hiểu nghiệp vụ, không bắt buộc đọc): ${help}` : '',
    `Ghi kết quả vào ${rel(tmp)} đúng dạng JSON:
{"lines":[{"id":"s1","text":"Chào anh/chị, trong video này, em xin hướng dẫn …"}, …], "notes":["điểm cần TW xác nhận …"], "pronounce":{"TừLạ":"cách đọc"}}
- id: s1, s2, … theo thứ tự; mỗi câu ứng với MỘT thao tác/đoạn màn hình (thường 8–30 từ).
- "pronounce": chỉ thêm tên riêng/viết tắt tiếng Anh chưa có trong tools/tts/lexicon.json và tools/tts/lexicon-tw.json.
Không ghi file nào khác.`,
  ].filter(Boolean).join('\n\n');
  log(mode === 'tw' ? 'AI đang chuyển kịch bản của TW thành lời đọc…' : 'AI đang đọc trang help và viết kịch bản…');
  await runClaude(prompt, 'script', { log, signal, web: mode === 'help' || !!help, addDirs: dataDir().startsWith(ROOT) ? [] : [dataDir()], film: slug });
  const out = readJSON(tmp, null);
  if (!out?.lines?.length) throw new Error('AI chưa ghi được kịch bản (script.ai.json trống). Xem nhật ký rồi chạy lại.');
  const lines = saveScript(slug, out.lines, { source: mode === 'tw' ? 'tw' : 'help' });
  if (out.pronounce && typeof out.pronounce === 'object') {
    const f2 = readJSON(p.film);
    f2.pronounce = { ...Object.fromEntries(Object.entries(out.pronounce).filter(([k, v]) => k.length < 60 && typeof v === 'string' && v.length < 120)), ...(f2.pronounce ?? {}) };
    writeJSON(p.film, f2);
  }
  writeJSON(path.join(p.dir, 'script-notes.json'), { notes: (out.notes ?? []).map(String).slice(0, 30), at: new Date().toISOString() });
  fs.rmSync(tmp, { force: true });
  const warn = speakable(slug).filter((l) => l.warnings.length);
  log(`Kịch bản: ${lines.length} câu.${warn.length ? ` ${warn.length} câu có chữ chưa rõ cách đọc — xem cột "Cách đọc" trên form.` : ''}`);
  for (const n of out.notes ?? []) log(`  ! ${n}`);
  return lines;
}
