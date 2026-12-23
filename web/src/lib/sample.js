// Nghe thử giọng.
// - File mẫu của 23 giọng VieNeu có sẵn đóng gói trong repo (assets/voice-samples); giọng clone có mẫu từ lúc clone.
//   → phát thẳng bằng GET, KHÔNG hỏi máy chủ trước: Audio được tạo và play() ngay trong cú bấm, trình duyệt không
//   chặn vì "không phải do người dùng bấm" (trước đây chờ POST xong mới play → máy chủ bận thì bị chặn im lặng).
// - Thiếu mẫu (giọng mới thêm, file repo bị xoá): nhờ máy chủ đọc câu mẫu rồi phát.
// - Trạng thái dùng chung `sample` để nút hiện "Đang phát 0:02 / 0:04" + bấm lại để dừng; lỗi nào cũng báo bằng toast.
// - Thời gian chạy mà không nghe tiếng = âm thanh bị tắt ngoài trang (tab/trang bị tắt tiếng, âm lượng Windows, sai loa):
//   trang hiện lời nhắc kiểm tra + link mở file mẫu ở tab mới. Thời gian KHÔNG chạy sau 6 giây = trình duyệt kẹt → báo lỗi.
import { reactive } from 'vue';
import { get, post } from './api.js';

export const sample = reactive({ id: '', state: '', pos: 0, dur: 0 }); // state: '' | 'wait' | 'playing'
let current = null;
let watchdog = 0;
// 'oneai:<mã>' = giọng AMIS OneAI (file mẫu tải từ OneAI một lần), còn lại là giọng VieNeu / giọng đã clone trên máy
export const sampleUrl = (id) => (id.startsWith('oneai:') ? `/api/oneai/voices/${encodeURIComponent(id.slice(6))}/sample` : `/api/voices/${encodeURIComponent(id)}/sample`);

export function stopSample() {
  clearInterval(watchdog);
  if (current) { current.onended = current.onplaying = current.ontimeupdate = null; current.pause(); current = null; }
  sample.id = ''; sample.state = ''; sample.pos = 0; sample.dur = 0;
}

const MAX_WAIT_MS = 30 * 60 * 1000;
async function waitJob(jobId, toast) {
  const t0 = Date.now();
  while (Date.now() - t0 < MAX_WAIT_MS) {
    await new Promise((ok) => setTimeout(ok, 1500));
    const s = await get('/api/job?from=999999999').catch(() => null);
    if (!s) continue;
    if ((s.running ?? []).some((r) => r.id === jobId) || s.queue.some((q) => q.id === jobId)) continue;
    if (s.last?.id === jobId && s.last.state !== 'done') { toast.error(s.last.error || 'Không đọc được câu mẫu.'); return false; }
    return true;
  }
  toast.error('Chờ đọc câu mẫu quá lâu. Xem dải tiến độ ở cuối trang rồi bấm Nghe thử lại.');
  return false;
}

/** phát url; trả '' khi phát được, hoặc tên lỗi của trình duyệt (NotSupportedError khi chưa có file mẫu…) */
function start(id, url, toast) {
  const a = new Audio(`${url}?t=${Date.now()}`);
  current = a;
  a.onplaying = () => {
    if (current !== a) return;
    sample.state = 'playing';
    clearInterval(watchdog);
    let last = -1, still = 0;
    watchdog = setInterval(() => {
      if (current !== a) return clearInterval(watchdog);
      if (a.paused || a.currentTime !== last) { last = a.currentTime; still = 0; return; }
      if (++still >= 6) { stopSample(); toast?.error('Trình duyệt không phát được câu mẫu (bị kẹt). Tải lại trang (Ctrl+F5) rồi bấm Nghe thử lại.'); }
    }, 1000);
  };
  a.ontimeupdate = () => { if (current === a) { sample.pos = a.currentTime; sample.dur = Number.isFinite(a.duration) ? a.duration : 0; } };
  a.onended = () => { if (current === a) stopSample(); };
  return a.play().then(() => '', (e) => (current === a ? e.name || 'Error' : 'AbortError'));
}

function explain(name, toast) {
  if (name === 'AbortError') return; // người dùng bấm dừng / chọn giọng khác
  if (name === 'NotAllowedError') toast.error(`Trình duyệt đang chặn phát âm thanh. Bấm Nghe thử lần nữa, hoặc cho phép âm thanh với trang ${location.host} (biểu tượng ổ khoá trên thanh địa chỉ).`);
  else toast.error(`Không phát được câu mẫu (${name}). Kiểm tra loa/tai nghe rồi thử lại.`);
}

/** bấm Nghe thử: đang phát đúng giọng này thì dừng; không thì phát */
export async function playSample(id, toast) {
  if (!id) return;
  if (sample.id === id && sample.state) { stopSample(); return; }
  stopSample();
  sample.id = id; sample.state = 'wait';
  const url = sampleUrl(id);
  let err = await start(id, url, toast);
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
  err = await start(id, url, toast);
  if (err) { stopSample(); explain(err, toast); }
}

/** "0:02 / 0:04" cho nút đang phát */
export const sampleClock = () => {
  const f = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  return sample.dur ? `${f(sample.pos)} / ${f(sample.dur)}` : f(sample.pos);
};
