// Chữ không dấu cho cửa sổ lệnh của bộ cài; bổ sung PATH trên Windows
import test from 'node:test';
import assert from 'node:assert/strict';
import { ascii, IS_WIN, which } from '../tools/platform.mjs';

test('ascii: bỏ dấu tiếng Việt và đổi ký hiệu', () => {
  assert.equal(ascii('Phim HDSD TW — kiểm tra máy'), 'Phim HDSD TW - kiem tra may');
  assert.equal(ascii('  ✓ Thư viện npm'), '  OK Thu vien npm');
  assert.equal(ascii('✗ Chưa có ffmpeg → winget install Gyan.FFmpeg (rồi mở lại cửa sổ)'), 'X Chua co ffmpeg -> winget install Gyan.FFmpeg (roi mo lai cua so)');
  assert.equal(ascii('Đang tải chrome-headless-shell (~100 MB)…'), 'Dang tai chrome-headless-shell (~100 MB)...');
  const x = ascii('⚠ Ổ dữ liệu · 🎬');
  assert.ok(x.startsWith('! O du lieu - '));
  assert.match(x, /^[\x00-\x7f]*$/);
});

test('which: tìm thấy node đang chạy (PATH đã bổ sung trên Windows)', { skip: !IS_WIN }, () => {
  assert.ok(which('node'));
});
