@echo off
rem Mo Phim HDSD TW: chay may chu nen (neu chua chay) roi mo trinh duyet o dia chi co dinh http://localhost:4720
cd /d "%~dp0"
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalPort 4720 -State Listen -ErrorAction SilentlyContinue)) { Start-Process -WindowStyle Hidden -FilePath node -ArgumentList 'tools/web/app-server.mjs' -WorkingDirectory '%~dp0.'; Start-Sleep -Seconds 2 }"
start "" http://localhost:4720
