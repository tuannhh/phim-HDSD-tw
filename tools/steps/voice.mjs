// Bước 4 — lời đọc bằng VieNeu-TTS trên máy (không dùng dịch vụ TTS online), hoặc cắt từ voice TW thu sẵn
// (film.voiceSource === 'upload', xem voice-upload.mjs). VieNeu là mặc định.
// Chỉ sinh lại câu có nội dung/giọng/tham số đổi (tts_lines.py so hash từng câu) → sửa một câu chỉ mất vài giây.
import path from 'node:path';
import { P, readJSON, writeJSON, run, exists } from '../lib.mjs';
import { ROOT } from '../platform.mjs';
import { settings, VIENEU_PY, pyEnv } from '../config.mjs';
import * as voices from '../voices.mjs';
import { speakable } from './script.mjs';
import { voiceFromUpload } from './voice-upload.mjs';
import { voiceFromOneai } from '../tts/oneai.mjs';
import { lane } from '../jobs.mjs';

export async function voice(slug, { log = console.log, signal } = {}) {
  const p = P(slug);
  const film = readJSON(p.film);
  if (film.voiceSource === 'upload') return voiceFromUpload(slug, { log }); // phim dùng voice thu sẵn: cắt file thu, không gọi VieNeu
  if (film.voiceSource === 'oneai') return voiceFromOneai(slug, { log, signal }); // Beta 22/12: giọng AMIS OneAI
  const py = VIENEU_PY();
  if (!py || !exists(py)) throw new Error('Chưa cài VieNeu-TTS trên máy. Chạy setup.cmd, hoặc chỉ đường dẫn VieNeu ở trang Thiết lập.');
  const lines = speakable(slug);
  if (!lines.length) throw new Error('Chưa có kịch bản.');
  const v = settings().voice;
  const job = {
    voice: voices.resolve(film.voice || 'nu'),
    temperature: v.temperature, gap_scale: v.gapScale, tempo: v.tempo, lufs: v.lufs,
    out: p.voice,
    lines: lines.map((l) => ({ id: l.id, say: l.say })),
  };
  const jf = path.join(p.voice, 'job.json');
  writeJSON(jf, job);
  log(`Lời đọc: giọng ${voices.labelOf(film.voice || 'nu')}, ${lines.length} câu (câu không đổi được giữ nguyên).`);
  let err = '';
  const env = pyEnv();
  // VieNeu nạp model vào RAM/GPU: nhiều phim dựng cùng lúc thì sinh giọng LẦN LƯỢT (tools/jobs.mjs lane)
  const code = await lane('voice', () => run(py, ['-X', 'utf8', path.join(ROOT, 'tools/py/tts_lines.py'), jf], {
    env, signal,
    onLine: (l) => {
      if (/HF_TOKEN|unauthenticated|Warning:|warnings\.warn|FutureWarning|UserWarning/.test(l)) return;
      if (/Error|Traceback|LỖI/.test(l)) err = l;
      log(`  ${l}`);
    },
  }), { signal });
  if (code !== 0) {
    // bản cài từ 1.2.8 kèm sẵn thư viện C++ (tools/py/vcrt.py); vẫn lỗi DLL thì chỉ cách tự cài bản Microsoft mới
    const dll = /DLL load failed|DLL initialization/i.test(err) ? ' Máy cần bộ thư viện Microsoft Visual C++ mới: tải và cài https://aka.ms/vs/17/release/vc_redist.x64.exe rồi khởi động lại máy, sau đó dựng lại.' : '';
    throw new Error(`VieNeu dừng lỗi${err ? `: ${err.slice(0, 200)}` : ''}.${dll}`);
  }
  const man = readJSON(path.join(p.voice, 'manifest.json'));
  return man;
}

/** độ dài ước lượng khi lời đọc chưa sinh xong (AI lập kế hoạch hình song song với VieNeu) */
export function estimate(slug) {
  const p = P(slug);
  const man = readJSON(path.join(p.voice, 'manifest.json'), { lines: [] });
  const have = Object.fromEntries(man.lines.map((l) => [l.id, l]));
  return {
    estimated: true,
    lines: speakable(slug).map((l) => have[l.id] ?? { id: l.id, file: `final/${l.id}.wav`, duration: +(l.say.split(/\s+/).length / 3.7 + 0.5).toFixed(2), est: true }),
  };
}
