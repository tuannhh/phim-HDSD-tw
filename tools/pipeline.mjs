// Quy trình dựng phim (dùng chung cho trang web, Telegram và CLI):
//   nhận nguồn → phân tích video → kịch bản → [lời đọc VieNeu ‖ AI lập kế hoạch hình] → dựng timeline → render
//   → xuất bản (Google Drive, Vimeo, YouTube — kèm ảnh thumbnail nếu có)
// Lời đọc và kế hoạch hình chạy SONG SONG (VieNeu dùng CPU/GPU, Claude chạy trên mây) → tiết kiệm vài phút mỗi phim.
import fs from 'node:fs';
import path from 'node:path';
import { P, readJSON, writeJSON, exists } from './lib.mjs';
import * as films from './films.mjs';
import * as assets from './assets.mjs';
import { ingest, gatherScripts, pathSourceFiles } from './steps/ingest.mjs';
import { analyze } from './steps/analyze.mjs';
import * as script from './steps/script.mjs';
import { voice } from './steps/voice.mjs';
import { plan, fix, check, attachNote, keepScope } from './steps/plan.mjs';
import { build } from './steps/timeline.mjs';
import { swapRecordings } from './steps/swap.mjs';
import * as render from './steps/render.mjs';
import * as drive from './web/drive.mjs';
import * as sheets from './web/sheets.mjs';
import { filmTime, markRendered } from './jobs.mjs';
import { VERSION } from './channel.mjs';
import * as vimeo from './web/vimeo.mjs';
import * as youtube from './web/youtube.mjs';
import * as thumb from './thumb.mjs';
import * as ai from './ai.mjs';
import * as versions from './versions.mjs';
import { kindOf, brandFor, publishTitles, isScenes } from './kinds.mjs';
import * as director from './creative/director.mjs';
import * as materials from './creative/materials.mjs';
import * as gen from './creative/generate.mjs';
import * as adRules from './ad-rules.mjs';
import { assertClean } from './ad-gate.mjs';
import * as quayStep from './steps/quay.mjs';

const noop = () => {};

/** chạy 2 việc song song; một việc lỗi → dừng việc kia */
async function both(a, b, signal) {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    return await Promise.all([a(ctrl.signal).catch((e) => { ctrl.abort(); throw e; }), b(ctrl.signal).catch((e) => { ctrl.abort(); throw e; })]);
  } finally { signal?.removeEventListener('abort', stop); }
}

async function timeline(slug, { keepSlots = null, log = noop } = {}) {
  const film = films.get(slug);
  const brand = await assets.ensure(log);
  const r = isScenes(film) ? await director.buildTimeline(slug, { brand, keepSlots }) : build(slug, { brand: brandFor(film, brand), src: film.video, keepSlots });
  log(`Timeline: ${r.lines.length} câu, phim dài ${r.total.toFixed(1)} giây (${kindOf(film).intro ? 'cả intro/outro' : 'cả outro'}).`);
  return r;
}

