// Danh sách giọng: 23 giọng có sẵn của VieNeu v3 Turbo (đã bỏ 2 giọng Adam) + giọng clone của đội (lưu ở <dữ liệu>/voices/<id>/).
// Mỗi giọng clone: meta.json { id, name, gender, region, note, createdAt }, original.*, ref.wav, sample.wav.
import fs from 'node:fs';
import path from 'node:path';
import { voicesDir, VIENEU_PY, settings, saveSettings, pyEnv } from './config.mjs';
import { readJSON, writeJSON, slugify, exists, run } from './lib.mjs';
import { ROOT } from './platform.mjs';
import { normalize } from './tts/normalize.mjs';
import { lexiconOf } from './steps/script.mjs';
import * as sample from './voice-sample.mjs';

// theo bảng giọng của VieNeu (D:\MISA-project\vieneu-tts\README.md)
export const PRESETS = [
  ['Thanh Bình', 'nam', 'bac', 'kể chuyện'], ['Thiện Minh', 'nam', 'bac', 'kể chuyện'], ['Thiền Tâm Đức', 'nam', 'bac', 'kể chuyện'],
  ['Minh Đức', 'nam', 'bac', 'tin tức'], ['Hải Đăng', 'nam', 'bac', ''], ['Phạm Tuyên', 'nam', 'bac', ''], ['Xuân Vĩnh', 'nam', 'bac', ''],
  ['Quốc Tuấn', 'nam', 'bac', ''],
  ['Mai Anh', 'nu', 'bac', 'tin tức'], ['Ngọc Linh', 'nu', 'bac', 'kể chuyện'], ['Quỳnh Anh', 'nu', 'bac', 'đọc truyện'], ['Trúc Ly', 'nu', 'bac', 'trẻ trung'],
  ['Ngọc Huyền', 'nu', 'bac', ''], ['Đoan Trang', 'nu', 'bac', ''],
  ['Quang Sơn', 'nam', 'trung', ''], ['Ngọc Trân', 'nu', 'trung', ''],
  ['Thái Sơn', 'nam', 'nam', 'kể chuyện'], ['Minh Triết', 'nam', 'nam', 'tin tức'], ['Đức Trí', 'nam', 'nam', 'đọc truyện'],
  ['Thùy Dung', 'nu', 'nam', 'tin tức'], ['Thục Đoan', 'nu', 'nam', 'kể chuyện'], ['Mỹ Duyên', 'nu', 'nam', 'đọc truyện'], ['Kim Thanh', 'nu', 'nam', ''],
].map(([name, gender, region, style]) => ({ id: `preset:${name}`, name, gender, region, style, kind: 'preset' }));
// giọng có sẵn của VieNeu đã bỏ khỏi danh sách (TW thấy mất thiện cảm, 12/2026). Phim cũ đang dùng → đọc bằng giọng nam mặc định.
export const REMOVED = new Set(['preset:Adam bựa', 'preset:Adam']);
/** id giọng của phim → id còn dùng được (giọng đã bỏ → 'nam') */
export const migrate = (id) => (REMOVED.has(id) ? 'nam' : id);

// phong cách của giọng có sẵn do TW sửa (trang Giọng đọc): <dữ liệu>/voices/phong-cach.json = { "preset:<tên>": "phong cách" }
const styleFile = () => path.join(voicesDir(), 'phong-cach.json');
const styleOverrides = () => readJSON(styleFile(), {});
export const presets = () => { const o = styleOverrides(); return PRESETS.map((v) => (o[v.id] !== undefined ? { ...v, style: o[v.id] } : v)); };

// mặc định theo giới tính khi máy chưa chọn (đã duyệt với TW: Trúc Ly nữ miền Bắc trẻ trung; nam chọn Hải Đăng giọng tự nhiên).
// TW đổi được ở trang Giọng đọc (settings.json → voiceDefaults); giọng đã chọn bị xoá thì quay về bản này.
export const DEFAULT_BY_GENDER = { nu: 'preset:Trúc Ly', nam: 'preset:Hải Đăng' };
/** giọng mặc định nữ/nam đang dùng trên máy: { nu: id, nam: id } */
export function defaults() {
  const s = settings().voiceDefaults ?? {};
  const list = all();
  const ok = (g) => list.some((v) => v.id === s[g] && v.gender === g);
  return { nu: ok('nu') ? s.nu : DEFAULT_BY_GENDER.nu, nam: ok('nam') ? s.nam : DEFAULT_BY_GENDER.nam };
}
/** đổi giọng mặc định; patch = { nu?: id, nam?: id } (null = quay về giọng mặc định của ứng dụng). Trả defaults() mới. */
export function setDefaults(patch) {
  const cur = { ...(settings().voiceDefaults ?? {}) };
  const list = all();
  for (const g of ['nu', 'nam']) {
    if (patch?.[g] === undefined) continue;
    if (patch[g] === null || patch[g] === DEFAULT_BY_GENDER[g]) { delete cur[g]; continue; }
    const v = list.find((x) => x.id === patch[g]);
    if (!v) throw Object.assign(new Error('Không có giọng này.'), { status: 404 });
    if (v.gender !== g) throw Object.assign(new Error(`"${v.name}" là giọng ${v.gender === 'nam' ? 'nam' : 'nữ'} — không đặt làm giọng ${g === 'nam' ? 'nam' : 'nữ'} mặc định được.`), { status: 400 });
    cur[g] = v.id;
  }
  saveSettings({ voiceDefaults: cur });
  return defaults();
}
export const REGION_LABEL = { bac: 'Miền Bắc', trung: 'Miền Trung', nam: 'Miền Nam' };

