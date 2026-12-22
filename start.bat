@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Opening nodejs.org ...
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Paste your Gemini API key into .env, save it and close Notepad.
  notepad ".env"
)
start "" http://localhost:8787
node server.mjs
pause
