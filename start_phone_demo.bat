@echo off
title FarmPulse AI - Phone & Final Round Demo Launcher
cd /d "%~dp0"
echo ===================================================
echo   FarmPulse AI - Mobile Phone Demo Server
echo ===================================================
echo.
echo 1. Connect your phone and PC to the SAME Wi-Fi (or phone Hotspot).
echo 2. Open the LAN URL shown below on Chrome (Android) or Safari (iPhone).
echo 3. Optional HTTPS link for ANY mobile network (if Wi-Fi blocks local IP):
echo    Run in another terminal:
echo      ssh -o StrictHostKeyChecking=no -R 80:127.0.0.1:5000 nokey@localhost.run
echo.
"%~dp0.venv\Scripts\python.exe" app.py
pause