/** render + chép ra thư mục đầu ra + lưu vào lịch sử bản dựng (why: việc nào tạo ra bản này, góp ý nếu có) + xuất bản tự động */
async function finish(slug, { log, signal, step, audioOnly = false, why = { action: 'make' } }) {
  step('Render phim');
  const t0 = Date.now();
  const final = await render.video(slug, { log, signal, audioOnly });
  const out = versions.deliver(slug, final, log);
  markRendered();
  const tl = readJSON(P(slug).timeline);
  const done = { duration: +tl.total.toFixed(1), renderSeconds: Math.round((Date.now() - t0) / 1000) };
  films.setStatus(slug, { state: 'done', step: null, error: null, hint: null, output: out, file: final, renderedAt: new Date().toISOString(), ...done });
  try {
    const v = versions.add(slug, { final, action: why.action, note: why.note, ...done });
    log(`Đã lưu vào lịch sử: bản ${v.n} (giữ ${versions.KEEP} bản mới nhất).`);
  } catch (e) { log(`  ! Chưa lưu được bản này vào lịch sử (${e.message}) — phim vẫn dựng xong bình thường.`); }
  // thumbnail theo cách chọn trên form (khung intro / giây cố định / ảnh tải lên) — chụp lại vì hình phim có thể đã đổi
  const t = await thumb.auto(slug, films.get(slug), final);
  if (t) log(`  ${t}`);
  let f = films.get(slug);
  // Beta 22/12: Drive chung của đội TW là bắt buộc — dựng xong luôn đẩy lên + ghi Sheet tổng hợp (không còn công tắc trên form)
  if (drive.status().connected) await publishDrive(slug, { log, signal, step }).catch((e) => log(`  ! Drive: ${e.message}`));
  else log('  ! Chưa kết nối Google Drive chung của TW: phim chưa được đẩy lên và chưa ghi vào Sheet tổng hợp. Vào Thiết lập › Kết nối, kết nối rồi bấm "Đẩy lên Drive" ở tab Xuất bản.');
  const vm = f.publish?.vimeo && vimeo.status().connected, yt = f.publish?.youtube && youtube.status().connected;
  if ((vm || yt) && f.publish?.autoDescribe !== false && !f.publish?.vimeoDescription?.trim() && !f.publish?.youtubeDescription?.trim()) {
    step('AI viết mô tả video');
    try {
      const d = await describe(slug, { signal });
      f = films.patchPublish(slug, { vimeoDescription: d }); // lưu lại: lần đẩy sau dùng luôn, TW sửa được ở tab Xuất bản
      log('Mô tả video (AI viết từ lời thoại) đã lưu ở tab Xuất bản.');
    } catch (e) { if (signal?.aborted) throw e; log(`  ! Chưa viết được mô tả bằng AI (${e.message}) — đẩy lên không có mô tả.`); }
  }
  if (vm) await publishVimeo(slug, { log, signal, step }).catch((e) => log(`  ! Vimeo: ${e.message}`));
  if (yt) await publishYoutube(slug, { log, signal, step }).catch((e) => log(`  ! YouTube: ${e.message}`));
  return { output: out, duration: +tl.total.toFixed(1) };
}

/** AI viết mô tả ngắn cho video (Vimeo/YouTube) từ lời thoại của phim */
export async function describe(slug, { signal } = {}) {
  const f = films.get(slug);
  const lines = script.speakable(slug).map((l) => l.text).join(' ');
  if (!lines.trim()) throw new Error('phim chưa có kịch bản');
  const feature = kindOf(f).id === 'tinh-nang';
  const text = await ai.ask(`Viết mô tả ngắn (2–4 câu, tiếng Việt, giọng trang trọng của MISA, không emoji, không hashtag) cho video ${feature ? 'giới thiệu tính năng mới' : isScenes(f) ? kindOf(f).role.replace('phim ', '') : 'hướng dẫn sử dụng'} "${f.title}"${f.product ? ` của phần mềm ${f.product}` : ' của phần mềm MISA'} để đăng Vimeo và YouTube.${feature ? ` Tuân thủ Luật Quảng cáo: nêu vấn đề tính năng giải quyết và lợi ích cho khách hàng; KHÔNG dùng từ tuyệt đối/phóng đại (${adRules.BANNED_LABELS.join(', ')}…), không đưa số liệu, tỷ lệ chưa có nguồn, không kêu gọi mua hàng.` : ''} Nội dung video: ${lines.slice(0, 3000)}\nChỉ trả về đoạn mô tả.`, { film: slug, signal });
  return String(text).trim().slice(0, 5000);
}

