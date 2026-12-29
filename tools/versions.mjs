// Lịch sử bản dựng của một phim (1.3.0). Mỗi lần render xong lưu một bản: file phim + trạng thái lúc dựng
// (lời thoại, kế hoạch hình, timeline, lời đọc, giọng/cách đọc/tuỳ chọn hiển thị). TW chọn lại một bản cũ thì
// phim chính quay về bản đó, và lần sửa sau làm tiếp từ đúng trạng thái của bản đó.
//
//   <phim>/ban-dung/index.json        { items: [{ id, n, at, action, note, duration, renderSeconds, size, srt, state, sig }] } mới → cũ
//   <phim>/ban-dung/<id>.mp4 (+ .srt)  file phim của bản
//   <phim>/ban-dung/<id>/              script.json, storyboard.json, timeline.json, form.json, voice/manifest.json + voice/final/*.wav
//
// Chỉ giữ KEEP bản mới nhất (mỗi bản vài chục MB). "Chữ ký" (signature) ghi những gì TW sửa được sau khi dựng
// (giọng, lời thoại, cách đọc, tuỳ chọn hiển thị) để trang báo "đã lưu nhưng chưa áp dụng vào phim".
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { P, readJSON, writeJSON, exists, safeName } from './lib.mjs';
import { settings } from './config.mjs';
import * as films from './films.mjs';
import { isScenes } from './kinds.mjs';
import * as voices from './voices.mjs';
import * as voiceUpload from './steps/voice-upload.mjs';

export const KEEP = 10;
export const ID_RE = /^\d{8}-\d{6}(-\d{1,2})?$/;
export const ACTION = {
  make: 'Dựng phim', replan: 'AI lập lại kế hoạch hình', fix: 'Sửa theo góp ý', remask: 'AI che lại thông tin',
  voice: 'Áp dụng lời/giọng đã lưu', render: 'Render lại', legacy: 'Bản dựng trước khi có lịch sử',
};
const bad = (status, msg) => Object.assign(new Error(msg), { status });
const h = (v) => crypto.createHash('sha1').update(JSON.stringify(v ?? null)).digest('hex').slice(0, 12);

export const dirOf = (slug) => path.join(P(slug).dir, 'ban-dung');
const indexOf = (slug) => path.join(dirOf(slug), 'index.json');
const readIndex = (slug) => readJSON(indexOf(slug), { items: [] });
const fileOf = (slug, id, ext = 'mp4') => path.join(dirOf(slug), `${id}.${ext}`);

/** tên file phim chính (out/<tên phim>.mp4) — giống render.outName, để ở đây cho khỏi nạp Remotion */
export const outName = (film) => safeName(film.title);

/** chép phim thành phẩm ra thư mục đầu ra: <đầu ra>/<sản phẩm>/<tên phim>.mp4 (+ .srt nếu có, xoá .srt cũ nếu không) */
export function deliver(slug, final, log = () => {}) {
  const film = films.get(slug);
  const dir = path.join(settings().outputDir, safeName(film.product || 'Khac'));
  fs.mkdirSync(dir, { recursive: true });
  const to = path.join(dir, path.basename(final));
  fs.copyFileSync(final, to);
  const srt = final.replace(/\.mp4$/i, '.srt');
  if (exists(srt)) fs.copyFileSync(srt, to.replace(/\.mp4$/i, '.srt'));
  else fs.rmSync(to.replace(/\.mp4$/i, '.srt'), { force: true });
  log(`Phim thành phẩm: ${to}`);
  return to;
}

