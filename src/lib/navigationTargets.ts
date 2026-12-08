/**
 * Destinations de navigation (alias → onglet réellement rendu par App).
 * Source unique pour `handleNavigateTab`, le routeur d'intentions et les tests de redirection.
 */
export const TAB_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  // Immersive Orb Home View
  home: 'home',
  accueil: 'home',
  orb: 'home',
  voice: 'home',

  // Chat Studio & Orchestrator
  ai_atlas: 'ai_atlas',
  atlas: 'ai_atlas',
  chat: 'orchestrator',
  orchestrator: 'orchestrator',

  // Web Factory & Project Auditor
  project_auditor: 'project_auditor',
  web_factory: 'project_auditor',
  web_builder: 'project_auditor',
  web_clone: 'project_auditor',
  clone: 'project_auditor',
  cloner: 'project_auditor',
  code_interpreter: 'project_auditor',
  sandbox: 'project_auditor',

  // Studio Visuel & Images
  creative_studio: 'creative_studio',
  image_studio: 'creative_studio',
  document_studio: 'creative_studio',
  studio_creatif: 'creative_studio',
  holospin: 'holospin',
  holospin_3d: 'holospin',
  'holospin-3d': 'holospin',
  photo_album: 'photo_album',
  album_photo: 'photo_album',
  album_3d: 'photo_album',

  // Audio Suno & LTX
  suno_audio: 'suno_audio',
  audio_studio: 'suno_audio',
  suno: 'suno_audio',
  music_studio: 'suno_audio',
  ltx: 'suno_audio',

  // Agent Smith Autonome
  agent_autonomous: 'agent_autonomous',
  autonomous_agent: 'agent_autonomous',
  agent: 'agent_autonomous',

  // Navigateur Autonome (Manus)
  browser_operator: 'browser_operator',
  manus: 'browser_operator',
  web_operator: 'browser_operator',

  // Analyseur Vidéo Viral
  video_viral: 'video_viral',
  viral_analyzer: 'video_viral',
  video_studio: 'creative_studio', // « Studio vidéo » = Studio Créatif (Omni/Agnes), pas l'analyseur viral

  // Dossier Renseignement
  dossier_renseignement: 'dossier_renseignement',
  dossier: 'dossier_renseignement',
  renseignement: 'dossier_renseignement',

  // Wild Card 3D
  wildcard: 'wildcard',
  wild_card: 'wildcard',
  wildcard3d: 'wildcard',

  // Prompt Structuré Few-Shot
  structured_prompt: 'structured_prompt',
  prompt_studio: 'structured_prompt',
  few_shot: 'structured_prompt',

  // Boîte à skills (consignes réutilisables du compte)
  skills_box: 'skills_box',
  skills: 'skills_box',
  skill: 'skills_box',
  boite_skills: 'skills_box',
  boite_a_skills: 'skills_box',

  // Académie des Compétences & Audit
  skills_academy: 'skills_academy',
  academy: 'skills_academy',
  technical_audit: 'technical_audit',
  audit: 'technical_audit',

  // Arène Multi-IA
  arena: 'arena',
  team: 'arena',
  arene: 'arena',

  // Coffre API
  keys: 'api_vault',
  vault: 'api_vault',
  api_vault: 'api_vault',

  // Connecteurs (GitHub, MCP)
  connecteurs: 'connecteurs',
  connectors: 'connecteurs',
  mcp: 'connecteurs',

  // Budget & Tokens
  budget: 'budget',
  tokens: 'budget',
  token: 'budget',
  analytics: 'budget',

  // Bibliothèque de Prompts & Notes
  prompts: 'prompts_notes',
  notes: 'prompts_notes',
  prompts_notes: 'prompts_notes',
  });

/** Destinations spéciales traitées par App avant les alias (sous-onglets et fenêtres). */
export const SPECIAL_DESTINATIONS = Object.freeze([
  'notes', 'prompts', 'live', 'preview', 'app_builder', 'createur_appli',
  'transcriber', 'transcribe_audio', 'audio_transcriber', 'orb_voice', 'live_orb', 'jarvis', 'voice_orb',
  'tools_hub', 'tools', 'hub', 'settings', 'profile', 'compte', 'memory', 'changelog', 'cloud_diagnostic', 'diagnostic',
  'usage_guide', 'guide', 'help', 'command_palette', 'palette', 'auth', 'login', 'cgu', 'privacy', 'security', 'mentions',
  'admin_subscriptions', 'admin', 'knowledge', 'enterprise', 'laptek',
] as const);
