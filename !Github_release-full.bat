@echo off
setlocal
cd /d "%~dp0"
node tools/publish-release.mjs %*
if errorlevel 1 (
  echo.
  echo [ERROR] Release publish failed.
  pause
  exit /b 1
)
echo.
pause
