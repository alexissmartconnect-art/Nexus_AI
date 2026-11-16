# Étape 1: Construction de l'application
FROM node:22-alpine AS builder

WORKDIR /app

# Copie des fichiers de dépendances
COPY package.json package-lock.json* bun.lock* ./

# Installation propre des dépendances
RUN npm ci

# Copie du code source complet
COPY . .

# Construction de l'application (Vite + esbuild backend)
RUN npm run build

# Étape 2: Image d'exécution légère de production
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Outils système utilisés par le serveur (paquets Alpine vérifiés, mais l'image n'a pas pu être construite ici) :
#  - python3 + numpy/Pillow + ffmpeg : moteur de rendu /api/python/* (aperçus et rendus vidéo) ;
#  - yt-dlp : analyse de vidéos virales (optionnel : sans lui, la route répond proprement sans l'outil) ;
#  - py3-requests / py3-psutil : diagnostic /api/python/status.
# Sans eux, ces fonctions renvoient « non prêt » mais l'application démarre normalement.
RUN apk add --no-cache python3 py3-numpy py3-pillow py3-requests py3-psutil ffmpeg yt-dlp

# Navigateur interne : image légère par défaut. Construire avec --build-arg INSTALL_CHROMIUM=1 pour
# embarquer Chromium (~300 Mo) et activer réellement l'onglet « Navigateur Chromium » et les outils browser_*.
# Sans ce binaire, l'application démarre normalement et l'API répond « BROWSER_UNAVAILABLE ».
ARG INSTALL_CHROMIUM=0
RUN if [ "$INSTALL_CHROMIUM" = "1" ]; then apk add --no-cache chromium nss freetype harfbuzz ttf-freefont; fi

# Copie des fichiers nécessaires au runtime
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
# Le bundle serveur est volontairement hors de la racine statique (dist/) :
# il n'est donc JAMAIS téléchargeable par le navigateur, source map comprise.
COPY --from=builder /app/build ./build

# Exposition du port
EXPOSE 3000

# Lancement du serveur unifié
CMD ["node", "build/server.cjs"]
