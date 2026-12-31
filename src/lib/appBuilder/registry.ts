/**
 * Registre UNIQUE du créateur d'applis : langages, bibliothèques, compétences (skills) et outils.
 *
 * Déclaratif et extensible : ajouter une entrée ici suffit pour que
 *  - le validateur statique (webSourceValidation) l'accepte,
 *  - le mini-bundler (webStudioPreviewBuilder) charge ses scripts dans l'aperçu,
 *  - le générateur la propose au modèle,
 *  - l'export ZIP l'ajoute au package.json.
 * Une bibliothèque n'est marquée `allowedInApps` que si l'aperçu l'exécute VRAIMENT
 * (vérifié par tests/appBuilderLibraries.test.ts avec les fichiers UMD réels).
 */

export type PreviewSupport =
  /** Chargé par la coque d'aperçu (React, ReactDOM, icônes Lucide). */
  | 'builtin'
  /** Implémentation complète embarquée dans le runtime d'aperçu (même API publique). */
  | 'native'
  /** Script UMD officiel, version figée, chargé seulement si le projet l'importe. */
  | 'cdn'
  /** Imitation statique (aucune animation) : acceptée pour les anciens sites, refusée pour les applis. */
  | 'static-shim';

export interface LibraryDef {
  id: string;
  label: string;
  /** Spécificateurs d'import acceptés (`import … from '<spec>'`). */
  specifiers: string[];
  preview: PreviewSupport;
  /** Version exacte exécutée dans l'aperçu (et vérifiée par les tests pour les scripts CDN). */
  version: string;
  /** Scripts UMD dans l'ordre de chargement (dépendances incluses). */
  scripts?: string[];
  /** Variable globale exposée par le dernier script (ou par le runtime natif). */
  global?: string;
  /** Dépendance(s) npm écrites dans le package.json exporté. */
  npm: Record<string, string>;
  /** Vrai si le générateur d'applis peut l'utiliser (rendu réel garanti). */
  allowedInApps: boolean;
  /** Consigne courte donnée au modèle. */
  usage: string;
  /** Adaptation propre à l'aperçu, affichée à l'utilisateur si besoin. */
  previewNote?: string;
}

const UNPKG = 'https://unpkg.com';

export const LIBRARIES: LibraryDef[] = [
  {
    id: 'react', label: 'React', specifiers: ['react'], preview: 'builtin', version: '18.3.1',
    npm: { react: '^19.3.1' }, allowedInApps: true,
    usage: "Composants fonctionnels + hooks (useState, useEffect, useMemo, useReducer, useRef).",
  },
  {
    id: 'react-dom', label: 'React DOM', specifiers: ['react-dom', 'react-dom/client'], preview: 'builtin', version: '18.3.1',
    npm: { 'react-dom': '^19.3.1' }, allowedInApps: true,
    usage: 'Utilisé uniquement par src/main.tsx (déjà fourni).',
  },
  {
    id: 'lucide-react', label: 'Icônes Lucide', specifiers: ['lucide-react'], preview: 'builtin', version: '1.98.0',
    npm: { 'lucide-react': '^1.98.0' }, allowedInApps: true,
    usage: "Icônes : import { Plus, Trash2 } from 'lucide-react'; <Plus className=\"h-4 w-4\" />.",
  },
  {
    id: 'recharts', label: 'Recharts (graphiques)', specifiers: ['recharts'], preview: 'cdn', version: '3.11.3',
    scripts: [`${UNPKG}/react-is@18.3.1/umd/react-is.production.min.js`, `${UNPKG}/recharts@3.11.3/umd/Recharts.js`], // l'UMD Recharts 3 externalise react/react-dom/react-is ; react-is n'a plus d'UMD apres 18.3.1 (Symbol.for : compatible avec le React de l'apercu)
    global: 'Recharts', npm: { recharts: '^3.11.3' }, allowedInApps: true,
    usage: "Graphiques : LineChart, BarChart, PieChart, AreaChart, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer (donner une hauteur fixe au parent).",
  },
  {
    id: 'zustand', label: 'Zustand (état global)', specifiers: ['zustand', 'zustand/vanilla'], preview: 'native', version: '5.0.x',
    global: '__zustand', npm: { zustand: '^5.0.0' }, allowedInApps: true,
    usage: "État partagé : import { create } from 'zustand'; const useStore = create((set) => ({ … })). Sélecteurs simples (une valeur par appel). Pas de zustand/middleware : persister à la main avec localStorage.",
  },
  {
    id: 'date-fns', label: 'date-fns (dates)', specifiers: ['date-fns', 'date-fns/locale'], preview: 'cdn', version: '4.4.0',
    scripts: [`${UNPKG}/date-fns@4.4.0/cdn.js`], global: 'dateFns', npm: { 'date-fns': '^4.4.0' }, allowedInApps: true,
    usage: "Dates : import { format, addDays, differenceInDays } from 'date-fns'; import { fr } from 'date-fns/locale'; format(d, 'd MMMM yyyy', { locale: fr }).",
  },
  {
    id: 'react-router', label: 'React Router (pages)', specifiers: ['react-router-dom', 'react-router'], preview: 'cdn', version: '6.30.6',
    scripts: [
      `${UNPKG}/@remix-run/router@1.23.4/dist/router.umd.min.js`,
      `${UNPKG}/react-router@6.30.6/dist/umd/react-router.production.min.js`,
      `${UNPKG}/react-router-dom@6.30.6/dist/umd/react-router-dom.production.min.js`,
    ],
    global: 'ReactRouterDOM', npm: { 'react-router-dom': '^7.18.8' }, allowedInApps: true,
    usage: "Plusieurs écrans : import { HashRouter, Routes, Route, Link, useNavigate } from 'react-router-dom'. Utiliser HashRouter.",
    previewNote: "Dans l'aperçu, BrowserRouter et HashRouter fonctionnent en mémoire (adresse non modifiée). Aperçu = build UMD 6.30.6 (React Router 7 ne publie plus d'UMD) ; l'export utilise react-router-dom ^7.18.8, l'API utilisée ici est identique.",
  },
  {
    id: 'motion', label: 'Motion / framer-motion', specifiers: ['motion', 'motion/react', 'framer-motion'], preview: 'static-shim', version: 'shim',
    npm: { motion: '^12.0.0' }, allowedInApps: false,
    usage: 'Non disponible pour les applis : animations CSS / Tailwind (transition, animate-*) à la place.',
    previewNote: 'Rendu statique uniquement dans l’aperçu.',
  },
  {
    id: 'canvas-confetti', label: 'canvas-confetti', specifiers: ['canvas-confetti'], preview: 'static-shim', version: 'shim',
    npm: { 'canvas-confetti': '^1.9.4' }, allowedInApps: false,
    usage: 'Non disponible pour les applis.',
  },
];

