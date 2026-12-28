@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Сначала установите Node.js с https://nodejs.org и запустите этот файл снова. & pause & exit /b 1)
if not exist node_modules call npm install --omit=dev --no-audit --no-fund || (pause & exit /b 1)
start "" cmd /c "timeout /t 5 >nul & start http://localhost:3000"
node server/index.ts
pause
