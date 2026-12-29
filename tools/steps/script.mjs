// Bước 3 — kịch bản lời thoại (script.json).
//   Nguồn: kịch bản TW đưa (file Excel/Word/txt/PDF tải lên, dán vào form, hoặc nằm trong thư mục nguồn)
//          hoặc trang help (nút "Sinh kịch bản từ trang help").
//   AI (Claude Code) chuyển thành danh sách câu đọc khớp với bản quay màn hình. TW sửa lại được trên form.
//   Cách đọc: normalize.mjs (luật TTS của Xưởng phim) + lexicon-tw.json + từ điển chung (tools/dictionary.mjs) + "cách đọc riêng" của từng phim.
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { unxml, xlsxText, xlsxLinks, sheetNames, sheetKey, splitSheets } from '../xlsx.mjs';
import { P, readJSON, writeJSON, exists } from '../lib.mjs';
import { ROOT } from '../platform.mjs';
import { runClaude, skillPath } from '../ai.mjs';
import { normalize } from '../tts/normalize.mjs';
import { dataDir } from '../config.mjs';
import * as dictionary from '../dictionary.mjs';
import { kindOf } from '../kinds.mjs';
import * as adRules from '../ad-rules.mjs';
import { aiNotePrompt } from '../feedback.mjs';

export const LINE_ID = /^[a-z0-9_-]{1,24}$/i;
const TW_LEXICON = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/tts/lexicon-tw.json'), 'utf8'));