const wrap = (slug, fn) => async (ctx) => {
  films.setStatus(slug, { state: 'running', error: null, hint: null });
  const step = (name) => { ctx.step(name); films.setStatus(slug, { step: name }); };
  try { return await fn({ ...ctx, step }); } catch (e) {
    films.setStatus(slug, { state: ctx.signal.aborted ? 'stopped' : 'error', error: String(e.message).slice(0, 1000), hint: String(e.hint ?? '').slice(0, 1000), step: null });
    throw e;
  }
};

async function prepare(slug, { log, signal, step }) {
  step('Nhận nguồn phim');
  await ingest(slug, { log, signal });
  await assets.refresh(log); // kho logo trên GitHub có bản mới → tải trước khi lấy logo
  await films.resolveLogo(slug, log);
  await assets.ensure(log);
  step('Phân tích video');
  await analyze(slug, { log, signal });
}

// ───────── phim Sự kiện, PR (Beta 29/12): dựng theo bảng phân cảnh, dừng ở hai chốt cho TW duyệt
const GATE = {
  storyboard: { hint: 'Xem bảng phân cảnh ở trang phim (tab Phân cảnh): sửa hoặc góp ý từng cảnh, đúng ý thì bấm "Duyệt phân cảnh". Chưa tạo ảnh, chưa tốn credit OneAI.', log: '⏸ Đã có bảng phân cảnh — chờ TW duyệt (trang phim › Phân cảnh).' },
  images: { hint: 'Xem ảnh từng cảnh ở trang phim (tab Phân cảnh): cảnh nào chưa đẹp thì góp ý hoặc tạo lại, ổn thì bấm "Duyệt ảnh" để tạo video và dựng phim.', log: '⏸ Đã có ảnh từng cảnh — chờ TW duyệt (trang phim › Phân cảnh).' },
};
const hold = (slug, g, log) => { director.setState(slug, { edited: false }); films.setStatus(slug, { state: 'review', step: null, error: null, hint: GATE[g].hint }); log(GATE[g].log); return { review: true, gate: g }; };

/** chạy tiếp phim theo cảnh từ trạng thái hiện tại tới chốt duyệt kế tiếp, hoặc tới khi render xong */
async function advance(slug, { log, signal, step }, why = { action: 'make' }) {
  if (director.gate(slug) === 'storyboard') return hold(slug, 'storyboard', log);
  const film = films.get(slug);
  assertClean(slug, { storyboard: false });
  if (director.wantsQuay(film)) { // AI quay phần màn hình phần mềm sau khi phân cảnh đã chốt
    await quayStep.quay(slug, { log, signal, step, part: director.quayPart(readJSON(P(slug).storyboard)) });
    await materials.noteQuay(slug);
  }
  step('Sinh lời đọc + tạo ảnh từng cảnh (song song)');
  const tag = (k) => (l) => log(`${k} ${l}`);
  await both((s) => voice(slug, { log: tag('[giọng]'), signal: s }), (s) => gen.images(slug, { log: tag('[ảnh]'), signal: s }), signal);
  step('AI dựng lớp hình');
  const c = await director.compose(slug, { log, signal });
  if (c.ran) await gen.images(slug, { log, signal }); // ảnh AI chê hỏng: tạo lại theo mô tả mới
  if (gen.store(slug).music == null || film.creative?.music === 'oneai') { step('Nhạc nền'); await gen.music(slug, { log, signal }); }
  if (director.gate(slug) === 'images') {
    step('Dựng ảnh duyệt từng cảnh');
    const tl = await timeline(slug, { log });
    void tl;
    const t = readJSON(P(slug).timeline);
    await render.stills(slug, t.shots.map((x) => director.stillTime(t, x.id)), { log, scale: 0.5, dir: path.join(P(slug).dir, 'gen', 'duyet'), names: t.shots.map((x) => x.id) });
    return hold(slug, 'images', log);
  }
  assertClean(slug);
  step('Tạo video từng cảnh');
  await director.videos(slug, { log, signal });
  step('Dựng timeline');
  await timeline(slug, { log });
  const r = await finish(slug, { log, signal, step, why });
  director.setState(slug, { edited: false });
  await director.refreshStills(slug, films.getStatus(slug).file).catch((e) => log(`  ! Chưa cắt được ảnh từng cảnh (${e.message}).`));
  return r;
}

