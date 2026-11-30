"""Chỉnh nhịp đọc cả bài về một mức mục tiêu mà ít làm méo giọng.

Cách làm (thay cho atempo kéo giãn toàn bộ — dễ làm giọng bị "vỡ"):
  1. Kéo dài các khoảng ngắt tự nhiên bên trong câu (dấu phẩy, ngắt cụm) — không động vào tiếng nói.
  2. Phần còn thiếu mới co giãn bằng rubberband (giữ cao độ, chất lượng cao hơn atempo), giới hạn nhẹ.

Chạy: <python có numpy+soundfile> tools/voice_pace.py <voice gốc> <thư mục ra> --ref <manifest tham chiếu> --faster 1.10
      tổng lời mục tiêu = tổng lời của bản tham chiếu / faster
"""
import argparse, json, shutil, subprocess, tempfile
from pathlib import Path
import numpy as np
import soundfile as sf

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('out')
ap.add_argument('--ref'); ap.add_argument('--faster', type=float, default=1.10)
ap.add_argument('--pause-max', type=float, default=1.8, help='khoảng ngắt trong câu dài tối đa gấp bao nhiêu lần')
ap.add_argument('--min-tempo', type=float, default=0.94, help='rubberband chậm nhất cho phép')
ap.add_argument('--fixed', nargs=2, type=float, metavar=('GAP_SCALE', 'TEMPO'), help='dùng đúng hệ số đã chốt thay vì tính theo bản tham chiếu (giữ nhịp đồng nhất giữa các phim)')
a = ap.parse_args()

src, out = Path(a.src), Path(a.out)
m = json.loads((src / 'manifest.json').read_text(encoding='utf8'))


def gaps(x, sr, thr_db=-42, min_len=0.07):
    """các khoảng lặng bên trong câu (bỏ đầu/cuối): [(bắt đầu, kết thúc)] theo mẫu."""
    hop = int(sr * 0.01)
    n = len(x) // hop
    e = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(n)])
    quiet = 20 * np.log10(e) < thr_db
    voiced = np.where(~quiet)[0]
    if len(voiced) == 0:
        return []
    out_, i = [], voiced[0]
    while i <= voiced[-1]:
        if quiet[i]:
            j = i
            while j <= voiced[-1] and quiet[j]:
                j += 1
            if (j - i) * 0.01 >= min_len:
                out_.append((i * hop, j * hop))
            i = j
        else:
            i += 1
    return out_


wavs = {}
for l in m['lines']:
    x, sr = sf.read(src / l['file'], dtype='float32')
    wavs[l['file']] = (x if x.ndim == 1 else x.mean(1), sr)
cur = sum(len(x) / sr for x, sr in wavs.values())
total_gap = sum(sum(b - a for a, b in gaps(x, sr)) / sr for x, sr in wavs.values())
if a.fixed:
    gap_scale, tempo = a.fixed
    target = (cur + total_gap * (gap_scale - 1)) / tempo
else:
    ref = json.loads(Path(a.ref).read_text(encoding='utf8'))
    target = sum(l['duration'] for l in ref['lines']) / a.faster
    need = target - cur
    # phần kéo dài khoảng ngắt: tối đa (pause_max-1) lần tổng ngắt hiện có, phần còn lại để rubberband
    gap_scale = 1 + max(0.0, min(a.pause_max - 1, need * 0.6 / max(total_gap, 1e-6)))
    after_gap = cur + total_gap * (gap_scale - 1)
    tempo = max(a.min_tempo, min(1.0, after_gap / target))
print(f'lời hiện tại {cur:.1f}s · mục tiêu {target:.1f}s · ngắt trong câu {total_gap:.1f}s ×{gap_scale:.2f} · rubberband tempo {tempo:.3f}')

if out.exists():
    shutil.rmtree(out)
out.mkdir(parents=True)
tmp = Path(tempfile.mkdtemp())
t = 0.0
for l in m['lines']:
    x, sr = wavs[l['file']]
    parts, last = [], 0
    for g0, g1 in gaps(x, sr):
        mid = (g0 + g1) // 2
        parts += [x[last:mid], np.zeros(int((g1 - g0) * (gap_scale - 1)), np.float32)]
        last = mid
    parts.append(x[last:])
    y = np.concatenate(parts)
    p = tmp / l['file']
    sf.write(p, y, sr)
    f = out / l['file']
    af = f'rubberband=tempo={tempo:.5f}:pitchq=quality:formant=preserved:window=standard:transients=mixed' if tempo < 0.999 else 'anull'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-af', af, '-ar', '48000', '-c:a', 'pcm_s16le', f], check=True)
    d = sf.info(f).duration
    l['duration'] = round(d, 3); l['start'] = round(t, 3); l['end'] = round(t + d, 3); t += d + l.get('pause_after', 0.35)
m['total_duration'] = round(t, 3); m['pace'] = {'gap_scale': round(gap_scale, 3), 'tempo': round(tempo, 4)}
(out / 'manifest.json').write_text(json.dumps(m, ensure_ascii=False, indent=1), encoding='utf8')
shutil.rmtree(tmp, ignore_errors=True)
print(f'xong: {len(m["lines"])} câu, tổng lời {sum(l["duration"] for l in m["lines"]):.1f}s')
