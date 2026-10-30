# Nexus Android — APK de test

L'application ouvre **https://rosybrown-bee-361798.hostingersite.com/** dans une Trusted Web Activity Android (Android Browser Helper de Google). Elle utilise le navigateur compatible installé, plutôt qu'une WebView qui risque de bloquer l'authentification Google. Sans validation du domaine, elle peut afficher une barre d'adresse (repli Custom Tab). Internet et un navigateur compatible à jour sont nécessaires ; Android 8 minimum.

## Installer

1. Télécharger l'artefact **Nexus-Android-APK** depuis le workflow GitHub **Android APK** ; décompresser si nécessaire.
2. Sur Android, ouvrir **Nexus-Android.apk** et autoriser temporairement l'installation depuis cette source si Android le demande.
3. Ouvrir Nexus. Les autorisations micro/caméra, l'identification et les téléchargements restent gérés par le navigateur et les réglages du site. Leur bon fonctionnement doit être vérifié sur le téléphone ; aucun contournement de permission n'est ajouté.

C'est un **APK de test signé avec la clé debug Android**, pas une livraison Google Play. Aucune clé API ni secret de compte n'y est embarqué. La clé de test est conservée en cache CI pour faciliter les mises à jour, sans garantie de conservation : si le cache expire, une nouvelle signature peut imposer de désinstaller l'ancien APK. Le site et ses données de compte ne sont pas supprimés par cette désinstallation, mais vérifier les sauvegardes avant toute opération.

## Plein écran et liens Android

L'artefact contient aussi `assetlinks.json`, généré avec l'empreinte exacte de cet APK. Pour autoriser le plein écran, publier ce fichier sans en changer le contenu à :

`https://rosybrown-bee-361798.hostingersite.com/.well-known/assetlinks.json`

Il doit être public, en JSON, sans redirection ni connexion. Si une déclaration existe déjà, fusionner les entrées au lieu de l'écraser. Les protections du serveur peuvent bloquer `.well-known` : prévoir une exception **pour ce seul fichier**, sans autoriser les autres fichiers cachés. La publication n'est pas automatique et ne modifie pas l'hébergement actuel. Une signature changée impose d'actualiser cette déclaration. Sans cette étape, l'APK reste utilisable avec le repli navigateur.

## Reconstruire

GitHub Actions : lancer **Android APK** sur la branche désirée après intégration du workflow à la branche principale. Le premier build est également déclenché par un push des fichiers Android sur la branche de travail de cette session.

En local : JDK 17, Android SDK 36 et Gradle 8.11.1, puis `cd android && gradle assembleDebug`. L'APK se trouve dans `android/app/build/outputs/apk/debug/app-debug.apk`.

L'APK est un accès Android au **site déjà hébergé** : le serveur Node, Python, les GPU et les nouvelles modifications web non encore déployées ne sont pas intégrés au fichier Android. Il faut déployer les changements web séparément.
