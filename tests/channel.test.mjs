// Kênh phát hành (tools/channel.mjs + tools/updater.mjs): bản chính thức và bản Beta (-rc.N) cài song song,
// mỗi kênh chỉ thấy bản của kênh mình, ghi chú "có gì mới" gồm mọi bản mới hơn bản đang dùng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-kenh-'));
const feed = path.join(tmp, 'feed');
fs.mkdirSync(feed, { recursive: true });
process.env.PHIM_DATA_DIR = path.join(tmp, 'data');
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
process.env.PHIM_CHANNEL = 'beta';
process.env.PHIM_UPDATE_FEED = feed;
const upd = await import('../tools/updater.mjs');
const ch = await import('../tools/channel.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('so phiên bản có hậu tố RC', () => {
  const { cmp } = upd;
  assert.ok(cmp('1.3.0-rc.2', '1.3.0-rc.1') > 0);
  assert.ok(cmp('1.3.0-rc.10', '1.3.0-rc.9') > 0);
  assert.ok(cmp('1.3.0', '1.3.0-rc.9') > 0);
  assert.ok(cmp('1.3.0-rc.1', '1.2.4') > 0);
  assert.ok(cmp('1.2.4', '1.3.0-rc.1') < 0);
  assert.equal(cmp('v1.3.0-rc.1', '1.3.0-rc.1'), 0);
  assert.ok(cmp('1.10.0', '1.9.9') > 0);
});

test('mỗi kênh chỉ nhận release của kênh mình', () => {
  const list = [
    { tag_name: 'v1.2.4', prerelease: false, body: 'ổn định', published_at: '2026-12-08T00:00:00Z' },
    { tag_name: 'v1.3.0-rc.1', prerelease: true, body: '### Tính năng mới\n- lịch sử bản dựng' },
    { tag_name: 'v1.3.0-rc.2', prerelease: true, body: '### Sửa lỗi\n- nút xoá' },
    { tag_name: 'v1.3.0-rc.3', prerelease: true, draft: true },          // bản nháp: bỏ
    { tag_name: 'v1.2.5', prerelease: true },                             // pre-release không có -rc: bỏ
    { tag_name: 'v1.3.0-rc.4', prerelease: false },                       // -rc mà không đánh dấu pre-release: bỏ
    { tag_name: 'thu-nghiem', prerelease: true },
  ];
  assert.deepEqual(upd.pickChannel(list, 'stable').map((r) => r.version), ['1.2.4']);
  const beta = upd.pickChannel(list, 'beta');
  assert.deepEqual(beta.map((r) => r.version), ['1.3.0-rc.2', '1.3.0-rc.1']);
  // bản Beta rc.1 thấy ghi chú rc.2; bản chính thức 1.2.4 cập nhật thì không thấy bản Beta nào
  assert.deepEqual(upd.changesSince(beta, '1.3.0-rc.1').map((c) => c.version), ['1.3.0-rc.2']);
  assert.deepEqual(upd.changesSince(beta, '1.2.4').map((c) => c.version), ['1.3.0-rc.2', '1.3.0-rc.1']);
  assert.deepEqual(upd.changesSince(upd.pickChannel(list, 'stable'), '1.2.4'), []);
});

