import React, { createContext, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AbsoluteFill, Audio, Easing, Freeze, Img, interpolate, OffthreadVideo, random, Sequence, spring, useCurrentFrame, useVideoConfig,
} from 'remotion';
import { FONT_BODY, FONT_TITLE, type Film } from './theme';
import { useFonts } from './fonts';

// Phim Sự kiện, PR (Beta 29/12): dựng theo CẢNH từ bảng phân cảnh (tools/creative/scenes.mjs → timeline.shots).
//   Mỗi cảnh quay = nền (video/ảnh AI, tư liệu, màu) + các LỚP HÌNH khai bằng dữ liệu (chữ, khung điện thoại, con trỏ, số chạy…).
//   AI chỉ ghi dữ liệu, không viết mã; mọi chữ, giao diện, con số do phần này vẽ nên luôn đúng chính tả, nét.
//   Dạng dữ liệu từng lớp: skill/SANG-TAO.md mục "Lớp hình" — sửa ở đây thì sửa cả tài liệu và tools/creative/scenes.mjs (LAYERS).

type Num = number;
type Key = { t: Num; x?: Num; y?: Num; scale?: Num; rotate?: Num; opacity?: Num; blur?: Num; w?: Num; h?: Num; rx?: Num; ry?: Num };
export type Layer = {
  type: string; x?: Num; y?: Num; w?: Num; h?: Num; anchor?: 'center'; at?: Num; until?: Num; in?: string; out?: string; inDur?: Num; outDur?: Num;
  rotate?: Num; scale?: Num; opacity?: Num; blur?: Num; loop?: string; keys?: Key[]; radius?: Num; shadow?: boolean | string; tilt?: [Num, Num];
  text?: string; size?: Num; weight?: Num; color?: string; align?: 'left' | 'center' | 'right'; line?: Num; split?: 'word' | 'line' | 'char'; stagger?: Num; upper?: boolean;
  mark?: { text: string; color?: string; bg?: string }[]; gradient?: string[]; fill?: string; stroke?: string; strokeW?: Num; pad?: Num; spacing?: Num;
  src?: string; fit?: 'cover' | 'contain'; view?: { t: Num; box: [Num, Num, Num, Num] }[]; from?: Num; rate?: Num; dur?: Num; circle?: boolean;
  svg?: string; draw?: Num; mask?: boolean; dim?: Num; notch?: boolean; children?: Layer[]; screen?: [Num, Num]; body?: string; title?: string; url?: string;
  to?: Num | [Num, Num]; decimals?: Num; prefix?: string; suffix?: string; cps?: Num; caret?: boolean;
  path?: { t: Num; x: Num; y: Num; click?: boolean }[]; touch?: boolean;
  messages?: { from?: 'me' | 'them'; name?: string; text: string; at?: Num; typing?: boolean }[]; avatar?: string; accent?: string; dark?: boolean;
  items?: ({ title?: string; text?: string; icon?: string; at?: Num } | string)[]; style?: string; gap?: Num;
  name?: string; role?: string; count?: Num; kind?: string; seed?: string;
};
type Media = { type: 'video' | 'image'; src: string; dur?: Num; from?: Num; rate?: Num; w?: Num; h?: Num; fit?: 'cover' | 'contain' } | null;
export type Shot = {
  id: string; scene: string; kind: string; start: Num; end: Num; media: Media; cam?: { from?: Num; to?: Num; x?: Num; y?: Num } | null;
  bg?: { fill?: string; mesh?: string[]; image?: string; blur?: Num; dim?: Num } | null; dim?: Num; blur?: Num; transition?: string; sound?: Num; layers: Layer[];
};
export type ScenesProps = {
  base: string;
  film: Film & { aiLabel?: boolean };
  tl: { fps: Num; total: Num; frames: Num; outro: Num; bodyEnd: Num; lines: { id: string; start: Num; end: Num; voice: Num; vdur: Num; file: string }[]; shots: Shot[]; sfx: { name: string; t: Num; vol?: Num }[]; palette?: string[]; sizes?: Record<string, [Num, Num]> };
};

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
const INOUT = Easing.bezier(0.65, 0, 0.35, 1);
const W = 1920, H = 1080;
const TRANS = 0.5; // cảnh trước còn hiện bên dưới chừng này để cảnh sau chuyển vào
const SHADOW = '0 40px 90px rgba(8,15,40,.35), 0 8px 24px rgba(8,15,40,.18)';

const Ctx = createContext<{ base: string; sizes: Record<string, [number, number]>; palette: string[] }>({ base: '', sizes: {}, palette: [] });
const useUrl = () => { const { base } = useContext(Ctx); return (p: string) => `${base}/${p.split('/').map(encodeURIComponent).join('/')}`; };
/** nguồn hình trong dữ liệu → đường dẫn trên máy chủ file tạm (render.mjs fileServer) */
const srcPath = (s: string) => (s === 'logo' ? 'logo.png' : s.startsWith('att/') ? s : s.startsWith('gen/') ? s : `mat/${s}`);

const kf = (keys: Key[] | undefined, prop: keyof Key, t: number, base: number) => {
  const l = (keys ?? []).filter((k) => typeof k[prop] === 'number').sort((a, b) => a.t - b.t);
  if (!l.length) return base;
  if (l.length === 1) return t >= l[0].t ? (l[0][prop] as number) : base;
  return interpolate(t, l.map((k, i) => k.t + i * 1e-4), l.map((k) => k[prop] as number), { ...clamp, easing: INOUT });
};

