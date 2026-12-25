// Dò đường cho AI (bước "AI quay màn hình" của pipeline, nhánh Beta): AI thao tác phần mềm TỪNG BƯỚC trong một cửa sổ
// Chrome quay riêng ("cửa sổ dò đường", giữ qua nhiều lệnh), xem trang bằng danh sách phần tử + ảnh chụp, rồi ghi
// kịch bản thao tác (JSON). Máy phát lại kịch bản đó trong cửa sổ mới và quay (quay.mjs record) → video sạch.
//
// AI gọi qua CLI của ứng dụng (luật quyền chỉ mở `node tools/phim.mjs *`):
//   node tools/phim.mjs <mã> quay xem [lọc]        trang đang mở: địa chỉ, ô đang nhận phím, thông báo, danh sách nút/ô bấm được
//   node tools/phim.mjs <mã> quay bam text="Soạn thư" [nth=1]    bấm (kiểu: text | contains | placeholder | label | css)
//   node tools/phim.mjs <mã> quay re css="[data-testid=x]"       rê chuột tới (hover)
//   node tools/phim.mjs <mã> quay go "chữ cần gõ"                 gõ vào ô vừa bấm (\n = Enter)
//   node tools/phim.mjs <mã> quay phim Enter [số lần]             nhấn phím ("ctrl+End", "Backspace"…)
//   node tools/phim.mjs <mã> quay thay contains="thành công"      chờ phần tử xuất hiện (≤ 8 giây)
//   node tools/phim.mjs <mã> quay doc css=".mce-content-body"     đọc chữ trong phần tử (kiểm kết quả gõ)
//   node tools/phim.mjs <mã> quay chup [tên]                      ảnh chụp cửa sổ → đường dẫn để Read
//   node tools/phim.mjs <mã> quay dau                             về trang bắt đầu (link phần mềm trên form)
//   node tools/phim.mjs <mã> quay kiem                            kiểm tra file kịch bản thao tác AI vừa ghi
import fs from 'node:fs';
import path from 'node:path';
import { launch, pages, connect, openWindow } from './chrome.mjs';
import { HELPER, evalIn, runStep, waitTarget, describe, isSendLabel } from './quay.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const SIZE = [1920, 1080];
export const TARGET_KEYS = ['text', 'contains', 'placeholder', 'label', 'css'];
/** nút xoá/gỡ dữ liệu: AI dò đường và kịch bản thao tác không được bấm (TW tự làm nếu phim cần) */
export const DANGER_RE = /^(xoá|xóa|xoá bỏ|xóa bỏ|xoá vĩnh viễn|xóa vĩnh viễn|xoá tất cả|xóa tất cả|delete|delete all|remove|gỡ bỏ|huỷ bỏ dữ liệu|đăng xuất|log ?out|sign ?out)$/;
export const isDanger = (label) => DANGER_RE.test(String(label ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase());
export const STEP_TYPES = ['click', 'hover', 'expect', 'type', 'key', 'wait', 'goto'];

// liệt kê phần tử bấm/gõ được đang hiện: thẻ, chữ, placeholder, nhãn, data-testid, lớp icon. Phần tử chỉ "bấm được" do
// kế thừa cursor:pointer từ cha thì bỏ (tránh lặp). Thêm: ô đang nhận phím, thông báo (toast/alert), hộp thoại đang mở.
// Danh sách sổ xuống hay không có role/con trỏ tay, lại gắn ở cuối trang (máy TW 23/12: AI báo "không có mục Xe ô tô"
// trong khi danh sách có): nhớ những gì đang hiện TRƯỚC mỗi thao tác (MOC) → XEM liệt kê riêng chữ "mới hiện ra".
const MOC = `(() => {
  window.__quayTruoc = new WeakSet([...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && +s.opacity > 0; }));
})()`;
const XEM = `((filter) => {
  const norm = (s) => String(s ?? '').normalize('NFC').replace(/\\s+/g, ' ').trim();
  const low = (s) => norm(s).toLowerCase();
  const W = innerWidth, H = innerHeight;
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > H || r.left > W) return null; const s = getComputedStyle(e); if (s.visibility === 'hidden' || +s.opacity === 0 || s.display === 'none') return null; return r; };
  const ptr = (e) => e && e.nodeType === 1 && getComputedStyle(e).cursor === 'pointer';
  const out = [], moi = [];
  const before = window.__quayTruoc;
  // chữ của riêng phần tử (không gồm chữ của phần tử con là khối khác)
  const own = (e) => norm(e.children.length ? [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ') : e.innerText);
  for (const e of document.querySelectorAll('body *')) {
    if (e.id === '__quay_cursor' || e.closest('#__quay_cursor') || /^(script|style|noscript)$/i.test(e.tagName)) continue;
    const mine = own(e);
    const fresh = !!before && !before.has(e) && !!mine && (!filter || low(mine).includes(low(filter)));
    if (fresh && moi.length < 60) { const r = vis(e); if (r) moi.push('"' + mine.slice(0, 70) + '" @' + Math.round(r.left + r.width / 2) + ',' + Math.round(r.top + r.height / 2)); }
    const tag = e.tagName.toLowerCase();
    const ph = e.getAttribute('placeholder') || e.getAttribute('data-placeholder') || '';
    const tid = e.getAttribute('data-testid') || '';
    const role = e.getAttribute('role') || '';
    const edit = e.getAttribute('contenteditable') === 'true' || e.getAttribute('contenteditable') === '';
    const strong = /^(a|button|input|textarea|select)$/.test(tag) || edit || /^(button|link|tab|menuitem|option|checkbox|radio|switch|combobox|textbox)$/.test(role) || tid || ph;
    // lọc theo chữ thì tìm cả chữ thường (mục danh sách không phải nút)
    if (!strong && !(ptr(e) && !ptr(e.parentElement)) && !(filter && low(mine).includes(low(filter)))) continue;
    const r = vis(e); if (!r) continue;
    const text = norm(e.innerText || e.value || '').slice(0, 70);
    const lab = e.getAttribute('aria-label') || e.getAttribute('title') || e.getAttribute('data-tooltip') || '';
    const icon = (String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).match(/\\bicon-[\\w-]+/) || [''])[0]
      || ((e.querySelector && e.querySelector('[class*="icon-"]')) ? (String(e.querySelector('[class*="icon-"]').className).match(/\\bicon-[\\w-]+/) || [''])[0] : '');
    const line = [tag + (role ? '[' + role + ']' : '') + (edit ? '[soạn thảo]' : ''), text ? '"' + text + '"' : '', ph ? 'placeholder="' + norm(ph) + '"' : '', lab ? 'nhãn="' + norm(lab) + '"' : '', tid ? 'testid=' + tid : '', !text && icon ? 'icon=' + icon : '', '@' + Math.round(r.left + r.width / 2) + ',' + Math.round(r.top + r.height / 2)].filter(Boolean).join(' ');
    if (filter && !low(line).includes(low(filter))) continue;
    if (out.length < 220) out.push(line); // không dừng sớm: danh sách sổ xuống thường nằm cuối trang
  }
  const a = document.activeElement;
  const focus = a && a !== document.body ? (a.tagName.toLowerCase() + ' ' + norm(a.getAttribute('placeholder') || a.getAttribute('data-placeholder') || a.getAttribute('aria-label') || a.getAttribute('data-testid') || a.className || '').slice(0, 80)) : '(không)';
  const toast = [...document.querySelectorAll('[role=alert],[role=status],[class*=toast],[class*=notify],[class*=message]')].map((e) => vis(e) && norm(e.innerText)).filter((t) => t && t.length < 200);
  const dialog = [...document.querySelectorAll('[role=dialog],[class*=modal],[class*=popup],[class*=dialog]')].map((e) => vis(e) && norm(e.innerText).slice(0, 120)).filter(Boolean);
  return { url: location.href, title: document.title, focus, toast: [...new Set(toast)].slice(0, 5), dialog: [...new Set(dialog)].slice(0, 3), moi, items: out };
})`;

/** "text=Soạn thư" "nth=1" → { text: 'Soạn thư', nth: 1 } (giá trị có thể bọc ngoặc kép) */
export function parseTarget(args) {
  const t = {};
  for (const a of args) {
    const m = /^([a-z]+)=(.*)$/s.exec(String(a));
    if (!m) throw new Error(`Không hiểu "${a}" — viết dạng text="Soạn thư" / css="[data-testid=x]" / nth=1.`);
    const v = m[2].replace(/^"(.*)"$/s, '$1');
    if (m[1] === 'nth') t.nth = Math.max(0, parseInt(v, 10) || 0);
    else if (TARGET_KEYS.includes(m[1])) t[m[1]] = v;
    else throw new Error(`Kiểu tìm "${m[1]}" không có — dùng ${TARGET_KEYS.join(' | ')} (và nth=).`);
  }
  if (!TARGET_KEYS.some((k) => t[k])) throw new Error(`Thiếu cách tìm phần tử (${TARGET_KEYS.join(' | ')}).`);
  return t;
}

/** kiểm kịch bản thao tác AI ghi. lineIds: id câu của script.json (bước ghi "line" phải là id có thật). Trả danh sách lỗi. */
export function validateActions(sc, { lineIds = null } = {}) {
  const err = [];
  if (!sc || typeof sc !== 'object') return ['Không phải JSON object.'];
  if (!/^https?:\/\//i.test(sc.url ?? '')) err.push('"url" phải là link trang bắt đầu (https://…).');
  if (sc.ready && !TARGET_KEYS.some((k) => sc.ready[k])) err.push('"ready" phải là phần tử dạng { text | contains | placeholder | label | css }.');
  if (!Array.isArray(sc.steps) || !sc.steps.length) return [...err, 'Thiếu "steps" (danh sách bước).'];
  if (sc.steps.length > 300) err.push('Quá 300 bước — tách phim hoặc bớt thao tác thừa.');
  sc.steps.forEach((st, i) => {
    const n = `Bước ${i + 1}`;
    if (!STEP_TYPES.includes(st?.do)) return err.push(`${n}: "do" phải là ${STEP_TYPES.join(' | ')}.`);
    if (['click', 'hover', 'expect'].includes(st.do) && !(st.target && TARGET_KEYS.some((k) => typeof st.target[k] === 'string' && st.target[k]))) err.push(`${n}: thiếu "target" { ${TARGET_KEYS.join(' | ')} }.`);
    if (st.do === 'type' && !String(st.text ?? '')) err.push(`${n}: "type" thiếu "text".`);
    if (st.do === 'key' && !String(st.key ?? '')) err.push(`${n}: "key" thiếu "key".`);
    if (st.do === 'goto' && !/^https?:\/\//i.test(st.url ?? '')) err.push(`${n}: "goto" thiếu "url" https://…`);
    if (st.caret != null && !['start', 'end', 'keep'].includes(st.caret)) err.push(`${n}: "caret" phải là start | end | keep.`);
    if (st.confirm) err.push(`${n}: không được có "confirm" — quay tự động không bấm nút gửi/xác nhận.`);
    if (st.do === 'click' && st.target?.text && isDanger(st.target.text)) err.push(`${n}: "${st.target.text}" là nút xoá/đăng xuất — quay tự động không bấm.`);
    if (st.do === 'click' && st.target?.text && isSendLabel(st.target.text)) err.push(`${n}: "${st.target.text}" là nút gửi/xác nhận — bộ quay sẽ chặn. Dừng kịch bản TRƯỚC nút đó (có thể "hover" để chỉ vào nút).`);
    if (st.line && lineIds && !lineIds.has(st.line)) err.push(`${n}: "line": "${st.line}" không có trong script.json.`);
  });
  if (lineIds && !sc.steps.some((s) => s.line)) err.push('Chưa bước nào ghi "line" (id câu lời đọc mà bước đó minh hoạ).');
  return err;
}

/** cửa sổ dò đường của phim: mở lại cửa sổ đã ghi trong stateFile nếu còn, không thì mở cửa sổ mới tại url */
export async function exploreTab({ profile, stateFile, url }) {
  const { port } = await launch({ profile, url: 'about:blank' });
  const st = (() => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } })();
  let tab = st.targetId ? (await pages(port)).find((p) => p.id === st.targetId) : null;
  let fresh = false;
  if (!tab) {
    tab = await openWindow(port, url || 'about:blank');
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify({ targetId: tab.id, openedAt: new Date().toISOString() }));
    fresh = true;
  }
  const cdp = await connect(tab.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: HELPER });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: 1, mobile: false });
  if (fresh) await sleep(4000);
  await evalIn(cdp, HELPER);
  return { cdp, tab, port };
}

