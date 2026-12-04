#!/usr/bin/env node
// Chọn nơi lưu dữ liệu của TW Film Agent trên máy này (setup.cmd gọi khi cài; cũng đổi được ở Thiết lập › Thư mục).
//   node tools/folders.mjs                 xem các thư mục đang dùng
//   node tools/folders.mjs "E:\PhimHDSD"   đặt dữ liệu làm việc, phim thành phẩm, model giọng đọc vào thư mục này
//   node tools/folders.mjs --is-set        mã thoát 0 nếu máy này đã chọn thư mục dữ liệu
import { isMain } from './platform.mjs';
import { settings, setBaseDir, hfHome, readConf } from './config.mjs';

export function show(s = settings()) {
  console.log(`Dữ liệu làm việc : ${s.dataDir}`);
  console.log(`Phim thành phẩm  : ${s.outputDir}`);
  console.log(`Model giọng đọc  : ${hfHome()}`);
}

if (isMain(import.meta.url)) {
  try {
    if (process.argv[2] === '--is-set') process.exit(readConf('settings.json').dataDir ? 0 : 1);
    if (process.argv[2]) show(setBaseDir(process.argv[2])); else show();
  } catch (e) { console.error(`Lỗi: ${e.message}`); process.exit(1); }
}
