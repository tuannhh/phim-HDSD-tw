// Kịch bản Excel: đọc tên sheet, chỉ đọc sheet đã chọn, báo sai tên sheet trước khi gọi AI, API lấy danh sách sheet.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-xlsx-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const x = await import('../tools/xlsx.mjs');
const script = await import('../tools/steps/script.mjs');
const ingest = await import('../tools/steps/ingest.mjs');
const films = await import('../tools/films.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** file .xlsx tối giản; sheets: [{ name, file, text, state? }] theo thứ tự hiện trong Excel */
function book(sheets) {
  const files = {
    'xl/workbook.xml': strToU8(`<workbook xmlns:r="r"><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="ws" Target="worksheets/${s.file}"/>`).join('')}</Relationships>`),
  };
  for (const s of sheets) files[`xl/worksheets/${s.file}`] = strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${s.text}</t></is></c></row></sheetData></worksheet>`);
  return zipSync(files);
}

// TW kéo sheet "Kịch bản" lên đầu: thứ tự sheet khác số file sheetN.xml
const reordered = book([
  { name: 'Kịch bản', file: 'sheet2.xml', text: 'Lời đọc chính' },
  { name: 'Ghi chú &amp; nháp', file: 'sheet1.xml', text: 'Ghi chú nội bộ' },
  { name: 'Cũ', file: 'sheet3.xml', text: 'Bản cũ', state: 'hidden' },
]);

test('tên sheet theo đúng thứ tự trong Excel, ghép đúng nội dung từng sheet', () => {
  assert.deepEqual(x.sheetNames(reordered), [{ name: 'Kịch bản', hidden: false }, { name: 'Ghi chú & nháp', hidden: false }, { name: 'Cũ', hidden: true }]);
  const all = x.xlsxText(reordered);
  assert.match(all, /## Sheet: Kịch bản\nLời đọc chính/);
  assert.match(all, /## Sheet: Ghi chú & nháp\nGhi chú nội bộ/);
});

test('chỉ đọc sheet đã chọn (không phân biệt hoa/thường, dấu tổ hợp)', () => {
  const only = x.xlsxText(reordered, { only: 'KỊCH BẢN'.normalize('NFD') });
  assert.equal(only, '## Sheet: Kịch bản\nLời đọc chính');
  assert.equal(x.xlsxText(reordered, { only: ['Kịch bản', 'cũ'] }).split('## Sheet').length, 3);
  assert.throws(() => x.sheetNames(zipSync({ 'a.txt': strToU8('x') })), /Excel/);
});

test('resolveSheets: bỏ trống = mọi sheet; sai tên báo lỗi kèm sheet thật; file không chứa sheet đã chọn thì bỏ qua', () => {
  const dir = path.join(tmp, 'kb');
  fs.mkdirSync(dir, { recursive: true });
  const a = path.join(dir, 'a.xlsx');
  const b = path.join(dir, 'b.xlsx');
  fs.writeFileSync(a, reordered);
  fs.writeFileSync(b, book([{ name: 'Sheet1', file: 'sheet1.xml', text: 'khác' }]));
  const doc = path.join(dir, 'c.txt');
  fs.writeFileSync(doc, 'lời');
  assert.equal(script.resolveSheets([a, b, doc], '').size, 0);
  const m = script.resolveSheets([a, b, doc], 'kịch bản');
  assert.deepEqual(m.get(a), ['Kịch bản']);
  assert.deepEqual(m.get(b), []);
  assert.equal(m.has(doc), false);
  assert.throws(() => script.resolveSheets([a, b], 'Kịch bản; Lời thoại'), (e) => e.status === 400 && /"Lời thoại"/.test(e.message) && /a\.xlsx: Kịch bản, Ghi chú & nháp, Cũ/.test(e.message));
  assert.equal(script.resolveSheets([doc], 'Lời thoại').size, 0); // không có file Excel: tên sheet không dùng tới
});

test('API lấy danh sách sheet theo đường dẫn kịch bản + tên file, và trong thư mục nguồn quay', async () => {
  const dir = path.join(tmp, 'kb');
  const r = await ingest.listSheets({ scriptPath: dir, scriptFile: 'A' });
  assert.deepEqual(r, [{ name: 'a.xlsx', sheets: x.sheetNames(reordered) }]);
  const all = await ingest.listSheets({ sourcePath: dir });
  assert.deepEqual(all.map((f) => f.name), ['a.xlsx', 'b.xlsx']);
  await assert.rejects(ingest.listSheets({ scriptPath: dir, scriptFile: 'khong-co' }), (e) => e.status === 400);
});

test('form phim: lưu tên sheet, kiểm tra giới hạn của Excel', () => {
  const f = films.create({ product: 'AMIS', title: 'Phim sheet', scriptSheet: ' Kịch bản ; Sheet1;Kịch bản ' });
  assert.equal(films.get(f.slug).scriptSheet, 'Kịch bản; Sheet1');
  assert.throws(() => films.create({ product: 'AMIS', title: 'x', scriptSheet: 'a'.repeat(32) }), /31 ký tự/);
});