const makeScenes = (slug, { replan = false } = {}) => wrap(slug, async (ctx) => {
  const { log, signal, step } = ctx;
  await assets.refresh(log);
  await films.resolveLogo(slug, log);
  await assets.ensure(log);
  if (replan || !director.hasScenes(slug)) {
    step('Gom tư liệu');
    await materials.collect(slug, { log, signal });
    step('AI lập bảng phân cảnh');
    await director.storyboard(slug, { log, signal });
  }
  return advance(slug, ctx);
});

const fixScenes = (slug, note, { attachments = [], scene = null } = {}) => wrap(slug, async (ctx) => {
  const { log, signal, step } = ctx;
  if (!director.hasScenes(slug)) throw new Error('Phim chưa có bảng phân cảnh — bấm "Dựng phim" trước.');
  await films.resolveLogo(slug, log);
  if (!scene) { step('Gom tư liệu'); await materials.collect(slug, { log, signal }); } // TW có thể vừa bổ sung tư liệu
  step(scene ? `AI sửa cảnh ${scene}` : 'AI sửa theo góp ý');
  await director.fix(slug, note, { log, signal, attachments, attachNote: attachNote(attachments), scene, enforce: keepScope });
  return advance(slug, ctx, { action: 'fix', note: scene ? `Cảnh ${scene}: ${note}` : note });
});

/** dựng cả phim. replan=true: AI lập lại kế hoạch hình dù đã có. */
export const make = (slug, opts = {}) => (isScenes(films.get(slug)) ? makeScenes(slug, opts) : makeTutorial(slug, opts));
const makeTutorial = (slug, { replan = false } = {}) => wrap(slug, async ({ log, signal, step }) => {
  const p = P(slug);
  // nguồn "Quay tự động" (Beta): lời đọc có trước → AI dò đường trên phần mềm theo lời đọc → máy quay → dựng như phim TW quay
  if (quayStep.isAuto(films.get(slug))) {
    step('Nhận kịch bản');
    await gatherScripts(slug, await pathSourceFiles(slug, { log, signal }), { log, signal }); // kịch bản có thể nằm cùng thư mục video
    if (!exists(p.script)) { step('Viết kịch bản lời đọc'); await script.write(slug, { log, signal }); }
    assertClean(slug, { storyboard: false });
    await quayStep.quay(slug, { log, signal, step });
    // bản quay mới: dừng chờ TW xem có đúng không + chọn tốc độ thao tác, rồi mới dựng (trang phim › "Duyệt bản quay")
    if (quayStep.needsReview(slug)) {
      films.setStatus(slug, { state: 'review', step: null, error: null, hint: 'Xem bản quay ở trang phim: đúng thì chọn tốc độ thao tác và bấm "Bản quay đúng: duyệt và dựng phim"; sai thì ghi góp ý để AI quay lại.' });
      log('⏸ Đã quay xong — chờ TW xem bản quay và duyệt (trang phim › Bản quay của AI).');
      return { review: true };
    }
  }
  await prepare(slug, { log, signal, step });
  if (!exists(p.script)) { step('Viết kịch bản lời đọc'); await script.write(slug, { log, signal }); }
  // phim tính năng: tên phim/lời đọc vi phạm quy định quảng cáo → dừng trước khi sinh giọng (chữ trên hình: AI phải sửa qua check)
  assertClean(slug, { storyboard: false });
  const needPlan = replan || !exists(p.storyboard) || !(await check(slug, { log: noop })).ok;
  step(needPlan ? 'Sinh lời đọc + AI lập kế hoạch hình (song song)' : 'Sinh lời đọc');
  const tag = (k) => (l) => log(`${k} ${l}`);
  await both(
    (s) => voice(slug, { log: tag('[giọng]'), signal: s }),
    (s) => (needPlan ? plan(slug, { log: tag('[AI]'), signal: s }) : Promise.resolve()),
    signal,
  );
  step('Dựng timeline');
  await timeline(slug, { log });
  return finish(slug, { log, signal, step, why: { action: replan ? 'replan' : 'make' } });
});

