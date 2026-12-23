// Beta 22/12 — Google Sheet tổng hợp phim của đội TW (cả đội dùng CHUNG một tài khoản Google, xem drive.mjs).
// Sheet "TW Film Agent – Tổng hợp phim" nằm trong thư mục gốc "TW Film Agent", 3 tab:
//   - Phim: mỗi phim một dòng, ghi đè theo Mã phim (film.uid) → đẩy lại phim cũ không thêm dòng, không "nhân số phim"
//   - Tổng hợp: công thức đếm số phim mỗi TW hôm nay / tuần này / tháng này / năm nay / tổng + bảng theo tháng
//   - Danh sách TW: quản lý nhập; form thêm phim lấy danh sách từ đây (gõ tên mới thì ứng dụng thêm vào)
// Quyền: drive.file đủ cho Sheets API với file do ứng dụng tạo. Cần BẬT "Google Sheets API" trong Google Cloud project
// của OAuth client (nếu chưa bật, Google trả lỗi 403 "has not been used in project … or it is disabled").
// Ngày giờ ghi theo giờ máy (Việt Nam); Sheet đặt locale en_US + múi giờ Asia/Ho_Chi_Minh để công thức/ngày hiểu thống nhất.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as drive from './drive.mjs';
import { dataDir } from '../config.mjs';
import { ROOT } from '../platform.mjs';

const BASE = process.env.PHIM_GOOGLE_BASE; // kiểm thử với máy chủ giả lập
const SHEETS = BASE ? `${BASE}/sheets` : 'https://sheets.googleapis.com';
const SPREADSHEET = 'application/vnd.google-apps.spreadsheet';
export const SHEET_TITLE = 'TW Film Agent – Tổng hợp phim';
export const TABS = { films: 'Phim', summary: 'Tổng hợp', team: 'Danh sách TW' };
export const HEADERS = ['Mã phim', 'Tên phim', 'Loại phim', 'Sản phẩm', 'TW thực hiện', 'Ngày đăng (lần đầu)', 'Cập nhật lần cuối', 'Số lần đăng', 'Thời lượng', 'Link Drive', 'Máy tính', 'Phiên bản ứng dụng'];
const COLS = 'A:L';
// 2.1.0: số liệu thời gian làm + cấu hình máy để quản lý cải tiến / nâng cấp máy. Tìm cột theo TÊN tiêu đề (từ cột M),
// quản lý có chèn cột riêng cũng không bị ghi đè; bản ứng dụng cũ chỉ ghi A:L nên không đụng tới.
export const EXTRA_HEADERS = ['Thời gian làm (phút)', 'Chi tiết thời gian', 'Cấu hình máy'];

const api = (method, p, opts = {}) => drive.api(method, p, { ...opts, base: SHEETS }).catch((e) => { throw friendly(e); });
/** lỗi Google → câu TW đọc hiểu (Sheets API chưa bật là lỗi hay gặp nhất khi mới cài) */
export function friendly(e) {
  const m = String(e?.message ?? e);
  if (/has not been used in project|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(m)) {
    return Object.assign(new drive.DriveError('Google Sheets API chưa được bật cho OAuth client của ứng dụng. Người quản lý vào Google Cloud Console › APIs & Services › bật "Google Sheets API" cho project của client "TW film maker", rồi đẩy lại phim.'), { status: 409, code: 'sheets-disabled' });
  }
  if (/Unable to parse range/i.test(m)) { // có người đổi tên/xoá tab: ứng dụng tìm tab theo đúng tên
    return Object.assign(new drive.DriveError(`Sheet "${SHEET_TITLE}" thiếu tab "${TABS.films}" hoặc "${TABS.team}" (tab bị đổi tên hoặc xoá). Người quản lý mở Sheet, đặt lại đúng tên tab, rồi đẩy lại phim.`), { status: 409, code: 'sheets-tab' });
  }
  return e;
}
const R = (tab, range) => encodeURIComponent(`'${tab}'!${range}`);

