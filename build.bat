@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js не найден. Установи LTS с https://nodejs.org ^(нужен только для сборки^)
  echo или собери установщик на GitHub: вкладка Actions -^> Build WTL-Installer -^> Run workflow.
  pause
  exit /b 1
)
call npm install || goto :err
call npm run build || goto :err
echo.
echo Done: dist\WTL-Installer.exe
pause
exit /b 0
:err
echo Build failed
pause
exit /b 1
