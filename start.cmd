@echo off
rem Mo TW Film Agent: chay may chu nen (neu chua chay) roi mo trinh duyet. Cong theo kenh (tools\channel.mjs): ban chinh thuc 4720, ban Beta 5720
cd /d "%~dp0"
rem uu tien Node.js di kem bo cai (runtime\node); khong co thi dung ban tren may (PATH cu: thu Program Files)
set "NODE=node"
where node >nul 2>nul || if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if exist "%~dp0runtime\node\node.exe" set "NODE=%~dp0runtime\node\node.exe"
set "APP_PORT=4720"
for /f "delims=" %%p in ('""%NODE%" tools\channel.mjs port"') do set "APP_PORT=%%p"
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort %APP_PORT% -State Listen -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath '%NODE%' -ArgumentList 'tools/web/app-server.mjs' -WorkingDirectory '%~dp0.'; Start-Sleep -Seconds 2 }"
start "" http://localhost:%APP_PORT%
