# ==============================================================================
# SCRIPT DE PRÉPARATION HOSTINGER NODE.JS (Windows PowerShell)
# ==============================================================================
Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host "    PRÉPARATION DE LA VERSION HOSTINGER NODE.JS - COCKPIT AI" -ForegroundColor Yellow
Write-Host "==============================================================================" -ForegroundColor Cyan

if (Get-Command node -ErrorAction SilentlyContinue) {
    node pack-hostinger.cjs
} else {
    Write-Host "[ERREUR] Node.js n'est pas détecté dans votre environnement." -ForegroundColor Red
    Write-Host "Installez Node.js depuis https://nodejs.org" -ForegroundColor Yellow
}

Write-Host ""
pause
