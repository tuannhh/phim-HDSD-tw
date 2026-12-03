// Cắt voice thu sẵn theo kịch bản (steps/voice-upload.mjs): dò khoảng lặng + chọn chỗ cắt bằng quy hoạch động.
// Tín hiệu giả: mỗi "câu" là chuỗi âm tiết (sóng sin ngắn, ngắt ngắn trong câu), giữa hai câu nghỉ dài hơn.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-test-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let vu;
before(async () => { vu = await import('../tools/steps/voice-upload.mjs'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const R = 48000;
function speech(words, rnd) {
  const out = [];
  for (let w = 0; w < words; w++) {
    const n = Math.round((0.18 + rnd() * 0.1) * R);
    for (let i = 0; i < n; i++) out.push(Math.round(9000 * Math.sin((2 * Math.PI * 180 * i) / R) * Math.sin((Math.PI * i) / n)));
    const pause = w % 6 === 5 ? 0.3 : 0.05; // dấu phẩy trong câu: nghỉ 0,3 giây
    for (let i = 0; i < pause * R; i++) out.push(0);
  }
  return out;
}
function build(sentences, gap = [0.7, 1.2]) {
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pcm = [], truth = [];
  for (let i = 0; i < 0.5 * R; i++) pcm.push(0);
  for (const words of sentences) {
    const a = pcm.length / R;
    for (const v of speech(words, rnd)) pcm.push(v);
    truth.push([a, pcm.length / R]);
    const g = gap[0] + rnd() * (gap[1] - gap[0]);
    for (let i = 0; i < g * R; i++) pcm.push(Math.round((rnd() - 0.5) * 40)); // ồn nền rất nhỏ
  }
  return { pcm: Int16Array.from(pcm), truth };
}

test('cắt đúng ranh giới câu khi đọc nghỉ ~1 giây giữa các câu', () => {
  const words = [12, 5, 20, 8, 15, 3, 10];
  const { pcm, truth } = build(words);
  const an = vu.findGaps(vu.frameDb(pcm));
  const picks = vu.chooseCuts(an, words.map((n) => vu.weightOf(Array(n).fill('a').join(' '))));
  assert.equal(picks.length, words.length - 1);
  picks.forEach((j, i) => {
    const g = an.gaps[j];
    assert.ok(g.end > truth[i][1] && g.start < truth[i + 1][0], `ranh giới ${i + 1}: chọn ${g.start}–${g.end}, thật ${truth[i][1]}–${truth[i + 1][0]}`);
  });
  const cuts = vu.cutsFrom(an, picks, words.map((_, i) => `s${i + 1}`), pcm.length / R);
  cuts.forEach((c, i) => {
    assert.ok(c.start <= truth[i][0] + 0.01 && c.end >= truth[i][1] - 0.06, `câu ${i + 1} bị cắt mất tiếng`);
    if (i) assert.ok(c.start >= cuts[i - 1].end, 'hai đoạn chồng nhau');
  });
});

test('không đủ chỗ nghỉ → báo lỗi dễ hiểu (400)', () => {
  const { pcm } = build([6, 6], [0.8, 0.8]);
  const an = vu.findGaps(vu.frameDb(pcm));
  assert.throws(() => vu.chooseCuts(an, Array(30).fill(5)), (e) => e.status === 400 && /chỗ nghỉ/.test(e.message));
});

test('một câu → không cần cắt', () => {
  const { pcm } = build([8]);
  assert.deepEqual(vu.chooseCuts(vu.findGaps(vu.frameDb(pcm)), [8]), []);
});
