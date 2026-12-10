// Khoá phạm vi khi AI sửa theo góp ý (1.2.8): AI chỉ được đổi đúng chỗ TW yêu cầu.
// TW (Tú, 10/12): góp ý màu viền khung chữ, AI lại viết lại cả thẻ quy trình (đổi kiểu thẻ, bỏ dòng "Cách 1/Cách 2").
//
// 1. Trước khi AI sửa: `begin()` chụp storyboard.json, script.json, film.json vào <dữ liệu>/.cache/sua-goc/<phim>.json
//    (AI bị cấm ghi .cache nên không sửa được bản chụp).
// 2. AI chạy `node tools/phim.mjs <phim> diff` để xem mình đã đổi những chỗ nào (đường dẫn kiểu
//    storyboard.cards.overview.steps[0].desc, storyboard.lines[s12].cam, script.lines[s3].text, film.pronounce.Zimbra),
//    hoàn lại chỗ không thuộc góp ý, và ghi các đường dẫn đã sửa vào "paths" của từng ý trong gop-y-ket-qua.json.
// 3. Sau khi AI xong: `enforce()` trả mọi thay đổi KHÔNG nằm dưới đường dẫn đã khai báo về như bản chụp.
//    Kết quả các lần sửa trước nằm sẵn trong bản chụp nên được giữ nguyên nếu lần này không được yêu cầu sửa lại.
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, exists } from './lib.mjs';
import { dataDir } from './config.mjs';

const VOLATILE_FILM = new Set(['updatedAt', 'createdAt']); // máy chủ tự ghi, không tính là AI sửa
const snapFile = (slug) => path.join(dataDir(), '.cache', 'sua-goc', `${slug}.json`);

function read(slug) {
  const p = P(slug);
  return {
    storyboard: readJSON(p.storyboard, null),
    script: readJSON(p.script, null),
    film: readJSON(p.film, null),
  };
}

/** chụp trạng thái ngay trước khi AI sửa */
export function begin(slug) {
  const f = snapFile(slug);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  writeJSON(f, { at: new Date().toISOString(), ...read(slug) });
}
export function clear(slug) { fs.rmSync(snapFile(slug), { force: true }); }
export const hasSnapshot = (slug) => exists(snapFile(slug));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// mảng các phần tử có "id" (lines của storyboard/script): so theo id, không theo vị trí
const byId = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => isObj(x) && typeof x.id === 'string');
const short = (v) => { const s = v === undefined ? '(không có)' : JSON.stringify(v); return s.length > 90 ? `${s.slice(0, 87)}…` : s; };

/** các chỗ khác nhau giữa a (trước) và b (sau): [{ path, before, after }] (mức lá; mảng khác độ dài = cả mảng) */
export function changes(a, b, base) {
  if (same(a, b)) return [];
  if (isObj(a) && isObj(b)) {
    const out = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (base === 'film' && VOLATILE_FILM.has(k)) continue;
      out.push(...changes(a[k], b[k], `${base}.${k}`));
    }
    return out;
  }
  if (byId(a) && byId(b)) {
    const out = [];
    const ma = new Map(a.map((x) => [x.id, x]));
    const mb = new Map(b.map((x) => [x.id, x]));
    for (const id of new Set([...ma.keys(), ...mb.keys()])) out.push(...changes(ma.get(id), mb.get(id), `${base}[${id}]`));
    const order = (arr, other) => arr.map((x) => x.id).filter((id) => other.has(id));
    if (!out.length && !same(order(a, mb), order(b, ma))) out.push({ path: `${base}(thứ tự)`, before: a.map((x) => x.id).join(','), after: b.map((x) => x.id).join(',') });
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.flatMap((x, i) => changes(x, b[i], `${base}[${i}]`));
  return [{ path: base, before: a, after: b }];
}

/** đường dẫn khai báo d có phủ chỗ đổi c không (d là c hoặc là cha của c) */
export const covers = (d, c) => c === d || c.startsWith(`${d}.`) || c.startsWith(`${d}[`) || c.startsWith(`${d}(`);
const allowed = (paths, c) => paths.some((d) => covers(d, c));