/** đóng cửa sổ dò đường (trước khi quay thật) */
export async function closeExplore({ profile, stateFile }) {
  try {
    const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const { port } = await launch({ profile, url: 'about:blank' });
    if ((await pages(port)).some((p) => p.id === st.targetId)) await fetch(`http://127.0.0.1:${port}/json/close/${st.targetId}`).catch(() => {});
  } catch { /* chưa mở */ }
  fs.rmSync(stateFile, { force: true });
}

// ───── chờ TW đăng nhập (máy Châu 16/12: bấm Dựng phim khi Chrome quay chưa đăng nhập → AI thấy trang đăng nhập và dừng
// ngay, TW "chưa kịp đăng nhập đã báo hết hạn"). Ứng dụng tự kiểm TRƯỚC khi gọi AI: đang ở trang đăng nhập thì để cửa sổ
// dò đường mở ở đó và chờ TW đăng nhập (mặc định ≤ 15 phút), đăng nhập xong mới cho AI dò đường.
const LOGIN_PATH = /\/(log-?in|sign-?in|dang-?nhap|auth|sso|oauth2?|account\/log-?in)(\/|$|\?|#)/i;
/** trang đang mở có phải trang đăng nhập? info = { href, pw (có ô mật khẩu đang hiện), ready (document.readyState) } */
export function isLoginPage(info) {
  if (!info?.href || /^(about|chrome|edge):/i.test(info.href)) return true; // chưa tải xong trang phần mềm
  if (info.pw) return true;
  try { return LOGIN_PATH.test(new URL(info.href).pathname + '/'); } catch { return true; }
}
const LOGIN_PROBE = `(() => ({ href: location.href, ready: document.readyState,
  pw: [...document.querySelectorAll('input[type=password]')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) }))()`;

/** vòng chờ (tách riêng để test): check() → info; đã đăng nhập khi 2 lần đọc liên tiếp không phải trang đăng nhập. */
export async function untilLoggedIn(check, { timeoutMs = 15 * 60e3, interval = 2000, signal, onWait = () => {} } = {}) {
  const t0 = Date.now();
  let ok = 0, waited = false, last = null;
  for (;;) {
    if (signal?.aborted) throw Object.assign(new Error('Đã dừng'), { aborted: true });
    last = await check().catch(() => null);
    // trang chưa tải xong / cửa sổ vừa mở (about:blank): chưa kết luận — chỉ báo chờ khi quá 20 giây vẫn vậy
    const loaded = !!last?.href && last.ready === 'complete' && !/^(about|chrome|edge):/i.test(last.href);
    if (loaded && !isLoginPage(last)) { if (++ok >= 2) return { waited, info: last }; }
    else {
      ok = 0;
      if (!waited && (loaded || Date.now() - t0 > 20e3)) { waited = true; onWait(last ?? { href: '' }); }
    }
    if (Date.now() - t0 > timeoutMs) return { timeout: true, waited, info: last };
    await sleep(ok ? 1000 : interval);
  }
}

/** mở cửa sổ dò đường tại trang phần mềm; chưa đăng nhập thì chờ TW đăng nhập ngay trong cửa sổ đó. */
export async function waitLogin({ profile, stateFile, url, log = () => {}, onWait = () => {}, signal, timeoutMs } = {}) {
  let cdp = null;
  let unseen = ''; // cửa sổ Chrome đang ở phiên ẩn: chờ TW đăng nhập cũng vô ích → báo ngay
  const check = async () => {
    if (!cdp) { // cửa sổ dò đường (AI dùng lại qua stateFile) nhưng KHÔNG ép khung 1920×1080: TW đăng nhập ở cửa sổ bình thường
      const chrome = await launch({ profile, url: 'about:blank' });
      const { port } = chrome;
      unseen = chrome.unseen;
      const st = (() => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } })();
      let tab = st.targetId ? (await pages(port)).find((p) => p.id === st.targetId) : null;
      if (!tab) {
        tab = await openWindow(port, url || 'about:blank');
        fs.mkdirSync(path.dirname(stateFile), { recursive: true });
        fs.writeFileSync(stateFile, JSON.stringify({ targetId: tab.id, openedAt: new Date().toISOString() }));
      }
      cdp = await connect(tab.webSocketDebuggerUrl);
      cdp.send('Page.bringToFront').catch(() => {});
    }
    try { return await evalIn(cdp, LOGIN_PROBE); } catch (e) { try { cdp.close(); } catch { /* đã đóng */ } cdp = null; throw e; } // TW lỡ đóng cửa sổ → mở lại
  };
  try {
    const r = await untilLoggedIn(check, { timeoutMs, signal, onWait: (info) => {
      if (unseen) throw Object.assign(new Error(`Cần đăng nhập trong cửa sổ Chrome nhưng không hiện được cửa sổ. ${unseen}`), { status: 409 });
      log(`Phần mềm ${info.href ? `đang ở trang đăng nhập (${info.href.split('?')[0]})` : 'chưa mở được trang bắt đầu'}. Đăng nhập trong cửa sổ Chrome quay vừa mở (hồ sơ riêng của ứng dụng, khác Chrome thường ngày) — đăng nhập xong ứng dụng tự chạy tiếp.`);
      onWait(info);
    } });
    if (r.waited && !r.timeout && cdp && url) { // đăng nhập xong có thể dừng ở trang chủ: về trang bắt đầu cho AI
      await cdp.send('Page.navigate', { url }).catch(() => {});
      await sleep(4000);
    }
    return r;
  } finally { try { cdp?.close(); } catch { /* đã đóng */ } }
}

