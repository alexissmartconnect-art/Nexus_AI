# Audit de stabilité — 30 octobre 2026

> Constats initiaux : voir `CORRECTIONS_STABILITE.md` pour les corrections et résultats ultérieurs.

## Conclusion

Les contrôles automatisés et le démarrage local en mode production sont concluants. Aucun échec de test ou de compilation constaté. Cela ne certifie pas la stabilité de tous les services en conditions réelles : l'authentification Firebase, les fournisseurs IA, les périphériques audio/vidéo, les rendus GPU et le déploiement Hostinger n'ont pas été testés en bout en bout.

Branche contrôlée : `arena/6e052701-nexus-iii`. Environnement : Node 22.22.3, npm 10.9.8, Linux. Aucun appel de génération payant ni modification de données de compte de production. Le serveur temporaire a été arrêté à la fin de l'audit.

## Contrôles exécutés

| Contrôle | Résultat |
| --- | --- |
| Installation depuis `package-lock.json` avec `npm ci` | Réussie |
| TypeScript : `npm run lint` | Réussi ; il s'agit d'un typecheck, pas d'un audit ESLint |
| Frontend Vite/PWA + backend esbuild : `npm run build` | Réussis |
| Suite complète : `npm test` | 1 431 tests, 1 428 réussis, 0 échec, 3 ignorés |
| Nouvelle exécution complète après mise à jour des dépendances | Même résultat |
| Paquet Hostinger : `node pack-hostinger.cjs` | Réussi, archive de 6,37 Mo ; déploiement non exécuté |
| Démarrage du bundle avec `NODE_ENV=production` | Réussi sur `0.0.0.0:3000` |
| Racine `/` et page `/ai-atlas.html` | HTTP 200 |
| Manifest PWA et service worker | HTTP 200 ; comportement hors ligne dans un navigateur non vérifié |
| 10 ressources initiales référencées par le HTML | HTTP 200 |
| `/api/health` anonyme | HTTP 200, statut `ok`, aucune présence de clé fournisseur divulguée |
| `/api/health/system` et `/api/ai/run` anonymes | HTTP 401 |
| Origine étrangère sur `/api/health` | HTTP 403 |
| `/server.cjs`, `/server.cjs.map`, `/.env`, `/.data/account-vault.json` | HTTP 404 |
| En-tête `X-Content-Type-Options` sur les réponses sondées | `nosniff` |
| 20 appels de santé simultanés | 20 réponses HTTP 200 ; smoke test uniquement, pas un test de charge |
| `git diff --check` | Réussi |

Les archives de packaging temporaires, notamment leurs copies dans `public/`, ont été retirées après le contrôle pour ne pas alourdir un prochain build. Elles ne sont pas versionnées.

## Corrections effectuées

Seul le verrou npm a été modifié, dans les plages de versions déjà autorisées :

| Dépendance | Avant | Après | Motif signalé par npm audit |
| --- | --- | --- | --- |
| `qs` | 6.16.0 | 6.17.1 | Déni de service possible lors de certaines sérialisations |
| `re2js` (via Firebase/Firestore) | 2.8.6 | 2.9.1 | Complexité quadratique de certains lookbehinds |
| `vite` | 6.4.4 | 6.4.5 | Contournement de `server.fs.deny` par certaines requêtes |

Audit avant : **7 alertes** (1 élevée, 2 modérées, 4 faibles).
Audit après : **4 alertes faibles**, aucune élevée, modérée ou critique signalée.

Les quatre entrées restantes remontent à la chaîne `vite-plugin-pwa → workbox-build → @rollup/plugin-node-resolve → deepmerge`. Elles ne représentent pas quatre défauts indépendants. La version publiée de `deepmerge` constatée pendant l'audit est 4.3.1 ; le registre la signale encore vulnérable. La proposition automatique implique une rétrogradation majeure de `vite-plugin-pwa` vers 0.2.1 : **non appliquée**, car elle risque de casser la PWA. À surveiller, sans conclure à une exploitation effective dans l'application.

## Réserves et priorités

### 1. Configuration réelle du coffre — à vérifier avant exploitation

