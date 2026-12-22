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

// Beta 22/12: TW tải voice ngay lúc tạo phim (chưa có kịch bản) → lưu file, chưa cắt; bước lời đọc tự cắt khi đã có kịch bản
function wavBytes(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(pcm[i], 44 + i * 2);
  return b;
}
test('tải voice trước khi có kịch bản: chỉ lưu file, dựng thì tự cắt theo kịch bản', async () => {
  const films = await import('../tools/films.mjs');
  const { P, writeJSON, readJSON } = await import('../tools/lib.mjs');
  const f = films.create({ product: 'AMIS', title: 'Voice tải lúc tạo phim', voiceSource: 'upload' });
  assert.equal(f.voiceSource, 'upload');
  const { pcm } = build([10, 14, 8]);
  const src = path.join(tmp, 'thu.wav');
  fs.writeFileSync(src, wavBytes(pcm));
  const r = await vu.ingestRecording(f.slug, src, { name: 'thu.wav' });
  assert.equal(r.warning, undefined);
  assert.equal(vu.info(f.slug).cuts.length, 0); // chưa có kịch bản → chưa cắt
  writeJSON(P(f.slug).script, { lines: [{ id: 's1', text: 'Câu một có mười tiếng để thử cắt voice nhé.' }, { id: 's2', text: 'Câu hai dài hơn một chút, có cả dấu phẩy ở giữa câu.' }, { id: 's3', text: 'Câu ba kết thúc phim thử.' }] });
  await vu.voiceFromUpload(f.slug, { log: () => {} });
  const man = readJSON(path.join(P(f.slug).voice, 'manifest.json'));
  assert.deepEqual(man.lines.map((x) => x.id), ['s1', 's2', 's3']);
  assert.ok(man.lines.every((x) => x.duration > 1));
});

test('lời đọc OneAI ở thư mục riêng (voice-oneai): không ghi đè file thu và điểm cắt chỉnh tay của voice thu sẵn', async () => {
  const films = await import('../tools/films.mjs');
  const { P, writeJSON, readJSON } = await import('../tools/lib.mjs');
  const { ONEAI_DIR } = await import('../tools/tts/oneai.mjs');
  const f = films.create({ product: 'AMIS', title: 'Hai nguồn lời đọc', voiceSource: 'upload' });
  writeJSON(P(f.slug).script, { lines: [{ id: 's1', text: 'Câu một có mười tiếng để thử cắt voice nhé.' }, { id: 's2', text: 'Câu hai dài hơn một chút, có cả dấu phẩy ở giữa câu.' }, { id: 's3', text: 'Câu ba kết thúc phim.' }] });
  const a = path.join(tmp, 'tw-thu.wav'), b = path.join(tmp, 'oneai.wav');
  fs.writeFileSync(a, wavBytes(build([10, 14, 8]).pcm));
  fs.writeFileSync(b, wavBytes(build([9, 12, 6], [0.6, 0.6]).pcm));
  await vu.ingestRecording(f.slug, a, { name: 'tw-thu.wav' });
  const cuts = vu.info(f.slug).cuts.map((c) => ({ id: c.id, start: c.start, end: c.end }));
  cuts[0].end = +(cuts[0].end - 0.05).toFixed(3);
  vu.saveCuts(f.slug, cuts); // TW chỉnh tay một điểm cắt
  const before = fs.readFileSync(path.join(vu.dirOf(f.slug), 'rec.wav'));
  // phim chuyển sang giọng OneAI: bản OneAI vào thư mục riêng
  await vu.ingestRecording(f.slug, b, { name: 'OneAI – Thử', sub: ONEAI_DIR });
  const man = await vu.voiceFromUpload(f.slug, { log: () => {}, sub: ONEAI_DIR });
  assert.equal(man.lines.length, 3);
  assert.ok(fs.existsSync(path.join(P(f.slug).dir, 'voice-oneai', 'rec.wav')));
  assert.ok(before.equals(fs.readFileSync(path.join(vu.dirOf(f.slug), 'rec.wav')))); // file thu của TW còn nguyên
  const u = vu.info(f.slug);
  assert.equal(u.name, 'tw-thu.wav'); // trang phim/form vẫn thấy đúng file TW tải, không phải "OneAI – …"
  assert.equal(u.manual, true);
  assert.equal(u.cuts[0].end, cuts[0].end);
  // hai nguồn cho ra lời đọc khác nhau (hash theo file gốc) → đổi nguồn thì các câu được cắt lại
  const h1 = man.lines.map((x) => x.hash).join();
  const h2 = (await vu.voiceFromUpload(f.slug, { log: () => {} })).lines.map((x) => x.hash).join();
  assert.notEqual(h1, h2);
  assert.equal(readJSON(path.join(P(f.slug).voice, 'manifest.json')).lines.length, 3);
});
