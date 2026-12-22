// Che thông tin theo lựa chọn của TW + nền phía sau thẻ chữ: lưu form, lời dặn AI, nhắc che lại khi đổi lựa chọn, khoá hình khi render.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-mask-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const m = await import('../tools/mask.mjs');
const films = await import('../tools/films.mjs');
const plan = await import('../tools/steps/plan.mjs');
const { visualKey } = await import('../tools/steps/render.mjs');
const { P, writeJSON } = await import('../tools/lib.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('lựa chọn che: mặc định che mọi loại, khoá lạ bị bỏ, giá trị sai lấy mặc định', () => {
  assert.deepEqual(m.cleanMask(undefined), m.MASK_DEFAULT);
  const x = m.cleanMask({ face: false, phone: 'x', hack: true });
  assert.equal(x.face, false);
  assert.equal(x.phone, true);
  assert.equal('hack' in x, false);
  assert.equal(m.maskKey(m.cleanMask(Object.fromEntries(m.MASKS.map((k) => [k.key, false])))), 'none');
});

test('lời dặn AI: chỉ liệt kê loại đã chọn, che một phần email/SĐT; bỏ chọn hết = không che', () => {
  const r = m.maskRules(m.cleanMask({ face: false, password: false, account: false }));
  assert.match(r, /phần tên trước "@"/);
  assert.match(r, /4 chữ số cuối/);
  assert.doesNotMatch(r, /mặt người/);
  assert.doesNotMatch(r, /OTP/);
  assert.match(m.maskRules(m.cleanMask(Object.fromEntries(m.MASKS.map((k) => [k.key, false])))), /"blur": \[\]/);
});

test('form phim: lưu nền phía sau thẻ + lựa chọn che; giá trị lạ về mặc định', () => {
  const a = films.create({ product: 'AMIS', title: 'Phim che', options: { backdrop: 'none', mask: { email: false } } });
  assert.equal(a.options.backdrop, 'none');
  assert.equal(a.options.mask.email, false);
  assert.equal(a.options.mask.face, true);
  const b = films.create({ product: 'AMIS', title: 'Phim che 2', options: { backdrop: 'tối' } });
  assert.equal(b.options.backdrop, 'light');
  assert.deepEqual(b.options.mask, m.MASK_DEFAULT);
});

test('nhắc AI che lại khi TW đổi lựa chọn che sau khi đã có kế hoạch hình', () => {
  const f = films.create({ product: 'AMIS', title: 'Phim nhắc che' });
  const p = P(f.slug);
  assert.equal(plan.maskStale(f.slug), false); // chưa có storyboard
  writeJSON(p.storyboard, { lines: [] });
  assert.equal(plan.maskStale(f.slug), false); // phim cũ chưa ghi mask.json = lập theo mặc định
  films.update(f.slug, { options: { ...films.get(f.slug).options, mask: { phone: false } } });
  assert.equal(plan.maskStale(f.slug), true);
  writeJSON(path.join(p.dir, 'mask.json'), { key: m.maskKey(m.maskOf(films.get(f.slug))) });
  assert.equal(plan.maskStale(f.slug), false);
});

test('đổi nền phía sau thẻ hoặc nhãn dữ liệu mẫu thì không được dùng lại hình cũ khi chỉ sửa giọng', () => {
  const tl = { runs: [], camera: [], highlights: [], blur: [], cards: {}, lines: [], intro: 4, outro: 3 };
  const k = (o) => visualKey(tl, { size: 'fhd', options: o });
  assert.equal(k({}), k({ backdrop: 'light', dataTag: true }));
  assert.notEqual(k({ backdrop: 'light' }), k({ backdrop: 'none' }));
  assert.notEqual(k({ dataTag: true }), k({ dataTag: false }));
});

test('sản phẩm không bắt buộc; logo kèm repo dùng được khi chưa tải kho tài sản', async () => {
  const assets = await import('../tools/assets.mjs');
  const f = films.create({ title: 'Phim không sản phẩm' });
  assert.equal(f.product, '');
  assert.ok(assets.products().length > 100); // kho chưa tải (thư mục dữ liệu tạm) → logo trong assets/logos
  assert.match(assets.logoFor('AMIS Lịch') ?? '', /assets[\\/]logos[\\/]amis-lich\.png$/);
  assert.equal(assets.logoPath('CRM.png'), assets.logoFor('MISA AMIS CRM'));
  assert.equal(assets.logoPath('../film.json'), null);
});

test('loại che mới (Beta 22/12): tên đơn vị, tên dữ liệu, địa chỉ — mặc định theo loại phim', () => {
  for (const k of ['org', 'dataName', 'address']) {
    assert.ok(m.MASKS.some((x) => x.key === k), k);
    assert.equal(m.maskDefault('hdsd')[k], false, `HDSD tắt ${k}`);
    assert.equal(m.maskDefault('tinh-nang')[k], true, `phim tính năng bật ${k}`);
  }
  const r = m.maskRules(m.cleanMask({ org: true, dataName: true, address: true }));
  assert.match(r, /số nhà, ngõ\/ngách\/hẻm và tên đường/);
  assert.match(r, /GIỮ phường\/xã, quận\/huyện, tỉnh\/thành/);
  assert.match(r, /KHÔNG che tên menu, nút, tab, tiêu đề cột/);
  assert.match(r, /tên công ty, tổ chức/);
  assert.match(r, /che cả dữ liệu giả lập/);
});

test('phim cũ (lưu trước khi có loại mới): "identity" cũ = tên + đơn vị + địa chỉ, tên dữ liệu tắt, không bị nhắc che lại', () => {
  const old = { face: true, email: true, phone: true, password: true, account: true, identity: true };
  const x = m.cleanMask(old, 'tinh-nang');
  assert.equal(x.org, true);
  assert.equal(x.address, true);
  assert.equal(x.dataName, false);
  const y = m.cleanMask({ ...old, identity: false }, 'hdsd');
  assert.equal(y.org, false);
  assert.equal(y.address, false);
  // phim rất cũ chưa có options.mask: theo mặc định lúc đó
  assert.equal(m.maskOf({ kind: 'tinh-nang' }).dataName, false);
  assert.equal(m.maskOf({ kind: 'tinh-nang' }).org, true);
  // phim mới: lưu đủ khoá theo lựa chọn
  assert.equal(m.cleanMask({ ...old, org: false, dataName: true, address: false }, 'tinh-nang').dataName, true);
  assert.equal(m.legacyKey('face,email,identity'), 'face,email,identity,org,address');
  assert.equal(m.legacyKey('none'), 'none');
});

test('nhắc che lại: mask.json cũ (chưa có v: 2) của phim tính năng không bị coi là đổi lựa chọn', () => {
  const f = films.create({ kind: 'tinh-nang', product: 'AMIS', title: 'Phim tính năng cũ' });
  const p = P(f.slug);
  const old = { face: true, email: true, phone: true, password: true, account: true, identity: true };
  const film = films.get(f.slug);
  writeJSON(p.film, { ...film, options: { ...film.options, mask: old } }); // film.json lưu từ bản trước
  writeJSON(p.storyboard, { lines: [] });
  writeJSON(path.join(p.dir, 'mask.json'), { key: 'face,email,phone,password,account,identity' });
  assert.equal(plan.maskStale(f.slug), false);
  films.update(f.slug, { options: { ...films.get(f.slug).options, mask: { ...m.maskOf(films.get(f.slug)), dataName: true } } });
  assert.equal(plan.maskStale(f.slug), true); // TW bật thêm "Tên dữ liệu" → nhắc AI che lại
});
