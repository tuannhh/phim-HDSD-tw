"""Khử ồn file giọng mẫu (trước khi clone) bằng bộ khử nhiễu AI của VieNeu-TTS.

  <python> -X utf8 tools/py/clean_sample.py <vào.wav> <ra.wav>

Bộ khử nhiễu là lõi "denoise" của resemble-enhance (mạng UNet, chạy ONNX, không cần torch) — chính bộ VieNeu dùng
khi clone, chỉ tách ra để TW nghe thử kết quả TRƯỚC khi clone. Đầu ra: wav mono 44,1 kHz 16-bit, đỉnh -1 dBFS.
Tiếng ồn đều (quạt, điều hoà, ù điện) đã được ffmpeg (afftdn) giảm trước ở chế độ "Khử ồn mạnh".
"""
import os
import sys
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

REPO = "pnnbao-ump/VieNeu-TTS-v3-Turbo"


def model_path():
    from huggingface_hub import hf_hub_download
    try:  # model đã tải khi cài VieNeu → không cần mạng
        return hf_hub_download(REPO, "denoiser.onnx", local_files_only=True)
    except Exception:  # noqa: BLE001
        return hf_hub_download(REPO, "denoiser.onnx")


def main():
    src, out = sys.argv[1], sys.argv[2]
    from vieneu._v3_turbo_engine.onnx_denoiser import OnnxDenoiser
    wav, sr = sf.read(src, dtype="float32")
    if wav.ndim > 1:
        wav = wav.mean(axis=1)
    try:
        den = OnnxDenoiser(model_path())
    except Exception as e:  # noqa: BLE001
        print(f"LỖI: không nạp được bộ khử nhiễu của VieNeu ({e}).", flush=True)
        sys.exit(2)
    clean = den.denoise(wav, sr)
    peak = float(np.max(np.abs(clean))) or 1.0
    clean = np.clip(clean * (0.89 / peak), -1, 1)
    sf.write(out, clean, 44100, subtype="PCM_16")
    print(f"Xong khử ồn: {len(clean) / 44100:.1f} giây", flush=True)


if __name__ == "__main__":
    main()