export function clones() {
  const d = voicesDir();
  if (!exists(d)) return [];
  return fs.readdirSync(d).map((id) => {
    const m = readJSON(path.join(d, id, 'meta.json'), null);
    return m && exists(path.join(d, id, 'ref.wav')) ? { ...m, id: `clone:${id}`, kind: 'clone' } : null;
  }).filter(Boolean).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
export const all = () => [...presets(), ...clones()];

/** id giọng ("preset:Trúc Ly" | "clone:<id>" | "nam" | "nu") → giá trị truyền cho VieNeu (tên giọng hoặc đường dẫn ref.wav) */
export function resolve(id) {
  const d = defaults();
  id = migrate(id);
  const v = d[id] ?? id ?? d.nu;
  if (v.startsWith('preset:')) {
    const p = PRESETS.find((x) => x.id === v);
    if (!p) throw new Error(`Không có giọng "${v.slice(7)}" trong VieNeu.`);
    return p.name;
  }
  if (v.startsWith('clone:')) {
    const f = path.join(voicesDir(), v.slice(6).replace(/[^\w-]/g, ''), 'ref.wav');
    if (!exists(f)) throw new Error('Giọng clone đã bị xoá — chọn giọng khác.');
    return f;
  }
  throw new Error(`Giọng không hợp lệ: ${id}`);
}
export const labelOf = (id) => { id = migrate(id); return all().find((x) => x.id === (defaults()[id] ?? id))?.name ?? id; };

const AUDIO = /\.(wav|mp3|m4a|flac|ogg|webm|aac)$/i;
export const SAMPLE_TEXT = 'Chào anh chị, em là giọng đọc mới của phim hướng dẫn sử dụng phần mềm MISA.';
// câu mẫu phải qua cùng bộ chuẩn hoá cách đọc như lời phim (MISA → "mi xa", không đánh vần từng chữ cái)
export const sampleSay = () => normalize(SAMPLE_TEXT, { engine: 'vieneu', lexicon: lexiconOf({}) }).say;

/** tạo giọng clone từ một file audio đã lưu tạm, hoặc từ bản nháp đã chọn đoạn + khử ồn
 *  (draft = { token, start, end, denoise }, xem voice-sample.mjs). Trả meta. Chạy VieNeu (mất ~30–90 giây trên CPU). */
export async function createClone({ file, draft, name, gender = 'nu', region = 'bac', note = '' }, { log = console.log, signal } = {}) {
  name = String(name ?? '').trim().slice(0, 60);
  if (!name) throw Object.assign(new Error('Đặt tên cho giọng (ví dụ: "Giọng chị Lan - TW").'), { status: 400 });
  if (draft) return cloneFromDraft({ draft, name, gender, region, note }, { log, signal });
  if (!AUDIO.test(file)) throw Object.assign(new Error('File mẫu phải là âm thanh: wav, mp3, m4a, flac.'), { status: 400 });
  if (all().some((v) => v.name.toLowerCase() === name.toLowerCase())) throw Object.assign(new Error(`Đã có giọng tên "${name}".`), { status: 409 });
  const py = VIENEU_PY();
  if (!py || !exists(py)) throw new Error('Chưa cài VieNeu-TTS trên máy (chạy setup.cmd).');
  let id = slugify(name);
  while (exists(path.join(voicesDir(), id))) id += '-1';
  const dir = path.join(voicesDir(), id);
  fs.mkdirSync(dir, { recursive: true });
  const orig = path.join(dir, `original${path.extname(file).toLowerCase()}`);
  fs.copyFileSync(file, orig);
  // VieNeu đọc file mẫu bằng libsndfile: KHÔNG mở được m4a (và mp3 tuỳ bản) → "Format not recognised", việc clone
  // hỏng mà trang không báo gì. Luôn đổi sang wav mono 24 kHz bằng ffmpeg trước rồi mới đưa cho VieNeu.
  const input = path.join(dir, 'input.wav');
  const conv = await run('ffmpeg', ['-v', 'error', '-y', '-i', orig, '-vn', '-ac', '1', '-ar', '24000', '-sample_fmt', 's16', input], { onLine: (l) => log(l), signal });
  if (conv !== 0 || !exists(input)) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error('Không đọc được file mẫu (ffmpeg không chuyển được sang wav). Thử xuất lại file dạng wav hoặc mp3.');
  }
  return finishClone({ id, dir, input, name, gender, region, note, py }, { log, signal });
}

