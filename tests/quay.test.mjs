// Quay tự động (bản mẫu, tools/quay): các phần không cần Chrome — phím, lấy mẫu khung hình, chặn nút gửi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyEvents, pickFrames, isSendLabel } from '../tools/quay/quay.mjs';

test('phím: Enter gõ xuống dòng, phím tắt có Ctrl thì không gõ chữ', () => {
  const [down, up] = keyEvents('Enter');
  assert.equal(down.type, 'keyDown');
  assert.equal(down.text, '\r');
  assert.equal(up.type, 'keyUp');
  const [b] = keyEvents('ctrl+b');
  assert.equal(b.type, 'rawKeyDown');
  assert.equal(b.modifiers, 2);
  assert.equal(b.code, 'KeyB');
  assert.equal(b.windowsVirtualKeyCode, 66);
  assert.equal(b.text, undefined);
  assert.equal(keyEvents('ctrl+Home')[0].windowsVirtualKeyCode, 36);
  assert.throws(() => keyEvents('ctrl+KhongCo'));
});

test('lấy mẫu khung cố định: đúng số khung theo thời lượng, khung đứng yên được giữ', () => {
  // Chrome gửi dày lúc đầu (60/giây) rồi đứng yên 2 giây — video phải dài đúng 2,5 giây (bẫy #52)
  const frames = [{ t: 0 }, { t: 0.016 }, { t: 0.033 }, { t: 0.05 }, { t: 0.5 }];
  const pick = pickFrames(frames, 2.5, 30);
  assert.equal(pick.length, 75);
  assert.equal(pick[0], 0);
  assert.equal(pick[1], 2); // mốc 1/30 s lấy khung mới nhất có t ≤ mốc
  assert.equal(pick.at(-1), 4);
  assert.deepEqual(pickFrames([], 3), []);
});

test('nút gửi/xác nhận bị nhận ra để chặn', () => {
  for (const l of ['Gửi', 'gửi', ' Gửi thư ', 'Xác nhận', 'Send']) assert.ok(isSendLabel(l), l);
  for (const l of ['Soạn thư', 'Bỏ thư nháp', 'Thư đã gửi', 'Tiêu đề', 'Gửi thư hàng loạt', 'Xác nhận thông tin', '']) assert.ok(!isSendLabel(l), l);
});
