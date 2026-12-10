// Khoá phạm vi sửa theo góp ý (tools/fix-scope.mjs): AI chỉ được đổi đúng chỗ đã khai báo trong "paths".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-scope-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let fx, lib;
before(async () => { fx = await import('../tools/fix-scope.mjs'); lib = await import('../tools/lib.mjs'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const clone = (x) => JSON.parse(JSON.stringify(x));
// bản 3 của Tú: thẻ quy trình có ảnh AVA, bước 1 có dòng "Cách 1/Cách 2"
const ban3 = {
  app: [0, 0, 1920, 1080],
  cards: {
    overview: {
      type: 'steps', tone: 'blue', image: 'att/1/ava.png', title: 'Tìm báo cáo với AVA Kinh doanh',
      steps: [{ title: 'Chat với AVA', desc: 'Cách 1: Nhấn avatar…\nCách 2: Tại phân hệ Báo cáo…' }, { title: 'AVA mở báo cáo tương ứng' }],
    },
  },
  lines: [{ id: 's1', card: 'overview' }, { id: 's2', cam: [{ src: 3, at: [1, 2, 1] }] }, { id: 's3', hl: [{ box: [1, 2, 3, 4] }] }],
};

test('ca của Tú: góp ý màu viền → chỉ đổi màu, kiểu thẻ/ảnh/dòng "Cách 1, Cách 2" giữ nguyên', () => {
  const ai = clone(ban3);
  ai.cards.overview = { type: 'recap', tone: 'green', title: 'Tìm báo cáo với AVA Kinh doanh', steps: ['Chat với AVA', 'AVA mở báo cáo tương ứng'] };
  const r = fx.restrict(ban3, ai, 'storyboard', ['storyboard.cards.overview.tone']);
  assert.equal(r.value.cards.overview.tone, 'green');
  assert.equal(r.value.cards.overview.type, 'steps');
  assert.equal(r.value.cards.overview.image, 'att/1/ava.png');
  assert.deepEqual(r.value.cards.overview.steps, ban3.cards.overview.steps);
  assert.ok(r.reverted.includes('storyboard.cards.overview.type'));
});

test('lần 1 sửa A, B, C; lần 2 chỉ yêu cầu A, B → phần C của lần 1 giữ nguyên dù AI đụng vào', () => {
  // trạng thái sau lần 1 (đã có kết quả sửa C ở s3) là bản chụp của lần 2
  const lan1 = clone(ban3);
  lan1.lines[2].hl = [{ box: [10, 20, 30, 40], label: 'C đã sửa' }];
  const ai = clone(lan1);
  ai.lines[0].card = 'overview';
  ai.cards.overview.tone = 'orange'; // A
  ai.lines[1].cam = [{ src: 4, at: [5, 5, 1.2] }]; // B
  ai.lines[2].hl = [{ box: [1, 2, 3, 4] }]; // AI tự ý quay C về như cũ
  const r = fx.restrict(lan1, ai, 'storyboard', ['storyboard.cards.overview.tone', 'storyboard.lines[s2].cam']);
  assert.equal(r.value.cards.overview.tone, 'orange');
  assert.deepEqual(r.value.lines[1].cam, [{ src: 4, at: [5, 5, 1.2] }]);
  assert.deepEqual(r.value.lines[2].hl, [{ box: [10, 20, 30, 40], label: 'C đã sửa' }]);
  assert.ok(r.reverted.length && r.reverted.every((x) => x.startsWith('storyboard.lines[s3].hl')));
});

test('câu thêm/xoá/đổi thứ tự không khai báo thì trả lại; khai báo thì giữ', () => {
  const ai = clone(ban3);
  ai.lines = [ai.lines[1], { id: 'n1', cam: [] }, ai.lines[0]]; // xoá s3, thêm n1, đảo s1/s2
  const r = fx.restrict(ban3, ai, 'storyboard', []);
  assert.deepEqual(r.value.lines.map((l) => l.id), ['s1', 's2', 's3']);
  const ok = fx.restrict(ban3, ai, 'storyboard', ['storyboard.lines[n1]', 'storyboard.lines[s3]', 'storyboard.lines(thứ tự)']);
  assert.deepEqual(ok.value.lines.map((l) => l.id), ['s2', 'n1', 's1']);
  assert.deepEqual(ok.reverted, []);
});

test('đường dẫn cha phủ cả nhóm; lời thoại so theo id câu', () => {
  assert.ok(fx.covers('storyboard.lines[s2]', 'storyboard.lines[s2].cam[0].src'));
  assert.ok(!fx.covers('storyboard.lines[s2]', 'storyboard.lines[s21].cam'));
  const a = { lines: [{ id: 's1', text: 'A' }, { id: 's2', text: 'B' }] };
  const b = { lines: [{ id: 's1', text: 'A2' }, { id: 's2', text: 'B2' }] };
  const r = fx.restrict(a, b, 'script', ['script.lines[s1].text']);
  assert.deepEqual(r.value.lines.map((l) => l.text), ['A2', 'B']);
});

test('enforce trên file thật: chụp, AI sửa, trả lại chỗ ngoài khai báo; diff in đường dẫn cho AI', () => {
  const slug = 'thu-pham-vi';
  const p = lib.P(slug);
  fs.mkdirSync(p.dir, { recursive: true });
  lib.writeJSON(p.storyboard, ban3);
  lib.writeJSON(p.script, { lines: [{ id: 's1', text: 'Chào' }] });
  lib.writeJSON(p.film, { title: 'X', pronounce: {}, updatedAt: '1' });
  fx.begin(slug);
  const ai = clone(ban3);
  ai.cards.overview.tone = 'green';
  delete ai.cards.overview.image;
  lib.writeJSON(p.storyboard, ai);
  lib.writeJSON(p.film, { title: 'X', pronounce: { AVA: 'a va' }, updatedAt: '2' });
  const d = fx.fmt(fx.diff(slug));
  assert.ok(d.some((l) => l.startsWith('storyboard.cards.overview.tone: "blue" → "green"')));
  assert.ok(d.some((l) => l.startsWith('film.pronounce.AVA')));
  assert.ok(!d.some((l) => l.includes('updatedAt')));
  const k = fx.enforce(slug, ['storyboard.cards.overview.tone', 'film.pronounce']);
  assert.deepEqual(k.reverted, ['storyboard.cards.overview.image']);
  const now = lib.readJSON(p.storyboard);
  assert.equal(now.cards.overview.tone, 'green');
  assert.equal(now.cards.overview.image, 'att/1/ava.png');
  assert.deepEqual(lib.readJSON(p.film).pronounce, { AVA: 'a va' });
  fx.clear(slug);
  assert.equal(fx.diff(slug), null);
});
