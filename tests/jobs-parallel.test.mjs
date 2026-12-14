// Beta — điều phối nhiều phim cùng lúc (tools/jobs.mjs, tools/capacity.mjs): giới hạn số phim, xếp hàng,
// khâu nặng chạy lần lượt (lane), việc độc quyền, việc nhẹ không chiếm chỗ, đề xuất theo cấu hình máy.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-jobs-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const jobs = await import('../tools/jobs.mjs');
const capacity = await import('../tools/capacity.mjs');
const { saveSettings } = await import('../tools/config.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('hết giờ chờ'); await sleep(10); } };
/** việc giả: chạy tới khi gọi release() */
function gate() { let release; const p = new Promise((r) => { release = r; }); return { p, release }; }
const running = () => jobs.snapshot(Number.MAX_SAFE_INTEGER).running.map((j) => j.title);

test('đề xuất số phim theo CPU / RAM / ổ trống, tối đa 3', () => {
  assert.equal(capacity.recommend({ cores: 20, ramGB: 128, diskGB: 500 }).n, 3);
  assert.equal(capacity.recommend({ cores: 8, ramGB: 16, diskGB: 200 }).n, 2);
  assert.equal(capacity.recommend({ cores: 4, ramGB: 8, diskGB: 200 }).n, 1);
  assert.equal(capacity.recommend({ cores: 16, ramGB: 64, diskGB: 20 }).n, 1); // ổ gần đầy
  assert.equal(capacity.recommend({ cores: 16, ramGB: 15.7, diskGB: 100 }).n, 2); // máy 16 GB báo thiếu
  const r = capacity.recommend({ cores: 8, ramGB: 32, diskGB: 40 });
  assert.equal(r.n, 2);
  assert.equal(r.reasons.length, 3);
});

test('thiết lập: auto | 1..3, giá trị lạ về auto', () => {
  saveSettings({ parallel: 2 });
  assert.equal(capacity.mode(), 2);
  assert.equal(capacity.limit(), 2);
  saveSettings({ parallel: 9 });
  assert.equal(capacity.mode(), 'auto');
});

test('chạy tối đa N phim cùng lúc, phim sau xếp hàng; xong một phim thì phim chờ chạy', async () => {
  saveSettings({ parallel: 2 });
  const g = [gate(), gate(), gate()];
  ['A', 'B', 'C'].forEach((t, i) => jobs.enqueue({ kind: 'make', slug: `p${t}`, title: t, run: () => g[i].p }));
  await until(() => running().length === 2);
  assert.deepEqual(running(), ['A', 'B']);
  const q = jobs.snapshot(Number.MAX_SAFE_INTEGER).queue;
  assert.equal(q.length, 1);
  assert.match(q[0].waiting, /2\/2 phim/);
  g[0].release();
  await until(() => running().includes('C'));
  g[1].release(); g[2].release();
  await until(() => !jobs.busy());
});

test('việc nhẹ (đẩy lên Drive…) không chiếm chỗ phim', async () => {
  saveSettings({ parallel: 1 });
  const a = gate(), b = gate();
  jobs.enqueue({ kind: 'make', slug: 'pa', title: 'Dựng', run: () => a.p });
  jobs.enqueue({ kind: 'drive', slug: 'pb', title: 'Drive', run: () => b.p });
  await until(() => running().length === 2);
  a.release(); b.release();
  await until(() => !jobs.busy());
});

test('việc độc quyền (cập nhật) chờ mọi việc xong và chặn việc sau', async () => {
  saveSettings({ parallel: 3 });
  const a = gate(), u = gate(), c = gate();
  jobs.enqueue({ kind: 'make', slug: 'x1', title: 'Phim 1', run: () => a.p });
  jobs.enqueue({ kind: 'update', title: 'Cập nhật', run: () => u.p });
  jobs.enqueue({ kind: 'make', slug: 'x2', title: 'Phim 2', run: () => c.p });
  await until(() => running().length === 1);
  await sleep(30);
  assert.deepEqual(running(), ['Phim 1']); // Phim 2 không chen lên trước Cập nhật
  a.release();
  await until(() => running()[0] === 'Cập nhật');
  await sleep(30);
  assert.deepEqual(running(), ['Cập nhật']);
  u.release();
  await until(() => running()[0] === 'Phim 2');
  c.release();
  await until(() => !jobs.busy());
});

test('khâu nặng (render) chạy lần lượt giữa các phim; phim chờ hiện "chờ lượt render"', async () => {
  saveSettings({ parallel: 3 });
  const order = [];
  const r1 = gate();
  const mk = (t, g) => async ({ signal }) => jobs.lane('render', async () => { order.push(`${t}+`); await g.p; order.push(`${t}-`); }, { signal });
  const r2 = gate();
  jobs.enqueue({ kind: 'make', slug: 'r1', title: 'R1', run: mk('R1', r1) });
  jobs.enqueue({ kind: 'make', slug: 'r2', title: 'R2', run: mk('R2', r2) });
  await until(() => running().length === 2 && order.length === 1);
  const waiting = jobs.snapshot(Number.MAX_SAFE_INTEGER).running.find((j) => j.title === 'R2').waiting;
  assert.match(waiting, /chờ lượt render \(đang dùng: R1\)/);
  r1.release();
  await until(() => order.length === 3);
  assert.deepEqual(order, ['R1+', 'R1-', 'R2+']);
  r2.release();
  await until(() => !jobs.busy());
});

test('dừng phim đang chờ lượt: bỏ lượt, không chặn phim khác', async () => {
  saveSettings({ parallel: 3 });
  const g = gate();
  const order = [];
  jobs.enqueue({ kind: 'make', slug: 's1', title: 'S1', run: ({ signal }) => jobs.lane('voice', async () => { order.push('S1'); await g.p; }, { signal }) });
  const j2 = jobs.enqueue({ kind: 'make', slug: 's2', title: 'S2', run: ({ signal }) => jobs.lane('voice', async () => { order.push('S2'); }, { signal }) });
  const j3 = jobs.enqueue({ kind: 'make', slug: 's3', title: 'S3', run: ({ signal }) => jobs.lane('voice', async () => { order.push('S3'); }, { signal }) });
  await until(() => running().length === 3);
  jobs.stop(j2.id);
  await until(() => !running().includes('S2'));
  g.release();
  await until(() => !jobs.busy());
  assert.deepEqual(order, ['S1', 'S3']);
  assert.equal(jobs.recent(10).find((x) => x.id === j2.id).state, 'stopped');
  assert.equal(jobs.recent(10).find((x) => x.id === j3.id).state, 'done');
});

test('một phim chỉ có một việc chạy/chờ', () => {
  const g = gate();
  jobs.enqueue({ kind: 'make', slug: 'dup', title: 'D', run: () => g.p });
  assert.throws(() => jobs.enqueue({ kind: 'fix', slug: 'dup', title: 'D2', run: () => g.p }), /đang có việc/);
  g.release();
});

test('nhật ký: việc vừa lỗi khi việc khác còn chạy vẫn gửi đủ dòng cuối (✗ …)', async () => {
  saveSettings({ parallel: 2 });
  const a = gate(), b = gate();
  const from = jobs.snapshot(Number.MAX_SAFE_INTEGER).next;
  jobs.enqueue({ kind: 'make', slug: 'la', title: 'Lâu', run: () => a.p });
  jobs.enqueue({ kind: 'make', slug: 'lb', title: 'Lỗi', run: () => b.p.then(() => { throw new Error('ffmpeg thoát với mã -22'); }) });
  await until(() => running().length === 2);
  const mid = jobs.snapshot(from).next; // trang web đã lấy tới đây
  b.release();
  await until(() => running().length === 1);
  const s = jobs.snapshot(mid);
  assert.equal(s.last.title, 'Lỗi');
  assert.ok(s.log.some((l) => l.j === s.last.id && /✗ .*mã -22/.test(l.l)), 'thiếu dòng ✗ của việc vừa lỗi');
  a.release();
  await until(() => !jobs.busy());
});
