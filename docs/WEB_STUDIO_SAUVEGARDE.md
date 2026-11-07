# Web Studio : sauvegarde et modèle immersif

Le studio conserve automatiquement le projet courant (fichiers, ressources importées et jusqu’à cinq révisions de fichiers texte) dans IndexedDB, pour le compte actif sur ce navigateur et cet appareil. Attendez la fin de la sauvegarde avant de rafraîchir ou de fermer la page. Une erreur (stockage refusé, quota, conflit avec une autre fenêtre) s’affiche dans le studio : exportez le projet en ZIP pour mettre votre travail à l’abri. Les modifications de deux fenêtres ne sont pas fusionnées ; l’ancienne fenêtre ne peut pas écraser la plus récente.

Ce stockage n’est **pas** un cloud, ni une sauvegarde sur un autre appareil : effacer les données du navigateur, utiliser la navigation privée ou perdre l’appareil peut le supprimer. Pour une copie durable, utilisez régulièrement Exporter → ZIP et conservez ce fichier ailleurs. En cas d’indisponibilité d’IndexedDB à l’ouverture, il est possible de continuer explicitement sans sauvegarde locale ; l’export ZIP reste indispensable.

L’historique permet de restaurer les fichiers texte, pas les anciennes versions des ressources binaires. La création d’un autre site remplace le projet courant après confirmation : exportez d’abord le précédent. Les protections contre les réponses IA incomplètes sont heuristiques ; vérifiez toujours le rendu et les fonctions du site.

Dans Créer, **Forma · Studio premium WebGL** fournit un modèle original de site immersif : objet 3D rendu avec WebGL natif, rotation à la souris ou au toucher, pause et prise en compte de la préférence de mouvement réduit. Il s’exporte en fichiers HTML, CSS et JavaScript autonomes. Si WebGL n’est pas disponible, un message de repli est affiché. Ce modèle est une inspiration, pas une copie ou une intégration de MotionSites.
