// Thống kê token AI: mỗi lần gọi `claude -p` (viết lời, lập kế hoạch hình, sửa theo góp ý, gợi ý nhanh) ghi MỘT dòng
// vào <dataDir>/usage.jsonl. Số liệu lấy từ dòng `result` của Claude Code (modelUsage: token theo model + costUSD).
// costUSD là giá API tương đương (gói Claude Pro/Max không trừ tiền theo token) — dùng để so sánh, ước lượng tài khoản.
// Lần chạy trước khi có tính năng này: nhập lại từ transcript của Claude Code (~/.claude/projects/<thư mục repo>/*.jsonl).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './platform.mjs';
import { dataDir } from './config.mjs';

const FILE = () => path.join(dataDir(), 'usage.jsonl');
export const ROLE_LABEL = { script: 'Viết lời thoại', plan: 'Lập kế hoạch hình', fix: 'Sửa theo góp ý', quick: 'Gợi ý nhanh' };

// USD / 1 triệu token. Claude Code ghi cache theo TTL 1 giờ = 2 × giá input; đọc cache theo bảng giá model.
// Chỉ dùng cho bản ghi nhập từ transcript (không có costUSD); bản ghi mới lấy costUSD của Claude Code.
const PRICE = {
  opus: { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 8 },
  sonnet: { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 4 },
  haiku: { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.2 },
};
const family = (m) => Object.keys(PRICE).find((k) => String(m).includes(k));
const priceOf = (m, t) => { const p = PRICE[family(m)]; return p ? (t.in * p.in + t.out * p.out + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite) / 1e6 : 0; };

const ZERO = () => ({ in: 0, out: 0, cacheRead: 0, cacheWrite: 0, cost: 0 });
const add = (a, b) => { for (const k of Object.keys(ZERO())) a[k] += b[k] || 0; return a; };
export const totalTokens = (t) => t.in + t.out + t.cacheRead + t.cacheWrite;

/** Từ dòng `result` (stream-json / json) của Claude Code → { models, ...tổng } */
export function fromResult(m) {
  const models = {};
  for (const [name, u] of Object.entries(m?.modelUsage ?? {}))
    models[name] = { in: u.inputTokens || 0, out: u.outputTokens || 0, cacheRead: u.cacheReadInputTokens || 0, cacheWrite: u.cacheCreationInputTokens || 0, cost: u.costUSD || 0 };
  if (!Object.keys(models).length && m?.usage) {
    const u = m.usage;
    models.unknown = { in: u.input_tokens || 0, out: u.output_tokens || 0, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, cost: m.total_cost_usd || 0 };
  }
  return { models, turns: m?.num_turns ?? 0, ms: m?.duration_ms ?? 0, session: m?.session_id ?? '' };
}

/** Cộng dồn usage của từng tin nhắn assistant (dùng khi bị dừng giữa chừng, không có dòng result). Trùng id → lấy bản sau. */
export function fromMessages(byId) {
  const models = {};
  for (const { model, usage: u } of byId.values()) {
    if (!model || model === '<synthetic>') continue;
    const t = { in: u.input_tokens || 0, out: u.output_tokens || 0, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0 };
    t.cost = priceOf(model, t);
    add((models[model] ??= ZERO()), t);
  }
  return models;
}

/** ghi một lần gọi AI. Lỗi ghi (ổ đầy…) không được làm hỏng việc dựng phim. */
export function record({ role, film = null, job = null, session = '', models = {}, turns = 0, ms = 0, ok = true, source = 'live', at = new Date().toISOString(), limits = null }) {
  if (job?.time && ms > 0) job.time.ai = (job.time.ai ?? 0) + ms; // thời gian AI của việc đang chạy (jobs.filmTime)
  const sum = Object.values(models).reduce((a, b) => add(a, b), ZERO());
  if (!totalTokens(sum)) return null;
  const e = { at, role, film, job: job && { id: job.id, kind: job.kind }, session, models, ...sum, turns, ms, ok, source, ...(limits ? { limits } : {}) };
  try { fs.mkdirSync(dataDir(), { recursive: true }); fs.appendFileSync(FILE(), JSON.stringify(e) + '\n'); } catch { /* bỏ qua */ }
  return e;
}

