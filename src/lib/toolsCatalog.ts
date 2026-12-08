import React from 'react';
import {
  FolderSearch,
  Globe,
  ShieldCheck,
  Palette,
  Music,
  Flame,
  Radio,
  Sparkles,
  Bot,
  BrainCircuit,
  Columns2,
  Boxes,
  BookmarkPlus,
  BookMarked,
  BookOpen,
  GraduationCap,
  KeyRound,
  PieChart,
  Video,
  Plug,
  ScanEye,
  Fingerprint,
  Fan,
} from 'lucide-react';

export type ToolThemeId = 'web_code' | 'media_audio' | 'ai_agents' | 'prompts_academy' | 'security_system';

export type ToolFunctionId = 'create' | 'execute' | 'analyze' | 'structure' | 'protect';

export interface ToolThemeDefinition {
  id: ToolThemeId;
  label: string;
  /** Label court utilisé dans les rails de navigation, onglets et puces denses. */
  shortLabel: string;
  tagline: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  badge: string;
  accentColor: string;
  bgClass: string;
  borderClass: string;
  /** Variante mode clair (thème Laptek light). */
  lightAccentColor: string;
  lightBgClass: string;
  lightBorderClass: string;
  /** Couleur hexadécimale brute, utilisée pour les liserés et halos personnalisés. */
  hex: string;
}

export interface ToolFunctionDefinition {
  id: ToolFunctionId;
  label: string;
  actionTagline: string;
  badge: string;
  accentColor: string;
  bgClass: string;
  /** Variante mode clair (thème Laptek light). */
  lightAccentColor: string;
  lightBgClass: string;
}

export interface SystemToolRecord {
  id: string;
  name: string;
  theme: ToolThemeId;
  themeLabel: string;
  function: ToolFunctionId;
  functionLabel: string;
  shortDescription: string;
  fullDescription: string;
  details: string[];
  capabilities: string[];
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  accentColor: string;
  bgGradient: string;
  badge: string;
  actionType: 'tab' | 'modal';
  target: string;
  tags: string[];
  shortcut?: string;
  /** Outil de niche : affiché sous « Plus d’outils (avancés) » dans le hub, jamais supprimé. */
  advanced?: boolean;
}

export const TOOL_THEMES: Record<ToolThemeId, ToolThemeDefinition> = {
  web_code: {
    id: 'web_code',
    label: 'Web, Code & Sandbox',
    shortLabel: 'Web & Code',
    tagline: 'Création d’apps, bac à sable interactif & navigation automatisée',
    icon: FolderSearch,
    badge: 'Code & Web',
    accentColor: 'text-emerald-400',
    bgClass: 'bg-emerald-500/10 hover:bg-emerald-500/20',
    borderClass: 'border-emerald-500/30',
    lightAccentColor: 'text-emerald-700',
    lightBgClass: 'bg-emerald-500/10 hover:bg-emerald-500/15',
    lightBorderClass: 'border-emerald-500/40',
    hex: '#10b981',
  },
  media_audio: {
    id: 'media_audio',
    label: 'Création Média, Vidéo & Audio',
    shortLabel: 'Média & Audio',
    tagline: 'Production multimédia, rendu HD, sound design & analyse virale',
    icon: Palette,
    badge: 'Multimédia',
    accentColor: 'text-fuchsia-400',
    bgClass: 'bg-fuchsia-500/10 hover:bg-fuchsia-500/20',
    borderClass: 'border-fuchsia-500/30',
    lightAccentColor: 'text-fuchsia-700',
    lightBgClass: 'bg-fuchsia-500/10 hover:bg-fuchsia-500/15',
    lightBorderClass: 'border-fuchsia-500/40',
    hex: '#e879f9',
  },
  ai_agents: {
    id: 'ai_agents',
    label: 'Agents Autonomes & Orchestration',
    shortLabel: 'Agents IA',
    tagline: 'Dialogue multi-modèles, consensus, arène et agents d’élite',
    icon: Bot,
    badge: 'Agents & IA',
    accentColor: 'text-violet-400',
    bgClass: 'bg-violet-500/10 hover:bg-violet-500/20',
    borderClass: 'border-violet-500/30',
    lightAccentColor: 'text-violet-700',
    lightBgClass: 'bg-violet-500/10 hover:bg-violet-500/15',
    lightBorderClass: 'border-violet-500/40',
    hex: '#8b5cf6',
  },
  prompts_academy: {
    id: 'prompts_academy',
    label: 'Prompts, Savoirs & Modèles',
    shortLabel: 'Prompts & Savoirs',
    tagline: 'Ingénierie Few-Shot, bibliothèque de templates & académie des skills',
    icon: Boxes,
    badge: 'Savoirs & Prompts',
    accentColor: 'text-amber-400',
    bgClass: 'bg-amber-500/10 hover:bg-amber-500/20',
    borderClass: 'border-amber-500/30',
    lightAccentColor: 'text-amber-700',
    lightBgClass: 'bg-amber-500/15 hover:bg-amber-500/20',
    lightBorderClass: 'border-amber-500/40',
    hex: '#fbbf24',
  },
  security_system: {
    id: 'security_system',
    label: 'Gouvernance, Sécurité & Coûts',
    shortLabel: 'Sécurité & Coûts',
    tagline: 'Coffre-fort hermétique, maîtrise budgétaire et monitoring de santé',
    icon: ShieldCheck,
    badge: 'Sécurité & Système',
    accentColor: 'text-cyan-400',
    bgClass: 'bg-cyan-500/10 hover:bg-cyan-500/20',
    borderClass: 'border-cyan-500/30',
    lightAccentColor: 'text-cyan-700',
    lightBgClass: 'bg-cyan-500/10 hover:bg-cyan-500/15',
    lightBorderClass: 'border-cyan-500/40',
    hex: '#22d3ee',
  },
};

