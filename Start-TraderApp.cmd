@echo off
cd /d "%~dp0"
if not exist dist-electron\electron\main.js (
  echo Run npm install and npm run build first.
  pause
  exit /b 1
)  
call npm start