// ───────── tìm hoặc tạo Sheet (nhớ id theo tài khoản, như thư mục Drive)
const cacheFile = () => path.join(dataDir(), 'drive-folders.json');
const readCache = () => { try { return JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); } catch { return {}; } };
const writeCache = (m) => { fs.mkdirSync(path.dirname(cacheFile()), { recursive: true }); fs.writeFileSync(cacheFile(), JSON.stringify(m, null, 1)); };
const sheetKey = () => `${drive.status().account}|sheet:${SHEET_TITLE}`;

export async function sheetId() {
  const m = readCache();
  if (m[sheetKey()] && (await drive.alive(m[sheetKey()]))) return m[sheetKey()];
  const root = await drive.folderPath([drive.TEAM_ROOT]);
  const id = await drive.ensureFolder(SHEET_TITLE, root, {
    mime: SPREADSHEET,
    create: async () => (await drive.api('POST', '/drive/v3/files', { query: { fields: 'id' }, json: { name: SHEET_TITLE, mimeType: SPREADSHEET, parents: [root], appProperties: drive.APP_MARK } })).id,
  });
  await setup(id);
  writeCache({ ...readCache(), [sheetKey()]: id });
  return id;
}
export const sheetLink = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

/** công thức tab Tổng hợp (cú pháp en_US: "," giữa tham số, ";" xếp chồng mảng theo hàng) */
export function summaryCells() {
  const F = `'${TABS.films}'`, T = `'${TABS.team}'`;
  const count = (since) => `=ARRAYFORMULA(IF(A4:A="",,COUNTIFS(${F}!E2:E,A4:A,${F}!F2:F,">="&${since})))`;
  return [
    ['Số phim mỗi TW — tính theo ngày đăng lần đầu, tự cập nhật (không sửa tay tab này)', '', '', '', '', '', '', 'Số phim mỗi TW theo tháng (ngày đăng lần đầu)'],
    [],
    ['TW', 'Hôm nay', 'Tuần này', 'Tháng này', 'Năm nay', 'Tổng', '',
      `=IFERROR(QUERY({${F}!E2:E,ARRAYFORMULA(IF(${F}!F2:F="",,TEXT(${F}!F2:F,"yyyy-mm")))},"select Col1, count(Col1) where Col1 is not null group by Col1 pivot Col2 label Col1 'TW'",0),"Chưa có phim")`],
    [`=IFERROR(SORT(UNIQUE(FILTER({${T}!A2:A;${F}!E2:E},{${T}!A2:A;${F}!E2:E}<>""))),"")`,
      count('TODAY()'), count('(TODAY()-WEEKDAY(TODAY(),2)+1)'), count('DATE(YEAR(TODAY()),MONTH(TODAY()),1)'), count('DATE(YEAR(TODAY()),1,1)'),
      `=ARRAYFORMULA(IF(A4:A="",,COUNTIF(${F}!E2:E,A4:A)))`],
  ];
}

