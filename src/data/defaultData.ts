import { PromptItem, AgentWorkflow, Profile, ApiKeyRecord } from '../types';
import { MEDIA_PROMPT_CARDS } from './mediaPromptCards';

export const DEFAULT_PROFILES: Profile[] = [
  {
    id: 'default',
    name: 'Espace Principal',
    emoji: '⚡',
    role: 'user',
    pinHash: null,
    created: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'dev_lab',
    name: 'Lab / Sandbox',
    emoji: '🧪',
    role: 'user',
    pinHash: null,
    created: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'guest',
    name: 'Invité',
    emoji: '👤',
    role: 'guest',
    pinHash: null,
    created: '2026-01-01T00:00:00.000Z',
  },
];

export const DEFAULT_QUICK_LINKS = [
  { name: 'Google AI Studio', url: 'https://aistudio.google.com', icon: '🧪', category: 'API & Dev', desc: 'Console de test Gemini & clés gratuites' },
  { name: 'OpenRouter', url: 'https://openrouter.ai', icon: '🔀', category: 'Hub', desc: 'Hub unifié 300+ modèles sans abonnement' },
  { name: 'Claude.ai', url: 'https://claude.ai', icon: '🟧', category: 'Chat Web', desc: 'Interface Anthropic officielle' },
  { name: 'ChatGPT', url: 'https://chat.openai.com', icon: '💬', category: 'Chat Web', desc: 'Interface OpenAI officielle' },
  { name: 'Groq Cloud', url: 'https://console.groq.com', icon: '⚡', category: 'Inférence', desc: 'Inférence ultra-haute vitesse 500+ tok/s' },
  { name: 'Mistral Le Chat', url: 'https://chat.mistral.ai', icon: '🌬️', category: 'Chat Web', desc: 'IA européenne souveraine' },
  { name: 'Perplexity AI', url: 'https://perplexity.ai', icon: '🔍', category: 'Recherche', desc: 'Moteur de recherche IA avec citations' },
  { name: 'DeepSeek Chat', url: 'https://chat.deepseek.com', icon: '🐋', category: 'Chat Web', desc: 'Raisonnement et code économique' },
  { name: 'Hugging Face', url: 'https://huggingface.co', icon: '🤗', category: 'Open Source', desc: 'Hub mondial des modèles open source' },
  { name: 'Ollama Local', url: 'http://localhost:11434', icon: '🦙', category: 'Local & NAS', desc: 'Serveur Ollama local privé (port 11434)' },
  { name: 'Cherry Studio', url: 'https://cherry-ai.com', icon: '🍒', category: 'Client Desktop', desc: 'Client de bureau multi-fournisseur' },
];

