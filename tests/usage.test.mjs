// Thống kê token AI: đọc dòng result của Claude Code, cộng dồn khi bị dừng giữa chừng, gom theo lần dựng phim, CSV.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-usage-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const u = await import('../tools/usage.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('đọc modelUsage của dòng result', () => {
  const r = u.fromResult({ num_turns: 3, duration_ms: 1200, session_id: 's1', modelUsage: { 'claude-opus-5-5': { inputTokens: 5, outputTokens: 100, cacheReadInputTokens: 1000, cacheCreationInputTokens: 200, costUSD: 0.5 } } });
  assert.deepEqual(r.models['claude-opus-5-5'], { in: 5, out: 100, cacheRead: 1000, cacheWrite: 200, cost: 0.5 });
  assert.equal(r.turns, 3); assert.equal(r.session, 's1');
});

test('bị dừng giữa chừng: cộng usage từng tin nhắn, trùng id lấy bản sau, tính giá theo bảng giá', () => {
  const m = new Map();
  m.set('a', { model: 'claude-sonnet-5-5', usage: { input_tokens: 1, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });
  m.set('a', { model: 'claude-sonnet-5-5', usage: { input_tokens: 1, output_tokens: 1000000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });
  m.set('b', { model: '<synthetic>', usage: { output_tokens: 999 } });
  const r = u.fromMessages(m);
  assert.deepEqual(Object.keys(r), ['claude-sonnet-5-5']);
  assert.equal(r['claude-sonnet-5-5'].out, 1000000);
  assert.ok(Math.abs(r['claude-sonnet-5-5'].cost - 10.000002) < 1e-9); // 1M token ra × 10 USD + 1 token vào
});

test('gom theo lần dựng phim; lần dựng thiếu một bước không tính vào trung bình', () => {
  const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const mk = (role, film, job, out, cost, at) => u.record({ role, film, job: { id: job, kind: 'make' }, models: { 'claude-opus-5-5': { in: 0, out, cacheRead: 1000, cacheWrite: 0, cost } }, ms: 1000, at });
  mk('script', 'phim-a', 'j1', 100, 0.2, ago(120));
  mk('plan', 'phim-a', 'j1', 300, 1.8, ago(119));
  mk('script', 'phim-b', 'j2', 200, 0.4, ago(60));
  mk('plan', 'phim-b', 'j2', 400, 2.6, ago(59));
  mk('plan', 'phim-b', 'j3', 500, 3, ago(1)); // lập kế hoạch lại, không viết lời
  assert.equal(u.record({ role: 'quick', models: {} }), null); // không có token → không ghi
  const s = u.summary({ titleOf: (slug) => ({ title: slug.toUpperCase() }) });
  assert.equal(s.total.calls, 5);
  assert.equal(s.total.makes, 2);
  assert.equal(s.perMake.cost, 2.5);
  assert.equal(s.perMake.out, 500);
  assert.equal(s.runs[0].title, 'PHIM-B');
  const b = s.films.find((f) => f.slug === 'phim-b');
  assert.equal(b.runs, 2); assert.equal(b.calls, 3);
  assert.equal(u.forFilm('phim-a').tokens, 100 + 300 + 2000);
});

test('CSV có BOM, tiêu đề tiếng Việt, mỗi lần gọi một dòng', () => {
  const c = u.csv(() => ({ title: 'Phim, có phẩy', product: 'AMIS' }));
  assert.ok(c.startsWith('﻿Thời điểm,'));
  const lines = c.trim().split('\r\n');
  assert.equal(lines.length, 6);
  assert.match(lines[1], /"Phim, có phẩy"/);
});

test('lọc theo số ngày gần đây', () => {
  u.record({ role: 'fix', film: 'phim-a', models: { 'claude-opus-5-5': { in: 1, out: 1, cacheRead: 0, cacheWrite: 0, cost: 0.01 } }, at: '2020-01-01T00:00:00Z' });
  assert.equal(u.summary().total.calls, 6);
  assert.equal(u.summary({ days: 30 }).total.calls, 5);
});
