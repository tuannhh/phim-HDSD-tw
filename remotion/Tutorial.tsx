import React, { createContext, useContext, useMemo } from 'react';
import {
  AbsoluteFill, Audio, Freeze, Img, interpolate, OffthreadVideo, Sequence, spring, useCurrentFrame, useVideoConfig,
} from 'remotion';
import { C, FONT_BODY, FONT_TITLE, TONE, type Card, type Film, type Line, type Props, type Timeline } from './theme';
import { useFonts } from './fonts';
import { ICON, IconAlert, IconCheck } from './Icons';

// Phim hướng dẫn sử dụng theo quy chuẩn TW (Quy tắc làm phim HDSD):
//   intro mẫu MISA (+ icon, tên sản phẩm, tên nghiệp vụ) → thao tác trên phần mềm toàn khung → outro mẫu MISA.
//   Không watermark; text dùng Inter; tag "Dữ liệu mẫu" góc dưới trái; làm mờ dữ liệu cá nhân.
//   Đoạn lời đọc trên hình tĩnh → thẻ chữ (tổng quan, các bước, chú thích, lưu ý, tóm tắt) do AI khai báo trong storyboard.
//   Nhạc nền, phụ đề in vào hình: tuỳ chọn của người làm phim (mặc định tắt theo quy chuẩn).
// Phim giới thiệu tính năng mới (film.kind = tinh-nang, tools/kinds.mjs): cùng composition, nhưng KHÔNG intro (tl.intro = 0,
//   vào thẳng phần mềm, thẻ lower-third mở đầu do AI đặt) → outro mẫu MISA; tag "Dữ liệu minh họa" góc dưới phải; không nhạc nền.

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const XFADE = 0.5;
const SHADOW = '0 24px 70px rgba(15,23,42,.20), 0 4px 14px rgba(15,23,42,.08)';
const W = 1920, H = 1080;

type Ctx = { tl: Timeline; film: Film; url: (p: string) => string; groups: ReturnType<typeof makeGroups> };
const Data = createContext<Ctx>(null as unknown as Ctx);
const useData = () => useContext(Data);

type Group = { v: string; start: number; end: number; lines: Line[] };
const groupBy = (tl: Timeline, key: (l: Line) => string | null | undefined) => {
  const out: Group[] = [];
  for (const l of tl.lines) {
    const v = key(l);
    if (!v) continue;
    const g = out[out.length - 1];
    if (g && g.v === v && Math.abs(g.end - l.start) < 1e-3) { g.end = l.end; g.lines.push(l); } else out.push({ v, start: l.start, end: l.end, lines: [l] });
  }
  return out;
};
const BLUR_DEFAULT: Record<string, boolean> = { 'lower-third': false, callout: false, steps: true, notes: true, recap: true, picture: false };
const makeGroups = (tl: Timeline) => {
  const card = groupBy(tl, (l) => l.card ?? null);
  return {
    card, chip: groupBy(tl, (l) => l.chip ?? null), case: groupBy(tl, (l) => l.case ?? null),
    blur: groupBy(tl, (l) => { const c = l.card ? tl.cards[l.card] : null; return c && (c.blur ?? BLUR_DEFAULT[c.type]) ? 'blur' : null; }),
  };
};

const win = (t: number, a: number, b: number, fin = 0.35, fout = 0.35) =>
  Math.min(interpolate(t, [a, a + fin], [0, 1], clamp), interpolate(t, [b - fout, b], [1, 0], clamp));
const pIn = (f: number, fps: number, t0: number) => spring({ frame: f - t0 * fps, fps, config: { damping: 17, stiffness: 120 } });

// ───────────── camera: build đã tính (tâm, tỉ lệ phóng S) đã kẹp và làm mượt → chỉ dựng lại phép biến đổi
const camAt = (tl: Timeline, f: number) => {
  const [cx, cy, S] = tl.camera[Math.min(Math.max(f, 0), tl.camera.length - 1)];
  const [X0, Y0, X1, Y1] = tl.app;
  const tx = Math.min(-X0 * S, Math.max(W - X1 * S, W / 2 - cx * S));
  const ty = Math.min(-Y0 * S, Math.max(H - Y1 * S, H / 2 - cy * S));
  return { S, tx, ty };
};