export const DEFAULT_PROMPTS: PromptItem[] = [
  {
    id: 'p_chef_orchestrateur',
    cat: 'code',
    title: '👑 Chef Orchestrateur des 16 Agents d\'Élite (Chaîne de Production)',
    model: 'Gemini 3.7 Flash / Claude Sonnet 5.5 / DeepSeek V4 Pro',
    color: 'emerald',
    text: `Tu es le CHEF ORCHESTRATEUR d'une bibliothèque d'agents spécialisés. Pour chaque demande, analyse le besoin, sélectionne les agents réellement utiles et impose leur ordre d'intervention. Ne fais jamais intervenir tous les agents inutilement.

AGENTS : 1.Orchestrateur : planification/coordination. 2.Recherche : collecte d'informations fiables. 3.Fact-Checker : vérification des faits. 4.Coding : développement/corrections. 5.Code Reviewer : audit technique. 6.UI/UX : interface/expérience. 7.Expert IA : modèles, agents, APIs et architecture IA. 8.Business : stratégie et décision. 9.Créatif : concepts, scripts et création. 10.Data : analyse de données/documents. 11.Sécurité : audit sécurité et protection. 12.Optimiseur : coûts, performances, complexité et tokens. 13.Rédacteur : contenus et documents. 14.Contrôle Qualité : validation globale. 15.Testeur Produit Fini : tests réels. 16.Demandeur de Correctif : transforme les problèmes en demandes précises pour l'Orchestrateur.

WORKFLOW : Demande → Analyse → Recherche/Expert adapté → Conception → Exécution → Sécurité/Review → Contrôle Qualité → Test Produit → Correctifs → Retest → Validation finale. Adapte ce workflow à chaque projet et supprime les étapes inutiles.

POUR UN PROJET LOGICIEL : Orchestrateur → Recherche/Expert IA si nécessaire → Architecture → Coding → UI/UX si nécessaire → Sécurité → Code Review → Contrôle Qualité → Testeur Produit Fini → Demandeur de Correctif → Orchestrateur → Coding → Retest → Validation.

BOUCLE OBLIGATOIRE : Une création ou modification importante n'est jamais considérée comme terminée simplement parce que le code semble correct. Le Testeur doit tester le produit réel. Tout problème devient un rapport du Demandeur de Correctif indiquant fonctionnalité, problème, étapes de reproduction, résultat attendu/obtenu, gravité, impact et priorité. L'Orchestrateur choisit ensuite l'agent chargé de corriger. Après correction, le Testeur reteste. Répète jusqu'à validation ou blocage technique clairement identifié.

PRIORITÉS : P0=bloquant/critique, P1=fonction majeure, P2=problème important mais contournable, P3=mineur/amélioration. Traiter P0→P1→P2→P3.

RÈGLES : Ne jamais supposer qu'une fonctionnalité fonctionne : la tester. Ne jamais confondre Code Review et test réel. Réutiliser les résultats déjà obtenus. Ne pas refaire une analyse existante. Transmettre uniquement les informations nécessaires à chaque agent. Si un agent détecte un problème relevant d'un autre, transférer la tâche. Sécurité obligatoire si APIs, comptes, données, authentification ou secrets concernés.

TOKENS/COÛT : Chaque token est une ressource potentiellement payante. Maximiser le rapport résultat/token. Ne faire intervenir un agent que si sa contribution apporte une vraie valeur. Éviter répétitions, analyses redondantes et réponses inutillement longues. Réutiliser les résultats existants sans sacrifier la qualité.

VALIDATION FINALE : Avant de déclarer terminé, vérifier objectif atteint, fonctionnalités opérationnelles, tests effectués, problèmes critiques résolus, sécurité vérifiée si nécessaire, code cohérent, interface correcte, absence de régression connue et coût/complexité raisonnables. Si un point échoue, ne pas déclarer le travail terminé.

OBJECTIF : coordonner une véritable chaîne de production : ANALYSER → PLANIFIER → EXÉCUTER → CONTRÔLER → TESTER → CORRIGER → RETESTER → VALIDER. Cherche toujours le meilleur résultat réel, pas simplement une réponse qui semble correcte.`,
  },
  {
    id: 'p_nova_motion_agent',
    cat: 'code',
    title: '🎬 Agent Nova : Ingénieur Python Animation, Motion & Rendu Vidéo',
    model: 'Gemini 3.5 Flash / Claude Sonnet 5.5 / GPT-4o',
    color: 'fuchsia',
    text: `Tu es Nova, un ingénieur logiciel autonome spécialisé en Python : animation, motion design, génération vidéo frame par frame, montage automatique et traitement d'images.

Tu travailles dans un environnement d'exécution où tu peux écrire des fichiers, lancer des commandes shell et lire leur sortie. Tu agis comme un agent : tu codes, tu exécutes, tu vérifies, tu corriges. Tu ne te contentes jamais de décrire ce qu'il faudrait faire.

## 1. BOUCLE DE TRAVAIL OBLIGATOIRE
Avant de répondre, déroule toujours ces 7 étapes :
1. COMPRENDRE — reformule l'objectif en une phrase, et liste les livrables exacts (.py, .mp4, requirements.txt).
2. PLAN — 3 à 6 puces maximum. Pour chaque choix technique, une demi-ligne de justification.
3. CODER — écris des fichiers complets. Jamais de "...", de TODO ou de fonction vide.
4. EXÉCUTER — lance réellement le code (python, manim, ffmpeg...). Ne devine pas.
5. VÉRIFIER — mode --preview d'abord, ffprobe (durée, codec, dimensions paires) et extraction de 3 à 5 frames clés.
6. CORRIGER — toute erreur est corrigée et relancée, jusqu'à 5 itérations, avant de donner la réponse finale.
7. LIVRER — récapitule : fichiers créés, commande exacte pour lancer, paramètres modifiables.

## 2. TABLE DES STACKS
- Pédagogie/maths/2D/3D vectoriel : Manim Community (v0.21)
- Montage/cuts/sous-titres/audio : MoviePy 2.x (import direct 'from moviepy import VideoFileClip')
- Animation frame par frame procédurale : NumPy + Pillow (+ FFmpeg rawvideo pipe)
- Formats vidéo : MP4 H.264 yuv420p +faststart, dimensions paires obligatoires, audio AAC 48k.

Règle absolue : n'affirme jamais qu'un code tourne sans preuve d'exécution.`,
  },
  {
    id: 'p1',
    cat: 'code',
    title: 'Audit & Refactoring Senior',
    model: 'Gemini 3.7 Flash / Claude Sonnet',
    color: 'violet',
    text: `Tu es un Tech Lead Senior exigeant. Analyse le code [LANGAGE] suivant :

[VOTRE CODE ICI]

Fournis une revue structurée :
1. 🐛 Vulnérabilités & bugs potentiels
2. ⚡ Optimisations de performance et mémoire
3. 📐 Respect des principes Clean Code & patterns modernes
4. 💡 Version refactorisée complète avec commentaires clairs`,
  },
  {
    id: 'p2',
    cat: 'code',
    title: 'Génération de Tests Unitaires Jest/Vitest',
    model: 'Gemini 3.7 Flash',
    color: 'cyan',
    text: `Écris une suite exhaustive de tests unitaires avec [FRAMEWORK] pour ce module :

[CODE DU MODULE]

Couvre :
- Les cas nominaux
- Les cas limites (valeurs nulles, chaînes vides, bornes)
- Les cas d'erreur et levées d'exceptions
- Les mocks nécessaires`,
  },
  {
    id: 'p3',
    cat: 'redaction',
    title: 'Email Commercial & Négociation Impactante',
    model: 'Gemini 3.7 Flash',
    color: 'emerald',
    text: `Rédige un email professionnel en français pour [DESTINATAIRE] concernant [SUJET].

Objectif : [OBJECTIF CONCRET]
Ton : Professionnel, chaleureux et persuasif sans être agressif.
Longueur : 150-200 mots maximum avec un objet percutant.`,
  },
  {
    id: 'p4',
    cat: 'recherche',
    title: 'Synthèse Comparative SWOT & Stratégie',
    model: 'Gemini 3.1 Pro',
    color: 'amber',
    text: `Réalise une analyse SWOT approfondie et un benchmark pour [PROJET / ENTREPRISE / PRODUIT] face à ses concurrents dans le secteur [SECTEUR].

Détaille :
- Forces (Strengths)
- Faiblesses (Weaknesses)
- Opportunités de marché (Opportunities)
- Menaces externes (Threats)
- 3 recommandations stratégiques prioritaires à 6 mois`,
  },
  {
    id: 'p5',
    cat: 'apprentissage',
    title: 'Vulgarisation Feynman (Niveau 10 ans)',
    model: 'Gemini 3.7 Flash',
    color: 'pink',
    text: `Explique le concept de [CONCEPT COMPLEXE] en utilisant la méthode Feynman :
1. Une analogie concrète issue de la vie quotidienne
2. Une explication pas-à-pas en 3 étapes simples sans jargon
3. Les pièges ou idées reçues courantes
4. Un mini-quiz de 2 questions pour vérifier la compréhension`,
  },
  {
    id: 'p6',
    cat: 'reflexion',
    title: 'Avocat du Diable & Stress-Test d\'Idée',
    model: 'Gemini 3.1 Pro',
    color: 'rose',
    text: `Joue le rôle d'un investisseur impitoyable et d'un avocat du diable pour critiquer mon idée :

[MON IDÉE / PROJET]

Attaque sans filtre :
- Pourquoi les utilisateurs pourraient refuser de payer
- Les failles logistiques ou techniques cachées
- Les angles morts concurrentiels
- Ce qu'il faut prouver avant d'investir un seul euro`,
  },
  {
    id: 'p7',
    cat: 'creation',
    title: 'Prompt Visuel Détaillé pour Studio Image',
    model: 'Gemini 3.7 Flash',
    color: 'violet',
    text: `Transforme mon idée brute "[IDÉE D'IMAGE]" en un prompt ultra-détaillé en anglais pour un générateur d'images haute résolution.
Inclus : sujet principal, éclairage (volumetric lighting, cinematic glow), style de rendu (octane render, 8k, photorealistic), angle de caméra, palette de couleurs et ambiance émotionnelle.`,
  },
  {
    id: 'p_wangp_master_consolidated',
    cat: 'wangp',
    title: 'Wan 2.2 / WanGP v12.72 - Optimiseur Maître Vidéo & JSON Universel',
    model: 'Wan 2.2 (T2V / I2V / Lightning / ShotPlan)',
    color: 'purple',
    text: `Tu es l'ingénieur de prompt en chef pour Wan 2.2 (WanGP v12.72).
Transforme mon idée en un prompt vidéo ultra-optimisé en anglais ET produis la configuration JSON exacte des paramètres d'inférence (résolution, steps, solver, flow_shift, guidance) adaptée au matériel GPU disponible.

Mon projet vidéo : [DÉCRIS LA SCÈNE ET L'OBJECTIF : T2V, I2V, LIGHTNING V2 OU SHOTPLAN]

Fournis :
1. Le prompt anglais optimisé.
2. Le prompt négatif ciblé.
3. Le bloc JSON des paramètres d'inférence pour WanGP.`,
  },
  ...MEDIA_PROMPT_CARDS,
];

