@echo off
rem Mo TW Film Agent: chay may chu nen (neu chua chay) roi mo trinh duyet o dia chi co dinh http://localhost:4720
cd /d "%~dp0"
rem vua cai Node bang bo cai ma PATH chua cap nhat: dung thang ban trong Program Files
set "NODE=node"
where node >nul 2>nul || if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort 4720 -State Listen -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath '%NODE%' -ArgumentList 'tools/web/app-server.mjs' -WorkingDirectory '%~dp0.'; Start-Sleep -Seconds 2 }"
start "" http://localhost:4720