/** vào/ra/lặp/khoá chuyển động chung cho mọi lớp → style + tỉ lệ hiện */
const useMotion = (l: Layer, len: number) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const at = l.at ?? 0, until = l.until ?? len + TRANS + 1;
  const inDur = l.inDur ?? 0.55, outDur = l.outDur ?? 0.35;
  const p = l.in === 'none' ? (t >= at ? 1 : 0) : l.in === 'pop' ? spring({ frame: f - at * fps, fps, config: { damping: 13, stiffness: 140 }, durationInFrames: Math.max(8, Math.round(inDur * 1.4 * fps)) }) : interpolate(t, [at, at + inDur], [0, 1], { ...clamp, easing: EASE });
  const q = l.out === 'none' ? (t > until ? 1 : 0) : interpolate(t, [until - outDur, until], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const move = (name: string | undefined, k: number) => {
    const d = 1 - k;
    switch (name) {
      case 'none': return { x: 0, y: 0, s: 1, b: 0, o: k > 0.5 ? 1 : 0, clip: '' };
      case 'up': return { x: 0, y: 70 * d, s: 1, b: 0, o: k, clip: '' };
      case 'down': return { x: 0, y: -70 * d, s: 1, b: 0, o: k, clip: '' };
      case 'left': return { x: 140 * d, y: 0, s: 1, b: 0, o: k, clip: '' };
      case 'right': return { x: -140 * d, y: 0, s: 1, b: 0, o: k, clip: '' };
      case 'pop': return { x: 0, y: 0, s: 0.6 + 0.4 * k, b: 0, o: Math.min(1, k * 1.6), clip: '' };
      case 'zoom': return { x: 0, y: 0, s: 1.25 - 0.25 * k, b: 0, o: k, clip: '' };
      case 'blur': return { x: 0, y: 0, s: 1.04 - 0.04 * k, b: 22 * d, o: k, clip: '' };
      case 'wipe': return { x: 0, y: 0, s: 1, b: 0, o: 1, clip: `inset(-20% ${100 * d}% -20% 0)` };
      default: return { x: 0, y: 0, s: 1, b: 0, o: k, clip: '' };
    }
  };
  const a = move(l.in ?? 'fade', p), z = move(l.out ?? 'fade', 1 - q);
  const lt = Math.max(0, t - at);
  let lx = 0, ly = 0, ls = 1, lr = 0, lo = 1;
  if (l.loop === 'float') ly = Math.sin(lt * 1.6) * 9;
  if (l.loop === 'pulse') ls = 1 + Math.sin(lt * 4) * 0.025;
  if (l.loop === 'spin') lr = lt * 24;
  if (l.loop === 'drift') { lx = Math.sin(lt * 0.5) * 22; ly = Math.cos(lt * 0.4) * 12; }
  if (l.loop === 'glow') lo = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(lt * 3));
  const x = kf(l.keys, 'x', t, l.x ?? 0), y = kf(l.keys, 'y', t, l.y ?? 0);
  const w = l.w == null ? undefined : kf(l.keys, 'w', t, l.w), h = l.h == null ? undefined : kf(l.keys, 'h', t, l.h);
  const s = kf(l.keys, 'scale', t, l.scale ?? 1) * a.s * z.s * ls;
  const r = kf(l.keys, 'rotate', t, l.rotate ?? 0) + lr;
  const b = kf(l.keys, 'blur', t, l.blur ?? 0) + a.b + z.b;
  const o = kf(l.keys, 'opacity', t, l.opacity ?? 1) * a.o * z.o * lo;
  const rx = kf(l.keys, 'rx', t, l.tilt?.[0] ?? 0), ry = kf(l.keys, 'ry', t, l.tilt?.[1] ?? 0); // nghiêng 3D, xoay được theo mốc
  const tilt = rx || ry ? `perspective(2200px) rotateX(${rx}deg) rotateY(${ry}deg) ` : '';
  const style: React.CSSProperties = {
    position: 'absolute', left: x, top: y, width: w, height: h, opacity: o,
    transform: `${l.anchor === 'center' ? 'translate(-50%,-50%) ' : ''}translate(${a.x + z.x + lx}px,${a.y - z.y + ly}px) ${tilt}scale(${s}) rotate(${r}deg)`,
    filter: b > 0.2 ? `blur(${b}px)` : undefined, clipPath: a.clip || z.clip || undefined,
  };
  return { style, t, at, show: t >= at - 0.02 && t <= until + 0.02 && o > 0.002 };
};

const shadowOf = (s: Layer['shadow'], d?: string) => (s === true ? SHADOW : typeof s === 'string' ? s : s === false ? undefined : d);

