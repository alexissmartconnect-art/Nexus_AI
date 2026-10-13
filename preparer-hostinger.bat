@echo off
setlocal enabledelayedexpansion
cls

echo ==============================================================================
echo    PREPARATION DE L'ARCHIVE TOUT-EN-UN : HOSTINGER ET WINDOWS
echo ==============================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    if exist "C:\Program Files\nodejs\node.exe" (
        set "PATH=%PATH%;C:\Program Files\nodejs"
    ) else if exist "C:\Program Files (x86)\nodejs\node.exe" (
        set "PATH=%PATH%;C:\Program Files (x86)\nodejs"
    ) else if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" (
        set "PATH=%PATH%;%LOCALAPPDATA%\Programs\nodejs"
    ) else (
        echo [ERREUR] Node.js n'a pas ete trouve sur votre ordinateur.
        echo Veuillez installer Node.js depuis https://nodejs.org
        pause
        exit /b 1
    )
)

echo [1/2] Lancement de la creation du ZIP tout-en-un...
call node pack-hostinger.cjs

if %errorlevel% neq 0 (
    echo.
    echo [ERREUR] Une erreur est survenue lors du packaging.
    pause
    exit /b 1
)

echo.
echo ==============================================================================
echo                 VOTRE ARCHIVE TOUT-EN-UN EST PRETE !
echo ==============================================================================
echo.
echo Fichier genere :
echo   ==^> hostinger-complet.zip (et hostinger-nodejs.zip)
echo.
echo Ce ZIP contient TOUT a jour :
echo   - Dossier public_html/ (pour hebergement web simple Hostinger)
echo   - Backend Node.js server.cjs (pour Hostinger Node.js et VPS)
echo   - Script Windows lancer-windows.bat (pour PC local)
echo.
echo Consultez GUIDE_HOSTINGER.md pour les instructions pas a pas.
echo ==============================================================================
pause
