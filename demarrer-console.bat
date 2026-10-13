@echo off
cd /d "%~dp0"
title Cockpit Multi-IA Pro - Terminal Manuel
cls
echo =====================================================================
echo    COCKPIT MULTI-IA PRO - TERMINAL DE SECOURS WINDOWS
echo =====================================================================
echo.
echo 1. Verification de Node.js...
node -v
if %errorlevel% neq 0 (
    echo [ERREUR] Node.js n'est pas installe. Installez-le depuis https://nodejs.org/
    pause
    exit /b 1
)

echo.
echo 2. Installation des dependances (npm install)...
call npm install

echo.
echo 3. Lancement de l'application et ouverture du navigateur...
echo Ouverture automatique de http://localhost:3000 dans votre navigateur...
echo.
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
call npm run dev

pause