// ───────────── chữ
const marked = (text: string, mark: Layer['mark']): { s: string; m?: { color?: string; bg?: string } }[] => {
  let parts: { s: string; m?: { color?: string; bg?: string } }[] = [{ s: text }];
  for (const m of mark ?? []) {
    if (!m.text) continue;
    parts = parts.flatMap((p) => { if (p.m) return [p]; const i = p.s.indexOf(m.text); return i < 0 ? [p] : [{ s: p.s.slice(0, i) }, { s: m.text, m }, { s: p.s.slice(i + m.text.length) }].filter((q) => q.s); });
  }
  return parts;
};
const TextLayer: React.FC<{ l: Layer; t: number }> = ({ l, t }) => {
  const size = l.size ?? 56;
  const box: React.CSSProperties = {
    fontFamily: size >= 48 ? FONT_TITLE : FONT_BODY, fontSize: size, fontWeight: l.weight ?? (size >= 48 ? 800 : 600), color: l.color ?? '#ffffff', textAlign: l.align ?? 'left', lineHeight: l.line ?? 1.22,
    letterSpacing: l.spacing ?? (size >= 70 ? -size * 0.018 : 0), textTransform: l.upper ? 'uppercase' : undefined, whiteSpace: 'pre-wrap', width: l.w ? '100%' : 'max-content', maxWidth: l.w ? undefined : 1760,
    ...(l.fill ? { background: l.fill, padding: `${(l.pad ?? size * 0.32) * 0.7}px ${l.pad ?? size * 0.55}px`, borderRadius: l.radius ?? size, boxShadow: shadowOf(l.shadow) } : { textShadow: l.shadow === false ? undefined : l.shadow ? '0 4px 28px rgba(0,0,0,.45)' : undefined }),
    ...(l.gradient?.length ? { backgroundImage: `linear-gradient(100deg, ${l.gradient.join(',')})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' } : {}),
  };
  const parts = marked(String(l.text ?? ''), l.mark);
  const span = (s: string, m: { color?: string; bg?: string } | undefined, k: React.Key) => <span key={k} style={m ? { color: m.color, background: m.bg, borderRadius: m.bg ? size * 0.16 : undefined, padding: m.bg ? `0 ${size * 0.14}px` : undefined } : undefined}>{s}</span>;
  if (!l.split || l.gradient?.length) return <div style={box}>{parts.map((p, i) => span(p.s, p.m, i))}</div>;
  // hiện dần theo từ/dòng/chữ cái
  const re = l.split === 'word' ? /(\s+)/ : l.split === 'line' ? /(\n)/ : /(?:)/u;
  const step = l.stagger ?? (l.split === 'char' ? 0.03 : l.split === 'word' ? 0.09 : 0.18);
  let n = 0;
  return (
    <div style={box}>
      {parts.flatMap((p, i) => p.s.split(re).map((w, j) => {
        if (!w) return null;
        if (/^\s+$/.test(w)) return <React.Fragment key={`${i}-${j}`}>{w}</React.Fragment>;
        const k = interpolate(t, [(l.at ?? 0) + n * step, (l.at ?? 0) + n * step + 0.45], [0, 1], { ...clamp, easing: EASE });
        n++;
        return <span key={`${i}-${j}`} style={{ display: 'inline-block', whiteSpace: 'pre', opacity: k, transform: `translateY(${(1 - k) * size * 0.45}px)`, color: p.m?.color, background: p.m?.bg, borderRadius: p.m?.bg ? size * 0.16 : undefined, padding: p.m?.bg ? `0 ${size * 0.14}px` : undefined }}>{w}</span>;
      }))}
    </div>
  );
};

// ───────────── nhãn chú thích có đường nối tới một điểm (nằm ngoài giao diện, chỉ vào giao diện)
const Callout: React.FC<{ l: Layer; t: number; x: number; y: number }> = ({ l, t, x, y }) => {
  const s = l.size ?? 36, pad = s * 0.6, c = l.accent ?? l.stroke ?? '#ffffff', at = l.at ?? 0;
  const text = String(l.text ?? ''), rows = text.split('\n');
  const w = l.w ?? Math.ceil(Math.max(...rows.map((r) => r.length)) * s * 0.56 + pad * 2), h = rows.length * s * 1.3 + pad * 1.2;
  const [px, py] = Array.isArray(l.to) ? l.to : [x, y];
  const tx = px - x, ty = py - y; // điểm chỉ, tính từ góc nhãn
  const sx = tx < 0 ? 0 : tx > w ? w : w / 2, sy = tx < 0 || tx > w ? h / 2 : ty < 0 ? 0 : h;
  const mx = tx < 0 || tx > w ? (sx + tx) / 2 : sx;
  const k = interpolate(t, [at + 0.15, at + 0.65], [0, 1], { ...clamp, easing: INOUT });
  const d = `M${sx} ${sy} L${mx} ${sy} L${tx} ${ty}`, len = Math.abs(mx - sx) + Math.hypot(tx - mx, ty - sy);
  return (
    <div style={{ position: 'relative', width: w, height: h }}>
      <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} width={1} height={1}>
        <path d={d} fill="none" stroke={c} strokeWidth={l.strokeW ?? 4} strokeLinejoin="round" strokeDasharray={len} strokeDashoffset={len * (1 - k)} />
        <circle cx={tx} cy={ty} r={9 * k} fill={c} /><circle cx={tx} cy={ty} r={9 + 14 * k} fill="none" stroke={c} strokeWidth={2.5} opacity={k * (0.35 + 0.35 * Math.sin(t * 4))} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', whiteSpace: 'pre-wrap', background: l.fill ?? '#ffffff', color: l.color ?? '#0f172a', borderRadius: l.radius ?? s * 0.5, fontFamily: FONT_BODY, fontWeight: l.weight ?? 700, fontSize: s, lineHeight: 1.3, boxShadow: '0 16px 44px rgba(8,15,40,.28)' }}>{text}</div>
    </div>
  );
};

// ───────────── ảnh / video, kèm "view": di chuyển khung nhìn bên trong hình (phóng vào một vùng của màn hình phần mềm)
const Visual: React.FC<{ l: Layer; t: number; w: number; h: number }> = ({ l, t, w, h }) => {
  const url = useUrl();
  const { sizes } = useContext(Ctx);
  const src = url(srcPath(l.src!));
  const nat = sizes[l.src!];
  const media = (style: React.CSSProperties) => (l.type === 'video'
    ? <Clip src={src} style={style} from={l.from ?? 0} rate={l.rate ?? 1} dur={l.dur} at={l.at ?? 0} />
    : <Img src={src} style={style} />);
  if (l.view?.length && nat) {
    const v = [...l.view].sort((a, b) => a.t - b.t);
    const g = (i: number) => (v.length === 1 ? v[0].box[i] : interpolate(t, v.map((q, k) => q.t + k * 1e-4), v.map((q) => q.box[i]), { ...clamp, easing: INOUT }));
    const bx = g(0), by = g(1), bw = Math.max(20, g(2)), bh = Math.max(20, g(3));
    const s = Math.max(w / bw, h / bh);
    const ox = Math.min(0, Math.max(w - nat[0] * s, w / 2 - (bx + bw / 2) * s)), oy = Math.min(0, Math.max(h - nat[1] * s, h / 2 - (by + bh / 2) * s));
    return <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>{media({ position: 'absolute', left: ox, top: oy, width: nat[0] * s, height: nat[1] * s, maxWidth: 'none' })}</div>;
  }
  return media({ width: '100%', height: '100%', objectFit: l.fit ?? 'cover', display: 'block' });
};
/** video dừng ở khung cuối khi hết (không để khung đen) */
const Clip: React.FC<{ src: string; style: React.CSSProperties; from: number; rate: number; dur?: number; at?: number; volume?: number }> = ({ src, style, from, rate, dur, at = 0, volume = 0 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = Math.round(at * fps);
  const last = dur ? Math.max(0, Math.floor(((dur - from - 0.08) / rate) * fps)) : Infinity;
  return (
    <Sequence from={a} layout="none">
      <Freeze frame={Number.isFinite(last) ? last : 0} active={f - a > last}>
        <OffthreadVideo src={src} style={style} startFrom={Math.round(from * fps)} playbackRate={rate} muted={!volume} volume={volume} />
      </Freeze>
    </Sequence>
  );
};

// ───────────── SVG AI vẽ (đã lọc ở tools/creative/scenes.mjs cleanSvg), có thể tự vẽ nét
const SvgLayer: React.FC<{ l: Layer; t: number }> = ({ l, t }) => {
  const ref = useRef<HTMLDivElement>(null);
  const p = l.draw ? interpolate(t, [l.at ?? 0, (l.at ?? 0) + l.draw], [0, 1], { ...clamp, easing: INOUT }) : 1;
  useLayoutEffect(() => {
    const svg = ref.current?.querySelector('svg');
    if (!svg) return;
    svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
    if (!l.draw) return;
    const all = [...svg.querySelectorAll<SVGGeometryElement>('path,line,polyline,polygon,circle,ellipse,rect')].filter((e) => { const s = e.getAttribute('stroke') ?? getComputedStyle(e).stroke; return s && s !== 'none'; });
    all.forEach((e, i) => {
      const n = e.getTotalLength?.() || 0;
      if (!n) return;
      const a = (i / Math.max(1, all.length)) * 0.5; // các nét vẽ gối nhau
      const k = Math.max(0, Math.min(1, (p - a) / 0.5));
      e.style.strokeDasharray = `${n}`; e.style.strokeDashoffset = `${n * (1 - k)}`; e.style.fillOpacity = `${Math.max(0, (k - 0.7) / 0.3)}`;
    });
  }, [p, l.svg, l.draw]);
  return <div ref={ref} style={{ width: '100%', height: '100%' }} dangerouslySetInnerHTML={{ __html: l.svg ?? '' }} />;
};

// ───────────── khung thiết bị: lớp con vẽ trong toạ độ màn hình của thiết bị (screen: [rộng, cao])
const Device: React.FC<{ l: Layer; len: number }> = ({ l, len }) => {
  const phone = l.type === 'phone', laptop = l.type === 'laptop', tablet = l.type === 'tablet';
  const [sw, sh] = l.screen ?? (phone ? [390, 844] : tablet ? [1180, 820] : [1440, 900]);
  const w = l.w ?? (phone ? 420 : 1200);
  const edge = phone ? w * 0.028 : tablet ? w * 0.022 : laptop ? w * 0.018 : 0;
  const bar = l.type === 'window' ? Math.max(34, w * 0.032) : 0;
  const k = (w - edge * 2) / sw, sch = sh * k;
  const body = l.body ?? (phone ? '#0b1020' : '#11151f');
  const inner = (
    <div style={{ position: 'relative', width: sw * k, height: sch, overflow: 'hidden', borderRadius: phone ? w * 0.105 : tablet ? w * 0.018 : laptop ? w * 0.007 : 0, background: '#fff' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: sw, height: sh, transform: `scale(${k})`, transformOrigin: '0 0' }}><Layers list={l.children} len={len} /></div>
    </div>
  );
  if (phone) return (
    <div style={{ width: w, padding: edge, borderRadius: w * 0.13, background: `linear-gradient(145deg,#3a4256,${body} 30%,${body} 70%,#2a3142)`, boxShadow: `${shadowOf(l.shadow, SHADOW) ?? 'none'}, inset 0 0 0 ${Math.max(1, w * 0.004)}px rgba(255,255,255,.18)`, position: 'relative' }}>
      {inner}
      {l.notch === false ? null : <div style={{ position: 'absolute', left: '50%', top: edge + w * 0.022, width: w * 0.27, height: w * 0.068, marginLeft: -w * 0.135, borderRadius: w, background: '#05070d' }} />}
    </div>
  );
  if (tablet) return <div style={{ width: w, padding: edge, borderRadius: w * 0.036, background: `linear-gradient(145deg,#3a4256,${body} 30%,${body} 70%,#2a3142)`, boxShadow: `${shadowOf(l.shadow, SHADOW) ?? 'none'}, inset 0 0 0 2px rgba(255,255,255,.16)` }}>{inner}</div>;
  if (laptop) return (
    <div style={{ width: w, position: 'relative' }}>
      <div style={{ padding: edge, borderRadius: `${w * 0.018}px ${w * 0.018}px 0 0`, background: body, boxShadow: shadowOf(l.shadow, SHADOW) }}>{inner}</div>
      <div style={{ width: w * 1.16, marginLeft: -w * 0.08, height: w * 0.022, borderRadius: `0 0 ${w * 0.03}px ${w * 0.03}px`, background: 'linear-gradient(#d7dce6,#9aa3b5 60%,#6f788b)', position: 'relative' }}>
        <div style={{ position: 'absolute', left: '43%', width: '14%', height: '45%', borderRadius: `0 0 ${w * 0.01}px ${w * 0.01}px`, background: '#8f98aa' }} />
      </div>
    </div>
  );
  return (
    <div style={{ width: w, borderRadius: l.radius ?? 16, overflow: 'hidden', background: '#fff', boxShadow: shadowOf(l.shadow, SHADOW) }}>
      <div style={{ height: bar, background: '#eef1f6', display: 'flex', alignItems: 'center', gap: bar * 0.24, padding: `0 ${bar * 0.5}px` }}>
        {['#ff5f57', '#febc2e', '#28c840'].map((c) => <span key={c} style={{ width: bar * 0.32, height: bar * 0.32, borderRadius: 99, background: c }} />)}
        {l.title || l.url ? <span style={{ marginLeft: bar * 0.5, fontFamily: FONT_BODY, fontSize: bar * 0.42, fontWeight: 600, color: '#55607a' }}>{l.title ?? l.url}</span> : null}
      </div>
      {inner}
    </div>
  );
};

const Cursor: React.FC<{ l: Layer; t: number }> = ({ l, t }) => {
  const path = [...(l.path ?? [])].sort((a, b) => a.t - b.t);
  if (!path.length) return null;
  const g = (k: 'x' | 'y') => (path.length === 1 ? path[0][k] : interpolate(t, path.map((p, i) => p.t + i * 1e-4), path.map((p) => p[k]), { ...clamp, easing: INOUT }));
  const x = g('x'), y = g('y'), size = l.size ?? 44;
  const press = Math.max(0, ...path.filter((p) => p.click).map((p) => interpolate(t, [p.t - 0.08, p.t, p.t + 0.22], [0, 1, 0], clamp)));
  return (
    <>
      {path.filter((p) => p.click && t >= p.t && t < p.t + 0.6).map((p, i) => { const k = interpolate(t, [p.t, p.t + 0.6], [0, 1], clamp); return <div key={i} style={{ position: 'absolute', left: p.x - size * (0.4 + k), top: p.y - size * (0.4 + k), width: size * (0.8 + 2 * k), height: size * (0.8 + 2 * k), borderRadius: 999, border: `${size * 0.09}px solid ${l.color ?? '#1d5ce6'}`, opacity: 1 - k }} />; })}
      {l.touch
        ? <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: 99, background: 'rgba(20,30,60,.35)', border: '3px solid rgba(255,255,255,.85)', transform: `scale(${1 - press * 0.25})` }} />
        : <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: x - size * 0.18, top: y - size * 0.1, width: size, height: size, transform: `scale(${1 - press * 0.18})`, transformOrigin: '20% 10%', filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.35))' }}><path d="M5 2.5 19.5 13l-6.6.9 3.8 6.9-2.9 1.6-3.8-7L5 20z" fill="#fff" stroke="#111827" strokeWidth="1.4" strokeLinejoin="round" /></svg>}
    </>
  );
};