/** chạy VieNeu trên input.wav → ref.wav + sample.wav, ghi meta.json. clean = file đã khử ồn sẵn (VieNeu không khử nữa) */
async function finishClone({ id, dir, input, name, gender, region, note, py, clean = false, extra = {} }, { log, signal }) {
  let errLine = '';
  const args = ['-X', 'utf8', path.join(ROOT, 'tools/py/clone_voice.py'), input, dir, sampleSay(), ...(clean ? ['--da-khu-on'] : [])];
  const code = await run(py, args, { env: pyEnv(), onLine: (l) => { if (/^LỖI/.test(l)) errLine = l.slice(5); if (!/HF_TOKEN|unauthenticated/.test(l)) log(l); }, signal });
  if (code !== 0 || !exists(path.join(dir, 'ref.wav'))) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(errLine || 'Clone giọng không thành công — thử file mẫu khác (3–8 giây, một người nói, ít tiếng ồn).');
  }
  const meta = { id, name, gender: gender === 'nam' ? 'nam' : 'nu', region: ['bac', 'trung', 'nam'].includes(region) ? region : 'bac', note: String(note).slice(0, 200), createdAt: new Date().toISOString(), ...extra, ...readJSON(path.join(dir, 'clone.json'), {}) };
  writeJSON(path.join(dir, 'meta.json'), meta);
  return { ...meta, id: `clone:${id}`, kind: 'clone' };
}

