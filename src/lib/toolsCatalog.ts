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
  BookMarked,
  GraduationCap,
  KeyRound,
  PieChart,
  Video,
  Code2,
  FileText,
  Layers,
  Wand2,
  Activity,
  Zap,
} from 'lucide-react';

export type ToolThemeId = 'web_code' | 'media_audio' | 'ai_agents' | 'prompts_academy' | 'security_system';

export type ToolFunctionId = 'create' | 'execute' | 'analyze' | 'structure' | 'protect';

export interface ToolThemeDefinition {
  id: ToolThemeId;
  label: string;
  tagline: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
  accentColor: string;
  bgClass: string;
  borderClass: string;
}

export interface ToolFunctionDefinition {
  id: ToolFunctionId;
  label: string;
  actionTagline: string;
  badge: string;
  accentColor: string;
  bgClass: string;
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
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  bgGradient: string;
  badge: string;
  actionType: 'tab' | 'modal';
  target: string;
  tags: string[];
  shortcut?: string;
}

export const TOOL_THEMES: Record<ToolThemeId, ToolThemeDefinition> = {
  web_code: {
    id: 'web_code',
    label: 'Web, Code & Sandbox',
    tagline: 'Création d’apps, bac à sable interactif & navigation automatisée',
    icon: FolderSearch,
    badge: 'Code & Web',
    accentColor: 'text-emerald-400',
    bgClass: 'bg-emerald-500/10 hover:bg-emerald-500/20',
    borderClass: 'border-emerald-500/30',
  },
  media_audio: {
    id: 'media_audio',
    label: 'Création Média, Vidéo & Audio',
    tagline: 'Production multimédia, rendu HD, sound design & analyse virale',
    icon: Palette,
    badge: 'Multimédia',
    accentColor: 'text-fuchsia-400',
    bgClass: 'bg-fuchsia-500/10 hover:bg-fuchsia-500/20',
    borderClass: 'border-fuchsia-500/30',
  },
  ai_agents: {
    id: 'ai_agents',
    label: 'Agents Autonomes & Orchestration',
    tagline: 'Dialogue multi-modèles, consensus, arène et agents d’élite',
    icon: Bot,
    badge: 'Agents & IA',
    accentColor: 'text-violet-400',
    bgClass: 'bg-violet-500/10 hover:bg-violet-500/20',
    borderClass: 'border-violet-500/30',
  },
  prompts_academy: {
    id: 'prompts_academy',
    label: 'Prompts, Savoirs & Modèles',
    tagline: 'Ingénierie Few-Shot, bibliothèque de templates & académie des skills',
    icon: Boxes,
    badge: 'Savoirs & Prompts',
    accentColor: 'text-amber-400',
    bgClass: 'bg-amber-500/10 hover:bg-amber-500/20',
    borderClass: 'border-amber-500/30',
  },
  security_system: {
    id: 'security_system',
    label: 'Gouvernance, Sécurité & Coûts',
    tagline: 'Coffre-fort hermétique, maîtrise budgétaire et monitoring de santé',
    icon: ShieldCheck,
    badge: 'Sécurité & Système',
    accentColor: 'text-cyan-400',
    bgClass: 'bg-cyan-500/10 hover:bg-cyan-500/20',
    borderClass: 'border-cyan-500/30',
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
  },
  execute: {
    id: 'execute',
    label: 'Exécuter & Automatiser',
    actionTagline: 'Navigation autonome, chaînes d’actions et exécution multi-agents',
    badge: 'Automatisation',
    accentColor: 'text-sky-400',
    bgClass: 'bg-sky-500/15 border-sky-500/30',
  },
  analyze: {
    id: 'analyze',
    label: 'Analyser & Auditer',
    actionTagline: 'Diagnostic de sécurité, métriques de rétention et inspection de code',
    badge: 'Analyse',
    accentColor: 'text-rose-400',
    bgClass: 'bg-rose-500/15 border-rose-500/30',
  },
  structure: {
    id: 'structure',
    label: 'Structurer & Apprendre',
    actionTagline: 'Calibrage d’exemples, modèles réutilisables et méthodologie',
    badge: 'Structure',
    accentColor: 'text-amber-400',
    bgClass: 'bg-amber-500/15 border-amber-500/30',
  },
  protect: {
    id: 'protect',
    label: 'Protéger & Contrôler',
    actionTagline: 'Chiffrement AES, protection de budget et suivi des consommations',
    badge: 'Protection',
    accentColor: 'text-emerald-400',
    bgClass: 'bg-emerald-500/15 border-emerald-500/30',
  },
};

