# LTX · TikTok 15 secondes

Dans **Prompts & Notes → bibliothèque**, bouton **LTX · TikTok 15 s · Image → histoire**.
Le panneau apparaît aussi dans la catégorie Vidéo, à côté du générateur généraliste conservé.
Une nouvelle carte de prompt expert est disponible pour copie/envoi au chat (joindre alors
l’image manuellement). Les anciennes cartes et les prompts personnels sont conservés.

## Utilisation

1. Charger une image de personnage (pas la capture de l’interface WanGP).
2. Facultatif : donner une idée ; sinon le modèle invente une situation inspirée de l’image.
3. Choisir histoire, monologue, scène muette ou aléatoire.
4. Choisir le même mode d’interprétation des lignes que dans WanGP, puis le nombre d’unités.
5. Lancer l’analyse. Le modèle vision reçoit l’image réduite en JPEG (1024 px maximum)
   via la configuration IA existante ; la fonction peut consommer les quotas de ce fournisseur.
6. Lire la bible visuelle et le budget, copier uniquement le champ d’export brut dans WanGP.

La génération produit du **texte**, pas de vidéo et n’ajoute rien à la queue WanGP elle-même.
Les erreurs vision/fournisseur/format sont affichées sans résultat de substitution.

## Cinq modes

| Mode | Séparateur de l’export | Effet attendu dans WanGP |
| --- | --- | --- |
| All the Lines are Part of the Same Prompt | aucun, un seul paragraphe | une seule vidéo |
| Each Paragraph Separated by an Empty line will be used for a new Sliding Window of the same Video Generation | ligne vide | fenêtres de la même vidéo |
| Each Line Will be used for a new Sliding Window of the same Video Generation | retour à la ligne simple | fenêtres de la même vidéo |
| Each new Paragraph separated by an Empty Line Will Add a new Video Request to the Generation Queue | ligne vide | requêtes indépendantes |
| Each New Line Will Add a new Video Request to the Generation Queue | retour à la ligne simple | requêtes indépendantes |

Le total des budgets de montage est validé à **15 secondes**, pas 15 secondes par unité.
Les budgets sont affichés séparément, pas ajoutés comme titres dans l’export. Pour les
Sliding Windows, configurer taille, overlap et stride dans WanGP ; le budget n’inclut
pas deux fois les images de chevauchement. En queue, réutiliser les références et assembler
les clips ; aucune mémoire ou cohérence inter-requêtes n’est automatique.

## Consignes créatives

Accroche rapide, un gag/action lisible, chute et réaction finale bouclable en 9:16. Descriptions
anglaises, répliques françaises uniquement, au plus 24 mots pour toute la vidéo, voix française
de dessin animé constante, pas de clonage de voix. L’analyse distingue les détails visibles
des zones inconnues ; les attributs, vêtements et objets doivent rester stables dans chaque unité.
Le style visuel de la référence est conservé : voix cartoon ne signifie pas conversion forcée
en image cartoon.

Ces consignes ne sont pas une certification de langue, de lip-sync, de qualité du rendu ou de
viralité. La validation automatique contrôle le schéma, le nombre d’unités, les séparateurs et
le budget temporel ; l’analyse sémantique repose sur le modèle vision. Vérifier après rendu
visage, anatomie, mains, objets, tenues, voix et raccords. Ajuster la durée au montage.
À 24 fps, 361 images respecte 8n+1 et approche 15 s : vérifier le checkpoint et les limites
réelles de l’installation. Aucun réglage NVFP4/steps/résolution n’est déduit de la capture.
