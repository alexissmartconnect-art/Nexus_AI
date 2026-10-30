# Corrections de stabilité — suite de l'audit du 30 octobre 2026

Ce document complète `AUDIT_STABILITE_2026-10-30.md`, qui décrit les constats avant ces corrections.

## Changements appliqués

- Dépendances `qs`, `re2js` et `vite` actualisées dans le verrou npm, sans changement majeur. Audit : aucune alerte élevée, modérée ou critique ; quatre alertes faibles transitives PWA restent sans correctif compatible publié constaté.
- Version minimale annoncée : Node **22.14** (cohérente avec `.node-version`, la CI et les dépendances). Utiliser de préférence la dernière version de maintenance de Node 22.
- Builds CI et Docker avec `npm ci`. Le verrou est maintenant inclus dans les artefacts de déploiement ; l'installation distante utilise également `npm ci --omit=dev`, sans repli silencieux vers une résolution non verrouillée.
- `.dockerignore` évite d'envoyer `.env`, les coffres `.data`, `.git`, les dépendances locales et les anciens builds au contexte Docker.
- Configuration `TRUST_PROXY` explicite et validée : `false` pour un accès direct, un nombre de sauts ou des IP/CIDR autorisés. `true` est interdit. Le défaut reste un saut pour préserver les hébergements existants ; cela ne dispense pas de vérifier la topologie réelle.
- Les modules LTX TikTok, générateur vidéo et base WanGP de la bibliothèque sont chargés à la demande avec un état de chargement. Le chunk principal de la bibliothèque passe d'environ 168 Ko à **36,10 Ko** minifiés (8,26 Ko gzip). Le gros chunk d'entrée global et le précache PWA n'ont pas été artificiellement masqués ou désactivés : une optimisation complémentaire demande un profilage réel.
- Diagnostic local `npm run check:runtime` : vérifie Node, la présence/longueur du secret de coffre en production et l'accès en écriture au dossier parent existant. Ne crée ni dossier ni secret et n'affiche jamais les valeurs secrètes. Ce contrôle ne prouve pas que le secret déchiffre les anciens coffres ni que le stockage est persistant.
- Diagnostic vidéo complet : `npm run check:runtime -- --video`.
- Les tests vidéo stricts échouent désormais vraiment si un prérequis ou le serveur manque. Ils acceptent `TEST_APP_API_KEY` pour tester une route protégée sans affaiblir l'authentification.
- Un job CI bloquant installe Python, ses dépendances et FFmpeg, puis vérifie un **vrai serveur production** avec `node scripts/verify-video-runtime.mjs`. Ce script emploie des identifiants et un dossier temporaires uniquement pour ses tests ; il ne touche pas au coffre existant. Le serveur temporaire et le dossier sont nettoyés à la fin.

## Vérifications locales

- TypeScript et build frontend/backend : réussis.
- Suite complète : **1 435 tests**, **1 432 réussis**, **0 échec**, **3 ignorés** (prérequis vidéo absents).
- Tests dédiés : configuration proxy, diagnostic de secret sans divulgation et contrat de déploiement verrouillé réussis.
- Le contrôle vidéo strict exécuté ici retourne bien un code **1** et zéro test ignoré lorsque Python/FFmpeg ne sont pas prêts : l'échec n'est plus masqué. Le succès de ce contrôle dépend de l'installation des prérequis ; il n'est pas revendiqué dans ce sandbox.
- Le nouveau job GitHub Actions et la construction Docker doivent encore être exécutés sur leurs runners : leur présence dans le dépôt n'est pas une preuve de réussite à distance.

## À appliquer sur l'hébergement (sans changer les secrets existants)

1. Sauvegarder le dossier réel du coffre (`.data/accounts` par défaut ou `ACCOUNT_VAULT_DIR`) et le secret utilisé pour le chiffrer, dans un emplacement sûr hors dépôt. Ne jamais mettre ce secret dans une PR, une issue ou un message.
2. Mettre Node à jour vers une version de maintenance 22, installer avec `npm ci`, puis construire avec `npm run build`.
3. **Si un coffre existe déjà : conserver exactement son secret actuel.** S'il n'est plus disponible, le retrouver dans la configuration/sauvegarde de l'hébergeur ; ne pas en générer un autre pour faire disparaître l'alerte. Pour une installation réellement neuve seulement, générer un secret aléatoire (par exemple `openssl rand -base64 48`) et le configurer via les secrets de l'hébergeur.
4. Exécuter `NODE_ENV=production npm run check:runtime`. Le code de sortie doit être zéro. Le diagnostic ne remplace pas un test de lecture d'un compte de test avec le secret existant.
5. Vérifier la persistance de `.data` ou `ACCOUNT_VAULT_DIR` à travers les redémarrages/redéploiements. Pour un conteneur existant, **copier et sauvegarder ses données avant d'ajouter ou de changer un volume** : un nouveau volume vide peut masquer le coffre. La configuration Compose n'a pas été modifiée silencieusement pour cette raison.
6. Régler `TRUST_PROXY` selon le réseau : `false` si accès direct ; préférer les IP/CIDR du proxy si possible. Si `1` est conservé, le port Node ne doit pas permettre de contourner le proxy attendu.
7. Pour la vidéo locale : installer FFmpeg **et FFprobe** avec le gestionnaire système, puis les modules Python de `scripts/video-runtime-requirements.txt` dans l'environnement du serveur. Exemple dans un environnement Python approprié : `python3 -m pip install -r scripts/video-runtime-requirements.txt`. L'image Docker contient déjà les paquets système prévus, à vérifier avec un build réel.
8. Exécuter `npm run check:runtime -- --video`, puis `node scripts/verify-video-runtime.mjs` après le build pour tester les outils et la route authentifiée avec un serveur temporaire. Cela n'est pas un test de qualité de rendu ni de GPU.

## Limites non transformables en correction locale

La validité des comptes Firebase et clés fournisseurs, les règles du projet Firebase hébergé, les crédits IA, les périphériques audio, le rendu WanGP/GPU, la qualité/continuité des vidéos et la persistance de l'hébergeur ne peuvent pas être certifiés sans accès à leur environnement réel. Aucun appel payant, changement de secret, migration de données, modification des règles Firebase ou déploiement distant n'a été effectué.
