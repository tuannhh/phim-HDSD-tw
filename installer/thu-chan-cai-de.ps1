# Thử chặn cài đè bản cũ: dựng bộ cài thử nhỏ (thu-chan-cai-de.iss), gieo số bản giả vào khoá gỡ cài đặt của app,
# chạy bộ cài thử im lặng và kiểm mã thoát (0 = cho cài, 1 = bị chặn). Xoá khoá giả khi xong.
# Chỉ chạy trên máy KHÔNG cài TW Film Agent thật (khoá này là của app thật); máy có sẵn khoá thì dừng.
# Chạy: powershell -File installer\thu-chan-cai-de.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$iscc = Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'
if (-not (Test-Path $iscc)) { $iscc = 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe' }
$out = Join-Path (Split-Path -Parent $here) 'dist-installer\thu-chan'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{94115128-44C9-498C-9A61-E7A392A68EC9}_is1'
if (Test-Path $key) { throw 'Máy này đã cài TW Film Agent thật (có khoá gỡ cài đặt). Chạy bài thử trên máy khác.' }

$cases = @(
  @{ ins = $null;    set = '1.2.1';  allow = $false; want = 0 },  # máy chưa cài
  @{ ins = '1.2.0';  set = '1.1.1';  allow = $false; want = 1 },  # bản cũ đè bản mới: chặn
  @{ ins = '1.2.0';  set = '1.2.0';  allow = $false; want = 0 },  # cài lại cùng bản: được
  @{ ins = '1.2.0';  set = '1.2.1';  allow = $false; want = 0 },  # lên bản mới: được
  @{ ins = '1.2.10'; set = '1.2.1';  allow = $false; want = 1 },  # so từng phần số: 1.2.10 mới hơn 1.2.1
  @{ ins = '1.2.1';  set = '1.2.10'; allow = $false; want = 0 },
  @{ ins = '1.1.1';  set = '1.2.1';  allow = $false; want = 0 },
  @{ ins = '1.2.0';  set = '1.1.1';  allow = $true;  want = 0 }   # hạ bản có chủ đích
)
$bad = 0
try {
  foreach ($v in ($cases | ForEach-Object { $_.set } | Sort-Object -Unique)) {
    & $iscc /Qp "/DAppVersion=$v" "/DOutDir=$out" (Join-Path $here 'thu-chan-cai-de.iss') | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "ISCC lỗi khi dựng bản thử $v" }
  }
  foreach ($c in $cases) {
    if (Test-Path $key) { Remove-Item $key -Recurse -Force }
    if ($c.ins) { New-Item $key -Force | Out-Null; Set-ItemProperty $key DisplayVersion $c.ins; Set-ItemProperty $key InstallLocation 'D:\TWFilmAgent\' }
    $a = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART')
    if ($c.allow) { $a += '/ALLOWDOWNGRADE=1' }
    $p = Start-Process (Join-Path $out "thu-$($c.set).exe") -ArgumentList $a -Wait -PassThru
    $ok = $p.ExitCode -eq $c.want
    if (-not $ok) { $bad++ }
    '{0,-5} máy có={1,-7} bộ cài={2,-7} /ALLOWDOWNGRADE={3,-5} mã thoát={4} (mong {5})' -f $(if ($ok) { 'ĐÚNG' } else { 'SAI' }), $c.ins, $c.set, $c.allow, $p.ExitCode, $c.want
  }
} finally {
  if (Test-Path $key) { Remove-Item $key -Recurse -Force }
}
if ($bad) { throw "$bad trường hợp sai" }
'Tất cả đúng.'
