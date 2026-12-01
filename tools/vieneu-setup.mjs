#!/usr/bin/env node
// Cài VieNeu-TTS (giọng đọc tiếng Việt chạy trên máy) cho máy mới, để clone repo về là dùng được như máy gốc:
//   1. git clone đúng bản đã kiểm với ứng dụng (VIENEU_REF) vào <ứng dụng>/VieNeu-TTS (đã .gitignore)
//   2. `uv sync`: tạo .venv (uv tự tải Python 3.12 nếu máy chưa có; bản lõi không cần PyTorch)
//   3. nạp thử model VieNeu v3 Turbo một lần để tải model về HF_HOME (máy có ổ D: dùng D:\hf-cache)
// Đã có VieNeu (Thiết lập › Thư mục VieNeu-TTS, biến VIENEU_DIR hoặc các chỗ tự tìm) thì chỉ kiểm tra model.
// Chạy: node tools/vieneu-setup.mjs   (doctor --fix và setup.cmd gọi tự động)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, IS_WIN, which, isMain } from './platform.mjs';
import { settings } from './config.mjs';
import { run, mustRun } from './lib.mjs';

export const VIENEU_REPO = 'https://github.com/pnnbao97/VieNeu-TTS.git';
export const VIENEU_REF = '512de867d49b883d50cc47989c445d070f62362f'; // bản VieNeu 3.8.4 đang dùng trên máy gốc
export const VIENEU_MODEL = 'models--pnnbao-ump--VieNeu-TTS-v3-Turbo';
const venvPy = (d) => path.join(d, IS_WIN ? '.venv/Scripts/python.exe' : '.venv/bin/python');

/** HF_HOME giống tools/py/tts_lines.py: biến môi trường, hoặc D:\hf-cache (máy có ổ D), hoặc mặc định của Hugging Face */
export function hfHome({ create = false } = {}) {
  if (process.env.HF_HOME) return process.env.HF_HOME;
  if (IS_WIN && fs.existsSync('D:/')) {
    if (create) fs.mkdirSync('D:/hf-cache', { recursive: true });
    if (fs.existsSync('D:/hf-cache')) return 'D:/hf-cache';
  }
  return path.join(os.homedir(), '.cache', 'huggingface');
}
export const modelReady = () => fs.existsSync(path.join(hfHome(), 'hub', VIENEU_MODEL, 'snapshots'));

export async function setupVieneu({ log = console.log } = {}) {
  let dir = settings().vieneuDir;
  if (!dir || !fs.existsSync(venvPy(dir))) {
    dir = path.join(ROOT, 'VieNeu-TTS');
    const git = which('git'), uv = which('uv');
    if (!git) throw new Error('Chưa có git. Cài: winget install Git.Git, mở lại cửa sổ rồi chạy lại setup.cmd');
    if (!uv) throw new Error('Chưa có uv. Cài: winget install astral-sh.uv, mở lại cửa sổ rồi chạy lại setup.cmd');
    if (!fs.existsSync(path.join(dir, '.git'))) {
      log(`Tải mã nguồn VieNeu-TTS vào ${dir}…`);
      fs.rmSync(dir, { recursive: true, force: true });
      await mustRun(git, ['clone', '--filter=blob:none', VIENEU_REPO, dir], { onLine: log });
    }
    await mustRun(git, ['-C', dir, 'fetch', '--quiet', 'origin', VIENEU_REF], { onLine: log }).catch(() => {});
    await mustRun(git, ['-C', dir, 'checkout', '--quiet', VIENEU_REF], { onLine: log });
    log('Cài thư viện Python của VieNeu (uv sync, lần đầu vài phút)…');
    await mustRun(uv, ['sync'], { cwd: dir, onLine: log });
    if (!fs.existsSync(venvPy(dir))) throw new Error(`uv sync xong nhưng chưa thấy ${venvPy(dir)}`);
  } else log(`VieNeu-TTS đã có: ${dir}`);

  const home = hfHome({ create: true });
  if (!modelReady()) {
    log(`Tải model VieNeu v3 Turbo về ${home} (lần đầu vài trăm MB)…`);
    const env = { ...process.env, HF_HOME: home, HF_HUB_DISABLE_SYMLINKS_WARNING: '1', PYTHONIOENCODING: 'utf-8' };
    const code = await run(venvPy(dir), ['-X', 'utf8', '-c', 'from vieneu import Vieneu; Vieneu(); print("model OK")'], { cwd: dir, env, onLine: log });
    if (code !== 0 || !modelReady()) throw new Error('Chưa tải được model VieNeu. Kiểm tra mạng rồi chạy lại.');
  } else log(`Model VieNeu v3 Turbo đã có (${home})`);
  return dir;
}

if (isMain(import.meta.url)) setupVieneu().then(() => console.log('VieNeu-TTS sẵn sàng.'), (e) => { console.error(`Lỗi: ${e.message}`); process.exit(1); });
