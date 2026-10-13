@echo off
cd /d "%~dp0"
title Cockpit Multi-IA Pro - Diagnostic Complet
cls

echo ===============================================================================
echo                DIAGNOSTIC COMPLET SYSTEME WINDOWS
echo ===============================================================================
echo Dossier : %CD%
echo.

echo --- 1. TEST COMMANDE NODE ---
node -v
if %errorlevel% neq 0 (
    echo [ECHEC] "node" non reconnu directement dans PATH.
    echo Test des chemins standards d'installation...
    if exist "C:\Program Files\nodejs\node.exe" (
        echo [TROUVE] Node existe dans "C:\Program Files\nodejs\node.exe" !
        set "PATH=C:\Program Files\nodejs;%PATH%"
    ) else (
        echo [ABSENT] "C:\Program Files\nodejs\node.exe" non trouve.
    )
) else (
    echo [SUCCES] Node fonctionne correctement.
)

echo.
echo --- 2. TEST COMMANDE NPM ---
npm -v
if %errorlevel% neq 0 (
    echo [ECHEC] "npm" non reconnu.
) else (
    echo [SUCCES] NPM fonctionne correctement.
)

echo.
echo --- 3. TEST FICHIERS DU PROJET ---
if exist "package.json" (
    echo [SUCCES] package.json present.
) else (
    echo [ERREUR CRITIQUE] package.json introuvable ! Etes-vous dans une archive ZIP non extraite ?
)

if exist "server.ts" (
    echo [SUCCES] server.ts present.
) else (
    echo [ERREUR CRITIQUE] server.ts introuvable !
)

echo.
echo ===============================================================================
echo Fin du diagnostic.
echo Si des erreurs apparaissent ci-dessus, faites une capture d'ecran ou notez le message.
echo ===============================================================================
echo.
pause