export const TOOL_FUNCTIONS: Record<ToolFunctionId, ToolFunctionDefinition> = {
  create: {
    id: 'create',
    label: 'Générer & Créer',
    actionTagline: 'Production visuelle, musicale, applicative ou documentaire',
    badge: 'Génération',
    accentColor: 'text-pink-400',
    bgClass: 'bg-pink-500/15 border-pink-500/30',
    lightAccentColor: 'text-pink-700',
    lightBgClass: 'bg-pink-500/10 border-pink-500/30',
  },
  execute: {
    id: 'execute',
    label: 'Exécuter & Automatiser',
    actionTagline: 'Navigation autonome, chaînes d’actions et exécution multi-agents',
    badge: 'Automatisation',
    accentColor: 'text-sky-400',
    bgClass: 'bg-sky-500/15 border-sky-500/30',
    lightAccentColor: 'text-sky-700',
    lightBgClass: 'bg-sky-500/10 border-sky-500/30',
  },
  analyze: {
    id: 'analyze',
    label: 'Analyser & Auditer',
    actionTagline: 'Diagnostic de sécurité, métriques de rétention et inspection de code',
    badge: 'Analyse',
    accentColor: 'text-rose-400',
    bgClass: 'bg-rose-500/15 border-rose-500/30',
    lightAccentColor: 'text-rose-700',
    lightBgClass: 'bg-rose-500/10 border-rose-500/30',
  },
  structure: {
    id: 'structure',
    label: 'Structurer & Apprendre',
    actionTagline: 'Calibrage d’exemples, modèles réutilisables et méthodologie',
    badge: 'Structure',
    accentColor: 'text-amber-400',
    bgClass: 'bg-amber-500/15 border-amber-500/30',
    lightAccentColor: 'text-amber-700',
    lightBgClass: 'bg-amber-500/15 border-amber-500/40',
  },
  protect: {
    id: 'protect',
    label: 'Protéger & Contrôler',
    actionTagline: 'Chiffrement AES, protection de budget et suivi des consommations',
    badge: 'Protection',
    accentColor: 'text-emerald-400',
    bgClass: 'bg-emerald-500/15 border-emerald-500/30',
    lightAccentColor: 'text-emerald-700',
    lightBgClass: 'bg-emerald-500/10 border-emerald-500/30',
  },
};

