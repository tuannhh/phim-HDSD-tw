@echo off
rem Mo TW Film Agent: chay may chu nen (neu chua chay) roi mo trinh duyet o dia chi co dinh http://localhost:4720
cd /d "%~dp0"
rem uu tien Node.js di kem bo cai (runtime\node); khong co thi dung ban tren may (PATH cu: thu Program Files)
set "NODE=node"
where node >nul 2>nul || if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if exist "%~dp0runtime\node\node.exe" set "NODE=%~dp0runtime\node\node.exe"
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort 4720 -State Listen -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath '%NODE%' -ArgumentList 'tools/web/app-server.mjs' -WorkingDirectory '%~dp0.'; Start-Sleep -Seconds 2 }"
start "" http://localhost:4720
