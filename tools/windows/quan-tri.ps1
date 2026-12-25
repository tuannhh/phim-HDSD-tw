# Viec can quyen quan tri cua Phim HDSD TW tren Windows - tools/autostart.mjs goi qua UAC (Start-Process -Verb RunAs).
#   boot-on  : tac vu Task Scheduler "Phim HDSD TW" chay xuong khi BAT MAY, chua can dang nhap Windows
#              (chay bang tai khoan cua nguoi dung, kieu S4U = khong luu mat khau; chi dung tai nguyen tren may nay)
#              hanh dong = node.exe tools\boot-tw.mjs <thu muc cau hinh> (khong qua cmd.exe de dung/chay lai dung tien trinh)
#   boot-off : go tac vu
# Loi ghi vao $Log de tien trinh goi (khong co quyen quan tri) doc lai.
param(
  [Parameter(Mandatory = $true)][ValidateSet('boot-on', 'boot-off')][string]$Action,
  [string]$User = '',
  [string]$Node = '',
  [string]$Script = '',
  [string]$Conf = '',
  [string]$Root = '',
  [string]$Task = 'Phim HDSD TW',
  [string]$Port = '4720',
  [string]$Log = '',
  [switch]$Elevate,      # goi tu may chu o phien an: tu xin quyen quan tri (UAC) trong phien nguoi dung
  [int]$Delay = 0,       # boot-off: ghi 'ok' truoc roi cho vai giay moi tat may chu (de may chu kip tra loi trang web)
  [string]$Vbs = ''      # boot-off + Elevate: go xong thi mo lai ung dung kieu "khi dang nhap"
)
$ErrorActionPreference = 'Stop'
# $Task: ten tac vu theo kenh (ban chinh thuc 'Phim HDSD TW', ban Beta 'TW Film Agent Beta') - tools/channel.mjs
# dung tac vu dang chay + tat may chu nen con sot (tien trinh S4U: tai khoan thuong khong tat duoc)
function Stop-Boot {
  Stop-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue
  # chi tien trinh cua ung dung nay (Xuong phim dung boot.mjs / server.mjs rieng - khong dung toi)
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.SessionId -eq 0 -and $_.CommandLine -match 'tools[\\/](boot-tw|web[\\/]app-server)\.mjs' -and (-not $Conf -or $_.CommandLine.ToLower().Contains($Conf.ToLower())) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
if ($Elevate) {
  function Add-Quote($v) { '"' + $v + '"' }
  $list = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Add-Quote $PSCommandPath), '-Action', $Action, '-Task', (Add-Quote $Task), '-Conf', (Add-Quote $Conf), '-Port', $Port, '-Log', (Add-Quote $Log), '-Delay', $Delay)
  try { Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList $list }
  catch { 'CANCEL' | Set-Content -Path $Log -Encoding UTF8; exit 1223 }
  if ($Vbs -and (Test-Path -LiteralPath $Vbs) -and -not (Get-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue)) {
    for ($i = 0; $i -lt 60 -and (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 250 }
    Start-Process -FilePath wscript.exe -ArgumentList (Add-Quote $Vbs)
  }
  exit 0
}
try {
  switch ($Action) {
    'boot-on' {
      if (-not $User -or -not $Node -or -not $Script -or -not $Conf -or -not $Root) { throw 'Thieu -User / -Node / -Script / -Conf / -Root' }
      Stop-Boot
      $a = New-ScheduledTaskAction -Execute $Node -Argument ('"' + $Script + '" "' + $Conf + '"') -WorkingDirectory $Root
      $t = New-ScheduledTaskTrigger -AtStartup
      $t.Delay = 'PT20S'
      $p = New-ScheduledTaskPrincipal -UserId $User -LogonType S4U -RunLevel Limited
      $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
      Register-ScheduledTask -TaskName $Task -Action $a -Trigger $t -Principal $p -Settings $s -Description ($Task + ': mo may chu http://localhost:' + $Port + ' khi bat may (tao boi tools/autostart.mjs)') -Force | Out-Null
    }
    'boot-off' {
      if ($Delay -gt 0) { if ($Log) { 'ok' | Set-Content -Path $Log -Encoding UTF8 }; Start-Sleep -Seconds $Delay }
      Stop-Boot; Unregister-ScheduledTask -TaskName $Task -Confirm:$false -ErrorAction SilentlyContinue
    }
  }
  if ($Log) { 'ok' | Set-Content -Path $Log -Encoding UTF8 }
  exit 0
} catch {
  if ($Log) { ($_ | Out-String) | Set-Content -Path $Log -Encoding UTF8 }
  exit 1
}
