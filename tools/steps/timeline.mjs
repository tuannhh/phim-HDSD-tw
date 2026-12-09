// Dựng timeline của phim: khớp từng câu lời đọc với đoạn quay màn hình (bản JS của build.py đã dùng cho phim Zimbra).
// Không mã hoá lại video: Remotion đọc thẳng video nguồn theo "runs" (đoạn chạy/giữ khung), làm mờ vùng nhạy cảm
// ngay lúc render → bỏ được 2 lượt mã hoá trung gian (nhanh hơn nhiều trên máy yếu).
//
// Vào : storyboard.json (AI lập), voice/manifest.json, brand.json (độ dài intro/outro), source info
// Ra  : public/timeline.json
import path from 'node:path';
import { P, readJSON, writeJSON } from '../lib.mjs';
import { resolveRel } from '../attachments.mjs';

export const FPS = 30;
const W = 1920, H = 1080; // khung dựng; xuất 2K/4K bằng hệ số phóng khi render

/** kiểm tra storyboard; trả danh sách lỗi (chuỗi tiếng Việt) — AI đọc để tự sửa */
export const CARD_TYPES = ['lower-third', 'steps', 'callout', 'notes', 'recap', 'picture'];
/** att(rel) → true nếu "att/…" là file đính kèm có thật của phim (ảnh TW gửi kèm góp ý) */
export function validate(sb, { voiceIds, src, att = () => true }) {
  const err = [];
  const box4 = (b) => Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(v));
  if (!box4(sb.app)) err.push('"app" phải là [x0,y0,x1,y1] (vùng ứng dụng trong khung nguồn).');
  else if (sb.app[2] <= sb.app[0] || sb.app[3] <= sb.app[1] || sb.app[2] > src.width + 1 || sb.app[3] > src.height + 1) err.push(`"app" ${JSON.stringify(sb.app)} nằm ngoài khung nguồn ${src.width}x${src.height}.`);
  if (!Array.isArray(sb.lines) || !sb.lines.length) err.push('"lines" trống.');
  const cards = sb.cards ?? {};
  for (const [i, L] of (sb.lines ?? []).entries()) {
    const at = `lines[${i}] (${L.id})`;
    if (!voiceIds.has(L.id)) err.push(`${at}: id không có trong script.json.`);
    const segs = L.segs ?? [];
    if (!segs.length && !Number.isFinite(L.hold)) err.push(`${at}: cần "segs" [[a,b],…] hoặc "hold": giây.`);
    for (const s of segs) if (!(Array.isArray(s) && s[1] > s[0] && s[0] >= 0 && s[1] <= src.duration + 0.05)) err.push(`${at}: đoạn ${JSON.stringify(s)} sai (a<b, trong 0–${src.duration.toFixed(2)}s).`);
    if (Number.isFinite(L.hold) && (L.hold < 0 || L.hold > src.duration)) err.push(`${at}: hold ${L.hold} ngoài video.`);
    if (L.card && !cards[L.card]) err.push(`${at}: thẻ "${L.card}" chưa khai báo trong "cards".`);
    for (const k of L.cam ?? []) if (!(Array.isArray(k.at) && k.at.length === 3) || (!('src' in k) && !('dt' in k))) err.push(`${at}: cam cần {"src"|"dt", "at":[cx,cy,zoom]}.`);
    for (const h of L.hl ?? []) if (!box4(h.box)) err.push(`${at}: highlight cần "box":[x0,y0,x1,y1].`);
  }
  for (const [k, c] of Object.entries(cards)) {
    if (!CARD_TYPES.includes(c?.type)) err.push(`cards.${k}: "type" phải là ${CARD_TYPES.join(' | ')}.`);
    if (c?.type === 'picture' && !c.image) err.push(`cards.${k}: thẻ picture cần "image": "att/…" (ảnh TW gửi kèm).`);
    if (c?.image != null && (!/^att\/.+\.(png|jpe?g|webp|svg)$/i.test(String(c.image)) || !att(String(c.image)))) err.push(`cards.${k}: "image" ${JSON.stringify(c.image)} không phải ảnh đính kèm có thật (dạng "att/<lần gửi>/<tên>.png").`);
    if (c?.pos != null && !(Array.isArray(c.pos) && c.pos.length === 2 && c.pos.every(Number.isFinite))) err.push(`cards.${k}: "pos" phải là [trái, trên] theo khung 1920×1080.`);
  }
  const sl = sb.stepLabel;
  if (sl != null) {
    if (typeof sl !== 'object' || Array.isArray(sl)) err.push('"stepLabel" phải là { "pos": "top" | "bottom", "stack": true | false }.');
    else {
      if (sl.pos != null && !['top', 'bottom'].includes(sl.pos)) err.push('stepLabel.pos phải là "top" (góc trên trái) hoặc "bottom" (dưới trái).');
      if (sl.stack != null && typeof sl.stack !== 'boolean') err.push('stepLabel.stack phải là true (tách 2 dòng: trường hợp ở trên, bước ở dưới) hoặc false.');
    }
  }
  for (const [i, b] of (sb.blur ?? []).entries()) if (!(Array.isArray(b.box) && b.box.length === 4 && Array.isArray(b.t) && b.t.length === 2)) err.push(`blur[${i}]: cần {"box":[x,y,w,h],"t":[a,b]}.`);
  return err;
}

