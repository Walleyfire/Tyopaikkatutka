@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-windows.ps1"
if errorlevel 1 (
  echo Rakennus epaonnistui. Katso ylla oleva virhe.
  pause
  exit /b 1
)
echo Rakennus valmis. Tarkista src-tauri\target\release\bundle.
pause
