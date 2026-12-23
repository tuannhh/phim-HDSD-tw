// Quay màn hình tự động (BẢN MẪU, nhánh Beta — chưa nối vào giao diện/pipeline).
// Ý tưởng: AI dò đường một lần → "kịch bản thao tác" (JSON) → máy PHÁT LẠI kịch bản trong Chrome riêng và quay:
// video sạch (không có lúc AI suy nghĩ, không bấm nhầm), nhịp dừng đều, quay lại không tốn token,
// kèm nhật ký thao tác có mốc giây để pipeline khớp lời/phóng to/con trỏ. Xem memory-bank/05 mục "Quay tự động".
//
//   node tools/quay/quay.mjs mo [url] [--ho-so <thư mục>]             mở Chrome riêng để TW đăng nhập (giữ cookie)
//   node tools/quay/quay.mjs chup [--ho-so <thư mục>] [--ra <file.png>] chụp tab đang mở (kiểm đã đăng nhập chưa)
//   node tools/quay/quay.mjs chay <kịch-bản.json> [--ho-so <thư mục>] [--ra <thư mục>] [--cho-gui] [--khong-con-tro]
//
// Quay bằng CDP Page.startScreencast: chỉ phần trang web, khung cố định (mặc định 1920×1080 qua giả lập kích thước),
// không dính thanh tab, cửa sổ khác hay thông báo Windows. Con trỏ + vòng bấm vẽ bằng lớp phủ trong trang
// (tắt bằng --khong-con-tro để pipeline tự vẽ từ nhật ký). Nút gửi/xác nhận bị CHẶN trừ khi bước có
// "confirm": true VÀ chạy với --cho-gui (TW đã đồng ý).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { isMain } from '../platform.mjs';
import { launch, running, pages, connect, openWindow } from './chrome.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
// nút làm việc không đảo ngược được — bấm phải có xác nhận của TW
// Khớp CẢ nhãn (không chỉ chữ đầu): "Gửi thư hàng loạt" chỉ mở trình 3 bước, không gửi — không chặn (thử 09/12)
export const SEND_RE = /^(gửi|gui|gửi thư|gửi ngay|gửi đi|gửi email|xác nhận|xac nhan|xác nhận gửi|xác nhận và gửi|send|send now|submit|đồng ý gửi)$/;
export const isSendLabel = (label) => SEND_RE.test(norm(label));

