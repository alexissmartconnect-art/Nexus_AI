/**
 * ROUTEUR D'INTENTIONS UNIQUE (chat, orbe, chat vocal).
 *
 * Une seule table « intention → fonction » : `INTENT_ROUTES`. Chaque entrée pointe vers un onglet qui
 * existe réellement dans l'application (vérifié par tests/chatIntentRouting.test.ts).
 *
 * - Conversation simple ou question (« salut », « comment créer un site ? ») : réponse directe, aucune redirection.
 * - Construire un site ou une appli : TOUJOURS l'Usine Web (onglet `project_auditor`), seul et unique studio,
 *   avec la demande pré-remplie (voir `detectWebBuildRequest` et src/lib/toolRouting.ts).
 * - Autres outils : ouverture de l'onglet correspondant (et du bon sous-onglet du Studio Créatif).
 */
import type { StudioTab } from './studioFree';

export type OrbToolTarget =
  | 'web_studio_live'
  | 'chat_code'
  | 'suno_audio'
  | 'creative_studio'
  | 'video_viral'
  | 'dossier_renseignement'
  | 'technical_audit'
  | 'browser_operator'
  | 'agent_autonomous'
  | 'arena'
  | 'budget'
  | 'api_vault'
  | 'skills_academy'
  | 'skills_box'
  | 'prompts_notes'
  | 'structured_prompt'
  | 'chat_conversation';

/** Projet du studio web : site (vitrine, landing, boutique…) ou appli (React, mobile, tableau de bord…). */
export type WebProjectKindIntent = 'site' | 'app';
/** `create` : onglet « Créer » pré-rempli ; `edit` : onglet « Modifier » pré-rempli (projet existant). */
export type WebStudioMode = 'create' | 'edit';

export interface WebBuildRequest {
  kind: WebProjectKindIntent;
  mode: WebStudioMode;
}

export interface AssistantIntentResult {
  targetTool: OrbToolTarget;
  isDispatchable: boolean;
  assistantSpokenPhrase: string;
  displayMessage: string;
  /** Destination passée telle quelle à `handleNavigateTab` (onglet ou alias connu). */
  routeTab: string;
  /** Sous-onglet du Studio Créatif (image, vidéo, document). */
  studioTab?: StudioTab;
  /** Présent uniquement pour la construction d'un site ou d'une appli. */
  webStudio?: WebBuildRequest;
  /** Le message part dans le chat principal (code, script) au lieu d'ouvrir un outil. */
  autoExecuteInChat?: boolean;
  actionBadge?: string;
}

/** Minuscules, sans accents ni ponctuation (les apostrophes et tirets deviennent des espaces). */
export function normalizePrompt(prompt: string): string {
  return (prompt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/https?:\/\/\S+/g, ' URL ')
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?"'’«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CASUAL_PHRASES = new Set([
  'salut', 'salut a toi', 'salut laptek', 'salut nexus', 'salut l orb', 'salut l orbe', 'bonjour', 'bonjour a tous',
  'coucou', 'hello', 'hi', 'hey', 'yo', 're', 'bonsoir', 'ca va', 'comment ca va', 'comment tu vas', 'comment vas tu',
  'qui es tu', 'qui tu es', 'presente toi', 'c est quoi ton nom', 'tu es qui', 'tu fais quoi', 'merci', 'merci beaucoup',
  'au revoir', 'a bientot', 'bonne journee', 'bonne nuit', 'aide moi', 'que sais tu faire', 'que peux tu faire',
]);

/** Question générale (« comment… », « c'est quoi… ») : on répond, on ne redirige pas. */
const QUESTION_START = /^(qu est ce que|qu est ce qu|c est quoi|pourquoi|comment|raconte|explique|dis moi|que penses tu|donne moi des idees|qui a|quelle est|quel est|quels sont|quelles sont|combien|est ce qu il|difference)\b/;
const TOOL_COMMAND = /\b(ouvre|ouvrir|lance|lancer|bascule|affiche|cree|creer|genere|generer|compose|audite|scrappe|fais|fait|faire)\b/;