export const SYSTEM_TOOLS_CATALOG: SystemToolRecord[] = [
  // 1. THEME : WEB & CODE
  {
    id: 'project_auditor',
    name: 'Usine Web',
    theme: 'web_code',
    themeLabel: TOOL_THEMES.web_code.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Le seul studio pour créer un site ou une appli : à partir d’une idée ou d’une adresse, aperçu en direct, export ZIP.',
    fullDescription: 'Concevez, clonez et éditez des applications web interactives complètes. Dispose d’un bac à sable React sécurisé, d’une inspection multi-fichiers et d’un export ZIP autonome.',
    details: ['Visualiseur interactif plein écran', 'Auditeur de code 5 piliers', 'Cloneur d’URL haute fidélité', 'Export ZIP prêt au déploiement'],
    capabilities: ['Live React 19', 'Tailwind CSS', 'Export ZIP', 'Inspection de code'],
    icon: FolderSearch,
    accentColor: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
    bgGradient: 'from-emerald-500/15 via-teal-500/5 to-transparent',
    badge: 'Sites web',
    actionType: 'tab',
    target: 'project_auditor',
    tags: ['web', 'code', 'site', 'appli', 'application', 'app', 'landing', 'react', 'zip', 'cloneur', 'html', 'javascript'],
    shortcut: 'W',
  },
  {
    id: 'browser_operator',
    name: 'Navigateur et lecteur de page',
    theme: 'web_code',
    themeLabel: TOOL_THEMES.web_code.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Deux modes : lire une page publique (texte et liens), ou piloter un vrai navigateur Chromium quand il est disponible.',
    fullDescription: 'Cet outil propose deux modes. Le Lecteur de page récupère une page web publique depuis nos serveurs (lecture HTTP simple, sans exécuter son JavaScript ni utiliser tes sessions) et en affiche le titre, le texte et les liens. Les pages privées ou derrière une connexion ne sont pas lisibles. Le Navigateur Chromium, quand le serveur l’a installé, ouvre un vrai navigateur pour chercher, cliquer et extraire une page ; sinon seul le Lecteur de page reste disponible, sans fausse capture.',
    details: ['Lecteur de page : titre, texte et liens', 'Navigateur Chromium réel, s’il est installé', 'Copie ou envoi aux notes', 'Sites publics uniquement pour le lecteur'],
    capabilities: ['Texte de page', 'Liens', 'Navigateur Chromium', 'Sites publics'],
    icon: Globe,
    accentColor: 'text-sky-400 border-sky-500/40 bg-sky-500/10',
    bgGradient: 'from-sky-500/15 via-blue-500/5 to-transparent',
    badge: 'Lecture web',
    actionType: 'tab',
    target: 'browser_operator',
    tags: ['lecteur', 'page', 'web', 'lecture', 'liens', 'texte', 'url'],
    shortcut: 'M',
  },
  {
    id: 'technical_audit',
    name: 'Diagnostic',
    theme: 'web_code',
    themeLabel: TOOL_THEMES.web_code.label,
    function: 'analyze',
    functionLabel: TOOL_FUNCTIONS.analyze.label,
    shortDescription: 'Vérifie que tes connexions (fournisseurs d’IA, synchronisation) répondent bien.',
    fullDescription: 'Surveillez l’intégrité technique de vos solutions, testez la latence de tous les fournisseurs d’IA en direct et prévenez les failles de sécurité.',
    details: ['Test de réponse de chaque fournisseur d’IA', 'Temps de réponse affiché', 'État de la synchronisation du compte'],
    capabilities: ['Test de connexion', 'Temps de réponse', 'Synchronisation'],
    icon: ShieldCheck,
    accentColor: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
    bgGradient: 'from-cyan-500/15 via-blue-500/5 to-transparent',
    badge: 'Diagnostic',
    actionType: 'tab',
    target: 'technical_audit',
    tags: ['audit', 'securite', 'sante', 'ping', 'owasp', 'code', 'monitoring'],
    shortcut: 'A',
  },

  // 2. THEME : CRÉATION MÉDIA & MULTIMÉDIA
  {
    id: 'creative_studio',
    name: 'Studio créatif',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Crée des images, des documents et des vidéos. Les services gratuits passent en premier.',
    fullDescription: 'Un seul endroit pour créer des images, des documents et des vidéos. Gratuit d’abord ; un dernier secours payant n’est utilisé que si vous l’autorisez.',
    details: ['Images : Agnes, FLUX, Gemini (gratuit d’abord)', 'Documents et présentations', 'Retouche et variation de styles', 'Le service utilisé est affiché sous chaque image'],
    capabilities: ['Images gratuites', 'Documents', 'Vidéos', 'Styles personnalisés'],
    icon: Palette,
    accentColor: 'text-fuchsia-400 border-fuchsia-500/40 bg-fuchsia-500/10',
    bgGradient: 'from-fuchsia-500/15 via-purple-500/5 to-transparent',
    badge: 'Gratuit d’abord',
    actionType: 'tab',
    target: 'creative_studio',
    tags: ['image', 'visuel', 'photo', 'flux', 'art', 'graphisme', 'document', 'design'],
    shortcut: 'V',
  },
  {
    id: 'holospin',
    name: 'HoloSpin 3D',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Studio de prompts et de rendus 3D pour hélices LED et fonds d’écran pop-out.',
    fullDescription: 'Tu choisis un sujet, éventuellement une photo, et un effet où il sort de l’écran. Le simulateur montre le jaillissement sur une hélice LED ou un téléphone, le prompt est calé pour chaque moteur, puis l’image ou la vidéo est générée sur fond noir au bon format. Les services gratuits passent en premier.',
    details: ['Simulateur hélice LED et téléphone 3D', 'Huit effets pop-out et prompts par moteur', 'Photo de référence et export au format du support', 'Gratuit d’abord, accord avant tout payant'],
    capabilities: ['Hélice LED', 'Fond d’écran 3D', 'Prompts vidéo', 'Bibliothèque par compte'],
    icon: Fan,
    accentColor: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
    bgGradient: 'from-cyan-500/15 via-violet-500/5 to-transparent',
    badge: '3D',
    actionType: 'tab',
    target: 'holospin',
    tags: ['hologramme', 'hélice', 'led', 'pop-out', '3d', 'fond d’écran', 'prompt', 'vidéo'],
    shortcut: 'U',
  },
  {
    id: 'photo_album',
    name: 'Album photo 3D',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Compose un album photo en livre 3D interactif, avec tes propres photos et légendes.',
    fullDescription: 'Ajoute plusieurs photos depuis ton téléphone ou ton ordinateur, tourne les pages d’un album 3D, agrandis les images et ajoute une légende à chaque souvenir. Les photos restent dans le stockage local de ce navigateur : elles ne sont ni téléversées ni partagées.',
    details: ['Import de photos JPG, PNG, WebP et GIF', 'Livre 3D avec pages animées, galerie et visionneuse', 'Titre et légende personnalisables, téléchargement des originaux', 'Stockage local privé par compte, sans envoi sur Internet'],
    capabilities: ['Album photo interactif', 'Animation de pages 3D', 'Import multi-photos', 'Stockage privé local'],
    icon: BookOpen,
    accentColor: 'text-amber-300 border-amber-500/40 bg-amber-500/10',
    bgGradient: 'from-amber-500/15 via-rose-500/5 to-transparent',
    badge: 'Souvenirs 3D',
    actionType: 'tab',
    target: 'photo_album',
    tags: ['photo', 'photos', 'album', 'album photo', 'livre', '3d', 'souvenirs', 'galerie', 'image', 'legende', 'personnel'],
    shortcut: 'Q',
  },
  {
    id: 'suno_audio',
    name: 'Studio audio',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Analyse un morceau, le découpe en clips de 20 ou 30 s et prépare les prompts vidéo.',
    fullDescription: 'Importe un morceau, découpe-le en clips de 20 ou 30 secondes et prépare les prompts vidéo correspondants.',
    details: ['Forme d’onde et écoute', 'Découpe en clips de 20 s / 30 s', 'Prompts vidéo prêts à copier'],
    capabilities: ['Forme d’onde', 'Découpe audio', 'Prompts vidéo'],
    icon: Music,
    accentColor: 'text-rose-400 border-rose-500/40 bg-rose-500/10',
    bgGradient: 'from-rose-500/15 via-pink-500/5 to-transparent',
    badge: 'Audio',
    actionType: 'tab',
    target: 'suno_audio',
    tags: ['audio', 'musique', 'suno', 'voix', 'son', 'ltx', 'video', 'clip'],
    shortcut: 'S',
  },
  {
    id: 'video_viral',
    name: 'Analyse de vidéo',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'analyze',
    functionLabel: TOOL_FUNCTIONS.analyze.label,
    shortDescription: 'Colle un lien ou une vidéo : l’IA note l’accroche et propose des améliorations.',
    fullDescription: 'Optimisez l’impact de vos Reels, TikToks et Shorts : mesure du hook initial, prédiction de rétention, analyse de script et génération de variantes virales.',
    details: ['Score de hook (3 premières secondes)', 'Recommandations de rétention narrative', 'Génération de titres viraux & hashtags', 'Scripts d’accroche persuasifs'],
    capabilities: ['Hook Scoring', 'Retention Graph', 'Script Rewriter', 'TikTok/Reels'],
    icon: Flame,
    accentColor: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
    bgGradient: 'from-amber-500/15 via-orange-500/5 to-transparent',
    badge: 'Vidéo',
    actionType: 'tab',
    target: 'video_viral',
    tags: ['video', 'viral', 'tiktok', 'reels', 'shorts', 'hook', 'audience'],
    shortcut: 'Y',
  },
  {
    id: 'dossier_renseignement',
    name: 'Dossier Renseignement',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'analyze',
    functionLabel: TOOL_FUNCTIONS.analyze.label,
    shortDescription: 'Génère instantanément le dossier biométrique et analytique d’une personnalité.',
    fullDescription: 'Fiche d’investigation en 6 cartes : biométrie vérifiée, profil psychologique traduit en actes, 4 compétences /100, 3 forces / 3 failles, accomplissements mesurables, cloisonnement juridique strict (PROUVÉ / EN COURS / NON PROUVÉ) et script voix-off 50 s synchronisé sur la rotation Face → Profil → Arrière → Dessus. Portrait IA, clips TikTok/Reels/FB, bibliothèque et exports PNG/PDF/MD/JSON.',
    details: ['Carte supérieure : biométrie + psychologie (actes concrets)', '4 jauges /100 · 3 forces · 3 failles · accomplissements mesurés', 'Cloisonnement juridique strict (conditionnel si non prouvé)', 'Voix off 50 s (115–130 mots) + portrait IA + clips sociaux'],
    capabilities: ['Biométrie', 'Profil analytique', 'Portrait IA', 'Voix off TTS', 'Export PNG/PDF'],
    icon: ScanEye,
    accentColor: 'text-cyan-300 border-cyan-500/40 bg-cyan-500/10',
    bgGradient: 'from-cyan-500/15 via-teal-500/5 to-transparent',
    badge: 'Flow',
    actionType: 'tab',
    target: 'dossier_renseignement',
    tags: ['dossier', 'renseignement', 'enquete', 'personnalite', 'biographie', 'portrait', 'hologramme', 'biométrie', 'tiktok'],
    shortcut: 'J',
  },
  {
    id: 'wildcard_3d',
    name: 'Wild Card 3D',
    theme: 'ai_agents',
    themeLabel: TOOL_THEMES.ai_agents.label,
    function: 'analyze',
    functionLabel: TOOL_FUNCTIONS.analyze.label,
    shortDescription: 'Dossier d’enquête sourcé et carte holographique 3D d’un personnage réel, historique ou fictif.',
    fullDescription: 'Crée une fiche d’investigation structurée (identité, biographie, sources, historique judiciaire vérifié, personnalité) et une carte 3D holographique exportable en PNG ou PDF. Modes Réel, Historique et Fiction. Bibliothèque et comparaison par compte.',
    details: ['Trois modes : réel, historique, fiction', 'Faits liés à leurs sources, jamais inventés', 'Carte 3D holographique + export PNG/PDF', 'Bibliothèque et comparaison de deux profils'],
    capabilities: ['Enquête sourcée', 'Carte 3D', 'Export PNG/PDF', 'Comparaison'],
    icon: Fingerprint,
    accentColor: 'text-cyan-300 border-violet-500/40 bg-violet-500/10',
    bgGradient: 'from-violet-500/15 via-cyan-500/5 to-transparent',
    badge: '3D',
    actionType: 'tab',
    target: 'wildcard',
    tags: ['wildcard', 'dossier', 'personnage', 'enquete', '3d', 'hologramme', 'carte', 'fiction', 'historique'],
    shortcut: 'X',
  },
  {
    id: 'orb_voice',
    name: 'Assistant vocal',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Parle à voix haute avec l’IA et écoute sa réponse.',
    fullDescription: 'Discutez de vive voix avec l’IA en temps réel avec détection d’interruption naturelle (barge-in), voix expressives et présence holographique 3D.',
    details: ['Discussion bidirectionnelle temps réel', 'Voix natives Google (Puck, Charon, Kore...)', 'Interruption naturelle (Barge-in)', 'Mode VAD Mains-libres'],
    capabilities: ['Gemini Live', 'Barge-In', '3D Hologram', 'Low Latency'],
    icon: Radio,
    accentColor: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
    bgGradient: 'from-cyan-500/15 via-indigo-500/5 to-transparent',
    badge: 'Voix',
    actionType: 'modal',
    target: 'orb_voice',
    tags: ['vocal', 'voix', 'live', 'gemini', 'audio', 'parole', 'synthese'],
    shortcut: 'H',
  },
  {
    id: 'transcriber_audio',
    name: 'Transcription',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Transforme un enregistrement ou un fichier audio en texte.',
    fullDescription: 'Convertissez instantanément vos réunions, notes vocales et interviews en texte Markdown structuré et prêt à l’emploi.',
    details: ['Dictée vocale ultra-rapide', 'Upload audio multi-formats (MP3, WAV, M4A)', 'Formatage automatique Markdown', 'Copie et export 1-clic'],
    capabilities: ['Audio STT', 'Multi-Format', 'Clean Markdown', 'High Accuracy'],
    icon: Sparkles,
    accentColor: 'text-teal-400 border-teal-500/40 bg-teal-500/10',
    bgGradient: 'from-teal-500/15 via-emerald-500/5 to-transparent',
    badge: 'Voix',
    actionType: 'modal',
    target: 'transcriber',
    tags: ['transcription', 'texte', 'audio', 'stt', 'dictee', 'reunion'],
    shortcut: 'N',
  },

  // 3. THEME : AGENTS AUTONOMES & ORCHESTRATION
  {
    id: 'orchestrator',
    name: 'Chat',
    theme: 'ai_agents',
    themeLabel: TOOL_THEMES.ai_agents.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Discute avec l’IA : le bon modèle est choisi pour toi, ou tu le choisis toi-même.',
    fullDescription: 'Le coeur d’intelligence opérationnelle de NEXUS : basculez instantanément entre les meilleurs modèles du monde, profitez du cache sémantique et exécutez vos requêtes sans friction.',
    details: ['Changement de modèle à la volée', 'Rendu Markdown riche & prévisualisation de code', 'Gestionnaire d’historique & recherche', 'Commandes rapides contextuelles'],
    capabilities: ['300+ Modèles', 'Smart Auto Route', 'Cache Sémantique', 'Artifacts Preview'],
    icon: Bot,
    accentColor: 'text-violet-400 border-violet-500/40 bg-violet-500/10',
    bgGradient: 'from-violet-500/15 via-indigo-500/5 to-transparent',
    badge: 'Chat',
    actionType: 'tab',
    target: 'orchestrator',
    tags: ['chat', 'orchestrateur', 'multi-ia', 'gemini', 'claude', 'gpt', 'deepseek', 'openrouter'],
    shortcut: 'C',
  },
  {
    id: 'agent_autonomous',
    name: 'Agent',
    theme: 'ai_agents',
    themeLabel: TOOL_THEMES.ai_agents.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Donne un objectif : l’agent le découpe en étapes et les exécute.',
    fullDescription: 'Donnez un objectif stratégique à l’agent : il planifie, réfléchit avec un budget de reasoning ajustable, appelle les outils nécessaires et délivre un rapport final complet.',
    details: ['Mode Thinking & Réflexion approfondie', 'Agent Nova Motion & Vidéo Python', 'Exécution pas-à-pas transparente', 'Création de livrables finaux structurés', 'Journal d’exécution en temps réel'],
    capabilities: ['Autonomous Loop', 'Nova Motion Video', 'Deep Reasoning', 'Task Decomposition', 'Full Report'],
    icon: BrainCircuit,
    accentColor: 'text-purple-400 border-purple-500/40 bg-purple-500/10',
    bgGradient: 'from-purple-500/15 via-pink-500/5 to-transparent',
    badge: 'Agent',
    actionType: 'tab',
    target: 'agent_autonomous',
    tags: ['agent', 'smith', 'nova', 'motion', 'video', 'manim', 'moviepy', 'autonome', 'reasoning', 'thinking', 'taches', 'planification'],
    shortcut: 'I',
  },
  {
    id: 'arena',
    name: 'Comparer des IA',
    theme: 'ai_agents',
    themeLabel: TOOL_THEMES.ai_agents.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Pose la même question à 2 ou 3 IA côte à côte et compare leurs réponses.',
    fullDescription: 'Mets en concurrence 2 ou 3 modèles de ton choix : compare les temps de réponse, la pertinence, les tokens et dégagez la meilleure solution.',
    details: ['Comparaison simultanée 2 ou 3 modèles', 'Mesure du temps de réponse & tokens', 'Vote pour la meilleure réponse', 'Mode consensus d’équipe'],
    capabilities: ['Side-by-Side', 'Latency Compare', 'Consensus Engine', 'Vote & ELO'],
    icon: Columns2,
    accentColor: 'text-indigo-400 border-indigo-500/40 bg-indigo-500/10',
    bgGradient: 'from-indigo-500/15 via-violet-500/5 to-transparent',
    badge: 'Comparaison',
    actionType: 'tab',
    target: 'arena',
    tags: ['arene', 'debat', 'comparatif', 'consensus', 'benchmarking', 'claude', 'gpt'],
    shortcut: 'D',
  },

  // 4. THEME : PROMPTS, SAVOIRS & MODÈLES
  {
    id: 'structured_prompt',
    name: 'Prompt par exemples',
    theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure',
    functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Montre quelques exemples (entrée → sortie) pour guider l’IA, puis teste.',
    fullDescription: 'Formatage Few-Shot professionnel : entraînez le modèle sur des paires d’exemples entrées/sorties pour éliminer les hallucinations et garantir des formats stricts.',
    details: ['Tableau interactif d’exemples Few-Shot', 'Génération automatique de variables', 'Test d’inférence instantané', 'Export direct vers l’Orchestrateur'],
    capabilities: ['Few-Shot Table', 'Variable Injection', 'Test Runner', 'Prompt Export'],
    icon: Boxes,
    accentColor: 'text-blue-400 border-blue-500/40 bg-blue-500/10',
    bgGradient: 'from-blue-500/15 via-indigo-500/5 to-transparent',
    badge: 'Avancé',
    actionType: 'tab',
    target: 'structured_prompt',
    tags: ['few-shot', 'prompt', 'exemples', 'google', 'tableau', 'calibration'],
    shortcut: 'F',
    advanced: true,
  },
  {
    id: 'prompts_notes',
    name: 'Prompts & notes',
    theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure',
    functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Tes modèles de prompts et tes notes, synchronisés sur ton compte.',
    fullDescription: 'Organisez vos modèles de prompts préférés, injectez-les en un clic dans vos chats et conservez vos notes de recherche synchronisées dans le cloud.',
    details: ['Générateurs spécialisés de prompts vidéo', 'Bloc-notes Markdown avec recherche', 'Dossiers & favoris', 'Injection en un clic dans le chat'],
    capabilities: ['Prompt Library', 'Markdown Notes', 'Cloud Sync', '1-Click Inject'],
    icon: BookMarked,
    accentColor: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
    bgGradient: 'from-emerald-500/15 via-teal-500/5 to-transparent',
    badge: 'Notes',
    actionType: 'tab',
    target: 'prompts_notes',
    tags: ['prompts', 'notes', 'templates', 'carnet', 'hailuo', 'krea', 'marketing'],
    shortcut: 'B',
  },
  {
    id: 'skills_academy',
    name: 'Mes méthodes IA',
    theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure',
    functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Écris des méthodes (règles + étapes) et choisis de les appliquer dans le chat.',
    fullDescription: 'Crée tes propres méthodes de travail : décris ce que tu veux en une phrase, l’IA la met en forme en règles et étapes. Coche celles que tu veux, puis allume « Utiliser mes méthodes dans le chat » : elles sont ajoutées à tes conversations. Tes méthodes sont propres à ton compte.',
    details: ['Création d’une méthode en une phrase', 'À partir d’un échange réussi', 'Test sur une tâche', 'Partage et import'],
    capabilities: ['Méthodes', 'Règles', 'Étapes', 'Partage'],
    icon: GraduationCap,
    accentColor: 'text-yellow-400 border-yellow-500/40 bg-yellow-500/10',
    bgGradient: 'from-yellow-500/15 via-amber-500/5 to-transparent',
    badge: 'Avancé',
    actionType: 'tab',
    target: 'skills_academy',
    tags: ['methodes', 'competences', 'academie', 'skills', 'consignes', 'formation'],
    shortcut: 'E',
    advanced: true,
  },

  {
    id: 'skills_box',
    name: 'Boîte à skills',
    theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure',
    functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Garde ce qui a bien marché et relance-le en un clic.',
    fullDescription: 'Sous une réponse réussie du chat, clique sur « Ajouter comme skill » : Nexus prépare une consigne réutilisable avec des variables (ex. {sujet}). Ici tu les retrouves, tu les modifies, tu les relances dans le chat ou dans le bon outil. Les skills sont propres à ton compte ; les clés et mots de passe sont masqués avant l’enregistrement.',
    details: ['Bouton « Ajouter comme skill » sous chaque réponse', 'Variables simples {sujet}', 'Recherche, modification, export et import JSON', 'Appel depuis le chat : « utilise mon skill … » ou « /nom »'],
    capabilities: ['Skills', 'Variables', 'Export JSON', 'Par compte'],
    icon: BookmarkPlus,
    accentColor: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
    bgGradient: 'from-amber-500/15 via-yellow-500/5 to-transparent',
    badge: 'Nouveau',
    actionType: 'tab',
    target: 'skills_box',
    tags: ['skills', 'skill', 'boite', 'consignes', 'modeles', 'reutilisable', 'favoris', 'prompts'],
    shortcut: 'Z',
  },

  // 5. THEME : GOUVERNANCE, SÉCURITÉ & COÛTS
  {
    id: 'connecteurs',
    name: 'Connecteurs MCP',
    theme: 'security_system',
    themeLabel: TOOL_THEMES.security_system.label,
    function: 'protect',
    functionLabel: TOOL_FUNCTIONS.protect.label,
    shortDescription: 'Branche Notion, Canva, GitHub, Linear… en un clic pour que l’assistant s’en serve.',
    fullDescription: 'Connexion guidée aux services (compte ou clé), statut en clair, test de connexion, choix des outils autorisés et confirmation avant toute action qui modifie vos données.',
    details: ['Connexion en un clic (OAuth sécurisé)', 'Statut connecté / à reconnecter / erreur', 'Outils activables un par un', 'Confirmation avant chaque écriture'],
    capabilities: ['MCP', 'OAuth PKCE', 'Test', 'Confirmation'],
    icon: Plug,
    accentColor: 'text-indigo-300 border-indigo-500/40 bg-indigo-500/10',
    bgGradient: 'from-indigo-500/15 via-sky-500/5 to-transparent',
    badge: 'MCP',
    actionType: 'tab',
    target: 'connecteurs',
    shortcut: 'G',
    tags: ['mcp', 'connecteurs', 'connecteur', 'notion', 'canva', 'github', 'linear', 'integrations', 'outils externes'],
  },
  {
    id: 'api_vault',
    name: 'Mes clés',
    theme: 'security_system',
    themeLabel: TOOL_THEMES.security_system.label,
    function: 'protect',
    functionLabel: TOOL_FUNCTIONS.protect.label,
    shortDescription: 'Ajoute et gère tes clés d’API (Google, OpenRouter, Groq, etc.).',
    fullDescription: 'Protection hermétique côté serveur et local avec chiffrement AES-256. Vos clés restent privées, avec diagnostic de validité et latence en temps réel.',
    details: ['Chiffrement local AES-GCM', 'Statut de validité & latence en temps réel', 'Sauvegarde cloud isolée hermétiquement', 'Passerelle serveur de secours intégrée'],
    capabilities: ['AES Encryption', 'Health Ping', 'Auto-Recover', 'Zero Leak'],
    icon: KeyRound,
    accentColor: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
    bgGradient: 'from-amber-500/15 via-yellow-500/5 to-transparent',
    badge: 'Clés',
    actionType: 'tab',
    target: 'api_vault',
    tags: ['api', 'cles', 'coffre', 'vault', 'securite', 'tokens', 'credentials'],
    shortcut: 'K',
  },
  {
    id: 'budget',
    name: 'Coûts',
    theme: 'security_system',
    themeLabel: TOOL_THEMES.security_system.label,
    function: 'protect',
    functionLabel: TOOL_FUNCTIONS.protect.label,
    shortDescription: 'Suis ce que tu dépenses en IA et fixe un plafond mensuel.',
    fullDescription: 'Pilotez votre budget IA au centime près : graphiques de consommation, alertes de dépassement, analyse des modèles les plus économiques et génération de devis PDF professionnels.',
    details: ['Calculateur de tokens temps réel', 'Générateur de devis & factures PDF', 'Graphiques de consommation mensuelle', 'Alertes de protection budgétaire'],
    capabilities: ['Token Counter', 'PDF Quotes', 'Budget Shield', 'Cost Analytics'],
    icon: PieChart,
    accentColor: 'text-green-400 border-green-500/40 bg-green-500/10',
    bgGradient: 'from-green-500/15 via-emerald-500/5 to-transparent',
    badge: 'Coûts',
    actionType: 'tab',
    target: 'budget',
    tags: ['budget', 'couts', 'devis', 'factures', 'finance', 'tokens', 'pdf'],
    shortcut: 'P',
  },
  {
    id: 'ai_atlas', name: 'AI Atlas', theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure', functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Annuaire des IA, favoris, prompts et notes pilotables depuis le chat.',
    fullDescription: 'Explorez la page AI Atlas et utilisez /atlas aide dans le Chat Studio pour rechercher, lire et remplir ses champs localement.',
    details: ['Annuaire filtrable', 'Favoris locaux', 'Éditeur de prompts', 'Notes sauvegardées dans le navigateur'],
    capabilities: ['Recherche depuis le chat', 'Lecture des fiches', 'Remplissage de notes et prompts'],
    icon: Globe, accentColor: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
    bgGradient: 'from-cyan-500/15 via-violet-500/5 to-transparent', badge: 'Annuaire IA',
    actionType: 'tab', target: 'ai_atlas', shortcut: 'L', tags: ['atlas', 'annuaire', 'ia', 'favoris', 'notes', 'prompts'],
  },
];

