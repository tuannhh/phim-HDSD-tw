// Trạng thái dùng chung: danh mục (sản phẩm, giọng…), đăng nhập Claude Code, hàng đợi việc (hỏi máy chủ định kỳ).
import { reactive } from 'vue';
import { get } from './api.js';

export const store = reactive({
  meta: null,
  auth: null,
  // running: các việc đang chạy (Beta: dựng nhiều phim cùng lúc); logs: nhật ký theo id việc; log: nhật ký việc đầu tiên
  job: { current: null, running: [], last: null, queue: [], log: [], logs: {}, next: 0, loaded: false, limit: null }, // loaded: đã đọc trạng thái lần đầu
  jobTick: 0, // tăng mỗi khi một việc kết thúc → trang đang mở tự tải lại
  offline: false,
  update: null,   // bản mới trên GitHub (GET /api/update)
  updating: null, // { from, to } khi đang cập nhật — App hiện màn chờ khởi động lại
});

export async function loadMeta() { store.meta = await get('/api/meta'); return store.meta; }
export async function loadUpdate(fresh = false) { store.update = await get(`/api/update${fresh ? '?fresh=1' : ''}`); return store.update; }
export async function loadAuth(fresh = false) { store.auth = await get(`/api/auth${fresh ? '?fresh=1' : ''}`); return store.auth; }

let timer = null;
let from = 0;
let prevIds = null;
export function startJobPolling() {
  if (timer) return;
  const tick = async () => {
    try {
      const s = await get(`/api/job?from=${from}`);
      store.offline = false;
      const running = s.running ?? (s.current ? [s.current] : []);
      const ids = running.map((j) => j.id);
      const logs = { ...store.job.logs };
      for (const l of s.log) { if (l.n >= from) (logs[l.j] ??= []).push(l); }
      // giữ nhật ký của việc đang chạy + việc vừa xong; bỏ việc cũ hơn
      const keep = new Set([...ids, s.last?.id].filter(Boolean));
      for (const k of Object.keys(logs)) { if (!keep.has(k)) delete logs[k]; else if (logs[k].length > 600) logs[k] = logs[k].slice(-600); }
      from = s.next ?? from;
      if (prevIds && prevIds.some((id) => !ids.includes(id))) store.jobTick++; // có việc vừa kết thúc → trang đang mở tải lại
      prevIds = ids;
      Object.assign(store.job, { current: s.current, running, last: s.last, queue: s.queue, logs, log: logs[ids[0] ?? s.last?.id] ?? [], limit: s.limit ?? null, loaded: true });
    } catch { store.offline = true; }
    timer = setTimeout(tick, store.job.running.length ? 1200 : 3000);
  };
  tick();
}

/** việc đang chạy của một phim (hoặc null) */
export const runningOf = (slug) => store.job.running.find((j) => j.slug === slug) ?? null;
/** phim có việc đang chạy hoặc đang chờ */
export const filmBusy = (slug) => !!runningOf(slug) || store.job.queue.some((j) => j.slug === slug);

export const voiceLabel = (id) => {
  const v = store.meta?.voices?.find((x) => x.id === (store.meta?.defaults?.[id] ?? id));
  if (!v) return id || '';
  return id === 'nu' || id === 'nam' ? `Giọng ${id === 'nu' ? 'nữ' : 'nam'} mặc định (${v.name})` : v.name;
};