function isCasualOrQuestion(norm: string): boolean {
  if (!norm) return true;
  if (CASUAL_PHRASES.has(norm)) return true;
  if (/^(salut|bonjour|coucou|hello|hi|hey|bonsoir|yo)\b/.test(norm) && !TOOL_COMMAND.test(norm)) return true;
  return QUESTION_START.test(norm);
}

// ------------------------------------------------------------------ construction de site / appli

const PRONOUN = '(?: (?:moi|nous|me|m|lui|leur))?';
const ARTICLE = '(?: (?:un|une|le|la|les|l|mon|ma|mes|notre|nos|des|du|ce|cet|cette|son|sa))?';
const ADJECTIVES = '(?: (?:petit|petite|nouveau|nouvel|nouvelle|simple|beau|belle|joli|jolie|vrai|vraie|super|premier|premiere|autre|mini))*';
const APP_SUBJECT = '(?:app|apps|appli|applis|application|applications|appli mobile|app mobile|application mobile|application web|web app|webapp|saas|dashboard|tableau de bord)';
const SITE_SUBJECT = '(?:site|sites|site web|site internet|page web|landing|landing page|one page|onepage|boutique|e commerce|ecommerce|portfolio|vitrine|blog)';
const CREATE_VERB = '(?:fais|fait|faire|cree|crees|creer|creez|genere|generer|developpe|developper|monte|monter|code|coder|construis|construire|programme|programmer|concois|concevoir|realise|realiser|prepare|preparer|clone|cloner|copie|copier|lance|lancer)';
const EDIT_VERB = '(?:modifie|modifier|ameliore|ameliorer|refais|refaire|corrige|corriger|change|changer|mets a jour|mettre a jour)';
const WANT = '(?:je veux|je voudrais|je souhaite|j aimerais|j ai besoin d|il me faut|tu peux|peux tu|tu pourrais|pourrais tu)(?: (?:creer|faire|avoir|monter|lancer|me faire|me creer))?';

const RE_APP_CREATE = new RegExp(`\\b(?:${CREATE_VERB}${PRONOUN}|${WANT})${ARTICLE}${ADJECTIVES} ${APP_SUBJECT}\\b`);
const RE_SITE_CREATE = new RegExp(`\\b(?:${CREATE_VERB}${PRONOUN}|${WANT})${ARTICLE}${ADJECTIVES} ${SITE_SUBJECT}\\b`);
const RE_APP_EDIT = new RegExp(`\\b${EDIT_VERB}${PRONOUN}${ARTICLE} ${APP_SUBJECT}\\b`);
const RE_SITE_EDIT = new RegExp(`\\b${EDIT_VERB}${PRONOUN}${ARTICLE} ${SITE_SUBJECT}\\b`);
const RE_APP_EXPLICIT = /\b(app mobile|appli mobile|application mobile|application web|web app|createur d app|createur d applis?|creer une appli)\b/;
const RE_SITE_EXPLICIT = /\b(landing page|site vitrine|boutique en ligne|site e commerce|usine web|web studio|studio web|constructeur web|nouveau site)\b/;

/**
 * Seule détection « construire un site ou une appli » de l'application (chat, orbe, chat vocal).
 * Volontairement précise : un verbe de création suivi directement du sujet (« fais-moi un site »),
 * jamais un simple mot (« recherche web », « une image pour mon site »).
 */
export function detectWebBuildRequest(rawPrompt: string): WebBuildRequest | null {
  const norm = normalizePrompt(rawPrompt);
  if (!norm || QUESTION_START.test(norm)) return null;
  if (RE_APP_CREATE.test(norm)) return { kind: 'app', mode: 'create' };
  if (RE_SITE_CREATE.test(norm)) return { kind: 'site', mode: 'create' };
  if (RE_APP_EDIT.test(norm)) return { kind: 'app', mode: 'edit' };
  if (RE_SITE_EDIT.test(norm)) return { kind: 'site', mode: 'edit' };
  if (RE_APP_EXPLICIT.test(norm)) return { kind: 'app', mode: 'create' };
  if (RE_SITE_EXPLICIT.test(norm)) return { kind: 'site', mode: 'create' };
  return null;
}

// ------------------------------------------------------------------ table intention → fonction

