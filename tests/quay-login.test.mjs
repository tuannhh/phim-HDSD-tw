// Beta — AI quay: chờ TW đăng nhập phần mềm trong Chrome quay trước khi AI dò đường (máy Châu 16/12: chưa kịp đăng nhập
// đã báo "chưa đăng nhập (hoặc đã hết phiên)"). tools/quay/do-duong.mjs isLoginPage / untilLoggedIn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLoginPage, untilLoggedIn } from '../tools/quay/do-duong.mjs';

const page = (href, pw = false) => ({ href, pw, ready: 'complete' });

test('nhận ra trang đăng nhập: đường dẫn login, ô mật khẩu, trang trống', () => {
  assert.equal(isLoginPage(page('https://misajsc.amis.vn/login/?ReturnUrl=%2Fcalendar%2F')), true);
  assert.equal(isLoginPage(page('https://id.misa.vn/sign-in?x=1')), true);
  assert.equal(isLoginPage(page('https://app.example.vn/dang-nhap')), true);
  assert.equal(isLoginPage(page('https://misajsc.amis.vn/calendar/', true)), true); // hộp đăng nhập lại hiện trên trang
  assert.equal(isLoginPage(page('about:blank')), true);
  assert.equal(isLoginPage(page('https://misajsc.amis.vn/calendar/')), false);
  assert.equal(isLoginPage(page('https://misajsc.amis.vn/mail/inbox/loginhistory')), false); // chỉ chứa chữ "login"
});

test('đã đăng nhập sẵn: không chờ, không báo', async () => {
  let waits = 0;
  const r = await untilLoggedIn(async () => page('https://misajsc.amis.vn/calendar/'), { interval: 5, onWait: () => waits++ });
  assert.equal(r.waited, false);
  assert.equal(r.timeout, undefined);
  assert.equal(waits, 0);
});

test('đang ở trang đăng nhập: báo một lần, chờ tới khi TW đăng nhập xong', async () => {
  const seq = [page('https://misajsc.amis.vn/login/'), page('https://misajsc.amis.vn/login/', true), null /* cửa sổ bị đóng */,
    { href: 'https://misajsc.amis.vn/calendar/', pw: false, ready: 'loading' }, page('https://misajsc.amis.vn/calendar/')];
  let i = 0, waits = 0;
  const r = await untilLoggedIn(async () => { const v = seq[Math.min(i++, seq.length - 1)]; if (!v) throw new Error('Tab Chrome đã đóng.'); return v; },
    { interval: 5, onWait: () => waits++ });
  assert.equal(r.waited, true);
  assert.equal(r.timeout, undefined);
  assert.equal(waits, 1);
  assert.equal(r.info.href, 'https://misajsc.amis.vn/calendar/');
});

test('quá giờ chờ: trả timeout (bước quay báo lỗi kèm cách xử lý)', async () => {
  const r = await untilLoggedIn(async () => page('https://misajsc.amis.vn/login/'), { interval: 5, timeoutMs: 30 });
  assert.equal(r.timeout, true);
  assert.equal(r.waited, true);
});

test('bấm Dừng trong lúc chờ: dừng ngay', async () => {
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 20);
  await assert.rejects(untilLoggedIn(async () => page('https://misajsc.amis.vn/login/'), { interval: 5, signal: ctrl.signal }), (e) => e.aborted === true);
});

test('giữ phiên đăng nhập khi đóng Chrome/tắt máy: hồ sơ bật "Tiếp tục từ chỗ đã dừng", giữ thiết lập khác', async () => {
  const { keepSession } = await import('../tools/quay/chrome.mjs');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-prof-'));
  try {
    assert.equal(keepSession(prof), true);
    const f = path.join(prof, 'Default', 'Preferences');
    assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).session.restore_on_startup, 1);
    fs.writeFileSync(f, JSON.stringify({ profile: { name: 'Quay' }, session: { restore_on_startup: 5, x: 1 } }));
    keepSession(prof);
    const p = JSON.parse(fs.readFileSync(f, 'utf8'));
    assert.deepEqual([p.profile.name, p.session.restore_on_startup, p.session.x], ['Quay', 1, 1]);
    assert.equal(keepSession(prof), false);
  } finally { fs.rmSync(prof, { recursive: true, force: true }); }
});
