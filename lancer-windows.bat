@echo off
cd /d "%~dp0"
title Cockpit Multi-IA Pro - Diagnostic et Demarrage
cls

echo ===============================================================================
echo            COCKPIT MULTI-IA PRO - ASSISTANT DE DEMARRAGE WINDOWS
echo ===============================================================================
echo Dossier actuel : %CD%
echo.

:: 1. Recherche du binaire Node.js
echo [1/4] Verification de l'installation de Node.js...
where node >nul 2>nul
if %errorlevel% neq 0 (
    if exist "C:\Program Files\nodejs\node.exe" (
        set "PATH=C:\Program Files\nodejs;%PATH%"
    ) else if exist "C:\Program Files (x86)\nodejs\node.exe" (
        set "PATH=C:\Program Files (x86)\nodejs;%PATH%"
    ) else if exist "%LOCALAPPDATA%\Programs\node\node.exe" (
        set "PATH=%LOCALAPPDATA%\Programs\node;%PATH%"
    )
)

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo.
    echo ===============================================================================
    echo [ERREUR] Node.js n'a pas ete trouve dans le systeme !
    echo ===============================================================================
    echo Causes possibles :
    echo 1. Node.js vient d'etre installe mais l'explorateur Windows n'a pas encore pris
    echo    en compte les nouvelles variables d'environnement (redemarrez votre PC ou
    echo    fermez et rouvrez votre session Windows).
    echo 2. Node.js n'a pas termine son installation.
    echo.
    echo Rendez-vous sur https://nodejs.org/ pour installer la version LTS si besoin.
    echo ===============================================================================
    echo.
    pause
    exit /b 1
)

echo [OK] Node.js est present :
call node -v
echo [OK] NPM est present :
call npm -v
echo.

:: 2. Fichier .env
echo [2/4] Verification du fichier de configuration .env...
if not exist ".env" (
    if exist ".env.example" (
        copy ".env.example" ".env" >nul
    ) else (
        echo GEMINI_API_KEY= > ".env"
    )
    echo [OK] Fichier .env cree.
) else (
    echo [OK] Fichier .env present.
)
echo.

:: 3. Installation des dependances
echo [3/4] Verification des dependances (node_modules)...
if not exist "node_modules\" (
    echo [INFO] Installation des modules en cours via npm install...
    call npm.cmd install
    if %errorlevel% neq 0 (
        echo.
        echo [ERREUR] npm install a rencontre une erreur.
        pause
        exit /b 1
    )
    echo [OK] Modules installes avec succes.
) else (
    echo [OK] Modules deja presents.
)
echo.

:: 4. Lancement du serveur et ouverture automatique du navigateur
echo [4/4] Lancement du serveur Cockpit Multi-IA Pro...
echo.
echo ===============================================================================
echo  Application active sur : http://localhost:3000
echo  Ouverture automatique de votre navigateur (index.html)...
echo  (Gardez cette fenetre de commande ouverte pendant l'utilisation)
echo ===============================================================================
echo.

:: Lancement automatique du navigateur par timer d'arriere-plan
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"

:: Tentative 1 : via npm run dev
call npm.cmd run dev
if %errorlevel% neq 0 (
    echo.
    echo [INFO] Tentative de lancement direct via npx tsx server.ts...
    set NODE_ENV=development
    call npx.cmd tsx server.ts
)

echo.
echo Le serveur a ete arrete.
pause
