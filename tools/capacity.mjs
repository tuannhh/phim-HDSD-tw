// Số phim dựng cùng lúc (Beta). TW chọn ở Thiết lập: "Tự động" (đề xuất theo cấu hình máy) hoặc 1–3 phim.
// Mỗi phim đang dựng chiếm: ~2–4 GB RAM lúc render/sinh giọng, vài GB ổ (khung hình, video trung gian), 1 phiên Claude.
// Các khâu nặng (sinh giọng VieNeu, render, quay màn hình) vẫn chạy LẦN LƯỢT giữa các phim (jobs.lane) — dựng song song
// chủ yếu để phần AI (chạy trên mây: viết lời, dò đường, lập kế hoạch hình) của phim này chạy trong lúc phim kia render.
import fs from 'node:fs';
import os from 'node:os';
import { settings, dataDir } from './config.mjs';

export const MAX_FILMS = 3;
const GB = 2 ** 30;

function diskFreeGB() {
  try { const s = fs.statfsSync(dataDir()); return Math.round((s.bavail * s.bsize) / GB); } catch { return null; }
}

/** đề xuất số phim dựng cùng lúc theo CPU, RAM, ổ trống của thư mục dữ liệu. Trả { n, cores, ramGB, diskGB, reasons[] } */
export function recommend({ cores = os.cpus().length, ramGB = os.totalmem() / GB, diskGB = diskFreeGB() } = {}) {
  const byCpu = cores >= 12 ? 3 : cores >= 8 ? 2 : 1;
  const byRam = ramGB >= 30 ? 3 : ramGB >= 15 ? 2 : 1; // máy 16/32 GB báo thiếu một chút
  const byDisk = diskGB == null ? MAX_FILMS : diskGB >= 60 ? 3 : diskGB >= 25 ? 2 : 1;
  const n = Math.max(1, Math.min(MAX_FILMS, byCpu, byRam, byDisk));
  const r = Math.round(ramGB);
  return {
    n, cores, ramGB: r, diskGB,
    reasons: [
      `CPU ${cores} luồng → ${byCpu} phim`,
      `RAM ${r} GB → ${byRam} phim`,
      diskGB == null ? 'Ổ trống: không đọc được' : `Ổ trống ${diskGB} GB → ${byDisk} phim`,
    ],
  };
}

/** thiết lập: 'auto' | 1..3 */
export const mode = () => { const v = settings().parallel; return [1, 2, 3].includes(+v) ? +v : 'auto'; };

/** số phim tối đa được dựng cùng lúc lúc này */
export const limit = () => { const m = mode(); return m === 'auto' ? recommend().n : m; };

/** máy đang đủ RAM/ổ trống để mở thêm MỘT phim (khi đã có phim đang dựng)? Trả '' nếu được, không thì lý do chờ. */
export function roomForMore() {
  const free = os.freemem() / GB;
  if (free < 3) return `máy còn ${free.toFixed(1)} GB RAM trống`;
  const d = diskFreeGB();
  if (d != null && d < 8) return `ổ dữ liệu còn ${d} GB trống`;
  return '';
}

export const info = () => ({ mode: mode(), limit: limit(), max: MAX_FILMS, recommend: recommend() });