interface IntentRoute {
  tool: Exclude<OrbToolTarget, 'web_studio_live' | 'chat_conversation'>;
  /** Destination réelle (onglet ou alias de `handleNavigateTab`). */
  tab: string;
  studioTab?: StudioTab;
  badge: string;
  spoken: string;
  display: string;
  matches: (norm: string) => boolean;
  autoExecuteInChat?: boolean;
}

const MAKE = /\b(cree|creer|fais|fait|faire|genere|generer|produis|produire|compose|composer|realise|realiser|ecris|redige|rediger|prepare|preparer|ouvre|ouvrir|lance|lancer|monte)\b/;

/** Ordre = priorité. La première entrée qui correspond gagne. */
export const INTENT_ROUTES: readonly IntentRoute[] = [
  {
    tool: 'suno_audio', tab: 'suno_audio', badge: '🎵 Studio Audio',
    spoken: "J'ouvre le Studio Audio pour ta musique.",
    display: '🎵 **Studio Audio** : compose une musique, une voix off ou un effet sonore.',
    matches: (n) => (/\b(musique|chanson|suno|audio|voix off|soundtrack|instrumental|bande son|jingle)\b/.test(n) && MAKE.test(n)) || /\b(suno ai|studio audio|generer une musique|composer une chanson)\b/.test(n),
  },
  {
    tool: 'video_viral', tab: 'video_viral', badge: '📈 Analyseur vidéo virale',
    spoken: "J'ouvre l'Analyseur de vidéos virales.",
    display: '📈 **Analyseur de vidéos virales** : hooks, rétention et prompts vidéo.',
    matches: (n) => /\b(video virale|tiktok viral|analyse video|analyser une video|analyse cette video|wangp|script viral|hook viral|viralite)\b/.test(n),
  },
  {
    tool: 'creative_studio', tab: 'creative_studio', studioTab: 'video', badge: '🎬 Studio Créatif · Vidéo',
    spoken: "J'ouvre le Studio Créatif, onglet Vidéo.",
    display: '🎬 **Studio Créatif · Vidéo** : création de clip (gratuit d’abord ; coût affiché « ≈ » et confirmé avant tout modèle payant comme Gemini Omni).',
    matches: (n) => (/\b(video|videos|clip|film|animation|storyboard)\b/.test(n) && MAKE.test(n)) || /\b(studio video|generer video)\b/.test(n),
  },
  {
    tool: 'creative_studio', tab: 'creative_studio', studioTab: 'document', badge: '📄 Studio Créatif · Document',
    spoken: "J'ouvre le Studio Créatif, onglet Document.",
    display: '📄 **Studio Créatif · Document & présentation** : PDF, document, diapositives.',
    matches: (n) => /\b(pdf|document|presentation|diaporama|diapositives|slides|powerpoint|pptx)\b/.test(n) && MAKE.test(n),
  },
  {
    tool: 'creative_studio', tab: 'creative_studio', studioTab: 'image', badge: '🖼️ Studio Créatif · Image',
    spoken: "J'ouvre le Studio Créatif, onglet Image.",
    display: '🖼️ **Studio Créatif · Image** : créer ou retoucher une image.',
    matches: (n) => (/\b(image|images|visuel|illustration|logo|photo|dessin|affiche)\b/.test(n) && MAKE.test(n)) || /\b(creative studio|studio creatif)\b/.test(n),
  },
  {
    tool: 'dossier_renseignement', tab: 'dossier_renseignement', badge: '🗄️ Dossier Renseignement',
    spoken: "J'ouvre le Dossier Renseignement.",
    display: '🗄️ **Dossier Renseignement** : fiche d’investigation sur une personnalité publique.',
    matches: (n) => /\b(dossier renseignement|fiche renseignement|dossier d enquete|portrait biometr|fiche d investigation|profil psychologique de|dossier confidentiel|renseignement sur)\b/.test(n),
  },
  {
    tool: 'technical_audit', tab: 'technical_audit', badge: '🛡️ Diagnostic',
    spoken: "J'ouvre le Diagnostic technique.",
    display: '🛡️ **Diagnostic** : sécurité et qualité du code.',
    matches: (n) => /\b(audite|audit|securite du code|vulnerabilite|owasp|refactorer|analyser le projet|analyse statique|tester le code|controleur de code|qualite du code)\b/.test(n),
  },
  {
    tool: 'browser_operator', tab: 'browser_operator', badge: '🌐 Lecteur de page',
    spoken: "J'ouvre le Lecteur de page.",
    display: '🌐 **Lecteur de page** : colle l’adresse d’une page publique, j’en extrais le texte et les liens.',
    matches: (n) => /\b(navigue sur|lis la page|lire la page|scrappe|scrape|extrais les donnees|agent navigateur|manus)\b/.test(n),
  },
  {
    tool: 'agent_autonomous', tab: 'agent_autonomous', badge: '🤖 Agents autonomes',
    spoken: "J'ouvre les Agents autonomes.",
    display: '🤖 **Agents autonomes** : tâches en plusieurs étapes.',
    matches: (n) => /\b(agent autonome|agents autonomes|workflow|chaine d agents|automatisation|squad autonome)\b/.test(n),
  },
  {
    tool: 'arena', tab: 'arena', badge: '⚔️ Arène & équipes',
    spoken: "J'ouvre l'Arène pour comparer les modèles.",
    display: '⚔️ **Arène** : compare plusieurs IA côte à côte (équipes multi-API).',
    matches: (n) => /\b(arene|arena|duel|comparer les modeles|compare les modeles|benchmark|qui est meilleur|versus|equipe multi api|equipes multi api|multi api)\b/.test(n),
  },
  {
    tool: 'budget', tab: 'budget', badge: '📊 Coûts',
    spoken: 'Voici le suivi de tes dépenses.',
    display: '📊 **Coûts & tokens** : dépenses cumulées et répartition par modèle.',
    matches: (n) => /\b(budget|ma consommation|mes depenses|mes couts|combien j ai consomme|tokens? restants?|statistiques de cout)\b/.test(n),
  },
  {
    tool: 'api_vault', tab: 'api_vault', badge: '🔐 Coffre de clés',
    spoken: "J'ouvre ton Coffre de clés.",
    display: '🔐 **Coffre de clés API** : ajoute ou vérifie tes clés (stockées pour ton compte uniquement).',
    matches: (n) => /\b(coffre|cles? api|clefs? api|cle gemini|cle openrouter|cle mistral|ajouter une cle|gerer les cles|coffre fort)\b/.test(n),
  },
  {
    tool: 'skills_box', tab: 'skills_box', badge: '🧰 Boîte à skills',
    spoken: 'Voici ta boîte à skills.',
    display: '🧰 **Boîte à skills** : tes consignes qui ont bien marché, à relancer en un clic.',
    matches: (n) => /\b(boite a skills?|boite de skills?|mes skills?|ajouter un skill|nouveau skill|creer un skill|gerer mes skills?|liste de mes skills?)\b/.test(n),
  },
  {
    tool: 'skills_academy', tab: 'skills_academy', badge: '🎓 Mes méthodes IA',
    spoken: 'Voici tes méthodes IA.',
    display: '🎓 **Mes méthodes IA** : crée tes méthodes et applique-les dans le chat.',
    matches: (n) => /\b(competence|competences|academie|formation ia|tutoriel|apprendre les prompts)\b/.test(n),
  },
  {
    tool: 'structured_prompt', tab: 'structured_prompt', badge: '📐 Prompt structuré',
    spoken: "J'ouvre l'atelier de prompts structurés.",
    display: '📐 **Prompt structuré** : variables, exemples et réglages.',
    matches: (n) => /\b(prompt structure|few shot|studio prompt|prompt systeme|optimiseur de prompt|ingenierie de prompt)\b/.test(n),
  },
  {
    tool: 'prompts_notes', tab: 'notes', badge: '📝 Notes',
    spoken: "J'ouvre tes notes.",
    display: '📝 **Notes** : retrouve et écris tes notes.',
    matches: (n) => /\b(mes notes|ouvrir mes notes|ouvre mes notes|carnet|nouvelle note|prends une note|prendre une note|cree une note|creer une note)\b/.test(n),
  },
  {
    tool: 'prompts_notes', tab: 'prompts', badge: '📝 Prompts',
    spoken: "J'ouvre ta bibliothèque de prompts.",
    display: '📝 **Bibliothèque de prompts** : tes prompts enregistrés.',
    matches: (n) => /\b(mes prompts|bibliotheque de prompts|sauvegarder ce prompt)\b/.test(n),
  },
  {
    tool: 'chat_code', tab: 'orchestrator', badge: '⚡ Chat (code)', autoExecuteInChat: true,
    spoken: 'Je prépare le code dans le chat.',
    display: '⚡ **Code** : je l’écris dans le chat.',
    matches: (n) => /\b(ecris|code|developpe|fais|fait)\b/.test(n) && /\b(script|fonction|algorithme|classe|requete sql|regex|endpoint api|backend)\b/.test(n),
  },
];

