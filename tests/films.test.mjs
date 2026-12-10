// Kiểm tra dữ liệu form phim ở máy chủ (films.clean qua create/update) — chạy trên thư mục dữ liệu tạm.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-test-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let films;
before(async () => { films = await import('../tools/films.mjs'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('bắt buộc tên phim; sản phẩm có thể bỏ trống', () => {
  assert.equal(films.create({ product: '', title: 'A' }).product, '');
  assert.throws(() => films.create({ product: 'AMIS Lịch', title: '  ' }), /tên phim/);
});
test('nguồn phải là đường dẫn đầy đủ hoặc link Google Drive', () => {
  assert.throws(() => films.create({ product: 'AMIS Lịch', title: 'X', sourcePath: 'quay/zimbra' }), /đường dẫn đầy đủ/);
  assert.throws(() => films.create({ product: 'AMIS Lịch', title: 'X', sourcePath: 'https://example.com/a.mp4' }), /Google Drive/);
});
test('link Google Drive thư mục/file được nhận (1.0.0–1.2.7 từ chối mọi link Drive: máy Châu); link Drive không trỏ tới thư mục/file thì báo cách lấy link', () => {
  const ok = [
    'https://drive.google.com/file/d/1b8F_9YMICOMIuptZHqoTzgZ5qiuf/view?usp=sharing',
    'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=drive_link',
    'https://drive.google.com/drive/u/0/folders/1AbCdEfGhIjKlMnOp',
    'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp',
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit',
  ];
  ok.forEach((link, i) => {
    const f = films.create({ title: `Drive ${i}`, sourcePath: link, scriptPath: link });
    assert.equal(f.sourcePath, link);
    films.remove(f.slug);
  });
  assert.throws(() => films.create({ title: 'X', sourcePath: 'https://drive.google.com/drive/my-drive' }), /chưa đúng dạng.*folders/);
  assert.throws(() => films.create({ title: 'X', scriptPath: 'https://drive.google.com/drive/my-drive' }), /kịch bản chưa đúng dạng/);
});
test('các script Python dùng VieNeu nạp thư viện C++ (vcrt) trước khi import VieNeu (máy Nhung: msvcp140 cũ)', () => {
  for (const f of ['tts_lines.py', 'clone_voice.py', 'clean_sample.py', 'voice.py']) {
    const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'tools', 'py', f), 'utf8');
    const at = src.indexOf('import vcrt');
    assert.ok(at > 0, `${f} chưa import vcrt`);
    assert.ok(at < src.search(/^\s*from vieneu|^\s*import vieneu|onnxruntime/m), `${f}: import vcrt phải đứng trước VieNeu`);
  }
});
test('tạo phim: mã từ tên, mặc định 16:9 Full HD, giọng nữ, không nhạc nền, có tag dữ liệu mẫu', () => {
  const f = films.create({ product: 'AMIS Lịch', title: 'Kết nối Zimbra', sourcePath: path.join(tmp, 'nguon') });
  assert.equal(f.slug, 'ket-noi-zimbra');
  assert.equal(f.size, 'fhd');
  assert.equal(f.voice, 'nu');
  assert.equal(f.options.music, false);
  assert.equal(f.options.dataTag, true);
  const g = films.create({ product: 'AMIS Lịch', title: 'Kết nối Zimbra' });
  assert.equal(g.slug, 'ket-noi-zimbra-2');
});
test('giọng không có trong danh sách bị từ chối', () => {
  assert.throws(() => films.update('ket-noi-zimbra', { voice: 'preset:Không Có' }), /Giọng/);
  assert.equal(films.update('ket-noi-zimbra', { voice: 'preset:Hải Đăng' }).voice, 'preset:Hải Đăng');
});
test('xoá phim chuyển vào thùng rác, không xoá hẳn', () => {
  const r = films.remove('ket-noi-zimbra-2');
  assert.ok(fs.existsSync(path.join(r.trashed, 'film.json')));
});
