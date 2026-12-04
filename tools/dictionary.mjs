// Từ điển cách đọc dùng chung cho mọi phim (trang "Từ điển"): <dữ liệu>/tu-dien.json = { entries: [{ src, say }], updatedAt }.
// Thứ tự ưu tiên khi đọc lời (tools/steps/script.mjs lexiconOf): cách đọc riêng của phim › từ điển chung
//   › từ điển có sẵn của ứng dụng (tools/tts/lexicon-tw.json, lexicon.json). Phân biệt hoa thường như cách đọc riêng của phim.
import path from 'node:path';
import { dataDir } from './config.mjs';
import { readJSON, writeJSON } from './lib.mjs';
import { ROOT } from './platform.mjs';
import { normalize } from './tts/normalize.mjs';

export const MAX_ENTRIES = 2000;
const file = () => path.join(dataDir(), 'tu-dien.json');
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function entries() {
  const d = readJSON(file(), { entries: [] });
  return Array.isArray(d.entries) ? d.entries.filter((e) => e && typeof e.src === 'string' && typeof e.say === 'string') : [];
}
export const info = () => ({ entries: entries(), updatedAt: readJSON(file(), {}).updatedAt ?? null, max: MAX_ENTRIES });

/** từ điển có sẵn của ứng dụng (chỉ xem; muốn đọc khác thì thêm đúng từ đó vào từ điển chung để ghi đè) */
export function builtin() {
  const seen = new Set();
  return ['tools/tts/lexicon-tw.json', 'tools/tts/lexicon.json'].flatMap((f) => readJSON(path.join(ROOT, f), []))
    .filter((e) => e?.src && e.say && (!e.engines || e.engines.includes('vieneu')) && !seen.has(e.src) && seen.add(e.src))
    .map((e) => ({ src: e.src, say: e.say }));
}

/** câu thử → lời máy sẽ đọc, áp dụng từ điển chung đang soạn (chưa lưu) trước từ điển có sẵn */
export function preview(text, list = entries()) {
  const lex = [...check(list), ...builtin()];
  return normalize(clean(text, 500), { engine: 'vieneu', lexicon: lex });
}

/** chuẩn hoá + kiểm tra danh sách [{src, say}]; dòng trống bỏ qua; trùng từ (đúng hoa thường) báo lỗi */
export function check(list) {
  if (!Array.isArray(list)) throw bad('Từ điển phải là danh sách "từ → cách đọc".');
  const out = [];
  const seen = new Map();
  list.forEach((e, i) => {
    const src = clean(e?.src, 60), say = clean(e?.say, 120);
    if (!src && !say) return;
    if (!src) throw bad(`Dòng ${i + 1}: nhập từ cần đọc.`);
    if (!say) throw bad(`Dòng ${i + 1}: nhập cách đọc cho "${src}".`);
    if (seen.has(src)) throw bad(`"${src}" bị nhập hai lần (dòng ${seen.get(src)} và ${i + 1}).`);
    seen.set(src, i + 1);
    out.push({ src, say });
  });
  if (out.length > MAX_ENTRIES) throw bad(`Từ điển tối đa ${MAX_ENTRIES} từ.`);
  return out;
}

export function save(list) {
  writeJSON(file(), { entries: check(list), updatedAt: new Date().toISOString() });
  return info();
}

/** thêm/ghi đè một số từ (nút "Đưa vào từ điển chung" ở tab Kịch bản của phim) */
export function merge(list) {
  const add = check(list);
  const keep = entries().filter((e) => !add.some((a) => a.src === e.src));
  return save([...keep, ...add]);
}