// chạy trong trang: tìm phần tử theo chữ hiển thị / placeholder / nhãn (aria-label, title, tooltip) / css,
// lớp phủ con trỏ và vòng bấm. Cài lại sau mỗi lần trang tải (addScriptToEvaluateOnNewDocument).
export const HELPER = `(() => {
  if (window.__quay && window.__quay.v === 6) return; // trang đang mở có bản cũ thì cài đè
  const norm = (s) => String(s ?? '').normalize('NFC').replace(/\\s+/g, ' ').trim().toLowerCase();
  const attrs = (e) => ['aria-label', 'title', 'data-tooltip', 'tooltip', 'placeholder', 'data-placeholder'].map((a) => e.getAttribute && e.getAttribute(a)).filter(Boolean);
  const shown = (e) => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0; };
  const deepest = (c) => c.filter((e) => !c.some((o) => o !== e && e.contains(o)));
  let found = null, clicked = null;
  // ô đang nhận phím có đúng là ô vừa bấm (hoặc nằm trong/chứa nó)? — bắt lỗi "gõ nhầm ô" khi trang tự dời con trỏ gõ.
  // Chỉ kiểm khi thứ vừa bấm là ô nhập chữ: bấm nút trên thanh công cụ (in đậm…) thì con trỏ gõ ở lại ô cũ là đúng.
  const editable = (e) => !!e && (e.matches('input,textarea,select,[contenteditable=""],[contenteditable="true"]') || e.isContentEditable || !!e.querySelector('input,textarea,[contenteditable="true"]'));
  function focusOk() {
    if (!clicked || !editable(clicked)) return true;
    const a = document.activeElement;
    if (!a || a === document.body) return false;
    return a === clicked || clicked.contains(a) || a.contains(clicked);
  }
  function focusName() { const a = document.activeElement; return a ? (attrs(a)[0] || a.tagName.toLowerCase()) : ''; }
  function find(spec) {
    let c;
    if (spec.css) c = [...document.querySelectorAll(spec.css)];
    else {
      const all = [...document.querySelectorAll('body *')].filter((e) => e.id !== '__quay_cursor');
      if (spec.placeholder) { const w = norm(spec.placeholder); c = all.filter((e) => norm(e.getAttribute('placeholder')) === w || norm(e.getAttribute('data-placeholder')) === w); }
      else if (spec.label) { const w = norm(spec.label); c = deepest(all.filter((e) => attrs(e).some((a) => norm(a) === w))); }
      // spec.hint (chỉ khi kiểm "ready"): tính cả chữ mờ gợi ý trong ô nhập — người nhìn thấy như chữ thường nhưng không nằm trong innerText
      else if (spec.text || spec.contains) {
        const w = norm(spec.text || spec.contains), hit = (s) => (spec.text ? norm(s) === w : norm(s).includes(w));
        c = deepest(all.filter((e) => hit(e.innerText) || (spec.hint && (hit(e.getAttribute('placeholder')) || hit(e.getAttribute('data-placeholder'))))));
      }
      else c = [];
    }
    c = c.filter(shown);
    const e = c[spec.nth ?? 0];
    if (!e) return null;
    found = e;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    const label = (attrs(e)[0] || e.innerText || e.value || '').trim().split('\\n')[0].slice(0, 80);
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), label, count: c.length };
  }
  let cur = null;
  function cursor() {
    if (cur && document.documentElement.contains(cur)) return cur;
    cur = document.createElement('div');
    cur.id = '__quay_cursor';
    cur.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transition:transform 600ms cubic-bezier(.4,0,.2,1);transform:translate(' + (innerWidth / 2) + 'px,' + (innerHeight / 2) + 'px)';
    cur.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M2 2 L2 21 L7.5 15.8 L11.3 24 L14.6 22.5 L10.9 14.5 L18.5 14.5 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(cur);
    return cur;
  }
  function move(x, y, ms) { const c = cursor(); c.style.transitionDuration = ms + 'ms'; c.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  function ripple(x, y) {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:' + (x - 20) + 'px;top:' + (y - 20) + 'px;width:40px;height:40px;border-radius:50%;border:3px solid rgba(37,99,235,.9);background:rgba(37,99,235,.15);z-index:2147483646;pointer-events:none;transition:transform 450ms ease-out,opacity 450ms ease-out;transform:scale(.3);opacity:1';
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => requestAnimationFrame(() => { d.style.transform = 'scale(1.3)'; d.style.opacity = '0'; }));
    setTimeout(() => d.remove(), 700);
  }
  // ô soạn thảo nhiều dòng (contenteditable): bấm vào GIỮA ô thì con trỏ gõ rơi vào dòng ở giữa — vd. sau chữ ký
  // "BÙI MINH TUẤN" (TW góp ý 09/12). Đặt con trỏ về đầu ô ("start", mặc định) hoặc cuối ô ("end").
  function caret(where) {
    const a = document.activeElement;
    const host = a && a.isContentEditable ? a : null;
    if (!host) return '';
    const sel = getSelection(), r = document.createRange();
    if (where === 'end') { r.selectNodeContents(host); r.collapse(false); }
    else {
      let n = host;
      while (n.firstChild && n.firstChild.nodeType === 1 && n.firstChild.tagName !== 'BR') n = n.firstChild;
      if (n.firstChild && n.firstChild.nodeType === 3) r.setStart(n.firstChild, 0); else r.setStart(n, 0);
      r.collapse(true);
    }
    sel.removeAllRanges(); sel.addRange(r);
    return where === 'end' ? 'end' : 'start';
  }
  window.__quay = { v: 6, caret, _found: () => found, find, move, ripple, focusOk, focusName, mark: () => { clicked = found; }, hide: () => { if (cur) cur.style.display = 'none'; } };
})()`;

const KEYS = { Enter: [13, '\r'], Tab: [9], Escape: [27], Backspace: [8], Delete: [46], Home: [36], End: [35], ArrowUp: [38], ArrowDown: [40], ArrowLeft: [37], ArrowRight: [39], PageUp: [33], PageDown: [34] };
// "#" gõ bằng Shift+3 như bàn phím thật (có keydown/keyup): ô soạn nội dung AMIS chỉ hiện gợi ý trường trộn khi có sự kiện phím
const HASH = [
  { type: 'keyDown', key: '#', code: 'Digit3', text: '#', unmodifiedText: '3', modifiers: 8, windowsVirtualKeyCode: 51, nativeVirtualKeyCode: 51 },
  { type: 'keyUp', key: '#', code: 'Digit3', modifiers: 8, windowsVirtualKeyCode: 51, nativeVirtualKeyCode: 51 },
];
const MODS = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, shift: 8 };

