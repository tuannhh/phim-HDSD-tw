// Cách đọc tiếng Việt theo quy tắc TW (tools/tts/lexicon-tw.json + cách đọc riêng của phim).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../tools/tts/normalize.mjs';
import { lexiconOf } from '../tools/steps/script.mjs';

const say = (t, pronounce = {}) => normalize(t, { engine: 'vieneu', lexicon: lexiconOf({ pronounce }) }).say;

test('tên sản phẩm và thuật ngữ tiếng Anh', () => {
  assert.equal(say('Kết nối Zimbra với AMIS Lịch'), 'Kết nối Dim bra với A mít Lịch');
  assert.equal(say('Bật 2FA bằng Google Authenticator'), 'Bật hai ép ây bằng Gu gồ Ô then ti cây tơ');
});
test('viết tắt nghiệp vụ', () => {
  assert.equal(say('Nhập SĐT và MST rồi bấm OK'), 'Nhập số điện thoại và mã số thuế rồi bấm Ô kê');
});
test('anh/chị, ngày giờ', () => {
  assert.equal(say('Chào anh/chị, ngày 12/03/2025 lúc 14:30'), 'Chào anh chị, ngày mười hai tháng ba năm hai không hai lăm lúc mười bốn giờ ba mươi phút');
});
test('cách đọc riêng của phim được ưu tiên', () => {
  assert.equal(say('Mở Bitrix', { Bitrix: 'Bít rích' }), 'Mở Bít rích');
});

test('MISA đọc là mi xa, cả trong câu mẫu Nghe thử', async () => {
  assert.equal(say('phần mềm MISA'), 'phần mềm mi xa');
  const { sampleSay } = await import('../tools/voices.mjs');
  assert.match(sampleSay(), /phần mềm mi xa\.$/);
});
