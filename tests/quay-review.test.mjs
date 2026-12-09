// Beta — AI quay tự động: TW duyệt bản quay + tốc độ thao tác, góp ý để AI quay lại (tools/steps/quay.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-quay-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const q = await import('../tools/steps/quay.mjs');
const { P, writeJSON, readJSON } = await import('../tools/lib.mjs');
const { validateActions } = await import('../tools/quay/do-duong.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const slug = 'phim-thu';
fs.mkdirSync(P(slug).dir, { recursive: true });
writeJSON(P(slug).film, { title: 'Phim thử', kind: 'hdsd', sourceMode: 'auto', appUrl: 'https://example.com' });
const qp = q.paths(slug);
fs.mkdirSync(qp.dir, { recursive: true });

function recorded(at) {
  fs.writeFileSync(qp.video, 'x');
  fs.writeFileSync(qp.actions, '{}');
  const st = readJSON(qp.state, {});
  writeJSON(qp.state, { ...st, stamp: 'abc', at, error: null });
  writeJSON(qp.log, { steps: [{ i: 1, t: 4, tEnd: 6, do: 'click', target: { label: 'Soạn thư', x: 10, y: 10, w: 4, h: 4 }, line: 's2' }] });
}

test('bản quay mới phải chờ duyệt; duyệt xong thì hết chờ, lưu tốc độ', () => {
  recorded('2026-12-09T10:00:00Z');
  assert.equal(q.needsReview(slug), true);
  const r = q.approve(slug, { speed: 1.25 });
  assert.equal(r.speed, 1.25);
  assert.equal(r.replan, false); // chưa có kế hoạch hình
  assert.equal(q.needsReview(slug), false);
  assert.equal(readJSON(P(slug).film).quaySpeed, 1.25);
  assert.equal(q.info(slug).approved, true);
});

test('tốc độ ngoài danh sách bị từ chối', () => {
  assert.throws(() => q.approve(slug, { speed: 3 }), /Tốc độ/);
});

test('đã có kế hoạch hình: đổi tốc độ → AI lập lại; giữ nguyên → không', () => {
  fs.writeFileSync(P(slug).storyboard, '{}');
  assert.equal(q.approve(slug, { speed: 1.25 }).replan, false);
  assert.equal(q.approve(slug, { speed: 1.5 }).replan, true);
  assert.equal(q.approve(slug, { speed: 1.5 }).replan, false);
});

test('quay lại bản mới → phải duyệt lại, kế hoạch hình cũ không còn dùng được', () => {
  recorded('2026-12-09T11:00:00Z');
  assert.equal(q.needsReview(slug), true);
  assert.equal(q.approve(slug, { speed: 1.5 }).replan, true);
});

test('nhật ký thao tác cho AI lập kế hoạch hình chia mốc giây theo tốc độ', () => {
  const md = q.actionLogMd(slug);
  assert.match(md, /tua nhanh ×1.5/);
  assert.match(md, /\| 1 \| 2.67 \| 4 \|/);
});

test('góp ý quay lại: giữ kịch bản cũ làm tham khảo, xoá bản quay, lưu góp ý', () => {
  q.redo(slug, 'Lời chào phải ở đầu nội dung thư');
  assert.equal(fs.existsSync(qp.actions), false);
  assert.equal(fs.existsSync(qp.oldActions), true);
  assert.equal(fs.existsSync(qp.video), false);
  assert.match(fs.readFileSync(qp.note, 'utf8'), /đầu nội dung thư/);
  assert.equal(q.needsReview(slug), false);
  assert.deepEqual(q.info(slug).redo, { note: 'Lời chào phải ở đầu nội dung thư' });
});

test('kịch bản thao tác: "caret" chỉ nhận start | end | keep', () => {
  const sc = (caret) => ({ url: 'https://x.vn', steps: [{ do: 'click', target: { placeholder: 'Nội dung' }, caret, line: 's1' }] });
  assert.deepEqual(validateActions(sc('start')), []);
  assert.deepEqual(validateActions(sc('end')), []);
  assert.match(validateActions(sc('giua')).join(), /caret/);
});
