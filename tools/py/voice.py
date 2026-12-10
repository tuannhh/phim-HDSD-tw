"""Sinh voice tiếng Việt cho video bằng VieNeu-TTS v3 Turbo (chạy trên máy, CPU).

Cách chạy (luôn dùng python trong .venv của VieNeu):
  PY = D:\\MISA-project\\vieneu-tts\\VieNeu-TTS\\.venv\\Scripts\\python.exe

  $PY voice.py --list                                   # danh sách giọng (giới tính · miền · phong cách)
  $PY voice.py --text "Xin chào" --voice "Thanh Bình" -o hello.wav
  $PY voice.py script.json -o out_dir                   # đọc cả kịch bản

Kịch bản (script.json):
  {
    "voices": {                       # nhân vật -> giọng có sẵn, hoặc đường dẫn file .wav 3–8s để clone
      "dan_chuyen": "Thanh Bình",
      "lan": "Đoan Trang",
      "toi": "D:/giong/toi.wav"
    },
    "gap": 0.35,                       # nghỉ mặc định giữa các câu (giây), tuỳ chọn
    "seed": 1234,                      # tuỳ chọn; cùng seed + cùng câu => ra đúng file cũ
    "lines": [
      {"who": "dan_chuyen", "text": "Chào mừng các bạn..."},
      {"who": "lan", "text": "Sao hôm nay anh về sớm thế?", "pause_after": 0.8}
    ]
  }

Kết quả trong out_dir:
  line_001.wav ...   từng câu (48 kHz mono), tiện đặt riêng trên timeline
  full.wav           cả kịch bản ghép lại, có khoảng nghỉ
  manifest.json      thời điểm bắt đầu/kết thúc, độ dài, nhân vật, giọng của từng câu
  subtitles.srt      phụ đề khớp với full.wav

Câu nào đã có file và nội dung/giọng/seed không đổi thì được giữ nguyên (không sinh lại),
nên sửa 1 câu chỉ tốn thời gian cho đúng câu đó. Dùng --force để sinh lại tất cả.
"""
import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("HF_HOME", r"D:\hf-cache")              # model nằm ở ổ D
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except AttributeError:
    pass

import vcrt  # noqa: E402,F401  nạp msvcp140 mới trước onnxruntime (máy có VC++ cũ)
import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402

_TTS = None


def tts():
    global _TTS
    if _TTS is None:
        import logging
        logging.getLogger("huggingface_hub").setLevel(logging.ERROR)
        from vieneu import Vieneu
        t0 = time.perf_counter()
        _TTS = Vieneu()
        print(f"[vieneu] nạp model {time.perf_counter() - t0:.1f}s", file=sys.stderr)
    return _TTS


def synth(text, voice, seed, **kw):
    """voice: tên giọng có sẵn hoặc đường dẫn .wav để clone.
    kw: tham số lấy mẫu tuỳ chọn (temperature, top_k) — thấp hơn thì giọng ổn định hơn, ít vỡ tiếng."""
    if seed is not None:
        np.random.seed(seed)
    kw = {k: v for k, v in kw.items() if v is not None}
    if voice and Path(voice).suffix.lower() in {".wav", ".mp3", ".flac", ".m4a"}:
        if not Path(voice).exists():
            sys.exit(f"Không thấy file giọng mẫu: {voice}")
        return tts().infer(text, ref_audio=str(voice), **kw)
    return tts().infer(text, voice=voice, **kw)


