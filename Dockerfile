# Étape 1: Construction de l'application
FROM node:22-alpine AS builder

WORKDIR /app

# Copie des fichiers de dépendances
COPY package.json package-lock.json* bun.lock* ./

# Installation propre des dépendances
RUN npm install

# Copie du code source complet
COPY . .

# Construction de l'application (Vite + esbuild backend)
RUN npm run build

# Étape 2: Image d'exécution légère de production
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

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
