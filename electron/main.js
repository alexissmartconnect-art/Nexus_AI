// ============================================================================
// Nexus-III : Main Electron — sécurisé (contextIsolation + IPC bridge)
// Skill : desktop-app-architect → sécurité obligatoire, pas de nodeIntegration: true
// ============================================================================
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    titleBarStyle: 'hiddenInset', // UX native macOS/Windows moderne
    webPreferences: {
      contextIsolation: true, // ✅ Obligatoire : isolation sécurité
      nodeIntegration: false, // ✅ Jamais true dans renderer (règle skill)
      preload: path.join(__dirname, 'preload.js'), // Pont IPC propre via preload
    },
  });

  const isDev = process.env.NODE_ENV === 'development';
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173'); // Vite dev server
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Gestion fermeture fenêtre
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ============================================================================
// IPC handlers sécurisés (communication main ↔ renderer via preload)
// ============================================================================

/** Expose le chemin utilisateur pour sauvegardes locales */
ipcMain.handle('get-user-path', async () => app.getPath('userData'));

/** Permet au renderer de demander l'export ZIP vers un dossier choisi */
const { dialog } = require('electron');
ipcMain.handle('dialog-save-zip', async ({ args: { contentBuffer, suggestedName } }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Exporter projet Nexus-III',
    defaultPath: suggestedName || 'projet-nexus.zip',
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  });
  if (!result.canceled && result.filePath) {
    const fs = require('fs').promises;
    await fs.writeFile(result.filePath, Buffer.from(contentBuffer));
    return { success: true, path: result.filePath };
  }
  return { success: false };
});

/** Health-check simple serveur interne (si utilisé en mode desktop complet) */
ipcMain.handle('server-health', async () => ({ status: 'ok' }));

// ============================================================================
// Lifecycle Electron
// ============================================================================

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (!mainWindow) createWindow();
});
