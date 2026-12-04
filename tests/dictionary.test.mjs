// Từ điển cách đọc dùng chung (tools/dictionary.mjs) và thứ tự ưu tiên khi đọc lời — chạy trên thư mục dữ liệu tạm.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-dict-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let dict;
before(async () => { dict = await import('../tools/dictionary.mjs'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('kiểm tra: bỏ dòng trống, báo thiếu cách đọc và từ trùng kèm số dòng', () => {
  assert.deepEqual(dict.check([{ src: ' AMIS ', say: ' a mít ' }, { src: '', say: '' }]), [{ src: 'AMIS', say: 'a mít' }]);
  assert.throws(() => dict.check([{ src: 'KPI', say: '' }]), /Dòng 1: nhập cách đọc cho "KPI"/);
  assert.throws(() => dict.check([{ src: '', say: 'x' }]), /Dòng 1: nhập từ cần đọc/);
  assert.throws(() => dict.check([{ src: 'KPI', say: 'ca pê i' }, { src: 'KPI', say: 'kê pi ai' }]), /dòng 1 và 2/);
  assert.equal(dict.check([{ src: 'kpi', say: 'a' }, { src: 'KPI', say: 'b' }]).length, 2, 'phân biệt hoa thường');
  assert.throws(() => dict.check('abc'), /danh sách/);
});

test('lưu, đọc lại và gộp: từ gộp vào ghi đè từ cũ cùng tên', () => {
  dict.save([{ src: 'MISA', say: 'mi sa' }, { src: 'KPI', say: 'ca pê i' }]);
  assert.equal(dict.entries().length, 2);
  dict.merge([{ src: 'KPI', say: 'kê pi ai' }, { src: 'CRM', say: 'xê rờ em' }]);
  const m = Object.fromEntries(dict.entries().map((e) => [e.src, e.say]));
  assert.deepEqual(m, { MISA: 'mi sa', KPI: 'kê pi ai', CRM: 'xê rờ em' });
  assert.ok(dict.info().updatedAt);
});

test('thử cách đọc: từ điển chung được áp vào câu', () => {
  const r = dict.preview('Mở báo cáo KPI', [{ src: 'KPI', say: 'kê pi ai' }]);
  const say = typeof r === 'string' ? r : r.say ?? r.text;
  assert.match(say, /kê pi ai/);
});

test('từ điển có sẵn của ứng dụng đọc được và không trùng', () => {
  const b = dict.builtin();
  assert.ok(b.length > 0);
  assert.equal(new Set(b.map((e) => e.src)).size, b.length);
});

test('ưu tiên: cách đọc riêng của phim › từ điển chung', async () => {
  const films = await import('../tools/films.mjs');
  const script = await import('../tools/steps/script.mjs');
  dict.save([{ src: 'KPI', say: 'chung' }]);
  const f = films.create({ product: '', title: 'Thử từ điển' });
  films.update(f.slug, { pronounce: { KPI: 'riêng' } });
  const lex = script.lexiconOf(films.get(f.slug));
  assert.equal(lex.find((e) => e.src === 'KPI').say, 'riêng');
  assert.equal(script.lexiconOf(films.create({ product: '', title: 'Không riêng' })).find((e) => e.src === 'KPI').say, 'chung');
});
