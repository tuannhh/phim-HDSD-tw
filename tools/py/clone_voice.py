"""Clone giọng cho TW Film Agent bằng VieNeu-TTS v3 Turbo.

  <python> -X utf8 tools/py/clone_voice.py <file mẫu> <thư mục giọng> "<câu đọc thử>" [--da-khu-on]

--da-khu-on: file mẫu đã được ứng dụng cắt đoạn và khử ồn sẵn (tools/voice-sample.mjs) → không khử nhiễu lại.

Yêu cầu file mẫu (theo tài liệu VieNeu): 3–8 giây là đủ (nhận tới 60 giây, tự lấy đoạn đầu), MỘT người nói,
giọng rõ, ít tiếng nền; wav/mp3/m4a/flac. VieNeu tự khử nhiễu và chỉ dùng tối đa 8 giây.
Kết quả trong <thư mục giọng>: ref.wav (đã khử nhiễu, cắt lặng, ≤ 8 giây — dùng khi đọc), sample.wav (câu đọc thử).
"""
import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
if not os.environ.get("HF_HOME") and Path("D:/hf-cache").exists():
    os.environ["HF_HOME"] = "D:/hf-cache"
try:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
except AttributeError:
    pass

import vcrt  # noqa: E402,F401  nạp msvcp140 mới trước onnxruntime (máy có VC++ cũ)
import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402


def trim(x, sr, thr_db=-40):
    hop = int(sr * 0.01)
    n = len(x) // hop
    e = 20 * np.log10(np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12))
    v = np.where(e > thr_db)[0]
    if len(v) == 0:
        return x[:0]
    a, b = max(0, v[0] - 10) * hop, min(n, v[-1] + 10) * hop
    return x[a:b]


def main():
    src, out, text = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    cleaned = "--da-khu-on" in sys.argv[4:]  # ứng dụng đã cắt đoạn + khử ồn theo mức TW chọn (hoặc TW chọn không khử)
    out.mkdir(parents=True, exist_ok=True)
    from vieneu import Vieneu
    t0 = time.perf_counter()
    tts = Vieneu()
    print(f"nạp model {time.perf_counter() - t0:.1f}s", flush=True)
    if cleaned:
        wav, sr = sf.read(str(src), dtype="float32")
    else:
        print("khử nhiễu file mẫu…", flush=True)
        wav, sr = tts.denoise(str(src))
    wav = np.asarray(wav, dtype=np.float32)
    if wav.ndim > 1:
        wav = wav.mean(1)
    wav = trim(wav, sr)
    dur = len(wav) / sr
    if dur < 2.5:
        print(f"LỖI: sau khi bỏ khoảng lặng, giọng chỉ còn {dur:.1f} giây — cần ít nhất 3 giây nói rõ.", flush=True)
        sys.exit(2)
    if dur > 8.0:
        wav = wav[: int(8.0 * sr)]
        dur = 8.0
    peak = float(np.max(np.abs(wav))) or 1.0
    wav = wav * (0.89 / peak)
    sf.write(str(out / "ref.wav"), wav, sr)
    print(f"giọng mẫu dùng: {dur:.1f} giây", flush=True)
    tts.add_voice("giong-moi", str(out / "ref.wav"), denoise=False)
    np.random.seed(2026)
    audio = tts.infer(text, voice="giong-moi", temperature=0.5)
    sf.write(str(out / "sample.wav"), audio, tts.sample_rate)
    (out / "clone.json").write_text(json.dumps({"refSeconds": round(dur, 2)}, ensure_ascii=False), encoding="utf-8")
    print("Xong: đã lưu giọng và câu đọc thử.", flush=True)


if __name__ == "__main__":
    main()
