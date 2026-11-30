# Cai dat Phim HDSD TW tren Windows (chay qua setup.cmd). Chay lai bao nhieu lan cung duoc.
# 1. Node.js, ffmpeg, Claude Code (cai bang winget/npm neu thieu)
# 2. Thu vien npm, trinh duyet render Remotion, giao dien web, kho logo MISA (tools/doctor.mjs --fix)
# 3. Hoi bat tu chay khi bat may (dieu khien qua Telegram khong can dang nhap Windows)
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $Root
function Say($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Have($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }

Say 'Kiem tra Node.js'
if (-not (Have 'node')) {
  if (-not (Have 'winget')) { throw 'Chua co Node.js va winget. Cai Node.js 20 LTS tu https://nodejs.org roi chay lai setup.cmd' }
  winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
  Refresh-Path
}
node --version

Say 'Kiem tra ffmpeg'
if (-not (Have 'ffmpeg')) {
  if (Have 'winget') { winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements; Refresh-Path }
  if (-not (Have 'ffmpeg')) { Write-Host 'Chua cai duoc ffmpeg. Cai thu cong: winget install Gyan.FFmpeg' -ForegroundColor Yellow }
}

Say 'Kiem tra Claude Code'
if (-not (Have 'claude')) { npm install -g @anthropic-ai/claude-code; Refresh-Path }

Say 'Cai thu vien (npm)'
npm install --no-fund --no-audit
if ($LASTEXITCODE -ne 0) { throw 'npm install loi' }

Say 'Trinh duyet render, giao dien web, kho logo MISA'
npm run build:web
node tools/doctor.mjs --fix

Say 'Tu chay khi bat may'
$a = Read-Host 'Bat che do chay ngay khi bat may (dieu khien tu Telegram khong can dang nhap Windows)? [c/K]'
if ($a -match '^(c|co|y|yes)$') { node tools/autostart.mjs boot-on } else {
  $b = Read-Host 'Bat tu mo khi dang nhap Windows? [C/k]'
  if ($b -notmatch '^(k|khong|n|no)$') { node tools/autostart.mjs on }
}

Write-Host "`nXong. Mo ung dung: start.cmd (hoac http://localhost:4720)" -ForegroundColor Green
