// Beta 29/12 — sinh ảnh, video, nhạc cho phim Sự kiện, PR bằng AMIS OneAI (tools/gen/oneai-media.mjs).
// Mỗi ảnh/video có "khoá" = nội dung yêu cầu (mô tả, ảnh tham chiếu, tỉ lệ, số giây, lần làm lại): khoá không đổi thì dùng lại file
// đã tạo, không tốn thêm credit. Bản cũ giữ nguyên trong <phim>/gen/ để TW quay lại.
//   gen/assets.json { items: { <khoá>: { kind, of, file, fileId, ref, credits, at, duration } }, spent, errors: { <id>: lỗi }, music }
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, exists, probe } from '../lib.mjs';
import * as media from '../gen/oneai-media.mjs';
import * as S from './scenes.mjs';
import * as mats from './materials.mjs';

export const PARALLEL = 3;
const RETRY_MS = 5000;
export const CAP_DEFAULT = 2000;
const IMAGE_RES = '2K', VIDEO_RES = '1080p';
const storeFile = (slug) => path.join(S.genDir(slug), 'assets.json');
export const store = (slug) => ({ items: {}, spent: 0, errors: {}, music: null, ...readJSON(storeFile(slug), {}) });
const save = (slug, s) => { fs.mkdirSync(S.genDir(slug), { recursive: true }); writeJSON(storeFile(slug), s); };
const sha = (v) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 14);
export const capOf = (film) => { const n = +film?.creative?.cap; return Number.isFinite(n) && n > 0 ? n : CAP_DEFAULT; };

/** câu dặn cố định: mọi chữ, giao diện, số liệu do ứng dụng vẽ nên hình AI phải sạch chữ */
export const CLEAN = 'No text, no letters, no numbers, no captions, no logos, no watermark, no readable screen content anywhere in the image.';
const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const refPrompt = (sb, r) => one(`${r.from ? `Recreate exactly the same ${r.type === 'boi-canh' ? 'location' : 'character or object'} as in the reference image (same face, head, body, colors and details), ignoring everything else around it. ` : ''}${r.prompt}. ${r.type === 'nguoi' ? 'Character reference: one person, waist-up, facing the camera, neutral expression, plain soft background.' : r.type === 'boi-canh' ? 'Empty establishing shot of the location, no people.' : 'Single subject, centered, plain soft background.'} ${sb.style?.look ?? ''}. ${CLEAN}`);
export const imagePrompt = (sb, x) => one(`${x.prompt}. ${sb.style?.look ?? ''}. ${(x.refs ?? []).length ? 'Keep every person, mascot and place exactly the same as in the reference images. ' : ''}${CLEAN}`);
export const videoPrompt = (sb, x) => one(`${x.motion}. Scene: ${x.prompt}. ${sb.style?.look ?? ''}. Start from the first reference image and keep the same people, clothes, objects and place. Natural, physically plausible motion, stable faces and hands, one continuous shot, no cuts. ${x.sound ? 'Natural ambient sound of the place only: no speech, no singing, no music. ' : ''}${CLEAN}`);

/** khoá của ảnh nhân vật chuẩn, ảnh cảnh, video cảnh (seconds: số giây gửi OneAI) */
export function keys(sb, materials = new Map()) {
  const refKey = new Map((sb.refs ?? []).map((r) => [r.id, r.material ? `m:${materials.get(r.material)?.stamp ?? r.material}` : sha(['ref', refPrompt(sb, r), r.take ?? 0, ...(r.from ? [materials.get(r.from)?.stamp ?? r.from] : [])])]));
  const imageKey = (x) => sha(['anh', imagePrompt(sb, x), (x.refs ?? []).map((r) => refKey.get(r)), IMAGE_RES, x.take ?? 0]);
  const videoKey = (x, seconds) => sha(['video', videoPrompt(sb, x), imageKey(x), VIDEO_RES, seconds, x.vtake ?? 0]);
  return { refKey, imageKey, videoKey };
}

/** video đã tạo dùng được cho cảnh quay: đúng nội dung và đủ dài (hoặc bản dài nhất nếu lời vừa đổi vài phần mười giây) */
function videoFor(st, k, x, need) {
  for (let s = media.videoSeconds(need); s <= media.VIDEO_SECONDS[1]; s++) { const a = st.items[k.videoKey(x, s)]; if (a && exists(a.file)) return a; }
  for (let s = media.videoSeconds(need) - 1; s >= media.VIDEO_SECONDS[0] && s >= need * 0.8; s--) { const a = st.items[k.videoKey(x, s)]; if (a && exists(a.file)) return a; }
  return null;
}

