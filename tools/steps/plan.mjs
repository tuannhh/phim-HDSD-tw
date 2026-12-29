// Bước 5 — AI lập kế hoạch hình (storyboard.json): mỗi câu lời đọc ↔ đoạn video nguồn, camera, highlight, thẻ chữ, vùng che.
// AI tự kiểm tra bằng CLI: `node tools/phim.mjs <mã> check` (kiểm schema + dựng thử timeline) và
// `node tools/phim.mjs <mã> stills s3 s7` (ảnh khung hình thật của phim) rồi sửa tới khi đạt.
// Cũng dùng cho "Sửa phim theo góp ý" (gop-y.md) — AI sửa storyboard/kịch bản theo yêu cầu của TW.
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, exists } from '../lib.mjs';
import { ROOT } from '../platform.mjs';
import { runClaude, skillPath } from '../ai.mjs';
import { dataDir } from '../config.mjs';
import * as assets from '../assets.mjs';
import { build, validate } from './timeline.mjs';
import { estimate } from './voice.mjs';
import { speakable } from './script.mjs';
import { maskOf, maskKey, maskRules, legacyKey, isLegacy, maskDefault, cleanMask } from '../mask.mjs';
import { resolveRel } from '../attachments.mjs';
import { kindOf, brandFor, isScenes } from '../kinds.mjs';
import * as adRules from '../ad-rules.mjs';

/** quy chuẩn AI theo loại phim: phim HDSD đọc skill/SKILL.md; phim tính năng mới đọc thêm skill/TINH-NANG.md (đè quy chuẩn HDSD) */
export function skillsFor(film) {
  const k = kindOf(film);
  const base = rel(skillPath());
  if (k.scenes) return `Đọc kỹ ${k.skill} trước (quy chuẩn ${k.role} + định dạng bảng phân cảnh + công cụ).`; // Sự kiện, PR: tools/creative/
  return k.skill === 'skill/SKILL.md'
    ? `Đọc kỹ ${base} trước (quy chuẩn TW + định dạng storyboard).`
    : `Đọc kỹ ${k.skill} trước (quy chuẩn ${k.role}: ĐÈ lên quy chuẩn HDSD), rồi ${base} (định dạng storyboard, công cụ, cách lập kế hoạch hình — phần nào ${k.skill} không nói khác thì theo ${base}).`;
}
import * as feedback from '../feedback.mjs';
import * as fixScope from '../fix-scope.mjs';

const rel = (f) => path.relative(ROOT, f).replaceAll('\\', '/');
const addDirs = () => (path.resolve(dataDir()).startsWith(path.resolve(ROOT)) ? [] : [dataDir()]);

