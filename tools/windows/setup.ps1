# Cai dat Phim HDSD TW tren Windows (chay qua setup.cmd). Chay lai bao nhieu lan cung duoc: buoc nao da xong thi bo qua.
# 1. Phan mem: Node.js, ffmpeg (ban full, co rubberband), git, uv (cai bang winget), Claude Code (npm)
# 2. Thu vien npm (Remotion, giao dien web)
# 3. tools/doctor.mjs --fix: trinh duyet render Remotion, VieNeu-TTS (clone + uv sync + model v3 Turbo),
#    kho logo/intro/outro MISA. Logo san pham va font da co san trong repo.
# 4. Hoi bat tu chay khi bat may (bo qua khi chay voi -Yes)
param([switch]$Yes)
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $Root
function Say($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Have($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function Need-Winget($what) { if (-not (Have 'winget')) { throw "Chua co $what va may khong co winget. Cai $what thu cong roi chay lai setup.cmd" } }
function Winget-Install($id) {
  winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements
  Refresh-Path
}

Say 'Kiem tra Node.js'
if (-not (Have 'node')) { Need-Winget 'Node.js'; Winget-Install 'OpenJS.NodeJS.LTS' }
if (-not (Have 'node')) { throw 'Chua cai duoc Node.js. Cai Node.js 20 LTS tro len tu https://nodejs.org roi chay lai setup.cmd' }
node --version

Say 'Kiem tra ffmpeg'
if (-not (Have 'ffmpeg')) { Need-Winget 'ffmpeg'; Winget-Install 'Gyan.FFmpeg' }
if (-not (Have 'ffmpeg')) { throw 'Chua cai duoc ffmpeg. Cai thu cong: winget install Gyan.FFmpeg' }

Say 'Kiem tra git'
if (-not (Have 'git')) { Need-Winget 'git'; Winget-Install 'Git.Git' }
if (-not (Have 'git')) { throw 'Chua cai duoc git. Cai thu cong: winget install Git.Git' }

Say 'Kiem tra uv (cai Python cho VieNeu-TTS)'
if (-not (Have 'uv')) { Need-Winget 'uv'; Winget-Install 'astral-sh.uv' }
if (-not (Have 'uv')) { throw 'Chua cai duoc uv. Cai thu cong: winget install astral-sh.uv' }

Say 'Kiem tra Claude Code'
if (-not (Have 'claude')) { npm install -g @anthropic-ai/claude-code; Refresh-Path }

Say 'Cai thu vien (npm)'
npm install --no-fund --no-audit
if ($LASTEXITCODE -ne 0) { throw 'npm install loi' }

Say 'Giao dien web'
npm run build:web
if ($LASTEXITCODE -ne 0) { throw 'Build giao dien loi' }

Say 'Trinh duyet render, VieNeu-TTS + model giong doc, kho logo MISA'
node tools/doctor.mjs --fix
$ok = $LASTEXITCODE -eq 0

if (-not $Yes) {
  Say 'Tu chay khi bat may'
  $a = Read-Host 'Bat che do chay ngay khi bat may (dieu khien tu Telegram khong can dang nhap Windows)? [c/K]'
  if ($a -match '^(c|co|y|yes)$') { node tools/autostart.mjs boot-on } else {
    $b = Read-Host 'Bat tu mo khi dang nhap Windows? [C/k]'
    if ($b -notmatch '^(k|khong|n|no)$') { node tools/autostart.mjs on }
  }
}

if ($ok) { Write-Host "`nXong. Mo ung dung: start.cmd (hoac http://localhost:4720). Lan dau bam 'Dang nhap Claude Code'." -ForegroundColor Green }
else { Write-Host "`nCon muc chua xong (xem dau X o tren). Sua roi chay lai setup.cmd." -ForegroundColor Yellow; exit 1 }
