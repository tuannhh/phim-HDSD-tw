// Vẽ tag con dấu "DỮ LIỆU MINH HỌA" (phim Giới thiệu tính năng mới) cùng kiểu với tag "Dữ liệu mẫu" của kho misa-video-assets:
// hai vòng tròn + dải chữ nghiêng, màu xám nhạt, chữ khoét trong suốt, vết mòn kiểu con dấu cao su.
// Chạy một lần khi cần đổi mẫu (không chạy lúc dựng phim):  node tools/brand/make-tag.mjs
// → assets/tags/tag-du-lieu-minh-hoa.svg + .png (900×900, nền trong suốt), chụp bằng trình duyệt render của Remotion.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../platform.mjs';

const OUT = path.join(ROOT, 'assets', 'tags');
const NAME = 'tag-du-lieu-minh-hoa';
const GRAY = '#d0d0d0';
const font = JSON.parse(fs.readFileSync(path.join(ROOT, 'remotion', 'fonts-inline.json'), 'utf8')).find((f) => f.family === 'Inter');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">
  <defs>
    <style>@font-face{font-family:'InterTag';src:url(data:font/woff2;base64,${font.data}) format('woff2');font-weight:100 900;}</style>
    <!-- vết mòn: nhiễu ngẫu nhiên, giữ lại các đốm nhỏ để khoét -->
    <filter id="wear" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  12 0 0 0 -8.3" result="spots"/>
    </filter>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="3" result="g"/>
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  16 0 0 0 -12.4"/>
    </filter>
    <mask id="ink" maskUnits="userSpaceOnUse" x="0" y="0" width="900" height="900">
      <rect width="900" height="900" fill="#fff"/>
      <!-- chữ khoét trong suốt -->
      <g transform="rotate(-13 450 450)" font-family="InterTag" font-weight="900" text-anchor="middle" fill="#000">
        <text x="450" y="432" font-size="104" letter-spacing="2">DỮ LIỆU</text>
        <text x="450" y="548" font-size="104" letter-spacing="2">MINH HỌA</text>
      </g>
      <rect width="900" height="900" fill="#000" filter="url(#wear)" opacity="0.9"/>
      <rect width="900" height="900" fill="#000" filter="url(#grain)" opacity="0.55"/>
    </mask>
    <clipPath id="inner"><circle cx="450" cy="450" r="262"/></clipPath>
    <!-- khe trong suốt giữa mảng tròn và dải chữ -->
    <mask id="gap" maskUnits="userSpaceOnUse" x="0" y="0" width="900" height="900">
      <rect width="900" height="900" fill="#fff"/>
      <rect x="4" y="304" width="892" height="298" rx="48" fill="#000" transform="rotate(-13 450 450)"/>
    </mask>
  </defs>
  <g mask="url(#ink)" fill="${GRAY}">
    <circle cx="450" cy="450" r="352" fill="none" stroke="${GRAY}" stroke-width="34"/>
    <circle cx="450" cy="450" r="300" fill="none" stroke="${GRAY}" stroke-width="14"/>
    <!-- mảng tròn bên trong (lộ ra trên/dưới dải chữ) -->
    <g clip-path="url(#inner)" mask="url(#gap)">
      <rect x="150" y="150" width="600" height="600" fill="${GRAY}"/>
    </g>
    <g transform="rotate(-13 450 450)">
      <rect x="22" y="322" width="856" height="262" rx="34" fill="${GRAY}"/>
    </g>
  </g>
</svg>`;

fs.mkdirSync(OUT, { recursive: true });
const svgFile = path.join(OUT, `${NAME}.svg`);
fs.writeFileSync(svgFile, svg);
// trang chụp: nền trong suốt, đúng 900×900
const html = path.join(OUT, `.${NAME}.html`);
fs.writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}</style></head><body>${svg}</body></html>`);
const chrome = path.join(ROOT, 'node_modules', '.remotion', 'chrome-headless-shell', 'win64', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
const png = path.join(OUT, `${NAME}.png`);
const r = spawnSync(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', '--window-size=900,900', '--virtual-time-budget=3000', `--screenshot=${png}`, `file:///${html.replaceAll('\\', '/')}`], { encoding: 'utf8', windowsHide: true });
fs.rmSync(html, { force: true });
if (r.status !== 0 || !fs.existsSync(png)) { console.error(r.stderr || r.error); process.exit(1); }
console.log(png);