/** chỉ sửa lời/giọng: giữ nguyên hình nếu câu mới vẫn vừa chỗ → chỉ render phần tiếng (nhanh hơn render cả phim nhiều lần) */
export const voiceFix = (slug) => wrap(slug, async ({ log, signal, step }) => {
  const p = P(slug);
  if (!exists(p.storyboard) || !exists(p.timeline)) throw new Error('Phim chưa dựng lần nào — bấm "Dựng phim" trước.');
  assertClean(slug);
  const old = readJSON(p.timeline);
  const keepSlots = Object.fromEntries(old.lines.map((l) => [l.id, l.end - l.start]));
  step('Sinh lại lời đọc (chỉ câu đã đổi)');
  await voice(slug, { log, signal });
  if (isScenes(films.get(slug))) await director.videos(slug, { log, signal }); // lời dài hơn → có thể cần video dài hơn
  const c = await check(slug, { log: noop });
  if (!c.ok) throw new Error(`Kịch bản và kế hoạch hình không còn khớp (thêm/bớt câu?) — dùng "Sửa bằng AI".\n- ${c.errors.join('\n- ')}`);
  step('Dựng timeline');
  const tl = await timeline(slug, { keepSlots, log });
  const rendered = readJSON(path.join(p.out, 'rendered.json'), null);
  const film = films.get(slug);
  const same = rendered?.visual && rendered.visual === render.visualKey(readJSON(p.timeline), film) && film.options?.subtitles !== 'burn';
  log(same ? 'Hình không đổi → chỉ render lại phần tiếng.' : 'Có câu dài hơn chỗ cũ → render lại cả phim.');
  void tl;
  return finish(slug, { log, signal, step, audioOnly: same, why: { action: 'voice' } });
});

/** sửa theo góp ý của TW bằng AI, rồi dựng lại */
// attachments: file TW gửi kèm góp ý (attachments.take) — video có "replace" là bản quay mới thay cho file quay cũ
export const aiFix = (slug, note, opts = {}) => (isScenes(films.get(slug)) ? fixScenes(slug, note, opts) : fixTutorial(slug, note, opts));
const fixTutorial = (slug, note, { action = 'fix', attachments = [] } = {}) => wrap(slug, async ({ log, signal, step }) => {
  const p = P(slug);
  if (!exists(p.storyboard)) throw new Error('Phim chưa có kế hoạch hình — bấm "Dựng phim" trước.');
  const swaps = attachments.filter((a) => a.replace);
  let sourceNote = '';
  if (swaps.length) {
    step('Nhận bản quay mới');
    sourceNote = await swapRecordings(slug, swaps, { log, signal });
  }
  step('AI sửa theo góp ý');
  await fix(slug, note, { log, signal, attachments, sourceNote });
  assertClean(slug); // AI sửa xong mà còn vi phạm → không sinh giọng, không render
  step('Sinh lời đọc (câu đã đổi)');
  await voice(slug, { log, signal });
  step('Dựng timeline');
  await timeline(slug, { log });
  return finish(slug, { log, signal, step, why: { action, note: action === 'fix' ? note : '' } });
});

