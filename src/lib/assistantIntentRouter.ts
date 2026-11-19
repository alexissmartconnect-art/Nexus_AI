/**
 * NEXUS AI ASSISTANT INTENT ROUTER & PLATFORM GUIDE ENGINE
 * 
 * Intercepts voice and text commands from the Orb, acts as the Master Guide and Conductor
 * of the entire platform ("Guide de l'outil complet").
 * 
 * - If the query is a casual conversation / greeting ("salut", "bonjour", "ça va", "qui es-tu"):
 *   Responds directly in real-time natural speech/chat on the Orb screen without redirecting.
 * 
 * - If the query targets a specialized platform tool (Web Studio, Suno Audio, Creative Studio,
 *   Technical Audit, Video Viral, Manus Browser, Arena, API Vault, Budget, Skills, Notes, etc.):
 *   Enthusiastically confirms with spoken voice ("Entendu, je lance l'Usine Web...") and
 *   immediately dispatches/routes to the dedicated tool with pre-filled execution!
 */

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
  | 'prompts_notes'
  | 'structured_prompt'
  | 'chat_conversation';

export interface AssistantIntentResult {
  targetTool: OrbToolTarget;
  isDispatchable: boolean;
  assistantSpokenPhrase: string;
  displayMessage: string;
  routeTab: string;
  openLivePreview?: boolean;
  autoExecuteInChat?: boolean;
  actionBadge?: string;
}

/**
 * Normalizes text for intent detection (lowercase, accents removed, punctuation cleaned, trimmed)
 */
