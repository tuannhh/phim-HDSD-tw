// Nguồn hình cho phim Sự kiện, PR: câu trả lời của OneAI, link Figma, ảnh và link nhúng trong file Excel kịch bản.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-test-'));
process.env.PHIM_DATA_DIR = path.join(tmp, 'data');
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let media, figma, xlsx, materials, server;
before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const out = (j, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (u.pathname === '/anh.png') { res.writeHead(200); return res.end(PNG); }
    if (req.headers['x-figma-token'] !== 'figd_token_thu_nghiem_123') return out({ err: 'no' }, 403);
    if (u.pathname === '/v1/me') return out({ handle: 'TW' });
    const box = (x, y) => ({ absoluteBoundingBox: { x, y, width: 390, height: 844 } });
    if (u.pathname.endsWith('/nodes')) return out({ nodes: { '1:2': { document: { type: 'SECTION', children: [{ id: '1:5', type: 'FRAME', name: 'Hai', ...box(500, 0) }, { id: '1:4', type: 'FRAME', name: 'Một', ...box(0, 10) }, { id: '1:9', type: 'TEXT' }] } } } });
    if (u.pathname.startsWith('/v1/images/')) return out({ images: Object.fromEntries(u.searchParams.get('ids').split(',').map((id) => [id, `http://127.0.0.1:${server.address().port}/anh.png`])) });
    return out({}, 404);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  process.env.PHIM_FIGMA_BASE = `http://127.0.0.1:${server.address().port}`;
  media = await import('../tools/gen/oneai-media.mjs'); figma = await import('../tools/web/figma.mjs');
  xlsx = await import('../tools/xlsx.mjs'); materials = await import('../tools/creative/materials.mjs');
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('OneAI: đọc kết quả ảnh, video đang tạo, video bị từ chối', () => {
  const wrap = (a) => ({ Data: { Item2: [{ MessageId: 'q', AnswerMessages: [{ MessageId: 'a', ...a }] }] } });
  assert.deepEqual(media.readAnswer(wrap({ ObjectImages: [{ FileId: 'f1' }] }), 'image'), { fileId: 'f1' });
  assert.deepEqual(media.readAnswer(wrap({ ObjectVideos: [{ GenerationStatus: 1, OperationId: 'op' }] }), 'video'), { pending: { OperationId: 'op', MessageId: 'q', AnswerMessageId: 'a' } });
  assert.deepEqual(media.readAnswer(wrap({ ObjectVideos: [{ GenerationStatus: 2, FileId: 'v' }] }), 'video'), { fileId: 'v' });
  assert.equal(media.readAnswer(wrap({ ObjectVideos: [{ GenerationStatus: 3, ErrorMessage: 'safety' }] }), 'video').error, 'safety');
  assert.equal(media.readAnswer({}, 'image'), null);
});
test('OneAI: lỗi thô thành lời báo cho TW; số giây video làm tròn lên trong khoảng 3–10', () => {
  assert.deepEqual([[401, ''], [0, 'QuotaExceeded'], [0, 'blocked by safety'], [500, 'x']].map(([s, t]) => media.explain(s, t).code), ['oneai-login', 'oneai-quota', 'oneai-safety', 'oneai-error']);
  assert.deepEqual([1, 3, 3.2, 40].map(media.videoSeconds), [3, 3, 4, 10]);
  assert.equal(media.videoCost(3.2), 8);
});
test('Figma: nhận link design/file/proto, không nhận link khác', () => {
  assert.deepEqual(figma.parseLink('https://www.figma.com/design/AbCdEf123456/Ten?node-id=1-2&t=x'), { key: 'AbCdEf123456', node: '1:2' });
  assert.deepEqual(figma.parseLink('https://figma.com/file/AbCdEf123456/Ten'), { key: 'AbCdEf123456', node: null });
  for (const u of ['https://figma.com.evil.vn/file/AbCdEf123456', 'https://drive.google.com/x', 'abc']) assert.equal(figma.parseLink(u), null);
  assert.deepEqual(['https://figma.com/file/AbCdEf123456/a', 'https://drive.google.com/drive/folders/1234567890abc', 'https://vimeo.com/1'].map(materials.linkKind), ['figma', 'drive', 'khac']);
  assert.deepEqual(materials.linksIn('Xem (https://a.vn/x). Và https://a.vn/x, "https://b.vn/y?z=1"'), ['https://a.vn/x', 'https://b.vn/y?z=1']);
});
test('Figma: chưa có token thì báo cách làm; có token thì tải từng khung theo thứ tự trái sang phải; token không lộ ra ngoài', async () => {
  const link = 'https://www.figma.com/design/AbCdEf123456/T?node-id=1-2';
  await assert.rejects(() => figma.fetchFrames(link, path.join(tmp, 'f')), /Thiết lập › Kết nối/);
  await assert.rejects(() => figma.setToken('ngắn'), /không đúng dạng/);
  const s = await figma.setToken('figd_token_thu_nghiem_123');
  assert.deepEqual(s, { connected: true, account: 'TW' });
  const r = await figma.fetchFrames(link, path.join(tmp, 'f'));
  assert.deepEqual(r.map((x) => [x.name, x.node, x.width]), [['Một', '1:4', 390], ['Hai', '1:5', 390]]);
  assert.ok(r.every((x) => fs.readFileSync(x.file).equals(PNG)));
  assert.equal(figma.disconnect().connected, false);
});
test('Excel: lấy ảnh dán trong ô và link ẩn dưới chữ, chỉ ở sheet đã chọn', () => {
  const rel = (list) => strToU8(`<Relationships>${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}"/>`).join('')}</Relationships>`);
  const buf = zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/><sheet name="B" sheetId="2" r:id="rId2"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': rel([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'worksheet', 'worksheets/sheet2.xml']]),
    'xl/worksheets/sheet1.xml': strToU8('<worksheet/>'), 'xl/worksheets/sheet2.xml': strToU8('<worksheet/>'),
    'xl/worksheets/_rels/sheet1.xml.rels': rel([['rId1', 'drawing', '../drawings/drawing1.xml'], ['rId2', 'hyperlink', 'https://drive.google.com/a?x=1&amp;y=2']]),
    'xl/worksheets/_rels/sheet2.xml.rels': rel([['rId2', 'hyperlink', 'https://b.vn']]),
    'xl/drawings/drawing1.xml': strToU8('<xdr:wsDr><xdr:oneCellAnchor><xdr:from><xdr:col>27</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>4</xdr:row></xdr:from><xdr:pic><a:blip r:embed="rId9"/></xdr:pic></xdr:oneCellAnchor></xdr:wsDr>'),
    'xl/drawings/_rels/drawing1.xml.rels': rel([['rId9', 'image', '../media/image1.png']]), 'xl/media/image1.png': new Uint8Array(PNG),
  });
  const a = xlsx.xlsxImages(buf, { only: 'a' });
  assert.deepEqual(a.map((x) => [x.name, x.ext, x.data.length]), [['Ảnh ở ô AB5, sheet A', '.png', PNG.length]]);
  assert.equal(xlsx.xlsxImages(buf, { only: 'B' }).length, 0);
  assert.deepEqual(xlsx.xlsxLinks(buf, { only: 'A' }), ['https://drive.google.com/a?x=1&y=2']);
});

test('logo trong kho: nhận tên sản phẩm nhắc trong kịch bản, không bắt nhầm chữ thường', () => {
  const kho = ['Amis_mail', 'MISA AMIS', 'MISA AMIS Icon', 'AVA', 'Kho', 'CRM', 'Công việc', 'Chấm công'].map((name) => ({ name, file: `${name}.png` }));
  assert.deepEqual(materials.logosIn('Mở AMIS Mail trên ứng dụng MISA AMIS, có AVA, AMIS Chấm công; công việc trong kho.', kho).map((x) => x.name).sort(), ['AVA', 'Amis_mail', 'Chấm công', 'MISA AMIS', 'MISA AMIS Icon']);
});