// video nguồn: mỗi "run" là một đoạn chạy đều (rate) hoặc giữ khung (rate 0) — đọc thẳng từ file nguồn
const ScreenVideo: React.FC = () => {
  const { tl, url } = useData();
  const src = url('screen.mp4');
  return (
    <>
      {tl.runs.map((r, i) => (
        <Sequence key={i} from={r.f} durationInFrames={r.n} layout="none">
          {r.rate > 0 ? (
            <OffthreadVideo src={src} muted startFrom={Math.round(r.src * tl.fps)} playbackRate={r.rate}
              style={{ position: 'absolute', left: 0, top: 0, width: tl.src.w, height: tl.src.h }} />
          ) : (
            <Freeze frame={0}>
              <OffthreadVideo src={src} muted startFrom={Math.round(r.src * tl.fps)}
                style={{ position: 'absolute', left: 0, top: 0, width: tl.src.w, height: tl.src.h }} />
            </Freeze>
          )}
        </Sequence>
      ))}
    </>
  );
};

// làm mờ dữ liệu cá nhân (email, mật khẩu, lịch thật…) theo thời điểm NGUỒN đang hiển thị
const PrivacyBlur: React.FC<{ f: number }> = ({ f }) => {
  const { tl } = useData();
  const s = tl.srcmap[Math.min(f, tl.srcmap.length - 1)] ?? 0;
  return (
    <>
      {tl.blur.filter((b) => s >= b.t[0] - 1e-3 && s <= b.t[1] + 1e-3).map((b, i) => (
        <div key={i} style={{ position: 'absolute', left: b.box[0], top: b.box[1], width: b.box[2], height: b.box[3],
          backdropFilter: 'blur(14px) saturate(0.9)', WebkitBackdropFilter: 'blur(14px)', background: 'rgba(240,242,246,.35)', borderRadius: 4 }} />
      ))}
    </>
  );
};