function normalizePrompt(prompt: string): string {
  return prompt
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove diacritics
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?"'’«»]/g, ' ') // remove punctuation and special characters
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if prompt is purely a casual greeting or direct conversational question (should stay on Orb)
 */
function isCasualGreeting(norm: string): boolean {
  if (!norm) return true;

  // Exact casual expressions
  const casualPhrases = [
    'salut',
    'salut a toi',
    'salut laptek',
    'salut nexus',
    'salut l orb',
    'salut l orbe',
    'bonjour',
    'bonjour a tous',
    'coucou',
    'hello',
    'hi',
    'hey',
    'yo',
    're',
    'bonsoir',
    'ca va',
    'comment ca va',
    'comment tu vas',
    'comment vas tu',
    'qui es tu',
    'qui tu es',
    'presente toi',
    'c est quoi ton nom',
    'tu es qui',
    'tu fais quoi',
    'merci',
    'merci beaucoup',
    'au revoir',
    'a bientot',
    'bonne journee',
    'bonne nuit',
    'aide moi',
    'que sais tu faire',
    'que peux tu faire',
  ];

  if (casualPhrases.includes(norm)) return true;

  // Starts with greeting and does not explicitly request opening or creating a dedicated tool
  const startsWithGreeting = /^(salut|bonjour|coucou|hello|hi|hey|bonsoir|yo)\b/.test(norm);
  const hasExplicitToolCommand = /\b(ouvre|lance|bascule|affiche|cree|generer|genere|compose|audite|scrappe|duel|arène|arene|coffre|facture|budget)\b/.test(norm);

  if (startsWithGreeting && !hasExplicitToolCommand) {
    return true;
  }

  // General conversational / questions without actionable tool commands
  const isGeneralQuestion = /^(qu est ce que|c est quoi|pourquoi|comment|raconte|explique|dis moi|que penses tu|donne moi des idees|qui a|quelle est|quel est)\b/.test(norm);
  if (isGeneralQuestion && !hasExplicitToolCommand) {
    return true;
  }

  return false;
}

/**
 * Analyzes the user's prompt to determine if it should be routed to a specific workspace tool
 */
export function analyzeAssistantIntent(rawPrompt: string): AssistantIntentResult {
  const norm = normalizePrompt(rawPrompt);

  // 0. Casual Conversation Check (Stays on Orb!)
  if (isCasualGreeting(norm)) {
    return {
      targetTool: 'chat_conversation',
      isDispatchable: false,
      assistantSpokenPhrase: '',
      displayMessage: rawPrompt,
      routeTab: 'home',
    };
  }

  // 1. Web Studio / Live Sandbox Creation (Site web, Landing page, Boutique, E-commerce, App React, Dashboard, Vitrine)
  const isWebCreationVerb = /\b(fais|fait|cree|creer|genere|generer|developpe|developper|monte|code|construis|construire|programme|programmer)\b/.test(norm);
  const isWebSubject = /\b(site|web|page|boutique|landing|e-commerce|ecommerce|dashboard|portfolio|vitrine|application|app)\b/.test(norm);
  const isSpecificWebQuery = /\b(site de vente|boutique en ligne|page web|landing page|site vitrine|application web|app react|app web|site pour|boutique pour)\b/.test(norm);

  if ((isWebCreationVerb && isWebSubject) || isSpecificWebQuery) {
    // Extract topic if present (e.g., "vente de kiwi", "vente de pomme", "portfolio photographe")
    let subject = 'votre application web';
    const match = rawPrompt.match(/(?:site (?:de|pour|web)?|boutique (?:de|pour|en ligne)?|page (?:pour|web)?|landing page (?:pour)?|application (?:de|pour)?)\s+([^,.;!?]+)/i);
    if (match && match[1]) {
      subject = match[1].trim();
    }

    return {
      targetTool: 'web_studio_live',
      isDispatchable: true,
      assistantSpokenPhrase: `Entendu, je te fais ça immédiatement ! Je lance l'Usine Web en direct pour concevoir votre ${subject} avec prévisualisation interactive.`,
      displayMessage: `🌐 **Mission Usine Web acceptée** : Création de **${subject}** en direct.\n\nJe bascule immédiatement vers le Web Studio Live Sandbox pour générer le code React/HTML5, Tailwind CSS et JavaScript avec prévisualisation interactive en temps réel.`,
      routeTab: 'orchestrator',
      openLivePreview: true,
      autoExecuteInChat: true,
      actionBadge: '🌐 Usine Web & Live Preview',
    };
  }

  // 2. Suno Audio & Music Studio (Musique, Chanson, Audio, Voix off, Sound effect, Composition)
  const isAudioQuery =
    /\b(musique|chanson|chante|suno|audio|voix off|soundtrack|compose|composition|generateur audio|instrumental|sample|son)\b/.test(norm) &&
    /\b(cree|creer|fais|fait|compose|generer|genere|ecoute|produis|produire|ouvre)\b/.test(norm);

  if (isAudioQuery || /\b(suno ai|studio audio|generer une musique|composer une chanson)\b/.test(norm)) {
    return {
      targetTool: 'suno_audio',
      isDispatchable: true,
      assistantSpokenPhrase: "Je vous ouvre le Studio Audio Suno pour composer et générer votre musique ou bande sonore haute fidélité.",
      displayMessage: `🎵 **Ouverture du Studio Audio & Suno v6**\n\nPrêt pour composer vos morceaux musicaux, générer des voix off et créer des effets sonores personnalisés.`,
      routeTab: 'suno_audio',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🎵 Studio Audio & Musique',
    };
  }

  // 3. Creative Studio / Video Wan 2.2 / Image Generation
  const isVideoQuery =
    /\b(video|visuel|image|storyboard|animation|wan 2\.2|wan|generer une image|creer une video|generer une video|rendu visuel)\b/.test(norm) &&
    /\b(cree|creer|fais|fait|generer|genere|produis|monte|ouvre)\b/.test(norm);

  if (isVideoQuery || /\b(studio video|creative studio|generer video)\b/.test(norm)) {
    return {
      targetTool: 'creative_studio',
      isDispatchable: true,
      assistantSpokenPhrase: "Je bascule vers le Studio Créatif pour générer vos visuels et rendus vidéo Wan 2.2 en haute définition.",
      displayMessage: `🎬 **Accès au Studio Créatif & Vidéo Wan 2.2**\n\nGénération d'images haute résolution, pipelines vidéo temporels et storyboards cinématographiques.`,
      routeTab: 'creative_studio',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🎬 Studio Créatif & Vidéo',
    };
  }

  // 4. Video Viral Analyzer & WanGP Prompts
  const isVideoViralQuery =
    /\b(video virale|tiktok viral|analyse video|shorts|reels|wangp|script viral|hook viral|viralite)\b/.test(norm);

  if (isVideoViralQuery) {
    return {
      targetTool: 'video_viral',
      isDispatchable: true,
      assistantSpokenPhrase: "J'ouvre l'Analyseur Vidéo Viral pour décortiquer les tendances et concevoir vos prompts WanGP.",
      displayMessage: `📈 **Lancement de l'Analyseur Vidéo Viral**\n\nOptimisation des hooks, calcul de rétention et générateur de prompts vidéo WanGP v12.72.`,
      routeTab: 'video_viral',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '📈 Analyseur Vidéo Viral',
    };
  }

  // 4bis. Dossier Renseignement — fiche biométrique & profil analytique d'une personnalité
  const isDossierRenseignementQuery =
    /\b(dossier renseignement|fiche renseignement|dossier d.enquete|portrait biometr|fiche d.investigation|profil psychologique de|dossier confidentiel|renseignement sur)\b/.test(norm);

  if (isDossierRenseignementQuery) {
    return {
      targetTool: 'dossier_renseignement',
      isDispatchable: true,
      assistantSpokenPhrase: "J'ouvre l'unité Dossier Renseignement pour générer la fiche d'investigation biométrique et analytique.",
      displayMessage: `🗄️ **Lancement de l'unité Dossier Renseignement**\n\nFiche biométrique, profil psychologique ancré dans les actes, 4 compétences /100, cloisonnement juridique strict et voix off 50 s — plus portrait IA et clips sociaux.`,
      routeTab: 'dossier_renseignement',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🗄️ Dossier Renseignement',
    };
  }

  // 5. Technical Audit & Code Controller (SecOps, Audit OWASP, Refactoring)
  const isAuditQuery =
    /\b(audite|audit|securite du code|vulnerabilite|owasp|refactorer|analyser le projet|analyse statique|tester le code|controleur de code|qualite du code)\b/.test(norm);

  if (isAuditQuery) {
    return {
      targetTool: 'technical_audit',
      isDispatchable: true,
      assistantSpokenPhrase: "Je lance l'Auditeur Technique et SecOps pour scanner vos fichiers et optimiser votre architecture.",
      displayMessage: `🛡️ **Activation de l'Auditeur Technique & Contrôleur de Code**\n\nInspection de sécurité zero-trust, détection des failles OWASP et plan de refactoring de production.`,
      routeTab: 'technical_audit',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🛡️ Auditeur Technique',
    };
  }

  // 6. Lecteur de page (lecture d'une page web publique)
  const isBrowserQuery =
    /\b(navigue sur|lis la page|lire la page|scrappe|scrape|extrais les donnees|agent navigateur|manus)\b/.test(norm);

  if (isBrowserQuery) {
    return {
      targetTool: 'browser_operator',
      isDispatchable: true,
      assistantSpokenPhrase: "J'ouvre le Lecteur de page pour lire une page web publique.",
      displayMessage: `🌐 **Lecteur de page**\n\nColle l'adresse d'une page web publique : j'en extrais le texte et les liens.`,
      routeTab: 'browser_operator',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🌐 Lecteur de page',
    };
  }

  // 7. Autonomous Agents & Multi-Step Workflows
  const isAgentQuery =
    /\b(agent autonome|workflow|chaine d'agents|automatisation|squad autonome|agents autonomes)\b/.test(norm);

  if (isAgentQuery) {
    return {
      targetTool: 'agent_autonomous',
      isDispatchable: true,
      assistantSpokenPhrase: "Je configure vos Agents Autonomes pour orchestrer votre workflow multi-étapes.",
      displayMessage: `🤖 **Gestionnaire d'Agents Autonomes**\n\nOrchestration de tâches en cascade, planification multi-agents et exécution automatisée.`,
      routeTab: 'agent_autonomous',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🤖 Agents Autonomes',
    };
  }

  // 8. Arena / Benchmark / Multi-Model Duel
  const isArenaQuery =
    /\b(arene|arena|duel|comparer les modeles|compare les modeles|benchmark|qui est meilleur|versus|vs)\b/.test(norm);

  if (isArenaQuery) {
    return {
      targetTool: 'arena',
      isDispatchable: true,
      assistantSpokenPhrase: "C'est parti ! Je vous emmène dans l'Arène pour lancer le duel comparatif des modèles d'IA.",
      displayMessage: `⚔️ **Bascule vers l'Arène Multi-Modèles**\n\nPrêt pour comparer Gemini, Claude, DeepSeek, Mistral et Qwen côte à côte avec métriques de latence et analyse en direct.`,
      routeTab: 'arena',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '⚔️ Arène Multi-Modèles',
    };
  }

  // 9. Token Economy / Budget / Costs
  const isBudgetQuery =
    /\b(budget|consommation|depenses|couts?|combien j'ai consomme|tokens? restants?|facture|economie|statistiques de cout)\b/.test(norm);

  if (isBudgetQuery) {
    return {
      targetTool: 'budget',
      isDispatchable: true,
      assistantSpokenPhrase: "Voici le tableau de bord de votre consommation de tokens et le suivi de vos dépenses.",
      displayMessage: `📊 **Consultation de l'Économie de Tokens**\n\nAffichage en direct de vos dépenses cumulées, de la répartition par modèle et de vos métriques financières.`,
      routeTab: 'budget',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '📊 Économie de Tokens',
    };
  }

  // 10. API Keys Vault / Security & Encryption
  const isVaultQuery =
    /\b(coffre|cles? api|clefs? api|cle gemini|cle openrouter|cle mistral|ajouter une cle|gerer les cles|coffre fort)\b/.test(norm);

  if (isVaultQuery) {
    return {
      targetTool: 'api_vault',
      isDispatchable: true,
      assistantSpokenPhrase: "J'ouvre votre Coffre sécurisé pour gérer et chiffrer vos clés d'API.",
      displayMessage: `🔐 **Accès au Coffre de Clés d'API**\n\nGestion zero-trust de vos fournisseurs d'IA (Google, OpenRouter, Mistral, Anthropic) avec synchronisation Cloud isolée.`,
      routeTab: 'api_vault',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🔐 Coffre de Clés',
    };
  }

  // 11. Skills Academy (Formations & Compétences)
  const isSkillsQuery =
    /\b(competence|competences|skills|academie|formation ia|tutoriel|apprendre les prompts)\b/.test(norm);

  if (isSkillsQuery) {
    return {
      targetTool: 'skills_academy',
      isDispatchable: true,
      assistantSpokenPhrase: "Voici tes méthodes IA.",
      displayMessage: `🎓 **Mes méthodes IA**\n\nCrée tes méthodes et choisis de les appliquer dans le chat.`,
      routeTab: 'skills_academy',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '🎓 Mes méthodes IA',
    };
  }

  // 12. Notes & Prompts Library
  const isNotesQuery =
    /\b(mes notes|mes prompts|bibliotheque de prompts|sauvegarder ce prompt|carnet|ouvrir mes notes)\b/.test(norm);

  if (isNotesQuery) {
    return {
      targetTool: 'prompts_notes',
      isDispatchable: true,
      assistantSpokenPhrase: "J'accède à votre bibliothèque de notes et de prompts enregistrés.",
      displayMessage: `📝 **Bibliothèque de Notes & Prompts**\n\nRetrouvez vos documents, canevas de travail et modèles de prompts sauvegardés.`,
      routeTab: 'prompts_notes',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '📝 Notes & Prompts',
    };
  }

  // 13. Structured Prompt (Few-Shot Studio)
  const isStructuredPromptQuery =
    /\b(prompt structure|few shot|studio prompt|prompt systeme|optimiseur de prompt|ingenierie de prompt)\b/.test(norm);

  if (isStructuredPromptQuery) {
    return {
      targetTool: 'structured_prompt',
      isDispatchable: true,
      assistantSpokenPhrase: "J'ouvre l'Atelier de Prompts Structurés Few-Shot pour calibrer vos instructions et exemples d'entraînement.",
      displayMessage: `📐 **Accès à l'Atelier de Prompts Structurés Few-Shot**\n\nConfiguration des variables contextuelles, injection d'exemples d'apprentissage et calibrage des hyperparamètres.`,
      routeTab: 'structured_prompt',
      openLivePreview: false,
      autoExecuteInChat: false,
      actionBadge: '📐 Prompt Structuré (Few-Shot)',
    };
  }

  // 14. General Code / Scripts / Backend Programming (Non-visual)
  const isCodeScript =
    /\b(ecris(-moi)?|code(-moi)?|developpe(-moi)?|fais(-moi)?)\b/.test(norm) &&
    /\b(script|fonction|algorithme|classe|requete sql|programme|regex|endpoint api|backend)\b/.test(norm);

  if (isCodeScript) {
    return {
      targetTool: 'chat_code',
      isDispatchable: true,
      assistantSpokenPhrase: "C'est noté ! Je prépare le code et je vous ouvre l'espace de développement dans le Chat pour l'exécuter et le modifier.",
      displayMessage: `⚡ **Développement en cours** : Préparation de votre script dans le Chat Orchestrateur multi-IA avec coloration syntaxique et bac à sable.`,
      routeTab: 'orchestrator',
      openLivePreview: false,
      autoExecuteInChat: true,
      actionBadge: '⚡ Chat Orchestrateur',
    };
  }

  // 14. Default: Direct conversational answer on Orb
  return {
    targetTool: 'chat_conversation',
    isDispatchable: false,
    assistantSpokenPhrase: '',
    displayMessage: rawPrompt,
    routeTab: 'home',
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
