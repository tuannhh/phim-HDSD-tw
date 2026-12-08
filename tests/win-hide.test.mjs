// Chương trình con mặc định ẩn cửa sổ trên Windows (bẫy #44): chèn đúng chỗ options, không đè windowsHide đặt rõ,
// cập nhật cả binding `import { spawn }` của ESM, util.promisify(execFile) vẫn trả { stdout, stderr }.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { hideArgs, install } from '../tools/win-hide.mjs';

const cb = () => {};
test('hideArgs: chèn { windowsHide: true } đúng vị trí options', () => {
  assert.deepEqual(hideArgs(['ffmpeg']), ['ffmpeg', { windowsHide: true }]);
  assert.deepEqual(hideArgs(['ffmpeg', ['-i', 'a']]), ['ffmpeg', ['-i', 'a'], { windowsHide: true }]);
  assert.deepEqual(hideArgs(['ffmpeg', ['-i'], { cwd: 'x' }]), ['ffmpeg', ['-i'], { windowsHide: true, cwd: 'x' }]);
  assert.deepEqual(hideArgs(['dir', { cwd: 'x' }]), ['dir', { windowsHide: true, cwd: 'x' }]); // exec(cmd, options)
  assert.deepEqual(hideArgs(['dir', cb]), ['dir', { windowsHide: true }, cb]); // exec(cmd, callback)
  assert.deepEqual(hideArgs(['f', ['a'], cb]), ['f', ['a'], { windowsHide: true }, cb]); // execFile(file, args, callback)
  assert.deepEqual(hideArgs(['f', ['a'], undefined, cb]), ['f', ['a'], { windowsHide: true }, cb]);
});

test('hideArgs: lời gọi đặt rõ windowsHide: false giữ nguyên (cửa sổ đăng nhập claude)', () => {
  assert.equal(hideArgs(['cmd.exe', ['/c', 'x'], { windowsHide: false, detached: true }])[2].windowsHide, false);
});

test('install: thay cả binding ESM, promisify(execFile) vẫn trả stdout', async () => {
  install();
  const cp = createRequire(import.meta.url)('node:child_process');
  assert.equal(cp[Symbol.for('phim.winHide')], true);
  const esm = await import('node:child_process');
  assert.equal(esm.spawn, cp.spawn); // binding ESM đã trỏ vào hàm đã bọc
  assert.equal(install(), false); // gọi lại không bọc hai lần
  const { stdout } = await promisify(cp.execFile)(process.execPath, ['-e', 'process.stdout.write("ok")']);
  assert.equal(stdout, 'ok');
  const r = cp.spawnSync(process.execPath, ['-e', 'process.stdout.write("ok2")'], { encoding: 'utf8' });
  assert.equal(r.stdout, 'ok2');
});