Le serveur de test n'avait pas de `ACCOUNT_VAULT_SECRET`. Il avertit explicitement que le coffre de clés utilisateur répondra 503 sans ce secret. Ce constat concerne **cet environnement**, pas l'hébergement de production, qui n'a pas été inspecté. Vérifier la présence d'un secret persistant sur l'hébergement ; ne pas le remplacer arbitrairement, car des données peuvent déjà être chiffrées avec lui. *(MàJ 25/11/2026 : le serveur auto-répare désormais un secret manquant ou trop court — secret long aléatoire généré et persisté à côté du coffre, plus d'erreur 503 « secret manquant » — et ancre le coffre hors des versions sur les hébergements « versions + current » (ex. Hostinger), de sorte que les clés enregistrées survivent aux déploiements.)*

L'absence de `APP_API_KEY` ne rend pas les API publiques : les sondes ont confirmé le refus anonyme. Les accès Firebase valides et les intégrations scripts/CI restent à vérifier avec leur configuration réelle, sans publier de secrets.

### 2. Moteur vidéo Python — validation partielle

Trois tests sont ignorés : dépendances numpy/Pillow absentes, ffmpeg absent, et sonde de disponibilité du serveur vidéo non exécutée avec un serveur accessible au moment de la suite. Les fonctions de rendu Python/Nova Motion ne sont donc **pas validées** ici. Installer ces prérequis sur l'hôte prévu puis exécuter la vérification avec `STRICT_VIDEO_DEPS=1` et une configuration d'accès adaptée.

### 3. Performances frontend — marge d'amélioration

Le build signale plusieurs chunks de plus de 500 kB minifiés. Valeurs observées après correction :

- Entrée JavaScript : 968,92 kB, 279,48 kB gzip.
- Firebase : 681,88 kB, 169,14 kB gzip.
- PDF : 785,59 kB, 242,45 kB gzip.
- Three.js : 517,61 kB, 129,19 kB gzip.
- CSS : 408,51 kB, 41,71 kB gzip.
- Précache PWA : 58 entrées, environ 6,6 MiB.

Ce sont des indicateurs de taille, pas des mesures de lenteur réelle. Priorité recommandée : profiler sur mobile et réseau lent avant de modifier les imports, puis cibler le chargement différé des studios lourds et le précache PWA. Les effets visuels d'Atlas nécessitent aussi une observation sur appareil réel.

### 4. Reproductibilité des installations et version Node

La CI principale et le Dockerfile utilisent encore `npm install` plutôt que `npm ci`. Le verrou corrigé est reproductible avec `npm ci`, mais ces parcours peuvent résoudre de nouvelles versions. Un passage à `npm ci` est recommandé pour les builds qui disposent du verrou, à vérifier séparément du parcours d'installation Hostinger.

`package.json` annonce Node >=20, tandis que la suite exige Node >=22 et que `.nvmrc`, le Dockerfile et la CI visent 22. Standardiser l'environnement sur Node 22 pour éviter un échec des tests sur une machine qui suit seulement `engines`.

### 5. Exploitation et réseau — à vérifier sur l'hôte

Le serveur déclare `trust proxy = 1` et les limites de débit utilisent `req.ip`. Vérifier que l'application est réellement derrière le nombre prévu de proxies et que le port Node n'est pas directement exposé à Internet. Ce point n'est pas validable avec les seuls fichiers du dépôt.

La configuration PM2 prévoit redémarrage automatique et limite mémoire. Aucun test prolongé de consommation mémoire, de redémarrage en cours de stream, de forte charge, de cluster ou de panne réseau fournisseur n'a été exécuté pendant cet audit. Les compteurs de débit du middleware sont locaux au processus : ne pas présumer une limite partagée entre plusieurs instances.

## Couverture fonctionnelle et limites

La suite couvre notamment isolation des comptes/coffres, synchronisation du workspace, routage et cascades IA, protection des quotas, SSRF, erreurs fournisseurs, audio et arrêt vocal, imports/exports web, outils de navigation, prompts LTX, thème et Atlas. Une grande partie des services est simulée dans les tests pour éviter les appels réseau réels.

Non vérifiés en conditions réelles : connexion Google/Firebase, règles et configuration du projet Firebase hébergé, reconnaissance/synthèse audio avec microphone et haut-parleurs, qualité visuelle des vidéos, continuité des personnages, appels aux fournisseurs payants/gratuits, état des crédits, compatibilité GPU/WanGP, navigateur mobile, installation PWA et mises à jour depuis une ancienne version installée, déploiement SSH/Hostinger/Docker.

**Bilan : base automatisée saine après corrections ciblées ; validation de production réelle et tests sur appareils encore nécessaires.**
