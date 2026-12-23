// Nhiều nguồn quay: đọc phim cũ, lưu danh sách nguồn, ghép đúng thứ tự (video tạo bằng ffmpeg trên thư mục tạm).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sourcesOf, sourceKey, isMixed, AUTO_PART } from '../tools/sources.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-nguon-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
let films, ingest, quay, lib;
const clip = (file, size, sec) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=30:duration=${sec}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file], { windowsHide: true });

before(async () => {
  fs.mkdirSync(a, { recursive: true });
  fs.mkdirSync(b, { recursive: true });
  clip(path.join(a, 'mo-dau.mp4'), '640x360', 1);
  clip(path.join(b, 'ket.mp4'), '320x180', 1);
  fs.writeFileSync(path.join(b, 'kich-ban.txt'), 'kịch bản nằm ở nguồn thứ hai');
  films = await import('../tools/films.mjs');
  ingest = await import('../tools/steps/ingest.mjs');
  quay = await import('../tools/steps/quay.mjs');
  lib = await import('../tools/lib.mjs');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('phim cũ (một nguồn) được đọc thành danh sách tương đương', () => {
  assert.deepEqual(sourcesOf({ sourceMode: 'auto', sourcePath: 'D:\\x' }), [{ type: 'auto', part: '' }]);
  assert.deepEqual(sourcesOf({ sourcePath: 'D:\\x', sourceFile: 'a.mp4' }), [{ type: 'path', path: 'D:\\x', file: 'a.mp4' }, { type: 'upload' }]);
  assert.equal(isMixed({ sourceMode: 'auto' }), false);
  // lưu lại phim cũ bằng form mới (không còn nguồn "tải lên" rỗng) không bị coi là đổi nguồn
  assert.equal(sourceKey({ sourcePath: 'D:\\x' }), sourceKey({ sources: [{ type: 'path', path: 'D:\\x', file: '' }] }));
});

test('lưu danh sách nguồn: suy ra trường cũ, chặn hai nguồn AI quay, đổi nguồn thì ghép lại', () => {
  const f = films.create({ title: 'Nhieu nguon', appUrl: 'https://vidu.misa.vn', sources: [{ type: 'path', path: a }, { type: 'auto', part: 'bước 2, 3' }, { type: 'path', path: b }] });
  assert.equal(f.sourceMode, 'auto');
  assert.equal(f.sourcePath, a);
  assert.equal(isMixed(f), true);
  assert.throws(() => films.create({ title: 'x', sources: [{ type: 'auto' }, { type: 'auto' }] }), /chỉ có một nguồn/);
  assert.throws(() => films.create({ title: 'x', sources: [{ type: 'path', path: 'tuong-doi' }] }), /đường dẫn đầy đủ/);
  lib.writeJSON(lib.P(f.slug).film, { ...films.get(f.slug), video: { path: 'v' } });
  assert.ok(films.update(f.slug, { title: 'Ten moi' }).video);
  assert.equal(films.update(f.slug, { sources: [{ type: 'path', path: b }, { type: 'path', path: a }] }).video, undefined);
  // sửa kiểu cũ (Telegram, dòng lệnh) bỏ danh sách nguồn
  assert.equal(films.update(f.slug, { sourcePath: a }).sources, undefined);
});

test('ghép theo thứ tự nguồn; đoạn AI quay mang tên riêng, nhật ký thao tác lệch đúng giây và toạ độ', async () => {
  const f = films.create({ title: 'Ghep AI', appUrl: 'https://vidu.misa.vn', sources: [{ type: 'path', path: a }, { type: 'auto', part: 'soạn thư' }, { type: 'path', path: b }] });
  const q = quay.paths(f.slug);
  fs.mkdirSync(q.dir, { recursive: true });
  clip(q.video, '400x300', 2);
  lib.writeJSON(q.log, { steps: [{ i: 1, t: 0.5, tEnd: 1, do: 'click', line: 's1', target: { label: 'Gửi', x: 200, y: 150, w: 40, h: 20 } }] });
  const v = await ingest.ingest(f.slug, { log: () => {} });
  assert.deepEqual(v.parts.map((x) => x.name), ['mo-dau.mp4', AUTO_PART, 'ket.mp4']);
  assert.equal(v.width, 640);
  assert.equal(v.autoStart, 1);
  assert.deepEqual(films.get(f.slug).sourceFiles.map((x) => path.basename(x)), ['kich-ban.txt']);
  // 400x300 đặt trong 640x360: phóng 1.2, lề trái 80
  const md = quay.actionLogMd(f.slug);
  assert.match(md, /\| 1 \| 1\.5 \| 2 \|/);
  assert.match(md, /\[296,168,344,192\]/);
});

test('nguồn đường dẫn không có video thì báo rõ nguồn số mấy', async () => {
  const empty = path.join(tmp, 'trong');
  fs.mkdirSync(empty, { recursive: true });
  const f = films.create({ title: 'Thieu', sources: [{ type: 'path', path: a }, { type: 'path', path: empty }] });
  await assert.rejects(ingest.ingest(f.slug, { log: () => {} }), /nguồn 2/);
});
