# 🌐 Guide Complet de Déploiement Hostinger — Cockpit AI Orchestrator

Ce guide vous donne toutes les étapes pour déployer votre application **Cockpit AI** sur **Hostinger** à partir d'une **archive unique tout-en-un**, avec une garantie absolue de **sécurité Zero Exposure pour vos clés API**.

---

## 🔒 Règle de Sécurité Fondamentale : Zéro Exposition des Clés API

> **IMPORTANT (Sécurité Hostinger) :**
> - **Ne jamais insérer vos clés API dans le code client ou les fichiers statiques HTML/JS.**
> - Dans cette architecture, les clés d'API (Google Gemini, OpenRouter, Anthropic, Mistral, etc.) sont gérées **exclusivement par le serveur backend Node.js (`server.cjs`)**.
> - Toutes les requêtes de l'Orbe vocal et du Chat Studio transitent via les routes sécurisées `/api/stream/*` et `/api/*`.
> - **Résultat :** Aucun visiteur de votre site web sur Hostinger ne peut accéder, inspecter ou dérober vos clés d'API dans la console développeur ou les requêtes réseau.

---

## 📦 L'Archive Unique Tout-en-Un

👉 **`hostinger-complet.zip`** *(ou son miroir `hostinger-nodejs.zip`)*

Cette archive contient **TOUT** le projet à jour :
1. **Backend Node.js Sécurisé** : `server.cjs` (et `build/server.cjs`), `package.json`, `ecosystem.config.cjs` (PM2) et le Dockerfile.
2. **Application Frontend Compilée** : Le dossier `dist/` et `public_html/` avec le fichier `.htaccess` haute sécurité.
3. **Fichier de configuration sécurisé** : `.env.example` pour définir vos variables sur le serveur sans les exposer.
4. **Scripts Windows locaux** : `lancer-windows.bat` et `demarrer-console.bat`.

---

## 🐙 MÉTHODE 1 : Déploiement Automatique via GitHub (Recommandé)

### Option A : Déploiement Git Direct via le hPanel Hostinger
1. Dans votre **hPanel Hostinger**, allez dans la section **Avancé > Git** (ou **Gestionnaire Git**).
2. Cliquez sur **Créer un nouveau dépôt** :
   - **URL du dépôt** : `https://github.com/votre-compte/votre-depot.git`
   - **Branche** : `main` (ou `master`)
   - **Dossier d'installation** : `public_html` (ou la racine de votre application Node.js).
3. Cliquez sur **Créer**.
4. Activez le **Webhook de déploiement automatique** :
   - Copiez l'URL du Webhook fournie par Hostinger.
   - Rendez-vous sur votre dépôt GitHub > **Settings > Webhooks > Add webhook**.
   - Collez l'URL et choisissez l'événement **Just the push event**.
5. Dans la section **Node.js** du hPanel :
   - **Fichier de démarrage** : `build/server.cjs` (ou `server.cjs` à la racine)
   - Cliquez sur **Installer les dépendances** (`npm install --omit=dev`)
   - Cliquez sur **Démarrer**.

À chaque `git push`, Hostinger téléchargera et rechargera automatiquement votre projet !

---

### Option B : Déploiement Automatisé via GitHub Actions (CI/CD)
Le fichier `.github/workflows/deploy-hostinger.yml` inclus dans le dépôt compile et déploie automatiquement l'application à chaque push sur `main`.

Pour l'activer, ajoutez ces **Secrets** dans votre dépôt GitHub (**Settings > Secrets and variables > Actions**) :
- `HOSTINGER_SSH_HOST` : Adresse IP de votre serveur Hostinger (ou nom de domaine).
- `HOSTINGER_SSH_USER` : Nom d'utilisateur SSH (ex: `u123456789`).
- `HOSTINGER_SSH_KEY` : Clé privée SSH (OpenSSH).
- `HOSTINGER_SSH_PORT` : Port SSH (`65002` par défaut sur Hostinger).
- `HOSTINGER_TARGET_DIR` : Chemin de destination sur le serveur (ex: `/home/u123456789/domains/votre-domaine.com/public_html`).

---

## ⚡ MÉTHODE 2 : Hébergement Node.js Hostinger (hPanel Node.js Manuel)
*Méthode optimale pour activer le backend proxy sécurisé et l'Orbe vocal sans exposer aucune clé.*