/** chữ ký những thứ TW sửa được ở trang chi tiết; so với chữ ký lúc render để biết phần nào chưa vào phim */
export function signature(slug) {
  const p = P(slug);
  const f = films.get(slug);
  let voice;
  if (f.voiceSource === 'upload') {
    const u = voiceUpload.info(slug);
    voice = `upload:${h(u && { name: u.name, at: u.uploadedAt, cuts: u.cuts.map((c) => [c.id, c.start, c.end]) })}`;
  } else if (f.voiceSource === 'oneai') {
    voice = `oneai:${f.oneaiVoice?.id ?? ''}`;
  } else {
    try { voice = `vieneu:${voices.resolve(f.voice || 'nu')}`; } catch { voice = `vieneu:${f.voice || 'nu'}`; }
  }
  const o = f.options ?? {};
  return {
    voice,
    script: h(readJSON(p.script, { lines: [] }).lines),
    pronounce: h(f.pronounce ?? {}),
    ...(isScenes(f) ? { scenes: h((readJSON(p.storyboard, null)?.scenes ?? null)), creative: h([f.creative?.music, f.creative?.aiLabel]) } : {}),
    options: h([o.dataTag, o.subtitles, o.music, o.musicVolume, o.backdrop, f.musicPath ?? null]),
  };
}
const SIG_LABEL = { voice: 'giọng đọc', script: 'lời thoại', pronounce: 'cách đọc riêng', options: 'tuỳ chọn hiển thị', scenes: 'bảng phân cảnh', creative: 'nhạc, nhãn' };

/** phần đã lưu nhưng chưa có trong phim đang dùng. null = không biết (phim dựng trước 1.3.0) */
export function pending(slug) {
  const st = films.getStatus(slug);
  if (!st.renderedWith || !st.file || !exists(st.file)) return null;
  const now = signature(slug);
  const changed = Object.keys(SIG_LABEL).filter((k) => now[k] !== st.renderedWith[k]);
  if (!changed.length) return null;
  // phim dựng theo bảng phân cảnh: đổi cảnh → chạy tiếp quy trình (chỉ tạo lại cảnh đã đổi); chỉ đổi lời/giọng → sinh lại tiếng
  if (isScenes(films.get(slug))) return { changed, labels: changed.map((k) => SIG_LABEL[k]), action: changed.some((k) => ['scenes', 'creative'].includes(k)) ? 'make' : 'voice' };
  // thêm/bớt câu → kế hoạch hình không còn khớp lời thoại → phải để AI lập lại; còn lại chỉ cần sinh lại tiếng (+ render)
  const p = P(slug);
  const ids = (readJSON(p.script, { lines: [] }).lines ?? []).map((l) => l.id).join(',');
  const sb = readJSON(p.storyboard, null);
  const structural = !!sb && (sb.lines ?? []).map((l) => l.id).join(',') !== ids;
  return { changed, labels: changed.map((k) => SIG_LABEL[k]), action: structural ? 'replan' : 'voice' };
}

function newId(slug) {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  const base = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
  let id = base;
  for (let i = 2; exists(fileOf(slug, id)); i++) id = `${base}-${i}`;
  return id;
}

const copyIf = (a, b) => { if (exists(a)) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); return true; } return false; };

/** nhận diện video nguồn (đổi khi TW thay bản quay hoặc đổi nguồn) — bản dựng với nguồn khác thì không khôi phục kế hoạch hình */
const sourceKey = (f) => h([f.video?.path ?? null, f.video?.duration ?? null, f.video?.parts?.map((x) => [x.name, x.end]) ?? null, f.replace ?? {}]);

/** chép trạng thái hiện tại của phim vào <bản>/ (để chọn lại bản này thì sửa tiếp đúng chỗ) */
function snapshot(slug, dir) {
  const p = P(slug);
  const f = films.get(slug);
  copyIf(p.script, path.join(dir, 'script.json'));
  copyIf(p.storyboard, path.join(dir, 'storyboard.json'));
  copyIf(p.timeline, path.join(dir, 'timeline.json'));
  const man = readJSON(path.join(p.voice, 'manifest.json'), null);
  if (man) {
    for (const l of man.lines ?? []) copyIf(path.join(p.voice, l.file), path.join(dir, 'voice', l.file));
    writeJSON(path.join(dir, 'voice', 'manifest.json'), man);
  }
  writeJSON(path.join(dir, 'form.json'), {
    voice: f.voice, voiceSource: f.voiceSource, oneaiVoice: f.oneaiVoice ?? null, pronounce: f.pronounce ?? {}, options: f.options,
    source: sourceKey(f),
  });
}

