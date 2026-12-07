@echo off
rem Double-click to start the Veera Gearup shop with its Node.js backend.
cd /d "%~dp0backend"
if not exist node_modules (
  echo Installing backend packages, first time only...
  call npm install --no-fund --no-audit
)
start "" cmd /c "timeout /t 2 >nul & start http://localhost:3000"
npm start
