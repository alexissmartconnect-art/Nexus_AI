/**
 * Dossier Renseignement — types du module.
 *
 * Le dossier est un objet JSON structuré produit par l'IA (texte) puis enrichi
 * localement (portrait, vidéo, exports). Tout est persisté dans la bibliothèque
 * locale (localStorage) pour rechargement instantané.
 */

/** Jauge d'une compétence clé, notée sur 100. */
export interface SkillGauge {
  name: string;
  score: number; // 0 - 100
  /** Traduction concrète de l'impact (1 phrase, basée sur les actes). */
  impact: string;
}

/** Accomplissement mesurable. */
export interface Accomplishment {
  label: string;
  /** Indicateur chiffré ou vérifiable (« 1 400 milliards $… », « ~20 ans d'avance »). */
  metric?: string;
  year?: string;
}

/** Entrée de controverse classée juridiquement. */
export interface ControversyEntry {
  title: string;
  /** Sous-précisions factuelles (dates, lieux, juridictions). */
  detail: string;
  /** Part adverse du dossier, toujours au conditionnel si non prouvée. */
  nuance?: string;
}

/** Cloisonnement juridique strict des allégations. */
export interface LegalPartition {
  /** Faits établis : preuve matérielle, condamnation définitive ou reconnaissance publique. */
  proven: ControversyEntry[];
  /** Procédures ouvertes, enquêtes ou jugements non définitifs. */
  ongoing: ControversyEntry[];
  /** Allégations sérieuses mais non établies — TOUJOURS au conditionnel. */
  unproven: ControversyEntry[];
}

/** Dossier complet généré par l'IA + enrichissements locaux. */
export interface DossierData {
  /** Nature du sujet : personne réelle documentée, ou personnage de fiction (canon). */
  entityType: 'real' | 'fictional';
  /** Nom exact entré ou corrigé par l'IA (nom complet canonique). */
  fullName: string;
  /** Titre / rôle canonique (« Inventeur de la machine de Turing », « 16e président des États-Unis »). */
  title: string;
  /** Une ligne d'identité synthétique pour la planche (époque, nationalité, domaine). */
  identityLine: string;
  era: string;
  nationality: string;
  domain: string;
  /** Biographie ultra-synthétique (2-4 phrases). */
  summary: string;
  /** Protocole d'objectivité : sources de type utilisées (biographies, archives, jugements…). */
  objectivityNote: string;

  // ── CARTE SUPÉRIEURE (1 & 2) ────────────────────────────────────────────
  biometrics: {
    heightCm: number | null;
    weightKg: number | null;
    /** « officiel » | « estimé » — honnêteté sur la donnée. */
    weightKind: 'officiel' | 'estimé' | 'inconnu';
    build: string;
    posture: string;
    /** Signes physiques distinctifs éventuels. */
    distinctiveSigns: string;
    /** fourchette d'âge / époque de validité de la mensuration si pertinente. */
    measurementContext: string;
  };
  psychology: {
    /** Profil dominant (« stratège rationnel », « visionnaire pragmatique »…). */
    dominantProfile: string;
    /** École / courant de pensée principal. */
    philosophicalCurrent: string;
    /** Explication CONCRÈTE de la traduction du profil dans les actes (jamais de vague). */
    translationInActs: string;
    temperament: string[];
    motivators: string[];
  };

  // ── CARTE LATÉRALE GAUCHE (3) ───────────────────────────────────────────
  skills: SkillGauge[]; // exactement 4

  // ── CARTE LATÉRALE DROITE (4) ───────────────────────────────────────────
  strengths: string[]; // 3 max
  weaknesses: string[]; // 3 max
  accomplishments: Accomplishment[]; // 4-6

  // ── CARTE INFÉRIEURE (5) ────────────────────────────────────────────────
  legal: LegalPartition;

  // ── SCRIPT VOIX OFF 50 s (6) ────────────────────────────────────────────
  voiceOff: {
    /** Texte calibré 115–130 mots, ton documentaire holographique. */
    script: string;
    /** 4 segments calés sur la rotation 3D : Face → Profil → Arrière → Dessus. */
    beats: { face: string; profile: string; back: string; top: string };
  };

  /** Horodatage ISO de génération. */
  generatedAt: string;
  /** Modèle texte ayant réellement produit le JSON. */
  generatedBy: string;
}

/** Entrée de la bibliothèque locale de personnages. */
export interface DossierLibraryEntry {
  id: string;
  name: string;
  title: string;
  portraitUrl: string | null;
  createdAt: string;
  /** Nombre de clips vidéo générés pour ce personnage. */
  clips: number;
  /** Fiche d'exemple pré-validée (Turing / Curie / Holmes) — badgée « EXEMPLE » dans l'UI. */
  example?: boolean;
  dossier: DossierData;
}

/** Emplacements API (« slots ») configurables par capacité. */
export interface DossierApiSlots {
  /** Analyse & rédaction du dossier (texte). */
  text: { engine: 'auto' | 'agnes' | 'gemini' | 'groq' | 'openrouter'; model: string; webSearch: boolean };
  /** Portrait biométrique (image). */
  image: { engine: 'auto' | 'banana' | 'agnes' | 'krea' | 'minimax'; model: string };
  /** Vidéo sociale (TikTok / Reels / FB). « openrouter-video » = modèles du catalogue OpenRouter (payant, garde-fou) ; « gemini-omni » = Gemini Omni (Google, clé Gemini, payant, garde-fou). */
  video: { engine: 'agnes-video' | 'minimax-video' | 'openrouter-video' | 'gemini-omni'; model: string; seconds: 4 | 5 | 6; aspectRatio: '9:16' | '16:9'; size: '720P' };
  /** Voix off (TTS). */
  voice: { voiceName: string; languageCode: string; engine: 'auto' | 'browser' };
}

export type DossierView = 'dossier' | 'video' | 'library' | 'api' | 'duel' | 'launch';
