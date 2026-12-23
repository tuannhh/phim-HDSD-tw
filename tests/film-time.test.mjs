// 2.1.0 — đo thời gian làm phim (tools/jobs.mjs filmTime)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.PHIM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-gio-'));
const jobs = await import('../tools/jobs.mjs');
const usage = await import('../tools/usage.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = () => new Promise((ok) => { const off = jobs.onFinish(() => { off(); ok(); }); });

test('thời gian làm: cộng dồn các việc dựng, gồm việc đang chạy; tách AI và render; việc đẩy lên không tính', async () => {
  fs.mkdirSync(path.join(process.env.PHIM_DATA_DIR, 'projects', 'p1'), { recursive: true });
  assert.equal(jobs.filmTime('p1'), null);
  let during;
  const run = (kind) => {
    const end = done();
    jobs.enqueue({ kind, slug: 'p1', title: kind, run: async () => {
      usage.record({ role: 'plan', job: jobs.jobContext(), ms: 5000, models: { m: { in: 1, out: 1 } } });
      await jobs.lane('render', () => sleep(60));
      during = jobs.filmTime('p1');
    } });
    return end;
  };
  await run('make');
  assert.equal(during.runs, 1);
  await run('fix');
  const t = jobs.filmTime('p1');
  assert.equal(t.runs, 2);
  assert.equal(t.ai, 10000);
  assert.ok(t.render >= 100 && t.total >= 100, JSON.stringify(t));
  await run('drive');
  assert.equal(jobs.filmTime('p1').runs, 2);
  assert.deepEqual(Object.keys(usage.all()[0].job), ['id', 'kind']);
});
