// Lịch sử góp ý cho AI của một phim, tách thành từng lần để tab "Góp ý cho AI" hiện gọn.
//   gop-y.md            nhật ký gốc (AI đọc lại khi sửa): "## Góp ý <giờ>" + nội dung + "Đính kèm: …" + "> AI: <trả lời>"
//   gop-y-ket-qua.json  AI ghi sau mỗi lần sửa: { items: [{ ask, done, status }], confirm } — ứng dụng đọc rồi chuyển vào gop-y.json
//   gop-y.json          { entries: { "<giờ>": { items: [{ask,done,status,paths}], confirm, kept } } } (kept: số chỗ AI tự đổi ngoài góp ý đã được trả lại, 1.2.8) — kết quả theo từng ý của mỗi lần góp ý
// Góp ý trước bản 1.2.7 không có kết quả theo ý: hiện nguyên văn câu trả lời của AI.
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, exists } from './lib.mjs';

export const RESULT_FILE = 'gop-y-ket-qua.json';

/** Beta 22/12: yêu cầu TW ghi khi tạo phim (film.aiNote) → đoạn lời dặn chung cho mọi lần AI làm phim này */
export function aiNotePrompt(film) {
  const note = String(film?.aiNote ?? '').trim();
  if (!note) return '';
  return `Yêu cầu riêng của TW cho phim này (TW ghi khi tạo phim — ƯU TIÊN làm theo, trừ chỗ trái quy chuẩn bắt buộc của đội TW hoặc quy định truyền thông; chỗ nào không làm được thì nói rõ trong câu trả lời/"notes"):\n"""\n${note}\n"""`;
}
const STORE = 'gop-y.json';
const STATUS = new Set(['done', 'partial', 'not']);
const MAX_ITEMS = 20;

/** "14:56:36 9/12/2026" (toLocaleString vi-VN) → ISO; không đọc được → null */
export function stampToIso(s) {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})\s+(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s).trim());
  if (!m) return null;
  const d = new Date(+m[6], +m[5] - 1, +m[4], +m[1], +m[2], +m[3]);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** tách nhật ký gop-y.md thành từng lần góp ý (cũ → mới) */
export function parse(md) {
  const out = [];
  const parts = String(md ?? '').replace(/\r\n/g, '\n').split(/^## Góp ý /m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf('\n');
    const stamp = (nl < 0 ? part : part.slice(0, nl)).trim();
    const body = nl < 0 ? '' : part.slice(nl + 1);
    const lines = body.split('\n');
    const ai = [], note = [];
    let attachments = [], inAi = false;
    for (const l of lines) {
      if (/^> ?AI:/.test(l)) { inAi = true; ai.push(l.replace(/^> ?AI:\s?/, '')); continue; }
      if (inAi && /^>/.test(l)) { ai.push(l.replace(/^> ?/, '')); continue; }
      if (inAi && !l.trim()) continue;
      inAi = false;
      const att = /^Đính kèm:\s*(.+)$/.exec(l);
      if (att) { attachments = att[1].split(',').map((x) => x.trim()).filter(Boolean); continue; }
      note.push(l);
    }
    out.push({ stamp, at: stampToIso(stamp), note: note.join('\n').trim(), attachments, ai: ai.length ? ai.join('\n').trim() : null });
  }
  return out;
}

const clip = (s, n) => String(s ?? '').replace(/\s+\n/g, '\n').trim().slice(0, n);
/** kiểm file kết quả AI ghi; sai dạng → null (khi đó chỉ còn câu trả lời nguyên văn) */
export function cleanResult(x) {
  if (!x || typeof x !== 'object' || !Array.isArray(x.items)) return null;
  const items = x.items.slice(0, MAX_ITEMS)
    .map((it) => ({
      ask: clip(it?.ask, 400), done: clip(it?.done, 800), status: STATUS.has(it?.status) ? it.status : 'done',
      // chỗ đã sửa cho ý này (đường dẫn của lệnh diff, tools/fix-scope.mjs); ngoài các chỗ này ứng dụng trả về như cũ
      paths: (Array.isArray(it?.paths) ? it.paths : []).map((x) => clip(x, 200)).filter(Boolean).slice(0, 60),
    }))
    .filter((it) => it.ask && it.done);
  if (!items.length) return null;
  return { items, confirm: clip(x.confirm, 800) || '' };
}

