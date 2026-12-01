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

test('nhận gói và tính phần hạn mức một lần gọi', () => {
  assert.equal(u.planKey({ type: 'pro' }), 'pro');
  assert.equal(u.planKey({ type: 'max', tier: 'default_claude_max_20x' }), 'max20');
  assert.equal(u.planKey({ type: 'max', tier: 'default_claude_max_5x' }), 'max5');
  assert.equal(u.planKey({ type: 'team', tier: 'other' }), 'team');
  const w = (u5, uw, r5 = 100) => ({ five: { u: u5, resetsAt: r5 }, week: { u: uw, resetsAt: 900 } });
  const d1 = u.limitDelta({ before: w(0.2, 0.1), after: w(0.26, 0.11) }).five;
  assert.ok(Math.abs(d1.d - 0.06) < 1e-9 && d1.reset === false);
  assert.deepEqual(u.limitDelta({ before: w(0.9, 0.1), after: w(0.05, 0.12, 200) }).five, { d: 0.05, reset: true }); // khung 5 giờ đổi mốc
  assert.equal(u.limitDelta(null), null);
});

test('quy đổi số phim theo gói Pro / Max 5x / Max 20x từ lần dựng đo trên Max 5x', () => {
  const ago = (min) => new Date(Date.now() - min * 60e3).toISOString();
  const w = (u5, uw) => ({ five: { u: u5, resetsAt: 1 }, week: { u: uw, resetsAt: 2 }, at: ago(0) });
  const plan = { type: 'max', tier: 'default_claude_max_5x' };
  const m = { 'claude-opus-5-5': { in: 0, out: 10, cacheRead: 0, cacheWrite: 0, cost: 0.1 } };
  u.record({ role: 'script', film: 'phim-c', job: { id: 'k1', kind: 'make' }, models: m, at: ago(10), limits: { plan, before: w(0.10, 0.02), after: w(0.11, 0.02) } });
  u.record({ role: 'plan', film: 'phim-c', job: { id: 'k1', kind: 'make' }, models: m, at: ago(5), limits: { plan, before: w(0.11, 0.02), after: w(0.15, 0.03) } });
  const L = u.summary().limits;
  const mx = L.measured.find((x) => x.key === 'max5');
  assert.equal(mx.runs, 1);
  assert.ok(Math.abs(mx.five - 0.05) < 1e-9);
  assert.equal(mx.per5h, 20);
  const pro = L.estimate.find((x) => x.key === 'pro');
  assert.ok(Math.abs(pro.five - 0.25) < 1e-9); // Pro = 5 lần phần của Max 5x
  assert.equal(pro.per5h, 4);
  assert.equal(L.estimate.find((x) => x.key === 'max20').per5h, 80);
  assert.equal(L.now.plan, 'max5');
  // lần dựng cũ không đo hạn mức thì không có cột %
  assert.equal(u.summary().runs.find((r) => r.id === 'j1').limit, null);
});
