/**
 * Dossier Renseignement — constantes : emplacements API par défaut, voix, prompt.
 *
 * Chaque capacité passe par un « slot » explicite : provider + modèle + stratégie.
 * Rien n'est codé en dur dans la vue ; tout est surchargeable par l'utilisateur
 * depuis l'onglet « Configuration API » (persisté en local).
 */

import type { DossierApiSlots } from './types';

export const SLOTS_STORAGE_KEY = 'nexus.dossier.apiSlots.v1';
export const LIBRARY_STORAGE_KEY = 'nexus.dossier.library.v1';
export const LIBRARY_LIMIT = 60;

/** Emplacements par défaut — AGNES en gratuit d'abord, aucune dépense silencieuse. */
export const DEFAULT_API_SLOTS: DossierApiSlots = {
  text: { engine: 'auto', model: 'agnes/agnes-3.0-flash', webSearch: false },
  image: { engine: 'auto', model: '' },
  video: { engine: 'agnes-video', model: 'agnes-video-2.5-flash', seconds: 5, aspectRatio: '9:16', size: '720P' },
  voice: { voiceName: 'Zephyr', languageCode: 'fr-FR', engine: 'auto' },
};

/**
 * Modèles image COMPATIBLES par moteur (source : ce que le serveur sait réellement appeler).
 * auto = chaîne gratuite du serveur (Agnes → Cloudflare FLUX → Gemini, + Pollinations si autorisé) ;
 * le modèle y est déterminé par la chaîne, pas saisi.
 */
export const IMAGE_MODEL_PRESETS: Record<DossierApiSlots['image']['engine'], Array<{ id: string; label: string; note: string }>> = {
  auto: [],
  banana: [{ id: 'gemini-3.1-flash-lite-image', label: 'Gemini 3.1 Flash Lite Image', note: 'Nano Banana — quota Gemini requis' }],
  agnes: [
    { id: 'agnes-image-2.0-flash', label: 'Agnes Image 2.0 Flash', note: 'Rapide — palier gratuit' },
    { id: 'agnes-image-2.1-flash', label: 'Agnes Image 2.1 Flash (HD)', note: 'HD — palier gratuit' },
  ],
  krea: [
    { id: 'krea-1', label: 'Krea 1', note: 'Moteur maison Krea (clé personnelle)' },
    { id: 'flux-schnell', label: 'FLUX Schnell', note: 'Rapide, via votre clé Krea' },
    { id: 'flux-dev', label: 'FLUX Dev', note: 'Qualité, via votre clé Krea' },
  ],
  minimax: [{ id: 'image-01', label: 'MiniMax Image-01', note: 'Seul modèle image MiniMax (payant)' }],
};

/** Identifiant Agnes vidéo par défaut (gratuit, 720P). */
export const AGNES_VIDEO_FLASH = 'agnes-video-2.5-flash';
/** Identifiant MiniMax vidéo (Hailuo Video-01). */
export const MINIMAX_VIDEO_MODEL = 'video-01';