const Highlights: React.FC<{ t: number; f: number }> = ({ t, f }) => {
  const { tl } = useData();
  const { S, tx, ty } = camAt(tl, f);
  return (
    <>
      {tl.highlights.filter((h) => t >= h.start - 0.05 && t <= h.end + 0.3).map((h, i) => {
        const o = win(t, h.start, h.end + 0.25, 0.2, 0.25);
        const pad = 6;
        const [x0, y0, x1, y1] = h.box;
        const L = tx + x0 * S - pad, T = ty + y0 * S - pad, Wd = (x1 - x0) * S + pad * 2, Ht = (y1 - y0) * S + pad * 2;
        const lo = win(t, h.start + 0.25, h.end + 0.25, 0.25, 0.25);
        const above = T > 90;
        return (
          <React.Fragment key={i}>
            <div style={{ position: 'absolute', left: L, top: T, width: Wd, height: Ht, borderRadius: 8, border: `3px solid ${C.red}`, opacity: o, boxShadow: '0 0 0 2px rgba(255,255,255,.75)' }} />
            {h.label && (
              <div style={{ position: 'absolute', left: Math.min(Math.max(L, 20), 1480), top: above ? T - 50 : T + Ht + 10, background: C.red, color: '#fff',
                fontFamily: FONT_BODY, fontWeight: 600, fontSize: 24, lineHeight: '40px', padding: '0 14px', borderRadius: 8, whiteSpace: 'nowrap', opacity: lo,
                transform: `translateY(${(1 - lo) * (above ? 8 : -8)}px)`, boxShadow: '0 6px 18px rgba(234,34,39,.28)' }}>{h.label}</div>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
};

// nền phía sau thẻ tổng quan/các bước/lưu ý/tóm tắt (tuỳ chọn của TW): phim HDSD cần vẫn thấy giao diện phần mềm phía dưới
//   light: phủ trắng nhẹ, không nhoè · none: giữ nguyên · strong: phủ đậm + làm nhoè (bản cũ)
const BACKDROP = { light: { px: 0, veil: 0.5 }, none: { px: 0, veil: 0 }, strong: { px: 10, veil: 0.6 } } as const;

const Screen: React.FC<{ t: number; f: number }> = ({ t, f }) => {
  const { tl, film, groups } = useData();
  const bd = BACKDROP[film.backdrop ?? 'light'] ?? BACKDROP.light;
  const { S, tx, ty } = camAt(tl, f);
  let blur = 0;
  for (const g of groups.blur) blur = Math.max(blur, win(t, g.start, g.end >= tl.bodyEnd - 0.01 ? g.end + 1 : g.end, 0.45, 0.45));
  const o = interpolate(t, [tl.intro - XFADE, tl.intro], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ opacity: o, overflow: 'hidden', background: '#fff' }}>
      <div style={{ position: 'absolute', inset: 0, filter: blur > 0.01 && bd.px ? `blur(${blur * bd.px}px)` : undefined }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: tl.src.w, height: tl.src.h, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${S})` }}>
          <ScreenVideo />
          <PrivacyBlur f={f} />
        </div>
        <Highlights t={t} f={f} />
      </div>
      {bd.veil > 0 && <AbsoluteFill style={{ background: `rgba(241,245,253,${blur * bd.veil})` }} />}
    </AbsoluteFill>
  );
};

// tag dữ liệu theo loại phim: HDSD "Dữ liệu mẫu" góc dưới trái; phim tính năng mới "Dữ liệu minh họa" góc dưới phải
const DataTag: React.FC<{ t: number }> = ({ t }) => {
  const { tl, film, url } = useData();
  if (film.dataTag === false) return null;
  const tag = film.tag ?? { file: 'brand/tag-du-lieu-mau.png', side: 'left' };
  const side = tag.side === 'right' ? { right: 22 } : { left: 22 };
  return <Img src={url(tag.file)} style={{ position: 'absolute', ...side, bottom: 18, width: 150, opacity: win(t, tl.intro, tl.bodyEnd, 0.4, 0.3) }} />;
};

// ───────────── chip bước + nhãn trường hợp
// Mặc định: góc trên trái, một hàng. Storyboard "stepLabel" (TW góp ý) đổi được:
//   pos "bottom" → dưới trái (né tag dữ liệu mẫu; né phụ đề in hình; câu có thẻ mở đầu lower-third thì vẫn ở trên)
//   stack true   → một khung: dòng trên "Cách/Trường hợp …", dòng dưới "Bước n" + tên bước
const TopBar: React.FC<{ t: number; f: number }> = ({ t, f }) => {
  const { tl, film, groups } = useData();
  const { fps } = useVideoConfig();
  const g = groups.chip.find((x) => t >= x.start - 0.01 && t < x.end + 0.4);
  if (!g) return null;
  const cg = groups.case.find((x) => t >= x.start && t < x.end + 0.3);
  const p = spring({ frame: f - g.start * fps, fps, config: { damping: 18, stiffness: 120 } });
  const o = interpolate(t, [g.end, g.end + 0.35], [1, 0], clamp);
  const [num, ...rest] = g.v.split(' · ');
  const cp = cg ? spring({ frame: f - cg.start * fps, fps, config: { damping: 18, stiffness: 120 } }) : 0;
  const co = cg ? interpolate(t, [cg.end, cg.end + 0.3], [1, 0], clamp) : 0;
  const warn = !!cg && /không|chưa/i.test(cg.v);
  const tone = TONE[warn ? 'orange' : 'green'];
  const sl = tl.stepLabel ?? {};
  const cur = tl.lines.find((l) => t >= l.start && t < l.end);
  const lowerThird = !!cur?.card && tl.cards[cur.card]?.type === 'lower-third';
  const bottom = sl.pos === 'bottom' && !lowerThird;
  const at: React.CSSProperties = bottom ? { left: 200, bottom: film.subtitles === 'burn' ? 150 : 40 } : { left: 28, top: 24 };
  if (sl.stack) {
    return (
      <div style={{ position: 'absolute', ...at, maxWidth: 1500, opacity: p * o, transform: `translateY(${(1 - p) * (bottom ? 24 : -24)}px)`, background: '#fff', borderRadius: 14,
        padding: '14px 26px 16px 22px', borderLeft: `6px solid ${C.blue}`, boxShadow: '0 8px 24px rgba(15,23,42,.18)' }}>
        {cg && <div style={{ fontFamily: FONT_BODY, fontWeight: 600, fontSize: 24, lineHeight: 1.25, color: warn ? C.orange : C.blue, marginBottom: 10, opacity: Math.min(1, cp) * co }}>{cg.v}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ height: 44, borderRadius: 8, background: C.blue, color: '#fff', padding: '0 16px', display: 'flex', alignItems: 'center', fontFamily: FONT_TITLE, fontWeight: 700, fontSize: 24, flex: '0 0 auto' }}>{num}</div>
          {rest.length > 0 && <div style={{ fontFamily: FONT_TITLE, fontWeight: 700, fontSize: 30, lineHeight: 1.2, color: C.ink }}>{rest.join(' · ')}</div>}
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', ...at, display: 'flex', gap: 12, alignItems: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', height: 50, borderRadius: 10, background: '#fff', opacity: p * o, transform: `translateX(${(1 - p) * -30}px)`, boxShadow: '0 6px 20px rgba(15,23,42,.16)', paddingRight: rest.length ? 20 : 0 }}>
        <div style={{ height: 50, borderRadius: rest.length ? '10px 0 0 10px' : 10, background: C.blue, color: '#fff', padding: '0 18px', display: 'flex', alignItems: 'center', fontFamily: FONT_TITLE, fontWeight: 700, fontSize: 24 }}>{num}</div>
        {rest.length > 0 && <div style={{ paddingLeft: 16, fontFamily: FONT_BODY, fontWeight: 600, fontSize: 25, color: C.ink }}>{rest.join(' · ')}</div>}
      </div>
      {cg && (
        <div style={{ height: 44, borderRadius: 10, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 8, background: tone.bg, border: `1.5px solid ${tone.border}`, color: tone.fg,
          fontFamily: FONT_BODY, fontWeight: 600, fontSize: 22, opacity: cp * co * o, boxShadow: '0 6px 20px rgba(15,23,42,.12)' }}>{cg.v}</div>
      )}
    </div>
  );
};

// nhãn "Trường hợp …" giữa màn khi đổi nhánh (1,5 giây đầu của nhánh)
const CaseBanner: React.FC<{ t: number; f: number }> = ({ t, f }) => {
  const { groups } = useData();
  const { fps } = useVideoConfig();
  const g = groups.case.find((x) => t >= x.start && t < x.start + 1.5);
  if (!g) return null;
  const p = spring({ frame: f - g.start * fps, fps, config: { damping: 18, stiffness: 140 } });
  const o = interpolate(t, [g.start + 1.15, g.start + 1.5], [1, 0], clamp);
  const [head, tail] = g.v.includes(': ') ? g.v.split(': ') : [g.v, ''];
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
      <div style={{ background: '#fff', borderRadius: 16, padding: '24px 48px', textAlign: 'center', opacity: o * Math.min(1, p * 1.4), transform: `scale(${0.9 + 0.1 * p})`, boxShadow: SHADOW,
        borderTop: `6px solid ${/không|chưa/i.test(g.v) ? C.orange : C.green}` }}>
        <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 52, color: C.ink }}>{head}</div>
        {tail && <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 30, color: C.sub, marginTop: 6 }}>{tail}</div>}
      </div>
    </AbsoluteFill>
  );
};

// ───────────── thẻ chữ cho các đoạn hình tĩnh
const Panel: React.FC<{ o: number; p: number; w: number; accent?: string; children: React.ReactNode }> = ({ o, p, w, accent = C.blue, children }) => (
  <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ width: w, opacity: o, transform: `translateY(${(1 - p) * 34}px) scale(${0.96 + 0.04 * p})`, background: '#fff', borderRadius: 22, padding: '38px 48px', boxShadow: SHADOW, borderTop: `7px solid ${accent}` }}>{children}</div>
  </AbsoluteFill>
);
const Head: React.FC<{ icon: React.ReactNode; color: string; sub?: string; children: React.ReactNode }> = ({ icon, color, sub, children }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 26 }}>
    <div style={{ width: 64, height: 64, flex: '0 0 64px', borderRadius: 16, background: color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{icon}</div>
    <div>
      <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 44, color: C.ink, lineHeight: 1.15 }}>{children}</div>
      {sub && <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 26, color: C.sub, marginTop: 4 }}>{sub}</div>}
    </div>
  </div>
);
const Num: React.FC<{ n: React.ReactNode; color?: string }> = ({ n, color = C.blue }) => (
  <div style={{ width: 46, height: 46, flex: '0 0 46px', borderRadius: 23, background: color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 24 }}>{n}</div>
);
const stepOf = (s: { title: string; desc?: string } | string) => (typeof s === 'string' ? { title: s, desc: '' } : s);

const CardView: React.FC<{ c: Card; g: Group; t: number; f: number }> = ({ c, g, t, f }) => {
  const { tl, film, url } = useData();
  const { fps } = useVideoConfig();
  const o = win(t, g.start, g.end + (g.end >= tl.bodyEnd - 0.01 ? 1 : 0.45), 0.35, 0.45);
  const p = pIn(f, fps, g.start);
  const tone = TONE[c.tone ?? (c.type === 'notes' ? 'orange' : c.type === 'recap' || c.type === 'steps' ? 'green' : 'blue')];
  const Ic = ICON[c.icon ?? ''] ?? null;
  const lineStart = (id?: string) => tl.lines.find((l) => l.id === id)?.start ?? g.start;

  if (c.type === 'lower-third') {
    const q = pIn(f, fps, g.start + 0.5);
    return (
      <div style={{ position: 'absolute', left: 210, bottom: 70, maxWidth: 1500, opacity: o * q, transform: `translateX(${(1 - q) * -50}px)`, background: '#fff', borderRadius: 20, padding: '24px 34px', boxShadow: SHADOW, display: 'flex', alignItems: 'center', gap: 24, borderLeft: `8px solid ${C.blue}` }}>
        {(c.icon ?? 'product') === 'product' && film.icon ? <Img src={url(film.icon)} style={{ width: 84, height: 84, borderRadius: 18 }} /> : Ic ? <Ic size={60} color={C.blue} stroke={2} /> : null}
        <div>
          <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 42, color: C.ink }}>{c.title}</div>
          {c.subtitle && <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 27, color: C.sub, marginTop: 6 }}>{c.subtitle}</div>}
        </div>
      </div>
    );
  }
  if (c.type === 'callout') {
    const q = pIn(f, fps, g.start + 0.15);
    const [left, top] = c.pos ?? [520, 735];
    const I = Ic ?? IconCheck;
    return (
      <div style={{ position: 'absolute', left, top, maxWidth: 1100, opacity: o * q, transform: `translateY(${(1 - q) * 24}px)`, background: '#fff', borderRadius: 18, padding: '22px 30px', boxShadow: SHADOW, borderLeft: `8px solid ${tone.fg}`, display: 'flex', gap: 20, alignItems: 'center' }}>
        {c.image
          ? <Img src={url(c.image)} style={{ width: 96, height: 96, flex: '0 0 96px', borderRadius: 48, objectFit: 'cover', background: tone.bg, border: `4px solid ${tone.bg}` }} />
          : <div style={{ width: 58, height: 58, flex: '0 0 58px', borderRadius: 29, background: tone.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><I size={34} color={tone.fg} stroke={2.6} /></div>}
        <div>
          <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 36, color: C.ink }}>{c.title}</div>
          {c.subtitle && <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 26, color: C.sub, marginTop: 4 }}>{c.subtitle}</div>}
        </div>
      </div>
    );
  }
  // ảnh TW gửi kèm (mascot, sơ đồ…) đặt lên khung phim; có thể kèm chú thích bên dưới
  if (c.type === 'picture' && c.image) {
    const q = pIn(f, fps, g.start + 0.15);
    const w = Math.max(120, Math.min(1600, c.width ?? 560));
    const [left, top] = c.pos ?? [(1920 - w) / 2, 200];
    return (
      <div style={{ position: 'absolute', left, top, width: w, opacity: o * q, transform: `translateY(${(1 - q) * 24}px) scale(${0.96 + 0.04 * q})`, transformOrigin: 'center top' }}>
        <Img src={url(c.image)} style={{ width: '100%', display: 'block', borderRadius: 18, boxShadow: SHADOW, background: '#fff' }} />
        {(c.title || c.subtitle) && (
          <div style={{ marginTop: 14, background: '#fff', borderRadius: 14, padding: '14px 22px', boxShadow: SHADOW, borderLeft: `6px solid ${tone.fg}` }}>
            {c.title && <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 32, color: C.ink }}>{c.title}</div>}
            {c.subtitle && <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 24, color: C.sub, marginTop: 4 }}>{c.subtitle}</div>}
          </div>
        )}
      </div>
    );
  }
  if (c.type === 'steps') {
    const steps = (c.steps ?? []).map(stepOf);
    const end = pIn(f, fps, g.start + 0.6 + steps.length * 0.3);
    return (
      <Panel o={o} p={p} w={Math.min(1700, 420 * steps.length + 160)} accent={tone.fg}>
        <Head icon={Ic ? <Ic size={36} color={tone.fg} stroke={2.3} /> : <Num n="i" color={tone.fg} />} color={tone.fg} sub={c.subtitle}>{c.title}</Head>
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 14 }}>
          {steps.map((s, i) => {
            const q = pIn(f, fps, g.start + 0.45 + i * 0.3);
            return (
              <React.Fragment key={i}>
                {i > 0 && <div style={{ alignSelf: 'center', fontFamily: FONT_TITLE, fontWeight: 700, fontSize: 36, color: '#94a3b8', opacity: q }}>›</div>}
                <div style={{ flex: 1, borderRadius: 16, background: '#f8fafc', border: '1.5px solid #e2e8f0', padding: '18px 20px', display: 'flex', gap: 14, alignItems: 'center', opacity: q, transform: `translateY(${(1 - q) * 20}px)` }}>
                  <Num n={i + 1} color={tone.fg} />
                  <div>
                    <div style={{ fontFamily: FONT_BODY, fontWeight: 700, fontSize: 27, color: C.ink }}>{s.title}</div>
                    {s.desc && <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 22, color: C.sub, marginTop: 3 }}>{s.desc}</div>}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
        {c.footer && <div style={{ marginTop: 22, display: 'flex', alignItems: 'center', gap: 12, opacity: end, fontFamily: FONT_BODY, fontWeight: 600, fontSize: 26, color: C.blue }}><IconCheck size={28} color={C.blue} stroke={2.8} /> {c.footer}</div>}
      </Panel>
    );
  }
  if (c.type === 'notes') {
    return (
      <Panel o={o} p={p} w={1240} accent={tone.fg}>
        <Head icon={(Ic ? <Ic size={38} color={tone.fg} stroke={2.2} /> : <IconAlert size={38} color={tone.fg} stroke={2.2} />)} color={tone.fg} sub={c.subtitle}>{c.title ?? 'Lưu ý'}</Head>
        {(c.items ?? []).map((it, i) => {
          const q = pIn(f, fps, lineStart(it.at) + (it.delay ?? (it.at ? 0.15 : 0.35 + i * 0.25)));
          if (it.compare) return (
            <div key={i} style={{ display: 'flex', gap: 18, marginTop: 18 }}>
              {it.compare.map((cc, k) => {
                const tt = TONE[cc.tone ?? (k === 0 ? 'green' : 'orange')];
                const qk = pIn(f, fps, lineStart(it.at) + (it.delay ?? 0.1) + k * 0.6);
                return (
                  <div key={k} style={{ flex: 1, borderRadius: 16, padding: '18px 22px', background: tt.bg, border: `1.5px solid ${tt.border}`, opacity: qk, transform: `translateY(${(1 - qk) * 18}px)` }}>
                    <div style={{ fontFamily: FONT_BODY, fontWeight: 600, fontSize: 24, color: C.sub }}>{cc.head}</div>
                    <div style={{ fontFamily: FONT_BODY, fontWeight: 800, fontSize: 31, color: tt.fg, marginTop: 6 }}>→ {cc.val}</div>
                  </div>
                );
              })}
            </div>
          );
          const I2 = ICON[it.icon ?? 'check'] ?? IconCheck;
          return (
            <div key={i} style={{ display: 'flex', gap: 16, alignItems: 'center', marginTop: i ? 20 : 0, opacity: q, transform: `translateX(${(1 - q) * 30}px)`, fontFamily: FONT_BODY, fontWeight: 700, fontSize: 32, color: C.ink }}>
              <I2 size={32} color={it.icon === 'shield' ? C.green : C.blue} stroke={2.3} /> {it.text}
            </div>
          );
        })}
      </Panel>
    );
  }
  // recap: nhắc lại ngắn gọn các bước vừa làm (quy chuẩn phần kết)
  const steps = (c.steps ?? []).map(stepOf);
  const ck = spring({ frame: f - (g.start + 0.1) * fps, fps, config: { damping: 11, stiffness: 130 } });
  return (
    <Panel o={o} p={p} w={1180} accent={C.green}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginBottom: 26 }}>
        <div style={{ width: 76, height: 76, flex: '0 0 76px', borderRadius: 38, background: C.green, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${ck})`, boxShadow: `0 0 0 ${12 * ck}px rgba(18,161,80,.12)` }}>
          <IconCheck size={46} color="#fff" stroke={3} />
        </div>
        <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 46, color: C.ink }}>{c.title}</div>
      </div>
      {steps.map((s, i) => {
        const q = pIn(f, fps, g.start + 0.4 + i * 0.22);
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '9px 0', opacity: q, transform: `translateX(${(1 - q) * 30}px)` }}>
            <Num n={i + 1} />
            <div style={{ fontFamily: FONT_BODY, fontWeight: 600, fontSize: 31, color: C.ink }}>{s.title}</div>
          </div>
        );
      })}
      {c.footer && <div style={{ marginTop: 22, fontFamily: FONT_TITLE, fontWeight: 700, fontSize: 32, color: C.blue, opacity: pIn(f, fps, g.start + 0.6 + steps.length * 0.22) }}>{c.footer}</div>}
    </Panel>
  );
};