/** clone từ bản nháp: cắt đúng đoạn TW chọn, khử ồn theo mức đã chọn (giống hệt bản nghe thử) rồi đưa VieNeu */
async function cloneFromDraft({ draft, name, gender, region, note }, { log, signal }) {
  const p = sample.checkParams(draft.token, draft);
  if (all().some((v) => v.name.toLowerCase() === name.toLowerCase())) throw Object.assign(new Error(`Đã có giọng tên "${name}".`), { status: 409 });
  const py = VIENEU_PY();
  if (!py || !exists(py)) throw new Error('Chưa cài VieNeu-TTS trên máy (chạy setup.cmd).');
  let id = slugify(name);
  while (exists(path.join(voicesDir(), id))) id += '-1';
  const dir = path.join(voicesDir(), id);
  fs.mkdirSync(dir, { recursive: true });
  try {
    log(`Đoạn mẫu: giây ${p.start}–${p.end} (${(p.end - p.start).toFixed(1)} giây) · ${sample.DENOISE[p.denoise]}`);
    await sample.render(draft.token, { ...p, denoise: 'off' }, path.join(dir, 'original.wav'), { log, signal }); // đoạn gốc, chưa khử ồn
    const input = path.join(dir, 'input.wav');
    await sample.render(draft.token, p, input, { log, signal });
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  return finishClone({ id, dir, input: path.join(dir, 'input.wav'), name, gender, region, note, py, clean: true, extra: { cut: { start: p.start, end: p.end }, denoise: p.denoise } }, { log, signal });
}

const cleanStyle = (s) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

/** sửa thông tin giọng. Giọng có sẵn: chỉ phong cách. Giọng clone: tên, giới tính, vùng miền, phong cách (lưu ở note). */
export function updateVoice(id, patch = {}) {
  id = String(id);
  if (id.startsWith('preset:')) {
    if (!PRESETS.some((v) => v.id === id)) throw Object.assign(new Error('Không có giọng này.'), { status: 404 });
    if (patch.style === undefined) return presets().find((v) => v.id === id);
    const o = styleOverrides();
    const base = PRESETS.find((v) => v.id === id).style;
    const s = cleanStyle(patch.style);
    if (s === base) delete o[id]; else o[id] = s;
    fs.mkdirSync(voicesDir(), { recursive: true });
    writeJSON(styleFile(), o);
    return presets().find((v) => v.id === id);
  }
  return renameClone(id, patch);
}

export function renameClone(id, patch) {
  const dir = path.join(voicesDir(), String(id).replace(/^clone:/, '').replace(/[^\w-]/g, ''));
  const m = readJSON(path.join(dir, 'meta.json'), null);
  if (!m) throw Object.assign(new Error('Không thấy giọng.'), { status: 404 });
  if (patch.name !== undefined) {
    const name = String(patch.name).trim().slice(0, 60);
    if (!name) throw Object.assign(new Error('Tên giọng không được để trống.'), { status: 400 });
    if (all().some((v) => v.id !== `clone:${path.basename(dir)}` && v.name.toLowerCase() === name.toLowerCase())) throw Object.assign(new Error(`Đã có giọng tên "${name}".`), { status: 409 });
    m.name = name;
  }
  if (patch.gender) m.gender = patch.gender === 'nam' ? 'nam' : 'nu';
  if (patch.region && ['bac', 'trung', 'nam'].includes(patch.region)) m.region = patch.region;
  if (patch.style !== undefined) m.note = cleanStyle(patch.style);
  writeJSON(path.join(dir, 'meta.json'), m);
  return m;
}
export function deleteClone(id) {
  const dir = path.join(voicesDir(), String(id).replace(/^clone:/, '').replace(/[^\w-]/g, ''));
  if (!exists(path.join(dir, 'meta.json'))) throw Object.assign(new Error('Không thấy giọng.'), { status: 404 });
  fs.rmSync(dir, { recursive: true, force: true });
}
export const samplePath = (id) => path.join(voicesDir(), String(id).replace(/^clone:/, '').replace(/[^\w-]/g, ''), 'sample.wav');

// ───────── câu mẫu "Nghe thử" của giọng có sẵn
// File mẫu đóng gói sẵn trong repo (assets/voice-samples/<giọng>.mp3, sinh bằng tools/build-voice-samples.mjs):
// máy mới cài xong bấm Nghe thử là phát ngay, không cần VieNeu. Thiếu file trong repo thì mới sinh vào thư mục dữ liệu.
export const REPO_SAMPLES = path.join(ROOT, 'assets', 'voice-samples');
const presetOf = (id) => {
  const v = PRESETS.find((x) => x.id === id);
  if (!v) throw Object.assign(new Error('Không có giọng này.'), { status: 404 });
  return v;
};
export const repoSamplePath = (id) => path.join(REPO_SAMPLES, `${slugify(presetOf(id).name)}.mp3`);
const dataSamplePath = (id) => path.join(voicesDir(), '.mau', slugify(presetOf(id).name), 'final', 'sample.wav');
/** file mẫu của một giọng VieNeu có sẵn: bản trong repo nếu có, không thì bản sinh trên máy. */
export function presetSamplePath(id) {
  const r = repoSamplePath(id);
  return exists(r) ? r : dataSamplePath(id);
}
export const missingPresetSamples = () => PRESETS.filter((v) => !exists(presetSamplePath(v.id)));

/** Sinh câu mẫu cho các giọng có sẵn còn thiếu trong MỘT lần chạy VieNeu (nạp model một lần, mỗi giọng ~2–3 giây).
 *  Trước đây mỗi giọng một việc riêng → bấm "Nghe thử" giọng chưa có mẫu phải xếp hàng sau việc dựng phim. */
export async function makePresetSamples({ log = console.log, signal } = {}) {
  const todo = missingPresetSamples();
  if (!todo.length) return { made: 0 };
  const py = VIENEU_PY();
  if (!py || !exists(py)) throw new Error('Chưa cài VieNeu-TTS trên máy (chạy setup.cmd).');
  const s = settings().voice;
  const out = path.join(voicesDir(), '.mau', '_lo');
  const job = path.join(out, 'job.json');
  const ids = todo.map((v) => slugify(v.name));
  writeJSON(job, { voice: todo[0].name, temperature: s.temperature, gap_scale: s.gapScale, tempo: s.tempo, lufs: s.lufs, out,
    lines: todo.map((v, i) => ({ id: ids[i], voice: v.name, say: sampleSay() })) });
  log(`Đọc câu mẫu cho ${todo.length} giọng…`);
  const code = await run(py, ['-X', 'utf8', path.join(ROOT, 'tools/py/tts_lines.py'), job], { onLine: (l) => !/HF_TOKEN|Warning/.test(l) && log(l), signal, env: pyEnv() });
  let made = 0;
  todo.forEach((v, i) => {
    const src = path.join(out, 'final', `${ids[i]}.wav`);
    if (!exists(src)) return;
    const dst = dataSamplePath(v.id);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    made++;
  });
  if (code !== 0 && !made) throw new Error('VieNeu không đọc được câu mẫu.');
  return { made };
}
