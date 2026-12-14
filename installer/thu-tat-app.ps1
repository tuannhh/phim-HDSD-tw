# Thử cài đè khi ứng dụng đang chạy (bẫy #63): cài bộ cài thử vào thư mục tạm, chạy runtime\node\node.exe trong đó, rồi cài đè.
# Bản không tắt app phải hỏng (giữ đúng lỗi "DeleteFile failed; code 5"), bản có tắt app phải cài được và node.exe đó bị tắt.
# Chạy: powershell -File installer\thu-tat-app.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$iscc = Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'
if (-not (Test-Path $iscc)) { $iscc = 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe' }
$out = Join-Path (Split-Path -Parent $here) 'dist-installer\thu-tat'
$node = (Get-Command node).Source
foreach ($d in @(@(), @('/DKhongTat=1'))) {
  & $iscc /Qp "/DOutDir=$out" "/DNodeExe=$node" @d (Join-Path $here 'thu-tat-app.iss') | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'ISCC lỗi' }
}
$bad = 0
foreach ($c in @(@{ exe = 'thu-tat-khong'; want = 'hỏng' }, @{ exe = 'thu-tat-co'; want = 'được' })) {
  $dir = Join-Path $env:TEMP ("thu-tat-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
  $a = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/DIR=$dir", "/LOG=$dir.log")
  $p = Start-Process (Join-Path $out "$($c.exe).exe") -ArgumentList $a -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "Lần cài đầu lỗi ($($c.exe)): $($p.ExitCode)" }
  $run = Start-Process (Join-Path $dir 'runtime\node\node.exe') -ArgumentList '-e', 'setInterval(()=>{},1e9)' -WindowStyle Hidden -PassThru
  Start-Sleep -Seconds 1
  $p = Start-Process (Join-Path $out "$($c.exe).exe") -ArgumentList $a -Wait -PassThru
  $alive = -not $run.HasExited
  $log = Get-Content "$dir.log" -Raw
  $got = if ($p.ExitCode -eq 0) { 'được' } else { 'hỏng' }
  $ok = $got -eq $c.want
  if (-not $ok) { $bad++ }
  '{0,-5} {1,-14} cài đè {2} (mong {3}), mã thoát {4}, node.exe cũ còn chạy: {5}{6}' -f $(if ($ok) { 'ĐÚNG' } else { 'SAI' }), $c.exe, $got, $c.want, $p.ExitCode, $alive, $(if ($log -match 'DeleteFile failed; code 5') { ' — log có "DeleteFile failed; code 5"' } else { '' })
  if ($alive) { Stop-Process -Id $run.Id -Force }
  Start-Sleep -Seconds 1
  Remove-Item $dir, "$dir.log" -Recurse -Force -ErrorAction SilentlyContinue
}
if ($bad) { exit 1 }
