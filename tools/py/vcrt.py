"""Nạp sẵn bộ thư viện C++ của Microsoft (msvcp140…) đi kèm ứng dụng, TRƯỚC khi import VieNeu/onnxruntime.

onnxruntime 1.24 (trong VieNeu) cần msvcp140.dll đời mới. Máy có Microsoft Visual C++ Redistributable cũ
(ví dụ 14.29 cài theo phần mềm khác) thì Windows lấy bản cũ trong System32 và import lỗi:
  ImportError: DLL load failed while importing onnxruntime_pybind11_state:
  A dynamic link library (DLL) initialization routine failed.
Nạp trước bản mới bằng đường dẫn đầy đủ thì các lần nạp sau theo tên dùng lại bản đã nạp.
Bộ DLL lấy từ thư mục Redist của Visual Studio lúc đóng gói (tools/windows/build-installer.mjs → tools/py/vcrt/),
không có trong repo. Thiếu thư mục (chạy từ mã nguồn) thì bỏ qua.
"""
import ctypes
import os
from pathlib import Path

DIR = Path(__file__).resolve().parent / "vcrt"
ORDER = ("vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll", "msvcp140_1.dll", "msvcp140_2.dll")


def preload():
    if os.name != "nt" or not DIR.is_dir():
        return
    for name in ORDER:
        f = DIR / name
        if f.is_file():
            try:
                ctypes.WinDLL(str(f))
            except OSError:
                pass


preload()
