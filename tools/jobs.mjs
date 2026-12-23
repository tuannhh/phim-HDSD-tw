// Hàng đợi việc + điều phối (Beta: dựng nhiều phim cùng lúc).
// - Việc dựng/sửa phim chạy song song tối đa capacity.limit() phim (Thiết lập › Số phim dựng cùng lúc: Tự động theo
//   CPU/RAM/ổ trống, hoặc 1–3). Thừa thì xếp hàng theo thứ tự bấm. Đã có phim chạy mà máy thiếu RAM/ổ thì chưa mở thêm.
// - Khâu nặng dùng chung tài nguyên máy chạy LẦN LƯỢT giữa các phim qua lane(): sinh giọng VieNeu ('voice'),
//   render ('render'), quay màn hình ('quay'). Phim tới khâu đó mà phim khác đang dùng thì chờ lượt (hiện "Chờ lượt …").
//   Phần AI (chạy trên mây) và việc nhẹ (đẩy lên Drive/Vimeo/YouTube…) không phải chờ.
// - Việc độc quyền (cập nhật ứng dụng, kho logo) chỉ chạy khi không còn việc nào, và chặn việc khác tới khi xong.
// Trang web hỏi GET /api/job?from=<n> để lấy trạng thái + nhật ký mới (mỗi dòng có j = id việc); Telegram nhận
// thông báo khi việc xong / lỗi.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { dataDir } from './config.mjs';
import { readJSON, writeJSON } from './lib.mjs';
import * as capacity from './capacity.mjs';

const MAX_LOG = 4000;
let seq = 0;
const queue = [];            // việc đang chờ
const running = new Map();   // id → việc đang chạy
const history = readJSON(path.join(dataDir(), 'jobs.json'), []).slice(0, 50).map((j) => ({ ...j, state: j.state === 'running' ? 'error' : j.state }));
const listeners = new Set();
const ctxStore = new AsyncLocalStorage();

/** việc nhẹ: không chiếm chỗ "phim dựng cùng lúc" (mạng, đọc câu mẫu ngắn, cài Claude) */
export const LIGHT = new Set(['drive', 'vimeo', 'youtube', 'thumb', 'sample', 'claude']);
/** việc độc quyền: chạy một mình */
export const EXCLUSIVE = new Set(['update', 'assets']);
/** khâu nặng: số việc dùng cùng lúc */
export const LANES = { voice: { cap: 1, label: 'sinh giọng' }, render: { cap: 1, label: 'render' }, quay: { cap: 1, label: 'quay màn hình' } };

/** việc đang chạy trong luồng gọi hiện tại (để ghi token AI theo lần dựng phim). Gọi ngoài việc → null. */
export const jobContext = () => ctxStore.getStore() ?? null;

// đang cập nhật ứng dụng (máy chủ sắp tắt để thay file): không nhận việc mới, việc nhận vào sẽ mất khi máy chủ tắt
let locked = '';
export const lock = (msg) => { locked = String(msg ?? ''); };

export const onFinish = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const pub = (j) => j && { id: j.id, kind: j.kind, slug: j.slug, title: j.title, state: j.state, step: j.step, waiting: j.waiting || '', startedAt: j.startedAt, endedAt: j.endedAt, error: j.error, hint: j.hint, result: j.result, by: j.by, logCount: j.log?.length ?? 0 };
const active = () => [...running.values(), ...queue];

/** việc cùng loại đang chạy/chờ (để không xếp trùng, ví dụ bấm "Nghe thử" nhiều lần). */
export const findActive = (kind) => pub(active().find((j) => j.kind === kind && ['queued', 'running'].includes(j.state)));
/** phim có việc đang chạy hoặc chờ? */
export const hasFilm = (slug) => active().some((j) => j.slug === slug);
/** phim đang chạy (không tính chờ)? */
export const isRunning = (slug) => [...running.values()].some((j) => j.slug === slug);

/** thêm việc. run({ log, signal, step }) → kết quả. Trả job công khai.
 *  front=true: việc ngắn người dùng đang chờ (nghe thử giọng) — xếp lên đầu hàng. */
