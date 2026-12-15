@echo off
setlocal
chcp 65001 >nul
if "%~1"=="" (
  node "%~dp0install-codex.mjs" --register-only
) else (
  node "%~dp0install-codex.mjs" %*
)
if errorlevel 1 (
  echo Installation failed. Check Node.js, npm and Codex CLI.
  pause
  exit /b 1
)
pause