/**
 * Returns tools grouped by Theme
 */
export function getToolsGroupedByTheme(): Record<ToolThemeId, SystemToolRecord[]> {
  const grouped: Record<ToolThemeId, SystemToolRecord[]> = {
    web_code: [],
    media_audio: [],
    ai_agents: [],
    prompts_academy: [],
    security_system: [],
  };

  SYSTEM_TOOLS_CATALOG.forEach((tool) => {
    grouped[tool.theme].push(tool);
  });

  return grouped;
}

/**
 * Returns tools grouped by Function
 */
export function getToolsGroupedByFunction(): Record<ToolFunctionId, SystemToolRecord[]> {
  const grouped: Record<ToolFunctionId, SystemToolRecord[]> = {
    create: [],
    execute: [],
    analyze: [],
    structure: [],
    protect: [],
  };

  SYSTEM_TOOLS_CATALOG.forEach((tool) => {
    grouped[tool.function].push(tool);
  });

  return grouped;
}

/* ------------------------------------------------------------------ */
/*  RACCOURCIS CLAVIER — REGISTRE CENTRAL                              */
/* ------------------------------------------------------------------ */

/**
 * Raccourcis globaux « système » (non liés à un outil du catalogue).
 * Ils sont déclarés ici pour que TOUTES les surfaces d'affichage
 * (Hub, Palette ⌘K, TopBar) montrent exactement la même
 * vérité, sans liste dupliquée en dur dans les composants.
 */
