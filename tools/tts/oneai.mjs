// Beta 22/12 — lời đọc bằng AMIS OneAI AI Studio (nhân viên MISA được phép dùng).
// Ứng dụng điều khiển trang "Chuyển văn bản thành giọng nói" trong một Chrome hồ sơ riêng cho OneAI (data/chrome-oneai,
// tách khỏi Chrome quay vì Chrome quay đăng nhập tài khoản demo): TW đăng nhập tài khoản MISA MỘT lần trong cửa sổ đó (AI không nhập mật khẩu); chưa đăng nhập thì ứng dụng chờ,
// đăng nhập xong tự về trang tạo voice (do-duong.waitLogin). Mọi lệnh gọi API chạy NGAY TRONG trang (fetch cùng nguồn,
// cookie của phiên đăng nhập) — ứng dụng không đọc, không lưu cookie/mật khẩu.
// Danh sách giọng: POST /oneai/g1/api/business/v1/text-to-speech/voice-list/all, body {} →
//   SystemVoices (giọng OneAI/MISA), GoogleVoices (Google Gemini TTS), CloneVoices (giọng clone của tài khoản).
import fs from 'node:fs';
import path from 'node:path';
import { launch, pages, connect } from '../quay/chrome.mjs';
import { evalIn } from '../quay/quay.mjs';
import { waitLogin } from '../quay/do-duong.mjs';
import { dataDir } from '../config.mjs';

export const ONEAI_TTS_URL = 'https://misajsc.amis.vn/oneai/ai-studio/text-to-speech';
export const ONEAI_VIDEO_URL = 'https://misajsc.amis.vn/oneai/ai-studio/generate-video';
const API = '/oneai/g1/api/business/v1';
export const GROUPS = { oneai: 'Giọng OneAI', google: 'Giọng Google', clone: 'Giọng của tôi (clone trên OneAI)' };

const dir = () => path.join(dataDir(), 'oneai');
/** hồ sơ Chrome RIÊNG cho OneAI (khác Chrome quay): TW đăng nhập OneAI bằng tài khoản nhân viên MISA, còn Chrome quay
 *  đăng nhập tài khoản demo của sản phẩm — đổi tài khoản demo không làm mất phiên OneAI và ngược lại */
export const oneaiProfile = () => process.env.PHIM_ONEAI_PROFILE || path.join(dataDir(), 'chrome-oneai');
const stateFile = () => path.join(dir(), 'cua-so.json');
const voicesFile = () => path.join(dir(), 'voices.json');
const bad = (m, extra = {}) => Object.assign(new Error(m), { status: 409, ...extra });

/** giọng trả về từ trang → dạng gọn cho form. Giọng clone chưa xử lý xong (Status khác 1/"done") vẫn liệt kê nhưng ghi chú */
export function normalizeVoices(j) {
  const G = ['nữ', 'nam'];
  const one = (v, group) => {
    const name = String(v.NameVoice ?? v.Name ?? '').trim();
    const bits = [G[v.Gender] ? `Giọng ${G[v.Gender]}` : '', v.Region ?? '', group === 'clone' ? '' : v.Domain ?? '', v.ShortDescription ?? ''].filter(Boolean);
    return { id: String(v.Id), type: v.TypeVoice ?? null, name, group, gender: v.Gender === 1 ? 'nam' : v.Gender === 0 ? 'nu' : '', region: v.Region ?? '', lang: v.Language ?? '', model: v.ModelCode ?? null, desc: bits.join(' · '), styles: Array.isArray(v.Styles) ? v.Styles.slice(0, 20) : undefined };
  };
  const vi = (v) => !v.Language || /^vi$|Việt/i.test(v.Language);
  return [
    ...(j?.SystemVoices ?? []).filter(vi).map((v) => one(v, 'oneai')),
    ...(j?.GoogleVoices ?? []).filter(vi).map((v) => one(v, 'google')),
    ...(j?.CloneVoices ?? []).map((v) => one(v, 'clone')),
  ].filter((v) => v.id && v.name);
}

export const cachedVoices = () => { try { return JSON.parse(fs.readFileSync(voicesFile(), 'utf8')); } catch { return { voices: [], at: null }; } };

