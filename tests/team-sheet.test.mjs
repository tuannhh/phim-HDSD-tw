// Beta 22/12 — Drive chung của đội TW + Google Sheet tổng hợp (tools/web/drive.mjs folderPath, tools/web/sheets.mjs).
// Chạy với máy chủ Google giả lập (PHIM_GOOGLE_BASE): thư mục "TW Film Agent/<TW>/<phim>", Sheet 3 tab, ghi đè theo mã phim,
// danh sách TW; hai máy cùng tạo một thư mục thì cùng dùng thư mục cũ nhất.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-sheet-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
process.env.PHIM_TEAM_SHEET = ''; // Sheet danh sách TW của quản lý: mặc định chưa cấu hình, test riêng bên dưới mới bật
let teamCsv = { code: 200, type: 'text/csv; charset=utf-8', body: '' };

// ───────── Google giả lập
const files = new Map(); // id → { id, name, mimeType, parents, createdTime, trashed }
const books = new Map(); // id → { sheets: [{ sheetId, title, index }], grid: { [title]: rows[][] } }
let seq = 0, clock = 0;
const newFile = (o) => { const id = `f${++seq}`; files.set(id, { id, trashed: false, createdTime: new Date(Date.UTC(2026, 0, 1, 0, 0, ++clock)).toISOString(), ...o }); if (o.mimeType?.endsWith('spreadsheet')) books.set(id, { sheets: [{ sheetId: 0, title: 'Sheet1', index: 0 }], grid: { Sheet1: [] } }); return id; };
const col = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
function parseRange(r) {
  const m = /^'?(.+?)'?!([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/.exec(r);
  return { tab: m[1], c0: col(m[2]) - 1, r0: m[3] ? +m[3] - 1 : 0, c1: col(m[4] ?? m[2]) - 1, r1: m[5] ? +m[5] - 1 : (m[4] || !m[3] ? Infinity : +m[3] - 1) };
}
const read = (b, r) => {
  const { tab, c0, r0, c1, r1 } = parseRange(r);
  const rows = (b.grid[tab] ?? []).slice(r0, r1 === Infinity ? undefined : r1 + 1).map((row) => (row ?? []).slice(c0, c1 + 1));
  while (rows.length && !rows[rows.length - 1].some((v) => v !== '' && v !== undefined)) rows.pop();
  return rows;
};
const write = (b, r, values) => {
  const { tab, c0, r0 } = parseRange(r);
  const g = (b.grid[tab] ??= []);
  // như Google (USER_ENTERED): dấu ' đầu ô = ép kiểu chữ, không lưu vào giá trị. Ghi lại ô nào được ép để test kiểm
  values.forEach((row, i) => { g[r0 + i] ??= []; row.forEach((v, k) => {
    const forced = typeof v === 'string' && v.startsWith("'");
    (b.text ??= new Set())[forced ? 'add' : 'delete'](`${tab}!${r0 + i},${c0 + k}`);
    g[r0 + i][c0 + k] = forced ? v.slice(1) : v;
  }); });
};
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  let body = '';
  for await (const c of req) body += c;
  const j = body && req.headers['content-type']?.includes('json') ? JSON.parse(body) : {};
  const send = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  const p = decodeURIComponent(u.pathname);
  let m;
  if (p === '/team.csv') { res.writeHead(teamCsv.code, { 'content-type': teamCsv.type }); return res.end(teamCsv.body); }
  if (p === '/drive/v3/files' && req.method === 'GET') {
    const q = u.searchParams.get('q');
    const name = /name='((?:\\'|[^'])*)'/.exec(q)[1].replace(/\\'/g, "'"), parent = /'([^']+)' in parents/.exec(q)[1], mime = /mimeType='([^']+)'/.exec(q)[1];
    const marked = /appProperties has \{ key='twFilmAgent' and value='1' \}/.test(q);
    return send({ files: [...files.values()].filter((f) => !f.trashed && f.name === name && f.mimeType === mime && f.parents.includes(parent) && (!marked || f.appProperties?.twFilmAgent === '1')).sort((a, b) => a.createdTime.localeCompare(b.createdTime)) });
  }
  if (p === '/drive/v3/files' && req.method === 'POST') return send({ id: newFile({ name: j.name, mimeType: j.mimeType, parents: j.parents, appProperties: j.appProperties }) });
  if ((m = /^\/drive\/v3\/files\/([\w]+)$/.exec(p))) {
    const f = files.get(m[1]);
    if (!f) return send({ error: { message: 'not found' } }, 404);
    if (req.method === 'PATCH') Object.assign(f, j);
    return send(f);
  }
  if ((m = /^\/sheets\/v4\/spreadsheets\/(\w+)(.*)$/.exec(p))) {
    const b = books.get(m[1]);
    const rest = m[2];
    if (!rest && req.method === 'GET') return send({ sheets: b.sheets.map((properties) => ({ properties })) });
    if (rest === ':batchUpdate') {
      for (const r of j.requests) {
        if (r.addSheet) { const t = r.addSheet.properties.title; b.sheets.push({ sheetId: b.sheets.length + 100, title: t, index: b.sheets.length }); b.grid[t] = []; }
        if (r.updateSheetProperties?.fields === 'title') { const s = b.sheets.find((x) => x.sheetId === r.updateSheetProperties.properties.sheetId); b.grid[r.updateSheetProperties.properties.title] = b.grid[s.title]; delete b.grid[s.title]; s.title = r.updateSheetProperties.properties.title; }
      }
      return send({});
    }
    if (rest === '/values:batchGet') return send({ valueRanges: u.searchParams.getAll('ranges').map((r) => ({ range: r, values: read(b, r) })) });
    if (rest === '/values:batchUpdate') { for (const d of j.data) write(b, d.range, d.values); return send({}); }
    if ((m = /^\/values\/(.+?):clear$/.exec(rest))) {
      const { tab, c0, r0, c1 } = parseRange(m[1]);
      (b.grid[tab] ?? []).forEach((row, i) => { if (i >= r0 && row) for (let k = c0; k <= c1; k++) row[k] = ''; });
      return send({});
    }
    if ((m = /^\/values\/(.+?)(:append)?$/.exec(rest))) {
      if (m[2]) {
        const { tab, c0 } = parseRange(m[1]);
        const g = (b.grid[tab] ??= []);
        let last = g.length; while (last > 0 && !(g[last - 1] ?? []).some((v) => v !== '' && v !== undefined)) last--;
        write(b, `'${tab}'!${String.fromCharCode(65 + c0)}${last + 1}`, j.values);
        return send({ updates: { updatedRange: `'${tab}'!A${last + 1}:L${last + j.values.length}` } });
      }
      if (req.method === 'PUT') { write(b, m[1], j.values); return send({}); }
      return send({ values: read(b, m[1]) });
    }
  }
  send({ error: { message: `chưa giả lập ${req.method} ${p}` } }, 404);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
process.env.PHIM_GOOGLE_BASE = `http://127.0.0.1:${server.address().port}`;
fs.mkdirSync(process.env.PHIM_CONFIG_DIR, { recursive: true });
fs.writeFileSync(path.join(process.env.PHIM_CONFIG_DIR, 'google.json'), JSON.stringify({ client: { id: 'gia.apps.googleusercontent.com', secret: 's' }, token: { access_token: 'a', refresh_token: 'r', expiry: Date.now() + 3600e3, scope: 'https://www.googleapis.com/auth/drive.file' }, account: 'tw-chung@test' }));

let drive, sheets;
before(async () => { drive = await import('../tools/web/drive.mjs'); sheets = await import('../tools/web/sheets.mjs'); });
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('thư mục chung theo đường dẫn: TW Film Agent/<TW>/<phim>, gọi lại không tạo trùng', async () => {
  const names = drive.filmFolderNames({ tw: 'Nguyễn / Văn A', title: 'Phim: thử?' });
  assert.deepEqual(names, ['TW Film Agent', 'Nguyễn Văn A', 'Phim thử']);
  assert.deepEqual(drive.filmFolderNames({ tw: '', title: 'X' })[1], 'Chưa ghi TW');
  const a = await drive.folderPath(names);
  const b = await drive.folderPath(names);
  assert.equal(a, b);
  assert.equal([...files.values()].filter((f) => f.mimeType.endsWith('folder')).length, 3);
});

test('hai máy cùng tạo một thư mục: dùng thư mục tạo sớm nhất, bỏ thư mục mình vừa tạo', async () => {
  const root = await drive.folderPath(['TW Film Agent']);
  let mine;
  const id = await drive.ensureFolder('Trần B', root, { create: async () => {
    newFile({ name: 'Trần B', mimeType: 'application/vnd.google-apps.folder', parents: [root], appProperties: drive.APP_MARK }); // máy khác tạo trước một chút
    mine = newFile({ name: 'Trần B', mimeType: 'application/vnd.google-apps.folder', parents: [root], appProperties: drive.APP_MARK });
    return mine;
  } });
  assert.notEqual(id, mine);
  assert.equal(files.get(mine).trashed, true);
});

test('thư mục trùng tên do người dùng tạo tay (không có dấu của ứng dụng): bỏ qua, ứng dụng tạo thư mục của mình', async () => {
  const root = await drive.folderPath(['TW Film Agent']);
  const manual = newFile({ name: 'Lê Tạo Tay', mimeType: 'application/vnd.google-apps.folder', parents: [root] }); // quyền drive.file không ghi được vào đây
  const id = await drive.folderPath(['TW Film Agent', 'Lê Tạo Tay']);
  assert.notEqual(id, manual);
  assert.equal(files.get(id).appProperties.twFilmAgent, '1');
  assert.equal(files.get(manual).trashed, false); // không đụng tới thư mục của người dùng
  assert.equal(await drive.folderPath(['TW Film Agent', 'Lê Tạo Tay']), id);
});

test('Sheet: thời lượng làm tròn đúng (không ra "2:60"), tab bị đổi tên báo câu dễ hiểu', () => {
  assert.equal(sheets.dur(179.6), "'3:00");
  assert.equal(sheets.dur(151), "'2:31");
  assert.equal(sheets.dur(0), '');
  assert.match(sheets.friendly(new Error("Unable to parse range: 'Phim'!A:L")).message, /đặt lại đúng tên tab/);
});

test('Sheet tổng hợp: tạo 3 tab + tiêu đề + công thức; đẩy lại cùng phim chỉ cập nhật dòng, tăng số lần đăng', async () => {
  const base = { uid: 'uid-1', title: 'Hướng dẫn A', kind: 'Hướng dẫn sử dụng', product: 'AMIS', tw: 'Nguyễn Văn A', duration: 151, link: 'https://drive/x', host: 'MAY-1', version: '1.3.0-rc.6' };
  const r1 = await sheets.upsertFilm(base);
  assert.equal(r1.row, 2);
  assert.equal(r1.times, 1);
  const book = books.get(r1.sheetId);
  assert.deepEqual(book.sheets.map((s) => s.title), ['Phim', 'Tổng hợp', 'Danh sách TW']);
  assert.deepEqual(book.grid.Phim[0], [...sheets.HEADERS, ...sheets.EXTRA_HEADERS]);
  assert.match(book.grid['Tổng hợp'][3][1], /COUNTIFS\('Phim'!E2:E,A4:A,'Phim'!F2:F,">="&TODAY\(\)\)/);
  assert.equal(files.get(r1.sheetId).name, sheets.SHEET_TITLE);
  const first = book.grid.Phim[1][5];
  const r2 = await sheets.upsertFilm({ ...base, title: 'Hướng dẫn A (sửa)', host: 'MAY-2' });
  assert.equal(r2.row, 2);
  assert.equal(r2.times, 2);
  assert.equal(book.grid.Phim.length, 2); // không thêm dòng mới
  assert.equal(book.grid.Phim[1][5], first); // giữ ngày đăng lần đầu
  assert.equal(book.grid.Phim[1][1], 'Hướng dẫn A (sửa)');
  assert.equal(book.grid.Phim[1][10], 'MAY-2');
  const r3 = await sheets.upsertFilm({ ...base, uid: 'uid-2', title: '=IMPORTXML("x")' });
  assert.equal(r3.row, 3);
  assert.equal(book.grid.Phim[2][1], '=IMPORTXML("x")');
  assert.ok(book.text.has('Phim!2,1')); // tên phim được ép kiểu chữ, không bị hiểu thành công thức
  assert.ok(book.text.has('Phim!2,10')); // tên máy cũng ép chữ ("MAY-1" không thành ngày 1/5)
  assert.ok(!book.text.has('Phim!2,5')); // ngày đăng vẫn là ngày giờ thật để công thức đếm được
  // Sheet đã có (máy khác tạo): dùng lại, không tạo Sheet thứ hai
  fs.rmSync(path.join(tmp, 'drive-folders.json'));
  assert.equal((await sheets.upsertFilm({ ...base, uid: 'uid-3' })).sheetId, r1.sheetId);
});

test('danh sách TW: đọc từ tab "Danh sách TW", thêm tên mới (không trùng hoa thường), nhớ trên máy', async () => {
  const t0 = await sheets.team();
  assert.deepEqual(t0.names, []);
  assert.match(t0.sheetLink, /docs\.google\.com\/spreadsheets\/d\//);
  await sheets.addMember('Nguyễn Văn A');
  await sheets.addMember('nguyễn  văn a');
  const t = await sheets.addMember('Trần B');
  assert.deepEqual(t.names, ['Nguyễn Văn A', 'Trần B']);
  assert.deepEqual(sheets.cachedTeam().names, ['Nguyễn Văn A', 'Trần B']);
});

test('Sheet danh sách TW của quản lý: đọc CSV, lấy cột "Tên nhân viên TW", viết hoa chữ đầu, bỏ trùng', () => {
  assert.equal(sheets.sheetIdOf('https://docs.google.com/spreadsheets/d/1AbC-dEf_0123456789xyzXYZ/edit?usp=sharing'), '1AbC-dEf_0123456789xyzXYZ');
  assert.equal(sheets.sheetIdOf('1AbC-dEf_0123456789xyzXYZ'), '1AbC-dEf_0123456789xyzXYZ');
  assert.equal(sheets.sheetIdOf('https://example.com/x'), null);
  assert.deepEqual(sheets.parseCsv('a,"b, c"\r\n"d ""e""",f\n'), [['a', 'b, c'], ['d "e"', 'f'], ['']]);
  assert.equal(sheets.properName('  lý thị  kim ngân '), 'Lý Thị Kim Ngân');
  const rows = sheets.parseCsv(',\nSTT,Tên nhân viên TW\n1,Đỗ Thị Mẫu\n2,Lý Thị Kim ngân\n3,\n4,đỗ thị mẫu\n');
  assert.deepEqual(sheets.namesFromRows(rows), ['Đỗ Thị Mẫu', 'Lý Thị Kim Ngân']);
  // không có dòng tiêu đề: lấy cột nhiều chữ nhất
  assert.deepEqual(sheets.namesFromRows([['1', 'Lê A'], ['2', 'Trần B']]), ['Lê A', 'Trần B']);
});

test('danh sách TW = Sheet của quản lý + tên TW tự gõ; chép vào tab "Danh sách TW"; tên bị xoá khỏi Sheet thì bỏ', async () => {
  process.env.PHIM_TEAM_SHEET = `${process.env.PHIM_GOOGLE_BASE}/team.csv`;
  teamCsv = { code: 200, type: 'text/csv; charset=utf-8', body: 'STT,Tên nhân viên TW\n1,Đỗ Thị Mẫu\n2,Trần B\n3,Vũ Văn Thử\n' };
  const t = await sheets.team();
  // thứ tự theo Sheet của quản lý, rồi tới tên tự gõ từ trước ("Nguyễn Văn A"); "Trần B" có trong Sheet nên không lặp
  assert.deepEqual(t.names, ['Đỗ Thị Mẫu', 'Trần B', 'Vũ Văn Thử', 'Nguyễn Văn A']);
  assert.equal(t.sourceCount, 3);
  assert.equal(t.sourceError, null);
  const grid = () => [...books.values()][0].grid['Danh sách TW'].slice(1).filter((r) => r?.[0]).map((r) => [r[0], r[1] ?? '']);
  assert.deepEqual(grid(), [['Đỗ Thị Mẫu', sheets.SOURCE_MARK], ['Trần B', sheets.SOURCE_MARK], ['Vũ Văn Thử', sheets.SOURCE_MARK], ['Nguyễn Văn A', '']]);
  // quản lý bỏ "Trần B" khỏi Sheet → danh sách và tab cùng bỏ; tên tự gõ vẫn giữ
  teamCsv.body = 'STT,Tên nhân viên TW\n1,Đỗ Thị Mẫu\n3,Vũ Văn Thử\n';
  assert.deepEqual((await sheets.team()).names, ['Đỗ Thị Mẫu', 'Vũ Văn Thử', 'Nguyễn Văn A']);
  assert.deepEqual(grid(), [['Đỗ Thị Mẫu', sheets.SOURCE_MARK], ['Vũ Văn Thử', sheets.SOURCE_MARK], ['Nguyễn Văn A', '']]);
  // TW gõ tên mới trên form: thêm vào sau, lần đồng bộ sau vẫn còn
  await sheets.addMember('Phạm D');
  assert.deepEqual((await sheets.team()).names, ['Đỗ Thị Mẫu', 'Vũ Văn Thử', 'Nguyễn Văn A', 'Phạm D']);
  // Sheet không còn chia sẻ công khai (Google trả trang đăng nhập HTML): báo rõ, giữ danh sách đang có, không xoá tab
  teamCsv = { code: 200, type: 'text/html; charset=utf-8', body: '<html>Sign in</html>' };
  const bad = await sheets.team();
  assert.match(bad.sourceError, /Bất kỳ ai có đường liên kết/);
  assert.deepEqual(bad.names, ['Đỗ Thị Mẫu', 'Vũ Văn Thử', 'Nguyễn Văn A', 'Phạm D']);
  assert.equal(grid().length, 4);
  process.env.PHIM_TEAM_SHEET = '';
});

test('lỗi Sheets API chưa bật → câu dễ hiểu cho TW', () => {
  const e = sheets.friendly(new Error('Google Sheets API has not been used in project 123 before or it is disabled.'));
  assert.match(e.message, /bật "Google Sheets API"/);
});

test('phim: mã phim (uid) tạo khi thêm phim, không đổi khi sửa; phim cũ được cấp mã một lần; tên TW gọn', async () => {
  const films = await import('../tools/films.mjs');
  const { P, writeJSON, readJSON } = await import('../tools/lib.mjs');
  const f = films.create({ product: 'AMIS', title: 'Phim có TW', tw: '  Lê / C  ' });
  assert.match(f.uid, /^[0-9a-f-]{36}$/);
  assert.equal(f.tw, 'Lê C');
  films.update(f.slug, { title: 'Phim có TW 2', uid: 'gia-mao' });
  assert.equal(films.get(f.slug).uid, f.uid);
  const { uid: _u, ...old } = readJSON(P(f.slug).film);
  writeJSON(P(f.slug).film, old); // film.json của bản trước Beta 22/12
  const u = films.ensureUid(f.slug);
  assert.match(u, /^[0-9a-f-]{36}$/);
  assert.equal(films.ensureUid(f.slug), u);
});

test('giọng OneAI: 3 nhóm (OneAI, Google, clone), chỉ lấy giọng tiếng Việt; phim lưu giọng đã chọn', async () => {
  const oneai = await import('../tools/tts/oneai.mjs');
  const list = oneai.normalizeVoices({
    SystemVoices: [{ Id: 'a', NameVoice: 'Châu Anh', Gender: 0, Region: 'Miền Bắc', Domain: 'Hướng dẫn', Language: 'vi', TypeVoice: 'misa_hn_female_chauanh' }, { Id: 'e', NameVoice: 'Bella', Language: 'en' }],
    GoogleVoices: [{ Id: 'g', NameVoice: 'Cố vấn chuyên nghiệp 1', Gender: 0, Language: 'vi', Styles: ['Tự nhiên'] }],
    CloneVoices: [{ Id: 'c', Name: 'Thùy', Gender: 0, Language: 'Tiếng Việt', Region: 'Miền Bắc' }],
  });
  assert.deepEqual(list.map((v) => [v.id, v.group]), [['a', 'oneai'], ['g', 'google'], ['c', 'clone']]);
  assert.equal(list[0].desc, 'Giọng nữ · Miền Bắc · Hướng dẫn');
  const films = await import('../tools/films.mjs');
  const f = films.create({ product: 'AMIS', title: 'Phim OneAI', voiceSource: 'oneai', oneaiVoice: { id: 'c', name: 'Thùy', group: 'clone', hack: 1 } });
  assert.equal(f.voiceSource, 'oneai');
  assert.deepEqual(f.oneaiVoice, { id: 'c', name: 'Thùy', group: 'clone', type: null });
  assert.equal(films.create({ product: 'AMIS', title: 'Phim lạ', voiceSource: 'xyz' }).voiceSource, 'vieneu');
});

test('OneAI: chia khối ≤ giới hạn theo câu, nội dung gửi đúng theo nhóm giọng', async () => {
  const oneai = await import('../tools/tts/oneai.mjs');
  assert.deepEqual(oneai.blocks(['Câu một.', '  ', 'Câu   hai.', 'Câu ba dài hơn.'], 20), ['Câu một.\nCâu hai.', 'Câu ba dài hơn.']);
  assert.equal(oneai.blocks(['a'.repeat(50)], 20).length, 1); // một câu dài hơn giới hạn vẫn gửi nguyên
  const g = oneai.convertBody({ id: 'x', group: 'google', type: 'gemini-vi-vn-advisor-1' }, 'Xin chào.', 'T');
  assert.deepEqual([g.VoiceSource, g.VoiceType, g.UseStreaming, g.SpeedLevel], ['google', 'gemini-vi-vn-advisor-1', true, 2]);
  const c = oneai.convertBody({ id: 'c1', group: 'clone' }, 'a', 'T');
  assert.deepEqual([c.VoiceSource, c.CloneVoiceId, c.VoiceType], ['clone', 'c1', 'c1']);
  const s = oneai.convertBody({ id: 's', group: 'oneai', type: 'misa_hn_female_chauanh' }, 'a', 'T');
  assert.deepEqual([s.VoiceSource, s.VoiceType, s.UseStreaming], ['system', 'misa_hn_female_chauanh', undefined]);
});

test('phim tạo không qua form (Telegram, dòng lệnh) lấy "TW của máy này" trong Thiết lập', async () => {
  const films = await import('../tools/films.mjs');
  const { saveSettings } = await import('../tools/config.mjs');
  saveSettings({ tw: 'Đỗ Thị Mẫu' });
  assert.equal(films.create({ product: 'AMIS', title: 'Phim tạo từ Telegram' }).tw, 'Đỗ Thị Mẫu');
  assert.equal(films.create({ product: 'AMIS', title: 'Phim tạo từ form', tw: 'Trần B' }).tw, 'Trần B');
  saveSettings({ tw: '' });
});

test('Sheet: cột thời gian làm + cấu hình máy — tìm theo tiêu đề, không đè cột quản lý tự thêm; thiếu số liệu thì giữ ô cũ', async () => {
  const base = { uid: 'uid-t', title: 'Phim đo giờ', kind: 'Hướng dẫn sử dụng', tw: 'Nguyễn Văn A', duration: 60, link: '', host: 'MAY-1', version: '2.1.0' };
  const time = { runs: 2, total: 750000, ai: 372000, voice: 90000, render: 258000, quay: 0, wait: 0 };
  const r = await sheets.upsertFilm({ ...base, time, machine: 'i5 · 8 luồng · RAM 16 GB' });
  const g = books.get(r.sheetId).grid.Phim;
  const col = (name) => g[0].indexOf(name);
  assert.equal(g[r.row - 1][col('Thời gian làm (phút)')], 12.5);
  assert.equal(g[r.row - 1][col('Chi tiết thời gian')], '2 lần chạy · AI 6,2 ph · giọng đọc 1,5 ph · render 4,3 ph');
  assert.equal(g[r.row - 1][col('Cấu hình máy')], 'i5 · 8 luồng · RAM 16 GB');
  await sheets.upsertFilm({ ...base, time: null, machine: 'i7 · 16 luồng · RAM 32 GB' });
  assert.equal(g[r.row - 1][col('Thời gian làm (phút)')], 12.5);
  assert.equal(g[r.row - 1][col('Cấu hình máy')], 'i7 · 16 luồng · RAM 32 GB');
  // quản lý tự thêm cột "Ghi chú" đúng chỗ M: cột mới lùi sang phải
  g[0] = [...sheets.HEADERS, 'Ghi chú'];
  await sheets.upsertFilm({ ...base, time, machine: 'i7' });
  assert.equal(g[0][12], 'Ghi chú');
  assert.equal(g[0][13], 'Thời gian làm (phút)');
  assert.equal(g[r.row - 1][13], 12.5);
});
