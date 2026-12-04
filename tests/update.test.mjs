// Tự cập nhật: so phiên bản, dấu package-lock, danh sách file an toàn và thay file + trả lại bản cũ (tools/apply-update.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-upd-'));
process.env.PHIM_DATA_DIR = path.join(tmp, 'data');
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const { cmp, lockHash, restartPlan } = await import('../tools/updater.mjs');
const { readList, swap } = await import('../tools/apply-update.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const put = (root, rel, txt) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, txt); };
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('so phiên bản', () => {
  assert.ok(cmp('1.10.0', '1.9.9') > 0);
  assert.ok(cmp('1.2.0', '1.2.1') < 0);
  assert.equal(cmp('v1.2.0', '1.2.0'), 0);
});

test('dấu package-lock không đổi theo kiểu xuống dòng', () => {
  put(tmp, 'a.json', '{\n "x": 1\n}\n');
  put(tmp, 'b.json', '{\r\n "x": 1\r\n}\r\n');
  assert.equal(lockHash(path.join(tmp, 'a.json')), lockHash(path.join(tmp, 'b.json')));
  assert.equal(lockHash(path.join(tmp, 'khong-co.json')), '');
});

test('cách mở lại theo cách đang chạy', () => {
  assert.equal(restartPlan({ PHIM_BOOT: '1' }).mode, 'task');
  assert.equal(restartPlan({}).mode, 'spawn');
});

test('danh sách file: bỏ đường dẫn tuyệt đối, "..", và thư mục dữ liệu', () => {
  put(tmp, 'list.txt', ['package.json', 'tools\\a.mjs', '../x', '/etc/passwd', 'C:/Windows/x', 'data/projects/a.json', 'output/x.mp4', 'hf-cache/m', 'VieNeu-TTS/x', 'bin/ffmpeg.exe', 'node_modules/x', 'web/dist/index.html', ''].join('\n'));
  assert.deepEqual(readList(path.join(tmp, 'list.txt')), ['package.json', 'tools/a.mjs', 'web/dist/index.html']);
});

function fixture(name) {
  const root = path.join(tmp, name, 'app'), stage = path.join(tmp, name, 'stage'), backup = path.join(tmp, name, 'backup');
  put(root, 'package.json', '{"version":"1.2.0"}');
  put(root, 'tools/old.mjs', 'cũ');          // bản mới đã bỏ file này
  put(root, 'tools/keep.mjs', 'v1');
  put(root, 'web/dist/assets/index-OLD.js', 'cũ');
  put(root, 'data/projects/phim/film.json', 'phim của TW');
  put(root, 'node_modules/remotion/package.json', 'cũ');
  put(root, '.app-files.txt', 'package.json\ntools/old.mjs\ntools/keep.mjs\nweb/dist/assets/index-OLD.js\n.app-files.txt\n');
  put(stage, 'package.json', '{"version":"1.3.0"}');
  put(stage, 'tools/keep.mjs', 'v2');
  put(stage, 'tools/Kế toán.mjs', 'mới');
  put(stage, 'web/dist/assets/index-NEW.js', 'mới');
  put(stage, 'web/dist/index.html', 'mới');
  put(stage, '.app-files.txt', 'package.json\ntools/keep.mjs\ntools/Kế toán.mjs\nweb/dist/assets/index-NEW.js\nweb/dist/index.html\n.app-files.txt\n');
  return { root, stage, backup };
}

test('thay file: file mới vào chỗ, file bỏ đi được cất, dữ liệu phim không đụng; trả lại được bản cũ', () => {
  const { root, stage, backup } = fixture('ok');
  const mods = path.join(tmp, 'ok', 'mods');
  put(mods, 'node_modules/remotion/package.json', 'mới');
  const r = swap({ root, stage, modules: mods, backup });
  assert.equal(read(root, 'package.json'), '{"version":"1.3.0"}');
  assert.equal(read(root, 'tools/keep.mjs'), 'v2');
  assert.equal(read(root, 'tools/Kế toán.mjs'), 'mới');
  assert.ok(!fs.existsSync(path.join(root, 'tools/old.mjs')));
  assert.ok(!fs.existsSync(path.join(root, 'web/dist/assets/index-OLD.js')), 'web/dist thay cả thư mục');
  assert.equal(read(root, 'node_modules/remotion/package.json'), 'mới');
  assert.equal(read(root, 'data/projects/phim/film.json'), 'phim của TW');
  r.rollback();
  assert.equal(read(root, 'package.json'), '{"version":"1.2.0"}');
  assert.equal(read(root, 'tools/keep.mjs'), 'v1');
  assert.equal(read(root, 'tools/old.mjs'), 'cũ');
  assert.ok(!fs.existsSync(path.join(root, 'tools/Kế toán.mjs')));
  assert.equal(read(root, 'web/dist/assets/index-OLD.js'), 'cũ');
  assert.ok(!fs.existsSync(path.join(root, 'web/dist/index.html')));
  assert.equal(read(root, 'node_modules/remotion/package.json'), 'cũ');
  assert.equal(read(root, 'data/projects/phim/film.json'), 'phim của TW');
});

test('gói thiếu file: không đụng gì ở bản đang chạy', () => {
  const { root, stage, backup } = fixture('thieu');
  fs.rmSync(path.join(stage, 'tools/keep.mjs'));
  assert.throws(() => swap({ root, stage, backup }), /thiếu file tools\/keep\.mjs/);
  assert.equal(read(root, 'tools/keep.mjs'), 'v1');
  assert.equal(read(root, 'web/dist/assets/index-OLD.js'), 'cũ');
});

test('lỗi giữa chừng (gói thư viện hỏng): tự trả lại bản cũ', () => {
  const { root, stage, backup } = fixture('loi');
  assert.throws(() => swap({ root, stage, modules: path.join(tmp, 'loi', 'khong-co'), backup }), /node_modules/);
  assert.equal(read(root, 'package.json'), '{"version":"1.2.0"}');
  assert.equal(read(root, 'tools/old.mjs'), 'cũ');
  assert.equal(read(root, 'web/dist/assets/index-OLD.js'), 'cũ');
  assert.equal(read(root, 'node_modules/remotion/package.json'), 'cũ');
});
