@echo off
setlocal
cd /d "%~dp0"
if exist "installer\runtime\Voca.exe" (
  start "" "installer\runtime\Voca.exe" "%~dp0."
  exit /b
)
if exist "%LOCALAPPDATA%\Programs\XiaoqiSpeakingCoach\runtime\Voca.exe" (
  start "" "%LOCALAPPDATA%\Programs\XiaoqiSpeakingCoach\runtime\Voca.exe" "%~dp0."
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-windows.ps1"