const Cards: React.FC<{ t: number; f: number }> = ({ t, f }) => {
  const { tl, groups } = useData();
  const g = groups.card.find((x) => t >= x.start - 0.05 && t < x.end + 0.5);
  const c = g ? tl.cards[g.v] : null;
  return g && c ? <CardView c={c} g={g} t={t} f={f} /> : null;
};

// phụ đề in vào hình (tuỳ chọn) — một câu một dòng/hai dòng, nền tối mờ ở đáy
const BurnedSubtitles: React.FC<{ t: number }> = ({ t }) => {
  const { tl, film } = useData();
  if (film.subtitles !== 'burn') return null;
  const l = tl.lines.find((x) => t >= x.voice && t < x.voice + x.vdur + 0.15);
  const text = l ? film.captions?.find((c) => c.id === l.id)?.text : '';
  if (!l || !text) return null;
  const o = win(t, l.voice, l.voice + l.vdur + 0.15, 0.12, 0.12);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 46, display: 'flex', justifyContent: 'center', opacity: o }}>
      <div style={{ maxWidth: 1500, background: 'rgba(15,23,42,.78)', color: '#fff', fontFamily: FONT_BODY, fontWeight: 600, fontSize: 34, lineHeight: 1.35, padding: '10px 24px', borderRadius: 10, textAlign: 'center' }}>{text}</div>
    </div>
  );
};

