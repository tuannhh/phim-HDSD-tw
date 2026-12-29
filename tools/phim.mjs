#!/usr/bin/env node
// CLI của TW Film Agent — phần "chạy ngầm" bên dưới trang web. Trang web, Telegram và AI (Claude Code) đều gọi cùng các bước này.
//
//   node tools/phim.mjs list
//   node tools/phim.mjs new --product "AMIS Lịch" --title "Kết nối Zimbra" --source "D:\Quay\zimbra" [--source-file "a.mp4; b.mp4"]
//                          [--kind hdsd|tinh-nang|su-kien|pr]   loại phim (mặc định hdsd; tinh-nang = Giới thiệu tính năng mới)
//        [--script "D:\Kich ban" [--script-file "zimbra.xlsx"]] [--script-sheet "Kịch bản"] [--help <url>] [--voice nu|nam|preset:Tên]
//   node tools/phim.mjs <mã> make [--replan]     dựng cả phim (nhận nguồn → … → render → xuất bản)
//   node tools/phim.mjs <mã> script [tw|help]    AI viết kịch bản (từ kịch bản TW hoặc trang help)
//   node tools/phim.mjs <mã> voicefix            chỉ sinh lại lời/giọng đã đổi rồi render (giữ hình nếu được)
//   node tools/phim.mjs <mã> fix "góp ý" [--kem anh.png] [--thay buoc2.mp4=D:\Quay\buoc2-moi.mp4] [--canh c18]
//                                                AI sửa theo góp ý rồi dựng lại (kèm ảnh / bản quay mới thay file quay cũ; --canh: phim Sự kiện, PR chỉ sửa một cảnh)
//   node tools/phim.mjs <mã> ban-dung | dung-ban <mã bản>   lịch sử bản dựng / dùng lại một bản cũ
//   node tools/phim.mjs <mã> render              render lại (đổi tuỳ chọn hiển thị)
//   node tools/phim.mjs <mã> publish drive|vimeo
//   Từng bước: ingest | analyze | voice | plan | timeline | status
//   Công cụ cho AI khi lập kế hoạch hình:
//   node tools/phim.mjs <mã> diff                chỗ đã đổi so với lúc bắt đầu lần sửa theo góp ý (đường dẫn dùng cho "paths")
//   node tools/phim.mjs <mã> check               kiểm tra storyboard.json + dựng thử timeline (in lỗi/cảnh báo)
//   node tools/phim.mjs <mã> stills s3 s7 12.5   ảnh khung hình THẬT của phim (giữa câu s3, s7; hoặc giây phim)
//   node tools/phim.mjs <mã> frame 63.2 [x,y,w,h] ảnh khung NGUỒN đúng độ phân giải, có lưới 100px
//   Phim Sự kiện, PR (dựng theo bảng phân cảnh, tools/creative/):
//   node tools/phim.mjs <mã> duyet              duyệt chốt đang chờ (phân cảnh / ảnh từng cảnh); xong chạy "make" để làm tiếp
//   node tools/phim.mjs <mã> tu-lieu tl3 [x,y,w,h] | tl5@12.5   ảnh tư liệu có lưới 100px
//   Công cụ cho AI khi quay màn hình tự động (phim nguồn "Quay tự động", tools/quay/do-duong.mjs):
//   node tools/phim.mjs <mã> quay xem | bam text="…" | re … | go "chữ" | phim Enter | thay … | doc … | chup | dau | kiem
import { isMain } from './platform.mjs';
import { P, readJSON, exists } from './lib.mjs';
import * as films from './films.mjs';
import * as pipeline from './pipeline.mjs';
import { ingest } from './steps/ingest.mjs';
import { analyze, frame } from './steps/analyze.mjs';
import { voice } from './steps/voice.mjs';
import { plan, check } from './steps/plan.mjs';
import * as render from './steps/render.mjs';
import * as assets from './assets.mjs';
import { build } from './steps/timeline.mjs';
import fs from 'node:fs';
import path from 'node:path';
import * as versions from './versions.mjs';
import * as attach from './attachments.mjs';
import { brandFor, isScenes } from './kinds.mjs';
import * as director from './creative/director.mjs';
import * as materials from './creative/materials.mjs';
import * as quayStep from './steps/quay.mjs';
import * as fixScope from './fix-scope.mjs';

const log = (l) => console.log(l);
const ctx = () => ({ log, signal: new AbortController().signal, step: (s) => log(`── ${s}`) });