const Chat: React.FC<{ l: Layer; t: number }> = ({ l, t }) => {
  const url = useUrl();
  const size = l.size ?? 28, accent = l.accent ?? '#1d5ce6';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: l.gap ?? size * 0.6, width: '100%', fontFamily: FONT_BODY, fontSize: size, lineHeight: 1.4 }}>
      {(l.messages ?? []).map((m, i) => {
        const a = m.at ?? (l.at ?? 0) + i * 1.1;
        const k = interpolate(t, [a, a + 0.4], [0, 1], { ...clamp, easing: EASE });
        if (k <= 0) return null;
        const me = m.from === 'me';
        return (
          <div key={i} style={{ display: 'flex', flexDirection: me ? 'row-reverse' : 'row', gap: size * 0.5, alignItems: 'flex-end', opacity: k, transform: `translateY(${(1 - k) * 30}px) scale(${0.94 + 0.06 * k})`, transformOrigin: me ? '100% 100%' : '0 100%' }}>
            {!me && l.avatar ? <Img src={url(srcPath(l.avatar))} style={{ width: size * 1.7, height: size * 1.7, borderRadius: 99, objectFit: 'cover', flex: 'none' }} /> : null}
            <div style={{ maxWidth: '78%', padding: `${size * 0.5}px ${size * 0.75}px`, borderRadius: size * 0.8, borderBottomRightRadius: me ? size * 0.2 : undefined, borderBottomLeftRadius: me ? undefined : size * 0.2, background: me ? accent : l.dark ? 'rgba(255,255,255,.12)' : '#ffffff', color: me || l.dark ? '#fff' : '#111827', boxShadow: '0 6px 22px rgba(8,15,40,.12)', whiteSpace: 'pre-wrap', fontWeight: 500 }}>
              {m.name ? <div style={{ fontSize: size * 0.72, fontWeight: 700, opacity: 0.7 }}>{m.name}</div> : null}{m.text}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const List: React.FC<{ l: Layer; t: number }> = ({ l, t }) => {
  const size = l.size ?? 36, accent = l.accent ?? '#1d5ce6', card = l.style === 'card';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: l.gap ?? size * 0.6, width: '100%', fontFamily: FONT_BODY }}>
      {(l.items ?? []).map((raw, i) => {
        const it = typeof raw === 'string' ? { title: raw } : raw;
        const a = (it as { at?: number }).at ?? (l.at ?? 0) + i * (l.stagger ?? 0.35);
        const k = interpolate(t, [a, a + 0.45], [0, 1], { ...clamp, easing: EASE });
        return (
          <div key={i} style={{ display: 'flex', gap: size * 0.6, alignItems: it.text ? 'flex-start' : 'center', opacity: k, transform: `translateX(${(1 - k) * -50}px)`, ...(card ? { background: l.fill ?? 'rgba(255,255,255,.95)', borderRadius: size * 0.6, padding: `${size * 0.6}px ${size * 0.8}px`, boxShadow: '0 14px 40px rgba(8,15,40,.16)' } : {}) }}>
            {l.style === 'plain' ? null : <span style={{ flex: 'none', width: size * 1.3, height: size * 1.3, borderRadius: 99, background: accent, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: size * 0.68 }}>{l.style === 'number' || card ? i + 1 : '✓'}</span>}
            <div><div style={{ fontSize: size, fontWeight: 700, lineHeight: 1.3, color: l.color ?? (card ? '#0f172a' : '#fff') }}>{it.title}</div>{it.text ? <div style={{ fontSize: size * 0.72, lineHeight: 1.4, marginTop: size * 0.12, color: l.color ?? (card ? '#475569' : 'rgba(255,255,255,.85)') }}>{it.text}</div> : null}</div>
          </div>
        );
      })}
    </div>
  );
};

const Particles: React.FC<{ l: Layer; t: number }> = ({ l, t }) => {
  const n = Math.min(160, l.count ?? 60), color = l.color ?? '#9ec5ff', w = l.w ?? W, h = l.h ?? H, seed = l.seed ?? 'p';
  const pts = useMemo(() => Array.from({ length: n }, (_, i) => ({ x: random(`${seed}x${i}`) * w, y: random(`${seed}y${i}`) * h, r: 1.5 + random(`${seed}r${i}`) * 4, v: 0.3 + random(`${seed}v${i}`), a: random(`${seed}a${i}`) * 6.28 })), [n, w, h, seed]);
  const at = pts.map((p) => ({ x: p.x + Math.cos(p.a + t * 0.25 * p.v) * 40, y: l.kind === 'rise' ? (((p.y - t * 45 * p.v) % h) + h) % h : p.y + Math.sin(p.a + t * 0.3 * p.v) * 40, r: p.r, o: 0.35 + 0.45 * Math.abs(Math.sin(p.a + t * p.v)) }));
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {l.kind === 'net' ? at.flatMap((a, i) => at.slice(i + 1).map((b, j) => { const d = Math.hypot(a.x - b.x, a.y - b.y); return d < 210 ? <line key={`${i}-${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={1.4} opacity={(1 - d / 210) * 0.5} /> : null; })) : null}
      {at.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={p.r} fill={color} opacity={p.o} />)}
    </svg>
  );
};

// ───────────── một lớp hình
const One: React.FC<{ l: Layer; len: number }> = ({ l, len }) => {
  const m = useMotion(l, len);
  if (!m.show) return null;
  const { t } = m;
  const w = (m.style.width as number) ?? l.w ?? 0, h = (m.style.height as number) ?? l.h ?? 0;
  switch (l.type) {
    case 'text': return <div style={m.style}><TextLayer l={l} t={t} /></div>;
    case 'typing': {
      const s = String(l.text ?? ''), n = Math.max(0, Math.floor((t - m.at) * (l.cps ?? 18)));
      return <div style={m.style}><TextLayer l={{ ...l, split: undefined, text: s.slice(0, n) + (l.caret === false ? '' : (n < s.length || Math.floor(t * 2) % 2 === 0 ? '▏' : ' ')) }} t={t} /></div>;
    }
    case 'counter': {
      const v = interpolate(t, [m.at, m.at + (l.dur ?? 1.6)], [l.from ?? 0, typeof l.to === 'number' ? l.to : 0], { ...clamp, easing: Easing.out(Easing.cubic) });
      return <div style={m.style}><TextLayer l={{ ...l, text: `${l.prefix ?? ''}${v.toLocaleString('vi-VN', { minimumFractionDigits: l.decimals ?? 0, maximumFractionDigits: l.decimals ?? 0 })}${l.suffix ?? ''}` }} t={t} /></div>;
    }
    case 'image': case 'video':
      return <div style={{ ...m.style, borderRadius: l.circle ? 9999 : l.radius, overflow: l.radius || l.circle || l.view ? 'hidden' : undefined, boxShadow: shadowOf(l.shadow), outline: l.stroke ? `${l.strokeW ?? 4}px solid ${l.stroke}` : undefined }}><Visual l={l} t={t} w={w} h={h} /></div>;
    case 'rect': return <div style={{ ...m.style, background: l.fill, border: l.stroke ? `${l.strokeW ?? 3}px solid ${l.stroke}` : undefined, borderRadius: l.radius, boxShadow: shadowOf(l.shadow) }} />;
    // làm nổi một vùng: tối phần còn lại, viền sáng quanh vùng (đặt trong khung thiết bị thì chỉ tối trong màn hình)
    case 'focus': return <div style={{ ...m.style, borderRadius: l.radius ?? 12, boxShadow: `0 0 0 6000px rgba(5,10,24,${l.dim ?? 0.5})`, outline: l.stroke ? `${l.strokeW ?? 4}px solid ${l.stroke}` : undefined }} />;
    case 'callout': return <div style={m.style}><Callout l={l} t={t} x={m.style.left as number} y={m.style.top as number} /></div>;
    case 'svg': return <div style={m.style}><SvgLayer l={l} t={t} /></div>;
    case 'group': return <div style={m.style}><Layers list={l.children} len={len} /></div>;
    case 'phone': case 'tablet': case 'laptop': case 'window': return <div style={m.style}><Device l={l} len={len} /></div>;
    case 'cursor': return <div style={{ ...m.style, left: 0, top: 0 }}><Cursor l={l} t={t} /></div>;
    case 'chat': return <div style={m.style}><Chat l={l} t={t} /></div>;
    case 'list': return <div style={m.style}><List l={l} t={t} /></div>;
    case 'particles': return <div style={m.style}><Particles l={l} t={t} /></div>;
    case 'strap': {
      const s = l.size ?? 46, c = l.accent ?? '#1d5ce6';
      return <div style={m.style}><div style={{ borderLeft: `${s * 0.16}px solid ${c}`, background: 'rgba(8,15,40,.72)', padding: `${s * 0.35}px ${s * 0.8}px ${s * 0.4}px ${s * 0.5}px`, borderRadius: `0 ${s * 0.3}px ${s * 0.3}px 0`, fontFamily: FONT_TITLE, color: '#fff', width: 'max-content' }}><div style={{ fontSize: s, fontWeight: 800 }}>{l.name}</div>{l.role ? <div style={{ fontSize: s * 0.6, fontWeight: 500, opacity: 0.88, fontFamily: FONT_BODY }}>{l.role}</div> : null}</div></div>;
    }
    default: return null;
  }
};
const Layers: React.FC<{ list?: Layer[]; len: number }> = ({ list, len }) => <>{(list ?? []).map((l, i) => <One key={i} l={l} len={len} />)}</>;

// ───────────── nền + cảnh quay
const Mesh: React.FC<{ colors: string[] }> = ({ colors }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const P = [[18, 22], [82, 18], [70, 82], [20, 80], [50, 50]];
  return (
    <AbsoluteFill style={{ background: colors[0] }}>
      {colors.slice(1).map((c, i) => <div key={i} style={{ position: 'absolute', left: `${P[i % 5][0] + Math.sin(t * 0.35 + i) * 9 - 45}%`, top: `${P[i % 5][1] + Math.cos(t * 0.3 + i * 2) * 9 - 45}%`, width: '90%', height: '90%', background: `radial-gradient(closest-side, ${c}, transparent)`, opacity: 0.85 }} />)}
    </AbsoluteFill>
  );
};
const ShotView: React.FC<{ s: Shot }> = ({ s }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { palette } = useContext(Ctx);
  const url = useUrl();
  const len = s.end - s.start, t = f / fps;
  const p = interpolate(t, [0, TRANS], [0, 1], { ...clamp, easing: INOUT });
  const cam = s.cam ?? (s.media?.type === 'image' && s.media.fit !== 'contain' ? { from: 1, to: 1.08 } : null);
  const z = cam ? interpolate(t, [0, len + TRANS], [cam.from ?? 1, cam.to ?? 1], clamp) : 1;
  let style: React.CSSProperties = {};
  if (s.transition === 'fade') style = { opacity: p };
  if (s.transition === 'blur') style = { opacity: p, filter: p < 1 ? `blur(${(1 - p) * 24}px)` : undefined };
  if (s.transition === 'zoom') style = { opacity: Math.min(1, p * 1.5), transform: `scale(${1.22 - 0.22 * p})` };
  if (s.transition === 'slide-left') style = { transform: `translateX(${(1 - p) * 100}%)` };
  if (s.transition === 'slide-up') style = { transform: `translateY(${(1 - p) * 100}%)` };
  if (s.transition === 'wipe') style = { clipPath: `inset(0 0 0 ${(1 - p) * 100}%)` };
  const full: React.CSSProperties = { width: '100%', height: '100%', objectFit: s.media?.fit ?? 'cover', filter: s.blur ? `blur(${s.blur}px)` : undefined, transform: `scale(${s.blur ? z * 1.05 : z})`, transformOrigin: `${(cam?.x ?? 0.5) * 100}% ${(cam?.y ?? 0.5) * 100}%` };
  const plain = !s.media || s.media.fit === 'contain';
  return (
    <AbsoluteFill style={{ ...style, overflow: 'hidden' }}>
      {plain ? <AbsoluteFill style={{ background: s.bg?.fill ?? palette[0] ?? '#0b1a3a' }} /> : null}
      {s.bg?.mesh?.length ? <Mesh colors={s.bg.mesh} /> : null}
      {s.bg?.image ? <Img src={url(srcPath(s.bg.image))} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: s.bg.blur ? `blur(${s.bg.blur}px)` : undefined, transform: 'scale(1.06)' }} /> : null}
      {s.bg?.dim ? <AbsoluteFill style={{ background: '#050a18', opacity: s.bg.dim }} /> : null}
      {s.media?.type === 'video' ? <Clip src={url(srcPath(s.media.src))} style={full} from={s.media.from ?? 0} rate={s.media.rate ?? 1} dur={s.media.dur} volume={s.sound ?? 0} /> : s.media?.type === 'image' ? <Img src={url(srcPath(s.media.src))} style={full} /> : null}
      {s.dim ? <AbsoluteFill style={{ background: '#050a18', opacity: s.dim }} /> : null}
      <Layers list={s.layers} len={len} />
      {s.transition === 'flash' ? <AbsoluteFill style={{ background: '#fff', opacity: interpolate(t, [0, 0.35], [0.95, 0], clamp) }} /> : null}
    </AbsoluteFill>
  );
};

/** cảnh có khung điện thoại, máy tính (kể cả đặt trên video AI) → hiện nhãn dữ liệu minh hoạ */
const hasDevice = (list?: Layer[]): boolean => (list ?? []).some((l) => ['phone', 'tablet', 'laptop', 'window'].includes(l.type) || hasDevice(l.children));

const SFX_FILES: Record<string, string> = { click: 'click.m4a', typing: 'typing.m4a', pop: 'pop.m4a', success: 'success.m4a', swish: 'swish.m4a' };

export const Scenes: React.FC<ScenesProps> = ({ tl, film, base }) => {
  useFonts();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ctx = useMemo(() => ({ base, sizes: tl.sizes ?? {}, palette: tl.palette ?? [] }), [base, tl]);
  const url = (p: string) => `${base}/${p}`;
  const t = f / fps;
  const shots = tl.shots ?? [];
  const cur = shots.find((s) => t >= s.start && t < s.end);
  const line = film.subtitles === 'burn' ? tl.lines.find((l) => t >= l.voice - 0.05 && t <= l.voice + l.vdur + 0.1) : null;
  const cap = line ? film.captions?.find((c) => c.id === line.id)?.text : null;
  const mv = film.musicVolume ?? 0.1;
  const body = Math.round(tl.bodyEnd * fps);
  // nhạc nhỏ khi có lời, lớn lên ở đoạn không lời
  const duck = (fr: number) => { const s = fr / fps; let k = 1; for (const l of tl.lines) k = Math.min(k, interpolate(s, [l.voice - 0.5, l.voice - 0.1, l.voice + l.vdur + 0.2, l.voice + l.vdur + 0.9], [1, 0, 0, 1], clamp)); return mv * (1 + 1.4 * k); };
  return (
    <Ctx.Provider value={ctx}>
      <AbsoluteFill style={{ background: '#050a18' }}>
        {shots.map((s, i) => {
          const from = Math.round(s.start * fps), to = Math.round(s.end * fps);
          return <Sequence key={s.id} from={from} durationInFrames={Math.max(1, to - from + (i < shots.length - 1 && shots[i + 1].transition !== 'cut' ? Math.round(TRANS * fps) : 0))} name={s.id}><ShotView s={s} /></Sequence>;
        })}
        {cur && film.dataTag !== false && (cur.kind === 'man-hinh' || hasDevice(cur.layers)) && film.tag ? <Img src={url(film.tag.file)} style={{ position: 'absolute', bottom: 18, [film.tag.side]: 22, width: 150 }} /> : null}
        {cur && film.aiLabel && cur.kind.startsWith('ai-') ? <div style={{ position: 'absolute', left: 32, bottom: 28, fontFamily: FONT_BODY, fontSize: 20, fontWeight: 500, color: 'rgba(255,255,255,.8)', textShadow: '0 1px 6px rgba(0,0,0,.6)' }}>Hình ảnh do AI tạo</div> : null}
        {cap ? <div style={{ position: 'absolute', left: 200, right: 200, bottom: 54, textAlign: 'center' }}><span style={{ display: 'inline-block', background: 'rgba(8,15,40,.78)', color: '#fff', fontFamily: FONT_BODY, fontWeight: 600, fontSize: 36, lineHeight: 1.4, padding: '10px 26px', borderRadius: 12 }}>{cap}</span></div> : null}
        {tl.outro > 0 ? <Sequence from={body} name="outro"><AbsoluteFill><OffthreadVideo src={url('brand/outro.mp4')} muted style={{ width: '100%', height: '100%' }} /></AbsoluteFill><Audio src={url('brand/outro_audio.wav')} /></Sequence> : null}
        {tl.lines.map((l) => <Sequence key={l.id} from={Math.round(l.voice * fps)} durationInFrames={Math.ceil((l.vdur + 0.3) * fps)} layout="none"><Audio src={url(`voice/${l.file}`)} /></Sequence>)}
        {tl.sfx.filter((s) => SFX_FILES[s.name]).map((s, i) => <Sequence key={i} from={Math.max(0, Math.round(s.t * fps))} durationInFrames={Math.ceil(8 * fps)} layout="none"><Audio src={url(`sfx/${SFX_FILES[s.name]}`)} volume={s.vol ?? 0.35} /></Sequence>)}
        {film.music ? <Sequence from={0} durationInFrames={Math.max(1, body)} layout="none"><Audio src={url(film.music)} loop volume={(fr) => duck(fr) * Math.min(interpolate(fr, [0, fps * 0.6], [0, 1], clamp), interpolate(fr, [body - 1.5 * fps, body], [1, 0], clamp))} /></Sequence> : null}
      </AbsoluteFill>
    </Ctx.Provider>
  );
};