// ───────────── intro mẫu MISA + icon/tên sản phẩm + tên nghiệp vụ (vùng trống của mẫu sau khi logo thu lên ~4,3 s)
const IntroTitle: React.FC<{ t: number; f: number }> = ({ t, f }) => {
  const { tl, film, url } = useData();
  const { fps } = useVideoConfig();
  if (tl.intro <= 0 || t > tl.intro + 0.05) return null; // phim không có intro (giới thiệu tính năng mới)
  const a = pIn(f, fps, 4.3), b = pIn(f, fps, 4.6);
  const out = interpolate(t, [tl.intro - XFADE, tl.intro], [1, 0], clamp);
  const title = film.title.toUpperCase();
  const size = title.length <= 30 ? 68 : title.length <= 42 ? 58 : 50;
  return (
    <AbsoluteFill style={{ alignItems: 'center', opacity: out }}>
      {(film.icon || film.product) && (
        <div style={{ position: 'absolute', top: 440, display: 'flex', alignItems: 'center', gap: 20, opacity: a, transform: `translateY(${(1 - a) * 24}px)` }}>
          {film.icon && <Img src={url(film.icon)} style={{ width: 76, height: 76, borderRadius: 18 }} />}
          {film.product && <div style={{ fontFamily: FONT_TITLE, fontWeight: 700, fontSize: 56, color: '#1f2937' }}>{film.product}</div>}
        </div>
      )}
      <div style={{ position: 'absolute', top: 590, width: 1600, textAlign: 'center', fontFamily: FONT_TITLE, fontWeight: 800, fontSize: size, lineHeight: 1.18, color: C.blue, letterSpacing: 0.5, opacity: b, transform: `translateY(${(1 - b) * 24}px)` }}>{title}</div>
    </AbsoluteFill>
  );
};

