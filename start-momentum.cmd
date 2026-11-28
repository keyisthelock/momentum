@echo off
rem Momentum - one-click local start for Windows.
rem Installs dependencies (first run only), creates the database with demo data,
rem starts the API and web app, then opens http://localhost:5173 in your browser.
cd /d "%~dp0"
title Momentum

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js is not installed. Install the LTS version from https://nodejs.org
  echo ^(Node 22.13 or newer^), then run this file again.
  pause
  exit /b 1
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
if errorlevel 1 (
  echo.
  echo Momentum needs Node.js 22.13 or newer. You have:
  node -v
  echo Update from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

echo Checking dependencies (first run takes a few minutes)...
call npm install --no-audit --no-fund
if errorlevel 1 ( echo npm install failed. & pause & exit /b 1 )

if not exist backend\data\momentum.db (
  echo Creating the database and demo data...
  call npm run db:seed
  if errorlevel 1 ( echo Database setup failed. & pause & exit /b 1 )
)

echo.
echo Starting Momentum. Your browser will open at http://localhost:5173
echo Keep this window open while you use the app. Press Ctrl+C to stop.
start "" cmd /c "timeout /t 15 >nul & start http://localhost:5173"
call npm run dev
pause