/** bỏ bản cũ nhất cho tới khi còn KEEP bản (không bỏ bản đang dùng) */
function prune(slug, items, keepId) {
  for (let i = items.length - 1; items.length > KEEP && i >= 0; i--) {
    if (items[i].id === keepId) continue;
    dropFiles(slug, items[i].id);
    items.splice(i, 1);
  }
}
function dropFiles(slug, id) {
  fs.rmSync(fileOf(slug, id), { force: true });
  fs.rmSync(fileOf(slug, id, 'srt'), { force: true });
  fs.rmSync(path.join(dirOf(slug), id), { recursive: true, force: true });
}

/** lưu bản vừa render vào lịch sử, đánh dấu là bản đang dùng. state=false: chỉ lưu file phim (bản cũ không rõ trạng thái) */
export function add(slug, { final, action = 'make', note = '', duration = null, renderSeconds = null, at = null, state = true }) {
  const idx = readIndex(slug);
  const id = newId(slug);
  fs.mkdirSync(dirOf(slug), { recursive: true });
  fs.copyFileSync(final, fileOf(slug, id));
  const srt = copyIf(final.replace(/\.mp4$/i, '.srt'), fileOf(slug, id, 'srt'));
  if (state) snapshot(slug, path.join(dirOf(slug), id));
  const rec = {
    id, n: Math.max(0, ...idx.items.map((x) => x.n ?? 0)) + 1, at: at ?? new Date().toISOString(), action, note: String(note ?? '').slice(0, 2000),
    duration, renderSeconds, size: fs.statSync(final).size, srt, state, sig: state ? signature(slug) : null,
  };
  idx.items.unshift(rec);
  prune(slug, idx.items, id);
  writeJSON(indexOf(slug), idx);
  films.setStatus(slug, { version: id, renderedWith: rec.sig });
  return rec;
}

/** phim dựng trước 1.3.0 không ghi chữ ký lúc render → ước lượng: giọng lấy theo lần sinh lời đọc gần nhất (manifest),
 *  lời thoại sửa sau lúc dựng (file mới hơn) thì coi là chưa áp dụng; cách đọc/tuỳ chọn coi như đã có trong phim. */
function legacyBaseline(slug, st) {
  const p = P(slug);
  const sig = signature(slug);
  const man = readJSON(path.join(p.voice, 'manifest.json'), null);
  if (man?.voice && !String(sig.voice).startsWith('upload:')) sig.voice = `vieneu:${man.voice}`;
  // mốc: lần sinh lời đọc gần nhất (luôn ngay trước render) hoặc lúc dựng; lời thoại sửa SAU mốc này thì chưa vào phim.
  // Không chỉ dùng renderedAt: thư mục dữ liệu chép sang máy khác làm mọi file mới hơn ngày dựng.
  const mt = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  const ref = Math.max(Date.parse(st.renderedAt ?? '') || 0, mt(path.join(p.voice, 'manifest.json')));
  if (ref && mt(p.script) > ref + 5000) sig.script = 'sua-sau-khi-dung';
  return sig;
}

/** danh sách bản dựng (mới → cũ). Phim dựng trước 1.3.0: lần đầu mở thì lưu bản hiện có thành "bản trước khi có lịch sử" */
export function list(slug) {
  let idx = readIndex(slug);
  const st = films.getStatus(slug);
  if (!idx.items.length && st.file && exists(st.file) && !st.version) {
    try {
      add(slug, { final: st.file, action: 'legacy', duration: st.duration ?? null, renderSeconds: st.renderSeconds ?? null, at: st.renderedAt ?? null, state: false });
      films.setStatus(slug, { renderedWith: legacyBaseline(slug, st) });
    } catch (e) { console.warn(`ban-dung: chưa lưu được bản cũ của ${slug}: ${e.message}`); }
    idx = readIndex(slug);
  }
  const cur = films.getStatus(slug).version ?? null;
  return idx.items.filter((x) => exists(fileOf(slug, x.id))).map((x) => ({ ...x, sig: undefined, label: ACTION[x.action] ?? x.action, current: x.id === cur }));
}

