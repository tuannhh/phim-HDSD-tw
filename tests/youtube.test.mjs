// 2.1.0 — YouTube nhiều kênh + playlist (tools/web/youtube.mjs) với máy chủ Google giả
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-yt-'));
process.env.PHIM_DATA_DIR = path.join(tmp, 'data');
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const calls = [];
let next = { id: 'UCaaaa', title: 'Kênh A' };
const server = http.createServer(async (req, res) => {
  let raw = Buffer.alloc(0);
  for await (const c of req) raw = Buffer.concat([raw, c]);
  const u = new URL(req.url, 'http://x');
  const send = (o, code = 200, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(o)); };
  const who = (req.headers.authorization ?? '').replace('Bearer at-', '');
  calls.push({ path: u.pathname, who, body: raw.toString() });
  if (u.pathname === '/token') return send({ access_token: `at-${next.id}`, refresh_token: `rt-${next.id}`, expires_in: 3600 });
  if (u.pathname === '/youtube/v3/channels') return send({ items: [{ id: who, snippet: { title: next.title } }] });
  if (u.pathname === '/youtube/v3/playlists') return send(u.searchParams.get('pageToken') ? { items: [{ id: 'PL2', snippet: { title: 'Hai' }, contentDetails: { itemCount: 2 } }] } : { items: [{ id: 'PL1', snippet: { title: 'Một' }, contentDetails: { itemCount: 1 } }], nextPageToken: 't' });
  if (u.pathname === '/upload/youtube/v3/videos') return send({}, 200, { location: `http://127.0.0.1:${server.address().port}/session` });
  if (u.pathname === '/session') return send({ id: 'VIDEO1', status: { privacyStatus: 'private' } });
  if (u.pathname === '/youtube/v3/playlistItems') return raw.includes('PLhong') ? send({ error: { message: 'Playlist not found.' } }, 404) : send({ id: 'item' });
  if (u.pathname === '/revoke') return send({});
  send({ error: { message: `chưa giả lập ${u.pathname}` } }, 404);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
process.env.PHIM_GOOGLE_BASE = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());
fs.mkdirSync(process.env.PHIM_CONFIG_DIR, { recursive: true });
fs.writeFileSync(path.join(process.env.PHIM_CONFIG_DIR, 'google.json'), JSON.stringify({ client: { id: 'gia.apps.googleusercontent.com', secret: 's' } }));
// cấu hình bản 2.0.x: một kênh, chưa có quyền sửa playlist
fs.writeFileSync(path.join(process.env.PHIM_CONFIG_DIR, 'youtube.json'), JSON.stringify({ privacy: 'private', channel: 'Kênh cũ', channelId: 'UCcu', token: { access_token: 'at-UCcu', refresh_token: 'rt-UCcu', expiry: Date.now() + 3600e3, scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly' } }));
const yt = await import('../tools/web/youtube.mjs');

const connect = async (channel) => {
  next = channel;
  const state = new URL(yt.authUrl(4720)).searchParams.get('state');
  await yt.handleCallback(new URLSearchParams({ state, code: 'c' }));
};

test('nhiều kênh: giữ kênh cũ, thêm kênh mới, đọc playlist, đăng đúng kênh và thêm vào playlist', async () => {
  assert.deepEqual(yt.status().channels, [{ id: 'UCcu', title: 'Kênh cũ', playlists: false }]);
  assert.match(new URL(yt.authUrl(4720)).searchParams.get('scope'), /auth\/youtube(\s|$)/);
  await connect({ id: 'UCaaaa', title: 'Kênh A' });
  await connect({ id: 'UCaaaa', title: 'Kênh A' }); // kết nối lại cùng kênh không thêm dòng
  const s = yt.status();
  assert.deepEqual(s.channels.map((c) => c.id), ['UCcu', 'UCaaaa']);
  assert.equal(s.channelId, 'UCcu');
  assert.equal(s.channels[1].playlists, true);
  assert.deepEqual((await yt.playlists('UCaaaa')).map((p) => [p.id, p.count]), [['PL1', 1], ['PL2', 2]]);

  const file = path.join(tmp, 'phim.mp4');
  fs.writeFileSync(file, 'x'.repeat(1000));
  calls.length = 0;
  const r = await yt.upload({ file, title: 'Phim', channelId: 'UCaaaa', playlists: [{ id: 'PL1', title: 'Một' }, { id: 'PLhong', title: 'Hỏng' }] });
  assert.equal(r.channel, 'Kênh A');
  assert.equal(r.id, 'VIDEO1');
  assert.deepEqual(r.playlists, [{ id: 'PL1', title: 'Một' }]);
  assert.match(r.warning, /playlist "Hỏng"/);
  assert.ok(calls.every((c) => c.who === 'UCaaaa'), JSON.stringify(calls.map((c) => c.who)));
  assert.match(calls.find((c) => c.path === '/youtube/v3/playlistItems').body, /"videoId":"VIDEO1"/);

  yt.setDefaults({ channelId: 'UCaaaa' });
  assert.equal(yt.status().channel, 'Kênh A');
});

test('kênh đã chọn mà máy chưa kết nối: báo lỗi, không đăng sang kênh khác; ngắt một kênh giữ kênh kia', async () => {
  const file = path.join(tmp, 'phim.mp4');
  calls.length = 0;
  await assert.rejects(yt.upload({ file, title: 'Phim', channelId: 'UCkhac' }), /chưa được kết nối trên máy này/);
  assert.equal(calls.length, 0);
  const s = await yt.disconnect('UCaaaa');
  assert.deepEqual(s.channels.map((c) => c.id), ['UCcu']);
  assert.equal(s.channelId, 'UCcu');
  assert.equal((await yt.disconnect()).connected, false);
});