/** Locales date-fns réellement chargeables (nom d'export → dossier CDN). */
export const DATE_FNS_LOCALES: Record<string, string> = { fr: 'fr', enUS: 'en-US', enGB: 'en-GB', es: 'es', de: 'de', it: 'it', pt: 'pt', nl: 'nl' };

export function libraryForSpecifier(spec: string): LibraryDef | undefined {
  return LIBRARIES.find((l) => l.specifiers.includes(spec));
}

/** Tous les imports externes que l'aperçu sait résoudre (sites + applis). */
export const PREVIEW_SPECIFIERS: ReadonlySet<string> = new Set(LIBRARIES.flatMap((l) => l.specifiers));

/** Imports externes autorisés dans une appli générée (rendu réel uniquement). */
export const APP_SPECIFIERS: ReadonlySet<string> = new Set(LIBRARIES.filter((l) => l.allowedInApps).flatMap((l) => l.specifiers));

/** Scripts CDN à charger pour un ensemble d'imports externes (ordre stable, sans doublon). */
export function previewScriptsFor(imports: { spec: string; names: string[] }[]): string[] {
  const out: string[] = [];
  const push = (u: string) => { if (!out.includes(u)) out.push(u); };
  for (const lib of LIBRARIES) {
    if (lib.preview !== 'cdn') continue;
    const used = imports.filter((i) => lib.specifiers.includes(i.spec));
    if (!used.length) continue;
    for (const s of lib.scripts || []) push(s);
    if (lib.id === 'date-fns') {
      for (const u of used.filter((i) => i.spec === 'date-fns/locale')) {
        for (const n of u.names) if (DATE_FNS_LOCALES[n]) push(`${UNPKG}/date-fns@${lib.version}/locale/${DATE_FNS_LOCALES[n]}/cdn.js`);
      }
    }
  }
  return out;
}

/** Dépendances npm du package.json exporté pour les imports réellement utilisés. */
export function exportDependencies(specs: Iterable<string>): Record<string, string> {
  const deps: Record<string, string> = { react: '^19.3.1', 'react-dom': '^19.3.1' };
  for (const s of specs) {
    const lib = libraryForSpecifier(s);
    if (lib) Object.assign(deps, lib.npm);
  }
  return Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)));
}

// ---------------------------------------------------------------------------
// Langages et stack
// ---------------------------------------------------------------------------

export interface LanguageDef {
  id: string;
  label: string;
  extensions: string[];
  /** `preview` : exécuté dans l'aperçu. `export-only` : livré dans le ZIP, jamais exécuté côté serveur Nexus. */
  role: 'preview' | 'export-only';
  rule: string;
}