// ───────────── âm thanh: lời đọc + SFX thao tác (+ nhạc nền nếu người làm phim bật)
const SFX_FILES: Record<string, string> = { click: 'click.m4a', typing: 'typing.m4a', pop: 'pop.m4a', success: 'success.m4a', swish: 'swish.m4a' };
const Sound: React.FC = () => {
  const { tl, film, url, groups } = useData();
  const { fps } = useVideoConfig();
  const sfx = useMemo(() => [
    ...tl.sfx,
    ...groups.case.map((g) => ({ name: 'swish', t: g.start, vol: 0.3 })),
    ...groups.card.map((g) => { const c = tl.cards[g.v]; const quiet = c?.type === 'lower-third' || c?.type === 'callout' || c?.type === 'picture'; return { name: quiet ? 'pop' : 'swish', t: g.start + (c?.type === 'lower-third' ? 0.5 : 0), vol: 0.3 }; }),
  ] as { name: string; t: number; vol?: number; dur?: number }[], [tl, groups]);
  const bodyFrames = Math.round((tl.bodyEnd - tl.intro) * fps);
  const mv = film.musicVolume ?? 0.08;
  return (
    <>
      {tl.lines.map((l) => (
        <Sequence key={l.id} from={Math.round(l.voice * fps)} durationInFrames={Math.ceil((l.vdur + 0.3) * fps)} layout="none">
          <Audio src={url(`voice/${l.file}`)} />
        </Sequence>
      ))}
      {sfx.filter((s) => SFX_FILES[s.name]).map((s, i) => (
        <Sequence key={i} from={Math.max(0, Math.round(s.t * fps))} durationInFrames={Math.ceil((s.dur ?? 8) * fps)} layout="none">
          <Audio src={url(`sfx/${SFX_FILES[s.name]}`)} volume={s.vol ?? 1} />
        </Sequence>
      ))}
      {film.music && (
        <Sequence from={Math.round(tl.intro * fps)} durationInFrames={bodyFrames} layout="none">
          <Audio src={url(film.music)} loop volume={(fr) => mv * Math.min(interpolate(fr, [0, fps], [0, 1], clamp), interpolate(fr, [bodyFrames - 2 * fps, bodyFrames], [1, 0], clamp))} />
        </Sequence>
      )}
    </>
  );
};