export const SYSTEM_TOOLS_CATALOG: SystemToolRecord[] = [
  // 1. THEME : WEB & CODE
  {
    id: 'project_auditor',
    name: 'Usine Web 360 & Bac à Sable Live',
    theme: 'web_code',
    themeLabel: TOOL_THEMES.web_code.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Générateur de sites web React/Tailwind, cloneur d’URL, prévisualisation live et export ZIP prêt à déployer.',
    fullDescription: 'Concevez, clonez et éditez des applications web interactives complètes. Dispose d’un bac à sable React sécurisé, d’une inspection multi-fichiers et d’un export ZIP autonome.',
    details: ['Visualiseur interactif plein écran', 'Auditeur de code 5 piliers', 'Cloneur d’URL haute fidélité', 'Export ZIP prêt au déploiement'],
    capabilities: ['Live React 19', 'Tailwind CSS', 'Export ZIP', 'Inspection de code'],
    icon: FolderSearch,
    accentColor: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
    bgGradient: 'from-emerald-500/15 via-teal-500/5 to-transparent',
    badge: 'Web Factory',
    actionType: 'tab',
    target: 'project_auditor',
    tags: ['web', 'code', 'site', 'react', 'zip', 'cloneur', 'html', 'javascript'],
    shortcut: 'W',
  },
  {
    id: 'browser_operator',
    name: 'Navigateur Autonome (Manus Operator)',
    theme: 'web_code',
    themeLabel: TOOL_THEMES.web_code.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Agent navigateur pour déléguer les actions web, remplissage de formulaires, scraping et recherches en direct.',
    fullDescription: 'Opérateur autonome capable d’interagir avec des pages web réelles, de collecter des informations, de cliquer sur des éléments et d’extraire des données en session sécurisée.',
    details: ['Délégation de clics & formulaires', 'Inspection DOM en direct', 'Extraction automatisée de données', 'Console de commandes web'],
    capabilities: ['DOM Inspection', 'Web Scraping', 'Form Autofill', 'Zero Tracking'],
    icon: Globe,
    accentColor: 'text-sky-400 border-sky-500/40 bg-sky-500/10',
    bgGradient: 'from-sky-500/15 via-blue-500/5 to-transparent',
    badge: 'Manus Operator',
    actionType: 'tab',
    target: 'browser_operator',
    tags: ['navigateur', 'manus', 'web', 'scraping', 'automatisation', 'agent', 'operator'],
    shortcut: 'M',
  },
  {
    id: 'technical_audit',
    name: 'Auditeur Technique, SecOps & Santé',
    theme: 'web_code',
    themeLabel: TOOL_THEMES.web_code.label,
    function: 'analyze',
    functionLabel: TOOL_FUNCTIONS.analyze.label,
    shortDescription: 'Contrôleur de code, détection de vulnérabilités OWASP, diagnostic de latence API et monitoring infrastructure.',
    fullDescription: 'Surveillez l’intégrité technique de vos solutions, testez la latence de tous les fournisseurs d’IA en direct et prévenez les failles de sécurité.',
    details: ['Audit de sécurité OWASP & Zéro-Trust', 'Ping & latence par fournisseur', 'Diagnostic des sessions Firebase Cloud', 'Recommandations de refactoring'],
    capabilities: ['Security Audit', 'API Ping', 'OWASP Guard', 'Health Monitoring'],
    icon: ShieldCheck,
    accentColor: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
    bgGradient: 'from-cyan-500/15 via-blue-500/5 to-transparent',
    badge: 'SecOps Audit',
    actionType: 'tab',
    target: 'technical_audit',
    tags: ['audit', 'securite', 'sante', 'ping', 'owasp', 'code', 'monitoring'],
    shortcut: 'A',
  },

  // 2. THEME : CRÉATION MÉDIA & MULTIMÉDIA
  {
    id: 'creative_studio',
    name: 'Studio Visuel & Asset Factory',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Génération d’images HD (FLUX/Imagen 3), documents 512k GenSpark, bannières et mockups d’interface.',
    fullDescription: 'Suite complète de création graphique et documentaire : production d’images photoréalistes, rendus 3D, bannières marketing et documents exécutifs riches.',
    details: ['Générateur d’images Imagen 3 & FLUX', 'Documents structurés & rapports 512k', 'Retouche et variation de styles', 'Export haute définition'],
    capabilities: ['FLUX HD', 'Imagen 3', 'Document 512k', 'Styles personnalisés'],
    icon: Palette,
    accentColor: 'text-fuchsia-400 border-fuchsia-500/40 bg-fuchsia-500/10',
    bgGradient: 'from-fuchsia-500/15 via-purple-500/5 to-transparent',
    badge: 'Studio Visuel',
    actionType: 'tab',
    target: 'creative_studio',
    tags: ['image', 'visuel', 'photo', 'flux', 'art', 'graphisme', 'document', 'design'],
    shortcut: 'V',
  },
  {
    id: 'suno_audio',
    name: 'Studio Audio Suno & Découpe LTX',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Analyseur audio, anonymisation des voix Suno, sound design et découpe précise de clips 20s/30s pour vidéos.',
    fullDescription: 'Traitez vos morceaux Suno, extrayez les segments clés, anonymisez les fréquences vocales et préparez les prompts vidéo synchronisés pour LTX et Kling.',
    details: ['Générateur de structure chunks.md', 'Découpeur de clips musicaux 20s/30s', 'Anonymisation vocale anti-copyright', 'Prompting vidéo LTX / Kling'],
    capabilities: ['Waveform Display', 'Audio Splitting', 'Voice Anonymizer', 'LTX Prompts'],
    icon: Music,
    accentColor: 'text-rose-400 border-rose-500/40 bg-rose-500/10',
    bgGradient: 'from-rose-500/15 via-pink-500/5 to-transparent',
    badge: 'Audio & Suno',
    actionType: 'tab',
    target: 'suno_audio',
    tags: ['audio', 'musique', 'suno', 'voix', 'son', 'ltx', 'video', 'clip'],
    shortcut: 'S',
  },
  {
    id: 'video_viral',
    name: 'Analyseur Vidéo Viral & Reels/TikTok',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'analyze',
    functionLabel: TOOL_FUNCTIONS.analyze.label,
    shortDescription: 'Diagnostic de viralité pour vidéos et formats courts, analyse du hook 3s, rétention et scripts d’accroche.',
    fullDescription: 'Optimisez l’impact de vos Reels, TikToks et Shorts : mesure du hook initial, prédiction de rétention, analyse de script et génération de variantes virales.',
    details: ['Score de hook (3 premières secondes)', 'Recommandations de rétention narrative', 'Génération de titres viraux & hashtags', 'Scripts d’accroche persuasifs'],
    capabilities: ['Hook Scoring', 'Retention Graph', 'Script Rewriter', 'TikTok/Reels'],
    icon: Flame,
    accentColor: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
    bgGradient: 'from-amber-500/15 via-orange-500/5 to-transparent',
    badge: 'Viral TikTok',
    actionType: 'tab',
    target: 'video_viral',
    tags: ['video', 'viral', 'tiktok', 'reels', 'shorts', 'hook', 'audience'],
  },
  {
    id: 'orb_voice',
    name: 'Hologramme Vocal 3D & Live API',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Assistant vocal conversationnel ultra-fluide avec Google Gemini Live (gemini-3.8-live) et synthèse naturelle.',
    fullDescription: 'Discutez de vive voix avec l’IA en temps réel avec détection d’interruption naturelle (barge-in), voix expressives et présence holographique 3D.',
    details: ['Discussion bidirectionnelle temps réel', 'Voix natives Google (Puck, Charon, Kore...)', 'Interruption naturelle (Barge-in)', 'Mode VAD Mains-libres'],
    capabilities: ['Gemini Live', 'Barge-In', '3D Hologram', 'Low Latency'],
    icon: Radio,
    accentColor: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
    bgGradient: 'from-cyan-500/15 via-indigo-500/5 to-transparent',
    badge: 'Gemini Live',
    actionType: 'modal',
    target: 'orb_voice',
    tags: ['vocal', 'voix', 'live', 'gemini', 'audio', 'parole', 'synthese'],
  },
  {
    id: 'transcriber_audio',
    name: 'Transcripteur Vocal Gemini 3.5',
    theme: 'media_audio',
    themeLabel: TOOL_THEMES.media_audio.label,
    function: 'create',
    functionLabel: TOOL_FUNCTIONS.create.label,
    shortDescription: 'Transcription instantanée micro et fichiers audio (MP3, WAV, M4A) avec gemini-3.5-transcribe.',
    fullDescription: 'Convertissez instantanément vos réunions, notes vocales et interviews en texte Markdown structuré et prêt à l’emploi.',
    details: ['Dictée vocale ultra-rapide', 'Upload audio multi-formats (MP3, WAV, M4A)', 'Formatage automatique Markdown', 'Copie et export 1-clic'],
    capabilities: ['Audio STT', 'Multi-Format', 'Clean Markdown', 'High Accuracy'],
    icon: Sparkles,
    accentColor: 'text-teal-400 border-teal-500/40 bg-teal-500/10',
    bgGradient: 'from-teal-500/15 via-emerald-500/5 to-transparent',
    badge: 'STT 3.5',
    actionType: 'modal',
    target: 'transcriber',
    tags: ['transcription', 'texte', 'audio', 'stt', 'dictee', 'reunion'],
  },

  // 3. THEME : AGENTS AUTONOMES & ORCHESTRATION
  {
    id: 'orchestrator',
    name: 'Chat Multi-IA & Orchestrateur KAI',
    theme: 'ai_agents',
    themeLabel: TOOL_THEMES.ai_agents.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Cockpit central de dialogue avec sélection automatique ou manuelle des modèles (Gemini 3.8, Claude 3.7, GPT-4.5, DeepSeek R1).',
    fullDescription: 'Le coeur d’intelligence opérationnelle de NEXUS : basculez instantanément entre les meilleurs modèles du monde, profitez du cache sémantique et exécutez vos requêtes sans friction.',
    details: ['Changement de modèle à la volée', 'Rendu Markdown riche & prévisualisation de code', 'Gestionnaire d’historique & recherche', 'Commandes rapides contextuelles'],
    capabilities: ['300+ Modèles', 'Smart Auto Route', 'Cache Sémantique', 'Artifacts Preview'],
    icon: Bot,
    accentColor: 'text-violet-400 border-violet-500/40 bg-violet-500/10',
    bgGradient: 'from-violet-500/15 via-indigo-500/5 to-transparent',
    badge: 'Cockpit IA',
    actionType: 'tab',
    target: 'orchestrator',
    tags: ['chat', 'orchestrateur', 'multi-ia', 'gemini', 'claude', 'gpt', 'deepseek', 'openrouter'],
    shortcut: 'C',
  },
  {
    id: 'agent_autonomous',
    name: 'Agent Smith Autonome',
    theme: 'ai_agents',
    themeLabel: TOOL_THEMES.ai_agents.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Agent autonome de résolution d’objectifs complexes, décomposition en sous-tâches et boucle de pensée approfondie.',
    fullDescription: 'Donnez un objectif stratégique à l’agent : il planifie, réfléchit avec un budget de reasoning ajustable, appelle les outils nécessaires et délivre un rapport final complet.',
    details: ['Mode Thinking & Réflexion approfondie', 'Agent Nova Motion & Vidéo Python', 'Exécution pas-à-pas transparente', 'Création de livrables finaux structurés', 'Journal d’exécution en temps réel'],
    capabilities: ['Autonomous Loop', 'Nova Motion Video', 'Deep Reasoning', 'Task Decomposition', 'Full Report'],
    icon: BrainCircuit,
    accentColor: 'text-purple-400 border-purple-500/40 bg-purple-500/10',
    bgGradient: 'from-purple-500/15 via-pink-500/5 to-transparent',
    badge: 'Thinking Agent',
    actionType: 'tab',
    target: 'agent_autonomous',
    tags: ['agent', 'smith', 'nova', 'motion', 'video', 'manim', 'moviepy', 'autonome', 'reasoning', 'thinking', 'taches', 'planification'],
    shortcut: 'O',
  },
  {
    id: 'arena',
    name: 'Arène de Débat & Consensus Multi-IA',
    theme: 'ai_agents',
    themeLabel: TOOL_THEMES.ai_agents.label,
    function: 'execute',
    functionLabel: TOOL_FUNCTIONS.execute.label,
    shortDescription: 'Faites débattre 2 à 3 IA côte à côte sur la même consigne pour comparer leurs réponses et atteindre un consensus.',
    fullDescription: 'Mettez en concurrence directe Claude 3.7, GPT-4.5 et Gemini 3.8 Flash : comparez les temps de réponse, la pertinence, les tokens et dégagez la meilleure solution.',
    details: ['Comparaison simultanée 2 ou 3 modèles', 'Mesure du temps de réponse & tokens', 'Vote pour la meilleure réponse', 'Mode consensus d’équipe'],
    capabilities: ['Side-by-Side', 'Latency Compare', 'Consensus Engine', 'Vote & ELO'],
    icon: Columns2,
    accentColor: 'text-indigo-400 border-indigo-500/40 bg-indigo-500/10',
    bgGradient: 'from-indigo-500/15 via-violet-500/5 to-transparent',
    badge: 'Débat Multi-IA',
    actionType: 'tab',
    target: 'arena',
    tags: ['arene', 'debat', 'comparatif', 'consensus', 'benchmarking', 'claude', 'gpt'],
  },

  // 4. THEME : PROMPTS, SAVOIRS & MODÈLES
  {
    id: 'structured_prompt',
    name: 'Prompt Structuré Few-Shot (Google Studio)',
    theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure',
    functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Générateur de prompts par exemples (Input / Output) pour calibrer des modèles avec une précision chirurgicale.',
    fullDescription: 'Formatage Few-Shot professionnel : entraînez le modèle sur des paires d’exemples entrées/sorties pour éliminer les hallucinations et garantir des formats stricts.',
    details: ['Tableau interactif d’exemples Few-Shot', 'Génération automatique de variables', 'Test d’inférence instantané', 'Export direct vers l’Orchestrateur'],
    capabilities: ['Few-Shot Table', 'Variable Injection', 'Test Runner', 'Prompt Export'],
    icon: Boxes,
    accentColor: 'text-blue-400 border-blue-500/40 bg-blue-500/10',
    bgGradient: 'from-blue-500/15 via-indigo-500/5 to-transparent',
    badge: 'Few-Shot Studio',
    actionType: 'tab',
    target: 'structured_prompt',
    tags: ['few-shot', 'prompt', 'exemples', 'google', 'tableau', 'calibration'],
  },
  {
    id: 'prompts_notes',
    name: 'Bibliothèque de Prompts & Bloc-Notes',
    theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure',
    functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Collection de prompts experts (LTX-2, Hailuo, Krea, Suno, Marketing) et bloc-notes persistant synchronisé.',
    fullDescription: 'Organisez vos modèles de prompts préférés, injectez-les en un clic dans vos chats et conservez vos notes de recherche synchronisées dans le cloud.',
    details: ['Générateurs spécialisés de prompts vidéo', 'Bloc-notes Markdown avec recherche', 'Dossiers & favoris', 'Injection en un clic dans le chat'],
    capabilities: ['Prompt Library', 'Markdown Notes', 'Cloud Sync', '1-Click Inject'],
    icon: BookMarked,
    accentColor: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
    bgGradient: 'from-emerald-500/15 via-teal-500/5 to-transparent',
    badge: 'Templates & Notes',
    actionType: 'tab',
    target: 'prompts_notes',
    tags: ['prompts', 'notes', 'templates', 'carnet', 'hailuo', 'krea', 'marketing'],
  },
  {
    id: 'skills_academy',
    name: 'Académie des Compétences IA',
    theme: 'prompts_academy',
    themeLabel: TOOL_THEMES.prompts_academy.label,
    function: 'structure',
    functionLabel: TOOL_FUNCTIONS.structure.label,
    shortDescription: 'Guides méthodologiques, fiches de compétences et bonnes pratiques pour maîtriser les workflows avancés.',
    fullDescription: 'Formez-vous aux architectures modernes de l’IA : prompt engineering avancé, agents récursifs, sécurité des tokens et techniques de déploiement.',
    details: ['Fiches d’ingénierie de prompt', 'Playbooks d’automatisation', 'Méthodes de clonage & scraping', 'Ressources téléchargeables'],
    capabilities: ['Playbooks', 'Methodology', 'Best Practices', 'Skill Cards'],
    icon: GraduationCap,
    accentColor: 'text-yellow-400 border-yellow-500/40 bg-yellow-500/10',
    bgGradient: 'from-yellow-500/15 via-amber-500/5 to-transparent',
    badge: 'Formation',
    actionType: 'tab',
    target: 'skills_academy',
    tags: ['formation', 'academie', 'skills', 'guides', 'methodes', 'apprentissage'],
  },

  // 5. THEME : GOUVERNANCE, SÉCURITÉ & COÛTS
  {
    id: 'api_vault',
    name: 'Coffre-Fort de Clés API',
    theme: 'security_system',
    themeLabel: TOOL_THEMES.security_system.label,
    function: 'protect',
    functionLabel: TOOL_FUNCTIONS.protect.label,
    shortDescription: 'Gestionnaire chiffré et sécurisé de toutes vos clés d’API (Google, OpenRouter, Anthropic, DeepSeek, Groq, Mistral, Qwen...).',
    fullDescription: 'Protection hermétique côté serveur et local avec chiffrement AES-256. Vos clés restent privées, avec diagnostic de validité et latence en temps réel.',
    details: ['Chiffrement local AES-GCM', 'Statut de validité & latence en temps réel', 'Sauvegarde cloud isolée hermétiquement', 'Passerelle serveur de secours intégrée'],
    capabilities: ['AES Encryption', 'Health Ping', 'Auto-Recover', 'Zero Leak'],
    icon: KeyRound,
    accentColor: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
    bgGradient: 'from-amber-500/15 via-yellow-500/5 to-transparent',
    badge: 'Coffre API',
    actionType: 'tab',
    target: 'api_vault',
    tags: ['api', 'cles', 'coffre', 'vault', 'securite', 'tokens', 'credentials'],
    shortcut: 'K',
  },
  {
    id: 'budget',
    name: 'Contrôleur de Coûts & Devis Factures',
    theme: 'security_system',
    themeLabel: TOOL_THEMES.security_system.label,
    function: 'protect',
    functionLabel: TOOL_FUNCTIONS.protect.label,
    shortDescription: 'Suivi transparent des consommations de jetons, estimation des coûts par modèle et générateur de devis commerciaux PDF.',
    fullDescription: 'Pilotez votre budget IA au centime près : graphiques de consommation, alertes de dépassement, analyse des modèles les plus économiques et génération de devis PDF professionnels.',
    details: ['Calculateur de tokens temps réel', 'Générateur de devis & factures PDF', 'Graphiques de consommation mensuelle', 'Alertes de protection budgétaire'],
    capabilities: ['Token Counter', 'PDF Quotes', 'Budget Shield', 'Cost Analytics'],
    icon: PieChart,
    accentColor: 'text-green-400 border-green-500/40 bg-green-500/10',
    bgGradient: 'from-green-500/15 via-emerald-500/5 to-transparent',
    badge: 'Finance & Coûts',
    actionType: 'tab',
    target: 'budget',
    tags: ['budget', 'couts', 'devis', 'factures', 'finance', 'tokens', 'pdf'],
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
