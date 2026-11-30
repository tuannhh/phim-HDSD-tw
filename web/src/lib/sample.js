// Nghe thử giọng: giọng clone có sẵn file mẫu; giọng VieNeu có sẵn thì lần đầu phải cho VieNeu đọc câu mẫu (vài giây đến vài chục giây).
import { get, post } from './api.js';
import { store } from './store.js';

let current = null;
export function stopSample() { if (current) { current.pause(); current = null; } }

export async function playSample(id, toast) {
  if (!id) return;
  stopSample();
  const url = `/api/voices/${encodeURIComponent(id)}/sample`;
  if (!id.startsWith('clone:')) {
    const r = await post(`${url}`).catch((e) => { toast.error(e.message); return null; });
    if (!r) return;
    if (!r.ready) {
      toast.info('VieNeu đang đọc câu mẫu cho giọng này (chỉ lần đầu). Xong sẽ tự phát.');
      const jobId = r.id;
      for (let i = 0; i < 180; i++) {
        await new Promise((ok) => setTimeout(ok, 1500));
        const s = await get('/api/job?from=999999999').catch(() => null);
        const running = s && (s.current?.id === jobId || s.queue.some((q) => q.id === jobId));
        if (!running) { if (s?.last?.id === jobId && s.last.state === 'error') { toast.error(s.last.error || 'Không đọc được câu mẫu.'); return; } break; }
      }
    }
  }
  current = new Audio(`${url}?t=${Date.now()}`);
  current.play().catch(() => toast.error('Không phát được âm thanh mẫu.'));
  void store;
}