/** tra file đã tạo cho bước dựng: assetOf(cảnh quay) → { image, video }, refOf(id) → đường dẫn */
export function lookup(slug, sb, { lengths = {} } = {}) {
  const st = store(slug), k = keys(sb, mats.mapOf(slug)), root = S.genDir(slug);
  const src = (f) => `gen/${path.relative(root, f).replaceAll('\\', '/')}`;
  const have = (key) => { const a = st.items[key]; return a && exists(a.file) ? a : null; };
  return {
    assetOf: (x) => {
      if (!String(x?.kind).startsWith('ai-')) return {};
      const i = have(k.imageKey(x)), v = x.kind === 'ai-video' ? videoFor(st, k, x, lengths[x.id] ?? x.seconds ?? 5) : null;
      return { image: i ? { src: src(i.file), file: i.file, width: i.width, height: i.height } : null, video: v ? { src: src(v.file), file: v.file, duration: v.duration } : null };
    },
    refOf: (id) => { const r = (sb.refs ?? []).find((q) => q.id === id); if (!r) return null; if (r.material) return r.material; const a = have(k.refKey.get(id)); return a ? src(a.file) : null; },
    refFile: (id) => { const r = (sb.refs ?? []).find((q) => q.id === id); return r?.material ? mats.mapOf(slug).get(r.material)?.path ?? null : have(k.refKey.get(id))?.file ?? null; },
    store: st, keys: k,
  };
}

/** credit cần thêm để làm xong phim từ trạng thái hiện tại */
export function remaining(slug, sb, film, lengths = {}) {
  const L = lookup(slug, sb, { lengths });
  let images = 0, videos = 0;
  for (const r of sb.refs ?? []) if (!r.material && !L.refFile(r.id)) images += media.imageCost(IMAGE_RES);
  for (const x of S.allShots(sb)) {
    if (!x.kind.startsWith('ai-')) continue;
    const a = L.assetOf(x);
    if (!a.image) images += media.imageCost(IMAGE_RES);
    if (x.kind === 'ai-video' && !a.video) videos += media.videoCost((lengths[x.id] ?? x.seconds ?? 5) + 0.3, VIDEO_RES);
  }
  const music = film?.creative?.music === 'oneai' && !L.store.music ? media.MUSIC_COST : 0;
  return { images: +images.toFixed(1), videos: +videos.toFixed(1), music, total: +(images + videos + music).toFixed(1), spent: +(+L.store.spent || 0).toFixed(1), cap: capOf(film) };
}

const FATAL = new Set(['oneai-login', 'oneai-quota', 'credit-cap']);
/** lỗi nhất thời (mạng, máy chủ OneAI): thử lại một lần. Bị từ chối nội dung thì không, phải viết lại mô tả */
export const transient = (e) => !e?.aborted && !FATAL.has(e?.code) && e?.code !== 'oneai-safety' && !e?.status;
/** chạy nhiều việc cùng lúc (tối đa PARALLEL). Lỗi của riêng một cảnh → ghi lại, làm tiếp cảnh khác; hết credit/phiên → dừng hẳn */
export async function pool(list, fn, { signal, onError, retryMs = RETRY_MS }) {
  let i = 0, fatal = null;
  await Promise.all(Array.from({ length: Math.min(PARALLEL, list.length) }, async () => {
    while (i < list.length && !fatal) {
      const it = list[i++];
      if (signal?.aborted) throw Object.assign(new Error('Đã dừng'), { aborted: true });
      try {
        try { await fn(it); } catch (e) { if (signal?.aborted || !transient(e)) throw e; await new Promise((r) => setTimeout(r, retryMs)); await fn(it); }
      } catch (e) {
        if (e.aborted || signal?.aborted) throw e;
        if (FATAL.has(e.code)) { fatal = e; return; }
        onError(it, e);
      }
    }
  }));
  if (fatal) throw fatal;
}

