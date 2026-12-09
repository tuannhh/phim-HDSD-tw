// Nhãn bước cho cả phim (storyboard "stepLabel"): TW góp ý chuyển "Cách 1 / Bước 1" xuống dưới, tách 2 dòng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../tools/steps/timeline.mjs';

const base = { app: [0, 0, 1920, 1080], lines: [{ id: 's1', segs: [[0, 2]], chip: 'Bước 1 · Nhấn avatar', case: 'Cách 1: Chat với AVA' }] };
const ctx = { voiceIds: new Set(['s1']), src: { width: 1920, height: 1080, duration: 10 } };

test('stepLabel hợp lệ: bỏ trống, trên/dưới, tách 2 dòng', () => {
  assert.deepEqual(validate(base, ctx), []);
  assert.deepEqual(validate({ ...base, stepLabel: { pos: 'bottom', stack: true } }, ctx), []);
  assert.deepEqual(validate({ ...base, stepLabel: { pos: 'top' } }, ctx), []);
});
test('stepLabel sai thì báo lỗi tiếng Việt để AI tự sửa', () => {
  assert.equal(validate({ ...base, stepLabel: { pos: 'giua' } }, ctx).length, 1);
  assert.equal(validate({ ...base, stepLabel: { stack: 'co' } }, ctx).length, 1);
  assert.equal(validate({ ...base, stepLabel: 'bottom' }, ctx).length, 1);
});
