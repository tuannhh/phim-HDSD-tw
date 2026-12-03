import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggest, peaksOf, MAX } from '../tools/voice-sample.mjs';

// dB từng khung 10 ms: lặng -70, tiếng nói -20; segs = [[từ giây, tới giây], …]
const dbOf = (dur, segs) => Float32Array.from({ length: Math.round(dur * 100) }, (_, i) => (segs.some(([a, b]) => i / 100 >= a && i / 100 < b) ? -20 : -70));

test('chọn cụm nói dài nhất, chừa 0,15 giây hai đầu', () => {
  const s = suggest(dbOf(20, [[5, 9], [12, 15], [15.3, 19]]), 20);
  assert.equal(s.start, 11.85);
  assert.equal(s.end, 19.15);
});

test('nói liền một mạch dài: đoạn ≤ 8 giây và không bắt đầu giữa một tiếng', () => {
  const segs = []; for (let t = 0; t < 30; t += 1.2) segs.push([t, t + 1]); // tiếng 1 giây, nghỉ 0,2 giây
  const db = dbOf(30, segs);
  const s = suggest(db, 30);
  assert.ok(s.end - s.start <= MAX + 1e-9 && s.end - s.start >= 3, `dài ${s.end - s.start}`);
  const on = s.start === 0 ? 0 : Math.round((s.start + 0.15) * 100); // khung đầu tiên có tiếng (đầu file thì không chừa được)
  assert.ok(db[on] > -50 && (on === 0 || db[on - 1] < -50), `bắt đầu giữa tiếng: ${s.start}`);
  const off = Math.round((s.end - 0.15) * 100) - 1; // khung cuối có tiếng
  assert.ok(db[off] > -50 && db[off + 1] < -50, `kết thúc giữa tiếng: ${s.end}`);
});

test('file ngắn toàn tiếng nói: lấy cả file', () => {
  assert.deepEqual(suggest(dbOf(4, [[0, 4]]), 4), { start: 0, end: 4 });
});

test('ít tiếng nói: nới cho đủ 3 giây', () => {
  const s = suggest(dbOf(10, [[4, 5]]), 10);
  assert.ok(Math.abs(s.end - s.start - 3) < 0.011, `dài ${s.end - s.start}`);
  assert.ok(s.start <= 4 && s.end >= 5);
});

test('dạng sóng: đúng số cột, chuẩn hoá về 0–1', () => {
  const pcm = Int16Array.from({ length: 48000 }, (_, i) => Math.round(Math.sin(i / 10) * (i < 24000 ? 3000 : 12000)));
  const p = peaksOf(pcm, 100);
  assert.equal(p.length, 100);
  assert.equal(Math.max(...p), 1);
  assert.ok(p[10] < 0.3 && p[90] > 0.9);
});