/** phiên sinh cảnh: giữ kết nối OneAI, trừ credit theo trần của phim, ghi kho sau mỗi file */
async function session(slug, film, { log, signal }) {
  const api = media;
  const cdp = await api.open({ log, signal });
  const st = store(slug), cap = capOf(film);
  let held = 0; // credit của các việc đang chạy
  const uploaded = new Map();
  return {
    cdp, st,
    async spend(cost, what, fn) {
      if (st.spent + held + cost > cap) throw Object.assign(new Error(`Phim đã dùng ${st.spent.toFixed(0)} credit OneAI, tạo thêm ${what} sẽ vượt trần ${cap} credit.`), { code: 'credit-cap', status: 409, hint: 'Tăng "Trần credit cho phim" ở Sửa thông tin phim, hoặc bớt cảnh AI trong bảng phân cảnh, rồi bấm Dựng phim để làm tiếp. Cảnh đã tạo được giữ nguyên.' });
      held += cost;
      try { const r = await fn(); st.spent = +(st.spent + r.credits).toFixed(1); return r; } finally { held -= cost; }
    },
    put(key, rec) { st.items[key] = { ...rec, at: new Date().toISOString() }; delete st.errors[rec.of]; save(slug, st); },
    fail(id, e) { st.errors[id] = String(e.message).slice(0, 300); save(slug, st); },
    /** ảnh tham chiếu → mã file của OneAI (ảnh OneAI tạo dùng mã có sẵn; ảnh TW đưa thì tải lên một lần) */
    async ref(file, known) {
      if (known) return known;
      if (!uploaded.has(file)) uploaded.set(file, api.upload(cdp, file));
      return uploaded.get(file);
    },
    close() { cdp.close?.(); },
  };
}

/** tạo ảnh nhân vật/bối cảnh chuẩn trước, rồi ảnh từng cảnh AI (chỉ cái còn thiếu). ids: chỉ các cảnh quay này */
export async function images(slug, { log = console.log, signal, ids = null } = {}) {
  const film = readJSON(P(slug).film), sb = S.load(slug), materials = mats.mapOf(slug);
  const k = keys(sb, materials);
  let st = store(slug);
  const has = (key) => st.items[key] && exists(st.items[key].file);
  const want = S.allShots(sb).filter((x) => x.kind.startsWith('ai-') && (!ids || ids.includes(x.id)));
  const refs = (sb.refs ?? []).filter((r) => !r.material && !has(k.refKey.get(r.id)));
  const shots = want.filter((x) => !has(k.imageKey(x)));
  if (!refs.length && !shots.length) return { made: 0, failed: [] };
  log(`Tạo ${refs.length ? `${refs.length} ảnh nhân vật/bối cảnh chuẩn và ` : ''}${shots.length} ảnh cảnh bằng OneAI…`);
  const ses = await session(slug, film, { log, signal });
  st = ses.st;
  const failed = [];
  const cost = media.imageCost(IMAGE_RES);
  const make = async (id, key, prompt, refList, name) => {
    const r = await ses.spend(cost, `ảnh "${name}"`, () => media.image(ses.cdp, { prompt, refs: refList, resolution: IMAGE_RES, title: `TW Film Agent: ${film.title} · ${id}`, dest: path.join(S.genDir(slug), `${id}-${key}`), signal }));
    const v = await probe(r.file);
    ses.put(key, { kind: 'image', of: id, file: r.file, ref: r.ref, credits: r.credits, width: v.width, height: v.height });
    log(`  ✓ ${name}`);
  };
  const onError = (name) => (it, e) => { failed.push(it.id); ses.fail(it.id, e); log(`  ! ${name(it)}: ${e.message}`); };
  try {
    await pool(refs, async (r) => make(r.id, k.refKey.get(r.id), refPrompt(sb, r), r.from ? [await ses.ref(materials.get(r.from).path)] : [], r.name || r.id), { signal, onError: onError((r) => r.name || r.id) });
    await pool(shots, async (x) => {
      const list = [];
      for (const id of x.refs ?? []) {
        const r = sb.refs.find((q) => q.id === id);
        if (r.material) list.push(await ses.ref(materials.get(r.material).path)); else { const a = st.items[k.refKey.get(id)]; if (a) list.push(await ses.ref(a.file, a.ref)); }
      }
      await make(x.id, k.imageKey(x), imagePrompt(sb, x), list, `${x.id} · ${x.title}`);
    }, { signal, onError: onError((x) => `${x.id} · ${x.title}`) });
  } finally { ses.close(); }
  return { made: refs.length + shots.length - failed.length, failed };
}