// ───────────── phim
export const Tutorial: React.FC<Props> = ({ tl, film, base }) => {
  useFonts();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const ctx = useMemo<Ctx>(() => ({ tl, film, groups: makeGroups(tl), url: (p: string) => `${base}/${p.split('/').map(encodeURIComponent).join('/')}` }), [tl, film, base]);
  if (!tl.lines?.length) return <AbsoluteFill style={{ background: '#fff' }} />;
  const inBody = t >= tl.intro - XFADE && t < tl.bodyEnd + 0.05;
  return (
    <Data.Provider value={ctx}>
      <AbsoluteFill style={{ background: '#fff', fontFamily: FONT_BODY }}>
        {tl.intro > 0 && (
          <Sequence durationInFrames={Math.round(tl.intro * fps)} layout="none">
            <AbsoluteFill><OffthreadVideo src={ctx.url('brand/intro.mp4')} /></AbsoluteFill>
          </Sequence>
        )}
        <IntroTitle t={t} f={f} />
        {inBody && (
          <>
            <Screen t={t} f={f} />
            <Cards t={t} f={f} />
            <CaseBanner t={t} f={f} />
            <TopBar t={t} f={f} />
            <BurnedSubtitles t={t} />
            <DataTag t={t} />
          </>
        )}
        <Sequence from={Math.round(tl.bodyEnd * fps)} durationInFrames={Math.round(tl.outro * fps)} layout="none">
          <AbsoluteFill><OffthreadVideo src={ctx.url('brand/outro.mp4')} muted /></AbsoluteFill>
          <Audio src={ctx.url('brand/outro_audio.wav')} />
        </Sequence>
        <Sound />
      </AbsoluteFill>
    </Data.Provider>
  );
};