function webStudioIntent(rawPrompt: string, req: WebBuildRequest): AssistantIntentResult {
  const isApp = req.kind === 'app';
  const what = isApp ? 'ton appli' : 'ton site';
  const step = req.mode === 'edit' ? 'Modifier' : 'Créer';
  return {
    targetTool: 'web_studio_live',
    isDispatchable: true,
    assistantSpokenPhrase: `J'ouvre l'Usine Web avec ta demande. Vérifie-la puis clique sur ${step}.`,
    displayMessage: `🌐 **Usine Web** · ${isApp ? 'Créer une appli' : 'Nouveau site'}\n\nJ’ouvre le studio avec ta demande déjà remplie (onglet « ${step} »). Vérifie-la puis lance ${what} : aperçu en direct, historique et export ZIP au même endroit.`,
    routeTab: 'project_auditor',
    webStudio: req,
    autoExecuteInChat: false,
    actionBadge: isApp ? '🌐 Usine Web · Appli' : '🌐 Usine Web · Site',
  };
}

const CONVERSATION = (rawPrompt: string): AssistantIntentResult => ({
  targetTool: 'chat_conversation',
  isDispatchable: false,
  assistantSpokenPhrase: '',
  displayMessage: rawPrompt,
  routeTab: 'home',
});

/** Analyse une demande (texte ou voix) et renvoie la fonction de l'outil à ouvrir. */
export function analyzeAssistantIntent(rawPrompt: string): AssistantIntentResult {
  const web = detectWebBuildRequest(rawPrompt);
  if (web) return webStudioIntent(rawPrompt, web);
  const norm = normalizePrompt(rawPrompt);
  if (isCasualOrQuestion(norm)) return CONVERSATION(rawPrompt);
  const route = INTENT_ROUTES.find((r) => r.matches(norm));
  if (!route) return CONVERSATION(rawPrompt);
  return {
    targetTool: route.tool,
    isDispatchable: true,
    assistantSpokenPhrase: route.spoken,
    displayMessage: route.display,
    routeTab: route.tab,
    studioTab: route.studioTab,
    autoExecuteInChat: route.autoExecuteInChat ?? false,
    actionBadge: route.badge,
  };
}