export const LANGUAGES: LanguageDef[] = [
  { id: 'tsx', label: 'TypeScript + React', extensions: ['.tsx', '.ts'], role: 'preview', rule: 'Langage principal. Composants dans src/components/, logique dans src/lib/, types dans src/types.ts.' },
  { id: 'tailwind', label: 'Tailwind CSS', extensions: ['.css'], role: 'preview', rule: 'Style par classes Tailwind ; src/index.css pour quelques règles globales.' },
  { id: 'html-css-js', label: 'HTML / CSS / JavaScript', extensions: ['.html', '.css', '.js', '.jsx'], role: 'preview', rule: 'Accepté (fichiers .jsx/.js dans src/), mais TypeScript est préféré.' },
  { id: 'node', label: 'Node.js (serveur exportable)', extensions: ['.js', '.mjs', '.ts'], role: 'export-only', rule: 'Uniquement dans server/ (ex. server/index.mjs, proxy qui lit la clé dans process.env). Jamais exécuté dans Nexus.' },
  { id: 'python', label: 'Python (script exportable)', extensions: ['.py'], role: 'export-only', rule: 'Uniquement si demandé, dans server/ ou scripts/. Jamais exécuté dans Nexus.' },
];

/** Dossier du code livré mais non exécuté par l'aperçu. */
export const EXPORT_ONLY_DIR_RE = /^(server|scripts)\//;

// ---------------------------------------------------------------------------
// Compétences (skills) injectées dans les prompts selon le besoin détecté
// ---------------------------------------------------------------------------

export interface SkillDef {
  id: string;
  title: string;
  /** Toujours injectée (socle). */
  always?: boolean;
  triggers: RegExp[];
  guide: string;
}