export interface GlobalShortcutDefinition {
  id: string;
  keys: string[];
  /** Libellé court prêt à l'affichage (ex: « Alt + O »). */
  display: string;
  label: string;
  description: string;
  group: 'navigation' | 'outils';
}

export const GLOBAL_SHORTCUTS: GlobalShortcutDefinition[] = [
  {
    id: 'command_palette',
    keys: ['ctrl+k', 'cmd+k'],
    display: 'Ctrl + K',
    label: 'Palette de commandes',
    description: 'Recherche universelle : outils, modèles IA et prompts.',
    group: 'navigation',
  },
  {
    id: 'tools_hub',
    keys: ['alt+o'],
    display: 'Alt + O',
    label: 'Tous les outils',
    description: `Ouvre la liste de tous les outils.`,
    group: 'navigation',
  },
  {
    id: 'theme_toggle',
    keys: ['alt+t'],
    display: 'Alt + T',
    label: 'Basculer le thème clair / sombre',
    description: 'Bascule instantanée du thème visuel Laptek.',
    group: 'navigation',
  },
];

/** Touche « Alt » affichée devant chaque raccourci d'outil. */
export const TOOL_SHORTCUT_MODIFIER = 'Alt';

/**
 * Touches réservées par les raccourcis globaux de navigation.
 * Aucun outil du catalogue ne peut se les attribuer (garde-fou anti-collision).
 */