/** ghép b (sau) với a (trước): chỗ đổi không được phép lấy lại giá trị trước. Trả { value, reverted: [path] } */
function merge(a, b, base, paths, reverted) {
  if (same(a, b) || allowed(paths, base)) return b;
  if (isObj(a) && isObj(b)) {
    const o = {};
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      const v = base === 'film' && VOLATILE_FILM.has(k) ? b[k] : merge(a[k], b[k], `${base}.${k}`, paths, reverted);
      if (v !== undefined) o[k] = v;
    }
    return o;
  }
  if (byId(a) && byId(b)) {
    const ma = new Map(a.map((x) => [x.id, x]));
    const mb = new Map(b.map((x) => [x.id, x]));
    const ordOk = allowed(paths, `${base}(thứ tự)`);
    const keep = (id) => (ma.has(id) ? true : allowed(paths, `${base}[${id}]`)); // phần tử AI thêm mà không khai báo → bỏ
    const drop = (id) => (!mb.has(id) && !allowed(paths, `${base}[${id}]`)); // phần tử AI xoá mà không khai báo → giữ lại
    let ids = b.map((x) => x.id).filter(keep);
    for (const x of b) if (!ma.has(x.id) && !keep(x.id)) reverted.push(`${base}[${x.id}]`);
    // thứ tự các phần tử có ở cả hai bản: đổi mà không khai báo thì về thứ tự cũ (phần tử mới giữ chỗ)
    const shared = (arr) => arr.filter((id) => ma.has(id) && mb.has(id));
    const oldShared = shared(a.map((x) => x.id));
    if (!ordOk && !same(oldShared, shared(ids))) {
      let k = 0;
      ids = ids.map((id) => (ma.has(id) && mb.has(id) ? oldShared[k++] : id));
      reverted.push(`${base}(thứ tự)`);
    }
    // phần tử AI xoá mà không khai báo: chèn lại sau phần tử đứng trước nó ở bản cũ
    for (const id of a.map((x) => x.id).filter(drop)) {
      const prev = a.slice(0, a.findIndex((x) => x.id === id)).map((x) => x.id).reverse().find((x) => ids.includes(x));
      ids.splice(prev ? ids.indexOf(prev) + 1 : 0, 0, id);
      reverted.push(`${base}[${id}]`);
    }
    return ids.map((id) => (ma.has(id) && mb.has(id) ? merge(ma.get(id), mb.get(id), `${base}[${id}]`, paths, reverted) : (mb.get(id) ?? ma.get(id))));
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((x, i) => merge(x, b[i], `${base}[${i}]`, paths, reverted));
  reverted.push(base);
  return a;
}

export function restrict(before, after, base, paths) {
  const reverted = [];
  const value = merge(before, after, base, paths, reverted);
  return { value, reverted };
}

/** liệt kê chỗ đã đổi so với bản chụp (cho lệnh diff của AI và nhật ký) */
export function diff(slug) {
  const snap = readJSON(snapFile(slug), null);
  if (!snap) return null;
  const now = read(slug);
  return ['storyboard', 'script', 'film'].flatMap((k) => changes(snap[k], now[k], k));
}
export const fmt = (list) => list.map((c) => `${c.path}: ${short(c.before)} → ${short(c.after)}`);

/** sau khi AI sửa: trả các chỗ đổi ngoài `paths` về như bản chụp. Trả { checked, reverted: [path], changed: [path] } */
export function enforce(slug, paths) {
  const snap = readJSON(snapFile(slug), null);
  if (!snap) return { checked: false, reverted: [], changed: [] };
  const p = P(slug);
  const now = read(slug);
  const changed = ['storyboard', 'script', 'film'].flatMap((k) => changes(snap[k], now[k], k)).map((c) => c.path);
  const reverted = [];
  for (const [k, file] of [['storyboard', p.storyboard], ['script', p.script], ['film', p.film]]) {
    if (snap[k] == null || now[k] == null || same(snap[k], now[k])) continue;
    const r = restrict(snap[k], now[k], k, paths);
    if (r.reverted.length) { writeJSON(file, r.value); reverted.push(...r.reverted); }
  }
  return { checked: true, reverted, changed };
}

/** bản chụp → file thật (dùng khi trả lại làm hỏng kế hoạch hình: bỏ cả lần trả lại, giữ bản AI) */
export function restoreFiles(slug, files) {
  const p = P(slug);
  for (const [k, file] of [['storyboard', p.storyboard], ['script', p.script], ['film', p.film]]) if (files[k] != null) writeJSON(file, files[k]);
}
export const current = read;
