# Nexus Android — APK de test

L'APK est une Trusted Web Activity (TWA) qui ouvre le site hébergé directement sur le chat. Il ne contient pas le serveur ni les modèles IA : Android 8 (API 26) minimum, Internet et un navigateur Android compatible à jour sont nécessaires. Les fonctions et la connexion Google restent celles du site. Ce n'est pas une application native autonome ni une garantie de compatibilité avec tous les appareils.

## Installation

Dans le site déployé, ouvrez **Paramètres → Application / PWA**, puis **Télécharger l’APK Android**. Sur Android, le bouton apparaît aussi dans la bannière d'installation. Ouvrez le fichier téléchargé et autorisez temporairement l'installation depuis cette source si Android le demande, puis lancez Nexus. Les permissions micro et autres restent sous le contrôle d'Android et du navigateur. Le téléchargement n'apparaît que lorsque le fichier APK est réellement disponible sur le site.

## Build et déploiement

Le workflow Hostinger reconstruit l'APK, vérifie sa signature avec `apksigner`, puis place l'APK et son fichier `assetlinks.json` correspondant dans `dist/downloads/` et `dist/.well-known/`. Un déploiement SSH de cet artefact publie les deux avec le site, sans étape GitHub pour l'utilisateur final. Un déploiement par webhook Git seul ne transmet pas les fichiers générés : il faut un déploiement des artefacts construits. Le job de déploiement échoue explicitement si les secrets SSH Hostinger sont absents ; vérifier le résultat et les URLs publiques avant de considérer le téléchargement disponible.

Le plein écran exige que `https://rosybrown-bee-361798.hostingersite.com/.well-known/assetlinks.json` soit publiquement accessible en JSON, sans redirection, et que son empreinte corresponde au certificat de l'APK installé. Sinon, Android ouvre un onglet personnalisé avec barre d'adresse. Si d'autres applications ont des déclarations Digital Asset Links sur ce domaine, les fusionner au lieu de les écraser. Tester sur un vrai téléphone et vérifier l'URL publique après déploiement.

## Signature et limites

Il s'agit d'un **APK de test signé avec la clé debug**, pas d'une version Play Store. La clé est gardée dans un cache GitHub Actions, sans garantie de pérennité : sa perte ou un changement de branche/signature peut empêcher la mise à jour et nécessiter une désinstallation. Sauvegarder les données locales avant de désinstaller. Une clé de signature de production durable et gérée comme secret est nécessaire avant distribution pérenne. Aucune clé API n'est incluse dans l'APK.

Pour reconstruire localement : JDK 17, Android SDK 36 et Gradle 8.11.1, puis `cd android && gradle assembleDebug`. Le workflow Android fournit également un artefact de test avec le certificat associé. Il faut déployer les changements web pour obtenir la nouvelle interface : construire l'APK seul ne modifie pas le site.
