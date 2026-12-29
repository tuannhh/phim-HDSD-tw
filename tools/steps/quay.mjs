// Bước 0 (nhánh Beta) — AI QUAY MÀN HÌNH: phim có nguồn "Quay tự động" (film.sourceMode = 'auto') không cần TW quay.
//   TW đăng nhập phần mềm một lần trong Chrome quay riêng của ứng dụng (nút "Mở Chrome quay để đăng nhập" trên form),
//   đưa kịch bản + link trang bắt đầu (film.appUrl). Ứng dụng:
//   1) AI (Claude Code, vai trò "quay") đọc lời đọc (script.json), DÒ ĐƯỜNG trên phần mềm từng bước bằng
//      `node tools/phim.mjs <mã> quay …` (tools/quay/do-duong.mjs) rồi ghi kịch bản thao tác source/quay/kich-ban-thao-tac.json
//      — mỗi bước ghi "line" = câu lời đọc nó minh hoạ;
//   2) máy PHÁT LẠI kịch bản trong cửa sổ Chrome mới và quay (tools/quay/quay.mjs record) → source/quay/video.mp4
//      + nhật ký thao tác có mốc giây (thao-tac.json);
//   3) các bước cũ chạy tiếp: nhận nguồn (lấy video vừa quay) → phân tích (kèm nhật ký thao tác) → giọng ‖ kế hoạch hình → render.
// An toàn: không bấm nút gửi/xác nhận, không xoá dữ liệu, không nhập mật khẩu — gặp thì dừng, báo TW.
import fs from 'node:fs';
import { hidden } from '../desktop.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { P, readJSON, writeJSON, exists } from '../lib.mjs';
import { ROOT } from '../platform.mjs';
import { dataDir } from '../config.mjs';
import { runClaude, skillPath } from '../ai.mjs';
import { kindOf } from '../kinds.mjs';
import { sourcesOf, autoSource, isMixed } from '../sources.mjs';
import { skillsFor } from './plan.mjs';
import { launch, showWindow } from '../quay/chrome.mjs';
import { record } from '../quay/quay.mjs';
import { lane } from '../jobs.mjs';
import { aiNotePrompt } from '../feedback.mjs';
import { cli as doDuong, closeExplore, validateActions, waitLogin } from '../quay/do-duong.mjs';

export const isAuto = (film) => film?.sourceMode === 'auto';
/** hồ sơ Chrome quay (giữ cookie đăng nhập phần mềm của TW) — trong thư mục dữ liệu, KHÔNG trong repo */
export const profileDir = () => process.env.PHIM_QUAY_PROFILE || path.join(dataDir(), 'chrome-quay');

export function paths(slug) {
  const dir = path.join(P(slug).source, 'quay');
  return { dir, actions: path.join(dir, 'kich-ban-thao-tac.json'), video: path.join(dir, 'video.mp4'), log: path.join(dir, 'thao-tac.json'), state: path.join(dir, 'quay.json'),
    oldActions: path.join(dir, 'kich-ban-thao-tac.cu.json'), note: path.join(dir, 'gop-y-quay.txt') };
}

// Tốc độ thao tác khi dựng (TW chọn sau khi xem bản quay): video quay được tua nhanh/chậm đều cả bài trước khi dựng
// (steps/ingest.mjs), mốc giây trong nhật ký thao tác chia theo cùng hệ số. Không quay lại, không tốn token.
export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const speedOf = (film) => (SPEEDS.includes(+film?.quaySpeed) ? +film.quaySpeed : 1);

/** bản quay mới chưa được TW duyệt? (mỗi lần quay lại phải duyệt lại — TW góp ý 09/12: "demo mẫu thực hiện không đúng") */
export function needsReview(slug) {
  const q = paths(slug);
  const st = readJSON(q.state, {});
  return exists(q.video) && !st.error && !!st.at && st.approvedAt !== st.at;
}

