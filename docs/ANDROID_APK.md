# Nexus Android — APK

L'application ouvre **https://rosybrown-bee-361798.hostingersite.com/** dans une Trusted Web Activity Android (Android Browser Helper de Google). Elle utilise Chrome (ou un autre navigateur compatible), plutôt qu'une WebView qui bloque souvent l'authentification Google (`disallowed_useragent`). Sans validation du domaine, une barre d'adresse peut s'afficher (repli Custom Tab). Internet et un navigateur compatible à jour sont nécessaires ; Android 8 minimum (minSdk 26). L'appli est en orientation portrait, avec l'icône Nexus et un écran de démarrage.

## Installer

1. Récupérer `nexus-android.apk` (livraison locale) ou l'artefact **Nexus-Android-APK** du workflow GitHub **Android APK** (celui-ci reste une version de test signée avec la clé *debug*).
2. Sur Android, ouvrir le fichier et autoriser temporairement l'installation depuis cette source si le système le demande.
3. Ouvrir Nexus. Les autorisations micro/caméra, l'identification Google et les téléchargements restent gérés par le navigateur et les réglages du site.

Aucune clé API ni secret de compte n'est embarqué dans l'APK.

## Signature de la version à installer

La version livrée localement est une **APK (et AAB) de release**, signée avec un magasin de clés conservé hors du dépôt, dans `/home/box/secrets/` (permissions 600). Les mots de passe ne sont ni commités ni affichés. L'empreinte SHA-256 de ce certificat doit figurer dans `public/.well-known/assetlinks.json`.

Le workflow GitHub continue de produire une **APK de test** signée avec la clé debug Android. Si le cache de cette clé expire, une nouvelle signature peut imposer de désinstaller l'ancien APK de test.

## Plein écran et liens Android

Pour que la barre d'adresse disparaisse, publier le fichier du dépôt :

`public/.well-known/assetlinks.json`

à l'adresse :

`https://rosybrown-bee-361798.hostingersite.com/.well-known/assetlinks.json`

Il doit être public, en JSON, sans redirection ni connexion. Si une déclaration existe déjà, fusionner les entrées au lieu de l'écraser. Les protections du serveur peuvent bloquer `.well-known` : prévoir une exception **pour ce seul fichier**. Une signature changée impose d'actualiser cette déclaration. Sans cette étape, l'APK reste utilisable avec le repli navigateur (barre d'URL visible), et la connexion Google continue de passer par Chrome.

Les correctifs d'affichage téléphone (menus, zones de toucher, PWA) sont dans la même livraison web : ils doivent être déployés avec ce fichier pour l'expérience complète.

## Reconstruire en local

JDK 17, Android SDK 36 et Gradle 8.11.1. Le magasin de clés de release doit être présent. Puis :

```
cd android && gradle assembleRelease bundleRelease
```

L'APK se trouve dans `android/app/build/outputs/apk/release/app-release.apk`. L'AAB (Play Store) dans `android/app/build/outputs/bundle/release/app-release.aab`.

L'APK ouvre le **site déjà hébergé** : les modifications web non encore déployées n'y apparaissent pas. Il faut déployer les changements web séparément (dont `assetlinks.json`).
