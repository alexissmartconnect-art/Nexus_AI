// ============================================================================
// Nexus-III : Preload — pont IPC sécurisé entre renderer et main process
// Skill : desktop-app-architect → contextBridge obligatoire, pas d'exposition directe Node.js
// ============================================================================
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  /** Récupère le chemin userData pour sauvegardes locales */
  getUserPath: () => ipcRenderer.invoke('get-user-path'),

  /** Exporte un ZIP via dialog natif (fiable sur tous OS) */
  saveZip: (contentArrayBuffer, suggestedName) =>
    ipcRenderer.invoke('dialog-save-zip', { contentBuffer: Array.from(new Uint8Array(contentArrayBuffer)), suggestedName }),

  /** Health-check serveur interne (si mode desktop complet activé) */
  serverHealth: () => ipcRenderer.invoke('server-health'),

  // Channel pour écouter les logs/metrics du serveur backend si nécessaire
  onLog: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('app-log', listener);
    return () => ipcRenderer.removeListener('app-log', listener);
  },
});
