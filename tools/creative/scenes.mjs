// Beta 29/12 — bảng phân cảnh của phim sáng tạo (Sự kiện, PR): kiểm tra dữ liệu AI ghi + dựng timeline theo CẢNH.
// Bảng phân cảnh nằm trong storyboard.json (cùng file với phim HDSD) nên lịch sử bản dựng (versions.mjs), khoá phạm vi khi
// sửa theo góp ý (fix-scope.mjs) và chốt quảng cáo (ad-gate.mjs) dùng lại được nguyên vẹn. Dạng dữ liệu: skill/SANG-TAO.md.
//
//   { style: { look, palette, music }, refs: [{ id, name, type, prompt, from? | material }],
//     scenes: [{ id, idea, seconds?, shots: [{ id, kind, seconds, title, prompt, motion, refs, material, from, layers, … }] }],
//     lines: [{ id }]  ← ứng dụng tự ghi: các cảnh có lời đọc, để so với script.json }
// Lời đọc của cảnh nằm ở script.json (id câu = id cảnh); cảnh không có lời thì phải có "seconds".
import path from 'node:path';
import { P, readJSON, writeJSON } from '../lib.mjs';
import { allShots, eachLayer } from '../ad-rules.mjs';
import { videoCost, videoSeconds, imageCost, VIDEO_SECONDS } from '../gen/oneai-media.mjs';

export const FPS = 30;
export const KINDS = {
  'ai-video': 'Video AI', 'ai-anh': 'Ảnh AI', 'do-hoa': 'Đồ hoạ chuyển động', 'man-hinh': 'Màn hình phần mềm', 'tu-lieu': 'Tư liệu có sẵn',
};
export const LAYERS = ['text', 'image', 'video', 'rect', 'svg', 'group', 'phone', 'tablet', 'laptop', 'window', 'callout', 'focus', 'counter', 'typing', 'cursor', 'chat', 'list', 'strap', 'particles'];
export const ANIMS = ['none', 'fade', 'up', 'down', 'left', 'right', 'pop', 'zoom', 'blur', 'wipe'];
export const LOOPS = ['float', 'pulse', 'spin', 'drift', 'glow'];
export const TRANSITIONS = ['cut', 'fade', 'zoom', 'slide-left', 'slide-up', 'wipe', 'flash', 'blur'];
export const SFX = ['click', 'typing', 'pop', 'success', 'swish'];
export const REF_TYPES = ['nguoi', 'mascot', 'boi-canh', 'vat'];
const ID = /^[a-z0-9][a-z0-9_-]{0,23}$/i;
const GAP = 0.35; // nghỉ sau mỗi câu
const PRE = 0.15;
export const MIN_SHOT = 0.8;