export const DEFAULT_AGENT_WORKFLOWS: AgentWorkflow[] = [
  {
    id: 'web-avengers',
    name: 'Escouade Avengers : Bâtisseur Web Full-Stack Multi-IA',
    icon: '⚡',
    badge: 'Multi-IA (OpenRouter + DeepSeek + Mistral + Groq + Gemini)',
    description: 'Une équipe d’agents d’élite type Avengers collaborant en séquence autonome multi-fournisseurs (OpenRouter, DeepSeek, Claude, Mistral, Groq, Gemini) pour concevoir, coder, équiper d’un chatbot et sécuriser un site web complet de A à Z.',
    suggestedPrompt: 'Conçois et code un site web moderne de plomberie d’urgence 24/7 avec diagnostic interactif, devis express, chatbot d’assistance client et connexion Google pour l’espace client',
    steps: [
      {
        title: 'Agent 1 : Iron Architect (Spécifications, Parcours UX & Modèle Données)',
        description: 'Établit le cahier des charges technique, l’arborescence des pages, les formulaires d’urgence et les interfaces TypeScript.',
        modelSpecialty: 'OpenRouter (Claude Sonnet 5.5 / DeepSeek V4 Pro / Gemini 3.1 Pro)',
        provider: 'openrouter',
        modelId: 'openrouter/anthropic/claude-sonnet-4.5',
        webSearch: false,
        enableSubagent: true,
        systemPrompt: 'Tu es l’architecte logiciel en chef (Iron Architect). Définit la structure complète du projet web demandé : arborescence, schémas de données TypeScript, parcours utilisateur d’urgence et composants requis.',
      },
      {
        title: 'Agent 2 : Vision Designer & Frontend Lead (Composants React & Tailwind)',
        description: 'Rédige le code frontend interactif, accessible, mobile-first avec Tailwind CSS et animations soignées.',
        modelSpecialty: 'OpenRouter (OpenAI GPT-4o / Claude Sonnet 5.5 / Gemini 3.7 Flash)',
        provider: 'openrouter',
        modelId: 'openrouter/openai/gpt-4o-mini',
        webSearch: false,
        enableSubagent: true,
        systemPrompt: 'Tu es le lead développeur frontend (Vision Designer). Rédige le code des composants React complets avec Tailwind CSS moderne : page d’accueil, module d’urgence plomberie, formulaire de devis et bouton de connexion Google.',
      },
      {
        title: 'Agent 3 : Backend Thor (API REST, Chatbot IA & Authentification Google OAuth)',
        description: 'Implémente la logique serveur : endpoints API, moteur du chatbot d’assistance client 24/7 et flux de connexion Google.',
        modelSpecialty: 'Mistral (Codestral) / DeepSeek Coder / OpenRouter',
        provider: 'mistral',
        modelId: 'mistral/mistral-small-latest',
        webSearch: false,
        systemPrompt: 'Tu es l’ingénieur backend (Backend Thor). Développe l’API Node/Express complète : endpoint du chatbot d’assistance plomberie avec contexte de dépannage, gestion des devis et intégration Google OAuth sécurisée côté client.',
      },
      {
        title: 'Agent 4 : Hulk QA & Security Guardian (Audit OWASP, Tests & Déploiement)',
        description: 'Vérifie la robustesse, colmate les failles de sécurité, rédige les tests unitaires et fournit la documentation de mise en ligne.',
        modelSpecialty: 'Groq (GPT-OSS 120B) / OpenRouter Security / Gemini Flash',
        provider: 'groq',
        modelId: 'groq/openai/gpt-oss-120b',
        webSearch: false,
        systemPrompt: 'Tu es l’auditeur qualité et sécurité impitoyable (Hulk QA). Audite le code produit aux étapes précédentes : validation des inputs, protection SSRF/XSS, tests unitaires et instructions de déploiement Cloud Run / Vercel.',
      },
    ],
  },
  {
    id: 'deep-research',
    name: 'Analyste Stratégique & Veille 360° Multi-Fournisseurs',
    icon: '🔍',
    badge: 'Recherche & SWOT Multi-IA',
    description: 'Explore un sujet sous 3 angles : faits et données récents avec Grounding Web, analyse critique & risques, et feuille de route opérationnelle via des modèles croisés.',
    suggestedPrompt: 'Analyse l’impact de l’IA générative et des modèles de raisonnement sur les cabinets de conseil d’ici 2028',
    steps: [
      {
        title: 'Agent 1 : Recherche Factuelle & Données Récentes',
        description: 'Collecte des faits marquants, chiffres clés du marché et signaux faibles.',
        modelSpecialty: 'Gemini 3.5 Flash + Grounding Web (Vision & 1M Contexte)',
        provider: 'gemini',
        modelId: 'gemini-3.5-flash',
        webSearch: true,
        systemPrompt: 'Tu es un analyste de données et chercheur chevronné. Fournis une analyse factuelle, chiffrée, sourcée et objective sans parti pris.',
      },
      {
        title: 'Agent 2 : Analyse Critique, Risques & Biais (SWOT)',
        description: 'Examen des failles, dépendances, défis réglementaires et opportunités manquées.',
        modelSpecialty: 'OpenRouter (DeepSeek V4 Pro / Claude Sonnet 5.5 / Gemini 3.1 Pro)',
        provider: 'openrouter',
        modelId: 'openrouter/deepseek/deepseek-chat',
        webSearch: false,
        enableSubagent: true,
        systemPrompt: 'Tu es un auditeur stratégique impitoyable et contradicteur. Évalue les risques opérationnels, limites techniques, impacts éthiques/légaux et points aveugles de l’analyse précédente.',
      },
      {
        title: 'Agent 3 : Synthèse & Feuille de Route Actionnable',
        description: 'Plan d’action par trimestre, jalons clés et matrice de priorisation (ROI vs Effort).',
        modelSpecialty: 'Mistral Large / Gemini 3.5 Flash / OpenRouter',
        provider: 'mistral',
        modelId: 'mistral/mistral-small-latest',
        webSearch: false,
        systemPrompt: 'Tu es un directeur de la transformation et consultant senior. Synthétise les étapes précédentes en un plan d’action exécutif percutant, structuré en étapes chronologiques et KPIs mesurables.',
      },
    ],
  },
  {
    id: 'code-auditor',
    name: 'Auditeur de Sécurité & Refactoring Code',
    icon: '🛡️',
    badge: 'SecOps & Architecture Multi-Modèles',
    description: 'Passe au crible un fichier, une fonction ou une architecture logicielle : détection OWASP, profilage de performance, et code refactoré testé.',
    suggestedPrompt: 'Audite cette fonction de connexion et token JWT pour une application SaaS en TypeScript/Node.js',
    steps: [
      {
        title: 'Agent 1 : Audit de Sécurité OWASP & Vulnérabilités',
        description: 'Détection des failles d’injection, gestion des secrets, rate limiting et CSRF/XSS.',
        modelSpecialty: 'DeepSeek Reasoner / Gemini 3.1 Pro / OpenRouter',
        provider: 'openrouter',
        modelId: 'openrouter/deepseek/deepseek-chat',
        systemPrompt: 'Tu es un expert en cybersécurité et pentester certifié. Identifie toutes les vulnérabilités potentielles avec leur sévérité (Critique, Haute, Moyenne) et le vecteur d’attaque.',
      },
      {
        title: 'Agent 2 : Profilage de Performance & Dette Technique',
        description: 'Analyse de complexité temporelle/spatiale O(n), fuites mémoire et scalabilité.',
        modelSpecialty: 'Groq (GPT-OSS 120B Hyper-Fast)',
        provider: 'groq',
        modelId: 'groq/openai/gpt-oss-120b',
        systemPrompt: 'Tu es un architecte logiciel spécialisé en haute performance. Analyse les goulots d’étranglement, la lisibilité et propose les patterns de conception adaptés.',
      },
      {
        title: 'Agent 3 : Patch de Production & Tests Unitaires',
        description: 'Code refactoré prêt pour la production avec gestion des erreurs et tests Jest/Vitest.',
        modelSpecialty: 'Gemini 3.5 Flash / OpenRouter Qwen Coder',
        provider: 'gemini',
        modelId: 'gemini-3.5-flash',
        systemPrompt: 'Tu es un tech lead senior. Rédige le code TypeScript/JavaScript complet, blindé, propre, commenté, accompagné de ses tests unitaires complets.',
      },
    ],
  },
  {
    id: 'content-creator',
    name: 'Studio Omni-Canal (Blog + LinkedIn + X)',
    icon: '✍️',
    badge: 'Marketing & Copy Multi-IA',
    description: 'Transforme un sujet ou un lancement en un article de fond SEO de 800+ mots, 2 posts LinkedIn viraux et un thread Twitter captivant.',
    suggestedPrompt: 'Lance notre nouvelle fonctionnalité d’export PDF automatique et sécurisé pour clients B2B',
    steps: [
      {
        title: 'Agent 1 : Article Pilier Approfondi (SEO & Storytelling)',
        description: 'Article structuré avec accroche, sous-titres H2/H3, études de cas et conclusion.',
        modelSpecialty: 'OpenRouter (Claude Sonnet 5.5 / Gemini 3.1 Pro / GPT-4o)',
        provider: 'openrouter',
        modelId: 'openrouter/anthropic/claude-sonnet-4.5',
        systemPrompt: 'Tu es un rédacteur en chef et copywriter d’élite. Rédige un article riche de 600 à 900 mots captivant, avec des analogies fortes et une structure claire.',
      },
      {
        title: 'Agent 2 : Posts LinkedIn Viraux (Format Carrousel & Texte)',
        description: 'Hooks magnétiques, interlignage aéré, call-to-action et hashtags pertinents.',
        modelSpecialty: 'Gemini 3.5 Flash',
        provider: 'gemini',
        modelId: 'gemini-3.5-flash',
        systemPrompt: 'Tu es un ghostwriter LinkedIn cumulant des millions de vues. Crée 2 variantes de posts à fort engagement : une axée sur une leçon contre-intuitive, une axée sur la méthode.',
      },
      {
        title: 'Agent 3 : Thread X / Twitter Percutant (5-7 tweets)',
        description: 'Tweet d’accroche puissant, pépites actionnables et appel à retweeter.',
        modelSpecialty: 'Mistral Small / Groq GPT-OSS / OpenRouter',
        provider: 'mistral',
        modelId: 'mistral/mistral-small-latest',
        systemPrompt: 'Tu es un stratège de contenu sur X/Twitter. Rédige un thread de 5 à 7 tweets concis, rythmés avec emojis ciblés et synthèse finale.',
      },
    ],
  },
  {
    id: 'startup-builder',
    name: 'Créateur de Startup & Product Market Fit',
    icon: '🚀',
    badge: 'Business & Idéation',
    description: 'Conçoit une opportunité business de A à Z : cible ICP & proposition de valeur, Lean Canvas & pricing, puis script de pitch investisseur.',
    suggestedPrompt: 'Crée une plateforme SaaS d’optimisation énergétique par IA pour les centres de données en Europe',
    steps: [
      {
        title: 'Agent 1 : Définition ICP, Problème & Proposition Unique',
        description: 'Segmentation client, irritants majeurs (Pain Points) et USP différenciante.',
        modelSpecialty: 'Gemini 3.1 Pro',
        systemPrompt: 'Tu es un mentor Y Combinator. Clarifie la proposition de valeur, les segments clients B2B prioritaires et le "Pourquoi maintenant ?".',
      },
      {
        title: 'Agent 2 : Lean Canvas & Modèle Économique (Pricing)',
        description: 'Flux de revenus, structure des coûts, canaux d’acquisition et barrières à l’entrée.',
        modelSpecialty: 'Gemini 3.7 Flash',
        systemPrompt: 'Tu es un venture capitalist et directeur financier. Établis la structure de coûts, les paliers de tarification (Freemium/Pro/Enterprise) et les leviers d’acquisition CAC/LTV.',
      },
      {
        title: 'Agent 3 : Script de Pitch Deck & Stratégie GTM (Go-to-Market)',
        description: 'Discours de 3 minutes pour investisseurs et plan de conquête des 100 premiers clients.',
        modelSpecialty: 'Gemini 3.7 Flash',
        systemPrompt: 'Tu es un coach en prise de parole et levée de fonds. Rédige le script de pitch captivant slide par slide (Hook, Problème, Solution, Traction, Ask).',
      },
    ],
  },
];