/** nút "Sinh kịch bản" trên form: nhận nguồn (nếu có) để AI xem video, rồi viết kịch bản */
export const genScript = (slug, mode = 'auto') => wrap(slug, async ({ log, signal, step }) => {
  const film = films.get(slug);
  let ready = false;
  if (film.sourcePath && !(quayStep.isAuto(film) && !exists(quayStep.paths(slug).video))) {
    try { await prepare(slug, { log, signal, step }); ready = true; } catch (e) { if (signal.aborted) throw e; log(`  ! Chưa đọc được video nguồn (${e.message}) — viết kịch bản chỉ từ tư liệu.`); }
  }
  if (!ready) await gatherScripts(slug, quayStep.isAuto(film) ? await pathSourceFiles(slug, { log, signal }) : [], { log, signal }); // kịch bản ở đường dẫn riêng / tải lên, khi chưa có video
  step(mode === 'help' ? 'AI sinh kịch bản từ trang help' : 'AI chuyển kịch bản thành lời đọc');
  const lines = await script.write(slug, { mode, log, signal });
  films.setStatus(slug, { state: exists(P(slug).timeline) ? 'done' : 'draft', step: null });
  return { lines: lines.length };
});

/** chỉ render lại (sau khi đổi tuỳ chọn hiển thị: tag dữ liệu mẫu, phụ đề, nhạc nền, kích thước) */
export const rerender = (slug) => wrap(slug, async ({ log, signal, step }) => {
  if (!exists(P(slug).timeline)) throw new Error('Phim chưa dựng lần nào.');
  await assets.refresh(log);
  await films.resolveLogo(slug, log);
  return finish(slug, { log, signal, step, why: { action: 'render' } });
});

function outFiles(slug) {
  const st = films.getStatus(slug);
  if (!st.file || !exists(st.file)) throw new Error('Phim chưa có bản thành phẩm — dựng phim trước.');
  const srt = st.file.replace(/\.mp4$/i, '.srt');
  return { mp4: st.file, srt: exists(srt) ? srt : null };
}
const pubFile = (slug) => path.join(P(slug).dir, 'publish.json');

