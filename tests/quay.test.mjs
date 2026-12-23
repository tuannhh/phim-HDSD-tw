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

// ───── dò đường cho AI (tools/quay/do-duong.mjs)
import { parseTarget, validateActions, isDanger } from '../tools/quay/do-duong.mjs';

test('parseTarget: text/css/nth, báo lỗi kiểu lạ', () => {
  assert.deepEqual(parseTarget(['text="Soạn thư"', 'nth=1']), { text: 'Soạn thư', nth: 1 });
  assert.deepEqual(parseTarget(['css=[data-testid=x]']), { css: '[data-testid=x]' });
  assert.throws(() => parseTarget(['xpath=//a']));
  assert.throws(() => parseTarget(['nth=2']));
});

test('validateActions: chặn nút gửi/xoá, confirm, line không có thật', () => {
  const ids = new Set(['s1', 's2']);
  const ok = { url: 'https://a.misa.vn', steps: [{ do: 'click', target: { text: 'Soạn thư' }, line: 's1' }, { do: 'type', text: 'abc' }, { do: 'hover', target: { text: 'Gửi' }, line: 's2' }] };
  assert.deepEqual(validateActions(ok, { lineIds: ids }), []);
  const bad = { url: 'x', steps: [{ do: 'click', target: { text: 'Gửi' } }, { do: 'click', target: { text: 'Xoá' }, line: 's9' }, { do: 'click', target: { text: 'A' }, confirm: true }, { do: 'fly' }] };
  const e = validateActions(bad, { lineIds: ids }).join('\n');
  for (const k of ['"url"', 'gửi/xác nhận', 'xoá/đăng xuất', 's9', 'confirm', '"do"']) assert.ok(e.includes(k), k);
  assert.ok(isDanger('Xóa vĩnh viễn') && isDanger(' Đăng  xuất ') && !isDanger('Xoá mẫu thư đã chọn'));
});

// ───── "ready" sai vẫn quay được nếu nút bước đầu đã có (2.0.1)
import { firstTarget } from '../tools/quay/quay.mjs';

test('firstTarget: nút đầu tiên trên trang bắt đầu; chuyển trang trước đó thì không lấy', () => {
  assert.deepEqual(firstTarget({ steps: [{ do: 'wait' }, { do: 'click', target: { text: 'Tạo video' } }] }), { text: 'Tạo video' });
  assert.equal(firstTarget({ steps: [{ do: 'goto', url: 'https://a.misa.vn' }, { do: 'click', target: { text: 'A' } }] }), null);
  assert.equal(firstTarget({ steps: [{ do: 'key', key: 'Enter' }] }), null);
});