const fmtMoi = (r) => (r.moi.length ? [`Mới hiện ra sau thao tác gần nhất (danh sách sổ xuống, hộp mới mở…) — bấm bằng text="…":`, ...r.moi.map((l) => `  ${l}`)] : []);
const fmtXem = (r) => [
  `Trang: ${r.url}  (${r.title})`,
  `Ô đang nhận phím: ${r.focus}`,
  ...(r.dialog.length ? [`Hộp thoại đang mở: ${r.dialog.join(' | ')}`] : []),
  ...(r.toast.length ? [`Thông báo: ${r.toast.join(' | ')}`] : []),
  ...fmtMoi(r),
  `Phần tử (${r.items.length}${r.items.length >= 220 ? '+, dùng "xem <lọc>" để lọc' : ''}) — toạ độ @x,y trên khung ${SIZE.join('×')}:`,
  ...r.items.map((l) => `  ${l}`),
].join('\n');

/** lệnh dò đường (CLI). ctx: { profile, dir (thư mục quay của phim), url (trang bắt đầu), actionsFile, lineIds } */
export async function cli(sub, args, ctx) {
  const stateFile = path.join(ctx.dir, 'cua-so-do-duong.json');
  if (sub === 'kiem') {
    let sc;
    try { sc = JSON.parse(fs.readFileSync(ctx.actionsFile, 'utf8')); } catch (e) { return `LỖI: không đọc được ${ctx.actionsFile} (${e.message}).`; }
    const err = validateActions(sc, { lineIds: ctx.lineIds });
    return err.length ? `LỖI — sửa rồi chạy lại "quay kiem":\n- ${err.join('\n- ')}` : `ĐẠT: ${sc.steps.length} bước, ${new Set(sc.steps.map((s) => s.line).filter(Boolean)).size} câu có thao tác.`;
  }
  if (sub === 'dong') { await closeExplore({ profile: ctx.profile, stateFile }); return 'Đã đóng cửa sổ dò đường.'; }
  // giữ tiến trình sống tới khi xong (WebSocket của Node không giữ vòng lặp sự kiện). Mọi nhánh phải "return await":
  // "return promise" trong try thì finally đóng kết nối trước khi promise xong → Node thoát im lặng (đã gặp, bẫy #55)
  const keep = setInterval(() => {}, 1000);
  const { cdp } = await exploreTab({ profile: ctx.profile, stateFile, url: ctx.url }).catch((e) => { clearInterval(keep); throw e; });
  try {
    const after = async (msg) => {
      await sleep(900);
      const r = await evalIn(cdp, `${XEM}('')`);
      return [msg, `Trang: ${r.url}`, `Ô đang nhận phím: ${r.focus}`, ...(r.dialog.length ? [`Hộp thoại: ${r.dialog.join(' | ')}`] : []), ...(r.toast.length ? [`Thông báo: ${r.toast.join(' | ')}`] : []), ...fmtMoi(r)].join('\n');
    };
    const step = async (st) => {
      await evalIn(cdp, MOC);
      const rec = await runStep(cdp, st, 0, { allowSend: false, typeDelay: 15 });
      return rec.target ? `OK: ${st.do} "${rec.target.label}"${rec.warn ? ` (${rec.warn})` : ''}${rec.caret ? ` — ô soạn thảo: con trỏ gõ đặt ở ${rec.caret === 'end' ? 'CUỐI' : 'ĐẦU'} ô` : ''}` : `OK: ${st.do}`;
    };
    switch (sub) {
      case 'xem': return fmtXem(await evalIn(cdp, `${XEM}(${JSON.stringify(args.join(' '))})`));
      case 'bam': {
        const cr = args.find((a) => /^caret=/.test(a));
        const t = parseTarget(args.filter((a) => a !== cr));
        const caret = cr ? cr.slice(6).replace(/"/g, '') : undefined;
        const hit = await waitTarget(cdp, t, 8000);
        if (hit && isDanger(hit.label)) return `TỪ CHỐI: "${hit.label}" là nút xoá/đăng xuất — không bấm khi quay tự động.`;
        if (hit && isSendLabel(hit.label)) return `TỪ CHỐI: "${hit.label}" là nút gửi/xác nhận — dừng trước nút này (dùng "re" để chỉ vào).`;
        return await after(await step({ do: 'click', target: t, ...(caret ? { caret } : {}) }));
      }
      case 're': return await after(await step({ do: 'hover', target: parseTarget(args) }));
      case 'thay': { const hit = await waitTarget(cdp, parseTarget(args), 8000); return hit ? `CÓ: "${hit.label}" (${hit.count} phần tử khớp)` : `KHÔNG THẤY ${describe(parseTarget(args))} sau 8 giây.`; }
      case 'go': { if (!args.length) throw new Error('Thiếu chữ cần gõ.'); return await after(await step({ do: 'type', text: args.join(' ').replace(/\\n/g, '\n') })); }
      case 'phim': return await after(await step({ do: 'key', key: args[0], repeat: Math.max(1, +args[1] || 1) }));
      case 'doc': {
        const t = parseTarget(args);
        const r = await evalIn(cdp, `(() => { const h = window.__quay.find(${JSON.stringify(t)}); if (!h) return null; const e = window.__quay._found(); return { text: String(/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) ? e.value : e.innerText ?? '').slice(0, 3000), html: String(e.innerHTML ?? '').slice(0, 1500) }; })()`);
        return r ? `Chữ:\n${r.text}\n\nHTML (rút gọn):\n${r.html}` : `KHÔNG THẤY ${describe(t)}.`;
      }
      case 'chup': {
        const dir = path.join(ctx.dir, 'anh-do-duong');
        fs.mkdirSync(dir, { recursive: true });
        const name = (args[0] || `anh-${fs.readdirSync(dir).length + 1}`).replace(/[^\w.-]+/g, '-');
        const f = path.join(dir, name.endsWith('.png') ? name : `${name}.png`);
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(f, Buffer.from(shot.data, 'base64'));
        return `Ảnh: ${f}`;
      }
      case 'dau': case 'di': {
        const url = sub === 'dau' ? ctx.url : args[0];
        if (!/^https?:\/\//i.test(url ?? '')) throw new Error('Thiếu link (https://…).');
        await cdp.send('Page.navigate', { url });
        await sleep(4000);
        await evalIn(cdp, HELPER);
        return await after(`Đã mở ${url}`);
      }
      default: throw new Error('Lệnh quay: xem [lọc] | bam … | re … | thay … | go "chữ" | phim <phím> [lần] | doc … | chup [tên] | dau | di <url> | kiem | dong');
    }
  } finally { cdp.close(); clearInterval(keep); }
}