def srt_time(t):
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def run_script(script_path, out_dir, force):
    spec = json.loads(Path(script_path).read_text(encoding="utf-8"))
    voices = spec.get("voices", {})
    gap_default = float(spec.get("gap", 0.35))
    base_seed = spec.get("seed", 1234)
    lines = spec["lines"]
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    old = {}
    mf = out / "manifest.json"
    if mf.exists() and not force:
        old = {x["file"]: x.get("hash") for x in json.loads(mf.read_text(encoding="utf-8"))["lines"]}

    sr = 48000
    items, chunks, t = [], [], 0.0
    for i, ln in enumerate(lines, 1):
        who = ln.get("who")
        voice = ln.get("voice") or voices.get(who) or who
        if not voice:
            sys.exit(f"Câu {i}: chưa gán giọng cho nhân vật '{who}'.")
        seed = None if base_seed is None else int(base_seed) + i
        samp = {k: ln.get(k, spec.get(k)) for k in ("temperature", "top_k")}
        samp = {k: v for k, v in samp.items() if v is not None}
        key = [ln["text"], voice, seed] + ([samp] if samp else [])  # không đặt temperature thì hash như cũ
        h = hashlib.sha1(json.dumps(key, ensure_ascii=False).encode()).hexdigest()[:12]
        fname = f"line_{i:03}.wav"
        fpath = out / fname
        if fpath.exists() and old.get(fname) == h:
            audio, sr = sf.read(str(fpath), dtype="float32")
            status = "giữ"
        else:
            t0 = time.perf_counter()
            audio = synth(ln["text"], voice, seed, **samp)
            sr = tts().sample_rate
            sf.write(str(fpath), audio, sr)
            status = f"sinh {time.perf_counter() - t0:.1f}s"
        dur = len(audio) / sr
        pause = float(ln.get("pause_after", gap_default))
        items.append({"index": i, "file": fname, "who": who, "voice": voice, "text": ln["text"],
                      "start": round(t, 3), "end": round(t + dur, 3), "duration": round(dur, 3),
                      "pause_after": pause, "hash": h})
        print(f"{i:>3}. [{who}] {dur:5.2f}s  ({status})  {ln['text'][:60]}")
        chunks += [audio.astype(np.float32), np.zeros(int(pause * sr), dtype=np.float32)]
        t += dur + pause

    if chunks:
        chunks.pop()  # bỏ khoảng nghỉ sau câu cuối
    full = np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)
    sf.write(str(out / "full.wav"), full, sr)
    total = len(full) / sr
    mf.write_text(json.dumps({"sample_rate": sr, "total_duration": round(total, 3), "lines": items},
                             ensure_ascii=False, indent=2), encoding="utf-8")
    srt = "\n".join(f"{x['index']}\n{srt_time(x['start'])} --> {srt_time(x['end'])}\n{x['text']}\n" for x in items)
    (out / "subtitles.srt").write_text(srt, encoding="utf-8")
    print(f"Xong: {len(items)} câu, tổng {total:.1f}s -> {out}")


def main():
    ap = argparse.ArgumentParser(description="Sinh voice tiếng Việt bằng VieNeu-TTS")
    ap.add_argument("script", nargs="?", help="file kịch bản .json")
    ap.add_argument("-o", "--out", help="thư mục ra (kịch bản) hoặc file .wav (--text)")
    ap.add_argument("--text")
    ap.add_argument("--voice", default="Thanh Bình")
    ap.add_argument("--seed", type=int, default=1234)
    ap.add_argument("--temperature", type=float, help="độ ngẫu nhiên khi đọc (mặc định model 0.8; 0.5 ổn định hơn)")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--force", action="store_true", help="sinh lại tất cả câu")
    a = ap.parse_args()

    if a.list:
        for label, _ in tts().list_preset_voices():
            print(label)
        return
    if a.text:
        out = Path(a.out or "voice.wav")
        out.parent.mkdir(parents=True, exist_ok=True)
        audio = synth(a.text, a.voice, a.seed, temperature=a.temperature)
        sf.write(str(out), audio, tts().sample_rate)
        print(f"Xong: {len(audio) / tts().sample_rate:.2f}s -> {out}")
        return
    if not a.script:
        ap.error("cần file kịch bản .json, hoặc --text, hoặc --list")
    run_script(a.script, a.out or (Path(a.script).with_suffix("").as_posix() + "_voice"), a.force)


if __name__ == "__main__":
    main()
