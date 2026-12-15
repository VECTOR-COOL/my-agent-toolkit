@echo off
setlocal
chcp 65001 >nul
node "%~dp0install-codex.mjs" %*
if errorlevel 1 (
  echo Installation failed. Check Node.js, npm and Codex CLI.
  pause
  exit /b 1
)
pause
