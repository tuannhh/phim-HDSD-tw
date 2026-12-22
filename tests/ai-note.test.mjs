// Beta 22/12 — yêu cầu/góp ý cho AI ngay khi tạo phim (film.aiNote): lưu form, đưa vào lời dặn AI, hiện ở lịch sử góp ý.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-ainote-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const films = await import('../tools/films.mjs');
const feedback = await import('../tools/feedback.mjs');
const { P } = await import('../tools/lib.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('lưu yêu cầu cho AI khi tạo phim, sửa được, cắt ở 20 000 ký tự', () => {
  const f = films.create({ product: 'AMIS', title: 'Phim có yêu cầu', aiNote: '  - Câu ngắn\r\n- Phim 2 phút  ' });
  assert.equal(f.aiNote, '- Câu ngắn\n- Phim 2 phút');
  films.update(f.slug, { aiNote: 'x'.repeat(30000) });
  assert.equal(films.get(f.slug).aiNote.length, 20000);
  assert.equal(films.create({ product: 'AMIS', title: 'Phim không yêu cầu' }).aiNote ?? '', '');
});

test('lời dặn AI: có yêu cầu thì thêm đoạn ưu tiên, không có thì bỏ trống', () => {
  assert.equal(feedback.aiNotePrompt({}), '');
  assert.equal(feedback.aiNotePrompt({ aiNote: '   ' }), '');
  const s = feedback.aiNotePrompt({ aiNote: '- Bước 3 phóng to' });
  assert.match(s, /Yêu cầu riêng của TW cho phim này/);
  assert.match(s, /ƯU TIÊN/);
  assert.match(s, /- Bước 3 phóng to/);
});

test('lịch sử góp ý: yêu cầu khi tạo phim là lần cũ nhất, các lần góp ý sau xếp trên', () => {
  const f = films.create({ product: 'AMIS', title: 'Phim lịch sử', aiNote: 'Giọng thân thiện' });
  let h = feedback.history(f.slug);
  assert.equal(h.length, 1);
  assert.equal(h[0].state, 'initial');
  assert.equal(h[0].note, 'Giọng thân thiện');
  fs.writeFileSync(P(f.slug).notes, '\n## Góp ý 10:00:00 22/12/2026\n\nĐổi màu thẻ\n\n> AI: Đã đổi màu thẻ.\n');
  h = feedback.history(f.slug);
  assert.equal(h.length, 2);
  assert.equal(h[0].note.trim(), 'Đổi màu thẻ');
  assert.equal(h[1].state, 'initial');
});
