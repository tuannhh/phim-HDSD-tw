// Phim Sự kiện, PR (Beta 29/12): bảng phân cảnh, chia thời gian theo lời, kho ảnh/video OneAI, hai chốt duyệt, sửa từng cảnh.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-test-'));
process.env.PHIM_DATA_DIR = path.join(tmp, 'data');
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
process.env.PHIM_OUTPUT_DIR = path.join(tmp, 'out');
let S, gen, films, director, ad, lib, gate;
before(async () => {
  S = await import('../tools/creative/scenes.mjs'); gen = await import('../tools/creative/generate.mjs'); films = await import('../tools/films.mjs');
  director = await import('../tools/creative/director.mjs'); ad = await import('../tools/ad-rules.mjs'); lib = await import('../tools/lib.mjs');
  gate = await import('../tools/ad-gate.mjs');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const board = () => ({
  style: { look: 'Cinematic', palette: ['#000'], music: 'calm' },
  refs: [{ id: 'lan', name: 'Lan', type: 'nguoi', prompt: 'Vietnamese woman, 29' }],
  scenes: [
    { id: 'c1', idea: 'mở', say: 'Mỗi ngày kế toán xử lý hàng trăm chứng từ rồi mới được nghỉ.', shots: [
      { id: 'c1a', kind: 'ai-video', seconds: 3, title: 'Lan làm việc', prompt: 'Lan at desk', motion: 'She sighs', refs: ['lan'] },
      { id: 'c1b', kind: 'do-hoa', seconds: 3, title: 'Con số', cue: 'hàng trăm', layers: [{ type: 'text', text: 'Hàng trăm chứng từ', at: { cue: 'chứng từ' } }, { type: 'image', src: 'anh:c1a', x: 0, y: 0, w: 100, h: 100 }] }] },
    { id: 'c2', idea: 'kết', seconds: 3, shots: [{ id: 'c2a', kind: 'ai-anh', seconds: 3, title: 'Lan cười', prompt: 'Lan smiles', refs: ['lan'] }] },
  ],
});
const make = (kind = 'su-kien', extra = {}) => films.create({ title: `Phim ${Math.random().toString(36).slice(2, 8)}`, kind, tw: 'Người Thử', scriptText: 'x', creative: { cap: 100 }, ...extra });

test('kiểm bảng phân cảnh: đúng thì qua, sai id / tư liệu / kiểu lớp / css nạp ngoài thì báo đúng chỗ', () => {
  const ids = new Set(['c1']);
  assert.deepEqual(S.validate(board(), { materials: new Map(), scriptIds: ids, att: () => false }).errors, []);
  const b = board();
  b.scenes[1].shots[0].id = 'c1a';
  b.scenes[0].shots[1].layers = [{ type: 'image', src: 'tl9' }, { type: 'text', text: 'a', in: 'bay' }, { type: 'rect', fill: 'url(http://x/y.png)' }, { type: 'phone', children: [{ type: 'text', text: '' }] }];
  const e = S.validate(b, { materials: new Map(), scriptIds: ids, att: () => false }).errors.join('\n');
  for (const re of [/trùng id/, /không có tư liệu "tl9"/, /"in" phải là/, /không được nạp file ngoài/, /layers\[3\.0\]: "text" trống/]) assert.match(e, re);
});

test('SVG do AI viết: bỏ script, sự kiện, link ngoài', () => {
  const s = S.cleanSvg('<svg viewBox="0 0 1 1" onload="x()"><script>alert(1)</script><image href="http://a/b.png"/><path d="M0 0" onclick="y()"/><use href="https://z"/></svg>');
  assert.doesNotMatch(s, /script|onload|onclick|http/i);
  assert.match(s, /<path d="M0 0"/);
});

test('chia thời gian: mốc "cue" theo lời đọc, cảnh không lời theo seconds, "anh:" đổi ra file, thiếu ảnh thì bỏ lớp', () => {
  const sb = board(), text = sb.scenes[0].say;
  const opt = { voiceOf: { c1: { file: 'final/c1.wav', duration: 5 } }, textOf: { c1: text }, outro: 2 };
  const a = S.layout(sb, { ...opt, assetOf: (x) => (x.id === 'c1a' ? { image: { src: 'gen/a.jpg' }, video: { src: 'gen/a.mp4', duration: 3 } } : {}) });
  const [x, y, z] = a.tl.shots;
  assert.deepEqual([x.start, z.end], [0, a.tl.bodyEnd]);
  assert.ok(y.start > 1.5 && y.start < 4, `cue ${y.start}`);
  assert.ok(y.layers[0].at > 0 && y.layers[0].at < y.end - y.start);
  assert.equal(y.layers[1].src, 'gen/a.jpg');
  assert.equal(x.media.type, 'video');
  assert.ok(x.media.rate <= 1);
  assert.equal(z.media, null);
  assert.equal(+(z.end - z.start).toFixed(2), 3);
  assert.equal(a.tl.total, a.tl.bodyEnd + 2);
  assert.equal(S.layout(sb, opt).tl.shots[1].layers.length, 1);
});

test('kho OneAI: đổi mô tả / làm lại mới đổi khoá; đổi nhân vật chuẩn kéo theo mọi cảnh dùng nó; đổi chữ trên hình thì không', () => {
  const k0 = gen.keys(board()), pick = (sb, id) => S.allShots(sb).find((q) => q.id === id);
  const b = board();
  b.scenes[0].shots[1].layers[0].text = 'Khác'; b.scenes[0].shots[0].title = 'Khác';
  assert.equal(gen.keys(b).imageKey(pick(b, 'c1a')), k0.imageKey(pick(board(), 'c1a')));
  b.scenes[0].shots[0].take = 1;
  assert.notEqual(gen.keys(b).imageKey(pick(b, 'c1a')), k0.imageKey(pick(board(), 'c1a')));
  assert.equal(gen.keys(b).imageKey(pick(b, 'c2a')), k0.imageKey(pick(board(), 'c2a')));
  const c = board(); c.refs[0].prompt = 'Vietnamese man';
  for (const id of ['c1a', 'c2a']) assert.notEqual(gen.keys(c).imageKey(pick(c, id)), k0.imageKey(pick(board(), id)));
  const d = board(); d.scenes[0].shots[0].vtake = 1;
  assert.equal(gen.keys(d).imageKey(pick(d, 'c1a')), k0.imageKey(pick(board(), 'c1a')));
  assert.notEqual(gen.keys(d).videoKey(pick(d, 'c1a'), 4), k0.videoKey(pick(board(), 'c1a'), 4));
  assert.match(gen.imagePrompt(board(), pick(board(), 'c1a')), /No text, no letters/);
});

test('dự toán credit: trừ cái đã tạo; video dài hơn cần thì dùng lại, ngắn quá thì tạo mới', () => {
  const f = make(), sb = board();
  S.save(f.slug, sb);
  const r0 = gen.remaining(f.slug, sb, films.get(f.slug), { c1a: 3 });
  assert.deepEqual([r0.images, r0.videos, r0.music, r0.cap], [9, 8, 4.2, 100]); // 1 nhân vật + 2 ảnh; 3 giây + 0,3 dự phòng → 4 giây
  const k = gen.keys(sb), x = S.allShots(sb)[0], g = S.genDir(f.slug);
  fs.mkdirSync(g, { recursive: true });
  for (const n of ['i.jpg', 'v.mp4']) fs.writeFileSync(path.join(g, n), 'x');
  lib.writeJSON(path.join(g, 'assets.json'), { items: { [k.imageKey(x)]: { file: path.join(g, 'i.jpg') }, [k.videoKey(x, 5)]: { file: path.join(g, 'v.mp4'), duration: 5 } }, spent: 13, errors: {}, music: null });
  assert.equal(gen.lookup(f.slug, sb, { lengths: { c1a: 4 } }).assetOf(x).video.src, 'gen/v.mp4');
  assert.equal(gen.lookup(f.slug, sb, { lengths: { c1a: 6 } }).assetOf(x).video.src, 'gen/v.mp4'); // thiếu chưa tới 20%: phát chậm lại
  assert.equal(gen.lookup(f.slug, sb, { lengths: { c1a: 9 } }).assetOf(x).video, null);
  assert.deepEqual([gen.remaining(f.slug, sb, films.get(f.slug), { c1a: 4 }).videos, gen.remaining(f.slug, sb, films.get(f.slug), {}).spent], [0, 13]);
});

test('form: phong cách, trần credit, nhạc được làm sạch; loại phim khác không có các mục này', () => {
  const f = make('pr', { creative: { style: 'la', cap: '5', music: 'zzz', links: ' https://figma.com/design/a \r\n', aiLabel: 1 } });
  assert.deepEqual([f.creative.style, f.creative.cap, f.creative.music, f.creative.links], ['ai', 20, 'oneai', 'https://figma.com/design/a']);
  assert.equal(films.create({ title: 'HDSD x', tw: 'A', creative: { cap: 10 } }).creative ?? null, null);
});

test('quy định quảng cáo quét cả chữ trong khung điện thoại; PR chặn, Sự kiện chỉ nhắc', () => {
  const sb = board();
  sb.scenes[0].shots[1].layers = [{ type: 'phone', children: [{ type: 'chat', messages: [{ from: 'me', text: 'Phần mềm tốt nhất' }] }] }, { type: 'list', items: [{ title: 'Số 1 Việt Nam', text: 'ok' }] }];
  assert.ok(ad.scanLines(ad.storyboardTexts(sb)).length >= 2);
  for (const [kind, blocked] of [['pr', true], ['su-kien', false]]) {
    const f = make(kind);
    lib.writeJSON(lib.P(f.slug).storyboard, sb);
    lib.writeJSON(lib.P(f.slug).script, { lines: [{ id: 'c1', text: 'Câu thường.' }] });
    if (blocked) assert.throws(() => gate.assertClean(f.slug)); else gate.assertClean(f.slug);
  }
});

test('hai chốt duyệt đi đúng thứ tự; lập lại bảng thì duyệt lại từ đầu', () => {
  const f = make();
  assert.equal(director.gate(f.slug), null);
  S.save(f.slug, board());
  assert.equal(director.gate(f.slug), 'storyboard');
  assert.throws(() => director.approve(f.slug, 'images'), /chưa tới lượt/);
  director.approve(f.slug, 'storyboard');
  assert.equal(director.gate(f.slug), 'images');
  director.approve(f.slug, 'images');
  assert.equal(director.gate(f.slug), null);
  assert.throws(() => director.approve(f.slug));
  director.reset(f.slug);
  assert.equal(director.gate(f.slug), 'storyboard');
});

test('lời đọc: "say" trong cảnh chuyển sang script.json; sửa "say" thay câu cũ, xoá trắng thành cảnh không lời', () => {
  const f = make(), sb = board();
  lib.writeJSON(lib.P(f.slug).storyboard, sb);
  director.absorb(f.slug, { source: 'tw' });
  const lines = () => lib.readJSON(lib.P(f.slug).script).lines.map((l) => [l.id, l.text]);
  assert.deepEqual(lines(), [['c1', board().scenes[0].say]]);
  const now = S.load(f.slug);
  assert.equal(now.scenes[0].say, undefined);
  now.scenes[1].say = 'Thêm lời.'; now.scenes[0].say = '';
  lib.writeJSON(lib.P(f.slug).storyboard, now);
  director.absorb(f.slug);
  assert.deepEqual(lines(), [['c2', 'Thêm lời.']]);
  assert.ok(S.load(f.slug).scenes[0].seconds >= 2);
});

test('giây của ảnh xem nhanh: mã cảnh quay, mã kèm giây, giây phim', () => {
  const tl = { shots: [{ id: 'c1a', scene: 'c1', start: 0, end: 4 }, { id: 'c1b', scene: 'c1', start: 4, end: 6 }] };
  assert.deepEqual([director.stillTime(tl, 'c1b@1'), director.stillTime(tl, 'c1b@99'), director.stillTime(tl, '2.5'), director.stillTime(tl, 'c1')], [5, 5.96, 2.5, 2.88]);
  assert.throws(() => director.stillTime(tl, 'zz'), /Không hiểu/);
});

test('nhân vật chuẩn tạo từ ảnh TW ("from"): cần ảnh thật, đổi ảnh thì tạo lại', () => {
  const b = board(); b.refs[0].from = 'tl2';
  const img = (stamp) => new Map([['tl2', { id: 'tl2', kind: 'image', stamp }]]);
  assert.deepEqual(S.validate(b, { materials: img('1'), scriptIds: new Set(['c1']), att: () => false }).errors, []);
  assert.match(S.validate(b, { materials: new Map(), scriptIds: new Set(['c1']), att: () => false }).errors.join(), /"from" phải là một tư liệu ảnh/);
  assert.notEqual(gen.keys(b, img('1')).refKey.get('lan'), gen.keys(b, img('2')).refKey.get('lan'));
  assert.match(gen.refPrompt(b, b.refs[0]), /same character or object as in the reference image/);
});

test('phim phải sống: đo tỷ lệ video, nhắc khi còn nhiều ảnh tĩnh, đồ hoạ; làm mờ video nền; tiếng cảnh chỉ dặn khi bật', async () => {
  const share = (list) => S.liveShare(list.map(([kind, d, type]) => ({ kind, start: 0, end: d, media: type ? { type } : null })));
  assert.equal(share([['ai-video', 6, 'image'], ['do-hoa', 2], ['tu-lieu', 2, 'video']]), 0.8);
  assert.equal(S.liveShare([]), 0);
  const f = make('pr', { creative: { style: 'nguoi-that', cap: 100 } }), sb = board();
  S.save(f.slug, sb);
  lib.writeJSON(lib.P(f.slug).script, { lines: [{ id: 'c1', text: 'Mỗi ngày, kế toán phải xử lý hàng trăm chứng từ.' }] });
  const c = await director.check(f.slug);
  assert.ok(c.live < c.needLive && c.warnings.some((w) => /là video chuyển động/.test(w)), c.warnings.join('\n'));
  const x = S.allShots(sb)[0];
  assert.ok(!/ambient sound/.test(gen.videoPrompt(sb, x)) && /ambient sound/.test(gen.videoPrompt(sb, { ...x, sound: 0.2 })));
  assert.match(S.validate({ ...sb, scenes: [{ ...sb.scenes[1], shots: [{ ...sb.scenes[1].shots[0], blur: 99 }] }] }).errors.join(), /blur/);
});

test('sinh ảnh, video: lỗi mạng tự thử lại một lần; bị từ chối nội dung thì không; hết phiên thì dừng hẳn', async () => {
  const run = async (errors) => {
    const calls = {}, bad = [];
    await gen.pool(Object.keys(errors), async (id) => { calls[id] = (calls[id] ?? 0) + 1; const e = errors[id][calls[id] - 1]; if (e) throw Object.assign(new Error(e), { code: e }); }, { onError: (id) => bad.push(id), retryMs: 1 });
    return { calls, bad };
  };
  assert.deepEqual(await run({ a: ['oneai-error'], b: ['oneai-safety'], c: ['oneai-error', 'oneai-error'], d: [] }), { calls: { a: 2, b: 1, c: 2, d: 1 }, bad: ['b', 'c'] });
  await assert.rejects(run({ a: ['oneai-login'] }), /oneai-login/);
});

test('video AI dài hơn cảnh: phát từ "from", không vượt quá cuối video; không có "from" thì từ đầu', () => {
  const start = (from) => {
    const sb = board();
    if (from !== undefined) sb.scenes[0].shots[0].from = from;
    const { tl } = S.layout(sb, { voiceOf: { c1: { file: 'final/c1.wav', duration: 5 } }, textOf: { c1: sb.scenes[0].say }, outro: 2, assetOf: (x) => (x.id === 'c1a' ? { video: { src: 'gen/a.mp4', duration: 10 } } : {}) });
    return { from: tl.shots[0].media.from, max: 10 - (tl.shots[0].end - tl.shots[0].start) };
  };
  assert.equal(start().from, 0);
  assert.equal(start(1.5).from, 1.5);
  const end = start(99);
  assert.ok(Math.abs(end.from - end.max) < 0.01, `${end.from} / ${end.max}`);
});

test('giao diện phần mềm phải là hình thật: khung thiết bị chỉ chiếu tư liệu, không vẽ thêm bên trong', () => {
  const mat = new Map([['tl1', { id: 'tl1', kind: 'image', width: 780, height: 1688 }]]);
  const errs = (shot) => { const b = board(); Object.assign(b.scenes[0].shots[1], shot); return S.validate(b, { materials: mat, scriptIds: new Set(['c1']), att: () => false }).errors; };
  const ui = { type: 'image', src: 'tl1', x: 0, y: 0, w: 390, h: 844 };
  const phone = (...children) => ({ layers: [{ type: 'phone', children }] });
  assert.deepEqual(errs(phone(ui, { type: 'cursor', path: [] }, { type: 'focus', x: 1, y: 1, w: 9, h: 9 }, { type: 'rect', stroke: '#fff' }, { type: 'text', text: 'ha•••@congty.vn', mask: true })), []);
  assert.match(errs(phone({ type: 'text', text: 'Hộp thư' })).join(), /không vẽ thêm vào giao diện[\s\S]*chưa chiếu giao diện thật/);
  assert.match(errs(phone(ui, { type: 'chat', messages: [{ text: 'a' }] })).join(), /"chat" không được đặt trong khung/);
  assert.match(errs(phone({ ...ui, src: 'anh:c1a' })).join(), /không phải giao diện thật/);
  assert.match(errs(phone({ ...ui, w: 60, h: 60 })).join(), /chưa chiếu giao diện thật/);
  assert.match(errs({ kind: 'man-hinh', layers: undefined }).join(), /phải có giao diện thật/);
  assert.deepEqual(errs({ kind: 'man-hinh', layers: undefined, screens: ['tl1'] }), []);
  assert.match(errs({ screens: ['anh:c1a', 'tl9'] }).join(), /không nhận "anh:c1a"[\s\S]*không có tư liệu "tl9"/);
  assert.match(errs({ layers: [{ type: 'callout', text: 'Bấm vào đây' }, { type: 'focus' }] }).join(), /"to" là điểm[\s\S]*cần "w", "h"/);
});

test('phong cách: AI chọn thì theo style.id trong bảng, bỏ kiểu của ba phim gần nhất; TW chọn thì giữ', async () => {
  const kinds = await import('../tools/kinds.mjs');
  assert.ok(kinds.KINDS.pr.styles === kinds.KINDS['su-kien'].styles && kinds.STYLES.length >= 10);
  for (const x of kinds.STYLES.slice(1)) assert.ok(x.look && x.how && x.live <= 0.7, x.id);
  assert.equal(kinds.styleUsed({ kind: 'pr', creative: { style: 'ai' } }, { style: { id: 'cat-dan' } }).id, 'cat-dan');
  assert.equal(kinds.styleUsed({ kind: 'pr', creative: { style: 'ai' } }, null).id, 'ai');
  assert.equal(kinds.styleUsed({ kind: 'pr', creative: { style: '3d' } }, { style: { id: 'cat-dan' } }).id, '3d');
  const ids = director.stylesFor([{ style: '3d' }, { style: '3d' }, { style: undefined }, { style: 'mo-hinh' }, { style: 'dien-anh' }]).map((x) => x.id);
  assert.ok(!ids.includes('ai') && !ids.includes('3d') && !ids.includes('mo-hinh') && ids.includes('dien-anh'));
  const f = make('pr'), sb = board();
  S.save(f.slug, sb);
  assert.ok((await director.check(f.slug)).warnings.some((w) => /"style.id" trống/.test(w)));
  sb.style.id = 'san-pham'; S.save(f.slug, sb);
  const c = await director.check(f.slug);
  assert.ok(c.needLive === 0.2 && !c.warnings.some((w) => /"style.id"/.test(w)));
  assert.equal((await director.info(f.slug)).styleName, 'Ra mắt sản phẩm');
});

test('file zip tư liệu: lấy ảnh, video, tài liệu; bỏ file lạ; tên trong zip không ghi được ra ngoài thư mục', async () => {
  const { zipSync } = await import('fflate');
  const { unzip } = await import('../tools/unzip.mjs');
  const dir = path.join(tmp, 'zip'); fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(dir, 'giao dien.zip'), out = path.join(dir, 'ra'), big = new Uint8Array(200000).fill(7);
  fs.writeFileSync(zip, zipSync({ 'Màn hình/Soạn thư.png': big, '../../thoat.png': [new Uint8Array([1, 2]), { level: 0 }], 'chay.exe': new Uint8Array([1]), '__MACOSX/._a.png': new Uint8Array([1]), 'kich-ban.docx': new Uint8Array([3]) }));
  const got = await unzip(zip, out, { accept: (n) => /\.(png|docx)$/i.test(n) });
  assert.deepEqual(got.map((x) => x.name), ['Màn hình/Soạn thư.png', 'kich-ban.docx']);
  assert.ok(got.every((x) => path.dirname(x.file) === out) && fs.statSync(got[0].file).size === 200000 && !fs.existsSync(path.join(tmp, 'thoat.png')));
  await assert.rejects(unzip(zip, path.join(dir, 'ra2'), { accept: () => true, maxBytes: 1000 }), /giải ra quá/);
  fs.writeFileSync(path.join(dir, 'hong.zip'), 'abc');
  await assert.rejects(unzip(path.join(dir, 'hong.zip'), out, { accept: () => true }), /hỏng/);
});