/** kiểm tra storyboard + dựng thử timeline. Trả { ok, errors, warnings, summary } — dùng cho AI (CLI) và pipeline. */
export async function check(slug, { log = console.log } = {}) {
  if (isScenes(readJSON(P(slug).film))) return (await import('../creative/director.mjs')).check(slug, { log }); // Sự kiện, PR: bảng phân cảnh
  const p = P(slug);
  const film = readJSON(p.film);
  if (!exists(p.storyboard)) return { ok: false, errors: ['Chưa có storyboard.json.'], warnings: [] };
  let sb;
  try { sb = readJSON(p.storyboard); } catch (e) { return { ok: false, errors: [`storyboard.json không phải JSON hợp lệ: ${e.message}`], warnings: [] }; }
  const brand = await assets.ensure(log);
  const man = estimate(slug);
  const src = film.video;
  const errors = validate(sb, { voiceIds: new Set(man.lines.map((l) => l.id)), src, att: (r) => !!resolveRel(slug, r) });
  const warnings = [];
  const scriptIds = speakable(slug).map((l) => l.id);
  const sbIds = new Set((sb.lines ?? []).map((l) => l.id));
  const missing = scriptIds.filter((id) => !sbIds.has(id));
  if (missing.length) errors.push(`Các câu trong script.json chưa có trong storyboard: ${missing.join(', ')}.`);
  const order = (sb.lines ?? []).map((l) => l.id).filter((id) => scriptIds.includes(id));
  if (order.join() !== scriptIds.filter((id) => sbIds.has(id)).join()) warnings.push('Thứ tự câu trong storyboard khác script.json (phim sẽ theo thứ tự storyboard).');
  if (errors.length) return { ok: false, errors, warnings };
  let res;
  try { res = build(slug, { brand: brandFor(film, brand), src, manifest: man }); } catch (e) { return { ok: false, errors: e.errors ?? [e.message], warnings }; }
  for (const L of res.lines) {
    if (L.rate > 1.9) warnings.push(`${L.id}: video tua nhanh ${L.rate}× (đoạn nguồn ${L.src}s cho câu đọc ${L.vdur}s) — cân nhắc bớt đoạn thừa trong "segs" hoặc tách câu.`);
    if (L.src > 0 && L.end - L.start > L.vdur + 3 && L.rate === 1) warnings.push(`${L.id}: đoạn nguồn dài hơn lời đọc ${(L.end - L.start - L.vdur).toFixed(1)}s (khoảng lặng) — có thể cắt bớt segs.`);
  }
  // phim tính năng mới: vi phạm quy định quảng cáo thì ứng dụng TỪ CHỐI dựng phim (tools/ad-gate.mjs).
  // Chữ trên hình do AI đặt → LỖI, AI phải sửa. Lời đọc TW viết → cảnh báo (AI giữ nguyên câu chữ, ghi chú cho TW sửa).
  if (kindOf(film).id === 'tinh-nang') {
    const screen = adRules.scanLines(adRules.storyboardTexts(sb));
    for (const row of adRules.scanLines(speakable(slug))) warnings.push(`Từ ngữ quảng cáo — ${adRules.describe(row)} Phim sẽ bị từ chối dựng tới khi TW sửa câu này.`);
    if (res.total > 200) warnings.push(`Phim dài ${res.total.toFixed(0)} giây: quy tắc phim tính năng mới tối ưu 2–3 phút — cân nhắc rút gọn.`);
    if (screen.length) return { ok: false, errors: screen.map((row) => `Từ ngữ quảng cáo trên hình (bắt buộc sửa, nếu không phim bị từ chối dựng) — ${adRules.describe(row)}`), warnings };
  }
  return { ok: true, errors: [], warnings, estimated: man.lines.some((l) => l.est), total: +res.total.toFixed(1), lines: res.lines };
}

function context(slug) {
  const p = P(slug);
  const film = readJSON(p.film);
  return [
    `Phim: "${film.title}"${film.product ? ` — sản phẩm ${film.product}` : ''}. Mã phim: ${slug}. Loại phim: ${kindOf(film).label}${kindOf(film).intro ? '' : ' (KHÔNG có intro: phim vào thẳng câu s1, chỉ có outro)'}.`,
    `Video nguồn: ${film.video.width}×${film.video.height}, ${film.video.duration}s (đường dẫn: ${film.video.path}).`,
    `Phân tích video: ${rel(path.join(p.frames, 'index.md'))} (bảng sự kiện thay đổi + ảnh trích t_<giây>.jpg trong cùng thư mục).`,
    `Kịch bản: ${rel(p.script)} (lines[].id/text — KHÔNG đổi id).`,
    `Storyboard cần ghi: ${rel(p.storyboard)}.`,
    maskRules(maskOf(film)),
    feedback.aiNotePrompt(film),
    `Chỉ dùng dữ liệu của phim này (thư mục ${rel(p.dir)}). Thư mục của phim khác bị chặn: không tìm, không chép storyboard/toạ độ/vùng che từ phim khác — mọi toạ độ phải đọc từ chính video này bằng lệnh frame.`,
    `Công cụ (chạy bằng Bash, trong thư mục gốc ứng dụng):
- node tools/phim.mjs ${slug} frame <giây> [x,y,w,h]  → ảnh khung nguồn đúng độ phân giải (lưới 100px) để đọc toạ độ chính xác
- node tools/phim.mjs ${slug} check                   → kiểm tra storyboard + dựng thử timeline (độ dài lời đọc có thể là ước lượng)
- node tools/phim.mjs ${slug} stills s3 s7 [giây…]    → ảnh khung hình THẬT của phim ở giữa câu s3, s7 (hoặc giây phim) để tự soát`,
  ].filter(Boolean).join('\n');
}