export function all() {
  let txt = '';
  try { txt = fs.readFileSync(FILE(), 'utf8'); } catch { return []; }
  return txt.split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

// ───────── nhập lại lần chạy cũ từ transcript của Claude Code
const transcriptDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects', ROOT.replace(/[^A-Za-z0-9]/g, '-'));
const roleOf = (p) => (/biên tập viên phim hướng dẫn/.test(p) ? 'script' : /người dựng phim hướng dẫn/.test(p) ? (/Đọc kỹ/.test(p) ? 'plan' : 'fix') : null);

/** Nhập transcript chưa có trong usage.jsonl. Trả số bản ghi đã thêm. Chỉ nhận phiên do ứng dụng chạy (lời nhắc của 3 vai trò). */
export function importTranscripts({ known = null } = {}) {
  const dir = transcriptDir();
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')); } catch { return 0; }
  const have = known ?? new Set(all().map((e) => e.session).filter(Boolean));
  const found = [];
  for (const f of files) {
    const session = f.slice(0, -6);
    if (have.has(session)) continue;
    let lines;
    try { lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n'); } catch { continue; }
    let prompt = '', first = '', last = '';
    const byId = new Map();
    for (const l of lines) {
      if (!l) continue;
      let x; try { x = JSON.parse(l); } catch { continue; }
      if (x.timestamp) { first ||= x.timestamp; last = x.timestamp; }
      if (!prompt && x.type === 'user') prompt = typeof x.message?.content === 'string' ? x.message.content : (x.message?.content ?? []).map((c) => c.text ?? '').join('\n');
      if (x.type === 'assistant' && x.message?.usage) byId.set(x.message.id, { model: x.message.model, usage: x.message.usage });
    }
    const role = roleOf(prompt);
    const film = /projects[\\/]([a-z0-9-]+)[\\/]/.exec(prompt)?.[1] ?? null;
    if (!role || !film) continue;
    found.push({ role, film, session, models: fromMessages(byId), turns: byId.size, ms: first && last ? Date.parse(last) - Date.parse(first) : 0, at: last || first, source: 'transcript' });
  }
  // gom lần dựng phim: kế hoạch hình đi cùng lần viết lời gần nhất trước nó (≤ 2 giờ) của cùng phim
  found.sort((a, b) => a.at.localeCompare(b.at));
  const openScript = {};
  for (const e of found) {
    const s = openScript[e.film];
    if (e.role === 'plan' && s && Date.parse(e.at) - Date.parse(s.at) < 2 * 3600e3) { e.job = s.job; delete openScript[e.film]; continue; }
    e.job = { id: `cu-${e.session.slice(0, 8)}`, kind: e.role === 'fix' ? 'fix' : 'make' };
    if (e.role === 'script') openScript[e.film] = e;
  }
  let n = 0;
  for (const e of found) if (record(e)) n++;
  return n;
}

// ───────── hạn mức gói Claude
// limits = { plan: { type, tier }, before: { five:{u,resetsAt}, week:{u,resetsAt}, at }, after: {…} } — u là phần (0–1) đã dùng.
// Quy đổi giữa gói: Anthropic công bố Max 5x dùng gấp 5 lần Pro, Max 20x gấp 20 lần Pro (khung 5 giờ). Khung tuần không công bố
// tỉ lệ → dùng cùng tỉ lệ, ghi rõ là ước lượng. Team/Enterprise không có tỉ lệ công bố → chỉ hiện số đo, không quy đổi.
export const PLANS = [
  { key: 'pro', label: 'Pro (20 USD/tháng)', mult: 1 },
  { key: 'max5', label: 'Max 5x (100 USD/tháng)', mult: 5 },
  { key: 'max20', label: 'Max 20x (200 USD/tháng)', mult: 20 },
];
const OTHER_LABEL = { team: 'Team', enterprise: 'Enterprise', max: 'Max', free: 'Free' };
export function planKey(p) {
  const type = String(p?.type ?? '').toLowerCase(), tier = String(p?.tier ?? '').toLowerCase();
  if (type === 'pro') return 'pro';
  if (type === 'max') return /20/.test(tier) ? 'max20' : /5/.test(tier) ? 'max5' : 'max';
  return type || 'khac';
}
export const planLabel = (key) => PLANS.find((x) => x.key === key)?.label ?? OTHER_LABEL[key] ?? 'không rõ gói';

/** phần hạn mức (0–1) một lần gọi đã dùng. Khung đổi mốc giữa chừng → lấy số sau (cận dưới), reset=true. */
export function limitDelta(l) {
  if (!l?.before || !l?.after) return null;
  const one = (b, a) => {
    if (!b || !a) return null;
    if (b.resetsAt && a.resetsAt && b.resetsAt !== a.resetsAt) return { d: a.u, reset: true };
    return { d: Math.max(0, a.u - b.u), reset: false };
  };
  return { five: one(l.before.five, l.after.five), week: one(l.before.week, l.after.week) };
}

// ───────── tổng hợp cho trang Thống kê
const pick = (e) => ({ in: e.in, out: e.out, cacheRead: e.cacheRead, cacheWrite: e.cacheWrite, cost: e.cost });
const bucket = () => ({ calls: 0, ms: 0, ...ZERO() });
const put = (b, e) => { b.calls++; b.ms += e.ms || 0; add(b, pick(e)); return b; };
const withTotal = (b) => ({ ...b, tokens: totalTokens(b) });

/** days=0: tất cả. titleOf(slug) → { title, product } */
export function summary({ days = 0, titleOf = () => null } = {}) {
  const since = days > 0 ? Date.now() - days * 86400e3 : 0;
  const rows = all().filter((e) => !since || Date.parse(e.at) >= since);
  const total = bucket(), byRole = {}, byFilm = {}, runs = {}, byModel = {}, roleLim = {};
  let now = null;
  for (const e of rows) {
    put(total, e);
    put((byRole[e.role] ??= bucket()), e);
    const ld = limitDelta(e.limits);
    if (ld) {
      const k = planKey(e.limits.plan), rl = ((roleLim[e.role] ??= {})[k] ??= { n: 0, five: 0, week: 0 });
      rl.n++; rl.five += ld.five?.d ?? 0; rl.week += ld.week?.d ?? 0;
      if (!now || e.limits.after.at > now.at) now = { plan: k, label: planLabel(k), five: e.limits.after.five?.u ?? null, week: e.limits.after.week?.u ?? null, at: e.limits.after.at };
    }
    for (const [m, t] of Object.entries(e.models ?? {})) { const k = family(m) ?? m; put((byModel[k] ??= bucket()), { ...t, ms: 0 }); }
    if (e.film) {
      const f = (byFilm[e.film] ??= { slug: e.film, ...bucket(), roles: {}, runs: new Set(), last: '' });
      put(f, e); put((f.roles[e.role] ??= bucket()), e);
      if (e.at > f.last) f.last = e.at;
      if (e.job?.kind === 'make') f.runs.add(e.job.id);
    }
    if (e.job?.kind === 'make') {
      const r = (runs[e.job.id] ??= { id: e.job.id, film: e.film, ...bucket(), at: e.at, roles: {}, lim: { n: 0, five: 0, week: 0, reset: false, plans: new Set() } });
      put(r, e); put((r.roles[e.role] ??= bucket()), e);
      if (e.at < r.at) r.at = e.at;
      if (ld) { r.lim.n++; r.lim.five += ld.five?.d ?? 0; r.lim.week += ld.week?.d ?? 0; r.lim.reset ||= !!(ld.five?.reset || ld.week?.reset); r.lim.plans.add(planKey(e.limits.plan)); }
    }
  }
  // một lần dựng phim đầy đủ = có cả viết lời và lập kế hoạch hình (bỏ lần dựng lại chỉ một bước)
  const full = Object.values(runs).filter((r) => r.roles.script && r.roles.plan);
  const avg = full.length ? withTotal(Object.fromEntries(Object.entries(full.reduce((a, r) => put2(a, r), bucket())).map(([k, v]) => [k, v / full.length]))) : null;
  // % hạn mức mỗi lần dựng phim: chỉ lần dựng mà mọi lần gọi AI đều đo được, cùng một gói
  const limitRuns = full.filter((r) => r.lim.n === r.calls && r.lim.plans.size === 1);
  const byPlan = {};
  for (const r of limitRuns) { const k = [...r.lim.plans][0], b = (byPlan[k] ??= { n: 0, five: 0, week: 0, reset: false }); b.n++; b.five += r.lim.five; b.week += r.lim.week; b.reset ||= r.lim.reset; }
  const per = (x) => (x > 0 ? Math.floor(1 / x + 1e-9) : null); // số phim dựng được trước khi hết khung (bỏ sai số dấu phẩy động)
  const measured = Object.entries(byPlan).map(([key, b]) => ({ key, label: planLabel(key), runs: b.n, five: b.five / b.n, week: b.week / b.n, per5h: per(b.five / b.n), perWeek: per(b.week / b.n), reset: b.reset }))
    .sort((a, b) => b.runs - a.runs);
  const base = measured.find((m) => PLANS.some((x) => x.key === m.key));
  const estimate = base ? PLANS.map((x) => {
    const m = PLANS.find((y) => y.key === base.key).mult / x.mult;
    return { key: x.key, label: x.label, five: base.five * m, week: base.week * m, per5h: per(base.five * m), perWeek: per(base.week * m), measured: x.key === base.key };
  }) : null;
  const limits = {
    now, measured, estimate, from: base?.key ?? null,
    byRole: Object.entries(roleLim).flatMap(([role, ps]) => Object.entries(ps).map(([plan, v]) => ({ role, label: ROLE_LABEL[role] ?? role, plan, five: v.five / v.n, week: v.week / v.n, n: v.n }))),
  };
  const films = Object.values(byFilm).map((f) => ({ ...withTotal(f), ...titleOf(f.slug), runs: f.runs.size, roles: Object.fromEntries(Object.entries(f.roles).map(([k, v]) => [k, withTotal(v)])) }))
    .sort((a, b) => b.last.localeCompare(a.last));
  return {
    days,
    total: { ...withTotal(total), films: films.length, makes: full.length },
    perMake: avg,
    byRole: Object.entries(byRole).map(([role, b]) => ({ role, label: ROLE_LABEL[role] ?? role, ...withTotal(b) })),
    byModel: Object.entries(byModel).map(([model, b]) => ({ model, ...withTotal(b) })).sort((a, b) => b.cost - a.cost),
    films,
    runs: full.map(({ lim, ...r }) => ({ ...withTotal(r), ...titleOf(r.film), film: r.film, limit: lim.n === r.calls ? { five: lim.five, week: lim.week, plan: [...lim.plans][0], reset: lim.reset } : null, roles: Object.fromEntries(Object.entries(r.roles).map(([k, v]) => [k, withTotal(v)])) })).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100),
    limits,
    from: rows[0]?.at ?? null,
  };
  function put2(a, r) { a.calls += r.calls; a.ms += r.ms; return add(a, pick(r)); }
}

/** usage của một phim (trang chi tiết) */
export function forFilm(slug) {
  const b = bucket();
  for (const e of all()) if (e.film === slug) put(b, e);
  return b.calls ? withTotal(b) : null;
}

const pct = (x) => (x == null ? '' : (x * 100).toFixed(0));
const csvLimit = (e) => { const d = limitDelta(e.limits); return d ? [planLabel(planKey(e.limits.plan)), pct(d.five?.d), pct(d.week?.d)] : ['', '', '']; };
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export function csv(titleOf = () => null) {
  const head = ['Thời điểm', 'Mã phim', 'Tên phim', 'Sản phẩm', 'Bước', 'Model', 'Token vào', 'Token ra', 'Đọc cache', 'Ghi cache', 'Tổng token', 'Quy đổi USD', 'Thời gian (giây)', 'Lượt', 'Mã lần chạy', 'Nguồn', 'Gói', '% hạn mức 5 giờ', '% hạn mức tuần'];
  const out = [head];
  for (const e of all()) {
    const t = titleOf(e.film) ?? {};
    out.push([e.at, e.film, t.title, t.product, ROLE_LABEL[e.role] ?? e.role, Object.keys(e.models ?? {}).join(' + '), e.in, e.out, e.cacheRead, e.cacheWrite, totalTokens(e), e.cost.toFixed(4), Math.round((e.ms || 0) / 1000), e.turns, e.job?.id, e.source, ...csvLimit(e)]);
  }
  return '﻿' + out.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