/** mở trang tạo voice trong Chrome OneAI (chờ TW đăng nhập nếu cần) → { cdp } đang ở trang tạo voice */
export async function openPage({ log = () => {}, signal, timeoutMs } = {}) {
  fs.mkdirSync(dir(), { recursive: true });
  const r = await waitLogin({ profile: oneaiProfile(), stateFile: stateFile(), url: ONEAI_TTS_URL, signal, timeoutMs,
    log: (m) => log(m.replace('Phần mềm', 'OneAI').replace('cửa sổ Chrome quay vừa mở (hồ sơ riêng của ứng dụng, khác Chrome thường ngày)', 'cửa sổ Chrome OneAI vừa mở (hồ sơ riêng của ứng dụng cho OneAI)')) });
  if (r.timeout) throw bad('Chưa đăng nhập OneAI: đăng nhập tài khoản MISA trong cửa sổ Chrome OneAI đang mở, rồi thử lại.', { code: 'oneai-login' });
  const { port } = await launch({ profile: oneaiProfile(), url: 'about:blank' });
  const st = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  const tab = (await pages(port)).find((p) => p.id === st.targetId);
  if (!tab) throw bad('Cửa sổ Chrome OneAI vừa bị đóng — thử lại.');
  const cdp = await connect(tab.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  const href = await evalIn(cdp, 'location.href');
  if (!href.startsWith(ONEAI_TTS_URL)) { await cdp.send('Page.navigate', { url: ONEAI_TTS_URL }); await new Promise((ok) => setTimeout(ok, 4000)); }
  return { cdp };
}

/** gọi API của OneAI ngay trong trang (cookie của phiên đăng nhập); lỗi 401/403 = hết phiên */
export async function callInPage(cdp, method, p, body) {
  const r = await evalIn(cdp, `(async () => { const r = await fetch(${JSON.stringify(API + p)}, { method: ${JSON.stringify(method)}, credentials: 'include',
    headers: { 'Content-Type': 'application/json', DeviceName: 'Web', 'x-culture': 'vi' }, ${body === undefined ? '' : `body: ${JSON.stringify(JSON.stringify(body))},`} });
    let j = null; try { j = await r.json(); } catch {} return { status: r.status, j }; })()`);
  if (r.status === 401 || r.status === 403) throw bad('Phiên đăng nhập OneAI đã hết: đăng nhập lại trong cửa sổ Chrome OneAI rồi thử lại.', { code: 'oneai-login' });
  if (r.status >= 400) throw bad(`OneAI trả lỗi ${r.status}${r.j?.Message || r.j?.message ? `: ${r.j.Message || r.j.message}` : ''}.`);
  return r.j;
}

/** danh sách giọng (mở Chrome OneAI, chờ đăng nhập nếu cần), lưu bản nhớ cho form */
export async function voices({ log, signal, timeoutMs } = {}) {
  const { cdp } = await openPage({ log, signal, timeoutMs });
  try {
    const list = normalizeVoices(await callInPage(cdp, 'POST', '/text-to-speech/voice-list/all', {}));
    if (!list.length) throw bad('OneAI không trả giọng tiếng Việt nào — mở trang tạo voice kiểm tra lại.');
    const out = { voices: list, at: new Date().toISOString() };
    fs.writeFileSync(voicesFile(), JSON.stringify(out, null, 1));
    return out;
  } finally { try { cdp.close(); } catch { /* đã đóng */ } }
}

/** mở cửa sổ Chrome OneAI tại trang tạo voice để TW đăng nhập (không chờ) */
export async function openLogin() {
  const r = await launch({ profile: oneaiProfile(), url: ONEAI_TTS_URL });
  return { opened: true, reused: !!r.reused, url: ONEAI_TTS_URL };
}

/** bước lời đọc bằng OneAI — chờ thử một lần chuyển đổi thật trên trang để biết cách trang trả file âm thanh */
export async function voiceFromOneai() {
  throw bad('Lời đọc bằng OneAI chưa dựng xong ở bản Beta này (đang chờ thử chuyển đổi trên trang OneAI). Tạm thời chọn Máy đọc (VieNeu) hoặc Voice thu sẵn.');
}
