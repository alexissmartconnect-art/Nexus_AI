# 🚀 Guide de Démarrage Windows - Cockpit Multi-IA Pro

Si rien ne se lance ou si la fenêtre noire se referme immédiatement, voici les **3 causes les plus courantes** et la solution immédiate :

---

## ⚠️ Les 3 Causes Fréquentes & Solutions

### 1. ⚠️ L'archive ZIP n'a pas été décompressée (Cause n°1)
Si vous avez ouvert le `.zip` directement sans l'extraire, Windows empêche les scripts `.bat` de s'exécuter.
- **Solution** : Faites un **Clic Droit** sur le fichier `.zip` téléchargé > **« Extraire tout... »** > Choisissez un dossier (ex: `C:\Projets\Cockpit`).
- Allez dans ce nouveau dossier extrait pour lancer les fichiers.

### 2. ⚠️ Node.js n'est pas encore installé sur votre PC Windows
L'application nécessite le moteur JavaScript Node.js pour tourner sur votre machine.
- **Solution** :
  1. Allez sur **[https://nodejs.org/](https://nodejs.org/)**
  2. Téléchargez la version **LTS** recommandée (Windows Installer `.msi`).
  3. Lancez l'installateur et cliquez sur **Suivant** jusqu'à la fin.
  4. Redémarrez `lancer-windows.bat`.

### 3. ⚠️ Windows SmartScreen bloque le script
Windows affiche parfois une bannière bleue *"Windows a protégé votre ordinateur"*.
- **Solution** : Cliquez sur **« Informations complémentaires »** puis sur **« Exécuter quand même »**.

---

## ⚡ Méthodes de Lancement

### Option A : Double-clic sur `lancer-windows.bat` (Recommandé)
Le script a été mis à jour avec détection automatique du dossier (`cd /d %~dp0`), détection des chemins Node.js et maintien de la console ouverte en cas d'erreur.

### Option B : Double-clic sur `demarrer-console.bat`
Affiche en détail chaque étape (version de Node, installation des modules, démarrage du serveur) et ne se referme jamais automatiquement.

### Option C : Lancement direct en ligne de commande (CMD / PowerShell)
Si vous préférez exécuter les commandes vous-même :
1. Ouvrez l'**Invite de commandes (CMD)** ou **PowerShell** dans le dossier de l'application.
2. Tapez :
   ```cmd
   npm install
   ```
3. Puis tapez :
   ```cmd
   npm run dev
   ```
4. Ouvrez votre navigateur sur **http://localhost:3000**.

