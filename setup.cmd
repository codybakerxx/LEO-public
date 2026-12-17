@echo off
rem Double-click this file to put LEO online (or update it). It only uses Cloudflare's free plan.
title LEO setup
cd /d "%~dp0backend"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo LEO needs Node.js first. Install the LTS version from https://nodejs.org
  echo then double-click setup.cmd again.
  echo.
  pause
  exit /b 1
)
echo Getting LEO's tools ready. This takes a minute the first time...
call npm install --no-fund --no-audit --loglevel=error
if errorlevel 1 (
  echo Something went wrong getting the tools. Check your internet connection and try again.
  pause
  exit /b 1
)
node scripts\setup.mjs
pause
