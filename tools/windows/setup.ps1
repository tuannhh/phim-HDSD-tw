# Cai dat TW Film Agent tren Windows (chay qua setup.cmd hoac bo cai TWFilmAgent-Setup.exe).
# Chay lai bao nhieu lan cung duoc: buoc nao da xong thi bo qua.
# 0. Chon thu muc luu du lieu (phim, giong clone, model giong doc, phim thanh pham): tools/folders.mjs
# 1. Phan mem: bo cai .exe da kem Node.js (runtime\node), git (runtime\git), ffmpeg (bin), VieNeu + Python: khong can winget.
#    Ban clone tu git (setup.cmd) thi cai Node.js, ffmpeg, git, uv bang winget. Claude Code: npm -> runtime\claude.
# 2. Thu vien npm (Remotion, giao dien web); bo qua khi bo cai .exe da kem san (node_modules\.phim-bundled)
# 3. tools/doctor.mjs --fix: trinh duyet render Remotion, VieNeu-TTS (clone + uv sync + model v3 Turbo),
#    kho logo/intro/outro MISA. Logo san pham va font da co san trong repo.
# 4. Hoi bat tu chay khi bat may (bo qua khi chay voi -Yes)
#
# Tham so:
#   -Yes            khong hoi gi (dung mac dinh)
#   -DataDir <dir>  dat du lieu vao <dir>\data, <dir>\output, <dir>\hf-cache
#   -Autostart      bat tu mo khi dang nhap Windows (dung cung -Yes)
#   -FromInstaller  bo cai .exe goi: dung lai cho doc thong bao truoc khi dong cua so
param([switch]$Yes, [string]$DataDir = '', [switch]$Autostart, [switch]$FromInstaller)
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $Root
$Host.UI.RawUI.WindowTitle = 'Cai dat TW Film Agent'
# font mac dinh cua cua so lenh thieu u, e, dau tick...: cac lenh node trong luc cai in chu khong dau (tools/platform.mjs)
$env:PHIM_ASCII = '1'
function Say($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Have($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  # winget co khi chi tao link trong WinGet\Links, hoac chua kip ghi PATH cho goi ffmpeg
  $extra = @(Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links')
  $extra += Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages\Gyan.FFmpeg*\*\bin') -Directory -ErrorAction SilentlyContinue | ForEach-Object FullName
  foreach ($d in $extra) { if ($d -and (Test-Path $d) -and ($env:Path -notlike "*$d*")) { $env:Path += ";$d" } }
  # phan mem kem bo cai dung dau, thang ban cai ngoai: ffmpeg (bin), Node.js (runtime\node), git (runtime\git\cmd), Claude Code (runtime\claude)
  foreach ($p in @(@('runtime\claude', 'claude.cmd'), @('runtime\git\cmd', 'git.exe'), @('runtime\node', 'node.exe'), @('bin', 'ffmpeg.exe'))) {
    $d = Join-Path $Root $p[0]
    if (Test-Path (Join-Path $d $p[1])) { $env:Path = "$d;$env:Path" }
  }
}
$ClaudeDir = Join-Path $Root 'runtime\claude'
$BundledVieneu = Test-Path (Join-Path $Root 'VieNeu-TTS\.python')
function Need-Winget($what) { if (-not (Have 'winget')) { throw "Chua co $what va may khong co winget. Cai $what thu cong roi chay lai setup.cmd" } }
function Winget-Install($id) {
  winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements
  Refresh-Path
}

$ok = $false
Refresh-Path  # bo cai mo tu Explorer co the mang PATH cu
try {
  Say 'Kiem tra Node.js'
  if (Test-Path (Join-Path $Root 'runtime\node\node.exe')) { Write-Host 'Dung Node.js kem bo cai:' (Join-Path $Root 'runtime\node') }
  elseif (-not (Have 'node')) { Need-Winget 'Node.js'; Winget-Install 'OpenJS.NodeJS.LTS' }
  if (-not (Have 'node')) { throw 'Chua cai duoc Node.js. Cai Node.js 20 LTS tro len tu https://nodejs.org roi chay lai setup.cmd' }
  node --version

  Say 'Thu muc luu du lieu'
  # da chon tu truoc (cai lai, hoac TW doi o Thiet lap) thi giu nguyen; -DataDir chi dung cho lan cai dau
  node tools/folders.mjs --is-set
  $isSet = $LASTEXITCODE -eq 0
  if ($isSet) { node tools/folders.mjs }
  elseif ($DataDir) {
    node tools/folders.mjs $DataDir
    if ($LASTEXITCODE -ne 0) { throw "Khong dat duoc thu muc du lieu: $DataDir" }
  } else {
    if (-not $Yes) {
      Write-Host 'Phim dang lam, giong clone, model giong doc (khoang 1 GB) va phim thanh pham se luu vao mot thu muc.'
      Write-Host 'Nen chon o con nhieu cho trong (vi du E:\PhimHDSD). Enter = de ngay trong thu muc ung dung:' $Root
      $d = Read-Host 'Thu muc luu du lieu'
      if ($d.Trim()) { node tools/folders.mjs $d.Trim(); if ($LASTEXITCODE -ne 0) { throw 'Thu muc khong hop le' } }
      else { node tools/folders.mjs "$Root" }
    } else { node tools/folders.mjs }
  }

  Say 'Kiem tra ffmpeg'
  if (Test-Path (Join-Path $Root 'bin\ffmpeg.exe')) { Write-Host 'Dung ffmpeg kem bo cai:' (Join-Path $Root 'bin') }
  elseif (-not (Have 'ffmpeg')) { Need-Winget 'ffmpeg'; Winget-Install 'Gyan.FFmpeg' }
  if (-not (Have 'ffmpeg')) { throw 'Chua cai duoc ffmpeg. Cai thu cong: winget install Gyan.FFmpeg' }

  Say 'Kiem tra git'
  if (Test-Path (Join-Path $Root 'runtime\git\cmd\git.exe')) { Write-Host 'Dung git kem bo cai:' (Join-Path $Root 'runtime\git') }
  elseif (-not (Have 'git')) { Need-Winget 'git'; Winget-Install 'Git.Git' }
  if (-not (Have 'git')) { throw 'Chua cai duoc git. Cai thu cong: winget install Git.Git' }

  if ($BundledVieneu) { Say 'VieNeu-TTS kem bo cai (co san Python va thu vien): bo qua uv' }
  else {
    Say 'Kiem tra uv (cai Python cho VieNeu-TTS)'
    if (-not (Have 'uv')) { Need-Winget 'uv'; Winget-Install 'astral-sh.uv' }
    if (-not (Have 'uv')) { throw 'Chua cai duoc uv. Cai thu cong: winget install astral-sh.uv' }
  }

  Say 'Kiem tra Claude Code'
  # Claude Code di kem Claude Desktop (tab Code tai ve): ung dung tu dung ban nay, khong can tai qua npm (1.2.10, bay #62)
  $DesktopClaude = @(Get-ChildItem -Path "$env:LOCALAPPDATA\Claude-Data\*\claude-code\*\*\claude.exe", "$env:APPDATA\Claude\claude-code\*\claude.exe", "$env:APPDATA\Claude\claude-code\*\*\claude.exe" -ErrorAction SilentlyContinue)
  if (-not (Have 'claude') -and $DesktopClaude.Count) { Write-Host "Dung Claude Code cua Claude Desktop: $($DesktopClaude[0].FullName)" }
  elseif (-not (Have 'claude')) {
    # cai rieng trong thu muc ung dung bang npm di kem (khong can quyen quan tri, khong can winget)
    Write-Host 'Tai Claude Code (khoang 200 MB)...'
    npm install -g --prefix "$ClaudeDir" --no-fund --no-audit --allow-scripts=@anthropic-ai/claude-code @anthropic-ai/claude-code
    Refresh-Path
  }
  # chua cai duoc (mat mang): van cai tiep cac phan khac; doctor bao thieu, chay lai setup.cmd khi co mang
  if (Have 'claude') { claude --version }
  elseif (-not $DesktopClaude.Count) {
    Write-Host 'Chua cai duoc Claude Code. Cach 1: cai Claude Desktop (claude.ai/download), mo tab Code mot lan, roi mo TW Film Agent bam "Kiem tra lai".' -ForegroundColor Yellow
    Write-Host "Cach 2: neu loi EACCES o tren, nho IT cho phep $((Get-Command node).Source) ra Internet (tuong lua / phan mem diet virus) roi chay lai setup.cmd." -ForegroundColor Yellow
  }

  # bo cai .exe kem san node_modules (Remotion + trinh duyet render) va web\dist: khong can tai lai
  $BundledNpm = (Test-Path (Join-Path $Root 'node_modules\.phim-bundled')) -and (Test-Path (Join-Path $Root 'web\dist\index.html'))
  if ($BundledNpm) { Say 'Thu vien npm, Remotion va giao dien web kem bo cai: bo qua npm install' }
  else {
    Say 'Cai thu vien (npm)'
    npm install --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'npm install loi' }

    Say 'Giao dien web'
    npm run build:web
    if ($LASTEXITCODE -ne 0) { throw 'Build giao dien loi' }
  }

  Say 'Trinh duyet render, VieNeu-TTS + model giong doc, kho logo MISA'
  node tools/doctor.mjs --fix
  $ok = $LASTEXITCODE -eq 0

  if ($ok) {
    Say 'Doc thu mot cau bang VieNeu (kiem tra giong doc va ffmpeg)'
    node tools/vieneu-setup.mjs --test
    if ($LASTEXITCODE -ne 0) { $ok = $false }
  }

  if ($Autostart) {
    # autostart.mjs in trang thai dang JSON: chi bao mot dong (loi van hien qua stderr)
    node tools/autostart.mjs on | Out-Null
    if ($LASTEXITCODE -eq 0) { Write-Host "`nDa bat tu mo ung dung khi dang nhap Windows." } else { Write-Host "`nChua bat duoc tu mo khi dang nhap (bat lai o Thiet lap trong ung dung)." -ForegroundColor Yellow }
  }
  elseif (-not $Yes) {
    Say 'Tu chay khi bat may'
    $a = Read-Host 'Bat che do chay ngay khi bat may (dieu khien tu Telegram khong can dang nhap Windows)? [c/K]'
    if ($a -match '^(c|co|y|yes)$') { node tools/autostart.mjs boot-on } else {
      $b = Read-Host 'Bat tu mo khi dang nhap Windows? [C/k]'
      if ($b -notmatch '^(k|khong|n|no)$') { node tools/autostart.mjs on }
    }
  }
} catch {
  Write-Host "`nLoi: $($_.Exception.Message)" -ForegroundColor Red
  $ok = $false
}

if ($ok) { Write-Host "`nXong. Mo ung dung: bieu tuong TW Film Agent, start.cmd (hoac http://localhost:4720). Lan dau bam 'Dang nhap Claude Code'." -ForegroundColor Green }
else { Write-Host "`nCon muc chua xong (xem dau X hoac dong Loi o tren). Sua roi chay lai setup.cmd trong thu muc ung dung." -ForegroundColor Yellow }
if ($FromInstaller) {
  if ($ok) { Write-Host 'Cua so tu dong sau 10 giay...'; Start-Sleep -Seconds 10 } else { Read-Host 'Nhan Enter de dong' | Out-Null }
}
if (-not $ok) { exit 1 }