/** tạo video cho các cảnh "ai-video" còn thiếu. lengths: độ dài thật từng cảnh quay (từ timeline) */
export async function videos(slug, { log = console.log, signal, lengths = {}, ids = null } = {}) {
  const film = readJSON(P(slug).film), sb = S.load(slug), materials = mats.mapOf(slug);
  const L = lookup(slug, sb, { lengths }), k = L.keys;
  const todo = S.allShots(sb).filter((x) => x.kind === 'ai-video' && (!ids || ids.includes(x.id)) && L.assetOf(x).image && !L.assetOf(x).video);
  if (!todo.length) return { made: [], failed: [] };
  log(`Tạo ${todo.length} video cảnh bằng OneAI (mỗi video khoảng 1 phút, ${PARALLEL} video một lúc)…`);
  const ses = await session(slug, film, { log, signal });
  const made = [], failed = [];
  let n = 0;
  try {
    await pool(todo, async (x) => {
      const seconds = media.videoSeconds((lengths[x.id] ?? x.seconds) + 0.3);
      const img = ses.st.items[k.imageKey(x)];
      const list = [await ses.ref(img.file, img.ref)];
      for (const id of (x.refs ?? []).slice(0, media.MAX_REFS.video - 1)) {
        const r = sb.refs.find((q) => q.id === id);
        if (r.material) list.push(await ses.ref(materials.get(r.material).path)); else { const a = ses.st.items[k.refKey.get(id)]; if (a) list.push(await ses.ref(a.file, a.ref)); }
      }
      const key = k.videoKey(x, seconds);
      const r = await ses.spend(media.videoCost(seconds, VIDEO_RES), `video "${x.title}"`, () => media.video(ses.cdp, { prompt: videoPrompt(sb, x), refs: list, seconds, resolution: VIDEO_RES, title: `TW Film Agent: ${film.title} · ${x.id}`, dest: path.join(S.genDir(slug), `${x.id}-${key}`), signal }));
      const v = await probe(r.file);
      const sh = path.join(S.genDir(slug), `${x.id}-${key}-tong-hop.jpg`);
      await mats.sheet(r.file, v.duration, sh, { n: 6, cols: 3, w: 640 });
      ses.put(key, { kind: 'video', of: x.id, file: r.file, sheet: sh, credits: r.credits, duration: +v.duration.toFixed(2), width: v.width, height: v.height });
      made.push({ id: x.id, key, sheet: sh, duration: +v.duration.toFixed(2) });
      log(`  ✓ (${++n}/${todo.length}) ${x.id} · ${x.title}: ${v.duration.toFixed(0)} giây`);
    }, { signal, onError: (x, e) => { failed.push(x.id); ses.fail(x.id, e); log(`  ! ${x.id} · ${x.title}: ${e.message}`); } });
  } finally { ses.close(); }
  return { made, failed };
}

/** nhạc nền OneAI theo mô tả của đạo diễn (style.music); đã có thì dùng lại. Bị từ chối → phim không nhạc, báo TW */
export async function music(slug, { log = console.log, signal, force = false } = {}) {
  const film = readJSON(P(slug).film), sb = S.load(slug);
  if (film.creative?.music !== 'oneai') return null;
  const st0 = store(slug);
  const want = one(sb.style?.music) || 'Modern cinematic corporate instrumental, gentle opening that builds to an optimistic climax, 105 BPM';
  if (!force && st0.music && exists(st0.music.file) && (st0.music.want === want || film.creative?.keepMusic)) return st0.music;
  log('Tạo nhạc nền bằng OneAI…');
  const ses = await session(slug, film, { log, signal });
  try {
    const r = await ses.spend(media.MUSIC_COST, 'nhạc nền', () => media.music(ses.cdp, { description: want, dest: path.join(S.genDir(slug), `nhac-${sha(want)}-${Date.now().toString(36)}`) }));
    ses.st.music = { file: r.file, want, sections: r.sections, at: new Date().toISOString() };
    delete ses.st.errors.music;
    save(slug, ses.st);
    log('  ✓ Đã có nhạc nền.');
    return ses.st.music;
  } catch (e) {
    if (FATAL.has(e.code) || e.aborted) throw e;
    ses.fail('music', e);
    log(`  ! Chưa tạo được nhạc nền (${e.message}) — phim dựng không có nhạc. Có thể tải nhạc riêng lên ở Sửa thông tin phim.`);
    return null;
  } finally { ses.close(); }
}

/** file nhạc nền của phim theo lựa chọn trên form: OneAI tạo / TW đưa / không */
export function musicFile(slug, film) {
  if (film.creative?.music === 'oneai') { const m = store(slug).music; return m && exists(m.file) ? m.file : null; }
  return film.creative?.music === 'file' && film.musicPath && exists(film.musicPath) ? film.musicPath : null;
}
/** bỏ lỗi cũ của các mục không còn trong bảng phân cảnh */
export function tidy(slug, sb) {
  const st = store(slug);
  const live = new Set(['music', ...(sb.refs ?? []).map((r) => r.id), ...S.allShots(sb).map((x) => x.id)]);
  for (const id of Object.keys(st.errors)) if (!live.has(id)) delete st.errors[id];
  if (fs.existsSync(storeFile(slug))) save(slug, st);
}
