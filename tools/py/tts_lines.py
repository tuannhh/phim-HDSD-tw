"""Sinh lời đọc cho một phim HDSD bằng VieNeu-TTS v3 Turbo (chạy trên máy).

Chạy bằng python trong .venv của VieNeu:
  <python> -X utf8 tools/py/tts_lines.py <job.json>

job.json (do tools/steps/voice.mjs ghi):
  {
    "voice": "Trúc Ly" | "D:/.../voices/<id>/ref.wav",   # giọng có sẵn hoặc file mẫu đã clone (đã khử nhiễu)
    "temperature": 0.5,                 # thấp = đọc ổn định, ít vỡ tiếng
    "gap_scale": 1.62, "tempo": 0.964,  # nhịp đọc đã chốt với TW: kéo dài ngắt trong câu, rồi rubberband rất nhẹ
    "lufs": -15,                        # bằng mức intro/outro mẫu
    "out": "<thư mục voice của phim>",
    "lines": [{"id": "s1", "say": "Chào anh chị..."}]
  }

Kết quả: <out>/raw/<id>.wav (bản gốc), <out>/final/<id>.wav (đã chỉnh nhịp + chuẩn âm lượng 48 kHz),
<out>/manifest.json { lines: [{id, file, duration, hash}] }.
Câu nào nội dung/giọng/tham số không đổi thì giữ nguyên → sửa một câu chỉ tốn thời gian cho đúng câu đó.
Mỗi câu có seed riêng suy từ id câu (thêm/bớt câu khác không làm đổi giọng các câu còn lại).
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import vcrt  # noqa: E402,F401  nạp msvcp140 mới trước onnxruntime (máy có VC++ cũ)

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
if not os.environ.get("HF_HOME") and Path("D:/hf-cache").exists():
    os.environ["HF_HOME"] = "D:/hf-cache"  # máy chính: model nằm ở ổ D
try:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    sys.stderr.reconfigure(encoding="utf-8")
except AttributeError:
    pass

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402

VER = 2  # đổi khi đổi cách xử lý → sinh lại toàn bộ
_TTS = None


def tts():
    global _TTS
    if _TTS is None:
        import logging
        logging.getLogger("huggingface_hub").setLevel(logging.ERROR)
        from vieneu import Vieneu
        t0 = time.perf_counter()
        _TTS = Vieneu()
        print(f"nạp model VieNeu {time.perf_counter() - t0:.1f}s", flush=True)
    return _TTS


_CLONED = {}


def voice_name(voice):
    """giọng có sẵn → giữ tên; file mẫu → đăng ký một lần trong tiến trình (đã khử nhiễu khi clone nên bỏ denoise)."""
    if not re.search(r"\.(wav|mp3|flac|m4a)$", voice, re.I):
        return voice
    if voice not in _CLONED:
        name = f"clone-{hashlib.sha1(voice.encode()).hexdigest()[:8]}"
        tts().add_voice(name, voice, denoise=False)
        _CLONED[voice] = name
    return _CLONED[voice]


def seed_of(line_id):
    return int(hashlib.sha1(line_id.encode()).hexdigest()[:8], 16) % 2_000_000_000


def gaps(x, sr, thr_db=-42, min_len=0.07):
    """khoảng lặng bên trong câu (bỏ đầu/cuối) theo mẫu."""
    hop = int(sr * 0.01)
    n = len(x) // hop
    if n == 0:
        return []
    e = np.sqrt(np.mean(x[: n * hop].reshape(n, hop) ** 2, axis=1) + 1e-12)
    quiet = 20 * np.log10(e) < thr_db
    voiced = np.where(~quiet)[0]
    if len(voiced) == 0:
        return []
    out, i = [], voiced[0]
    while i <= voiced[-1]:
        if quiet[i]:
            j = i
            while j <= voiced[-1] and quiet[j]:
                j += 1
            if (j - i) * 0.01 >= min_len:
                out.append((i * hop, j * hop))
            i = j
        else:
            i += 1
    return out


_RUBBERBAND = None


def has_rubberband():
    global _RUBBERBAND
    if _RUBBERBAND is None:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True)
        _RUBBERBAND = "rubberband" in r.stdout
    return _RUBBERBAND


def lufs(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.findall(r"^\s+I:\s+(-?[\d.]+) LUFS", r.stderr, re.M)
    return float(m[-1]) if m else None


def finish(raw_path, final_path, job):
    """kéo dài ngắt trong câu → rubberband tempo → chuẩn âm lượng từng câu + chặn đỉnh."""
    x, sr = sf.read(str(raw_path), dtype="float32")
    if x.ndim > 1:
        x = x.mean(1)
    gs = float(job.get("gap_scale", 1.0))
    parts, last = [], 0
    for g0, g1 in gaps(x, sr):
        mid = (g0 + g1) // 2
        parts += [x[last:mid], np.zeros(int((g1 - g0) * (gs - 1)), np.float32)]
        last = mid
    parts.append(x[last:])
    y = np.concatenate(parts)
    tmp = Path(tempfile.mkdtemp())
    try:
        a, b = tmp / "a.wav", tmp / "b.wav"
        sf.write(str(a), y, sr)
        tempo = float(job.get("tempo", 1.0))
        if tempo < 0.999 or tempo > 1.001:
            af = (f"rubberband=tempo={tempo:.5f}:pitchq=quality:formant=preserved:window=standard:transients=mixed"
                  if has_rubberband() else f"atempo={tempo:.5f}")
        else:
            af = "anull"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(a), "-af", af, "-ar", "48000", "-c:a", "pcm_s16le", str(b)], check=True)
        I = lufs(b)
        gain = 0 if I is None else round(float(job.get("lufs", -15)) - I, 2)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(b), "-af",
                        f"volume={gain}dB,alimiter=limit=0.84:level=false:attack=2:release=60",
                        "-ar", "48000", "-c:a", "pcm_s16le", str(final_path)], check=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return sf.info(str(final_path)).duration


def main():
    job = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    out = Path(job["out"])
    (out / "raw").mkdir(parents=True, exist_ok=True)
    (out / "final").mkdir(parents=True, exist_ok=True)
    mf = out / "manifest.json"
    old = {}
    if mf.exists():
        try:
            old = {x["id"]: x for x in json.loads(mf.read_text(encoding="utf-8"))["lines"]}
        except Exception:
            old = {}
    voice = job["voice"]
    temp = job.get("temperature")
    items = []
    total = len(job["lines"])
    for n, ln in enumerate(job["lines"], 1):
        lid, say = ln["id"], ln["say"].strip()
        lv = ln.get("voice") or voice  # câu có thể mang giọng riêng (sinh câu mẫu nhiều giọng trong một lần nạp model)
        raw_key = json.dumps([VER, say, lv, temp, seed_of(lid)], ensure_ascii=False)
        rh = hashlib.sha1(raw_key.encode()).hexdigest()[:12]
        fh = hashlib.sha1(json.dumps([rh, job.get("gap_scale"), job.get("tempo"), job.get("lufs")]).encode()).hexdigest()[:12]
        raw, final = out / "raw" / f"{lid}.wav", out / "final" / f"{lid}.wav"
        prev = old.get(lid, {})
        if final.exists() and prev.get("hash") == fh:
            items.append(prev)
            print(f"[{n}/{total}] {lid}: giữ ({prev['duration']:.2f}s)", flush=True)
            continue
        t0 = time.perf_counter()
        if not (raw.exists() and prev.get("raw") == rh):
            np.random.seed(seed_of(lid))
            kw = {"temperature": temp} if temp is not None else {}
            audio = tts().infer(say, voice=voice_name(lv), **kw)
            sf.write(str(raw), audio, tts().sample_rate)
        d = finish(raw, final, job)
        rec = {"id": lid, "file": f"final/{lid}.wav", "duration": round(d, 3), "hash": fh, "raw": rh}
        items.append(rec)
        print(f"[{n}/{total}] {lid}: {d:.2f}s (mất {time.perf_counter() - t0:.1f}s) {say[:60]}", flush=True)
    keep = {x["id"] for x in items}
    for sub in ("raw", "final"):
        for f in (out / sub).glob("*.wav"):
            if f.stem not in keep:
                f.unlink(missing_ok=True)
    mf.write_text(json.dumps({"voice": voice, "lines": items}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Xong lời đọc: {len(items)} câu, tổng {sum(x['duration'] for x in items):.1f}s", flush=True)


if __name__ == "__main__":
    main()
