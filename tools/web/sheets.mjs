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
import * as drive from './drive.mjs';
import { dataDir } from '../config.mjs';

const BASE = process.env.PHIM_GOOGLE_BASE; // kiểm thử với máy chủ giả lập
const SHEETS = BASE ? `${BASE}/sheets` : 'https://sheets.googleapis.com';
const SPREADSHEET = 'application/vnd.google-apps.spreadsheet';
export const SHEET_TITLE = 'TW Film Agent – Tổng hợp phim';
export const TABS = { films: 'Phim', summary: 'Tổng hợp', team: 'Danh sách TW' };
export const HEADERS = ['Mã phim', 'Tên phim', 'Loại phim', 'Sản phẩm', 'TW thực hiện', 'Ngày đăng (lần đầu)', 'Cập nhật lần cuối', 'Số lần đăng', 'Thời lượng', 'Link Drive', 'Máy tính', 'Phiên bản ứng dụng'];
const COLS = 'A:L';

const api = (method, p, opts = {}) => drive.api(method, p, { ...opts, base: SHEETS }).catch((e) => { throw friendly(e); });
/** lỗi Google → câu TW đọc hiểu (Sheets API chưa bật là lỗi hay gặp nhất khi mới cài) */
export function friendly(e) {
  const m = String(e?.message ?? e);
  if (/has not been used in project|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(m)) {
    return Object.assign(new drive.DriveError('Google Sheets API chưa được bật cho OAuth client của ứng dụng. Người quản lý vào Google Cloud Console › APIs & Services › bật "Google Sheets API" cho project của client "TW film maker", rồi đẩy lại phim.'), { status: 409, code: 'sheets-disabled' });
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
    create: async () => (await drive.api('POST', '/drive/v3/files', { query: { fields: 'id' }, json: { name: SHEET_TITLE, mimeType: SPREADSHEET, parents: [root] } })).id,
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
const pad = (n) => String(n).padStart(2, '0');
/** giờ máy dạng "yyyy-mm-dd hh:mm:ss" — Sheet (locale en_US) hiểu là ngày giờ */
export const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
/** chữ do người dùng gõ: chặn bị hiểu thành công thức/số (tên phim bắt đầu bằng "=", "+", "-", "@" hoặc toàn số) */
export const txt = (s) => { const v = String(s ?? ''); return /^[=+\-@]/.test(v) || /^\d[\d.,:/ -]*$/.test(v) ? `'${v}` : v; };
export const dur = (sec) => (Number.isFinite(+sec) && +sec > 0 ? `'${Math.floor(sec / 60)}:${pad(Math.round(sec % 60))}` : '');

/** dòng tab Phim. prev = dòng cũ cùng mã (giá trị chưa định dạng: ngày là số serial) → giữ ngày đăng đầu, tăng số lần đăng */
export function filmRow({ uid, title, kind, product, tw, duration, link, host, version, now = new Date() }, prev = null) {
  const first = prev?.[5] !== undefined && prev[5] !== '' ? prev[5] : stamp(now);
  const times = (Number(prev?.[7]) || 0) + 1;
  return [uid, txt(title), kind, txt(product), txt(tw || 'Chưa ghi TW'), first, stamp(now), times, dur(duration), link ?? '', txt(host), txt(version)];
}

/** ghi/cập nhật dòng của phim theo mã; trả { row, times, sheetId, link } */
export async function upsertFilm(info) {
  const id = await sheetId();
  const got = await api('GET', `/v4/spreadsheets/${id}/values/${R(TABS.films, COLS)}`, { query: { valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' } });
  const rows = got.values ?? [];
  const i = rows.findIndex((r, k) => k > 0 && r[0] === info.uid);
  const row = filmRow(info, i > 0 ? rows[i] : null);
  let at;
  if (i > 0) {
    at = i + 1;
    await api('PUT', `/v4/spreadsheets/${id}/values/${R(TABS.films, `A${at}:L${at}`)}`, { query: { valueInputOption: 'USER_ENTERED' }, json: { values: [row] } });
  } else {
    const r = await api('POST', `/v4/spreadsheets/${id}/values/${R(TABS.films, COLS)}:append`, { query: { valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS' }, json: { values: [row] } });
    at = +(/![A-Z]+(\d+)/.exec(r.updates?.updatedRange ?? '')?.[1] ?? 0) || null;
  }
  return { row: at, times: row[7], sheetId: id, link: sheetLink(id) };
}

// ───────── danh sách TW (nhớ bản gần nhất trên máy để form dùng được cả khi mạng chập chờn)
const teamFile = () => path.join(dataDir(), 'team.json');
export const cachedTeam = () => { try { return JSON.parse(fs.readFileSync(teamFile(), 'utf8')); } catch { return { names: [] }; } };
const saveTeam = (t) => { fs.mkdirSync(path.dirname(teamFile()), { recursive: true }); fs.writeFileSync(teamFile(), JSON.stringify({ ...cachedTeam(), ...t, at: new Date().toISOString() }, null, 1)); };
export const uniqNames = (list) => { const seen = new Set(); return list.map((x) => String(x ?? '').replace(/\s+/g, ' ').trim()).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())); };

export async function team() {
  const id = await sheetId();
  const got = await api('GET', `/v4/spreadsheets/${id}/values/${R(TABS.team, 'A2:A')}`);
  const names = uniqNames((got.values ?? []).map((r) => r[0]));
  const folder = await drive.folderPath([drive.TEAM_ROOT]);
  saveTeam({ names, sheetLink: sheetLink(id), folderLink: drive.folderLink(folder) });
  return cachedTeam();
}
/** thêm TW mới vào tab Danh sách TW (đã có — không phân biệt hoa thường — thì thôi) */
export async function addMember(name) {
  name = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!name) return cachedTeam();
  const t = await team();
  if (t.names.some((n) => n.toLowerCase() === name.toLowerCase())) return t;
  const id = await sheetId();
  await api('POST', `/v4/spreadsheets/${id}/values/${R(TABS.team, 'A:A')}:append`, { query: { valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS' }, json: { values: [[txt(name)]] } });
  saveTeam({ names: uniqNames([...t.names, name]) });
  return cachedTeam();
}

export const host = () => os.hostname();