export const RESERVED_SHORTCUT_KEYS = ['O', 'T'];

/**
 * Carte d'identité complète des raccourcis clavier, prête à l'affichage :
 * raccourcis globaux de navigation + raccourcis de lancement des outils.
 */
export function getShortcutMap(): { global: GlobalShortcutDefinition[]; tools: SystemToolRecord[] } {
  return { global: GLOBAL_SHORTCUTS, tools: getToolShortcutList() };
}

/**
 * Formate le raccourci d'un outil pour l'affichage :
 * `W` -> `Alt + W`. Retourne `undefined` si l'outil n'a pas de raccourci.
 */
export function formatToolShortcut(tool: Pick<SystemToolRecord, 'shortcut'>): string | undefined {
  if (!tool.shortcut) return undefined;
  return `${TOOL_SHORTCUT_MODIFIER} + ${tool.shortcut}`;
}

/**
 * Résout un raccourci clavier (avec ou sans la touche Alt) vers l'outil
 * correspondant. Insensible à la casse et aux accents.
 */
export function findToolByShortcutKey(rawKey?: string | null): SystemToolRecord | undefined {
  if (!rawKey) return undefined;
  const normalized = rawKey.trim().toUpperCase();
  if (!normalized || normalized.length !== 1) return undefined;
  return SYSTEM_TOOLS_CATALOG.find((tool) => tool.shortcut === normalized);
}

