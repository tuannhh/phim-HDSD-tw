// Thư viện Microsoft Visual C++ (tools/vcredist.mjs): máy Nhung có 14.29 → VieNeu lỗi DLL (bẫy #58).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enough, cmp, MIN } from '../tools/vcredist.mjs';

test('Visual C++ dưới 14.40 hoặc không có là chưa đủ', () => {
  assert.equal(MIN, '14.40');
  assert.equal(enough('14.29.30139'), false);
  assert.equal(enough('14.34.31938'), false);
  assert.equal(enough(null), false);
  assert.equal(enough('14.40.33810'), true);
  assert.equal(enough('14.52.37029'), true);
  assert.ok(cmp('14.44.35211', '14.9.1') > 0);
});
