// Nghe thử giọng.
// - Giọng clone: có sẵn file mẫu từ lúc clone.
// - Giọng VieNeu có sẵn: máy chủ sinh câu mẫu cho mọi giọng một lần (lúc khởi động hoặc lần bấm đầu), rồi lưu lại.
//   Nếu đang có việc dựng phim chạy, việc đọc mẫu xếp ngay sau việc đó; trang báo rõ phải chờ gì, không im lặng.
import { get, post } from './api.js';

let current = null;
export function stopSample() { if (current) { current.pause(); current = null; } }

const MAX_WAIT_MS = 30 * 60 * 1000;

async function waitJob(jobId, toast) {
  const t0 = Date.now();
  while (Date.now() - t0 < MAX_WAIT_MS) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const s = await get('/api/job?from=999999999').catch(() => null);
    if (!s) continue;
    const pending = s.current?.id === jobId || s.queue.some((q) => q.id === jobId);
    if (pending) continue;
    if (s.last?.id === jobId && s.last.state !== 'done') { toast.error(s.last.error || 'Không đọc được câu mẫu.'); return false; }
    return true;
  }
  toast.error('Chờ đọc câu mẫu quá lâu. Xem dải tiến độ ở cuối trang rồi bấm Nghe thử lại.');
  return false;
}

export async function playSample(id, toast) {
  if (!id) return;
  stopSample();
  const url = `/api/voices/${encodeURIComponent(id)}/sample`;
  if (!id.startsWith('clone:')) {
    const r = await post(url).catch((e) => { toast.error(e.message); return null; });
    if (!r) return;
    if (!r.ready) {
      toast.info(r.behind
        ? `Đang chạy "${r.behind}". Đọc câu mẫu các giọng sẽ chạy ngay sau việc này (khoảng 1–2 phút), xong sẽ tự phát.`
        : 'VieNeu đang đọc câu mẫu cho các giọng (chỉ lần đầu, khoảng 1–2 phút). Xong sẽ tự phát.');
      if (!(await waitJob(r.id, toast))) return;
    }
  }
  current = new Audio(`${url}?t=${Date.now()}`);
  current.play().catch(() => toast.error('Không phát được âm thanh mẫu. Kiểm tra loa hoặc tai nghe.'));
}