/** TW duyệt bản quay (kèm tốc độ thao tác). Trả { replan }: đã có kế hoạch hình theo bản quay/tốc độ khác → AI lập lại. */
export function approve(slug, { speed } = {}) {
  const q = paths(slug);
  const st = readJSON(q.state, {});
  if (!exists(q.video) || !st.at) throw bad('Chưa có bản quay để duyệt.', 'Bấm "Dựng phim" để AI quay màn hình trước.');
  const film = readJSON(P(slug).film);
  const sp = speed == null ? speedOf(film) : +speed;
  if (!SPEEDS.includes(sp)) throw bad(`Tốc độ thao tác chỉ chọn trong ${SPEEDS.join(', ')}.`);
  const plannedFor = st.plannedFor ?? null; // bản quay + tốc độ mà kế hoạch hình hiện có dựa vào
  const key = `${st.at}|${sp}`;
  film.quaySpeed = sp;
  writeJSON(P(slug).film, film);
  writeJSON(q.state, { ...st, approvedAt: st.at, approvedSpeed: sp, plannedFor: key });
  return { replan: exists(P(slug).storyboard) && plannedFor !== key, speed: sp };
}

/** TW thấy bản quay sai: giữ kịch bản thao tác cũ làm tham khảo + góp ý → lần dựng sau AI dò đường lại theo góp ý */
export function redo(slug, note = '') {
  const q = paths(slug);
  fs.mkdirSync(q.dir, { recursive: true });
  if (exists(q.actions)) fs.renameSync(q.actions, q.oldActions);
  const text = String(note ?? '').trim().slice(0, 4000);
  if (text) fs.writeFileSync(q.note, `${text}\n`); else fs.rmSync(q.note, { force: true });
  const st = readJSON(q.state, {});
  writeJSON(q.state, { ...st, stamp: null, at: null, approvedAt: null });
  fs.rmSync(q.video, { force: true });
  return { redo: true };
}

/** chờ TW đăng nhập phần mềm trong Chrome quay tối đa bao lâu (PHIM_QUAY_LOGIN_MIN ghi đè, phút) */
const LOGIN_WAIT_MS = (+process.env.PHIM_QUAY_LOGIN_MIN > 0 ? +process.env.PHIM_QUAY_LOGIN_MIN : 15) * 60e3;
const rel = (f) => path.relative(ROOT, f).replaceAll('\\', '/');
const bad = (msg, hint) => Object.assign(new Error(msg), { status: 400, hint });
const lineIds = (slug) => new Set((readJSON(P(slug).script, {}).lines ?? []).map((l) => l.id));
const hash = (f) => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 16);

/** mở Chrome quay tại trang phần mềm để TW đăng nhập (cửa sổ thật trên máy chạy ứng dụng) */
export async function openLogin(url) {
  const at = /^https?:\/\//i.test(url ?? '') ? url : 'about:blank';
  const r = await launch({ profile: profileDir(), url: at });
  if (r.unseen) throw bad(r.unseen, 'Cửa sổ Chrome quay chưa hiện được trên màn hình.');
  if (r.reused || hidden()) await showWindow(r.port, at); // Chrome đang chạy sẵn, hoặc mở từ phiên ẩn nên có thể nằm sau cửa sổ khác
  return { opened: true, reused: !!r.reused };
}

/** lệnh dò đường cho AI: node tools/phim.mjs <mã> quay <lệnh> … */
export function cli(slug, sub, args) {
  const film = readJSON(P(slug).film);
  const q = paths(slug);
  fs.mkdirSync(q.dir, { recursive: true });
  return doDuong(sub, args, { profile: profileDir(), dir: q.dir, url: film.appUrl, actionsFile: q.actions, lineIds: lineIds(slug) });
}