export { allShots, eachLayer };
const num = Number.isFinite;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** SVG do AI viết: bỏ script, sự kiện, liên kết ra ngoài — chỉ còn hình vẽ */
export function cleanSvg(s) {
  return String(s ?? '').slice(0, 60000)
    .replace(/<\s*(script|foreignObject|iframe|object|embed|image|use|a|style|animate\w*|set)\b[\s\S]*?(<\/\s*\1\s*>|\/>)/gi, '')
    .replace(/<\s*\/?\s*(script|foreignObject|iframe|object|embed|image|use|a|style|animate\w*|set)\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*'|[^\s"'>]+)/gi, '')
    .replace(/url\(\s*(['"]?)(?!#)[^)]*\)/gi, 'none');
}

/** CSS trong dữ liệu (màu, nền): không cho nạp file ngoài */
const badCss = (v) => typeof v === 'string' && /url\(|expression|@import|javascript:/i.test(v);

export const DEVICES = ['phone', 'tablet', 'laptop', 'window'];
/** hình lấy từ tư liệu thật (TW đưa hoặc bản quay phần mềm), không phải ảnh AI hay logo */
const realSrc = (v) => { const s = String(v ?? ''); return !!s && s !== 'logo' && !/^(anh|ref):/.test(s); };
/** Giao diện phần mềm phải là hình THẬT: khung thiết bị phải chiếu tư liệu, lớp vẽ thêm bên trong chỉ để chỉ dẫn hoặc che dữ liệu. */
function deviceErrors(d, at) {
  const errors = [], [sw, sh] = Array.isArray(d.screen) ? d.screen : d.type === 'phone' ? [390, 844] : d.type === 'tablet' ? [1180, 820] : [1440, 900];
  let real = false;
  eachLayer(d.children, (l, n) => {
    const b = `${at}.children[${n}]`;
    if (['image', 'video'].includes(l?.type)) {
      if (realSrc(l.src)) { if ((l.w ?? 0) >= sw * 0.9 && (l.h ?? 0) >= sh * 0.5) real = true; } else if (!l.mask) errors.push(`${b}: "${l.src}" không phải giao diện thật; trong khung thiết bị chỉ chiếu tư liệu của TW (tl…) hoặc bản quay.`);
    } else if (['text', 'typing', 'counter'].includes(l?.type) || (l?.type === 'rect' && l.fill)) {
      if (!l.mask) errors.push(`${b}: không vẽ thêm vào giao diện. Chỉ được phủ khi thay dữ liệu thật bằng dữ liệu giả hoặc gõ chữ vào ô nhập có thật: ghi "mask": true. Chữ minh hoạ thì đặt NGOÀI khung thiết bị ("callout", "text").`);
    } else if (!['cursor', 'group', 'focus', 'rect'].includes(l?.type)) errors.push(`${b}: lớp "${l?.type}" không được đặt trong khung thiết bị; giao diện phải là hình thật.`);
  });
  if (!real) errors.push(`${at}: khung thiết bị chưa chiếu giao diện thật. Đặt ảnh hoặc video tư liệu (tl…, quay) phủ màn hình; phim không có tư liệu đó thì bỏ khung thiết bị, ghi vào "missing" và kể bằng hình khác.`);
  return errors;
}

/** kiểm bảng phân cảnh. materials: Map(id → tư liệu); scriptIds: id các câu có lời. Trả { errors, warnings } */
export function validate(sb, { materials = new Map(), scriptIds = new Set(), att = () => false, compose = false } = {}) {
  const errors = [], warnings = [];
  if (!isObj(sb)) return { errors: ['storyboard.json phải là một đối tượng JSON.'], warnings };
  if (!Array.isArray(sb.scenes) || !sb.scenes.length) return { errors: ['"scenes" trống: cần ít nhất một cảnh.'], warnings };
  if (sb.scenes.length > 120) errors.push('Tối đa 120 cảnh.');
  if (!String(sb.style?.look ?? '').trim()) errors.push('"style.look" trống: mô tả phong cách hình chung cho mọi cảnh AI.');
  const refs = new Map();
  for (const [i, r] of (sb.refs ?? []).entries()) {
    const at = `refs[${i}] (${r?.id})`;
    if (!ID.test(r?.id ?? '')) { errors.push(`${at}: "id" chỉ gồm chữ không dấu, số, gạch nối, tối đa 24 ký tự.`); continue; }
    if (refs.has(r.id)) errors.push(`${at}: trùng id.`);
    refs.set(r.id, r);
    if (!REF_TYPES.includes(r.type)) errors.push(`${at}: "type" phải là ${REF_TYPES.join(' | ')}.`);
    if (r.material) { const m = materials.get(r.material); if (!m) errors.push(`${at}: không có tư liệu "${r.material}".`); else if (m.kind !== 'image') errors.push(`${at}: ảnh tham chiếu phải là tư liệu ảnh.`); }
    else if (r.from && materials.get(r.from)?.kind !== 'image') errors.push(`${at}: "from" phải là một tư liệu ảnh (không có ảnh "${r.from}").`);
    if (!r.material && !String(r.prompt ?? '').trim()) errors.push(`${at}: cần "prompt" (mô tả để tạo ảnh chuẩn) hoặc "material" (ảnh TW đưa).`);
  }
  const src = (v, at, want) => {
    const s = String(v ?? '');
    if (s === 'logo') { if (want === 'video') errors.push(`${at}: logo không phải video.`); return; }
    if (s.startsWith('att/')) { if (!att(s)) errors.push(`${at}: không có file đính kèm "${s}".`); return; }
    if (s.startsWith('anh:') || s.startsWith('ref:')) { // ảnh AI của một cảnh quay / ảnh nhân vật chuẩn
      const id = s.slice(4);
      if (want === 'video') errors.push(`${at}: "${s}" là ảnh, dùng lớp "image".`);
      else if (s.startsWith('ref:') ? !refs.has(id) : !allShots(sb).some((x) => x.id === id && x.kind.startsWith('ai-'))) errors.push(`${at}: không có "${s}".`);
      return;
    }
    const m = materials.get(s);
    if (!m) errors.push(`${at}: không có tư liệu "${s}" (xem danh sách tư liệu; ảnh AI dùng "anh:<id cảnh quay>", nhân vật chuẩn dùng "ref:<id>").`);
    else if (want && m.kind !== want) errors.push(`${at}: "${s}" là ${m.kind === 'video' ? 'video' : 'ảnh'}, dùng lớp "${m.kind}".`);
  };
  const seen = new Set();
  const say = new Set();
  for (const [i, s] of sb.scenes.entries()) {
    const at = `scenes[${i}] (${s?.id})`;
    if (!ID.test(s?.id ?? '')) { errors.push(`${at}: "id" chỉ gồm chữ không dấu, số, gạch nối, tối đa 24 ký tự.`); continue; }
    if (seen.has(s.id)) errors.push(`${at}: trùng id.`);
    seen.add(s.id);
    const spoken = scriptIds.has(s.id);
    if (spoken) say.add(s.id);
    else if (!(num(s.seconds) && s.seconds >= 1 && s.seconds <= 20)) errors.push(`${at}: cảnh không có lời đọc cần "seconds" từ 1 tới 20.`);
    if (!Array.isArray(s.shots) || !s.shots.length) { errors.push(`${at}: "shots" trống.`); continue; }
    if (s.shots.length > 8) errors.push(`${at}: tối đa 8 cảnh quay trong một cảnh; tách câu dài thành nhiều cảnh.`);
    for (const [k, x] of s.shots.entries()) {
      const a = `${s.id}.shots[${k}] (${x?.id})`;
      if (!ID.test(x?.id ?? '')) { errors.push(`${a}: "id" không hợp lệ.`); continue; }
      if (seen.has(x.id)) errors.push(`${a}: trùng id với cảnh/cảnh quay khác.`);
      seen.add(x.id);
      if (!KINDS[x.kind]) { errors.push(`${a}: "kind" phải là ${Object.keys(KINDS).join(' | ')}.`); continue; }
      if (!(num(x.seconds) && x.seconds >= MIN_SHOT && x.seconds <= 20)) errors.push(`${a}: "seconds" (độ dài dự kiến) từ ${MIN_SHOT} tới 20.`);
      if (!String(x.title ?? '').trim()) errors.push(`${a}: "title" trống (tóm tắt hình bằng tiếng Việt cho TW duyệt).`);
      if (x.kind.startsWith('ai-')) {
        if (!String(x.prompt ?? '').trim()) errors.push(`${a}: "prompt" trống.`);
        if (x.kind === 'ai-video' && !String(x.motion ?? '').trim()) errors.push(`${a}: "motion" trống (chuyển động trong video).`);
        if (x.kind === 'ai-video' && x.seconds > VIDEO_SECONDS[1]) errors.push(`${a}: video AI tối đa ${VIDEO_SECONDS[1]} giây; chia thành nhiều cảnh quay.`);
      }
      if ((x.refs ?? []).length > 5) errors.push(`${a}: tối đa 5 ảnh tham chiếu.`);
      for (const r of x.refs ?? []) if (!refs.has(r)) errors.push(`${a}: không có nhân vật/bối cảnh "${r}" trong "refs".`);
      if (x.kind === 'tu-lieu') { if (!x.material) errors.push(`${a}: cảnh tư liệu cần "material".`); else src(x.material, a); }
      if (x.kind === 'man-hinh' && x.material) src(x.material, a);
      if (x.screens != null && !Array.isArray(x.screens)) errors.push(`${a}: "screens" là mảng id tư liệu giao diện thật, ví dụ ["tl3"].`);
      else for (const m of x.screens ?? []) if (!realSrc(m)) errors.push(`${a}: "screens" chỉ nhận tư liệu giao diện thật, không nhận "${m}".`); else src(m, a);
      if (x.kind === 'man-hinh' && !x.material && !x.screens?.length && !(x.layers ?? []).length) errors.push(`${a}: cảnh màn hình phần mềm phải có giao diện thật: ghi "material" hoặc "screens" (id tư liệu). Không có tư liệu thì đổi sang "ai-video" kể bằng hành động, ghi màn hình cần có vào "missing".`);
      if (x.blur != null && !(num(x.blur) && x.blur >= 0 && x.blur <= 40)) errors.push(`${a}: "blur" từ 0 tới 40.`);
      if (x.from != null && !(num(x.from) && x.from >= 0)) errors.push(`${a}: "from" là giây bắt đầu trong tư liệu.`);
      if (x.transition != null && !TRANSITIONS.includes(x.transition)) errors.push(`${a}: "transition" phải là ${TRANSITIONS.join(' | ')}.`);
      if (x.bg != null && (!isObj(x.bg) || badCss(x.bg.fill))) errors.push(`${a}: "bg" dạng { "fill": "…" } | { "mesh": ["#…", …] } | { "image": "…", "blur": 0–40, "dim": 0–1 }.`);
      if (x.bg?.image) src(x.bg.image, `${a}.bg`, 'image');
      for (const e of x.sfx ?? []) if (!SFX.includes(e?.name)) errors.push(`${a}: "sfx.name" phải là ${SFX.join(' | ')}.`);
      if ((x.layers ?? []).length > 60) errors.push(`${a}: tối đa 60 lớp hình.`);
      eachLayer(x.layers, (l, n) => {
        const b = `${a}.layers[${n}]`;
        if (!LAYERS.includes(l?.type)) { errors.push(`${b}: "type" phải là ${LAYERS.join(' | ')}.`); return; }
        for (const f of ['x', 'y', 'w', 'h', 'size', 'rotate', 'opacity']) if (l[f] != null && !num(l[f])) errors.push(`${b}: "${f}" phải là số.`);
        for (const f of ['color', 'fill', 'stroke', 'background']) if (badCss(l[f])) errors.push(`${b}: "${f}" không được nạp file ngoài.`);
        for (const f of ['in', 'out']) if (l[f] != null && !ANIMS.includes(l[f])) errors.push(`${b}: "${f}" phải là ${ANIMS.join(' | ')}.`);
        if (l.loop != null && !LOOPS.includes(l.loop)) errors.push(`${b}: "loop" phải là ${LOOPS.join(' | ')}.`);
        for (const f of ['at', 'until']) if (l[f] != null && !num(l[f]) && !(isObj(l[f]) && typeof l[f].cue === 'string')) errors.push(`${b}: "${f}" là số giây hoặc { "cue": "cụm từ trong lời đọc" }.`);
        if (l.keys != null && (!Array.isArray(l.keys) || l.keys.some((q) => !num(q?.t)))) errors.push(`${b}: "keys" là mảng { "t": giây, x|y|scale|rotate|opacity… }.`);
        if (l.type === 'image' || l.type === 'video') { src(l.src, b, l.type); if (l.fit != null && !['cover', 'contain'].includes(l.fit)) errors.push(`${b}: "fit" phải là cover | contain.`); }
        if (DEVICES.includes(l.type)) errors.push(...deviceErrors(l, b));
        if (l.type === 'callout' && !(Array.isArray(l.to) && l.to.length === 2 && l.to.every(num))) errors.push(`${b}: "to" là điểm cần chỉ vào: [x, y].`);
        if (l.type === 'focus' && !(num(l.w) && num(l.h))) errors.push(`${b}: cần "w", "h" của vùng làm nổi.`);
        if (l.avatar) src(l.avatar, b, 'image');
        if (l.type === 'svg' && !/<svg[\s>]/i.test(String(l.svg ?? ''))) errors.push(`${b}: "svg" phải là mã <svg>…</svg>.`);
        if (['text', 'typing', 'callout'].includes(l.type) && !String(l.text ?? '').trim()) errors.push(`${b}: "text" trống.`);
        if (l.type === 'counter' && !num(l.to)) errors.push(`${b}: "to" phải là số.`);
        if (l.type === 'chat' && !(Array.isArray(l.messages) && l.messages.length)) errors.push(`${b}: "messages" trống.`);
        if (l.type === 'list' && !(Array.isArray(l.items) && l.items.length)) errors.push(`${b}: "items" trống.`);
        if (l.type === 'strap' && !String(l.name ?? '').trim()) errors.push(`${b}: "name" trống.`);
      });
      if (compose && ['do-hoa', 'man-hinh'].includes(x.kind) && !(x.layers ?? []).length && !x.material) errors.push(`${a}: cảnh ${KINDS[x.kind].toLowerCase()} chưa có lớp hình nào.`);
    }
  }
  const missing = [...scriptIds].filter((id) => !say.has(id));
  if (missing.length) errors.push(`Các câu lời đọc chưa có cảnh: ${missing.join(', ')}.`);
  return { errors, warnings };
}

/** tỷ lệ thời lượng (0–1) là chuyển động thật: video AI, video tư liệu, video quay phần mềm chiếu toàn khung */
export function liveShare(shots) {
  let live = 0, all = 0;
  for (const x of shots ?? []) { const d = x.end - x.start; all += d; if (x.kind === 'ai-video' || x.media?.type === 'video') live += d; }
  return all ? live / all : 0;
}

/** dự toán credit của bảng phân cảnh: { images, videos, music, total } — chưa trừ phần đã tạo */
export function estimate(sb, { imageRes = '2K', videoRes = '1080p', music = true } = {}) {
  const shots = allShots(sb).filter((x) => String(x.kind).startsWith('ai-'));
  const refs = (sb?.refs ?? []).filter((r) => !r.material);
  const images = (shots.length + refs.length) * imageCost(imageRes);
  const videos = shots.filter((x) => x.kind === 'ai-video').reduce((n, x) => n + videoCost(videoSeconds((x.seconds ?? 5) + 0.5), videoRes), 0);
  const m = music ? 4.2 : 0;
  return { images, videos, music: m, total: Math.round((images + videos + m) * 10) / 10, imageCount: shots.length + refs.length, videoCount: shots.filter((x) => x.kind === 'ai-video').length };
}

const fold = (s) => String(s ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** giây (tính từ lúc bắt đầu đọc) mà cụm từ được đọc tới — ước theo vị trí chữ trong câu; không thấy → null */
export function cueTime(text, cue, vdur) {
  const t = fold(text), c = fold(cue);
  if (!t || !c) return null;
  const i = ` ${t} `.indexOf(` ${c} `);
  return i < 0 ? null : (i / t.length) * vdur;
}

/** dựng timeline phim theo cảnh. voiceOf: id câu → { file, duration }; textOf: id câu → lời; assetOf(shot) → { video?, image? } */
export function layout(sb, { voiceOf, textOf, outro = 0, assetOf = () => ({}), refOf = () => null, materials = new Map(), keepSlots = null }) {
  const byId = new Map(allShots(sb).map((x) => [x.id, x]));
  // "anh:<cảnh quay>", "ref:<nhân vật>" → file ảnh AI đã tạo (chưa tạo thì bỏ trống lớp đó)
  const srcOf = (v) => { const q = String(v ?? ''); return q.startsWith('anh:') ? assetOf(byId.get(q.slice(4)) ?? {}).image?.src ?? null : q.startsWith('ref:') ? refOf(q.slice(4)) : q; };
  let t = 0;
  const lines = [], shots = [], sfx = [], warnings = [];
  for (const s of sb.scenes) {
    const v = voiceOf[s.id];
    const start = t;
    const pre = v ? (num(s.pre) ? Math.max(0, Math.min(5, s.pre)) : PRE) : 0;
    let slot = v ? Math.max(pre + v.duration + GAP + (num(s.hold) ? Math.max(0, Math.min(10, s.hold)) : 0), num(s.seconds) && s.min ? s.seconds : 0) : s.seconds;
    const old = keepSlots?.[s.id];
    if (old && v && pre + v.duration + 0.15 <= old && slot <= old + 1e-6) slot = old; // "chỉ sửa giọng": câu mới còn vừa chỗ cũ → giữ hình
    slot = Math.max(slot, s.shots.length * MIN_SHOT);
    // chia thời gian: mốc "cue" (cụm từ trong lời) thắng, còn lại chia theo tỷ lệ "seconds"
    const n = s.shots.length;
    const cut = new Array(n + 1).fill(null);
    cut[0] = 0; cut[n] = slot;
    for (let i = 1; i < n; i++) {
      if (!s.shots[i].cue || !v) continue;
      const c = cueTime(textOf[s.id], s.shots[i].cue, v.duration);
      if (c == null) warnings.push(`${s.shots[i].id}: không thấy cụm "${s.shots[i].cue}" trong lời đọc của ${s.id} — chia theo tỷ lệ.`);
      else cut[i] = pre + c;
    }
    for (let i = 0; i < n;) {
      let j = i + 1;
      while (cut[j] == null) j++;
      const w = s.shots.slice(i, j).map((x) => Math.max(0.1, +x.seconds || 1)), sum = w.reduce((a, b) => a + b, 0), span = cut[j] - cut[i];
      let acc = cut[i];
      for (let k = i; k < j - 1; k++) { acc += (w[k - i] / sum) * span; cut[k + 1] = acc; }
      i = j;
    }
    for (let i = 1; i < n; i++) cut[i] = Math.max(cut[i], cut[i - 1] + MIN_SHOT);
    for (let i = n - 1; i > 0; i--) cut[i] = Math.min(cut[i], cut[i + 1] - MIN_SHOT);
    for (const [i, x] of s.shots.entries()) {
      const a = start + cut[i], b = start + cut[i + 1], dur = b - a;
      // mốc thời gian của lớp hình: giây tính từ đầu cảnh quay; { cue } đổi ra giây theo lời đọc
      const time = (q) => {
        if (num(q)) return +q.toFixed(3);
        if (!isObj(q)) return undefined;
        const c = v ? cueTime(textOf[s.id], q.cue, v.duration) : null;
        if (c == null) { warnings.push(`${x.id}: không thấy cụm "${q.cue}" trong lời đọc của ${s.id}.`); return undefined; }
        return +Math.max(0, Math.min(dur - 0.2, pre + c - cut[i] + (num(q.off) ? q.off : 0))).toFixed(3);
      };
      const live = (l) => !['image', 'video'].includes(l.type) || !!srcOf(l.src);
      const fix = (l) => ({ ...l, at: time(l.at), until: time(l.until),
        ...(l.messages ? { messages: l.messages.map((m) => ({ ...m, at: time(m.at) })) } : {}),
        ...(l.items ? { items: l.items.map((m) => (isObj(m) ? { ...m, at: time(m.at) } : m)) } : {}),
        ...(l.type === 'svg' ? { svg: cleanSvg(l.svg) } : {}),
        ...(l.type === 'video' && materials.get(l.src) ? { dur: materials.get(l.src).duration } : {}),
        ...(l.src ? { src: srcOf(l.src) } : {}), ...(l.avatar ? { avatar: srcOf(l.avatar) } : {}),
        ...(l.children ? { children: l.children.filter(live).map(fix) } : {}) });
      const m = x.material ? materials.get(x.material) : null;
      const as = assetOf(x);
      const media = x.kind.startsWith('ai-')
        ? (x.kind === 'ai-video' && as.video ? { type: 'video', src: as.video.src, dur: as.video.duration, from: Math.max(0, Math.min(num(x.from) ? x.from : 0, as.video.duration - dur)) } : as.image ? { type: 'image', src: as.image.src } : null)
        : m ? { type: m.kind, src: x.material, dur: m.duration, from: x.from ?? 0, w: m.width, h: m.height, fit: x.kind === 'man-hinh' ? 'contain' : 'cover' } : null;
      if (media?.type === 'video' && media.dur) {
        const have = media.dur - media.from;
        // thiếu một chút thì phát chậm lại (tối đa 25%), thiếu nhiều thì giữ khung cuối
        media.rate = have >= dur ? Math.min(+x.rate || 1, have / dur) : Math.max(0.75, have / dur);
      }
      shots.push({ id: x.id, scene: s.id, kind: x.kind, start: +a.toFixed(3), end: +b.toFixed(3), media, cam: x.cam ?? null, bg: x.bg ? { ...x.bg, ...(x.bg.image ? { image: srcOf(x.bg.image) } : {}) } : null, dim: num(x.dim) ? x.dim : 0, blur: num(x.blur) ? x.blur : 0,
        transition: x.transition ?? (shots.length ? 'cut' : 'fade'), sound: num(x.sound) ? Math.max(0, Math.min(0.6, x.sound)) : 0, layers: (x.layers ?? []).filter(live).map(fix) });
      for (const e of x.sfx ?? []) { const at = time(e.at) ?? 0; sfx.push({ name: e.name, t: +(a + at).toFixed(3), vol: num(e.vol) ? Math.max(0, Math.min(1, e.vol)) : 0.35 }); }
    }
    if (v) lines.push({ id: s.id, start: +start.toFixed(3), end: +(start + slot).toFixed(3), voice: +(start + pre).toFixed(3), vdur: v.duration, rate: 1, srcLen: 0, hold: null, file: v.file });
    t += slot;
  }
  const bodyEnd = t, total = t + outro;
  return { tl: { mode: 'scenes', fps: FPS, total, frames: Math.round(total * FPS), intro: 0, outro, bodyEnd, lines, shots, sfx: sfx.sort((a, b) => a.t - b.t), cards: {}, runs: [], blur: [], highlights: [], palette: sb.style?.palette ?? [] }, warnings };
}

/** lời đọc theo thứ tự cảnh: "say" ghi ngay trong cảnh thắng câu đang có ở script.json; cảnh không có cả hai = cảnh không lời */
export function linesOf(sb, script = []) {
  const old = new Map((script ?? []).map((l) => [l.id, l]));
  return (sb?.scenes ?? []).flatMap((s) => {
    const text = String(s.say ?? '').replace(/\s+/g, ' ').trim();
    if (text) return [{ id: s.id, text, ...(String(s.read ?? '').trim() ? { say: String(s.read).replace(/\s+/g, ' ').trim() } : {}) }];
    return s.say === undefined && old.has(s.id) ? [old.get(s.id)] : [];
  });
}

/** ghi lại storyboard kèm "lines" (các cảnh có lời) để nơi khác so với script.json */
export function save(slug, sb) {
  const ids = new Set((readJSON(P(slug).script, { lines: [] }).lines ?? []).map((l) => l.id));
  sb.lines = (sb.scenes ?? []).filter((s) => ids.has(s.id)).map((s) => ({ id: s.id }));
  writeJSON(P(slug).storyboard, sb);
  return sb;
}
export const load = (slug) => readJSON(P(slug).storyboard, null);
export const genDir = (slug) => path.join(P(slug).dir, 'gen');