/** sau lần AI sửa: chuyển gop-y-ket-qua.json (nếu AI có ghi) vào gop-y.json theo giờ góp ý; trả kết quả đã kiểm hoặc null */
export function takeResult(slug, stamp) {
  const p = P(slug);
  const f = path.join(p.dir, RESULT_FILE);
  if (!exists(f)) return null;
  let r = null;
  try { r = cleanResult(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch { r = null; }
  fs.rmSync(f, { force: true });
  if (!r) return null;
  const store = readJSON(path.join(p.dir, STORE), { entries: {} });
  store.entries[stamp] = r;
  writeJSON(path.join(p.dir, STORE), store);
  return r;
}

/** ghi số chỗ AI tự đổi ngoài góp ý đã được trả lại (hiện cho TW biết) */
export function noteKept(slug, stamp, kept) {
  if (!kept?.length) return;
  const p = P(slug);
  const store = readJSON(path.join(p.dir, STORE), { entries: {} });
  if (!store.entries[stamp]) return; // chỉ trả lại khi AI có khai báo kết quả, nên mục này luôn có
  // gom theo nhóm (câu / thẻ / trường) cho dễ đếm: storyboard.lines[s3].hl[0].box[1] → storyboard.lines[s3]
  const groups = new Set(kept.map((x) => (/^(\w+\.(?:lines\[[^\]]+\]|cards\.[^.[(]+|[^.[(]+))/.exec(x) ?? [x])[1] ?? x));
  store.entries[stamp].kept = groups.size;
  writeJSON(path.join(p.dir, STORE), store);
}

/** xoá file kết quả còn sót (lần sửa trước bị dừng) để AI không đọc nhầm */
export function clearResult(slug) { fs.rmSync(path.join(P(slug).dir, RESULT_FILE), { force: true }); }

/** lịch sử góp ý cho giao diện: mới → cũ, kèm kết quả theo ý và bản dựng ra từ lần góp ý đó
 *  versions: danh sách bản (versions.list); running: phim đang có việc chạy */
export function history(slug, { versions = [], running = false } = {}) {
  const p = P(slug);
  const entries = parse(exists(p.notes) ? fs.readFileSync(p.notes, 'utf8') : '');
  const store = readJSON(path.join(p.dir, STORE), { entries: {} }).entries ?? {};
  const used = new Set();
  const list = entries.map((e, i) => {
    const r = store[e.stamp] ?? null;
    // bản dựng từ lần góp ý này: bản "fix/remask" cùng nội dung, dựng sau giờ góp ý (lấy bản sớm nhất chưa gán)
    const t = e.at ? Date.parse(e.at) : 0;
    const v = versions
      .filter((x) => (x.action === 'fix' || x.action === 'remask') && !used.has(x.id) && String(x.note ?? '').trim() === e.note.slice(0, 2000).trim() && (!t || Date.parse(x.at) >= t - 1000))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0] ?? null;
    if (v) used.add(v.id);
    const last = i === entries.length - 1;
    const state = e.ai ? (r?.items.some((x) => x.status !== 'done') ? 'partial' : 'done') : last && running ? 'running' : 'failed';
    return { id: e.stamp, stamp: e.stamp, at: e.at, note: e.note, attachments: e.attachments, ai: e.ai, items: r?.items?.map(({ paths: _p, ...it }) => it) ?? null, confirm: r?.confirm ?? '', kept: r?.kept ?? 0,
      version: v ? { id: v.id, n: v.n, current: !!v.current } : null, state };
  });
  const film = readJSON(p.film, {});
  // yêu cầu ghi khi tạo phim: lần "0" của lịch sử góp ý (cũ nhất)
  if (String(film.aiNote ?? '').trim()) list.unshift({ id: 'tao-phim', stamp: 'Khi tạo phim', at: film.createdAt ?? null, note: film.aiNote, attachments: [], ai: '', items: null, confirm: '', kept: 0, version: null, state: 'initial' });
  return list.reverse();
}
