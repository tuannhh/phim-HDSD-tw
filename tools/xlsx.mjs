// Đọc file Excel (.xlsx) không cần Office: .xlsx là file zip chứa XML.
// Chỉ phụ thuộc fflate nên dùng chung được cho máy chủ (Node) và giao diện (trình duyệt đọc file chưa tải lên).
import { unzipSync, strFromU8 } from 'fflate';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unxml = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
const tagText = (xml) => unxml(xml.replace(/<[^>]+>/g, ''));
const read = (z, k) => (z[k] ? strFromU8(z[k]) : '');
const attr = (s, name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(s)?.[1];

/** so tên sheet: Excel không phân biệt hoa/thường; chuẩn Unicode NFC (tiếng Việt gõ dựng sẵn/tổ hợp) */
export const sheetKey = (s) => String(s ?? '').normalize('NFC').trim().toLowerCase();
/** "Sheet1; Kịch bản" → ['Sheet1', 'Kịch bản'] */
export const splitSheets = (s) => (Array.isArray(s) ? s : String(s ?? '').split(/[;\r\n]+/)).map((x) => String(x).trim()).filter(Boolean);

/** sheet theo đúng thứ tự trong file: [{ name, hidden, part }]. part = đường dẫn XML của sheet trong zip.
 *  Không suy part từ số thứ tự (sheet1.xml…): sau khi TW đổi thứ tự/xoá sheet, số file không còn khớp thứ tự sheet. */
function sheetParts(z) {
  const rels = {};
  for (const m of read(z, 'xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)>/g)) {
    const id = attr(m[1], 'Id');
    const t = attr(m[1], 'Target');
    if (id && t) rels[id] = t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\//, '')}`;
  }
  return [...read(z, 'xl/workbook.xml').matchAll(/<sheet\b([^>]*)>/g)].map((m, i) => ({
    name: unxml(attr(m[1], 'name') ?? `Sheet${i + 1}`),
    hidden: /^(hidden|veryHidden)$/.test(attr(m[1], 'state') ?? ''),
    part: rels[/(?:^|\s)[\w]+:id="([^"]+)"/.exec(m[1])?.[1]] ?? `xl/worksheets/sheet${i + 1}.xml`,
  }));
}

/** danh sách sheet của file: [{ name, hidden }] */
export function sheetNames(buf) {
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => f.name === 'xl/workbook.xml' || f.name === 'xl/_rels/workbook.xml.rels' });
  if (!z['xl/workbook.xml']) throw new Error('Không phải file Excel .xlsx hợp lệ.');
  return sheetParts(z).map(({ name, hidden }) => ({ name, hidden }));
}

/** chữ của các sheet (mỗi sheet một khối "## Sheet: tên", các ô cách nhau bằng " | ").
 *  only: danh sách tên sheet cần đọc; bỏ trống = mọi sheet. */
export function xlsxText(buf, { only = [] } = {}) {
  const want = new Set(splitSheets(only).map(sheetKey));
  const z = unzipSync(new Uint8Array(buf), { filter: (f) => /^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(f.name) });
  const shared = [...read(z, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unxml(t[1])).join(''));
  const out = [];
  for (const s of sheetParts(z)) {
    if (want.size && !want.has(sheetKey(s.name))) continue;
    if (!z[s.part]) continue; // sheet biểu đồ, không có ô
    const rows = [];
    for (const r of read(z, s.part).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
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
    if (rows.length) out.push(`## Sheet: ${s.name}\n${rows.join('\n')}`);
  }
  return out.join('\n\n');
}
