// 2.1.0 — đo thời gian làm phim (tools/jobs.mjs filmTime)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.PHIM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-gio-'));
const jobs = await import('../tools/jobs.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = () => new Promise((ok) => { const off = jobs.onFinish(() => { off(); ok(); }); });

test('thời gian làm phim: từ lúc yêu cầu tới khi render xong, cộng các lần dựng/sửa, không tính lúc chờ duyệt và đẩy lên', async () => {
  fs.mkdirSync(path.join(process.env.PHIM_DATA_DIR, 'projects', 'p1'), { recursive: true });
  assert.equal(jobs.filmTime('p1'), null);
  let during;
  const run = (kind) => {
    const end = done();
    jobs.enqueue({ kind, slug: 'p1', title: kind, run: async () => {
      await jobs.lane('render', () => sleep(80));
      jobs.markRendered();
      await sleep(400); // đẩy lên Drive sau render: không tính
      during = jobs.filmTime('p1');
    } });
    return end;
  };
  await run('make');
  assert.ok(during.total >= 75 && during.total < 350 && during.render >= 75, JSON.stringify(during));
  await sleep(500); // TW xem và duyệt giữa hai việc: không tính
  await run('fix');
  const t = jobs.filmTime('p1');
  assert.ok(t.total >= 150 && t.total < 700 && t.render >= 150, JSON.stringify(t));
  await run('script'); // sinh kịch bản không phải dựng phim
  await run('drive');
  assert.deepEqual(jobs.filmTime('p1'), t);
});
