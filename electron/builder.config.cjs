// ============================================================================
// Nexus-III : Electron Builder — configuration packaging bureau Windows
// Skill : desktop-app-architect → electron-builder recommandé pour livraison native fiable
// ============================================================================
module.exports = {
  appId: 'art.alexissmartconnect.nexus3',
  productName: 'Nexus III',
  directories: {
    output: 'release-desktop', // Dossier de sortie build bureau
  },
  files: [
    'build/**/*',
    'dist/**/*',
    'electron/**/*',
    '!**/node_modules/{test,tests,__tests__}', // Exclut dossiers tests pour taille réduite
  ],
  extraResources: [], // Ajouter ressources natives si besoin (fonts, assets système)
  win: {
    target: [
      {
        target: 'nsis', // Installateur Windows standard (.exe) — fiable et large compatibilité
        arch: ['x64'],
      },
    ],
    icon: './assets/icon.png', // À créer : icône 256x256 PNG de marque Nexus III
  },
  nsis: {
    oneClick: false, // Installation guidée (plus transparente utilisateur)
    allowToChangeInstallationDirectory: true, // UX native : choix dossier installation
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Nexus III',
  },
};
