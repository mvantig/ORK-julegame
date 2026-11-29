@echo off
REM Double-click this file to start ORK Jule-Erg with bots on ergs 2-4 and erg 1 free for a real PM5.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this file again.
  pause
  exit /b
)
if not exist node_modules (
  echo First start: downloading the parts the game needs. This takes about a minute...
  call npm install
)
echo Starting the game. Keep this window open while you play. Close it to stop.
call npm run dev -- --open "/?sim=2,3,4"
pause
