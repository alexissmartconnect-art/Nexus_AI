import type { ExportFormatId } from './webStudioTypes';

export interface ExportChoice {
  id: ExportFormatId;
  label: string;
  hint: string;
}

/** Les trois exports qu'on propose d'emblée. */
export const MAIN_EXPORTS: ExportChoice[] = [
  { id: 'zip_production', label: 'Mon site (ZIP)', hint: 'HTML, CSS et JavaScript prêts à mettre en ligne.' },
  { id: 'hostinger_next_php', label: 'Next.js + PHP pour Hostinger', hint: 'Site Next.js exporté en statique avec une API PHP, pour un hébergement mutualisé.' },
  { id: 'hostinger_cpanel', label: 'Hostinger / cPanel (site simple)', hint: 'Dossier public_html avec .htaccess (HTTPS, cache, compression).' },
];

/** Tout le reste, replié par défaut. */
export const OTHER_EXPORTS: ExportChoice[] = [
  { id: 'single_html', label: 'Un seul fichier HTML', hint: 'CSS et JavaScript inclus dans la page.' },
  { id: 'react_vite', label: 'Projet React + Vite', hint: 'Projet React 19 et TypeScript à continuer à la main.' },
  { id: 'wordpress_theme', label: 'Thème WordPress', hint: 'Archive à téléverser dans Apparence > Thèmes.' },
  { id: 'nodejs_express', label: 'Serveur Node.js (Express)', hint: 'server.js et package.json inclus.' },
  { id: 'vercel_netlify', label: 'Vercel / Netlify', hint: 'Avec vercel.json et netlify.toml.' },
  { id: 'docker_cloud', label: 'Docker (Cloud Run / VPS)', hint: 'Dockerfile NGINX et docker-compose.yml.' },
  { id: 'github_repo', label: 'Dépôt GitHub', hint: 'README, .gitignore et GitHub Actions.' },
  { id: 'pwa_bundle', label: 'Application installable (PWA)', hint: 'Manifest et fonctionnement hors ligne.' },
  { id: 'markdown_doc', label: 'Documentation (Markdown)', hint: 'Fiche du projet et code source en texte.' },
];

export const ALL_EXPORT_IDS: ExportFormatId[] = [...MAIN_EXPORTS, ...OTHER_EXPORTS].map((c) => c.id);

export function exportErrorMessage(err: unknown): string {
  const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
  return `L'export a échoué${detail}. Réessaie, ou choisis un autre format.`;
}
