// Lịch sử bản dựng (tools/versions.mjs): lưu bản sau mỗi lần render, "đã lưu nhưng chưa áp dụng", dùng lại bản cũ, giữ KEEP bản.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-ban-dung-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_OUTPUT_DIR = path.join(tmp, 'dau-ra');
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let films, versions, lib;
before(async () => {
  films = await import('../tools/films.mjs');
  versions = await import('../tools/versions.mjs');
  lib = await import('../tools/lib.mjs');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** giả lập một lần render xong: ghi lời thoại/kế hoạch hình/lời đọc + file phim, rồi lưu bản như pipeline.finish */
function rendered(slug, { lines, content, action = 'make', note = '' }) {
  const p = lib.P(slug);
  lib.writeJSON(p.script, { lines: lines.map((t, i) => ({ id: `s${i + 1}`, text: t })) });
  lib.writeJSON(p.storyboard, { app: [0, 0, 100, 100], lines: lines.map((_, i) => ({ id: `s${i + 1}`, hold: 0 })) });
  lib.writeJSON(p.timeline, { total: 10, lines: [] });
  fs.mkdirSync(path.join(p.voice, 'final'), { recursive: true });
  lines.forEach((t, i) => fs.writeFileSync(path.join(p.voice, 'final', `s${i + 1}.wav`), `wav:${t}`));
  lib.writeJSON(path.join(p.voice, 'manifest.json'), { lines: lines.map((_, i) => ({ id: `s${i + 1}`, file: `final/s${i + 1}.wav`, duration: 1, hash: `h${i}`, raw: `r${i}` })) });
  fs.mkdirSync(p.out, { recursive: true });
  const final = path.join(p.out, `${versions.outName(films.get(slug))}.mp4`);
  fs.writeFileSync(final, content);
  films.setStatus(slug, { state: 'done', file: final, output: versions.deliver(slug, final), duration: 10 });
  return versions.add(slug, { final, action, note, duration: 10, renderSeconds: 5 });
}

test('mỗi lần render là một bản; bản mới nhất là bản đang dùng, danh sách mới → cũ', () => {
  const { slug } = films.create({ product: 'AMIS Lịch', title: 'Lịch sử 1' });
  rendered(slug, { lines: ['Một'], content: 'v1' });
  rendered(slug, { lines: ['Một sửa'], content: 'v2', action: 'fix', note: 'đổi câu 1' });
  const l = versions.list(slug);
  assert.deepEqual(l.map((x) => x.n), [2, 1]);
  assert.equal(l[0].current, true);
  assert.equal(l[0].label, 'Sửa theo góp ý');
  assert.equal(l[0].note, 'đổi câu 1');
  assert.equal(versions.pending(slug), null); // vừa dựng xong: không có gì chờ áp dụng
});

test('đã lưu giọng/lời mà chưa dựng → pending; thêm/bớt câu → cần AI lập lại kế hoạch hình', () => {
  const { slug } = films.create({ product: 'AMIS Lịch', title: 'Lịch sử 2' });
  rendered(slug, { lines: ['A', 'B'], content: 'v1' });
  films.update(slug, { voice: 'nam' });
  let pd = versions.pending(slug);
  assert.deepEqual(pd.labels, ['giọng đọc']);
  assert.equal(pd.action, 'voice');
  lib.writeJSON(lib.P(slug).script, { lines: [{ id: 's1', text: 'A' }, { id: 's2', text: 'B' }, { id: 'n1', text: 'C' }] });
  pd = versions.pending(slug);
  assert.deepEqual(pd.labels, ['giọng đọc', 'lời thoại']);
  assert.equal(pd.action, 'replan');
});

test('dùng lại bản cũ: file phim, thư mục đầu ra, lời thoại, giọng và lời đọc quay về bản đó', () => {
  const { slug } = films.create({ product: 'AMIS Lịch', title: 'Lịch sử 3' });
  const v1 = rendered(slug, { lines: ['Cũ'], content: 'phim-cu' });
  films.update(slug, { voice: 'nam' });
  rendered(slug, { lines: ['Mới'], content: 'phim-moi' });
  const r = versions.use(slug, v1.id);
  assert.equal(r.restored, true);
  const p = lib.P(slug);
  assert.equal(fs.readFileSync(films.getStatus(slug).file, 'utf8'), 'phim-cu');
  assert.equal(fs.readFileSync(films.getStatus(slug).output, 'utf8'), 'phim-cu');
  assert.equal(lib.readJSON(p.script).lines[0].text, 'Cũ');
  assert.equal(films.get(slug).voice, 'nu');
  assert.equal(fs.readFileSync(path.join(p.voice, 'final', 's1.wav'), 'utf8'), 'wav:Cũ');
  // file raw/ trên máy thuộc bản mới hơn → không được để VieNeu dùng lại cho bản này
  assert.equal(lib.readJSON(path.join(p.voice, 'manifest.json')).lines[0].raw, undefined);
  assert.equal(films.getStatus(slug).version, v1.id);
  assert.equal(versions.pending(slug), null);
  assert.equal(versions.list(slug).find((x) => x.current).n, 1);
});

test('đổi nguồn quay sau bản cũ → chỉ lấy lại file phim, giữ kế hoạch hình hiện tại', () => {
  const { slug } = films.create({ product: 'AMIS Lịch', title: 'Lịch sử 4' });
  const v1 = rendered(slug, { lines: ['Cũ'], content: 'phim-cu' });
  lib.writeJSON(lib.P(slug).film, { ...films.get(slug), video: { path: 'D:/moi.mp4', duration: 9 } });
  rendered(slug, { lines: ['Mới'], content: 'phim-moi' });
  const r = versions.use(slug, v1.id);
  assert.equal(r.restored, false);
  assert.equal(lib.readJSON(lib.P(slug).script).lines[0].text, 'Mới');
  assert.equal(fs.readFileSync(films.getStatus(slug).file, 'utf8'), 'phim-cu');
});

test(`giữ ${10} bản mới nhất; không xoá được bản đang dùng`, () => {
  const { slug } = films.create({ product: 'AMIS Lịch', title: 'Lịch sử 5' });
  const all = [];
  for (let i = 0; i < versions.KEEP + 2; i++) all.push(rendered(slug, { lines: [`Câu ${i}`], content: `v${i}` }));
  const l = versions.list(slug);
  assert.equal(l.length, versions.KEEP);
  assert.equal(l.at(-1).n, 3);
  assert.ok(!l.some((x) => x.n <= 2)); // 2 bản cũ nhất đã bỏ (file cũng xoá theo)
  assert.equal(fs.readdirSync(versions.dirOf(slug)).filter((x) => x.endsWith('.mp4')).length, versions.KEEP);
  void all;
  assert.throws(() => versions.remove(slug, l[0].id), (e) => e.status === 409);
  versions.remove(slug, l[1].id);
  assert.equal(versions.list(slug).length, versions.KEEP - 1);
  assert.throws(() => versions.file(slug, '../x'), (e) => e.status === 400);
});

test('phim dựng trước khi có lịch sử: lần đầu mở thì lưu bản hiện có (chỉ file phim)', () => {
  const { slug } = films.create({ product: 'AMIS Lịch', title: 'Lịch sử 6' });
  const p = lib.P(slug);
  fs.mkdirSync(p.out, { recursive: true });
  const final = path.join(p.out, 'cu.mp4');
  fs.writeFileSync(final, 'cu');
  films.setStatus(slug, { state: 'done', file: final, renderedAt: '2026-12-01T01:00:00.000Z', duration: 5 });
  // lần sinh lời đọc gần nhất dùng giọng khác giọng đang lưu (TW đã đổi giọng nhưng chưa dựng lại) → báo chưa áp dụng
  lib.writeJSON(path.join(p.voice, 'manifest.json'), { voice: 'GiongCu', lines: [] });
  const l = versions.list(slug);
  assert.deepEqual(versions.pending(slug).labels, ['giọng đọc']);
  assert.equal(l.length, 1);
  assert.equal(l[0].action, 'legacy');
  assert.equal(l[0].state, false);
  assert.equal(l[0].current, true);
  assert.equal(versions.list(slug).length, 1); // không lưu lại lần nữa
});