export async function publishDrive(slug, { log, signal, step = noop }) {
  step('Đẩy lên Google Drive');
  assertClean(slug, { what: 'đẩy lên Google Drive', publish: true });
  const { mp4, srt } = outFiles(slug);
  const f = films.get(slug);
  const rec = readJSON(pubFile(slug), {});
  rec.drive = await drive.uploadFilm({ mp4, srt, product: f.product, name: render.outName(f), folder: drive.filmFolderNames({ tw: f.tw, title: f.title }), prev: rec.drive ?? {}, log, signal });
  writeJSON(pubFile(slug), rec);
  // ghi dòng phim vào Sheet tổng hợp; lỗi thì ghi lại để lần đẩy sau thử lại, không làm hỏng việc đẩy phim
  step('Ghi Sheet tổng hợp phim');
  try {
    const r = await sheets.upsertFilm({ uid: films.ensureUid(slug), title: f.title, kind: kindOf(f).label, product: f.product, tw: f.tw, duration: films.getStatus(slug).duration, link: rec.drive.mp4?.link, host: sheets.host(), version: VERSION, time: filmTime(slug), machine: sheets.machine() });
    rec.sheet = { ok: true, row: r.row, times: r.times, link: r.link, at: new Date().toISOString() };
    log(`Sheet tổng hợp: ${r.times > 1 ? `cập nhật dòng ${r.row ?? ''} (lần đăng thứ ${r.times})` : `thêm dòng ${r.row ?? ''}`}.`);
  } catch (e) {
    if (signal?.aborted) throw e;
    rec.sheet = { ok: false, error: e.message, at: new Date().toISOString() };
    log(`  ! Chưa ghi được Sheet tổng hợp: ${e.message} Lần đẩy sau ứng dụng sẽ ghi lại.`);
  }
  writeJSON(pubFile(slug), rec);
  return rec.drive;
}
export async function publishVimeo(slug, { log, signal, step = noop }) {
  step('Đẩy lên Vimeo');
  assertClean(slug, { what: 'đẩy lên Vimeo', publish: true });
  const { mp4 } = outFiles(slug);
  const f = films.get(slug);
  const rec = readJSON(pubFile(slug), {});
  rec.vimeo = await vimeo.upload({ file: mp4, title: f.publish?.vimeoTitle || publishTitles(f).vimeo, description: f.publish?.vimeoDescription ?? '', privacy: f.publish?.vimeoPrivacy, thumbnail: thumbOf(slug), prev: rec.vimeo ?? {}, log, signal });
  writeJSON(pubFile(slug), rec);
  return rec.vimeo;
}
const thumbOf = (slug) => (thumb.has(slug) ? thumb.thumbPath(slug) : null);
/** YouTube không cho thay file video → mỗi lần đẩy là một video mới; bản ghi giữ cả các lần trước (để TW biết link cũ) */
export async function publishYoutube(slug, { log, signal, step = noop }) {
  step('Đẩy lên YouTube');
  assertClean(slug, { what: 'đẩy lên YouTube', publish: true });
  const { mp4 } = outFiles(slug);
  const f = films.get(slug);
  const p = f.publish ?? {};
  const rec = readJSON(pubFile(slug), {});
  const r = await youtube.upload({
    file: mp4, title: p.youtubeTitle || (kindOf(f).id === 'hdsd' ? p.vimeoTitle : '') || publishTitles(f).youtube, // phim tính năng: tiêu đề YouTube khác mẫu Vimeo
    description: p.youtubeDescription || p.vimeoDescription || '', privacy: p.youtubePrivacy, thumbnail: thumbOf(slug), log, signal,
    channelId: p.youtubeChannelId, playlists: p.youtubePlaylists ?? [],
  });
  rec.youtube = { ...r, previous: [...(rec.youtube ? [{ id: rec.youtube.id, link: rec.youtube.link, uploadedAt: rec.youtube.uploadedAt }] : []), ...(rec.youtube?.previous ?? [])].slice(0, 10) };
  writeJSON(pubFile(slug), rec);
  return rec.youtube;
}
/** chỉ đổi ảnh thumbnail cho video đã đẩy (Vimeo và/hoặc YouTube), không tải lại video */
export async function pushThumbnail(slug, { log, signal, step = noop }) {
  step('Cập nhật thumbnail');
  const img = thumbOf(slug);
  if (!img) throw Object.assign(new Error('Phim chưa có ảnh thumbnail.'), { status: 400 });
  const rec = readJSON(pubFile(slug), {});
  const out = [];
  if (rec.vimeo?.uri && vimeo.status().connected) {
    const w = await vimeo.setThumbnail(rec.vimeo.uri, img, { signal });
    rec.vimeo = { ...rec.vimeo, thumbnail: !w, warning: w };
    log(w ? `  ! Vimeo: ${w}` : 'Vimeo: đã đổi thumbnail.'); out.push(w ? `Vimeo lỗi: ${w}` : 'Vimeo: xong');
  }
  if (rec.youtube?.id && youtube.status().connected) {
    const w = await youtube.setThumbnail(rec.youtube.id, img, { signal, channelId: rec.youtube.channelId }).catch((e) => e.message);
    rec.youtube = { ...rec.youtube, thumbnail: !w, warning: w };
    log(w ? `  ! YouTube: ${w}` : 'YouTube: đã đổi thumbnail.'); out.push(w ? `YouTube lỗi: ${w}` : 'YouTube: xong');
  }
  if (!out.length) throw Object.assign(new Error('Phim chưa được đẩy lên Vimeo/YouTube (hoặc chưa kết nối) — chưa có video để đổi thumbnail.'), { status: 409 });
  writeJSON(pubFile(slug), rec);
  return { result: out.join(' · ') };
}
export const publishInfo = (slug) => {
  const r = readJSON(pubFile(slug), {});
  const st = films.getStatus(slug);
  const m = st.file && exists(st.file) ? fs.statSync(st.file) : null;
  if (r.drive) r.drive.stale = !!m && (m.mtimeMs !== r.drive.mp4?.mtime || m.size !== r.drive.mp4?.size);
  return r;
};
