# Sites immersifs dans le Web Studio

La page MotionSites consultée présente une galerie de sites créatifs : portfolios, agences, produits et univers interactifs 3D. Elle ne décrit pas leur implémentation technique ; les modèles Nexus sont des créations originales inspirées de ces catégories, pas des copies des sites ou de leurs ressources.

## Utilisation

Dans **Créer**, choisir Orbit, Specimen ou Horizon dans « Modèles 3D interactifs » pour charger un site immédiatement, sans appel IA. On peut ensuite modifier ses fichiers ou demander des changements dans le chat, puis l'exporter. Les modèles sont également disponibles dans l'assistant guidé avec le filtre « 3D interactive ».

Pour un site généré à partir d'une description, mentionner « 3D » dans la demande : le pipeline existant construit le site, puis ajoute une scène à la page d'accueil. Le contenu reste adapté au plan généré. Le chargement direct d'un modèle remplace le projet en cours, comme les autres modèles du studio.

## Technique et limites

La scène est une sphère de points géométriques projetés en perspective sur Canvas 2D, manipulable par glissement, avec pause et respect du réglage de réduction des mouvements. Elle est autonome (HTML, CSS et JavaScript, sans CDN) et fonctionne aussi après export statique. Il ne s'agit pas d'un moteur WebGL, d'un éditeur de scène, ni d'un importeur de modèles 3D : elle ne reproduit pas automatiquement les univers, personnages, textures ou animations complexes de MotionSites. La scène ajoutée à une génération est la même forme générique, et non un objet créé sur mesure par l'IA. Les autres fonctionnalités du site et leurs éventuels services restent ceux du pipeline existant.

## Exemple TinyTrails et cahiers des charges React

L'écran Créer propose aussi « TinyTrails · Exemple de page 404 animée » : c'est un modèle prêt à l'emploi réalisé pour le cahier des charges fourni, et non une génération IA. Il comprend le composant `src/App.tsx`, les fichiers Vite/Tailwind et la vidéo distante indiquée. Le résultat dépend de la disponibilité de cette vidéo et des polices Google ; les liens du menu vers les sections de la page d'accueil sont des destinations à intégrer au site final.

Pour une demande contenant explicitement React, le studio transmet le cahier des charges au modèle et ajoute les fichiers d'amorçage Vite manquants. Une URL de média intégrée dans une description ne déclenche plus le clonage. La qualité et la fidélité de la génération restent dépendantes du modèle choisi : vérifier le résultat et les ressources externes. L'aperçu React du studio et l'export HTML statique existants utilisent des CDN pour React, Tailwind et Babel ; l'export « React / Vite » conserve les sources, à installer et compiler avec npm.