### Étape 1 : Créer l'application Node.js dans le hPanel
1. Dans votre **Hostinger hPanel**, allez dans la section **Node.js** (ou Gestionnaire d'applications).
2. Cliquez sur **Créer une application Node.js** :
   - **Version Node.js** : `22.x` ou `20.x` (LTS recommandée).
   - **Mode** : `Production`.
   - **Racine d'application** : `cockpit-ai` (ou la racine de votre domaine).
   - **Fichier de démarrage (Application startup file)** : `build/server.cjs` *(ou `server.cjs`)*.
   > ⚠️ Ne désignez jamais `dist/` comme racine web si vous y placez le bundle : `dist/`
   > est l'application cliente servie par Express. Le serveur vit dans `build/`, et les
   > source maps (`.map`, qui contiennent le code source complet) n'y sont jamais copiées.
3. Cliquez sur **Créer**.

### Étape 2 : Uploader et décompresser l'archive
1. Ouvrez le **Gestionnaire de fichiers** (File Manager) d'Hostinger.
2. Rendez-vous dans le dossier racine de votre application (`cockpit-ai`).
3. Uploadez **`hostinger-complet.zip`**.
4. Clic droit sur le fichier zip > **Extraire (Extract)** directement dans ce dossier.

### Étape 3 : Configurer vos Clés API sur le Serveur (Zero Exposure)
1. Dans l'onglet **Variables d'environnement** de la section Node.js du hPanel (ou dans un fichier `.env` sur le serveur) :
   - `GEMINI_API_KEY=votre_cle_gemini`
   - `OPENROUTER_API_KEY=votre_cle_openrouter` (optionnel)
   - `PORT=3000`
2. Cliquez sur **Exécuter NPM Install** (ou **Install Dependencies**).
3. Cliquez sur **Démarrer l'application** (ou **Redémarrer**).

🎉 **Votre application est en ligne !** Le backend proxy protège vos clés et sert l'Orbe 3D, le Chat Studio et l'économie de tokens en toute sécurité.

---

## 🐳 MÉTHODE 2 : Hébergement VPS Hostinger (Docker ou PM2)
*Idéal si vous disposez d'un VPS Hostinger (KVM) pour des performances maximales.*

### Avec PM2 :
```bash
unzip hostinger-complet.zip -d cockpit-ai
cd cockpit-ai
npm install --omit=dev
# Configurer les clés dans .env
cp .env.example .env
nano .env
# Démarrer le cluster PM2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

### Connexion SSH directe (Port 65002) :
Votre serveur Hostinger est accessible directement via le port **65002** :
```bash
ssh <votre_username>@<votre_ip_hostinger> -p 65002
```
*Astuce : Vous pouvez piloter et diagnostiquer votre serveur directement depuis Cockpit AI via la console d'administration sécurisée.*

---

## ⚠️ Note sur l'Hébergement Web Mutualisé Simple (Sans Node.js)
Si votre offre Hostinger ne dispose pas du module Node.js (hébergement PHP / mutualisé basique) :
- Le dossier `public_html/` contient l'interface utilisateur.
- Cependant, les appels d'IA (`/api/*`) nécessitent impérativement un serveur backend pour relayer les requêtes afin de ne pas divulguer vos clés d'API aux internautes.
- Si le backend n'est pas actif, l'application affichera un message d'erreur clair indiquant qu'aucun serveur Node.js n'a été détecté (erreur HTTP 404). Rien n'est inventé ou simulé.

---

## 🔐 Autoriser votre domaine sur Firebase Authentication

Pour que la connexion Google et Email fonctionne sur votre nom de domaine Hostinger :
1. Rendez-vous sur la **[Console Firebase](https://console.firebase.google.com)**.
2. Ouvrez votre projet Firebase.
3. Allez dans **Authentication** > onglet **Paramètres (Settings)**.
4. Descendez jusqu'à **Domaines autorisés (Authorized domains)**.
5. Cliquez sur **Ajouter un domaine** et entrez votre domaine (ex : `mon-domaine.fr`).

---

## 🔒 Restreindre la clé Firebase (domaines autorisés + API limitées)

La clé de configuration Firebase du client (`firebase-applet-config.json`) est publique par nature.
Sa protection repose sur deux réglages à faire dans la console Google Cloud, **pas dans le code** :

1. **Restriction par domaines** : dans *Google Cloud Console → APIs & Services → Identifiants*,
   ouvrez la clé API utilisée par Firebase et ajoutez, dans « Restrictions d'application »
   (référents HTTP), uniquement les domaines de production (ex. `https://votre-domaine.fr/*`).
   Le blocage par domaine ne peut pas être appliqué depuis le code du projet.
2. **API limitées** : dans la même clé, restreignez « Restrictions d'API » aux seules API utilisées
   par l'application : **Firebase Auth** (Identity Toolkit) et **Cloud Firestore**. Refusez le reste.

Vérifiez ensuite que l'application fonctionne (connexion, lecture et écriture Firestore) depuis le
domaine autorisé, et qu'elle est refusée depuis un autre domaine. Ces vérifications ne peuvent pas
être faites depuis l'environnement de développement : elles doivent être réalisées par l'exploitant.

## 🔄 Reconstruire le ZIP Tout-en-Un à tout moment

Pour recompiler le frontend et le backend et générer l'archive complète à jour :
```bash
npm run build:hostinger
```
*(ou double-cliquez sur `preparer-hostinger.bat` sous Windows).*
