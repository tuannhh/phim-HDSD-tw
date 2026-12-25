// Chrome riêng để quay màn hình (bản mẫu, Beta): mở Chrome/Edge có sẵn trên máy với hồ sơ riêng của ứng dụng
// (TW đăng nhập phần mềm một lần, cookie giữ trong hồ sơ này, không đụng trình duyệt thường ngày) và bật cổng gỡ lỗi
// (CDP) chỉ nghe 127.0.0.1. Ứng dụng điều khiển trang và quay khung hình qua CDP — không cần cài thêm gì.
// Không dùng thư viện ngoài: WebSocket có sẵn trong Node ≥ 22.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { IS_WIN } from '../platform.mjs';
import { hidden, hasDesktop, listenerHidden, openOnDesktop, commandLine, NO_USER } from '../desktop.mjs';

/** Chrome trước, không có thì Edge (máy Windows nào cũng có Edge). PHIM_CHROME ghi đè. */
export function findBrowser() {
  const env = process.env;
  const list = [
    env.PHIM_CHROME,
    ...(IS_WIN ? [
      path.join(env.PROGRAMFILES ?? 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
      path.join(env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
      path.join(env.PROGRAMFILES ?? 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
    ] : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']),
  ].filter(Boolean);
  const hit = list.find((f) => fs.existsSync(f));
  if (!hit) throw new Error('Không tìm thấy Chrome hoặc Edge trên máy.');
  return hit;
}

const portFile = (profile) => path.join(profile, 'DevToolsActivePort');

async function version(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1500) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** cổng CDP của Chrome đang chạy với hồ sơ này (null nếu chưa chạy) */
export async function running(profile) {
  let port;
  try { port = +fs.readFileSync(portFile(profile), 'utf8').split(/\r?\n/)[0]; } catch { return null; }
  return port && (await version(port)) ? port : null;
}

/** Beta 22/12: giữ phiên đăng nhập khi TW đóng Chrome quay hoặc tắt máy. Trang nào lưu đăng nhập bằng cookie "phiên"
 *  (không có hạn) thì Chrome xoá khi đóng — trừ khi hồ sơ bật "Tiếp tục từ chỗ đã dừng" (restore_on_startup = 1).
 *  Chỉ sửa khi Chrome của hồ sơ chưa chạy (Chrome ghi đè Preferences lúc thoát). */
export function keepSession(profile) {
  const f = path.join(profile, 'Default', 'Preferences');
  let p = {};
  try { p = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* hồ sơ mới */ }
  if (p.session?.restore_on_startup === 1) return false;
  p.session = { ...p.session, restore_on_startup: 1 };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(p));
  return true;
}

/** đóng hẳn Chrome của một hồ sơ (qua CDP) rồi chờ nó nhả cổng */
async function quit(profile, port) {
  try {
    const b = await connect((await version(port)).webSocketDebuggerUrl);
    b.send('Browser.close').catch(() => {});
  } catch { /* đã đóng */ }
  for (let i = 0; i < 40 && (await running(profile)); i++) await new Promise((r) => setTimeout(r, 250));
  await new Promise((r) => setTimeout(r, 1000)); // chờ Chrome nhả khoá hồ sơ
}

/** mở Chrome với hồ sơ riêng (đang mở thì dùng lại), trả { port, reused, unseen }.
 *  unseen khác rỗng = máy chủ ở phiên ẩn và không đưa được cửa sổ lên màn hình (vẫn chạy ngầm được việc không cần người). */
export async function launch({ profile, url = 'about:blank' }) {
  let have = await running(profile);
  let unseen = '';
  // Chrome còn mở ở phiên ẩn (bản cũ, hoặc mở lúc chưa ai đăng nhập): đóng để mở lại lên màn hình
  if (have && hidden() && (await listenerHidden(have))) {
    if (await hasDesktop()) { await quit(profile, have); have = null; } else unseen = NO_USER;
  }
  if (have) return { port: have, reused: true, unseen };
  fs.mkdirSync(profile, { recursive: true });
  try { keepSession(profile); } catch { /* không ghi được thì vẫn mở */ }
  fs.rmSync(portFile(profile), { force: true });
  const args = [
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
    '--no-first-run', '--no-default-browser-check', '--disable-default-apps',
    // cửa sổ bị che hoặc thu nhỏ vẫn vẽ trang → vẫn có khung hình để quay
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
    '--force-device-scale-factor=1', '--window-size=1600,960',
    url,
  ];
  let shown = false;
  if (hidden()) {
    try { shown = await openOnDesktop(findBrowser(), commandLine(args)); if (!shown) unseen = NO_USER; } catch (e) { unseen = e.message; }
  }
  if (!shown) {
    const ch = spawn(findBrowser(), args, { detached: true, stdio: 'ignore', windowsHide: false });
    ch.unref();
  }
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const port = await running(profile);
    if (port) return { port, reused: false, unseen };
  }
  throw new Error('Chrome đã mở nhưng chưa bật cổng điều khiển (DevToolsActivePort). Đóng hết cửa sổ Chrome của hồ sơ quay rồi thử lại.');
}

/** mở cửa sổ MỚI (không phải tab: tab nền không có khung hình) cho một lần quay — nhiều lần quay chạy song song
 *  trong cùng hồ sơ, mỗi lần một cửa sổ. Trả { id, webSocketDebuggerUrl, url, close() } */
export async function openWindow(port, url = 'about:blank') {
  const v = await version(port);
  if (!v) throw new Error('Chrome quay không phản hồi.');
  const b = await connect(v.webSocketDebuggerUrl);
  try {
    const { targetId } = await b.send('Target.createTarget', { url, newWindow: true });
    const t = (await pages(port)).find((p) => p.id === targetId);
    if (!t) throw new Error('Không mở được cửa sổ quay mới.');
    return { ...t, close: () => fetch(`http://127.0.0.1:${port}/json/close/${targetId}`).catch(() => {}) };
  } finally { b.close(); }
}

/** đưa cửa sổ tại trang url lên trước cho TW thấy (Chrome đang chạy thì launch không mở gì thêm): dùng tab cùng máy chủ,
 *  không còn thì mở cửa sổ mới. Windows không cho tiến trình nền giành tiêu điểm nên thu nhỏ rồi mở lại cửa sổ. */
export async function showWindow(port, url = 'about:blank') {
  const host = (u) => { try { return new URL(u).host; } catch { return ''; } };
  const tab = (host(url) && (await pages(port)).find((p) => host(p.url) === host(url))) || await openWindow(port, url);
  const b = await connect((await version(port)).webSocketDebuggerUrl);
  try {
    const { windowId } = await b.send('Browser.getWindowForTarget', { targetId: tab.id });
    await b.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
    await b.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await b.send('Target.activateTarget', { targetId: tab.id });
  } finally { b.close(); }
  return tab;
}

/** các tab đang mở */
export async function pages(port) {
  const r = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
  return (await r.json()).filter((t) => t.type === 'page');
}

/** kết nối CDP tới một tab: send(method, params), on(event, fn), close() */
export async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('Không kết nối được tới tab Chrome.')); });
  let id = 0;
  const wait = new Map();
  const subs = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && wait.has(msg.id)) {
      const { ok, no, method } = wait.get(msg.id);
      wait.delete(msg.id);
      if (msg.error) no(new Error(`${method}: ${msg.error.message}`)); else ok(msg.result);
    } else if (msg.method) for (const fn of subs.get(msg.method) ?? []) fn(msg.params);
  };
  ws.onclose = () => { for (const { no } of wait.values()) no(new Error('Tab Chrome đã đóng.')); wait.clear(); };
  return {
    send: (method, params = {}) => new Promise((ok, no) => { const i = ++id; wait.set(i, { ok, no, method }); ws.send(JSON.stringify({ id: i, method, params })); }),
    on: (ev, fn) => { if (!subs.has(ev)) subs.set(ev, []); subs.get(ev).push(fn); },
    close: () => ws.close(),
  };
}
