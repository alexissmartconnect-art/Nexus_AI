#!/bin/bash
# ==============================================================================
# SCRIPT DE DÉPLOIEMENT AUTOMATIQUE HOSTINGER (GIT PULL & RESTART)
# ==============================================================================

set -e

echo "🚀 [Hostinger Deploy] Démarrage du déploiement NEXUS AI..."

# 1. Vérification de la présence de Git
if [ -d ".git" ]; then
  echo "📥 [1/4] Récupération des dernières modifications depuis GitHub..."
  git fetch --all
  git reset --hard origin/main || git reset --hard origin/master
fi

# 2. Installation des dépendances
echo "📦 [2/4] Installation des dépendances Node.js..."
npm install --omit=dev

# 3. Compilation du projet
echo "⚙️ [3/4] Compilation du bundle Frontend (Vite) et Backend (esbuild)..."
npm run build

# 4. Redémarrage du processus PM2 / Node.js
echo "🔄 [4/4] Redémarrage du serveur Node.js..."
if command -v pm2 &> /dev/null; then
  pm2 reload ecosystem.config.cjs || pm2 start ecosystem.config.cjs
  pm2 save
  echo "✅ Application rechargée avec succès via PM2 !"
else
  echo "⚠️ PM2 non détecté. Vous pouvez démarrer le serveur via 'node build/server.cjs'."
fi

echo "🎉 [Hostinger Deploy] Déploiement terminé avec succès !"
