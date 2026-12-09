// Lịch sử góp ý cho AI (1.2.7): tách gop-y.md thành từng lần, kết quả theo từng ý AI ghi, gắn với bản dựng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-fb-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const fb = await import('../tools/feedback.mjs');
const { P } = await import('../tools/lib.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const MD = `
## Góp ý 14:08:10 9/12/2026

- 0:19: Sửa text thành "2 cách tìm kiếm"
- 1:24: Avatar AVA như trên thanh công cụ

Đính kèm: mascot.png, ava.png

> AI: Em đã sửa xong 2 góp ý.
>
> **Đã sửa:** đổi chữ ở \`0:19\`.

## Góp ý 14:56:36 9/12/2026

Di chuyển Cách 1 và Bước 1 xuống dưới
tách 2 dòng

> AI: Đã chuyển nhãn xuống dưới.

## Góp ý 15:30:00 9/12/2026

Làm lại màu viền
`;

function film(slug, md) {
  const p = P(slug);
  fs.mkdirSync(p.dir, { recursive: true });
  fs.writeFileSync(p.notes, md);
  return p;
}

test('tách từng lần góp ý: giờ, nội dung, đính kèm, câu trả lời của AI (nhiều dòng, bỏ dấu >)', () => {
  const e = fb.parse(MD);
  assert.equal(e.length, 3);
  assert.equal(e[0].stamp, '14:08:10 9/12/2026');
  assert.equal(e[0].note, '- 0:19: Sửa text thành "2 cách tìm kiếm"\n- 1:24: Avatar AVA như trên thanh công cụ');
  assert.deepEqual(e[0].attachments, ['mascot.png', 'ava.png']);
  assert.equal(e[0].ai, 'Em đã sửa xong 2 góp ý.\n\n**Đã sửa:** đổi chữ ở `0:19`.');
  assert.equal(e[1].note, 'Di chuyển Cách 1 và Bước 1 xuống dưới\ntách 2 dòng');
  assert.equal(e[2].ai, null);
  assert.equal(new Date(e[1].at).getHours(), 14);
  assert.equal(fb.parse('').length, 0);
});

test('kết quả theo từng ý: AI ghi file, ứng dụng kiểm rồi lưu theo giờ góp ý, file tạm bị xoá', () => {
  const p = film('phim-a', MD);
  fs.writeFileSync(path.join(p.dir, fb.RESULT_FILE), JSON.stringify({
    items: [{ ask: 'Chuyển Cách 1/Bước 1 xuống dưới', done: 'Nhãn nằm góc dưới trái, 2 dòng.', status: 'done' },
      { ask: 'Màu viền', done: 'Chưa đổi được màu viền thẻ.', status: 'not' }, { ask: '', done: 'bỏ' }],
    confirm: 'Có thêm số thứ tự không?',
  }));
  const r = fb.takeResult('phim-a', '14:56:36 9/12/2026');
  assert.equal(r.items.length, 2);
  assert.ok(!fs.existsSync(path.join(p.dir, fb.RESULT_FILE)));
  const h = fb.history('phim-a');
  assert.equal(h[1].stamp, '14:56:36 9/12/2026');
  assert.equal(h[1].items[1].status, 'not');
  assert.equal(h[1].state, 'partial');
  assert.equal(h[1].confirm, 'Có thêm số thứ tự không?');
  assert.equal(h[2].items, null); // lần cũ: chỉ có câu trả lời nguyên văn
  assert.equal(h[2].state, 'done');
});

test('file kết quả hỏng hoặc sai dạng → bỏ qua, không làm hỏng lịch sử', () => {
  const p = film('phim-b', MD);
  fs.writeFileSync(path.join(p.dir, fb.RESULT_FILE), '{ hỏng');
  assert.equal(fb.takeResult('phim-b', '14:56:36 9/12/2026'), null);
  assert.equal(fb.cleanResult({ items: 'x' }), null);
  assert.equal(fb.cleanResult({ items: [{ ask: 'a', done: 'b', status: 'lạ' }] }).items[0].status, 'done');
  assert.equal(fb.history('phim-b').length, 3);
});

test('trạng thái: lần cuối chưa có trả lời là "đang sửa" khi phim đang chạy, ngược lại "chưa xong"; gắn đúng bản dựng', () => {
  film('phim-c', MD);
  assert.equal(fb.history('phim-c', { running: true })[0].state, 'running');
  assert.equal(fb.history('phim-c')[0].state, 'failed');
  const versions = [
    { id: 'v3', n: 3, at: new Date(2026, 11, 9, 15, 4).toISOString(), action: 'fix', note: 'Di chuyển Cách 1 và Bước 1 xuống dưới\ntách 2 dòng', current: true },
    { id: 'v2', n: 2, at: new Date(2026, 11, 9, 14, 10).toISOString(), action: 'fix', note: '- 0:19: Sửa text thành "2 cách tìm kiếm"\n- 1:24: Avatar AVA như trên thanh công cụ' },
    { id: 'v1', n: 1, at: new Date(2026, 11, 8, 17, 0).toISOString(), action: 'make', note: '' },
  ];
  const h = fb.history('phim-c', { versions });
  assert.deepEqual(h.map((x) => x.version?.n ?? null), [null, 3, 2]);
  assert.equal(h[1].version.current, true);
});
