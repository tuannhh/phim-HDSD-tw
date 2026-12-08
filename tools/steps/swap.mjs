// Bước "thay bản quay màn hình" (1.3.0): TW gửi góp ý kèm video quay lại để THAY CHO một (vài) file quay cũ.
//   1. ghi film.replace { <tên file cũ>: <file mới> } → ingest ghép lại video nguồn với bản mới, analyze phân tích lại
//   2. mọi mốc thời gian nguồn trong storyboard nằm SAU đoạn bị thay được dời theo độ dài mới (máy làm, không cần AI);
//      mốc nằm TRONG đoạn bị thay giữ vị trí tương đối (kẹp trong độ dài mới) — AI phải xem lại các câu này
//   3. trả đoạn mô tả để đưa vào lời nhắn cho AI (câu nào dùng đoạn đã thay, đoạn cũ/mới ở giây nào)
import path from 'node:path';
import fs from 'node:fs';
import { P, readJSON, writeJSON, exists } from '../lib.mjs';
import { recordings } from '../attachments.mjs';
import { ingest } from './ingest.mjs';
import { analyze } from './analyze.mjs';

const r2 = (x) => Math.round(x * 100) / 100;

/** hàm đổi giây nguồn cũ → mới, theo danh sách đoạn trước/sau khi thay (cùng thứ tự, cùng tên) */
export function mapper(before, after, swapped) {
  const by = new Map(after.map((x) => [x.name, x]));
  const segs = before.map((b) => ({ b, a: by.get(b.name), swapped: swapped.has(b.name) }));
  const last = segs.at(-1);
  return (t) => {
    if (!Number.isFinite(t)) return t;
    for (const s of segs) {
      if (!s.a || t < s.b.start - 1e-6 || t > s.b.end + 1e-6) continue;
      const off = t - s.b.start;
      return r2(s.a.start + (s.swapped ? Math.min(off, s.a.end - s.a.start) : off));
    }
    // ngoài video (ví dụ vùng che "t": [0, 9999]) → dời theo phần chênh ở cuối
    return t > (last?.b.end ?? 0) && last?.a ? r2(t + (last.a.end - last.b.end)) : t;
  };
}

/** dời mọi mốc giây nguồn trong storyboard theo hàm m; trả danh sách id câu có đoạn nằm trong phần đã thay */
export function shiftStoryboard(sb, m, inSwapped) {
  const pair = (x) => (Array.isArray(x) && x.length === 2 ? [m(x[0]), m(x[1])] : x);
  const touched = [];
  for (const L of sb.lines ?? []) {
    const hit = (L.segs ?? []).some((s) => inSwapped(s[0]) || inSwapped(s[1]) || inSwapped((s[0] + s[1]) / 2)) || (Number.isFinite(L.hold) && inSwapped(L.hold));
    if (hit) touched.push(L.id);
    if (Array.isArray(L.segs)) L.segs = L.segs.map(pair);
    if (Number.isFinite(L.hold)) L.hold = m(L.hold);
    for (const k of L.cam ?? []) if ('src' in k) k.src = m(k.src);
    for (const h of L.hl ?? []) if (Array.isArray(h.src)) h.src = pair(h.src);
  }
  for (const b of sb.blur ?? []) if (Array.isArray(b.t)) b.t = pair(b.t);
  for (const s of sb.sfx_src ?? []) if (Number.isFinite(s.src)) s.src = m(s.src);
  if (Array.isArray(sb.typing_src)) sb.typing_src = sb.typing_src.map(pair);
  return touched;
}

/** swaps: [{ replace: <tên file cũ>, abs: <file mới> }]. Trả đoạn nhắn cho AI. */
export async function swapRecordings(slug, swaps, { log = console.log, signal } = {}) {
  const p = P(slug);
  const f0 = readJSON(p.film);
  const before = recordings(f0);
  const prevReplace = f0.replace ?? {};
  writeJSON(p.film, { ...f0, replace: { ...prevReplace, ...Object.fromEntries(swaps.map((s) => [s.replace, s.abs])) } });
  try {
    await ingest(slug, { log, signal });
  } catch (e) { // bản quay mới hỏng/không đọc được → trả lại như cũ để phim vẫn dựng được
    writeJSON(p.film, { ...readJSON(p.film), replace: prevReplace, video: f0.video });
    throw e;
  }
  await analyze(slug, { log, signal });
  const after = recordings(readJSON(p.film));
  const swapped = new Set(swaps.map((s) => s.replace));
  const old = new Map(before.map((x) => [x.name, x]));
  const inSwapped = (t) => [...swapped].some((n) => old.get(n) && t >= old.get(n).start - 1e-6 && t <= old.get(n).end + 1e-6);
  let touched = [];
  if (exists(p.storyboard)) {
    const sb = readJSON(p.storyboard);
    fs.copyFileSync(p.storyboard, path.join(p.dir, 'storyboard.truoc-khi-thay.json'));
    touched = shiftStoryboard(sb, mapper(before, after, swapped), inSwapped);
    writeJSON(p.storyboard, sb);
  }
  const lines = after.filter((x) => swapped.has(x.name)).map((a) => {
    const b = old.get(a.name);
    return `- "${a.name}": đoạn nguồn cũ ${b.start}–${b.end}s (${r2(b.end - b.start)}s) → bản quay mới ${a.start}–${a.end}s (${r2(a.end - a.start)}s).`;
  });
  log(`Đã thay ${swaps.length} bản quay; ${touched.length ? `các câu dùng đoạn đã thay: ${touched.join(', ')}` : 'không câu nào dùng đoạn đã thay'}.`);
  return [
    'TW gửi BẢN QUAY MÀN HÌNH MỚI thay cho bản cũ. Ứng dụng đã ghép lại video nguồn và phân tích lại (frames/index.md và ảnh t_<giây>.jpg là của video MỚI):',
    ...lines,
    'Mốc giây nguồn của các câu NẰM SAU đoạn đã thay đã được dời tự động cho khớp video mới (không cần sửa).',
    touched.length
      ? `Các câu dùng đoạn đã thay: ${touched.join(', ')}. Mốc của các câu này chỉ được kẹp tạm theo độ dài mới — thao tác trong bản quay mới có thể ở giây khác: xem lại bảng sự kiện/ảnh của đoạn mới, đặt lại "segs", "cam", "hl", vùng che "blur", "sfx_src", "typing_src" của các câu này cho đúng bản quay mới.`
      : 'Không câu nào đang dùng đoạn đã thay; kiểm tra xem góp ý có muốn đưa đoạn mới vào câu nào không.',
  ].join('\n');
}
