// Gói tự cập nhật được giải nén bằng tar.exe của Windows; bản libarchive 3.8.6+ bỏ qua file tên tiếng Việt
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

process.env.PHIM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-logo-')); // kho chưa tải → chỉ logo kèm sẵn
const { ROOT } = await import('../tools/platform.mjs');
const assets = await import('../tools/assets.mjs');

test('mọi file đi kèm ứng dụng đặt tên không dấu', () => {
  const git = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(git.status, 0, git.stderr);
  assert.deepEqual(git.stdout.split('\0').filter((f) => /[^\x20-\x7e]/.test(f)), []);
});

test('logo kèm sẵn vẫn hiện đúng tên sản phẩm tiếng Việt', () => {
  const names = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'logos', 'names.json'), 'utf8'));
  for (const [onDisk, goc] of Object.entries(names)) assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'logos', onDisk)), `thiếu ${onDisk} (${goc})`);
  const p = assets.logoFor('Chấm công');
  assert.equal(path.basename(p), 'Cham cong.png');
  assert.ok(assets.products().some((x) => x.name === 'Chấm công' && x.file === 'Chấm công.png'));
  assert.equal(assets.logoPath('Chấm công.png'), p);
  assert.ok(!assets.products().some((x) => x.name === 'Cham cong'));
});
