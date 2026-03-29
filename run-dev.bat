@echo off
set PATH=%PATH%;%USERPROFILE%\scoop\apps\mingw\current\bin

:: Tuer tout processus orphelin sur le port 5173 (Vite) avant de démarrer
for /f "tokens=5" %%a in ('netstat -ano 2^>nul ^| findstr ":5173 "') do (
    taskkill /PID %%a /F >nul 2>&1
)

npm run tauri dev