function explorePrompt(slug, film, q, scenePart = '') {
  const cmd = `node tools/phim.mjs ${slug} quay`;
  const k = kindOf(film);
  const redoNote = exists(q.note) ? fs.readFileSync(q.note, 'utf8').trim() : '';
  // phim ghép nhiều nguồn: AI chỉ quay phần TW giao, các phần khác đã có video
  const list = sourcesOf(film);
  const mixed = scenePart ? `## Bạn chỉ quay các cảnh MÀN HÌNH PHẦN MỀM của phim
Các cảnh khác do bước khác làm. Quay liền một mạch theo thứ tự, mỗi bước ghi "line" = mã cảnh (c1, c2…):
${scenePart}${autoSource(film)?.part ? `\nTW dặn thêm: ${autoSource(film).part}` : ''}
Dữ liệu nhập phải khớp câu chuyện trong lời đọc; dùng tên người, công ty giả.` : isMixed(film) ? `## Phim này ghép NHIỀU nguồn — bạn chỉ quay MỘT PHẦN
Đoạn bạn quay đứng thứ ${list.findIndex((s) => s.type === 'auto') + 1} trong ${list.length} nguồn; các đoạn còn lại TW đã có video sẵn, KHÔNG thao tác lại.
Phần bạn phải quay (TW ghi):
${autoSource(film).part || '(TW chưa ghi: quay những câu cần thao tác trên phần mềm, nêu rõ trong "notes" câu nào bạn bỏ)'}
Chỉ ghi bước và "line" cho các câu thuộc phần này. Phần mềm ở trang bắt đầu có thể cần vài bước đi tới đúng màn hình: cứ ghi, không gắn "line".` : '';
  return [
    `Bạn là người quay màn hình cho ${k.role} phần mềm MISA (đội Technical Writer). ${skillsFor(film)} Chỉ cần mục lời thoại và hình để hiểu phim cần minh hoạ gì.`,
    `Phim: "${film.title}"${film.product ? ` — sản phẩm ${film.product}` : ''}. Lời đọc đã chốt: ${rel(P(slug).script)} (mỗi câu có id s1, s2…). Kịch bản gốc của TW (nếu có): thư mục ${rel(path.join(P(slug).source, 'kich-ban'))}.`,
    aiNotePrompt(film),
    mixed,
    `Phần mềm đang mở sẵn trong một cửa sổ Chrome đã đăng nhập (trang bắt đầu: ${film.appUrl}). Nhiệm vụ: THAO TÁC THỬ trên phần mềm đúng những gì lời đọc mô tả, rồi ghi KỊCH BẢN THAO TÁC để máy quay lại sạch sẽ.`,
    `## Công cụ (chỉ dùng các lệnh này; mỗi lệnh in kết quả + trang/ô đang nhận phím sau thao tác)
- \`${cmd} xem [lọc]\` — danh sách nút/ô đang hiện (chữ, placeholder, nhãn, testid, toạ độ). Luôn "xem" trước khi bấm.
- \`${cmd} bam text="Soạn thư"\` — bấm. Bấm vào ô soạn thảo nhiều dòng (nội dung thư…) thì con trỏ gõ tự về ĐẦU ô (trước chữ ký có sẵn); muốn gõ ở cuối ô thêm caret=end, giữ nguyên chỗ bấm thì caret=keep. Cách tìm: text="chữ đúng cả nhãn" | contains="một phần chữ" | placeholder="…" | label="aria-label/title" | css="[data-testid=x]"; thêm nth=1 nếu nhiều phần tử khớp (0 = cái đầu).
- \`${cmd} re …\` rê chuột · \`${cmd} go "chữ"\` gõ vào ô vừa bấm · \`${cmd} phim Enter [số lần]\` nhấn phím (Tab, Escape, ctrl+a, Backspace…)
- \`${cmd} thay contains="thành công"\` chờ phần tử xuất hiện · \`${cmd} doc css=".mce-content-body"\` đọc chữ trong phần tử
- \`${cmd} chup [tên]\` chụp cửa sổ → đường dẫn ảnh, mở bằng Read để NHÌN màn hình · \`${cmd} dau\` về trang bắt đầu
- \`${cmd} kiem\` kiểm file kịch bản thao tác bạn ghi.`,
    `## Quy tắc AN TOÀN (bắt buộc)
- TUYỆT ĐỐI không bấm nút gửi/xác nhận cuối cùng (Gửi, Xác nhận, Đồng ý, Submit…), không xoá dữ liệu có sẵn, không đổi thiết lập tài khoản. Phim cần minh hoạ bước gửi thì dừng TRƯỚC nút đó và "hover" để chỉ vào nút.
- Không nhập mật khẩu. Gặp trang đăng nhập/hết phiên → dừng ngay, trả lời "CHƯA ĐĂNG NHẬP".
- Tìm nút bằng chữ hiển thị. Không thấy thì "xem"/"chup" lại; vẫn không có thì KHÔNG đoán — ghi lý do vào "notes" và bỏ thao tác đó.
- Bấm mở ô chọn/danh sách: các mục vừa sổ ra nằm ở phần "Mới hiện ra". Trước khi kết luận phần mềm KHÔNG có nút hay mục nào, phải "chup" rồi Read ảnh để nhìn tận mắt.
- Dữ liệu nhập thử (tên, email, nội dung) lấy theo kịch bản TW; kịch bản không ghi thì dùng dữ liệu mẫu rõ là thử ("Khách hàng mẫu", email kiểu test@…). Phim không được lưu dữ liệu thật của khách hàng.
- Dò xong thì đưa phần mềm về trạng thái ban đầu nếu làm được mà không cần xoá (vd. đóng hộp thoại, bỏ nháp chưa lưu).`,
    `## Kịch bản thao tác — ghi vào ${rel(q.actions)} (JSON):
{"name":"${film.title}","url":"<trang bắt đầu>","ready":{"contains":"<chữ cố định chỉ có khi đã đăng nhập, vd. tên mục trên thanh bên — không dùng lời chào, tên người, số liệu>"},"pause":1.6,"steps":[
 {"do":"click","target":{"text":"Soạn thư"},"line":"s2","note":"mở màn hình soạn thư"},
 {"do":"click","target":{"placeholder":"Nhập tiêu đề"},"line":"s3"},
 {"do":"type","text":"Thông báo lịch nghỉ","line":"s3"},
 {"do":"key","key":"Enter"}, {"do":"hover","target":{"text":"Gửi"},"line":"s6"}, {"do":"wait","s":1.5}]}
- "do": click | hover | expect (chờ phần tử) | type | key (thêm "repeat") | wait ("s" giây) | goto ("url"). Thêm "pause" (giây) để dừng lâu hơn sau bước cần người xem nhìn kỹ.
- Kịch bản bắt đầu từ trang "url" như lúc mới mở (máy mở cửa sổ mới rồi chạy lại TỪ ĐẦU): đủ mọi bước, theo đúng thứ tự lời đọc. Câu chào/giới thiệu không cần thao tác.
- Mỗi bước minh hoạ một câu thì ghi "line" = id câu đó (bước đầu tiên của câu nào thì nhất thiết có "line").
- Gõ xong vào ô nhiều dòng thì "doc" ô đó (hoặc "chup") để chắc chữ nằm ĐÚNG chỗ (vd. lời chào phải ở đầu nội dung thư, KHÔNG dính sau chữ ký). Sai chỗ thì sửa: bước click ghi "caret": "start" | "end" | "keep".
- Chỉ ghi thao tác ĐÃ CHẠY THỬ thành công; target dùng đúng cách tìm đã chạy được. Không có "confirm".
- Ghi xong chạy \`${cmd} kiem\` tới khi ĐẠT. Chỗ lời đọc nói mà phần mềm không có/không làm được: ghi vào "notes" (mảng chữ) trong file.`,
    ...(exists(q.oldActions) ? [`## Lần quay trước TW thấy CHƯA ĐÚNG — làm lại
Kịch bản thao tác lần trước: ${rel(q.oldActions)} (tham khảo: giữ phần đúng, sửa phần sai — vẫn phải chạy thử lại từng bước).
${redoNote ? `TW góp ý:\n${redoNote}` : 'TW không ghi góp ý cụ thể: xem lại từng bước so với lời đọc (đúng ô, đúng chỗ gõ, đúng thứ tự, đủ thao tác).'}`] : []),
    `Trả lời cuối: một đoạn ngắn — số bước, câu nào không minh hoạ được và vì sao.`,
  ].filter(Boolean).join('\n\n');
}