function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; } else o._.push(a);
  }
  return o;
}

async function stillsCmd(slug, picks) {
  const p = P(slug);
  if (isScenes(films.get(slug))) { // bảng phân cảnh vừa sửa → dựng timeline tạm rồi chụp
    const c = await director.check(slug);
    if (!c.ok) throw new Error(c.errors.join('\n'));
    if (!picks.length) throw new Error('Cho biết cảnh quay (c1a), cảnh quay tại giây (c1a@2.4) hoặc giây phim (12.5) cần xem.');
    const t = await director.draftTimeline(slug);
    const at = picks.map((x) => director.stillTime(t, x));
    const out = await render.stills(slug, at, { log: () => {}, names: picks.map((x) => `c_${x.replace(/[^\w.-]/g, '_')}`) });
    for (const [i, f] of out.entries()) log(`${picks[i]} (giây ${at[i]}): ${f}`);
    return;
  }
  if (!exists(p.timeline)) { const c = await check(slug, { log }); if (!c.ok) throw new Error(c.errors.join('\n')); }
  const tl = readJSON(p.timeline);
  const times = picks.map((x) => {
    const L = tl.lines.find((l) => l.id === x);
    if (L) return +(L.voice + Math.min(L.vdur, L.end - L.voice) * 0.6).toFixed(2);
    if (Number.isFinite(+x)) return +x;
    throw new Error(`Không hiểu "${x}" — dùng id câu (s3) hoặc giây phim (12.5).`);
  });
  if (!times.length) throw new Error('Cho biết câu (s3) hoặc giây phim (12.5) cần xem.');
  const files = await render.stills(slug, times, { log: () => {} });
  for (const [i, f] of files.entries()) log(`${picks[i]} (giây ${times[i]}): ${f}`);
}