// ───────── đọc chữ từ file kịch bản (không cần Office). xlsx/docx là file zip chứa XML.
function docxText(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'word/document.xml' });
  const xml = strFromU8(z['word/document.xml'] ?? new Uint8Array());
  return unxml(xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** chữ của một file kịch bản; null nếu để AI tự đọc (PDF) hoặc không đọc được.
 *  sheets: với file Excel, chỉ đọc các sheet này (bỏ trống = mọi sheet). */
export function extractText(file, { sheets = [] } = {}) {
  const ext = path.extname(file).toLowerCase();
  try {
    if (ext === '.xlsx') return xlsxText(fs.readFileSync(file), { only: sheets });
    if (ext === '.docx') return docxText(fs.readFileSync(file));
    if (['.txt', '.md', '.csv', '.srt'].includes(ext)) return fs.readFileSync(file, 'utf8');
  } catch { /* file hỏng/khóa → để AI báo */ }
  return null;
}

/** link gắn trong ô Excel của các sheet kịch bản (chữ hiện "Video 1", link nằm ẩn) */
export function hyperlinks(file, scriptSheet) {
  try { return xlsxLinks(fs.readFileSync(file), { only: splitSheets(scriptSheet) }); } catch { return []; }
}

const bad = (msg, hint) => Object.assign(new Error(msg), { status: 400, hint });

/** sheet TW chọn (film.scriptSheet) → với mỗi file Excel trong files, các sheet sẽ đọc: Map(file → [tên sheet]).
 *  Bỏ trống sheet = đọc mọi sheet (Map rỗng). Sheet nào không có trong file Excel nào → báo lỗi kèm danh sách sheet thật,
 *  trước khi gọi AI. File Excel không chứa sheet đã chọn thì bỏ qua (TW chọn sheet của một file trong nhiều file). */
export function resolveSheets(files, scriptSheet) {
  const want = splitSheets(scriptSheet);
  const out = new Map();
  if (!want.length) return out;
  const books = files.filter((f) => /\.xlsx$/i.test(f)).map((f) => {
    try { return { f, names: sheetNames(fs.readFileSync(f)).map((x) => x.name) }; } catch { return { f, names: [] }; }
  });
  if (!books.length) return out; // không có file Excel: tên sheet không dùng tới
  const missing = want.filter((w) => !books.some((b) => b.names.some((n) => sheetKey(n) === sheetKey(w))));
  if (missing.length) {
    const seen = books.map((b) => `${path.basename(b.f)}: ${b.names.join(', ') || '(không đọc được)'}`).join('; ');
    throw bad(`Không thấy sheet ${missing.map((m) => `"${m}"`).join(', ')} trong file kịch bản. Các sheet có trong file — ${seen}.`, 'Sửa lại tên sheet ở mục Kịch bản của phim (bấm "Lấy danh sách sheet" để chọn).');
  }
  for (const b of books) out.set(b.f, b.names.filter((n) => want.some((w) => sheetKey(n) === sheetKey(w))));
  return out;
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
  const sheets = resolveSheets(files, film.scriptSheet);
  for (const f of files) {
    if (sheets.has(f) && !sheets.get(f).length) continue; // file Excel không chứa sheet đã chọn
    const txt = extractText(f, { sheets: sheets.get(f) });
    if (txt != null) {
      const g = path.join(dir, `${path.basename(f)}.txt`);
      fs.writeFileSync(g, txt);
      out.push(g);
    } else if (/\.pdf$/i.test(f)) out.push(f); // Claude đọc được PDF trực tiếp
  }
  return out;
}

// ───────── cách đọc: riêng của phim › từ điển chung (trang Từ điển) › từ điển có sẵn của ứng dụng
export function lexiconOf(film) {
  const own = Object.entries(film.pronounce ?? {}).filter(([k, v]) => k.trim() && String(v).trim()).map(([src, say]) => ({ src: src.trim(), say: String(say).trim() }));
  return [...own, ...dictionary.entries(), ...TW_LEXICON];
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

// ───────── AI viết kịch bản (mỗi loại phim một nhánh lời dặn: tools/kinds.mjs)
/** lời dặn AI viết kịch bản phim giới thiệu tính năng mới (quy chuẩn ở skill/TINH-NANG.md) */
function featurePrompt({ film, mode, mats, help, note, hasVideo, frames, tmp, rel }) {
  return [
    `Bạn là biên tập viên phim GIỚI THIỆU TÍNH NĂNG MỚI phần mềm MISA của đội Technical Writer. Đọc skill/TINH-NANG.md (mục "Lời thoại" và "Quy định truyền thông") trước.`,
    `Phim: "${film.title}"${film.product ? ` — sản phẩm ${film.product}` : ''}.`,
    aiNotePrompt(film),
    mode === 'tw'
      ? `Kịch bản do TW viết (đọc hết): ${mats.map(rel).join(', ')}.
Nhiệm vụ: chuyển kịch bản này thành các câu lời đọc. GIỮ NGUYÊN ý và câu chữ của TW; chỉ được sửa lỗi chính tả rõ ràng, bỏ phần ghi chú không phải lời đọc (cột "hình ảnh", "ghi chú", số thứ tự), tách câu quá dài. Câu nào vi phạm quy định truyền thông (từ tuyệt đối, số liệu chưa có nguồn, kêu gọi mua hàng) thì GIỮ NGUYÊN nhưng ghi vào "notes" đề xuất câu thay thế.`
      : `Tư liệu về tính năng:${note ? `
- Release note / mô tả tính năng TW đưa: ${rel(note)}` : ''}${help ? `
- Trang help (đọc bằng WebFetch): ${help}` : ''}
Nhiệm vụ: viết lời đọc phim giới thiệu tính năng theo đúng cấu trúc trong skill/TINH-NANG.md:
1) Mở đầu 1–2 câu: dẫn dắt tự nhiên từ khó khăn thực tế, điểm đau của khách hàng (không giới thiệu chức năng ngay).
2) Phần demo: tính năng giải quyết vấn đề gì, cho đối tượng khách hàng nào, lợi ích mang lại — kể như trải nghiệm thực tế, KHÔNG hướng dẫn từng thao tác chi tiết${hasVideo ? '; mỗi câu khớp với đoạn hình đang chiếu' : ''}.
3) Kết: nhắc lại ngắn gọn lợi ích, rồi một câu mời trải nghiệm tính năng (không kêu gọi mua hàng).
Chỉ nói điều có trong tư liệu${hasVideo ? ' và trên hình' : ''}; không bịa tính năng, số liệu.`,
    hasVideo ? `Nguồn hình đã được phân tích: ${rel(path.join(frames, 'index.md'))} (sự kiện + ảnh trích; đoạn [ẢNH tĩnh] là ảnh chụp màn hình/thiết kế). Xem các ảnh cần thiết để lời đọc khớp thứ tự hình và đúng tên trên giao diện. Chỗ tư liệu khác hình thì ghi vào "notes".` : '',
    help && mode === 'tw' ? `Trang help tham khảo (chỉ để hiểu nghiệp vụ, không bắt buộc đọc): ${help}` : '',
    note && mode === 'tw' ? `Release note tham khảo: ${rel(note)}` : '',
    `Ghi kết quả vào ${rel(tmp)} đúng dạng JSON:
{"lines":[{"id":"s1","text":"Xin chào anh/chị. Trong công việc hằng ngày, …"}, …], "notes":["điểm cần TW xác nhận …"], "pronounce":{"TừLạ":"cách đọc"}}
- id: s1, s2, … theo thứ tự; mỗi câu ứng với MỘT ý / một đoạn hình (thường 8–30 từ). Cả phim khoảng 2–3 phút đọc (~300–450 từ), nhịp chậm rãi.
- TUYỆT ĐỐI không dùng: ${adRules.BANNED_LABELS.join(', ')} hay từ ngữ tương tự; không đưa số liệu, tỷ lệ, kết quả khảo sát chưa có nguồn chính thức; không kêu gọi mua hàng. Chỉ MỘT chỗ vi phạm là ứng dụng từ chối dựng phim (quy định pháp luật) — tự kiểm lại từng câu trước khi ghi. Kịch bản TW viết sẵn có chỗ vi phạm: giữ nguyên câu chữ, ghi vào "notes" câu đề xuất thay thế để TW sửa.
- "pronounce": chỉ thêm tên riêng/viết tắt tiếng Anh chưa có trong tools/tts/lexicon.json, tools/tts/lexicon-tw.json${dictionary.entries().length ? ` và từ điển chung của đội (đã có: ${dictionary.entries().map((e) => e.src).slice(0, 300).join(', ')})` : ''}.
Không ghi file nào khác.`,
  ].filter(Boolean).join('\n\n');
}

export async function write(slug, { mode = 'auto', log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  const kind = kindOf(film);
  const mats = materials(slug);
  const help = String(film.helpUrl ?? '').trim();
  const note = String(film.featureNote ?? '').trim(); // phim tính năng: release note / mô tả tính năng TW dán vào form
  const feature = kind.id === 'tinh-nang';
  if (mode === 'auto') mode = mats.length ? 'tw' : help || (feature && note) ? 'help' : null;
  if (!mode) throw Object.assign(new Error(feature ? 'Chưa có tư liệu: tải/dán kịch bản, dán release note (mô tả tính năng), hoặc nhập link trang help rồi bấm "Sinh kịch bản".' : 'Chưa có kịch bản: tải file kịch bản, dán vào form, hoặc nhập link trang help rồi bấm "Sinh kịch bản".'), { status: 400 });
  if (mode === 'help' && !/^https?:\/\//i.test(help) && !(feature && note)) throw Object.assign(new Error(feature ? 'Nhập link trang help (http…) hoặc dán release note trước khi sinh kịch bản.' : 'Nhập link trang help (http…) trước khi sinh kịch bản.'), { status: 400 });
  const rel = (f) => path.relative(ROOT, f).replaceAll('\\', '/');
  const hasVideo = exists(path.join(p.frames, 'index.md'));
  const tmp = path.join(p.dir, 'script.ai.json');
  fs.rmSync(tmp, { force: true });
  const noteFile = path.join(p.source, 'mo-ta-tinh-nang.txt');
  if (feature && note) { fs.mkdirSync(p.source, { recursive: true }); fs.writeFileSync(noteFile, note); } else fs.rmSync(noteFile, { force: true });
  const prompt = feature ? featurePrompt({ film, mode, mats, help, note: note ? noteFile : null, hasVideo, frames: p.frames, tmp, rel }) : [
    `Bạn là biên tập viên phim hướng dẫn sử dụng (HDSD) phần mềm MISA của đội Technical Writer. Đọc ${rel(skillPath())} (mục "Lời thoại") trước.`,
    `Phim: "${film.title}"${film.product ? ` — sản phẩm ${film.product}` : ''}.`,
    aiNotePrompt(film),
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
- "pronounce": chỉ thêm tên riêng/viết tắt tiếng Anh chưa có trong tools/tts/lexicon.json, tools/tts/lexicon-tw.json${dictionary.entries().length ? ` và từ điển chung của đội (đã có: ${dictionary.entries().map((e) => e.src).slice(0, 300).join(', ')})` : ''}.
Không ghi file nào khác.`,
  ].filter(Boolean).join('\n\n');
  log(mode === 'tw' ? 'AI đang chuyển kịch bản của TW thành lời đọc…' : feature ? 'AI đang đọc tư liệu tính năng và viết kịch bản…' : 'AI đang đọc trang help và viết kịch bản…');
  await runClaude(prompt, 'script', { log, signal, web: !!help || (mode === 'help' && !feature), addDirs: dataDir().startsWith(ROOT) ? [] : [dataDir()], film: slug });
  const out = readJSON(tmp, null);
  if (!out?.lines?.length) throw new Error('AI chưa ghi được kịch bản (script.ai.json trống). Xem nhật ký rồi chạy lại.');
  const lines = saveScript(slug, out.lines, { source: mode === 'tw' ? 'tw' : 'help' });
  if (out.pronounce && typeof out.pronounce === 'object') {
    const f2 = readJSON(p.film);
    const shared = new Set(dictionary.entries().map((e) => e.src)); // từ điển chung đã có thì không ghi đè bằng cách đọc AI đoán
    f2.pronounce = { ...Object.fromEntries(Object.entries(out.pronounce).filter(([k, v]) => k.length < 60 && typeof v === 'string' && v.length < 120 && !shared.has(k))), ...(f2.pronounce ?? {}) };
    writeJSON(p.film, f2);
  }
  // phim tính năng mới: câu còn từ ngữ quảng cáo (kể cả kịch bản TW viết sẵn, AI giữ nguyên câu chữ) → nhắc TW sửa
  const ad = feature ? adRules.scanLines(lines).map((r) => `Từ ngữ quảng cáo — ${adRules.describe(r)}`) : [];
  writeJSON(path.join(p.dir, 'script-notes.json'), { notes: [...ad, ...(out.notes ?? []).map(String)].slice(0, 40), at: new Date().toISOString() });
  for (const n of ad) log(`  ! ${n}`);
  if (ad.length) log(`  ! ${ad.length} câu vi phạm quy định quảng cáo: phim sẽ bị TỪ CHỐI dựng tới khi TW sửa (tab Kịch bản và giọng).`);
  fs.rmSync(tmp, { force: true });
  const warn = speakable(slug).filter((l) => l.warnings.length);
  log(`Kịch bản: ${lines.length} câu.${warn.length ? ` ${warn.length} câu có chữ chưa rõ cách đọc — xem cột "Cách đọc" trên form.` : ''}`);
  for (const n of out.notes ?? []) log(`  ! ${n}`);
  return lines;
}
