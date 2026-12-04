// Hàng đợi việc: mỗi lúc chạy MỘT việc nặng (dựng phim, sinh giọng, clone giọng…) để máy cấu hình thấp không bị quá tải.
// Trang web hỏi GET /api/job?from=<n> để lấy nhật ký mới; Telegram nhận thông báo khi việc xong / lỗi.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { dataDir } from './config.mjs';
import { readJSON, writeJSON } from './lib.mjs';

const MAX_LOG = 4000;
let seq = 0;
const queue = [];          // việc đang chờ
let current = null;        // việc đang chạy
const history = readJSON(path.join(dataDir(), 'jobs.json'), []).slice(0, 50).map((j) => ({ ...j, state: j.state === 'running' ? 'error' : j.state }));
const listeners = new Set();
const ctxStore = new AsyncLocalStorage();

/** việc đang chạy trong luồng gọi hiện tại (để ghi token AI theo lần dựng phim). Gọi ngoài việc → null. */
export const jobContext = () => ctxStore.getStore() ?? null;

// đang cập nhật ứng dụng (máy chủ sắp tắt để thay file): không nhận việc mới, việc nhận vào sẽ mất khi máy chủ tắt
let locked = '';
export const lock = (msg) => { locked = String(msg ?? ''); };

export const onFinish = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const pub = (j) => j && { id: j.id, kind: j.kind, slug: j.slug, title: j.title, state: j.state, step: j.step, startedAt: j.startedAt, endedAt: j.endedAt, error: j.error, hint: j.hint, result: j.result, by: j.by, logCount: j.log?.length ?? 0 };

/** việc cùng loại đang chạy/chờ (để không xếp trùng, ví dụ bấm "Nghe thử" nhiều lần). */
export const findActive = (kind) => pub([current, ...queue].find((j) => j && j.kind === kind && ['queued', 'running'].includes(j.state)));

/** thêm việc. run({ log, signal, step }) → kết quả. Trả job công khai.
 *  front=true: việc ngắn người dùng đang chờ (nghe thử giọng) — xếp lên đầu hàng, chạy ngay sau việc hiện tại. */
export function enqueue({ kind, slug = null, title, by = 'web', run, front = false }) {
  if (locked) throw Object.assign(new Error(locked), { status: 409 });
  if (slug && [current, ...queue].some((j) => j && j.slug === slug && j.state !== 'done')) {
    throw Object.assign(new Error('Phim này đang có việc chạy hoặc đang chờ — đợi xong hoặc bấm Dừng.'), { status: 409 });
  }
  if (queue.length >= 20) throw Object.assign(new Error('Hàng đợi đã đầy (20 việc).'), { status: 429 });
  const j = { id: `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`, kind, slug, title, by, run, state: 'queued', log: [], createdAt: new Date().toISOString() };
  if (front) queue.unshift(j); else queue.push(j);
  setImmediate(next);
  return pub(j);
}

async function next() {
  if (current || !queue.length) return;
  const j = (current = queue.shift());
  j.state = 'running'; j.startedAt = new Date().toISOString();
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
  const step = (name) => { j.step = name; log(`── ${name}`); };
  log(`▶ ${j.title}`);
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
  history.unshift({ ...pub(j), log: j.log.slice(-300) });
  history.splice(50);
  try { writeJSON(path.join(dataDir(), 'jobs.json'), history.map(({ log: _l, ...x }) => x)); } catch { /* ổ đầy: bỏ qua lịch sử */ }
  const done = j;
  current = null;
  for (const fn of listeners) { try { fn(pub(done), done.log); } catch { /* thông báo lỗi không chặn hàng đợi */ } }
  setImmediate(next);
}

/** trạng thái cho trang web: việc đang chạy + nhật ký từ dòng `from` */
export function snapshot(from = 0) {
  const j = current ?? null;
  const lastDone = history[0] ?? null;
  const src = j ?? (lastDone ? { ...lastDone, log: lastDone.log ?? [] } : null);
  return {
    current: pub(j),
    last: lastDone ? { ...lastDone, log: undefined } : null,
    queue: queue.map(pub),
    log: (src?.log ?? []).filter((x) => x.n >= from),
    next: seq,
  };
}

export const busy = () => !!current || queue.length > 0;
export const currentJob = () => pub(current);
export const recent = (n = 10) => history.slice(0, n).map(({ log: _l, ...x }) => x);

export function stop(id) {
  if (current && (!id || current.id === id)) { current.ctrl.abort(); return true; }
  const i = queue.findIndex((x) => x.id === id);
  if (i >= 0) { queue.splice(i, 1); return true; }
  return false;
}

/** nhật ký đầy đủ của lần chạy gần nhất cho một phim */
export function lastLogOf(slug) {
  if (current?.slug === slug) return current.log;
  return history.find((h) => h.slug === slug)?.log ?? [];
}
