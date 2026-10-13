# Lanceur PowerShell pour Cockpit Multi-IA Pro
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "=====================================================================" -ForegroundColor Cyan
Write-Host "          🚀 COCKPIT MULTI-IA PRO - DEMARRAGE WINDOWS (PowerShell)" -ForegroundColor Cyan
Write-Host "=====================================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Verification de Node.js
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[ERREUR] Node.js n'est pas détecté." -ForegroundColor Red
    Write-Host "Veuillez installer Node.js (version LTS recommandée) depuis https://nodejs.org/" -ForegroundColor Yellow
    Read-Host "Appuyez sur Entrée pour quitter..."
    exit 1
}

$nodeVer = node -v
Write-Host "[OK] Node.js détecté : $nodeVer" -ForegroundColor Green

# 2. Verification du fichier .env
if (-not (Test-Path ".env")) {
    Write-Host "[INFO] Création du fichier .env..." -ForegroundColor Yellow
    if (Test-Path ".env.example") {
        Copy-Item ".env.example" ".env"
    } else {
        Set-Content -Path ".env" -Value "GEMINI_API_KEY=`nPORT=3000"
    }
    Write-Host "[INFO] N'oubliez pas d'ajouter votre GEMINI_API_KEY dans le fichier .env si nécessaire." -ForegroundColor Yellow
}

# 3. Installation des dépendances si nécessaire
if (-not (Test-Path "node_modules")) {
    Write-Host "[INSTALL] Installation des dépendances npm..." -ForegroundColor Cyan
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERREUR] Échec de l'installation des dépendances." -ForegroundColor Red
        Read-Host "Appuyez sur Entrée pour quitter..."
        exit 1
    }
    Write-Host "[OK] Dépendances installées avec succès." -ForegroundColor Green
}

# 4. Lancement du serveur
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host "  Démarrage de l'application sur http://localhost:3000" -ForegroundColor Green
Write-Host "  Appuyez sur Ctrl+C pour arrêter le serveur." -ForegroundColor Gray
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host ""

Start-Job -ScriptBlock {
    Start-Sleep -Seconds 3
    Start-Process "http://localhost:3000"
} | Out-Null

npm run dev