export function build(slug, { brand, src, keepSlots = null, manifest = null }) {
  // keepSlots: { id: độ dài slot cũ } — "chỉ sửa giọng": câu mới vẫn vừa slot cũ thì giữ nguyên hình
  const p = P(slug);
  const sb = readJSON(p.storyboard);
  // manifest: độ dài ước lượng khi lời đọc chưa sinh xong (AI kiểm tra kế hoạch hình song song với VieNeu)
  const man = manifest ?? readJSON(path.join(p.voice, 'manifest.json'));
  const voiceOf = Object.fromEntries(man.lines.map((l) => [l.id, l]));
  const errs = validate(sb, { voiceIds: new Set(Object.keys(voiceOf)), src, att: (r) => !!resolveRel(slug, r) });
  if (errs.length) throw Object.assign(new Error(`storyboard.json chưa đúng:\n- ${errs.join('\n- ')}`), { errors: errs });

  const GAP = sb.gap ?? 0.4;
  // 1) lịch: intro → các câu → outro
  let t = brand.intro;
  const lines = [];
  for (const L of sb.lines) {
    const d = voiceOf[L.id].duration;
    const pre = L.pre ?? 0;
    let slot = d + GAP + pre + (L.post ?? 0);
    const segs = L.segs ?? [];
    const srclen = segs.reduce((a, [x, y]) => a + (y - x), 0);
    const maxrate = L.maxrate ?? 2.2;
    if (srclen > 0 && srclen / slot > maxrate) slot = srclen / maxrate; // video dài quá → kéo dài slot, không tua quá nhanh
    slot = Math.max(slot, L.min ?? 0);
    const old = keepSlots?.[L.id];
    if (old && d + pre + 0.15 <= old && slot <= old + 1e-6) slot = old;
    let rate = srclen ? Math.max(1, srclen / slot) : 1;
    if (L.fit && srclen) rate = srclen / slot; // trải đều đoạn video trên cả slot
    lines.push({ id: L.id, start: t, end: t + slot, voice: t + pre, vdur: d, rate, srclen, segs, hold: L.hold ?? null,
      chip: L.chip ?? null, case: L.case ?? null, card: L.card ?? null, cam: L.cam ?? [], hl: L.hl ?? [], file: voiceOf[L.id].file });
    t += slot;
  }
  const bodyEnd = t, total = t + brand.outro, NF = Math.round(total * FPS);

  // 2) bản đồ frame phim → thời điểm nguồn
  const srcmap = new Float64Array(NF), lineidx = new Int32Array(NF).fill(-1);
  const first = sb.lines[0].hold ?? sb.lines[0].segs?.[0]?.[0] ?? 0;
  srcmap.fill(first);
  for (const [li, L] of lines.entries()) {
    const f0 = Math.round(L.start * FPS), f1 = Math.min(Math.round(L.end * FPS), NF);
    for (let k = f0; k < f1; k++) {
      lineidx[k] = li;
      if (L.segs.length) {
        const pp = ((k - f0) / FPS) * L.rate;
        let acc = 0, s = L.segs[L.segs.length - 1][1] - 1 / FPS;
        for (const [a, b] of L.segs) { if (pp < acc + (b - a)) { s = a + (pp - acc); break; } acc += b - a; }
        srcmap[k] = s;
      } else srcmap[k] = L.hold ?? (k > 0 ? srcmap[k - 1] : first);
    }
  }
  const fb = Math.round(bodyEnd * FPS);
  for (let k = fb; k < NF; k++) srcmap[k] = srcmap[fb - 1];

  // 3) camera: đích (tâm, zoom) → (tâm, tỉ lệ phóng S) kẹp trong vùng ứng dụng NGAY TẠI ĐÍCH, rồi mới làm mượt
  //    bằng lò xo tới hạn trên (x, y, log S) — chuyển máy mềm, không khựng khi chạm mép (bài học bản v3 → v4 Zimbra)
  const APP = sb.app;
  const FULL = [(APP[0] + APP[2]) / 2, (APP[1] + APP[3]) / 2, 1];
  const S_MIN = Math.max(W / (APP[2] - APP[0]), H / (APP[3] - APP[1]));
  const ZOOM = sb.zoom ?? 0.9; // quy chuẩn: zoom vừa phải
  const target = (li, s, el) => {
    if (li < 0 || !lines[li].cam.length) return FULL;
    let cur = lines[li].cam[0].at;
    for (const kf of lines[li].cam) if (('dt' in kf && el >= kf.dt - 1e-6) || ('src' in kf && s >= kf.src - 1e-6)) cur = kf.at;
    return cur;
  };
  const toView = ([cx, cy, z]) => {
    const S = Math.max(S_MIN, z * ZOOM * S_MIN);
    const hw = W / 2 / S, hh = H / 2 / S;
    return [Math.min(Math.max(cx, APP[0] + hw), APP[2] - hw), Math.min(Math.max(cy, APP[1] + hh), APP[3] - hh), Math.log(S)];
  };
  const cam = new Array(NF);
  let pos = toView(FULL), vel = [0, 0, 0];
  const omega = 2 * Math.PI * 0.8, dt = 1 / FPS;
  for (let k = 0; k < NF; k++) {
    const li = lineidx[k];
    const el = li >= 0 ? k / FPS - lines[li].start : 0;
    const tgt = toView(target(li, srcmap[k], el));
    for (let i = 0; i < 3; i++) {
      const acc = omega * omega * (tgt[i] - pos[i]) - 2 * omega * vel[i];
      vel[i] += acc * dt; pos[i] += vel[i] * dt;
    }
    cam[k] = [+pos[0].toFixed(2), +pos[1].toFixed(2), +Math.exp(pos[2]).toFixed(4)];
  }

  // 4) đoạn video: gom frame liên tiếp cùng kiểu (chạy đều / giữ khung)
  const runs = [];
  for (let k = 0; k < NF;) {
    const s0 = srcmap[k];
    if (k + 1 < NF && Math.abs(srcmap[k + 1] - s0) > 1e-9) {
      const step = srcmap[k + 1] - s0;
      let j = k + 1;
      while (j + 1 < NF && Math.abs(srcmap[j + 1] - srcmap[j] - step) < 1e-6) j++;
      if (step > 0) { runs.push({ f: k, n: j - k + 1, src: +s0.toFixed(4), rate: +(step * FPS).toFixed(5) }); k = j + 1; continue; }
    }
    let j = k;
    while (j + 1 < NF && Math.abs(srcmap[j + 1] - s0) < 1e-9) j++;
    runs.push({ f: k, n: j - k + 1, src: +s0.toFixed(4), rate: 0 });
    k = j + 1;
  }

  // 5) SFX, highlight theo thời điểm nguồn → thời điểm phim (lần đầu frame của câu chạm tới thời điểm đó)
  const srcToOut = (ts, li = null) => {
    const a = li == null ? 0 : Math.round(lines[li].start * FPS), b = li == null ? NF : Math.round(lines[li].end * FPS);
    let prev = null;
    for (let k = a; k < b; k++) {
      if (lineidx[k] < 0 || !lines[lineidx[k]].segs.length) { prev = null; continue; }
      if (prev != null && srcmap[prev] < ts && ts <= srcmap[k] + 1e-6) return k / FPS;
      prev = k;
    }
    return null;
  };
  const sfx = [];
  for (const e of sb.sfx_src ?? []) { const o = srcToOut(e.src); if (o != null) sfx.push({ name: e.name, t: +(o + (e.off ?? 0)).toFixed(3), vol: e.vol ?? 1 }); }
  for (const [a0, b0] of sb.typing_src ?? []) {
    const a = srcToOut(a0), b = srcToOut(b0);
    if (a == null || b == null) continue;
    for (let x = a; x < b - 0.3; x += 1.4) sfx.push({ name: 'typing', t: +x.toFixed(3), vol: 0.35, dur: Math.min(1.4, b - x) });
  }
  const highlights = [];
  for (const [li, L] of lines.entries())
    for (const h of L.hl) {
      let a = h.src ? srcToOut(h.src[0], li) : null, b = h.src ? srcToOut(h.src[1], li) : null;
      a = a ?? L.start + 0.3; b = b ?? L.end - 0.1;
      highlights.push({ box: h.box, start: +a.toFixed(3), end: +b.toFixed(3), label: h.label ?? null });
    }

  const tl = {
    fps: FPS, total, frames: NF, intro: brand.intro, outro: brand.outro, bodyEnd, app: APP,
    src: { w: src.width, h: src.height },
    lines: lines.map(({ cam: _c, hl: _h, segs: _s, srclen, ...L }) => ({ ...L, srcLen: +srclen.toFixed(2) })),
    cards: sb.cards ?? {}, runs, blur: (sb.blur ?? []).map((b) => ({ box: b.box, t: b.t })),
    srcmap: Array.from(srcmap, (v) => +v.toFixed(3)),
    sfx: sfx.sort((a, b) => a.t - b.t), highlights, camera: cam,
    stepLabel: sb.stepLabel ? { pos: sb.stepLabel.pos ?? 'top', stack: !!sb.stepLabel.stack } : null,
  };
  writeJSON(p.timeline, tl, false);
  return { total, bodyEnd, lines: lines.map((L) => ({ id: L.id, start: +L.start.toFixed(2), end: +L.end.toFixed(2), vdur: L.vdur, src: +L.srclen.toFixed(1), rate: +L.rate.toFixed(2) })) };
}