/** AI dò đường + ghi kịch bản thao tác (nếu chưa có), rồi quay. Video đã quay đúng kịch bản hiện tại thì dùng lại. */
// part: phim Sự kiện, PR — các cảnh "Màn hình phần mềm" trong bảng phân cảnh cần quay (tools/creative/director.mjs quayPart)
export async function quay(slug, { log = console.log, signal, step = () => {}, part: scenePart = '' } = {}) {
  const film = readJSON(P(slug).film);
  if (!/^https?:\/\//i.test(film.appUrl ?? '')) throw bad('Phim quay tự động cần link phần mềm (trang bắt đầu quay).', 'Nhập "Link phần mềm" ở mục Nguồn phim.');
  if (!exists(P(slug).script)) throw new Error('Chưa có lời đọc (script.json) — bước viết kịch bản phải chạy trước.');
  const q = paths(slug);
  fs.mkdirSync(q.dir, { recursive: true });
  // TW đổi "AI quay phần nào" sau khi đã quay → dò lại theo phần mới (kịch bản thao tác cũ để tham khảo)
  const part = scenePart || (isMixed(film) ? autoSource(film).part : '');
  const before = readJSON(q.state, {});
  if (exists(q.actions) && before.at && (before.part ?? '') !== part) { log('Phần AI quay đã đổi: dò đường lại.'); redo(slug, ''); }
  if (!exists(q.actions)) {
    const stateFile = path.join(q.dir, 'cua-so-do-duong.json');
    const login = await waitLogin({ profile: profileDir(), stateFile, url: film.appUrl, log, signal, timeoutMs: LOGIN_WAIT_MS,
      onWait: () => step('Chờ TW đăng nhập phần mềm trong Chrome quay') });
    if (login.timeout) throw bad(`Chờ ${Math.round(LOGIN_WAIT_MS / 60e3)} phút chưa thấy đăng nhập phần mềm trong Chrome quay.`, 'Bấm "Mở Chrome quay để đăng nhập" trên form phim, đăng nhập phần mềm, rồi bấm Dựng phim lại.');
    if (login.waited) log('✓ Đã đăng nhập phần mềm.');
    step('AI dò đường trên phần mềm');
    log('AI thao tác thử trên phần mềm (cửa sổ Chrome quay) để viết kịch bản thao tác…');
    const r = await runClaude(explorePrompt(slug, film, q, scenePart), 'quay', { log, signal, film: slug, addDirs: path.resolve(dataDir()).startsWith(path.resolve(ROOT)) ? [] : [dataDir()] });
    await closeExplore({ profile: profileDir(), stateFile });
    if (/CHƯA ĐĂNG NHẬP/i.test(r.summary ?? '') && !exists(q.actions)) throw bad('Phần mềm trong Chrome quay chưa đăng nhập (hoặc đã hết phiên).', 'Bấm "Mở Chrome quay để đăng nhập" trên form phim, đăng nhập phần mềm, rồi bấm Dựng phim lại.');
    if (!exists(q.actions)) throw new Error('AI chưa ghi được kịch bản thao tác. Xem nhật ký rồi chạy lại.');
  }
  let sc;
  try { sc = JSON.parse(fs.readFileSync(q.actions, 'utf8')); } catch (e) { throw new Error(`Kịch bản thao tác hỏng (${e.message}). Xoá file ${rel(q.actions)} để AI dò lại.`); }
  const errs = validateActions(sc, { lineIds: lineIds(slug) });
  if (errs.length) throw bad(`Kịch bản thao tác chưa hợp lệ: ${errs.slice(0, 5).join(' ')}`, `Sửa hoặc xoá ${rel(q.actions)} rồi dựng lại.`);
  for (const n of sc.notes ?? []) log(`  ! ${n}`);
  const stamp = hash(q.actions);
  const st = readJSON(q.state, {});
  if (st.stamp === stamp && exists(q.video) && !st.error) { log('Quay màn hình: dùng lại bản quay trước (kịch bản thao tác không đổi).'); return { video: q.video, reused: true }; }
  step('Quay màn hình');
  log(`Quay ${sc.steps.length} bước trong cửa sổ Chrome mới…`);
  fs.rmSync(q.video, { force: true });
  // quay LẦN LƯỢT giữa các phim: cửa sổ Chrome đang quay phải ở trên cùng để trình duyệt vẽ đủ khung hình
  const res = await lane('quay', () => record(sc, { profile: profileDir(), out: q.dir, newWindow: true, log, signal }), { signal });
  writeJSON(q.state, { stamp, part, at: new Date().toISOString(), duration: res.duration, steps: res.steps.length, error: res.error?.message ?? null, plannedFor: st.plannedFor ?? null });
  if (res.error) {
    const hint = res.error.blocked ? 'Kịch bản thao tác có bước gửi/xác nhận — bỏ bước đó.' : /đăng nhập|sẵn sàng/i.test(res.error.message) ? 'Bấm "Mở Chrome quay để đăng nhập" trên form phim, đăng nhập lại phần mềm rồi dựng lại.' : `Ảnh màn hình lúc dừng nằm trong ${rel(q.dir)}. Xoá ${path.basename(q.actions)} để AI dò lại từ đầu.`;
    throw bad(`Quay màn hình dừng: ${res.error.message}`, hint);
  }
  log(`✓ Đã quay ${res.duration}s (${res.steps.length} bước).`);
  fs.rmSync(q.oldActions, { force: true });
  fs.rmSync(q.note, { force: true });
  return { video: q.video };
}

/** nhật ký thao tác (mốc giây video) cho AI lập kế hoạch hình — thêm vào frames/index.md */
export function actionLogMd(slug) {
  const q = paths(slug);
  const r = readJSON(q.log, null);
  if (!r?.steps?.length) return '';
  const film = readJSON(P(slug).film, {});
  const sp = speedOf(film);
  // phim ghép nhiều nguồn: đoạn AI quay bắt đầu ở giây autoStart, hình đã thu/căn vào khung chung
  const start = film.video?.autoStart ?? 0;
  const fit = film.video?.autoBox ?? { scale: 1, x: 0, y: 0 };
  const at = (t) => (t == null || t === '' ? '' : +(t / sp + start).toFixed(2));
  const px = (v, off) => Math.round(v * fit.scale + off);
  const box = (t) => (t ? `"${String(t.label ?? '').slice(0, 40)}" [${px(t.x - (t.w >> 1), fit.x)},${px(t.y - (t.h >> 1), fit.y)},${px(t.x + (t.w >> 1), fit.x)},${px(t.y + (t.h >> 1), fit.y)}]` : '');
  return [
    '## Nhật ký thao tác khi quay (máy tự quay — mốc giây đúng theo video nguồn)',
    '',
    ...(film.video?.parts ? [`Video nguồn ghép nhiều đoạn: nhật ký này CHỈ của đoạn AI quay (bắt đầu từ giây ${start}); các đoạn khác là video TW quay sẵn, xem khung hình để đối chiếu.`, ''] : []),
    ...(sp !== 1 ? [`Video nguồn đã được ${sp > 1 ? 'tua nhanh' : 'làm chậm'} ×${sp} theo lựa chọn của TW — mốc giây dưới đây đã tính theo video sau khi đổi tốc độ.`, ''] : []),
    'Con trỏ chuột và vòng bấm có sẵn trong video. "câu" = câu lời đọc mà bước đó minh hoạ (AI quay đã ghép): dùng để đặt đoạn nguồn cho từng câu; vùng [x0,y0,x1,y1] là toạ độ NGUỒN của phần tử được bấm/gõ — dùng cho camera/highlight.',
    '',
    '| # | giây | đến | thao tác | phần tử | câu | ghi chú |',
    '|---|---|---|---|---|---|---|',
    ...r.steps.map((s) => `| ${s.i} | ${at(s.t)} | ${at(s.tEnd)} | ${s.do}${s.text ? ` "${String(s.text).replace(/\n/g, '⏎').slice(0, 40)}"` : ''}${s.key ? ` ${s.key}` : ''} | ${box(s.target)} | ${s.line ?? ''} | ${String(s.note ?? '').replace(/\|/g, '/')} |`),
  ].join('\n');
}

/** trạng thái quay tự động cho trang phim: đã có kịch bản thao tác chưa, bản quay, lỗi lần quay trước */
export function info(slug) {
  const q = paths(slug);
  const sc = readJSON(q.actions, null);
  const st = readJSON(q.state, {});
  const r = readJSON(q.log, null);
  const film = readJSON(P(slug).film, {});
  return {
    review: needsReview(slug),
    speed: speedOf(film),
    speeds: SPEEDS,
    approved: !!st.approvedAt && st.approvedAt === st.at,
    redo: exists(q.oldActions) ? { note: exists(q.note) ? fs.readFileSync(q.note, 'utf8').trim() : '' } : null,
    steps: (r?.steps ?? []).map((x) => ({ i: x.i, t: x.t, tEnd: x.tEnd ?? null, do: x.do, line: x.line ?? null, label: x.target?.label ?? '', text: x.text ? String(x.text).slice(0, 120) : '', key: x.key ?? '', note: x.note ?? '' })),
    actions: sc ? { steps: sc.steps?.length ?? 0, lines: new Set((sc.steps ?? []).map((s) => s.line).filter(Boolean)).size, notes: (sc.notes ?? []).map(String).slice(0, 20) } : null,
    video: exists(q.video) ? { duration: r?.duration ?? null, at: st.at ?? null } : null,
    error: st.error ?? null,
    profile: profileDir(),
  };
}