/** Vérifie l'unicité des raccourcis (garde-fou de non-régression). */
export function getDuplicateShortcuts(): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  SYSTEM_TOOLS_CATALOG.forEach((tool) => {
    if (!tool.shortcut) return;
    if (seen.has(tool.shortcut)) duplicates.add(tool.shortcut);
    seen.add(tool.shortcut);
  });
  return Array.from(duplicates);
}

/* ------------------------------------------------------------------ */
/*  RECHERCHE & FILTRAGE UNIFIÉS                                       */
/* ------------------------------------------------------------------ */

export interface ToolSearchOptions {
  theme?: ToolThemeId | 'all';
  function?: ToolFunctionId | 'all';
  query?: string;
  onlyWithShortcut?: boolean;
  ids?: string[];
}

/**
 * Normalisation FR : minuscules + suppression des accents, pour que
 * « arène », « Arene » et « ARENE » retournent strictement les mêmes outils.
 */
function normalizeFr(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Construit l'index texte complet d'un outil (une seule fois par recherche). */
function buildToolSearchIndex(tool: SystemToolRecord): string {
  return [
    tool.name,
    tool.badge,
    tool.shortDescription,
    tool.fullDescription,
    tool.themeLabel,
    TOOL_THEMES[tool.theme].shortLabel,
    tool.functionLabel,
    TOOL_FUNCTIONS[tool.function].badge,
    tool.shortcut ? `${tool.shortcut} alt+${tool.shortcut}` : '',
    tool.capabilities.join(' '),
    tool.details.join(' '),
    tool.tags.join(' '),
  ]
    .join(' ');
}

/** Index de recherche pré-calculé (mémoïsé par outil). */
const TOOL_SEARCH_INDEX = new Map<string, string>();

function getToolSearchIndex(tool: SystemToolRecord): string {
  const cached = TOOL_SEARCH_INDEX.get(tool.id);
  if (cached) return cached;
  const index = normalizeFr(buildToolSearchIndex(tool));
  TOOL_SEARCH_INDEX.set(tool.id, index);
  return index;
}

/**
 * Score de pertinence : 0 = aucune correspondance, plus le score est élevé,
 * plus la correspondance est forte (nom > badge > raccourci > tags > reste).
 */
export function scoreToolMatch(tool: SystemToolRecord, rawQuery: string): number {
  const q = normalizeFr(rawQuery);
  if (!q) return 1;

  const name = normalizeFr(tool.name);
  const badge = normalizeFr(tool.badge);
  const tokens = q.split(/\s+/).filter(Boolean);
  let score = 0;

  for (const token of tokens) {
    let tokenScore = 0;
    if (name === token) tokenScore = 140;
    else if (name.startsWith(token)) tokenScore = 100;
    else if (name.includes(token)) tokenScore = 70;
    else if (badge.toLowerCase().includes(token)) tokenScore = 55;
    else if (tool.shortcut && token.replace(/[^a-z0-9]/gi, '').toUpperCase() === tool.shortcut) tokenScore = 50;
    else if (tool.tags.some((tag) => tag.startsWith(token))) tokenScore = 40;
    else if (tool.capabilities.some((cap) => normalizeFr(cap).includes(token))) tokenScore = 28;
    else if (tool.tags.some((tag) => tag.includes(token))) tokenScore = 22;
    else if (getToolSearchIndex(tool).includes(token)) tokenScore = 10;

    if (tokenScore === 0) return 0; // tous les mots doivent correspondre
    score += tokenScore;
  }

  return score;
}

/** Filtre + classe le catalogue selon une requête et des filtres de facette. */
export function searchTools(options: ToolSearchOptions = {}): SystemToolRecord[] {
  const { theme = 'all', function: fn = 'all', query = '', onlyWithShortcut = false, ids } = options;

  return SYSTEM_TOOLS_CATALOG.filter((tool) => {
    if (theme !== 'all' && tool.theme !== theme) return false;
    if (fn !== 'all' && tool.function !== fn) return false;
    if (onlyWithShortcut && !tool.shortcut) return false;
    if (ids && !ids.includes(tool.id)) return false;
    return scoreToolMatch(tool, query) > 0;
  }).sort((a, b) => {
    const q = query.trim();
    if (q) {
      const diff = scoreToolMatch(b, q) - scoreToolMatch(a, q);
      if (diff !== 0) return diff;
    }
    return a.name.localeCompare(b.name, 'fr');
  });
}

/* ------------------------------------------------------------------ */
/*  DISPOSITION : SECTIONS PAR THÈME / PAR FONCTION                    */
/* ------------------------------------------------------------------ */

export type ToolSortMode = 'catalog' | 'alpha' | 'shortcut';
export type ToolGroupMode = 'theme' | 'function';

export interface ToolGroupSection {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  hex: string;
  badge: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  tools: SystemToolRecord[];
}

export const THEME_ORDER: ToolThemeId[] = ['web_code', 'media_audio', 'ai_agents', 'prompts_academy', 'security_system'];
export const FUNCTION_ORDER: ToolFunctionId[] = ['create', 'execute', 'analyze', 'structure', 'protect'];

function applySort(tools: SystemToolRecord[], sort: ToolSortMode): SystemToolRecord[] {
  const list = [...tools];
  if (sort === 'catalog') list.sort((a, b) => SYSTEM_TOOLS_CATALOG.indexOf(a) - SYSTEM_TOOLS_CATALOG.indexOf(b));
  if (sort === 'alpha') list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  if (sort === 'shortcut') {
    list.sort((a, b) => {
      if (a.shortcut && b.shortcut) return a.shortcut.localeCompare(b.shortcut);
      if (a.shortcut) return -1;
      if (b.shortcut) return 1;
      return a.name.localeCompare(b.name, 'fr');
    });
  }
  return list;
}

/**
 * Découpe une liste d'outil en sections visuelles (par thème ou par fonction),
 * dans un ordre stable, en ignorant les sections vides.
 */
export function buildToolSections(
  tools: SystemToolRecord[],
  mode: ToolGroupMode = 'theme',
  sort: ToolSortMode = 'catalog',
  isDark = true
): ToolGroupSection[] {
  if (mode === 'function') {
    return FUNCTION_ORDER.map((id) => {
      const def = TOOL_FUNCTIONS[id];
      return {
        id,
        title: def.label,
        subtitle: def.actionTagline,
        icon: TOOL_THEMES.ai_agents.icon,
        hex: '#8b5cf6',
        badge: def.badge,
        accentText: isDark ? def.accentColor : def.lightAccentColor,
        accentBg: isDark ? def.bgClass : def.lightBgClass,
        accentBorder: 'border-white/10',
        tools: applySort(
          tools.filter((tool) => tool.function === id),
          sort
        ),
      } as ToolGroupSection;
    }).filter((section) => section.tools.length > 0);
  }

  return THEME_ORDER.map((id) => {
    const def = TOOL_THEMES[id];
    return {
      id,
      title: def.label,
      subtitle: def.tagline,
      icon: def.icon,
      hex: def.hex,
      badge: def.badge,
      accentText: isDark ? def.accentColor : def.lightAccentColor,
      accentBg: isDark ? def.bgClass : def.lightBgClass,
      accentBorder: isDark ? def.borderClass : def.lightBorderClass,
      tools: applySort(
        tools.filter((tool) => tool.theme === id),
        sort
      ),
    } as ToolGroupSection;
  }).filter((section) => section.tools.length > 0);
}

/** Compte le nombre d'outils par thème (utilisé par les puces de filtre). */
export function countToolsByTheme(): Record<ToolThemeId, number> {
  const counts = { web_code: 0, media_audio: 0, ai_agents: 0, prompts_academy: 0, security_system: 0 } as Record<ToolThemeId, number>;
  SYSTEM_TOOLS_CATALOG.forEach((tool) => {
    counts[tool.theme] += 1;
  });
  return counts;
}

/** Compte le nombre d'outils par fonction opérationnelle. */
export function countToolsByFunction(): Record<ToolFunctionId, number> {
  const counts = { create: 0, execute: 0, analyze: 0, structure: 0, protect: 0 } as Record<ToolFunctionId, number>;
  SYSTEM_TOOLS_CATALOG.forEach((tool) => {
    counts[tool.function] += 1;
  });
  return counts;
}

/** Retourne la liste complète des raccourcis outils, triée par touche. */
export function getToolShortcutList(): SystemToolRecord[] {
  return SYSTEM_TOOLS_CATALOG.filter((tool) => Boolean(tool.shortcut)).sort((a, b) =>
    (a.shortcut || '').localeCompare(b.shortcut || '')
  );
}