/**
 * Extracts a concise, natural spoken phrase from any assistant response (maximum 1-2 sentences).
 * Ensures that code blocks, HTML, markdown syntax, and data tables are NEVER read aloud.
 */
export function extractSpokenAssistantResponse(fullResponse: string): string {
  if (!fullResponse) return '';

  // 1. Remove all code blocks entirely
  let clean = fullResponse.replace(/```[\s\S]*?```/g, '');

  // 2. Remove HTML tags
  clean = clean.replace(/<[^>]+>/g, '');

  // 3. Remove Markdown links, images, headings, bold, italic
  clean = clean
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/#{1,6}\s+/g, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\|.*?\|/g, '') // remove tables
    .replace(/`([^`]+)`/g, '$1');

  // 4. Split into clean sentences
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 5 && !s.startsWith('{') && !s.startsWith('http'));

  if (sentences.length === 0) {
    return "J'ai traité votre demande. Vous pouvez consulter les détails complets à l'écran.";
  }

  // Take the first 2 sentences maximum so the voice remains dynamic and pleasant
  const spoken = sentences.slice(0, 2).join(' ');

  // Cut if too long (> 200 chars)
  if (spoken.length > 200) {
    const truncated = spoken.slice(0, 195);
    const lastSpace = truncated.lastIndexOf(' ');
    return (lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated) + '.';
  }

  return spoken;
}