/** "ctrl+b", "Enter", "ctrl+Home" → các sự kiện phím CDP */
export function keyEvents(combo) {
  const parts = String(combo).split('+');
  const key = parts.pop();
  const modifiers = parts.reduce((m, p) => m | (MODS[p.toLowerCase()] ?? 0), 0);
  let vk, code, text;
  if (KEYS[key]) { [vk, text] = KEYS[key]; code = key; }
  else if (key.length === 1) {
    const up = key.toUpperCase();
    vk = up.charCodeAt(0);
    code = /[A-Z]/.test(up) ? `Key${up}` : /[0-9]/.test(up) ? `Digit${up}` : undefined;
    text = key;
  } else throw new Error(`Không hiểu phím "${combo}".`);
  if (modifiers & (MODS.ctrl | MODS.alt | MODS.meta)) text = undefined; // phím tắt: không gõ chữ
  const base = { modifiers, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  return [{ ...base, type: text ? 'keyDown' : 'rawKeyDown', ...(text ? { text, unmodifiedText: text } : {}) }, { ...base, type: 'keyUp' }];
}

/** khung hình (thời điểm theo giây) → MP4 khung cố định. Màn hình đứng yên thì Chrome không gửi khung mới: mỗi khung kéo dài tới khung sau. */
// Lấy mẫu lại thành khung cố định: mốc k/fps dùng khung mới nhất có t ≤ mốc. Chrome chỉ gửi khung khi màn hình
// đổi (lúc nhanh ~60/giây, lúc đứng yên không gửi). KHÔNG ghép bằng concat + duration: ảnh ngắn hơn 1/25 giây
// bị kéo dài, video dài hơn thời gian quay (thử 09/12: quay 54 giây ra 81 rồi 58,7 giây).
export function pickFrames(frames, end, fps = 30) {
  const out = [];
  let j = 0;
  const n = Math.max(1, Math.round(end * fps));
  for (let k = 0; k < n && frames.length; k++) {
    const t = k / fps;
    while (j + 1 < frames.length && frames[j + 1].t <= t) j++;
    out.push(j);
  }
  return out;
}

/** đưa ảnh JPEG theo đúng nhịp vào ffmpeg qua ống (image2pipe, khung cố định) */
function encode(frames, end, { out, fps = 30, W, H }) {
  return new Promise((ok, no) => {
    const ch = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
      '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:white,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-r', String(fps), '-movflags', '+faststart', 'video.mp4'], { cwd: out, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let err = '';
    ch.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    ch.on('error', no);
    ch.on('close', (c) => (c === 0 ? ok() : no(new Error(`ffmpeg lỗi (mã ${c}): ${err}`))));
    ch.stdin.on('error', () => {}); // ffmpeg thoát sớm: lỗi báo ở 'close'
    (async () => {
      let cache = [-1, null];
      for (const j of pickFrames(frames, end, fps)) {
        if (cache[0] !== j) cache = [j, fs.readFileSync(path.join(out, frames[j].file))];
        if (!ch.stdin.write(cache[1])) await new Promise((r) => ch.stdin.once('drain', r));
      }
      ch.stdin.end();
    })().catch(no);
  });
}

async function pickTab(port, url) {
  const list = await pages(port);
  let host = url ?? '';
  try { host = new URL(url).host; } catch { /* "misajsc" — tìm theo đoạn địa chỉ */ }
  return list.find((p) => host && p.url.includes(host)) ?? list[0];
}

export async function evalIn(cdp, expr) {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

export async function waitTarget(cdp, target, ms = 10000) {
  const t0 = Date.now();
  for (;;) {
    const hit = await evalIn(cdp, `window.__quay && window.__quay.find(${JSON.stringify(target)})`).catch(() => null);
    if (hit) return hit;
    if (Date.now() - t0 > ms) return null;
    await sleep(250);
  }
}

/** phần tử của bước đầu tiên cần tìm trên trang bắt đầu (null nếu kịch bản chuyển trang trước đó) */
export function firstTarget(sc) {
  for (const st of sc.steps ?? []) {
    if (st.do === 'goto') return null;
    if (['click', 'hover', 'expect'].includes(st.do)) return st.target ?? null;
  }
  return null;
}

/** trang đã sẵn sàng (đã đăng nhập) chưa. "ready" là chữ AI tự chọn và chưa từng được thử trên trang: không thấy nó mà
 *  phần tử của bước đầu tiên đã có (trang không còn ô mật khẩu) thì vẫn quay. Trả { ok, warn } */
export async function checkReady(cdp, sc, ms = 15000) {
  if (await waitTarget(cdp, { ...sc.ready, hint: true }, ms)) return { ok: true };
  const first = firstTarget(sc);
  const password = await evalIn(cdp, `[...document.querySelectorAll('input[type=password]')].some((e) => e.getBoundingClientRect().width > 0)`).catch(() => true);
  if (first && !password && await waitTarget(cdp, first, 3000)) return { ok: true, warn: `Không thấy ${describe(sc.ready)} nhưng nút của bước đầu tiên đã có trên trang — quay tiếp.` };
  return { ok: false };
}

export const describe = (t) => (t ? Object.entries(t).map(([k, v]) => `${k}="${v}"`).join(' ') : '');
export const stepLabel = (st) => `${st.do} ${describe(st.target)}${st.text ? ` "${st.text}"` : ''}${st.key ? ` ${st.key}` : ''}${st.note ? ` — ${st.note}` : ''}`;

/** làm MỘT bước của kịch bản thao tác trên tab đã cài HELPER (dùng chung khi quay và khi AI dò đường).
 *  Trả bản ghi { i, do, note, line, t, target, text, key, warn } — chưa có tEnd. Lỗi → Error có .step (và .blocked nếu là nút gửi). */
export async function runStep(cdp, st, i, { allowSend = false, now = () => 0, typeDelay = 55 } = {}) {
  const rec = { i: i + 1, do: st.do, note: st.note ?? '', ...(st.line ? { line: st.line } : {}), t: +now().toFixed(2) };
  if (st.do === 'click' || st.do === 'hover' || st.do === 'expect') {
    const hit = await waitTarget(cdp, st.target, st.timeout ?? 10000);
    if (!hit) throw Object.assign(new Error(`Bước ${i + 1}: không thấy ${describe(st.target)} trên trang — không đoán, dừng lại.`), { step: i + 1 });
    rec.target = hit;
    if (hit.count > 1) rec.warn = `có ${hit.count} phần tử khớp, đã chọn cái thứ ${(st.target.nth ?? 0) + 1}`;
    if (st.do === 'click' && (isSendLabel(hit.label) || st.confirm)) {
      if (!st.confirm || !allowSend) throw Object.assign(new Error(`Bước ${i + 1}: nút "${hit.label}" là thao tác gửi/xác nhận — dừng chờ TW đồng ý (bước phải có "confirm": true và chạy với --cho-gui).`), { step: i + 1, blocked: true });
    }
    if (st.do !== 'expect') {
      const ms = st.move ?? 700;
      await evalIn(cdp, `window.__quay.move(${hit.x}, ${hit.y}, ${ms})`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hit.x, y: hit.y });
      await sleep(ms + 150);
    }
    if (st.do === 'click') {
      rec.t = +now().toFixed(2); // mốc bấm thật
      await evalIn(cdp, `window.__quay.ripple(${hit.x}, ${hit.y})`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hit.x, y: hit.y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hit.x, y: hit.y, button: 'left', clickCount: 1 });
      await evalIn(cdp, 'window.__quay.mark()');
      // bấm vào ô soạn thảo nhiều dòng → con trỏ gõ về đầu ô (trừ khi bước ghi "caret": "end" | "keep")
      if ((st.caret ?? 'start') !== 'keep') {
        await sleep(120);
        const c = await evalIn(cdp, `window.__quay.caret(${JSON.stringify(st.caret ?? 'start')})`).catch(() => '');
        if (c) rec.caret = c;
      }
    }
  } else if (st.do === 'type') {
    if (!(await evalIn(cdp, 'window.__quay.focusOk()'))) {
      const at = await evalIn(cdp, 'window.__quay.focusName()');
      throw Object.assign(new Error(`Bước ${i + 1}: ô đang nhận phím ("${at}") không phải ô vừa bấm — trang đã tự dời con trỏ gõ, dừng để khỏi gõ nhầm ô.`), { step: i + 1 });
    }
    const delay = st.delay ?? typeDelay;
    for (const ch of Array.from(String(st.text).normalize('NFC'))) {
      if (ch === '\n') for (const e of keyEvents('Enter')) await cdp.send('Input.dispatchKeyEvent', e);
      else if (ch === '#') for (const e of HASH) await cdp.send('Input.dispatchKeyEvent', e); // phím thật: AMIS bắt "##" theo sự kiện phím
      else await cdp.send('Input.insertText', { text: ch });
      await sleep(delay);
    }
    rec.text = st.text;
  } else if (st.do === 'key') {
    const times = Math.max(1, st.repeat ?? 1); // "repeat": 16 — xoá từng chữ cho người xem thấy
    for (let k = 0; k < times; k++) {
      for (const e of keyEvents(st.key)) await cdp.send('Input.dispatchKeyEvent', e);
      if (times > 1) await sleep(st.delay ?? 60);
    }
    rec.key = times > 1 ? `${st.key} ×${times}` : st.key;
  } else if (st.do === 'wait') {
    await sleep((st.s ?? 1) * 1000);
  } else if (st.do === 'goto') {
    await cdp.send('Page.navigate', { url: st.url });
    await sleep(3000);
  } else throw new Error(`Bước ${i + 1}: không hiểu thao tác "${st.do}".`);
  return rec;
}


