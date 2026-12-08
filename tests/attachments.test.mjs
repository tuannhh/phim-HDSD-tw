// File đính kèm khi góp ý (tools/attachments.mjs), thay bản quay (steps/swap.mjs: dời mốc giây nguồn) và kiểm tra ảnh trong thẻ chữ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-dinh-kem-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
let films, attach, swap, timeline;
before(async () => {
  films = await import('../tools/films.mjs');
  attach = await import('../tools/attachments.mjs');
  swap = await import('../tools/steps/swap.mjs');
  timeline = await import('../tools/steps/timeline.mjs');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const twoParts = { path: 'x/screen-ghep.mp4', duration: 30, parts: [{ name: 'buoc1.mp4', start: 0, end: 10 }, { name: 'buoc2.mp4', start: 10, end: 30 }] };

test('chỉ nhận ảnh/video, tên file không chứa đường dẫn', () => {
  assert.equal(attach.cleanName('C:\\x\\mascot.PNG'), 'mascot.PNG');
  assert.throws(() => attach.cleanName('tai-lieu.docx'), /ảnh|video/);
  assert.throws(() => attach.cleanName('..'), (e) => e.status === 400);
});

test('gửi góp ý: file nháp chuyển sang thư mục lần gửi; bản quay thay thế mang tên file cũ', () => {
  const f = films.create({ product: 'AMIS Lịch', title: 'Đính kèm 1' });
  fs.writeFileSync(attach.draftPath(f.slug, 'mascot.png'), 'png');
  fs.writeFileSync(attach.draftPath(f.slug, 'quay-lai.mp4'), 'mp4');
  const film = { ...f, video: twoParts };
  assert.throws(() => attach.take(f.slug, [{ name: 'quay-lai.mp4', replace: 'khong-co.mp4' }], film), /không có file quay/);
  assert.throws(() => attach.take(f.slug, [{ name: 'mascot.png', replace: 'buoc2.mp4' }], film), /không phải video/);
  const out = attach.take(f.slug, [{ name: 'mascot.png' }, { name: 'quay-lai.mp4', replace: 'buoc2.mp4' }], film);
  assert.equal(attach.listDraft(f.slug).length, 0);
  const img = out.find((x) => x.kind === 'image');
  assert.match(img.rel, /^att\/\d{8}-\d{6}\/mascot\.png$/);
  assert.equal(attach.resolveRel(f.slug, img.rel), img.abs);
  const vid = out.find((x) => x.kind === 'video');
  assert.equal(path.basename(vid.abs), 'buoc2.mp4');
  assert.equal(attach.resolveRel(f.slug, 'att/../film.json'), null);
});

test('thay đoạn giữa: mốc sau đoạn thay dời theo độ dài mới, câu dùng đoạn thay được liệt kê', () => {
  const before = [{ name: 'a.mp4', start: 0, end: 10 }, { name: 'b.mp4', start: 10, end: 20 }, { name: 'c.mp4', start: 20, end: 30 }];
  const afterP = [{ name: 'a.mp4', start: 0, end: 10 }, { name: 'b.mp4', start: 10, end: 25 }, { name: 'c.mp4', start: 25, end: 35 }];
  const m = swap.mapper(before, afterP, new Set(['b.mp4']));
  assert.equal(m(5), 5);
  assert.equal(m(22), 27);
  assert.equal(m(9999), 10004);
  const inB = (t) => t >= 10 && t <= 20;
  const sb = {
    lines: [
      { id: 's1', segs: [[1, 4]], cam: [{ src: 2, at: [1, 1, 1] }] },
      { id: 's2', segs: [[12, 18]], hl: [{ box: [0, 0, 1, 1], src: [13, 15] }] },
      { id: 's3', segs: [[21, 29]], hold: undefined },
      { id: 's4', hold: 28 },
    ],
    blur: [{ box: [0, 0, 1, 1], t: [0, 9999] }],
    sfx_src: [{ src: 26, name: 'click' }],
    typing_src: [[22, 24]],
  };
  const touched = swap.shiftStoryboard(sb, m, inB);
  assert.deepEqual(touched, ['s2']);
  assert.deepEqual(sb.lines[0].segs, [[1, 4]]);
  assert.deepEqual(sb.lines[2].segs, [[26, 34]]);
  assert.equal(sb.lines[3].hold, 33);
  assert.deepEqual(sb.blur[0].t, [0, 10004]);
  assert.equal(sb.sfx_src[0].src, 31);
  assert.deepEqual(sb.typing_src, [[27, 29]]);
});

test('thẻ chữ: ảnh phải là file đính kèm có thật; picture bắt buộc có ảnh', () => {
  const sb = { app: [0, 0, 100, 100], lines: [{ id: 's1', hold: 0, card: 'm' }], cards: { m: { type: 'callout', title: 'X', image: 'att/20261208-101010/mascot.png' }, p: { type: 'picture' } } };
  const src = { width: 100, height: 100, duration: 10 };
  const errs = timeline.validate(sb, { voiceIds: new Set(['s1']), src, att: () => false });
  assert.ok(errs.some((e) => /cards\.m: "image"/.test(e)));
  assert.ok(errs.some((e) => /cards\.p: thẻ picture cần "image"/.test(e)));
  assert.equal(timeline.validate({ ...sb, cards: { m: sb.cards.m } }, { voiceIds: new Set(['s1']), src, att: () => true }).length, 0);
});

test('đổi nguồn quay trên form thì bỏ các bản quay thay thế cũ', () => {
  const f = films.create({ product: 'AMIS Lịch', title: 'Đính kèm 2', sourcePath: path.join(tmp, 'a') });
  const lib = { P: (s) => path.join(tmp, 'projects', s, 'film.json') };
  fs.writeFileSync(lib.P(f.slug), JSON.stringify({ ...films.get(f.slug), replace: { 'b.mp4': 'x' } }));
  assert.equal(films.update(f.slug, { sourcePath: path.join(tmp, 'b') }).replace, undefined);
});
