// Loại phim (HDSD / Giới thiệu tính năng mới): chọn lúc tạo, không đổi; mỗi loại đi nhánh riêng
// (intro, tag, nhạc nền, che thông tin, nguồn ảnh, tên khi đẩy lên, rà soát từ ngữ quảng cáo).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-kinds-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const K = await import('../tools/kinds.mjs');
const ad = await import('../tools/ad-rules.mjs');
const m = await import('../tools/mask.mjs');
const films = await import('../tools/films.mjs');
const thumb = await import('../tools/thumb.mjs');
const { visualKey } = await import('../tools/steps/render.mjs');
const { P, writeJSON } = await import('../tools/lib.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const FEATURE = { kind: 'tinh-nang', product: 'AMIS Lịch', title: 'Kiểm tra bận rảnh, tìm giờ họp phù hợp' };

test('phim cũ không có loại = HDSD; loại lạ bị từ chối khi tạo', () => {
  assert.equal(K.kindOf({}).id, 'hdsd');
  assert.equal(K.kindOf({ kind: 'la' }).id, 'hdsd');
  const f = films.create({ product: 'AMIS Lịch', title: 'Phim cu' });
  assert.equal(films.get(f.slug).kind, 'hdsd');
  assert.throws(() => films.create({ kind: 'quang-cao', title: 'Sai loai' }), /loại phim/i);
});

test('loại phim không đổi được sau khi tạo; sửa phim giữ nguyên loại', () => {
  const f = films.create(FEATURE);
  assert.equal(f.kind, 'tinh-nang');
  assert.throws(() => films.update(f.slug, { kind: 'hdsd' }), /Không đổi được loại phim/);
  films.update(f.slug, { title: 'Tên mới' });
  assert.equal(films.get(f.slug).kind, 'tinh-nang');
  assert.equal(films.summary(f.slug).kind, 'tinh-nang');
});

test('phim tính năng: tắt nhạc nền, giữ release note; phim HDSD bỏ release note', () => {
  const f = films.create({ ...FEATURE, featureNote: 'Release note', options: { music: true } });
  assert.equal(films.get(f.slug).options.music, false);
  assert.equal(films.get(f.slug).featureNote, 'Release note');
  const h = films.create({ title: 'HDSD co nhac', featureNote: 'x', options: { music: true } });
  assert.equal(films.get(h.slug).options.music, true);
  assert.equal(films.get(h.slug).featureNote, '');
});

test('che thông tin: HDSD giữ mặc định cũ (không thêm loại định danh), phim tính năng che mọi thứ', () => {
  const hd = m.maskDefault('hdsd');
  assert.equal(hd.identity, false);
  assert.deepEqual(m.MASK_DEFAULT, hd);
  // khoá che của phim HDSD cũ không đổi → không bị nhắc "che lại"
  assert.equal(m.maskKey(m.maskOf({ options: {} })), m.MASKS.filter((x) => !['identity', 'org', 'dataName', 'address'].includes(x.key)).map((x) => x.key).join(','));
  const fe = m.maskDefault('tinh-nang');
  assert.ok(Object.values(fe).every(Boolean));
  assert.equal(m.maskOf({ kind: 'tinh-nang', options: {} }).identity, true);
  assert.match(m.maskRules(fe), /tên khách hàng/i);
  // TW vẫn bỏ bớt được loại cần che
  assert.equal(m.maskOf({ kind: 'tinh-nang', options: { mask: { identity: false } } }).identity, false);
});

test('nhắc che lại: phim chưa ghi mask.json so với mặc định của đúng loại phim', async () => {
  const plan = await import('../tools/steps/plan.mjs');
  for (const input of [FEATURE, { title: 'HDSD chua ghi mask' }]) {
    const f = films.create(input);
    writeJSON(P(f.slug).storyboard, { lines: [] });
    assert.equal(plan.maskStale(f.slug), false, f.kind);
  }
  const g = films.create({ ...FEATURE, title: 'Bo che dinh danh', options: { mask: { identity: false } } });
  writeJSON(P(g.slug).storyboard, { lines: [] });
  assert.equal(plan.maskStale(g.slug), true);
});

test('intro theo loại phim: phim tính năng không có intro, vẫn có outro', () => {
  const brand = { intro: 7, outro: 5 };
  assert.deepEqual(K.brandFor({}, brand), { intro: 7, outro: 5 });
  assert.deepEqual(K.brandFor({ kind: 'tinh-nang' }, brand), { intro: 0, outro: 5 });
});

test('tên khi đẩy lên: HDSD "Tên | Sản phẩm"; tính năng Vimeo "[Sản phẩm] Tên", YouTube "Tên | Sản phẩm"', () => {
  assert.deepEqual(K.publishTitles({ title: 'Tạo lịch', product: 'AMIS Lịch' }), { vimeo: 'Tạo lịch | AMIS Lịch', youtube: 'Tạo lịch | AMIS Lịch' });
  const t = K.publishTitles(FEATURE);
  assert.equal(t.vimeo, '[AMIS Lịch] Kiểm tra bận rảnh, tìm giờ họp phù hợp');
  assert.equal(t.youtube, 'Kiểm tra bận rảnh, tìm giờ họp phù hợp | AMIS Lịch');
  assert.equal(K.publishTitles({ kind: 'tinh-nang', title: 'x'.repeat(300) }).youtube.length, 100);
});

test('rà soát quảng cáo: bắt từ tuyệt đối, số liệu, kêu gọi mua; không bắt nhầm', () => {
  const types = (s) => ad.scan(s).map((i) => i.type);
  assert.deepEqual(types('Đây là giải pháp tốt nhất, số 1 thị trường'), ['absolute', 'absolute']);
  assert.ok(types('Tiết kiệm 50% thời gian, nhanh gấp 3 lần').every((x) => x === 'number'));
  assert.ok(types('Hãy đăng ký ngay để nhận ưu đãi').includes('cta'));
  assert.ok(types('Giao diện hoàn hảo, độ chính xác tuyệt đối').length >= 2);
  for (const ok of ['Dữ liệu được thống nhất giữa các phòng ban', 'Cần ít nhất hai người tham gia', 'Xem lịch mới nhất', 'nhất là khi họp gấp', 'Không nhất định phải mở lịch', 'Họp lúc 9 giờ ngày 15/3'])
    assert.deepEqual(ad.scan(ok), [], ok);
  const rows = ad.scanLines([{ id: 's1', text: 'Tính năng hiệu quả nhất' }, { id: 's2', text: 'Xem lịch họp' }]);
  assert.deepEqual(rows.map((r) => r.id), ['s1']);
  assert.match(ad.describe(rows[0]), /^s1: "hiệu quả nhất"/);
  const sb = ad.scanLines(ad.storyboardTexts({ cards: { c1: { type: 'recap', title: 'Lợi ích', items: [{ text: 'Duy nhất trên thị trường' }] } }, lines: [{ id: 's3', chip: 'Nhanh nhất' }] }));
  assert.ok(sb.length >= 1 && sb.every((r) => r.id.includes('.')), JSON.stringify(sb));
});

test('thumbnail phim không intro: giữa thẻ tiêu đề đầu phim; không có thẻ thì giây 2; phim HDSD như cũ', () => {
  const f = films.create(FEATURE);
  const tl = P(f.slug).timeline;
  fs.mkdirSync(path.dirname(tl), { recursive: true });
  writeJSON(tl, { intro: 0, outro: 5, cards: { t: { type: 'lower-third' } }, lines: [{ id: 's1', start: 0.4, end: 4.4, card: 't' }] });
  assert.equal(thumb.introAt(f.slug), 2.8);
  writeJSON(tl, { intro: 0, outro: 5, cards: {}, lines: [{ id: 's1', start: 0, end: 4 }] });
  assert.equal(thumb.introAt(f.slug), 2);
  writeJSON(tl, { intro: 8, outro: 5, lines: [] });
  assert.equal(thumb.introAt(f.slug), 6.5);
});

test('khoá hình: phim HDSD giữ khoá cũ, phim tính năng khác khoá', () => {
  const tl = { runs: [], camera: [], highlights: [], blur: [], cards: {}, lines: [], intro: 0, outro: 5 };
  const a = visualKey(tl, { options: {} });
  assert.equal(visualKey(tl, { kind: 'hdsd', options: {} }), a);
  assert.notEqual(visualKey(tl, { kind: 'tinh-nang', options: {} }), a);
});

// ───────── chốt chặn quy định quảng cáo: phim tính năng còn MỘT chỗ vi phạm là từ chối dựng/đẩy lên; phim HDSD không bị chặn
const gate = await import('../tools/ad-gate.mjs');
const BAD_LINES = { lines: [{ id: 's1', text: 'Xin chào anh/chị.' }, { id: 's2', text: 'Tính năng tốt nhất hiện nay.' }] };
const OK_LINES = { lines: [{ id: 's1', text: 'Xin chào anh/chị.' }, { id: 's2', text: 'Anh/chị thấy ngay giờ trống của mọi người.' }] };

test('chốt quảng cáo: gom tên phim, lời đọc, chữ trên hình, tiêu đề/mô tả đẩy lên', () => {
  const f = films.create({ ...FEATURE, title: 'Lịch họp số 1 cho doanh nghiệp' });
  writeJSON(P(f.slug).script, BAD_LINES);
  writeJSON(P(f.slug).storyboard, { cards: {}, lines: [{ id: 's1', chip: 'Đăng ký ngay' }] });
  films.patchPublish(f.slug, { vimeoDescription: 'Tiết kiệm 50% thời gian.' });
  assert.deepEqual(gate.collect(f.slug).map((r) => r.id), ['title', 's2', 's1.chip']);
  assert.deepEqual(gate.collect(f.slug, { storyboard: false }).map((r) => r.id), ['title', 's2']);
  const all = gate.collect(f.slug, { publish: true });
  assert.deepEqual(all.map((r) => r.where), ['Tên phim', 'Câu s2', 'Chữ trên hình (s1.chip)', 'Mô tả Vimeo']);
});

test('chốt quảng cáo: một chỗ vi phạm là từ chối (422, có danh sách và nơi sửa); sửa hết thì cho chạy', () => {
  const f = films.create({ ...FEATURE, title: 'Chot chan' });
  writeJSON(P(f.slug).script, BAD_LINES);
  assert.throws(() => gate.assertClean(f.slug), (e) => {
    assert.equal(e.status, 422); assert.equal(e.code, 'AD_RULES');
    assert.match(e.message, /^Từ chối dựng phim: còn 1 chỗ vi phạm quy định quảng cáo/);
    assert.match(e.hint, /Câu s2: "tốt nhất" \(Từ tuyệt đối\)/);
    assert.match(e.hint, /tab Kịch bản và giọng/);
    return true;
  });
  assert.throws(() => gate.assertClean(f.slug, { what: 'đẩy lên Vimeo', publish: true }), /^Error: Từ chối đẩy lên Vimeo/);
  writeJSON(P(f.slug).script, OK_LINES);
  assert.doesNotThrow(() => gate.assertClean(f.slug, { publish: true }));
});

test('chốt quảng cáo không áp dụng cho phim HDSD (kể cả phim cũ không có loại)', () => {
  const h = films.create({ title: 'HDSD tot nhat so 1' });
  writeJSON(P(h.slug).script, BAD_LINES);
  assert.equal(gate.blocks(films.get(h.slug)), false);
  assert.deepEqual(gate.collect(h.slug, { publish: true }), []);
  assert.doesNotThrow(() => gate.assertClean(h.slug, { publish: true }));
});

test('chốt quảng cáo nằm trong render và đẩy lên: phim tính năng vi phạm bị từ chối trước khi làm gì', async () => {
  const render = await import('../tools/steps/render.mjs');
  const pipeline = await import('../tools/pipeline.mjs');
  const f = films.create({ ...FEATURE, title: 'Render bi chan' });
  writeJSON(P(f.slug).script, BAD_LINES);
  await assert.rejects(render.video(f.slug, { log: () => {} }), (e) => e.code === 'AD_RULES');
  for (const fn of [pipeline.publishDrive, pipeline.publishVimeo, pipeline.publishYoutube])
    await assert.rejects(fn(f.slug, { log: () => {} }), (e) => e.code === 'AD_RULES' && /^Từ chối đẩy lên/.test(e.message));
  // phim HDSD cùng nội dung: không bị chốt (lỗi khác vì chưa dựng)
  const h = films.create({ title: 'HDSD render' });
  writeJSON(P(h.slug).script, BAD_LINES);
  await assert.rejects(pipeline.publishDrive(h.slug, { log: () => {} }), (e) => e.code !== 'AD_RULES' && /chưa có bản thành phẩm/.test(e.message));
});

let hasFfmpeg = true;
try { execFileSync('ffmpeg', ['-version'], { windowsHide: true, stdio: 'ignore' }); } catch { hasFfmpeg = false; }

test('nguồn ảnh: phim tính năng ghép ảnh chụp màn hình thành đoạn tĩnh; phim HDSD bỏ qua ảnh', { skip: !hasFfmpeg && 'chưa có ffmpeg' }, async () => {
  const ingest = await import('../tools/steps/ingest.mjs');
  const src = path.join(tmp, 'nguon-anh');
  fs.mkdirSync(src, { recursive: true });
  const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { windowsHide: true });
  ff('-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(src, 'a-quay.mp4'));
  ff('-f', 'lavfi', '-i', 'color=c=red:size=800x600', '-frames:v', '1', path.join(src, 'b-figma.png'));

  const f = films.create({ ...FEATURE, sourcePath: src });
  const v = await ingest.ingest(f.slug, { log: () => {} });
  assert.deepEqual(v.parts.map((x) => [x.name, !!x.image]), [['a-quay.mp4', false], ['b-figma.png', true]]);
  assert.ok(Math.abs(v.duration - (1 + ingest.IMAGE_SECONDS)) < 0.3, `dài ${v.duration}s`);

  const one = films.create({ ...FEATURE, title: 'Mot anh', sourcePath: src, sourceFile: 'b-figma.png' });
  const w = await ingest.ingest(one.slug, { log: () => {} });
  assert.deepEqual([w.width, w.height], ingest.IMAGE_FRAME);
  assert.ok(Math.abs(w.duration - ingest.IMAGE_SECONDS) < 0.3, `dài ${w.duration}s`);

  const h = films.create({ title: 'HDSD bo anh', sourcePath: src });
  const x = await ingest.ingest(h.slug, { log: () => {} });
  assert.equal(x.path, path.join(src, 'a-quay.mp4'));
});