export function enqueue({ kind, slug = null, title, by = 'web', run, front = false }) {
  if (locked) throw Object.assign(new Error(locked), { status: 409 });
  if (slug && hasFilm(slug)) throw Object.assign(new Error('Phim này đang có việc chạy hoặc đang chờ — đợi xong hoặc bấm Dừng.'), { status: 409 });
  if (queue.length >= 20) throw Object.assign(new Error('Hàng đợi đã đầy (20 việc).'), { status: 429 });
  const j = { id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`, kind, slug, title, by, run, state: 'queued', log: [], createdAt: new Date().toISOString() };
  if (front) queue.unshift(j); else queue.push(j);
  setImmediate(next);
  return pub(j);
}

/** có chạy được việc j ngay bây giờ không. Trả '' nếu được, không thì lý do chờ (hiện trên dải việc). */
function blocker(j) {
  const act = [...running.values()];
  const ex = act.find((x) => EXCLUSIVE.has(x.kind));
  if (ex) return `chờ ${ex.title} xong`;
  if (EXCLUSIVE.has(j.kind)) return act.length ? 'chờ các việc đang chạy xong' : '';
  if (LIGHT.has(j.kind)) return '';
  const heavy = act.filter((x) => !LIGHT.has(x.kind));
  const lim = capacity.limit();
  if (heavy.length >= lim) return `đang dựng ${heavy.length}/${lim} phim cùng lúc`;
  if (heavy.length) { const r = capacity.roomForMore(); if (r) return r; }
  return '';
}

let retry = null;
function next() {
  // theo thứ tự hàng: chạy mọi việc chạy được; việc độc quyền đang chờ thì việc sau không chen lên trước
  for (let i = 0; i < queue.length;) {
    const j = queue[i];
    const why = blocker(j);
    j.waiting = why;
    if (!why) { queue.splice(i, 1); start(j); continue; }
    if (EXCLUSIVE.has(j.kind)) { for (const k of queue.slice(i + 1)) k.waiting = `chờ sau ${j.title}`; break; }
    i++;
  }
  // chờ vì thiếu RAM/ổ: kiểm lại sau ít giây (không có việc nào kết thúc để gọi next)
  clearTimeout(retry);
  retry = null;
  if (queue.length && running.size) { retry = setTimeout(next, 15000); retry.unref?.(); }
}

// ───────── thời gian làm phim (2.1.0): từ lúc TW bấm yêu cầu dựng/sửa tới khi render xong (gồm chờ lượt), không tính lúc
// TW xem và duyệt (giữa hai việc không đếm). Mỗi việc dựng ghi vào projects/<slug>/times.json, Sheet tổng hợp lấy tổng.
const TIMED = new Set(['make', 'replan', 'voice', 'fix', 'render', 'remask']); // không tính "Sinh kịch bản", đẩy lên…
const timesFile = (slug) => path.join(dataDir(), 'projects', slug, 'times.json');
const spent = (j, now) => ({ total: (j.renderedAt ?? now) - Date.parse(j.createdAt), render: j.renderMs ?? 0 }); // ms
function saveTime(j) {
  if (!j.slug || !TIMED.has(j.kind) || !fs.existsSync(path.dirname(timesFile(j.slug)))) return;
  const run = { kind: j.kind, at: j.createdAt, state: j.state, ...spent(j, Date.parse(j.endedAt)) };
  try { writeJSON(timesFile(j.slug), [...readJSON(timesFile(j.slug), []), run].slice(-200)); } catch { /* ổ đầy: bỏ qua số liệu */ }
}
/** tổng thời gian làm phim (ms, gồm việc đang chạy) và riêng phần render; chưa có số liệu → null */
export function filmTime(slug) {
  const runs = readJSON(timesFile(slug), []);
  const now = [...running.values()].find((j) => j.slug === slug && TIMED.has(j.kind));
  if (now) runs.push(spent(now, Date.now()));
  if (!runs.length) return null;
  return { total: runs.reduce((a, x) => a + (x.total || 0), 0), render: runs.reduce((a, x) => a + (x.render || 0), 0) };
}
/** pipeline gọi ngay khi render xong: phần đẩy lên Drive/YouTube sau đó không tính vào thời gian làm phim */
export function markRendered() {
  const j = running.get(jobContext()?.id);
  if (j) j.renderedAt = Date.now();
}

function start(j) {
  running.set(j.id, j);
  j.state = 'running'; j.startedAt = new Date().toISOString(); j.waiting = '';
  j.ctrl = new AbortController();
  const logFile = j.slug ? path.join(dataDir(), 'projects', j.slug, 'nhat-ky.log') : null;
  const log = (line) => {
    const s = String(line ?? '').replace(/\u001b\[[\d;]*m/g, '');
    for (const l of s.split(/\r?\n/)) {
      if (!l.trim()) continue;
      j.log.push({ n: seq++, t: Date.now(), l: l.slice(0, 1000) });
      if (j.log.length > MAX_LOG) j.log.splice(0, j.log.length - MAX_LOG);
      if (logFile) try { fs.appendFileSync(logFile, `${new Date().toLocaleTimeString('vi-VN')} ${l}\n`); } catch { /* thư mục phim đã bị xoá */ }
    }
  };
  j.write = log;
  const step = (name) => { j.step = name; log(`── ${name}`); };
  log(`▶ ${j.title}`);
  (async () => {
    try {
      j.result = await ctxStore.run({ id: j.id, kind: j.kind }, () => j.run({ log, signal: j.ctrl.signal, step }));
      j.state = 'done';
      log('✓ Xong.');
    } catch (e) {
      j.state = j.ctrl.signal.aborted || e.aborted ? 'stopped' : 'error';
      j.error = j.state === 'stopped' ? 'Đã dừng theo yêu cầu.' : String(e.message ?? e).slice(0, 2000);
      j.hint = e.hint ?? '';
      log(j.state === 'stopped' ? '■ Đã dừng.' : `✗ ${j.error}`);
      if (j.hint) log(`→ ${j.hint}`);
    }
    j.endedAt = new Date().toISOString();
    j.waiting = '';
    running.delete(j.id);
    saveTime(j);
    history.unshift({ ...pub(j), log: j.log.slice(-300) });
    history.splice(50);
    try { writeJSON(path.join(dataDir(), 'jobs.json'), history.map(({ log: _l, ...x }) => x)); } catch { /* ổ đầy: bỏ qua lịch sử */ }
    for (const fn of listeners) { try { fn(pub(j), j.log); } catch { /* thông báo lỗi không chặn hàng đợi */ } }
    setImmediate(next);
  })();
}

// ───────── khâu nặng: lần lượt giữa các phim
const lanes = new Map(); // tên → { busy: Set<token>, wait: [{ token, go }] }
const laneOf = (name) => { let L = lanes.get(name); if (!L) lanes.set(name, (L = { busy: new Set(), wait: [] })); return L; };

/** chạy fn khi tới lượt khâu `name` (LANES). Gọi trong việc thì việc hiện "Chờ lượt …" lúc chờ. Dừng việc lúc chờ → bỏ lượt. */
export async function lane(name, fn, { signal } = {}) {
  const L = laneOf(name);
  const cap = LANES[name]?.cap ?? 1;
  const ctx = jobContext();
  const me = ctx ? running.get(ctx.id) : null;
  const token = { job: me };
  if (L.busy.size >= cap) {
    const holders = [...L.busy].map((t) => t.job?.title).filter(Boolean).join(', ');
    const msg = `chờ lượt ${LANES[name]?.label ?? name}${holders ? ` (đang dùng: ${holders})` : ''}`;
    if (me) { me.waiting = msg; me.write?.(`⏳ ${msg[0].toUpperCase()}${msg.slice(1)}`); }
    await new Promise((ok, no) => {
      const w = { token, go: ok };
      L.wait.push(w);
      signal?.addEventListener('abort', () => {
        const i = L.wait.indexOf(w);
        if (i >= 0) { L.wait.splice(i, 1); no(Object.assign(new Error('Đã dừng'), { aborted: true })); }
      }, { once: true });
    });
    if (me) me.waiting = '';
  } else L.busy.add(token);
  const began = Date.now();
  try { return await fn(); } finally {
    if (me && name === 'render') me.renderMs = (me.renderMs ?? 0) + Date.now() - began;
    L.busy.delete(token);
    const w = L.wait.shift();
    if (w) { L.busy.add(w.token); w.go(); } // trao lượt thẳng cho việc chờ lâu nhất
  }
}

/** khâu nặng đang có ai dùng/chờ (cho trang Thiết lập / dải việc) */
export const laneStatus = () => Object.fromEntries(Object.keys(LANES).map((k) => { const L = laneOf(k); return [k, { busy: [...L.busy].map((t) => t.job?.title ?? ''), waiting: L.wait.length }]; }));

/** trạng thái cho trang web: các việc đang chạy + nhật ký (của mọi việc đang chạy) từ dòng `from` */
export function snapshot(from = 0) {
  const runs = [...running.values()];
  const lastDone = history[0] ?? null;
  const logOf = (j) => (j?.log ?? []).filter((x) => x.n >= from).map((x) => ({ ...x, j: j.id }));
  // kèm cả việc vừa xong khi việc khác còn chạy: không thì mất mấy dòng cuối (dòng "✗ …") của nó (bản 1.2.11, máy NTNANH2)
  const logs = [...runs.flatMap(logOf), ...logOf(lastDone)].sort((a, b) => a.n - b.n);
  return {
    current: pub(runs[0] ?? null), // giữ cho chỗ cũ chỉ cần biết "có việc đang chạy"
    running: runs.map(pub),
    last: lastDone ? { ...lastDone, log: undefined } : null,
    queue: queue.map(pub),
    log: logs,
    next: seq,
    limit: { limit: capacity.limit(), mode: capacity.mode(), max: capacity.MAX_FILMS },
  };
}

/** thiết lập số phim cùng lúc vừa đổi → xét lại hàng đợi ngay */
export const kick = () => setImmediate(next);

export const busy = () => running.size > 0 || queue.length > 0;
/** một việc đang chạy (việc chạy lâu nhất) — chỗ cũ chỉ cần biết có/không */
export const currentJob = () => pub([...running.values()][0] ?? null);
export const recent = (n = 10) => history.slice(0, n).map(({ log: _l, ...x }) => x);

/** dừng việc `id` (đang chạy hoặc đang chờ). Không có id: dừng MỌI việc đang chạy (tắt máy chủ, Telegram /dung). */
export function stop(id) {
  if (!id) { for (const j of running.values()) j.ctrl.abort(); return running.size > 0; }
  const r = running.get(id);
  if (r) { r.ctrl.abort(); return true; }
  const i = queue.findIndex((x) => x.id === id);
  if (i >= 0) { queue.splice(i, 1); setImmediate(next); return true; }
  return false;
}

/** nhật ký đầy đủ của lần chạy gần nhất cho một phim */
export function lastLogOf(slug) {
  const r = [...running.values()].find((j) => j.slug === slug);
  if (r) return r.log;
  return history.find((h) => h.slug === slug)?.log ?? [];
}