export const SKILLS: SkillDef[] = [
  {
    id: 'ui-ux', title: 'UI/UX responsive et accessibilité', always: true, triggers: [],
    guide: "Mobile d'abord (une colonne, puis sm:/md:/lg:). Contraste suffisant, focus visible, <button> pour les actions, <label> lié à chaque champ, aria-label sur les boutons-icônes, textes en français. États vides, chargement et erreur toujours affichés.",
  },
  {
    id: 'security', title: 'Sécurité', always: true, triggers: [],
    guide: "Aucun secret, clé API ou mot de passe dans le code. Pas de dangerouslySetInnerHTML avec une saisie utilisateur. Pas d'eval. Ne jamais inventer de données présentées comme réelles : données d'exemple clairement marquées « exemple ».",
  },
  {
    id: 'forms', title: 'Formulaires et validation',
    triggers: [/formulaire|form|inscription|connexion|login|contact|réservation|reservation|saisie|champ|valid/i],
    guide: "Composants contrôlés, validation à la soumission ET à la sortie du champ, message d'erreur en français sous le champ (aria-invalid, aria-describedby), bouton désactivé pendant l'envoi, pas de perte de saisie en cas d'erreur.",
  },
  {
    id: 'state-storage', title: 'État et stockage local',
    triggers: [/sauvegard|stock|persist|local|todo|tâche|tache|liste|panier|favori|historique|note|budget|suivi|tracker|zustand/i],
    guide: "État local avec useState/useReducer, état partagé avec zustand si plusieurs écrans. Persistance via localStorage dans un module src/lib/storage.ts : JSON.parse dans try/catch, clé préfixée par le nom de l'appli, valeur par défaut si illisible.",
  },
  {
    id: 'api', title: "Appels d'API via un proxy",
    triggers: [/api|météo|meteo|ia\b|intelligence artificielle|chatbot|gpt|openai|gemini|fetch|serveur|backend|données en ligne|temps réel/i],
    guide: "Un seul module src/lib/api.ts avec fetch vers `API_BASE` (constante exportée de src/config.ts, vide par défaut). Si API_BASE est vide : afficher « Configure l'adresse de ton proxy » au lieu d'appeler. La clé reste côté proxy (celui de Nexus avec la clé du Coffre API, ou server/ exporté qui lit process.env) : jamais dans le navigateur. Gérer chargement, erreurs HTTP et délai (AbortController). Jamais de données simulées présentées comme une réponse réelle. Interdit : import.meta et process.env dans src/.",
  },
  {
    id: 'charts', title: 'Graphiques et tableaux',
    triggers: [/graph|chart|statisti|tableau de bord|dashboard|courbe|diagramme|camembert|tableau|kpi|analyse|finance|dépense|depense/i],
    guide: "recharts dans un parent à hauteur fixe (ex. h-64) avec ResponsiveContainer. Tableaux : <table> sémantique, en-têtes <th scope>, tri et filtre simples, défilement horizontal sur mobile. Nombres formatés avec Intl.NumberFormat('fr-FR').",
  },
  {
    id: 'pwa', title: 'PWA (installable)',
    triggers: [/pwa|installable|hors.?ligne|offline|mobile app|appli mobile|écran d'accueil/i],
    guide: "Interface plein écran adaptée au mobile (zones tactiles ≥ 44 px, safe-area), fonctionne sans réseau grâce à localStorage. Ne pas écrire de manifest ni de service worker : le format d'export « PWA » du panneau Exporter les génère.",
  },
  {
    id: 'export', title: 'Export et lisibilité du code',
    always: true, triggers: [],
    guide: "Projet Vite + React + TypeScript exportable tel quel : imports relatifs sans extension, export default App dans src/App.tsx, un composant par fichier, noms explicites, aucun fichier inutile.",
  },
  {
    id: 'motion-design', title: 'Motion design fluide (style MotionSites)',
    always: true, triggers: [],
    guide: "Le site doit paraître VIVANT, comme les sites MotionSites : transitions CSS/Tailwind sur chaque interaction (hover, focus, press : scale/translate subtils), apparitions en fondu + glissement (keyframes ou transition au montage), micro-animations sur les boutons et cartes, compteurs ou barres animés quand il y a des chiffres. Uniquement transform et opacity (GPU, jamais de layout), durées 150–300 ms, easing ease-out, respect de prefers-reduced-motion (media query dans src/index.css). Aucune bibliothèque d'animation : CSS + Tailwind animate-*/transition-* uniquement.",
  },
  {
    id: 'webmaster-quality', title: 'Qualité webmaster professionnelle',
    always: true, triggers: [],
    guide: "HTML sémantique (<header>, <main>, <nav>, <section>, <footer>, un seul <h1>), titre de page posé via useEffect (document.title) et meta description en commentaire en tête de src/App.tsx pour l'export. Performance : aucune bibliothèque inutile, images en lazy avec alt, pas de texte de remplissage ni « lorem ipsum » — données d'exemple réalistes et marquées « exemple ». Cohérence visuelle : échelle typographique et espacements réguliers (même rayon, mêmes ombres), palette limitée à 2–3 couleurs + neutres, icônes Lucide uniquement (jamais d'emoji comme icône). Responsive vérifié : mobile 360 px → desktop large, sans défilement horizontal.",
  },
  {
    id: 'visual-polish', title: 'Finition visuelle premium',
    triggers: [/design|beau|joli|moderne|premium|élégant|elegant|vitrine|landing|site web|site|boutique|portfolio|restaurant|saas|anim|motion/i],
    guide: "Finition soignée : dégradés subtils et contrastes francs, cartes avec bordure fine et ombre douce, en-têtes avec hiérarchie claire (titre, sous-titre, action), états vides/loading/erreur dessinés (squelettes ou icône + message), boutons primaires et secondaires bien différenciés, focus visible au clavier. Un écran d'accueil qui donne envie en 3 secondes : titre fort, bénéfice clair, appel à l'action visible sans défilement.",
  },
];

export function detectSkills(text: string): SkillDef[] {
  return SKILLS.filter((s) => s.always || s.triggers.some((t) => t.test(text)));
}

// ---------------------------------------------------------------------------
// Outils de l'agent générateur (implémentés par createAppToolbox dans pipeline.ts)
// ---------------------------------------------------------------------------

export const AGENT_TOOL_IDS = ['listFiles', 'readFile', 'writeFiles', 'validate', 'runPreview', 'readConsoleErrors'] as const;
export type AgentToolId = (typeof AGENT_TOOL_IDS)[number];

export const AGENT_TOOLS: Record<AgentToolId, { label: string; description: string }> = {
  listFiles: { label: 'Lister les fichiers', description: 'Chemins des fichiers du projet.' },
  readFile: { label: 'Lire un fichier', description: "Contenu exact d'un fichier du projet." },
  writeFiles: { label: 'Écrire des fichiers', description: 'Crée ou remplace des fichiers (fichiers de base protégés).' },
  validate: { label: 'Valider le code', description: 'Syntaxe TSX, imports, exports, dépendances autorisées, secrets.' },
  runPreview: { label: "Lancer l'aperçu", description: 'Rend le projet et attend le premier rendu réel.' },
  readConsoleErrors: { label: 'Lire les erreurs console', description: "Dernières erreurs d'exécution renvoyées par l'aperçu." },
};

/** Nombre maximal de corrections automatiques après une erreur (validation ou rendu). */
export const MAX_AUTO_FIXES = 3;