test('bản Beta: định danh riêng để cài song song bản chính thức', () => {
  assert.equal(ch.CHANNEL, 'beta');
  const run = (env) => {
    const e = { ...process.env, ...env };
    delete e.PORT; delete e.PHIM_CONFIG_DIR;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', "const c = await import('./tools/config.mjs'); const k = await import('./tools/channel.mjs'); console.log(JSON.stringify({ port: c.PORT, legacy: c.LEGACY_PORTS, conf: c.CONF_DIR, name: k.APP_NAME, reg: k.REG_KEY }))"], { cwd: ROOT, env: e, encoding: 'utf8' });
    return JSON.parse(r.stdout);
  };
  const b = run({ PHIM_CHANNEL: 'beta' }), s = run({ PHIM_CHANNEL: 'stable' });
  assert.equal(s.port, 4720);
  assert.equal(path.basename(s.conf), 'phim-hdsd-tw');
  assert.match(s.reg, /94115128-44C9-498C-9A61-E7A392A68EC9/); // bản chính thức giữ AppId cũ
  assert.deepEqual(s.legacy, []);
  assert.equal(b.port, 5720); // từ rc.2 (rc.1: 4725, sát 4720 dễ nhầm)
  assert.deepEqual(b.legacy, [4725]); // cổng cũ vẫn nghe để máy rc.1 tự cập nhật lên được (bẫy #51)
  assert.equal(path.basename(b.conf), 'phim-hdsd-tw-beta');
  assert.equal(b.name, 'TW Film Agent Beta');
  assert.notEqual(b.reg, s.reg);
  const p = spawnSync(process.execPath, ['tools/channel.mjs', 'port'], { cwd: ROOT, env: { ...process.env, PORT: '', PHIM_CHANNEL: 'beta' }, encoding: 'utf8' });
  assert.equal(p.stdout.trim(), '5720');
  const own = spawnSync(process.execPath, ['--input-type=module', '-e', "const c = await import('./tools/config.mjs'); console.log(JSON.stringify(c.LEGACY_PORTS))"], { cwd: ROOT, env: { ...process.env, PORT: '5721', PHIM_CHANNEL: 'beta' }, encoding: 'utf8' });
  assert.equal(own.stdout.trim(), '[]'); // máy thử đặt PORT riêng thì không chiếm cổng cũ
});

test('kiểm tra bản mới trên kênh Beta: ghi chú các bản mới hơn, từ chối gói của kênh khác', async () => {
  const sha = 'a'.repeat(64);
  const man = (channel) => ({ format: 1, version: '9.0.0-rc.2', channel, app: { name: 'TWFilmAgent-app-9.0.0-rc.2.tar.gz', size: 10, sha256: sha } });
  fs.writeFileSync(path.join(feed, 'update.json'), JSON.stringify(man('beta')));
  fs.writeFileSync(path.join(feed, 'releases.json'), JSON.stringify([
    { version: '9.0.0-rc.1', notes: '### Tính năng mới\n- A' },
    { version: '9.0.0-rc.2', notes: '### Sửa lỗi\n- B' },
    { version: '0.0.1-rc.1', notes: 'cũ hơn bản đang dùng' },
  ]));
  let s = await upd.check({ fresh: true });
  assert.equal(s.error, '');
  assert.equal(s.channel, 'beta');
  assert.equal(s.latest, '9.0.0-rc.2');
  assert.equal(s.available, true);
  assert.deepEqual(s.changes.map((c) => c.version), ['9.0.0-rc.2', '9.0.0-rc.1']);
  fs.writeFileSync(path.join(feed, 'update.json'), JSON.stringify(man('stable')));
  s = await upd.check({ fresh: true });
  assert.match(s.error, /kênh stable/);
});

test('cổng cũ của Beta (4725): /api/health trả như cổng chính, trang chuyển sang cổng mới, API khác báo đã chuyển', async () => {
  const { legacyHandler } = await import('../tools/web/legacy-port.mjs');
  const srv = http.createServer((req, res) => legacyHandler({ port: srv.address().port, target: 5720, health: () => ({ ok: true, version: '1.3.0-rc.2', channel: 'beta' }) })(req, res));
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const port = srv.address().port;
  const get = (p, { method = 'GET', host = `localhost:${port}` } = {}) => new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host } }, (res) => { let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: b })); });
    r.on('error', no); r.end();
  });
  try {
    const h = await get('/api/health');
    assert.equal(h.status, 200);
    assert.deepEqual(JSON.parse(h.body), { ok: true, version: '1.3.0-rc.2', channel: 'beta', movedTo: 5720 });
    const page = await get('/phim/abc?tab=video');
    assert.equal(page.status, 307);
    assert.equal(page.headers.location, 'http://localhost:5720/phim/abc?tab=video');
    assert.equal((await get('/', { host: `127.0.0.1:${port}` })).headers.location, 'http://127.0.0.1:5720/');
    const api = await get('/api/films', { method: 'POST' });
    assert.equal(api.status, 410);
    assert.equal(JSON.parse(api.body).movedTo, 5720);
    assert.equal((await get('/api/health', { host: 'evil.example:80' })).status, 403); // chống DNS rebinding
  } finally { srv.close(); }
});