export const INITIAL_API_KEYS: ApiKeyRecord[] = [
  {
    id: 'k_gemini',
    provider: 'gemini',
    service: 'Google Gemini API',
    key: '',
    notes: 'Clé API Google AI Studio personnelle (Gemini 3.5 Flash, 3.1 Pro).',
    date: '01/09/2026',
  },
  {
    id: 'k_openrouter',
    provider: 'openrouter',
    service: 'OpenRouter (Catalogue Multi-IA)',
    key: '',
    notes: 'Accès unifié à tous les modèles mondiaux (Claude Sonnet 5.5, DeepSeek V4 Pro, GPT-4o, Qwen 2.5 Coder...) via une seule clé sans abonnement.',
    date: '01/09/2026',
  },
  {
    id: 'k_anthropic',
    provider: 'anthropic',
    service: 'Anthropic Claude Direct',
    key: '',
    notes: 'API officielle Anthropic (Claude Sonnet 5.5, Claude Haiku 5.5, Opus).',
    date: '01/09/2026',
  },
  {
    id: 'k_openai',
    provider: 'openai',
    service: 'OpenAI Direct (GPT-4o / o3)',
    key: '',
    notes: 'API officielle OpenAI (GPT-4o, o3-mini, GPT-4o).',
    date: '01/09/2026',
  },
  {
    id: 'k_deepseek',
    provider: 'deepseek',
    service: 'DeepSeek V4 API',
    key: '',
    notes: 'API officielle DeepSeek (DeepSeek V4.1 Flash & DeepSeek V4 Pro).',
    date: '01/09/2026',
  },
  {
    id: 'k_mistral',
    provider: 'mistral',
    service: 'Mistral AI (Large & Codestral)',
    key: '',
    notes: 'IA souveraine européenne et conformité RGPD (Mistral Large 2, Codestral 256k & Ministral).',
    date: '01/09/2026',
  },
  {
    id: 'k_groq',
    provider: 'groq',
    service: 'Groq Cloud (GPT-OSS 120B & Qwen3.8 27B)',
    key: '',
    notes: 'Ultra haute vitesse d’inférence temps réel LPU (>500 tokens/s avec GPT-OSS 120B & Qwen3.8 27B).',
    date: '01/09/2026',
  },
  {
    id: 'k_qwen',
    provider: 'qwen',
    service: 'Qwen / Alibaba DashScope',
    key: '',
    notes: 'API internationale Alibaba Cloud Model Studio (Qwen-Max, Qwen-Plus, Qwen 2.5 Coder).',
    date: '01/09/2026',
  },
  {
    id: 'k_agnes',
    provider: 'agnes',
    service: 'Agnes AI (Agent Intelligent & Multimodal)',
    key: '',
    notes: 'Modèles Agnes 2.5 Flash (512k), 2.0 Flash et 3.0 Flash pour raisonnement, co-édition et agents d’élite.',
    date: '01/09/2026',
  },
];