export async function main(argv = process.argv.slice(2)) {
  const a = args(argv);
  const [first, cmd, ...rest] = a._;
  if (!first || first === 'help' || first === '-h') { log((await import('node:fs')).readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 26).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); return; }
  if (first === 'list') { for (const f of films.list()) log(`${f.slug.padEnd(40)} ${f.state.padEnd(8)} ${f.product ? `${f.product} — ` : ''}${f.title}`); return; }
  if (first === 'new') {
    const f = films.create({ kind: a.kind, product: a.product, title: a.title, sourcePath: a.source, sourceFile: a['source-file'], scriptPath: a.script, scriptFile: a['script-file'], scriptSheet: a['script-sheet'], helpUrl: a.help, voice: a.voice });
    log(`Đã tạo phim: ${f.slug}`);
    return;
  }
  if (first === 'assets') { await assets.sync({ log }); return; }
  const slug = first;
  films.get(slug); // kiểm tra tồn tại
  const run = async (job) => job(ctx());
  switch (cmd) {
    case 'make': return void log(JSON.stringify(await run(pipeline.make(slug, { replan: !!a.replan }))));
    case 'script': return void (await run(pipeline.genScript(slug, rest[0] ?? 'auto')));
    case 'voicefix': return void (await run(pipeline.voiceFix(slug)));
    case 'fix': {
      // file kèm: chép vào "nháp" của phim rồi lấy ra giống trang web (attachments.take kiểm tra tên/loại/file quay được thay)
      const picks = [];
      const stage = (file, replace = null) => {
        if (!exists(file)) throw new Error(`Không thấy file: ${file}`);
        fs.copyFileSync(file, attach.draftPath(slug, path.basename(file)));
        picks.push({ name: attach.cleanName(path.basename(file)), replace });
      };
      if (typeof a.kem === 'string') stage(a.kem);
      if (typeof a.thay === 'string') {
        const i = a.thay.indexOf('=');
        if (i < 1) throw new Error('--thay dạng <tên file quay cũ>=<file mới>');
        stage(a.thay.slice(i + 1), a.thay.slice(0, i));
      }
      const attachments = attach.take(slug, picks, films.get(slug));
      return void (await run(pipeline.aiFix(slug, rest.join(' '), { attachments, scene: typeof a.canh === 'string' ? a.canh : null })));
    }
    case 'ban-dung':
      for (const v of versions.list(slug)) log(`${v.current ? '*' : ' '} ${v.id}  bản ${String(v.n).padEnd(3)} ${v.label}${v.note ? ` — ${v.note.slice(0, 60)}` : ''}`);
      return;
    case 'dung-ban': {
      const r = versions.use(slug, rest[0], log);
      log(r.restored ? 'Đã dùng lại bản này (cả lời thoại, kế hoạch hình, giọng).' : 'Đã dùng lại file phim của bản này.');
      return;
    }
    case 'render': return void (await run(pipeline.rerender(slug)));
    case 'publish': return void log(JSON.stringify(rest[0] === 'vimeo' ? await pipeline.publishVimeo(slug, ctx()) : await pipeline.publishDrive(slug, ctx())));
    case 'ingest': await ingest(slug, { log }); await films.resolveLogo(slug, log); return;
    case 'analyze': await analyze(slug, { log }); return;
    case 'voice': await voice(slug, { log }); return;
    case 'plan': log(JSON.stringify(await plan(slug, { log }), null, 1)); return;
    case 'timeline': {
      const brand = await assets.ensure(log);
      log(JSON.stringify(build(slug, { brand: brandFor(films.get(slug), brand), src: films.get(slug).video }), null, 1));
      return;
    }
    case 'diff': {
      const d = fixScope.diff(slug);
      if (!d) return void log('Chưa có bản chụp lúc bắt đầu sửa (chỉ có trong lúc AI sửa theo góp ý).');
      if (!d.length) return void log('Chưa đổi gì so với lúc bắt đầu sửa.');
      log(`${d.length} chỗ đã đổi so với lúc bắt đầu sửa (đường dẫn: giá trị trước → sau):`);
      for (const l of fixScope.fmt(d)) log(`  ${l}`);
      return;
    }
    case 'check': {
      const c = await check(slug, { log: () => {} });
      if (!c.ok) { log('LỖI — sửa storyboard.json rồi chạy lại check:'); for (const e of c.errors) log(`- ${e}`); process.exitCode = 1; }
      else {
        log(`ĐẠT. Phim dài ${c.total}s${c.estimated ? ' (độ dài lời đọc còn là ước lượng)' : ''}.`);
        if (c.shots) { // Sự kiện, PR
          for (const x of c.shots) log(`  ${x.id.padEnd(8)} ${String(x.start).padStart(7)}–${String(x.end).padEnd(7)} ${(x.end - x.start).toFixed(1)}s · ${x.kind}`);
          log(`Credit OneAI cần thêm: ${c.credit.total} (ảnh ${c.credit.images}, video ${c.credit.videos}, nhạc ${c.credit.music}); đã dùng ${c.credit.spent}/${c.credit.cap}.`);
        } else for (const L of c.lines) log(`  ${L.id.padEnd(6)} ${String(L.start).padStart(7)}–${String(L.end).padEnd(7)} lời ${L.vdur}s · nguồn ${L.src}s · tốc độ ${L.rate}×`);
      }
      for (const w of c.warnings) log(`! ${w}`);
      return;
    }
    case 'duyet': return void log(JSON.stringify(director.approve(slug, rest[0])));
    case 'tu-lieu': {
      const [id, t] = String(rest[0] ?? '').split('@');
      const crop = rest[1] ? rest[1].split(',').map(Number) : null;
      if (crop && (crop.length !== 4 || crop.some((v) => !Number.isFinite(v) || v < 0))) throw new Error('Vùng cắt dạng x,y,w,h (số, điểm ảnh của tư liệu).');
      if (!/^[\w-]+$/.test(id)) throw new Error('Cho biết mã tư liệu, ví dụ tl3.');
      return void log(await materials.look(slug, id, { t: +t || 0, crop }));
    }
    case 'quay': return void log(await quayStep.cli(slug, rest[0], rest.slice(1)));
    case 'stills': return stillsCmd(slug, rest);
    case 'frame': {
      const crop = rest[1] ? rest[1].split(',').map(Number) : null;
      if (crop && (crop.length !== 4 || crop.some((v) => !Number.isFinite(v) || v < 0))) throw new Error('Vùng cắt dạng x,y,w,h (số, pixel nguồn).');
      log(await frame(slug, +rest[0], crop));
      return;
    }
    case 'status': default:
      log(JSON.stringify({ ...films.summary(slug), dir: P(slug).dir }, null, 1));
  }
}

if (isMain(import.meta.url)) {
  main().catch((e) => { console.error(`✗ ${e.message}`); if (e.hint) console.error(`→ ${e.hint}`); process.exit(1); });
}

