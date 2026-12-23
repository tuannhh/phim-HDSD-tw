// Nhận nguồn: tên file video/kịch bản (bỏ trống = lấy tất cả), ghép nhiều video theo tên, đường dẫn kịch bản riêng.
// Tạo video thử bằng ffmpeg (testsrc) trên thư mục dữ liệu tạm.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-ingest-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const src = path.join(tmp, 'quay');
const kb = path.join(tmp, 'kich-ban');
let films, ingest, lib;

const clip = (name, size, sec) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${size}:rate=30:duration=${sec}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(src, name)], { windowsHide: true });

before(async () => {
  fs.mkdirSync(src, { recursive: true });
  fs.mkdirSync(kb, { recursive: true });
  clip('buoc10.mp4', '640x360', 1);
  clip('buoc2.mp4', '640x360', 2);
  clip('buoc1.mp4', '320x240', 1); // khác cỡ → thu vừa khung + viền
  fs.writeFileSync(path.join(src, 'ghi-chu.txt'), 'kịch bản trong thư mục quay');
  fs.writeFileSync(path.join(kb, 'a.txt'), 'kịch bản a');
  fs.writeFileSync(path.join(kb, 'b.docx'), 'x');
  films = await import('../tools/films.mjs');
  ingest = await import('../tools/steps/ingest.mjs');
  lib = await import('../tools/lib.mjs');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// Máy TW 23/12: video .webm (quay cửa sổ trình duyệt) rộng 1861 → "[libx264] width not divisible by 2"
test('một video có chiều lẻ (webm) vẫn chuyển được, cắt bớt 1 điểm ảnh cho chẵn', async () => {
  const dir = path.join(tmp, 'le');
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=324x204:rate=30:duration=1', '-vf', 'format=rgb24,crop=321:201:0:0,format=yuv420p', '-c:v', 'libvpx', path.join(dir, 'le.webm')], { windowsHide: true });
  const f = films.create({ product: 'AMIS Lịch', title: 'Chieu le', sourcePath: dir });
  const v = await ingest.ingest(f.slug, { log: () => {} });
  assert.deepEqual([v.width, v.height], [320, 200]);
});

test('tách tên file bằng dấu ; hoặc xuống dòng, giữ dấu phẩy trong tên', () => {
  assert.deepEqual(ingest.splitNames(' a.mp4 ; "b, c.mp4"\nd.mp4;; '), ['a.mp4', 'b, c.mp4', 'd.mp4']);
});

test('bỏ trống tên file: ghép tất cả video theo tên (buoc1, buoc2, buoc10), khung theo video đầu', async () => {
  const f = films.create({ product: 'AMIS Lịch', title: 'Ghep tat ca', sourcePath: src });
  const v = await ingest.ingest(f.slug, { log: () => {} });
  assert.deepEqual(v.parts.map((x) => x.name), ['buoc1.mp4', 'buoc2.mp4', 'buoc10.mp4']);
  assert.equal(v.width, 320);
  assert.ok(Math.abs(v.duration - 4) < 0.2, `dài ${v.duration}s`);
  assert.deepEqual(films.get(f.slug).sourceFiles.map((x) => path.basename(x)), ['ghi-chu.txt']);
});

test('nhập tên file: chỉ lấy đúng file, theo thứ tự nhập; một file thì dùng thẳng', async () => {
  const f = films.create({ product: 'AMIS Lịch', title: 'Mot file', sourcePath: src, sourceFile: 'BUOC2.mp4' });
  const v = await ingest.ingest(f.slug, { log: () => {} });
  assert.equal(v.path, path.join(src, 'buoc2.mp4'));
  assert.equal(v.parts, undefined);
  const g = films.create({ product: 'AMIS Lịch', title: 'Hai file', sourcePath: src, sourceFile: 'buoc10.mp4; buoc2.mp4' });
  const w = await ingest.ingest(g.slug, { log: () => {} });
  assert.deepEqual(w.parts.map((x) => x.name), ['buoc10.mp4', 'buoc2.mp4']);
});

test('tên file không có trong thư mục → báo lỗi dễ hiểu', async () => {
  const f = films.create({ product: 'AMIS Lịch', title: 'Sai ten', sourcePath: src, sourceFile: 'khong-co.mp4' });
  await assert.rejects(ingest.ingest(f.slug, { log: () => {} }), /Không thấy video "khong-co.mp4"/);
});

test('đường dẫn kịch bản riêng: có tên file thì lấy đúng file, bỏ trống thì lấy mọi file kịch bản ở đó', async () => {
  const f = films.create({ product: 'AMIS Lịch', title: 'Kich ban rieng', sourcePath: src, sourceFile: 'buoc1.mp4', scriptPath: kb, scriptFile: 'a.txt' });
  await ingest.ingest(f.slug, { log: () => {} });
  assert.deepEqual(films.get(f.slug).sourceFiles, [path.join(kb, 'a.txt')]);
  films.update(f.slug, { scriptFile: '' });
  const got = await ingest.gatherScripts(f.slug, [], { log: () => {} });
  assert.deepEqual(got.map((x) => path.basename(x)), ['a.txt', 'b.docx']);
});

test('tên file thiếu đuôi (Explorer ẩn đuôi), khác hoa/thường, Unicode tổ hợp vẫn khớp', () => {
  const files = ['D:/kb/AMISCV_Kich_ban_video (1).xlsx', 'D:/kb/Bảng điều hành.mp4', 'D:/kb/a.txt', 'D:/kb/a.docx'].map((f) => path.normalize(f));
  const opt = { what: 'file', where: 'thư mục' };
  assert.equal(path.basename(ingest.pick(files, 'AMISCV_Kich_ban_video (1)', opt)[0]), 'AMISCV_Kich_ban_video (1).xlsx');
  assert.equal(path.basename(ingest.pick(files, 'amiscv_kich_ban_video (1).XLSX', opt)[0]), 'AMISCV_Kich_ban_video (1).xlsx');
  assert.equal(path.basename(ingest.pick(files, 'Bảng điều hành'.normalize('NFD'), opt)[0]), 'Bảng điều hành.mp4');
  assert.throws(() => ingest.pick(files, 'a', opt), (e) => /Có 2 file tên "a"/.test(e.message) && /phần đuôi/.test(e.hint));
  assert.throws(() => ingest.pick(files, 'khong-co', opt), (e) => /Không thấy/.test(e.message) && /a\.txt/.test(e.hint));
});

test('tên file không được chứa đường dẫn', () => {
  assert.throws(() => films.create({ product: 'AMIS Lịch', title: 'X', sourcePath: src, sourceFile: '..\\bi-mat.mp4' }), /Tên file chỉ ghi tên/);
  assert.throws(() => films.create({ product: 'AMIS Lịch', title: 'X', scriptPath: 'kich-ban' }), /đường dẫn đầy đủ/);
  void lib;
});
