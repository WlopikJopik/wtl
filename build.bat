@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install LTS from https://nodejs.org - it is needed only to build.
  echo Or build on GitHub: Actions - Build WTL-Installer - Run workflow.
  pause
  exit /b 1
)
call npm install
if errorlevel 1 goto err
call npm run build
if errorlevel 1 goto err
echo.
echo Done: dist\WTL-Installer.exe
pause
exit /b 0
:err
echo Build failed
pause
exit /b 1
