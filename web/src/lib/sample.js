// Nghe thử giọng.
// - File mẫu của 25 giọng VieNeu có sẵn đóng gói trong repo (assets/voice-samples); giọng clone có mẫu từ lúc clone.
//   → phát thẳng bằng GET, KHÔNG hỏi máy chủ trước: Audio được tạo và play() ngay trong cú bấm, trình duyệt không
//   chặn vì "không phải do người dùng bấm" (trước đây chờ POST xong mới play → máy chủ bận thì bị chặn im lặng).
// - Thiếu mẫu (giọng mới thêm, file repo bị xoá): nhờ máy chủ đọc câu mẫu rồi phát.
// - Trạng thái dùng chung `sample` để nút hiện "Đang phát" + bấm lại để dừng; lỗi nào cũng báo bằng toast.
import { reactive } from 'vue';
import { get, post } from './api.js';

export const sample = reactive({ id: '', state: '' }); // state: '' | 'wait' | 'playing'
let current = null;

export function stopSample() {
  if (current) { current.onended = current.onplaying = null; current.pause(); current = null; }
  sample.id = ''; sample.state = '';
}

const MAX_WAIT_MS = 30 * 60 * 1000;
async function waitJob(jobId, toast) {
  const t0 = Date.now();
  while (Date.now() - t0 < MAX_WAIT_MS) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const s = await get('/api/job?from=999999999').catch(() => null);
    if (!s) continue;
    if (s.current?.id === jobId || s.queue.some((q) => q.id === jobId)) continue;
    if (s.last?.id === jobId && s.last.state !== 'done') { toast.error(s.last.error || 'Không đọc được câu mẫu.'); return false; }
    return true;
  }
  toast.error('Chờ đọc câu mẫu quá lâu. Xem dải tiến độ ở cuối trang rồi bấm Nghe thử lại.');
  return false;
}

/** phát url; trả '' khi phát được, hoặc tên lỗi của trình duyệt (NotSupportedError khi chưa có file mẫu…) */
function start(id, url) {
  const a = new Audio(`${url}?t=${Date.now()}`);
  current = a;
  a.onplaying = () => { if (current === a) sample.state = 'playing'; };
  a.onended = () => { if (current === a) stopSample(); };
  return a.play().then(() => '', (e) => (current === a ? e.name || 'Error' : 'AbortError'));
}

function explain(name, toast) {
  if (name === 'AbortError') return; // người dùng bấm dừng / chọn giọng khác
  if (name === 'NotAllowedError') toast.error('Trình duyệt đang chặn phát âm thanh. Bấm Nghe thử lần nữa, hoặc cho phép âm thanh với trang localhost:4720 (biểu tượng ổ khoá trên thanh địa chỉ).');
  else toast.error(`Không phát được câu mẫu (${name}). Kiểm tra loa/tai nghe rồi thử lại.`);
}

/** bấm Nghe thử: đang phát đúng giọng này thì dừng; không thì phát */
export async function playSample(id, toast) {
  if (!id) return;
  if (sample.id === id && sample.state) { stopSample(); return; }
  stopSample();
  sample.id = id; sample.state = 'wait';
  const url = `/api/voices/${encodeURIComponent(id)}/sample`;
  let err = await start(id, url);
  if (!err) return;
  if (err !== 'NotSupportedError' || id.startsWith('clone:')) { stopSample(); explain(err, toast); return; }
  // chưa có file mẫu → máy chủ đọc câu mẫu (một lần cho mọi giọng còn thiếu)
  const r = await post(url).catch((e) => { toast.error(e.message); return null; });
  if (!r || sample.id !== id) { if (sample.id === id) stopSample(); return; }
  if (!r.ready) {
    toast.info(r.behind
      ? `Đang chạy "${r.behind}". Đọc câu mẫu các giọng sẽ chạy ngay sau việc này (khoảng 1–2 phút), xong sẽ tự phát.`
      : 'VieNeu đang đọc câu mẫu cho các giọng (chỉ lần đầu, khoảng 1–2 phút). Xong sẽ tự phát.');
    if (!(await waitJob(r.id, toast)) || sample.id !== id) { if (sample.id === id) stopSample(); return; }
  }
  err = await start(id, url);
  if (err) { stopSample(); explain(err, toast); }
}
