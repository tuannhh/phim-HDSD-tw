// Giọng mặc định nam/nữ đổi được (tools/voices.mjs) + giữ giọng cũ cho phim đã có lời (films.pinVoice),
// và cách lấy thumbnail theo form (tools/thumb.mjs) — chạy trên thư mục dữ liệu tạm.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-vt-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let voices, films, thumb, lib;
before(async () => {
  voices = await import('../tools/voices.mjs');
  films = await import('../tools/films.mjs');
  thumb = await import('../tools/thumb.mjs');
  lib = await import('../tools/lib.mjs');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('giọng mặc định: đổi được, sai giới tính bị từ chối, null quay về mặc định ứng dụng', () => {
  assert.deepEqual(voices.defaults(), voices.DEFAULT_BY_GENDER);
  assert.equal(voices.setDefaults({ nu: 'preset:Mai Anh' }).nu, 'preset:Mai Anh');
  assert.equal(voices.resolve('nu'), 'Mai Anh');
  assert.throws(() => voices.setDefaults({ nam: 'preset:Mai Anh' }), (e) => e.status === 400);
  assert.throws(() => voices.setDefaults({ nam: 'preset:Không Có' }), (e) => e.status === 404);
  assert.equal(voices.setDefaults({ nu: null }).nu, voices.DEFAULT_BY_GENDER.nu);
});

test('đổi giọng mặc định: phim đã sinh lời giữ giọng cũ, phim chưa sinh lời theo giọng mới', () => {
  const a = films.create({ product: '', title: 'Đã có lời' });
  const b = films.create({ product: '', title: 'Chưa có lời' });
  fs.mkdirSync(lib.P(a.slug).voice, { recursive: true });
  fs.writeFileSync(path.join(lib.P(a.slug).voice, 'manifest.json'), '{}');
  assert.equal(films.pinVoice('nu', 'preset:Trúc Ly'), 1);
  assert.equal(films.get(a.slug).voice, 'preset:Trúc Ly');
  assert.equal(films.get(b.slug).voice, 'nu');
});

test('thumbnail: phim cũ có ảnh coi là ảnh tải lên, chưa có ảnh lấy ở intro; lựa chọn trên form được giữ', () => {
  const f = films.create({ product: '', title: 'Thumb' });
  assert.equal(thumb.modeOf(films.get(f.slug), f.slug), 'intro');
  fs.writeFileSync(thumb.thumbPath(f.slug), 'x');
  assert.equal(thumb.modeOf(films.get(f.slug), f.slug), 'upload');
  assert.equal(thumb.modeOf({ publish: { thumbMode: 'none' } }, f.slug), 'none');
  assert.equal(thumb.modeOf({ publish: { thumbMode: 'lạ' } }, f.slug), 'upload');
});

test('thumbnail ở intro: khung tiêu đề hiện rõ (intro − 1,5 giây, tối thiểu 5,5)', () => {
  const f = films.create({ product: '', title: 'Intro' });
  assert.equal(thumb.introAt(f.slug), 6, 'chưa có timeline');
  fs.mkdirSync(path.dirname(lib.P(f.slug).timeline), { recursive: true });
  fs.writeFileSync(lib.P(f.slug).timeline, JSON.stringify({ intro: 9 }));
  assert.equal(thumb.introAt(f.slug), 7.5);
  fs.writeFileSync(lib.P(f.slug).timeline, JSON.stringify({ intro: 6 }));
  assert.equal(thumb.introAt(f.slug), 5.5);
});

test('form phim: thumbMode, thumbAt, autoDescribe được làm sạch', () => {
  const f = films.create({ product: '', title: 'Form', publish: { thumbMode: 'frame', thumbAt: 12.345, autoDescribe: false } });
  assert.equal(f.publish.thumbMode, 'frame');
  assert.equal(f.publish.thumbAt, 12.3);
  assert.equal(f.publish.autoDescribe, false);
  const g = films.create({ product: '', title: 'Form 2', publish: { thumbMode: 'xyz', thumbAt: -5 } });
  assert.equal(g.publish.thumbMode, '');
  assert.equal(g.publish.thumbAt, 0);
  assert.equal(g.publish.autoDescribe, true);
});

test('giọng Adam đã bỏ: không còn trong danh sách, phim cũ đang dùng đọc bằng giọng nam mặc định', () => {
  assert.ok(!voices.all().some((v) => /Adam/.test(v.name)));
  assert.equal(voices.PRESETS.length, 23);
  assert.equal(voices.resolve('preset:Adam bựa'), voices.resolve('nam'));
  assert.equal(voices.labelOf('preset:Adam'), voices.labelOf('nam'));
  const f = films.create({ product: '', title: 'Dùng giọng Adam', voice: 'preset:Adam' });
  assert.equal(f.voice, 'nam');
  fs.writeFileSync(lib.P(f.slug).film, JSON.stringify({ ...f, voice: 'preset:Adam bựa' })); // phim lưu từ bản cũ
  assert.equal(films.get(f.slug).voice, 'nam');
});

test('sửa phong cách giọng có sẵn: lưu riêng trên máy, trùng mặc định thì bỏ; tên giọng có sẵn không đổi được', () => {
  assert.equal(voices.updateVoice('preset:Hải Đăng', { style: '  trầm   ấm ' }).style, 'trầm ấm');
  assert.equal(voices.all().find((v) => v.id === 'preset:Hải Đăng').style, 'trầm ấm');
  assert.equal(voices.updateVoice('preset:Hải Đăng', { style: '', name: 'Đổi tên' }).name, 'Hải Đăng');
  assert.equal(voices.all().find((v) => v.id === 'preset:Hải Đăng').style, '');
  voices.updateVoice('preset:Minh Đức', { style: 'tin tức' }); // trùng mặc định → không ghi đè
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'voices', 'phong-cach.json'), 'utf8')), {}); // Hải Đăng vốn không có phong cách → xoá trắng là về mặc định
  assert.throws(() => voices.updateVoice('preset:Adam', { style: 'x' }), (e) => e.status === 404);
});