/** phát lại kịch bản và quay. Trả { video, log, error } */
export async function record(script, { profile, out, allowSend = false, showCursor = true, keepFrames = false, newWindow = false, log = console.log, signal } = {}) {
  const sc = typeof script === 'string' ? JSON.parse(fs.readFileSync(script, 'utf8')) : script;
  const [W, H] = sc.size ?? [1920, 1080];
  const PAUSE = (sc.pause ?? 2) * 1000;
  fs.mkdirSync(path.join(out, 'khung'), { recursive: true });
  const { port } = await launch({ profile, url: sc.url ?? 'about:blank' });
  // newWindow: cửa sổ riêng cho lần quay này (quay song song nhiều phim trong cùng hồ sơ), đóng khi xong
  const tab = newWindow ? await openWindow(port) : await pickTab(port, sc.url);
  if (!tab) throw new Error('Chrome không có tab nào.');
  const cdp = await connect(tab.webSocketDebuggerUrl);
  const result = { script: sc.name ?? '', url: sc.url ?? '', size: [W, H], startedAt: new Date().toISOString(), video: 'video.mp4', steps: [], error: null };
  const frames = [];
  let t0 = 0, recording = false, n = 0;
  const now = () => (Date.now() - t0) / 1000;
  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.bringToFront').catch(() => {}); // cửa sổ bị che thì Chrome có thể bớt vẽ khung → video giật
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: HELPER });
    // tệp tải về trong lúc quay (vd. "Tải tệp mẫu") vào <thư mục quay>/tai-ve, ghi tên vào nhật ký
    const dl = path.join(out, 'tai-ve');
    await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }).catch(() => {});
    cdp.on('Page.downloadWillBegin', ({ suggestedFilename }) => { (result.downloads ??= []).push({ file: `tai-ve/${suggestedFilename}`, t: recording ? +now().toFixed(2) : null }); });
    if (sc.url && !tab.url.startsWith(sc.url)) {
      log(`Mở ${sc.url}`);
      await cdp.send('Page.navigate', { url: sc.url });
      await sleep(4000);
    }
    await evalIn(cdp, HELPER);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await sleep(1500);
    if (sc.ready) { // trang đã sẵn sàng (đã đăng nhập) chưa — kiểm TRƯỚC khi quay
      const ready = await checkReady(cdp, sc);
      if (!ready.ok) {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(out, 'chua-san-sang.png'), Buffer.from(shot.data, 'base64'));
        throw new Error(`Trang chưa sẵn sàng (chưa đăng nhập?): không thấy ${describe(sc.ready)}. Ảnh: chua-san-sang.png`);
      }
      if (ready.warn) log(`  ! ${ready.warn}`);
    }
    if (!showCursor) await evalIn(cdp, 'window.__quay.hide()');
    cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      if (!recording) return;
      const file = `khung/${String(++n).padStart(6, '0')}.jpg`;
      fs.writeFileSync(path.join(out, file), Buffer.from(data, 'base64'));
      frames.push({ t: now(), file });
    });
    t0 = Date.now();
    recording = true;
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
    log('Đang quay…');
    await sleep(sc.holdStart ?? 3000);
    for (const [i, st] of (sc.steps ?? []).entries()) {
      if (signal?.aborted) throw Object.assign(new Error('Đã dừng'), { step: i + 1 });
      log(`  ${String(i + 1).padStart(2)}. ${stepLabel(st)}`);
      const rec = await runStep(cdp, st, i, { allowSend, now, typeDelay: sc.typeDelay ?? 55 });
      rec.tEnd = +now().toFixed(2);
      result.steps.push(rec);
      if (st.do !== 'wait') await sleep(st.pause != null ? st.pause * 1000 : PAUSE);
    }
    await sleep(sc.holdEnd ?? 3000);
  } catch (e) {
    result.error = { message: e.message, step: e.step ?? null, blocked: !!e.blocked, at: recording ? +now().toFixed(2) : null };
    log(`  ! ${e.message}`);
    try {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(out, `loi-buoc-${e.step ?? 0}.png`), Buffer.from(shot.data, 'base64'));
    } catch { /* tab đã đóng */ }
  } finally {
    const end = recording ? now() : 0;
    recording = false;
    await cdp.send('Page.stopScreencast').catch(() => {});
    await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
    await evalIn(cdp, 'window.__quay && window.__quay.hide()').catch(() => {});
    cdp.close();
    if (newWindow) await tab.close();
    result.duration = +end.toFixed(2);
    result.frames = frames.length;
    if (frames.length) {
      fs.writeFileSync(path.join(out, 'khung.json'), JSON.stringify(frames));
      log(`Ghép ${frames.length} khung hình → video.mp4`);
      await encode(frames, end, { out, W, H });
      if (!keepFrames) { fs.rmSync(path.join(out, 'khung'), { recursive: true, force: true }); fs.rmSync(path.join(out, 'khung.json'), { force: true }); } // ~350 KB/khung
    }
    fs.writeFileSync(path.join(out, 'thao-tac.json'), `${JSON.stringify(result, null, 1)}\n`);
  }
  return result;
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const cmd = argv[0];
  const rest = argv.slice(1).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && ['--ho-so', '--ra'].includes(all[i - 1])));
  const profile = path.resolve(opt('--ho-so') ?? process.env.PHIM_QUAY_PROFILE ?? path.join(process.cwd(), 'data', '.chrome-quay'));
  try {
    if (cmd === 'mo') {
      const r = await launch({ profile, url: rest[0] ?? 'about:blank' });
      console.log(`Chrome quay ${r.reused ? 'đang mở sẵn' : 'đã mở'} (hồ sơ ${profile}, cổng ${r.port}). Đăng nhập phần mềm trong cửa sổ này.`);
    } else if (cmd === 'chup') {
      const port = await running(profile);
      if (!port) throw new Error('Chrome quay chưa mở — chạy "mo" trước.');
      const tab = await pickTab(port, rest[0]);
      const cdp = await connect(tab.webSocketDebuggerUrl);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      cdp.close();
      const f = path.resolve(opt('--ra') ?? 'chup.png');
      fs.writeFileSync(f, Buffer.from(shot.data, 'base64'));
      console.log(`${tab.url}\n→ ${f}`);
    } else if (cmd === 'chay' && rest[0]) {
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
      const out = path.resolve(opt('--ra') ?? path.join('output', 'quay', stamp));
      const r = await record(path.resolve(rest[0]), { profile, out, allowSend: argv.includes('--cho-gui'), showCursor: !argv.includes('--khong-con-tro'), keepFrames: argv.includes('--giu-khung'), newWindow: argv.includes('--cua-so-moi') });
      console.log(`${r.error ? 'Dừng' : 'Xong'}: ${r.steps.length} bước, ${r.duration}s, ${r.frames} khung → ${out}`);
      process.exitCode = r.error ? 2 : 0;
    } else {
      console.log('Dùng: node tools/quay/quay.mjs mo [url] | chup [--ra file.png] | chay <kịch-bản.json> [--ra thư-mục] [--cho-gui] [--khong-con-tro]   (thêm --ho-so <thư mục hồ sơ Chrome>)');
      process.exitCode = 1;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