/** tạo đủ 3 tab + tiêu đề + công thức; chạy lại không sao (chỉ thêm phần còn thiếu) */
export async function setup(id) {
  const meta = async () => (await api('GET', `/v4/spreadsheets/${id}`, { query: { fields: 'sheets(properties(sheetId,title,index))' } })).sheets.map((s) => s.properties);
  let tabs = await meta();
  const reqs = [{ updateSpreadsheetProperties: { properties: { locale: 'en_US', timeZone: 'Asia/Ho_Chi_Minh' }, fields: 'locale,timeZone' } }];
  const has = (t) => tabs.some((x) => x.title === t);
  if (!has(TABS.films) && tabs.length === 1 && tabs[0].index === 0) reqs.push({ updateSheetProperties: { properties: { sheetId: tabs[0].sheetId, title: TABS.films }, fields: 'title' } });
  else if (!has(TABS.films)) reqs.push({ addSheet: { properties: { title: TABS.films, index: 0 } } });
  if (!has(TABS.summary)) reqs.push({ addSheet: { properties: { title: TABS.summary, index: 1 } } });
  if (!has(TABS.team)) reqs.push({ addSheet: { properties: { title: TABS.team, index: 2 } } });
  await api('POST', `/v4/spreadsheets/${id}:batchUpdate`, { json: { requests: reqs } });
  tabs = await meta();
  const filmsId = tabs.find((x) => x.title === TABS.films).sheetId;
  // định dạng tab Phim: cố định dòng tiêu đề, cột ngày dạng dd/mm/yyyy hh:mm
  await api('POST', `/v4/spreadsheets/${id}:batchUpdate`, { json: { requests: [
    { updateSheetProperties: { properties: { sheetId: filmsId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
    { repeatCell: { range: { sheetId: filmsId, startRowIndex: 1, startColumnIndex: 5, endColumnIndex: 7 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE_TIME', pattern: 'dd/mm/yyyy hh:mm' } } }, fields: 'userEnteredFormat.numberFormat' } },
    { repeatCell: { range: { sheetId: filmsId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
  ] } });
  const head = await api('GET', `/v4/spreadsheets/${id}/values:batchGet`, { query: new URLSearchParams([['ranges', `'${TABS.films}'!A1`], ['ranges', `'${TABS.summary}'!A1`], ['ranges', `'${TABS.team}'!A1`]]) });
  const empty = (i) => !head.valueRanges?.[i]?.values?.[0]?.[0];
  const data = [];
  if (empty(0)) data.push({ range: `'${TABS.films}'!A1:L1`, values: [HEADERS] });
  if (empty(1)) data.push({ range: `'${TABS.summary}'!A1:H4`, values: summaryCells() });
  if (empty(2)) data.push({ range: `'${TABS.team}'!A1:B1`, values: [['Tên TW', 'Ghi chú: mỗi dòng một TW. Form thêm phim của ứng dụng lấy danh sách từ cột A.']] });
  if (data.length) await api('POST', `/v4/spreadsheets/${id}/values:batchUpdate`, { json: { valueInputOption: 'USER_ENTERED', data } });
}

// ───────── dòng của một phim
let spec;
export function machine() {
  if (spec !== undefined) return spec;
  const gpu = spawnSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  spec = [os.cpus()[0]?.model?.replace(/\s+/g, ' ').trim(), `${os.cpus().length} luồng`, `RAM ${Math.round(os.totalmem() / 2 ** 30)} GB`, gpu.status === 0 && gpu.stdout.trim().split(/\r?\n/)[0]].filter(Boolean).join(' · ');
  return spec;
}
const minutes = (ms) => Math.round((ms || 0) / 6000) / 10;
/** giá trị 3 cột thêm; '' = không có số liệu (giữ nguyên ô cũ) */
export function extraCells({ time = null, machine: m = '' }) {
  if (!time?.total) return ['', '', txt(m)];
  const parts = [['AI', time.ai], ['giọng đọc', time.voice], ['quay', time.quay], ['render', time.render], ['chờ lượt', time.wait]]
    .filter(([, ms]) => minutes(ms) > 0).map(([label, ms]) => `${label} ${String(minutes(ms)).replace('.', ',')} ph`);
  return [minutes(time.total), txt([`${time.runs} lần chạy`, ...parts].join(' · ')), txt(m)];
}
const column = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
async function writeExtras(id, head, at, info) {
  const cells = extraCells(info);
  const data = [], used = [];
  let free = HEADERS.length;
  for (const [k, name] of EXTRA_HEADERS.entries()) {
    let c = head.indexOf(name);
    if (c < 0) {
      while (head[free] || used.includes(free)) free++;
      c = free;
      data.push({ range: `'${TABS.films}'!${column(c)}1`, values: [[name]] });
    }
    used.push(c);
    if (at && cells[k] !== '') data.push({ range: `'${TABS.films}'!${column(c)}${at}`, values: [[cells[k]]] });
  }
  if (data.length) await api('POST', `/v4/spreadsheets/${id}/values:batchUpdate`, { json: { valueInputOption: 'USER_ENTERED', data } });
}
const pad = (n) => String(n).padStart(2, '0');
/** giờ máy dạng "yyyy-mm-dd hh:mm:ss" — Sheet (locale en_US) hiểu là ngày giờ */
export const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
/** chữ do người dùng/máy đặt (tên phim, sản phẩm, TW, tên máy, phiên bản): thêm dấu ' ở đầu để Sheet LUÔN coi là chữ —
 *  không thành công thức ("=…", "+…"), số hay ngày. Thử Google thật 22/12: tên máy "MAY-1" không có ' bị đổi thành ngày 1/5. */
export const txt = (s) => { const v = String(s ?? ''); return v ? `'${v}` : ''; };
export const dur = (sec) => { const t = Math.round(+sec); return Number.isFinite(t) && t > 0 ? `'${Math.floor(t / 60)}:${pad(t % 60)}` : ''; };

/** dòng tab Phim. prev = dòng cũ cùng mã (giá trị chưa định dạng: ngày là số serial) → giữ ngày đăng đầu, tăng số lần đăng */
export function filmRow({ uid, title, kind, product, tw, duration, link, host, version, now = new Date() }, prev = null) {
  const first = prev?.[5] !== undefined && prev[5] !== '' ? prev[5] : stamp(now);
  const times = (Number(prev?.[7]) || 0) + 1;
  return [uid, txt(title), kind, txt(product), txt(tw || 'Chưa ghi TW'), first, stamp(now), times, dur(duration), link ?? '', txt(host), txt(version)];
}

/** ghi/cập nhật dòng của phim theo mã; trả { row, times, sheetId, link } */
export async function upsertFilm(info) {
  const id = await sheetId();
  const got = await api('GET', `/v4/spreadsheets/${id}/values/${R(TABS.films, 'A:AZ')}`, { query: { valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' } });
  const rows = got.values ?? [];
  const i = rows.findIndex((r, k) => k > 0 && r[0] === info.uid);
  const row = filmRow(info, i > 0 ? rows[i] : null);
  let at;
  if (i > 0) {
    at = i + 1;
    await api('PUT', `/v4/spreadsheets/${id}/values/${R(TABS.films, `A${at}:L${at}`)}`, { query: { valueInputOption: 'USER_ENTERED' }, json: { values: [row] } });
  } else {
    const r = await api('POST', `/v4/spreadsheets/${id}/values/${R(TABS.films, COLS)}:append`, { query: { valueInputOption: 'USER_ENTERED', insertDataOption: 'OVERWRITE' }, json: { values: [row] } });
    at = +(/![A-Z]+(\d+)/.exec(r.updates?.updatedRange ?? '')?.[1] ?? 0) || null;
  }
  await writeExtras(id, rows[0] ?? HEADERS, at, info);
  return { row: at, times: row[7], sheetId: id, link: sheetLink(id) };
}

// ───────── danh sách TW (nhớ bản gần nhất trên máy để form dùng được cả khi mạng chập chờn)
const teamFile = () => path.join(dataDir(), 'team.json');
export const cachedTeam = () => { try { return JSON.parse(fs.readFileSync(teamFile(), 'utf8')); } catch { return { names: [] }; } };
const saveTeam = (t) => { fs.mkdirSync(path.dirname(teamFile()), { recursive: true }); fs.writeFileSync(teamFile(), JSON.stringify({ ...cachedTeam(), ...t, at: new Date().toISOString() }, null, 1)); };
export const uniqNames = (list) => { const seen = new Set(); return list.map((x) => String(x ?? '').replace(/\s+/g, ' ').trim()).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())); };

// ───────── Sheet nguồn danh sách TW (quản lý giữ, chia sẻ "Bất kỳ ai có đường liên kết đều xem được").
// Link/mã Sheet KHÔNG nằm trong repo (repo công khai): bộ cài kèm config/team-sheet.json (build-installer, biến
// PHIM_TEAM_SHEET); máy dev đặt biến PHIM_TEAM_SHEET. Đọc bằng link xuất CSV công khai, không cần quyền Google
// (quyền drive.file của ứng dụng không đọc được file do người khác tạo).
export const TEAM_SOURCE_FILE = path.join(ROOT, 'config', 'team-sheet.json');
export const SOURCE_MARK = 'Từ Sheet danh sách TW';
const sourceRef = () => {
  if (process.env.PHIM_TEAM_SHEET !== undefined) return process.env.PHIM_TEAM_SHEET.trim();
  try { return String(JSON.parse(fs.readFileSync(TEAM_SOURCE_FILE, 'utf8')).sheet ?? '').trim(); } catch { return ''; }
};
/** mã Sheet trong link (hoặc chính mã); không phải Sheet Google → null */
export const sheetIdOf = (s) => /\/spreadsheets\/d\/([\w-]{20,})/.exec(String(s ?? ''))?.[1] ?? (/^[\w-]{20,}$/.test(String(s ?? '')) ? String(s) : null);
/** { csv, link } của Sheet nguồn; chưa cấu hình → null. Link http khác (kiểm thử) dùng nguyên văn. */
export function teamSource() {
  const ref = sourceRef();
  const id = sheetIdOf(ref);
  if (id) return { csv: `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`, link: sheetLink(id) };
  return /^https?:\/\//i.test(ref) ? { csv: ref, link: ref } : null;
}
/** CSV → mảng dòng (ô có dấu phẩy/xuống dòng nằm trong ngoặc kép, "" là một dấu ngoặc kép) */
export function parseCsv(text) {
  const rows = [[]]; let cell = '', q = false;
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell);
  return rows;
}
/** viết hoa chữ đầu mỗi từ của họ tên ("Cao Thị Thanh thảo" → "Cao Thị Thanh Thảo"), phần còn lại giữ nguyên */
export const properName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().split(' ').map((w) => w.charAt(0).toLocaleUpperCase('vi') + w.slice(1)).join(' ');
/** cột tên trong Sheet nguồn: cột có tiêu đề chứa "tên" (10 dòng đầu); không có tiêu đề → cột nhiều chữ nhất */
export function namesFromRows(rows) {
  const isName = (v) => /\p{L}/u.test(v ?? '') && String(v).trim().length <= 80;
  let col = -1, from = 0;
  for (let r = 0; r < Math.min(rows.length, 10) && col < 0; r++) {
    const c = rows[r].findIndex((v) => /(^|\s)(họ\s*(và\s*)?)?tên(\s|$)/i.test(String(v ?? '').trim()));
    if (c >= 0) { col = c; from = r + 1; }
  }
  if (col < 0) {
    const width = Math.max(0, ...rows.map((r) => r.length));
    const score = (c) => rows.filter((r) => isName(r[c])).length;
    col = [...Array(width).keys()].sort((a, b) => score(b) - score(a))[0] ?? 0;
  }
  return uniqNames(rows.slice(from).map((r) => r[col]).filter(isName).map(properName));
}
/** tên TW trong Sheet nguồn; chưa cấu hình → null; không đọc được → ném lỗi có câu TW đọc hiểu */
export async function sourceNames() {
  const src = teamSource();
  if (!src) return null;
  let res;
  try { res = await fetch(src.csv, { redirect: 'follow', signal: AbortSignal.timeout(10000) }); }
  catch { throw new drive.DriveError('Chưa tải được Sheet danh sách TW (kiểm tra mạng). Đang dùng danh sách đã lưu trên máy.'); }
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !/csv|text\/plain/i.test(type)) throw new drive.DriveError('Không đọc được Sheet danh sách TW. Người quản lý mở Sheet › Chia sẻ › đặt "Bất kỳ ai có đường liên kết" là Người xem.');
  const names = namesFromRows(parseCsv(await res.text()));
  if (!names.length) throw new drive.DriveError('Sheet danh sách TW chưa có tên nào (cần một cột có tiêu đề "Tên nhân viên TW").');
  return names;
}

/**
 * Danh sách TW cho form: tên trong Sheet nguồn (theo thứ tự Sheet) + tên TW tự gõ trên form.
 * Đã kết nối Drive thì chép vào tab "Danh sách TW" của Sheet tổng hợp (cột B ghi SOURCE_MARK cho tên lấy từ Sheet nguồn)
 * để bảng Tổng hợp hiện đủ mọi TW; tên bị xoá khỏi Sheet nguồn thì tab cũng bỏ. Chưa kết nối Drive vẫn có danh sách.
 */
export async function team() {
  const src = teamSource();
  let source = null, sourceError = null;
  try { source = await sourceNames(); } catch (e) { sourceError = e.message; }
  const extra = { sourceLink: src?.link ?? null, sourceError, sourceCount: source?.length ?? cachedTeam().sourceCount ?? 0 };
  if (!drive.status().connected) {
    if (source) saveTeam({ names: uniqNames([...source, ...(cachedTeam().own ?? [])]), ...extra });
    else saveTeam(extra);
    return cachedTeam();
  }
  const id = await sheetId();
  const got = await api('GET', `/v4/spreadsheets/${id}/values/${R(TABS.team, 'A2:B')}`);
  const rows = (got.values ?? []).map((r) => [String(r[0] ?? '').replace(/\s+/g, ' ').trim(), String(r[1] ?? '').trim()]).filter((r) => r[0]);
  let names = uniqNames(rows.map((r) => r[0]));
  let own = names;
  if (source) {
    const inSource = new Set(source.map((n) => n.toLowerCase()));
    // tên TW tự gõ (không có trong Sheet nguồn) giữ nguyên cả ghi chú cột B của quản lý
    const seen = new Set();
    const ownRows = rows.filter((r) => r[1] !== SOURCE_MARK && !inSource.has(r[0].toLowerCase()) && !seen.has(r[0].toLowerCase()) && seen.add(r[0].toLowerCase()));
    own = ownRows.map((r) => r[0]);
    const want = [...source.map((n) => [n, SOURCE_MARK]), ...ownRows];
    if (JSON.stringify(want) !== JSON.stringify(rows)) {
      await api('POST', `/v4/spreadsheets/${id}/values/${R(TABS.team, 'A2:B')}:clear`, { json: {} });
      await api('PUT', `/v4/spreadsheets/${id}/values/${R(TABS.team, `A2:B${want.length + 1}`)}`, { query: { valueInputOption: 'USER_ENTERED' }, json: { values: want.map(([n, m]) => [txt(n), m]) } });
    }
    names = want.map((r) => r[0]);
  }
  const folder = await drive.folderPath([drive.TEAM_ROOT]);
  saveTeam({ names, own, sheetLink: sheetLink(id), folderLink: drive.folderLink(folder), ...extra });
  return cachedTeam();
}
/** thêm TW mới vào tab Danh sách TW (đã có — không phân biệt hoa thường — thì thôi) */
export async function addMember(name) {
  name = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!name) return cachedTeam();
  const t = await team();
  if (t.names.some((n) => n.toLowerCase() === name.toLowerCase())) return t;
  const id = await sheetId();
  await api('POST', `/v4/spreadsheets/${id}/values/${R(TABS.team, 'A:A')}:append`, { query: { valueInputOption: 'USER_ENTERED', insertDataOption: 'OVERWRITE' }, json: { values: [[txt(name)]] } });
  saveTeam({ names: uniqNames([...t.names, name]), own: uniqNames([...(t.own ?? []), name]) });
  return cachedTeam();
}

export const host = () => os.hostname();