/** Presets de modèles texte, par moteur. Le champ modèle reste libre à la saisie. */
export const TEXT_MODEL_PRESETS: Record<DossierApiSlots['text']['engine'], string[]> = {
  auto: ['agnes/agnes-3.0-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'openai/gpt-oss-120b', 'openai/gpt-4o-mini'],
  agnes: ['agnes/agnes-3.0-flash', 'agnes/agnes-2.5-flash'],
  gemini: ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview'],
  groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'],
  openrouter: ['openai/gpt-4o-mini', 'deepseek/deepseek-v4.1-flash', 'moonshotai/kimi-k2.5'],
};

/** Presets image (endpoint /api/media/generate-image). « auto » = chaîne gratuite du serveur. */
export const IMAGE_ENGINE_OPTIONS: Array<{ id: DossierApiSlots['image']['engine']; label: string; note: string }> = [
  { id: 'auto', label: 'Auto — chaîne gratuite', note: 'Agnes → FLUX → Gemini selon disponibilité' },
  { id: 'banana', label: '🍌 Nano Banana (Gemini image)', note: 'Rendu premium, quota Gemini requis' },
  { id: 'agnes', label: 'Agnes Image 2.1 Flash', note: 'Rapide et économique (clé Agnes)' },
  { id: 'krea', label: 'Krea 3', note: 'Clé Krea personnelle (payant)' },
  { id: 'minimax', label: 'MiniMax Image-01', note: 'Clé MiniMax personnelle (payant)' },
];

/** Presets vidéo (endpoint /api/media/generate-video). */
export const VIDEO_MODEL_PRESETS = [
  'agnes-video-2.5-flash', // gratuit, 720P, 4–12 s
  'agnes-video-2.5', // payant — jeton de confirmation + plafond requis
];

export const VIDEO_MIN_SECONDS = 4; // le serveur plafonne à 4 s minimum (3 s non supporté)
export const VIDEO_MAX_SECONDS = 6; // choix produit : TikTok/Reels court

/** Voix Gemini TTS pré-intégrées. */
export const GEMINI_TTS_VOICES = [
  { id: 'Zephyr', label: 'Zephyr — neutre, posée (défaut)' },
  { id: 'Puck', label: 'Puck — dynamique, jeune' },
  { id: 'Charon', label: 'Charon — grave, documentaire' },
  { id: 'Kore', label: 'Kore — claire, féminine' },
  { id: 'Fenrir', label: 'Fenrir — ample, narratif' },
  { id: 'Aoede', label: 'Aoede — douce, posée' },
  { id: 'Leda', label: 'Leda — chaleureuse' },
  { id: 'Orus', label: 'Orus — ferme, précis' },
] as const;

/** Cibles sociales pour le clip. */
export const SOCIAL_TARGETS: Array<{ id: string; label: string; aspectRatio: '9:16' | '16:9'; hint: string }> = [
  { id: 'tiktok', label: 'TikTok', aspectRatio: '9:16', hint: 'Vertical 9:16 · 720P' },
  { id: 'reels', label: 'Instagram Reels', aspectRatio: '9:16', hint: 'Vertical 9:16 · 720P' },
  { id: 'shorts', label: 'YouTube Shorts', aspectRatio: '9:16', hint: 'Vertical 9:16 · 720P' },
  { id: 'facebook', label: 'Facebook', aspectRatio: '16:9', hint: 'Paysage 16:9 · 720P' },
  { id: 'linkedin', label: 'LinkedIn', aspectRatio: '16:9', hint: 'Paysage 16:9 · 720P' },
  { id: 'youtube', label: 'YouTube', aspectRatio: '16:9', hint: 'Paysage 16:9 · 720P' },
];

/** Nombre de mots cible pour le script voix off (≈ 50 s à 140-150 mots/min). */
export const VOICEOFF_MIN_WORDS = 115;
export const VOICEOFF_MAX_WORDS = 130;

/** Durée canonique cible de la rotation holographique. */
export const VOICEOFF_SECONDS = 50;

/**
 * Consigne système : PROTOCOLE D'OBJECTIVITÉ ABSOLUE.
 * L'IA doit distinguer preuve / procédure / suspicion et rester au conditionnel
 * dès qu'un fait n'est pas établi. Aucun remplissage, aucune flatterie.
 */
export function buildDossierSystemInstruction(): string {
  return [
    "Tu es l'unité de renseignement d'un studio souverain. Tu produis un DOSSIER DE RENSEIGNEMENT biométrique et analytique sur une personnalité, STRICTEMENT basé sur des faits vérifiables et des sources publiques fiables.",
    '',
    'PROTOCOLE D’OBJECTIVITÉ ABSOLUE (non négociable) :',
    '1. Ne JAMAIS affirmer comme prouvé ce qui ne l’est pas. Le cloisonnement juridique est obligatoire :',
    '   - [PROUVÉ / CONDAMNÉ] : preuve matérielle, jugement définitif, condamnation ou reconnaissance publique officielle.',
    '   - [EN COURS] : enquête ouverte, instruction, jugement de première instance non définitif, procédure d’appel/cassation pendante.',
    '   - [NON PROUVÉ / FORTE SUSPICION] : allégation crédible non établie. Toujours au conditionnel (« aurait », « serait », « selon X »).',
    '2. Les données biométriques non mesurées sont « estimé » et jamais présentées comme officielles. Taille/poids/posture : marque la source et le contexte de validité.',
    '3. Sépare ce que la personne A FAIT de ce qu’elle EST. Le profil psychologique DOIT se traduire par des actes concrets, jamais par des étiquettes vides.',
    '4. Zéro spéculation sur la vie privée non publique. Zéro jugement moral. Les points faibles sont des failles OBSERVABLES (comportementales, stratégiques, relationnelles), pas des insultes.',
    '5. Accomplissements = impact mesurable (chiffres, ordres de grandeur, dates, records). Chaque accomplissement a une métrique vérifiable.',
    '6. Si la personnalité est vivante, rappelle la présomption d’innocence pour toute procédure en cours.',
    '',
    'FORMAT DE SORTIE : UN SEUL objet JSON valide, sans backticks, sans texte avant/après, avec EXACTEMENT cette structure :',
    '{',
    '  "entityType": "real"|"fictional" (real = personne historique ou contemporaine documentée ; fictional = personnage de fiction, ex : Sherlock Holmes),',
    '  "fullName": string (nom complet canonique),',
    '  "title": string (rôle canonique court, ex: "Inventeur & cryptanalyste — père de l’informatique moderne"),',
    '  "identityLine": string (1 ligne : époque · nationalité · domaine),',
    '  "era": string, "nationality": string, "domain": string,',
    '  "summary": string (2 à 4 phrases ultra-synthétiques),',
    '  "objectivityNote": string (1-2 phrases : types de sources publiques utilisées),',
    '  "biometrics": {',
    '    "heightCm": number|null, "weightKg": number|null,',
    '    "weightKind": "officiel"|"estimé"|"inconnu",',
    '    "build": string, "posture": string,',
    '    "distinctiveSigns": string (ou "aucun connu publiquement"),',
    '    "measurementContext": string (époque/conditions de la mensuration)',
    '  },',
    '  "psychology": {',
    '    "dominantProfile": string, "philosophicalCurrent": string,',
    '    "translationInActs": string (3-5 phrases : COMMENT ce profil se voit dans ses actes, avec exemples datés),',
    '    "temperament": string[3-5], "motivators": string[2-4]',
    '  },',
    '  "skills": [ { "name": string, "score": number (0-100), "impact": string } ×4 exactement ],',
    '  "strengths": string[3 exactement], "weaknesses": string[3 exactement],',
    '  "accomplishments": [ { "label": string, "metric": string, "year": string } ×4 à 6 ],',
    '  "legal": {',
    '    "proven":    [ { "title": string, "detail": string, "nuance": string } ],',
    '    "ongoing":   [ { "title": string, "detail": string, "nuance": string } ],',
    '    "unproven":  [ { "title": string, "detail": string, "nuance": string } ]',
    '  },',
    '  "voiceOff": {',
    '    "script": string (ENTRE 115 ET 130 MOTS, français, ton documentaire, rythme oral, aucune didascalie),',
    '    "beats": { "face": string, "profile": string, "back": string, "top": string } (chaque beat = 1 phrase du script, dans l’ordre Face → Profil → Arrière → Dessus)',
    '  }',
    '}',
    '',
    'CONTRAINTES STRICTES :',
    '- « entityType » = « fictional » UNIQUEMENT pour un personnage de fiction. Dans ce cas : legal: { proven: [], ongoing: [], unproven: [] }, biometrics « estimé », et chaque section calibrée sur le canon littéraire (jamais sur une vie réelle qui n’existe pas).',
    '- 4 compétences EXACTEMENT, 3 forces EXACTEMENT, 3 faiblesses EXACTEMENT.',
    '- Script voix off : compte les mots. 115 minimum, 130 maximum. Phrases courtes. Présent de narration.',
    '- Si une catégorie juridique est vide : renvoie un tableau vide []. Ne JAMAIS inventer un différend.',
    '- Les listes « proven » ne contiennent QUE ce qui est juridiquement établi (condamnation définitive, aveu public, fait matériel irréfutable).',
    '- Écris en français. Les noms propres gardent leur graphie d’origine.',
  ].join('\n');
}

/** Construit la requête utilisateur pour une personnalité donnée. */
export function buildDossierUserPrompt(personName: string): string {
  return [
    `Cible du dossier : ${personName}`,
    '',
    "Produis le dossier JSON complet de cette personnalité selon le protocole d'objectivité.",
    "Si la personne est ambiguë (homonymes), prends la plus célèbre et précise-le dans identityLine.",
    "Si la personne est un personnage de fiction, mets entityType = fictional et produis un dossier « personnage » avec legal: { proven: [], ongoing: [], unproven: [] } et biometrics estimés marqués « estimé ».",
    "Pour une personne réelle, mets entityType = real.",
  ].join('\n');
}
