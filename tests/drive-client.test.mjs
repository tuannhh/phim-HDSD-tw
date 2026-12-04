// OAuth client Google có sẵn của ứng dụng (<ứng dụng>/config/google-oauth.json, bộ cài đặt vào): dùng khi TW chưa dán client riêng;
// client riêng thắng; bỏ client riêng thì quay về client có sẵn. Chạy trên thư mục cấu hình tạm, client giả.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-gc-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let drive, file, had = false;
before(async () => {
  drive = await import('../tools/web/drive.mjs');
  file = drive.BUILTIN_CLIENT_FILE;
  had = fs.existsSync(file); // máy đóng gói có file thật: không đụng tới
});
after(() => {
  if (!had && file) { fs.rmSync(file, { force: true }); try { fs.rmdirSync(path.dirname(file)); } catch { /* thư mục còn file khác */ } }
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('client có sẵn: được dùng khi chưa dán client riêng, client riêng thắng, bỏ client riêng thì về client có sẵn', (t) => {
  if (had) return t.skip('máy này có config/google-oauth.json thật');
  assert.equal(drive.builtinClient(), null);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ installed: { client_id: 'co-san.apps.googleusercontent.com', client_secret: 'bi-mat-gia' } }));
  assert.equal(drive.googleClient().id, 'co-san.apps.googleusercontent.com');
  assert.deepEqual([drive.status().configured, drive.status().builtin], [true, true]);
  assert.match(drive.authUrl(4720), /client_id=co-san\.apps\.googleusercontent\.com/);

  drive.saveClient({ json: JSON.stringify({ installed: { client_id: 'rieng.apps.googleusercontent.com', client_secret: 'x' } }) });
  assert.equal(drive.googleClient().id, 'rieng.apps.googleusercontent.com');
  assert.equal(drive.status().builtin, false);

  drive.forgetClient();
  assert.equal(drive.googleClient().id, 'co-san.apps.googleusercontent.com');
  assert.throws(() => drive.saveClient({ json: JSON.stringify({ web: { client_id: 'w.apps.googleusercontent.com', client_secret: 'x' } }) }), /Desktop app/);
});