export async function plan(slug, { log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  const prompt = [
    `Bạn là người dựng ${kindOf(film).role} phần mềm MISA. ${skillsFor(film)}`,
    context(slug),
    `Nhiệm vụ: lập ${rel(p.storyboard)} cho TẤT CẢ các câu trong kịch bản, theo đúng quy trình trong SKILL.md:
1) đọc index.md, xem ảnh trước/sau các sự kiện để biết mỗi câu ứng với đoạn nào của video;
2) đọc toạ độ chính xác bằng lệnh frame khi đặt camera/highlight/vùng che;
3) ghi storyboard.json; chạy check tới khi không còn lỗi;
4) chạy stills cho 4–8 câu tiêu biểu (câu có thẻ chữ, câu zoom sâu, câu có vùng che) và XEM ảnh: chữ không bị cắt, camera đúng chỗ, dữ liệu cá nhân đã che; sửa nếu sai.
Xong thì trả lời ngắn: tổng thời lượng phim + những điểm TW cần xác nhận (kịch bản khác màn hình, dữ liệu thật chưa che được…).`,
  ].join('\n\n');
  log('AI đang xem video và lập kế hoạch hình…');
  const r = await runClaude(prompt, 'plan', { log, signal, addDirs: addDirs(), film: slug });
  const c = await check(slug, { log: () => {} });
  if (!c.ok) throw new Error(`Kế hoạch hình còn lỗi:\n- ${c.errors.join('\n- ')}`);
  if (r.summary) writeJSON(path.join(p.dir, 'plan-notes.json'), { text: r.summary.slice(0, 4000), at: new Date().toISOString() });
  markMask(slug);
  return c;
}

// vùng che trong storyboard được AI đặt theo lựa chọn che nào (TW đổi lựa chọn sau đó → nhắc cho AI che lại)
const maskFile = (slug) => path.join(P(slug).dir, 'mask.json');
function markMask(slug) { writeJSON(maskFile(slug), { key: maskKey(maskOf(readJSON(P(slug).film))), v: 2, at: new Date().toISOString() }); }
/** true khi lựa chọn che trên form khác lựa chọn lúc AI đặt vùng che (phim cũ chưa ghi = lập theo mặc định "che mọi loại") */
export function maskStale(slug) {
  if (isScenes(readJSON(P(slug).film))) return false; // không có vùng che: màn hình do AI dựng lại, dữ liệu giả
  const p = P(slug);
  if (!exists(p.storyboard)) return false;
  const film = readJSON(p.film);
  const mk = readJSON(maskFile(slug), null);
  // mask.json ghi trước khi có loại che org/dataName/address (không có v: 2) → đổi dấu cũ sang cách hiểu mới; chưa ghi = mặc định lúc đó
  let used;
  if (mk?.v >= 2) used = mk.key;
  else if (mk) used = legacyKey(mk.key);
  else { // chưa ghi mask.json: lập theo mặc định của loại phim, tính theo bản lúc lưu film.json (phim cũ chưa có loại che mới)
    const m0 = film?.options?.mask;
    used = maskKey(!m0 || isLegacy(m0) ? cleanMask({ identity: maskDefault(film?.kind).identity }, film?.kind, { legacy: true }) : maskDefault(film?.kind));
  }
  return used !== maskKey(maskOf(film));
}
/** góp ý tự sinh khi TW đổi lựa chọn che */
export const REMASK_NOTE = 'TW đã đổi lựa chọn che thông tin. Rà lại TOÀN BỘ "blur" trong storyboard theo mục "Che thông tin" ở trên: bỏ vùng che của loại không còn chọn, thu vùng che email/số điện thoại/số tài khoản về đúng phần cần che, thêm vùng che còn thiếu cho loại mới chọn. Không sửa phần khác (lời, camera, highlight, thẻ chữ).';

/** lời nhắn cho AI về file TW gửi kèm góp ý (ảnh để xem/chèn vào phim, video tham khảo); bản quay thay thế do swap.mjs mô tả riêng */
export function attachNote(attachments) {
  const imgs = attachments.filter((a) => a.kind === 'image');
  const refs = attachments.filter((a) => a.kind === 'video' && !a.replace);
  if (!imgs.length && !refs.length) return '';
  const out = ['TW gửi kèm file:'];
  for (const a of imgs) out.push(`- Ảnh "${a.name}": ${rel(a.abs)} — mở ra xem (Read). Dùng trong phim bằng đường dẫn "${a.rel}".`);
  for (const a of refs) out.push(`- Video tham khảo "${a.name}": ${rel(a.abs)} (KHÔNG phải nguồn của phim; chỉ xem nếu góp ý nhắc tới).`);
  if (imgs.length) out.push(`Hiện ảnh trong phim (xem mục "Thẻ chữ" của ${rel(skillPath())}): thẻ "callout" thêm "image": "<đường dẫn att/…>" (ảnh tròn thay cho icon — hợp với avatar/mascot), hoặc thẻ "picture" { "type": "picture", "image": "att/…", "title"?, "subtitle"?, "pos"?: [trái, trên], "width"?: px } để đặt ảnh lên khung phim. Chỉ dùng ảnh khi góp ý yêu cầu; không tự trang trí.`);
  return out.join('\n');
}

/** sửa phim theo góp ý của TW (ghi thêm vào gop-y.md để giữ lịch sử).
 *  attachments: file TW gửi kèm (attachments.take); sourceNote: mô tả bản quay đã thay (steps/swap.mjs) */
/** sau khi AI sửa: trả về như cũ mọi chỗ AI đổi ngoài các đường dẫn đã khai báo (tools/fix-scope.mjs).
 *  AI không khai báo đường dẫn nào → không trả lại (tránh mất cả phần đã sửa đúng), chỉ ghi nhật ký.
 *  Trả lại xong mà kế hoạch hình lỗi (các chỗ phụ thuộc nhau) → giữ nguyên bản AI. */
export async function keepScope(slug, stamp, res, log) {
  try {
    const paths = (res?.items ?? []).flatMap((it) => it.paths ?? []);
    const changed = fixScope.diff(slug) ?? [];
    if (!changed.length) return;
    if (!paths.length) { log(`  ! AI chưa khai báo chỗ đã sửa (${changed.length} chỗ đổi) — chưa khoá được phạm vi lần này.`); return; }
    const aiVersion = fixScope.current(slug);
    const k = fixScope.enforce(slug, paths);
    if (!k.reverted.length) return;
    const c = await check(slug, { log: () => {} });
    if (!c.ok) { fixScope.restoreFiles(slug, aiVersion); log(`  ! Có ${k.reverted.length} chỗ AI đổi ngoài góp ý nhưng trả lại thì kế hoạch hình lỗi — giữ bản AI.`); return; }
    log(`Giữ nguyên ${k.reverted.length} chỗ AI tự đổi ngoài góp ý: ${k.reverted.slice(0, 8).join(', ')}${k.reverted.length > 8 ? '…' : ''}`);
    feedback.noteKept(slug, stamp, k.reverted);
  } finally { fixScope.clear(slug); }
}

export async function fix(slug, note, { log = console.log, signal, attachments = [], sourceNote = '' } = {}) {
  const p = P(slug);
  note = String(note ?? '').trim();
  if (!note) throw Object.assign(new Error('Nhập góp ý cần sửa.'), { status: 400 });
  const stamp = new Date().toLocaleString('vi-VN');
  const kem = attachments.map((a) => (a.replace ? `${a.name} (thay cho ${a.replace})` : a.name));
  feedback.clearResult(slug);
  fs.appendFileSync(p.notes, `\n## Góp ý ${stamp}\n\n${note}\n${kem.length ? `\nĐính kèm: ${kem.join(', ')}\n` : ''}`);
  const before = fs.existsSync(p.script) ? fs.readFileSync(p.script, 'utf8') : '';
  const film = readJSON(p.film);
  const prompt = [
    `Bạn là người dựng ${kindOf(film).role} phần mềm MISA. ${skillsFor(film)}`,
    context(slug),
    `Phim đã dựng xong một bản. TW góp ý (mục mới nhất ở cuối ${rel(p.notes)}):\n"""\n${note}\n"""`,
    sourceNote,
    attachNote(attachments),
    `PHẠM VI — chỉ đổi đúng chỗ TW yêu cầu, giữ nguyên mọi thứ khác, kể cả trong cùng thẻ/câu đang sửa (ví dụ góp ý màu viền thẻ thì chỉ đổi màu: giữ kiểu thẻ, ảnh, tiêu đề, các bước, dòng mô tả). Không tự viết lại, đổi kiểu, rút gọn hay bỏ nội dung TW không nhắc. Kết quả các lần góp ý trước đang có trong phim là TW đã duyệt: giữ nguyên, trừ khi lần này TW yêu cầu sửa lại đúng chỗ đó.
Sửa đúng phần được góp ý:
- sửa hình (camera, highlight, thẻ chữ, vùng che, đoạn video) → sửa ${rel(p.storyboard)};
- sửa lời → sửa "text" trong ${rel(p.script)} (giữ id; câu mới đặt id mới không trùng, thêm vào storyboard);
- cách đọc sai → thêm vào "pronounce" của ${rel(p.film)} (dạng {"Từ":"cách đọc"}), KHÔNG sửa text;
- đổi vị trí/kiểu nhãn bước, trường hợp (chip/case) → "stepLabel" trong ${rel(p.storyboard)} (xem SKILL), áp cho cả phim.
CHỈ sửa file trong thư mục phim. KHÔNG sửa mã ứng dụng (remotion/, tools/, web/…): ứng dụng cấm ghi, và sửa ở đó thì phim dựng ra không theo. Góp ý nào storyboard/script/film.json không làm được → nói rõ trong câu trả lời.
Chạy check tới khi hết lỗi; chạy stills các câu đã sửa và xem lại.
Trước khi ghi kết quả, chạy "node tools/phim.mjs ${slug} diff": lệnh in mọi chỗ đã đổi so với lúc bắt đầu lần sửa này. Chỗ nào không thuộc góp ý thì hoàn lại như cũ.
Xong thì ghi ${rel(path.join(p.dir, feedback.RESULT_FILE))} (JSON) để TW tra lại từng ý:
{"items": [{"ask": "một ý TW góp (ngắn, giữ mốc giây/tên câu nếu có)", "done": "đã sửa gì trong phim, 1–2 câu", "status": "done | partial | not", "paths": ["đường dẫn đã sửa cho ý này, chép từ lệnh diff"]}], "confirm": "điều cần TW xác nhận, bỏ trống nếu không có"}
Mỗi ý TW nêu (thường là một gạch đầu dòng hoặc một mốc giây) là một item, đúng thứ tự TW viết. "paths": đúng các đường dẫn lệnh diff in ra cho chỗ đã sửa vì ý này (được ghi đường dẫn cha để gồm cả nhóm, ví dụ "storyboard.cards.overview.tone", "storyboard.lines[s12].cam", "script.lines[s3].text"). Ứng dụng tự trả về như cũ mọi thay đổi không nằm trong "paths" của ý nào. "partial" = mới làm được một phần, "not" = chưa làm được (nói lý do trong "done").
Câu trả lời cuối và file này viết cho TW đọc: tiếng Việt, ngắn, nói về phim (vị trí, màu, chữ, câu, giây); không nhắc tên file, lệnh hay mã.`,
  ].filter(Boolean).join('\n\n');
  log('AI đang sửa phim theo góp ý…');
  fixScope.begin(slug); // chụp trạng thái: chỗ AI đổi mà không khai báo sẽ được trả lại
  let r;
  try { r = await runClaude(prompt, 'fix', { log, signal, addDirs: addDirs(), film: slug }); }
  catch (e) { fixScope.clear(slug); throw e; }
  const res = feedback.takeResult(slug, stamp); // kết quả theo từng ý (nếu AI ghi) → gop-y.json
  await keepScope(slug, stamp, res, log);
  const c = await check(slug, { log: () => {} });
  if (!c.ok) throw new Error(`Sau khi sửa, kế hoạch hình còn lỗi:\n- ${c.errors.join('\n- ')}`);
  markMask(slug); // lần sửa nào AI cũng được dặn lựa chọn che hiện tại
  fs.appendFileSync(p.notes, `\n> AI: ${String(r.summary ?? '').trim().replace(/\n/g, '\n> ')}\n`);
  return { scriptChanged: before !== (fs.existsSync(p.script) ? fs.readFileSync(p.script, 'utf8') : ''), summary: r.summary };
}
