import type { WebProjectFile } from './webStudioTypes';

export const STARTER_MARKER = 'data-nexus-starter';

/** Projet vide affiché avant toute création : une page neutre, sans promesse ni décor. */
export const DEFAULT_STARTER_FILES: WebProjectFile[] = [
  {
    path: 'index.html',
    content: `<!DOCTYPE html>
<html lang="fr" ${STARTER_MARKER}>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Nouveau site</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main>
    <h1>Votre site apparaîtra ici</h1>
    <p>Décrivez-le en une phrase, ou collez l'adresse d'un site à copier.</p>
  </main>
  <script src="script.js"></script>
</body>
</html>`,
  },
  {
    path: 'style.css',
    content: `body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; background: #0f1020; color: #e5e7eb; text-align: center; }
main { padding: 2rem; }
p { color: #9ca3af; }`,
  },
  { path: 'script.js', content: '' },
].map((f) => ({ ...f, size: f.content.length, isModified: false }));

export function isStarterProject(files: WebProjectFile[]): boolean {
  const index = files.find((f) => f.path === 'index.html');
  return !!index && index.content.includes(STARTER_MARKER);
}
