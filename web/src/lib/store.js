// Trạng thái dùng chung: danh mục (sản phẩm, giọng…), đăng nhập Claude Code, hàng đợi việc (hỏi máy chủ định kỳ).
import { reactive } from 'vue';
import { get } from './api.js';

export const store = reactive({
  meta: null,
  auth: null,
  job: { current: null, last: null, queue: [], log: [], next: 0, loaded: false }, // loaded: đã đọc trạng thái lần đầu
  jobTick: 0, // tăng mỗi khi một việc kết thúc → trang đang mở tự tải lại
  offline: false,
  update: null,   // bản mới trên GitHub (GET /api/update)
  updating: null, // { from, to } khi đang cập nhật — App hiện màn chờ khởi động lại
});

export async function loadMeta() { store.meta = await get('/api/meta'); return store.meta; }
export async function loadUpdate(fresh = false) { store.update = await get(`/api/update${fresh ? '?fresh=1' : ''}`); return store.update; }
export async function loadAuth(fresh = false) { store.auth = await get(`/api/auth${fresh ? '?fresh=1' : ''}`); return store.auth; }

let timer = null;
let lastId = null;
let from = 0;
export function startJobPolling() {
  if (timer) return;
  const tick = async () => {
    try {
      let s = await get(`/api/job?from=${from}`);
      store.offline = false;
      const id = s.current?.id ?? null;
      // đổi việc (việc mới bắt đầu, hoặc việc vừa xong → hiện nhật ký của việc gần nhất): lấy lại nhật ký từ đầu.
      // Trước đây chỉ xoá rồi giữ phần đã lấy theo `from` cũ → việc vừa lỗi chỉ còn dòng "✗ …" (máy NTNANH2 14/12)
      if (id !== lastId) { store.job.log = []; if (from !== 0) s = await get('/api/job?from=0'); from = 0; }
      const fresh = s.log.filter((l) => l.n >= from);
      store.job.log = [...store.job.log, ...fresh].slice(-600);
      from = s.next ?? from;
      if (lastId && id !== lastId) store.jobTick++;
      lastId = id;
      Object.assign(store.job, { current: s.current, last: s.last, queue: s.queue, loaded: true });
    } catch { store.offline = true; }
    timer = setTimeout(tick, store.job.current ? 1200 : 3000);
  };
  tick();
}

export const voiceLabel = (id) => {
  const v = store.meta?.voices?.find((x) => x.id === (store.meta?.defaults?.[id] ?? id));
  if (!v) return id || '';
  return id === 'nu' || id === 'nam' ? `Giọng ${id === 'nu' ? 'nữ' : 'nam'} mặc định (${v.name})` : v.name;
};