export function file(slug, id) {
  if (!ID_RE.test(String(id))) throw bad(400, 'Mã bản dựng không hợp lệ.');
  const f = fileOf(slug, id);
  if (!exists(f)) throw bad(404, 'Không thấy bản dựng này (có thể đã bị xoá).');
  return f;
}

/** dùng lại một bản cũ: file phim chính + thư mục đầu ra quay về bản đó; trạng thái (lời, kế hoạch hình, giọng…) cũng quay về
 *  để lần sửa sau làm tiếp từ bản này. Bản dựng với video nguồn khác (đã thay bản quay) thì chỉ lấy file phim. */
export function use(slug, id, log = () => {}) {
  const src = file(slug, id);
  const rec = readIndex(slug).items.find((x) => x.id === id);
  if (!rec) throw bad(404, 'Không thấy bản dựng này.');
  const p = P(slug);
  const f = films.get(slug);
  const snap = path.join(dirOf(slug), id);
  const form = readJSON(path.join(snap, 'form.json'), null);
  const sameSource = !!form && form.source === sourceKey(f);
  let restored = false;
  if (rec.state && form && sameSource) {
    for (const n of ['script.json', 'storyboard.json']) copyIf(path.join(snap, n), path.join(p.dir, n));
    copyIf(path.join(snap, 'timeline.json'), p.timeline);
    const man = readJSON(path.join(snap, 'voice', 'manifest.json'), null);
    if (man) {
      for (const l of man.lines ?? []) copyIf(path.join(snap, 'voice', l.file), path.join(p.voice, l.file));
      // bỏ khoá "raw": file raw/ trên máy là của bản mới hơn, không được dùng lại cho lời của bản này
      writeJSON(path.join(p.voice, 'manifest.json'), { ...man, lines: man.lines.map(({ raw: _r, ...l }) => l) });
    }
    writeJSON(p.film, { ...films.get(slug), voice: form.voice, voiceSource: form.voiceSource, ...(form.oneaiVoice !== undefined ? { oneaiVoice: form.oneaiVoice } : {}), pronounce: form.pronounce, options: form.options, updatedAt: new Date().toISOString() });
    restored = true;
  }
  fs.mkdirSync(p.out, { recursive: true });
  const final = path.join(p.out, `${outName(films.get(slug))}.mp4`);
  fs.copyFileSync(src, final);
  if (rec.srt) fs.copyFileSync(fileOf(slug, id, 'srt'), final.replace(/\.mp4$/i, '.srt'));
  else fs.rmSync(final.replace(/\.mp4$/i, '.srt'), { force: true });
  const output = deliver(slug, final, log);
  films.setStatus(slug, {
    state: 'done', step: null, error: null, hint: null, file: final, output, renderedAt: rec.at, duration: rec.duration,
    renderSeconds: rec.renderSeconds, version: id, renderedWith: restored ? rec.sig : null,
  });
  return { restored, sameSource, final, rec };
}

/** xoá hẳn một bản (trang đã hỏi xác nhận). Không xoá bản đang dùng. */
export function remove(slug, id) {
  file(slug, id);
  if (films.getStatus(slug).version === id) throw bad(409, 'Đây là bản đang dùng — chọn bản khác làm bản đang dùng rồi mới xoá được.');
  const idx = readIndex(slug);
  idx.items = idx.items.filter((x) => x.id !== id);
  dropFiles(slug, id);
  writeJSON(indexOf(slug), idx);
  return { ok: true };
}
