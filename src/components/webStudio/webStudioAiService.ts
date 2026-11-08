import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { ApiKeyRecord } from '../../types';
import { WebProjectFile, PremiumSiteConfig } from './webStudioTypes';
import {
  parseFilesFromAiResponse,
  mergeParsedFilesIntoProject,
  extractAiSummary,
} from './webStudioParser';

export interface AiModificationResult {
  updatedFiles: WebProjectFile[];
  summary: string;
  modifiedFilePaths: string[];
  modelUsed: string;
  tokensUsed?: number;
}

const GLOBAL_STUDIO_STANDARDS = `
STANDARDS DE DESIGN & QUALITÉ HAUT DE GAMME (STYLE CLAUDE SONNET 5.5 / GEMINI 3.8 / GOOGLE AI STUDIO) :
1. TYPOGRAPHIE & COULEURS DE LUXE :
   - Intègre les polices Google Fonts adaptées : Plus Jakarta Sans ou Inter (corps), Playfair Display ou Syne ou Outfit (titres).
   - Utilise Tailwind CSS (CDN https://cdn.tailwindcss.com) avec une palette raffinée (fonds sombres profonds #07090e / #0d111c, accents ambrés, violets ou cyan, bordures subtiles border-white/10, effets glassmorphism backdrop-blur-md).
   - Mode clair/sombre soigné avec contraste WCAG AA irréprochable.

2. MODULES FONCTIONNELS HAUTE TECHNOLOGIE (100% OPÉRATIONNELS EN JAVASCRIPT) :
   - 💳 MODULE PAIEMENT & CHECKOUT (Style Stripe) :
     * Modale ou tiroir de paiement sécurisé avec détection automatique du type de carte (Visa, Mastercard, Amex).
     * Formatage automatique du numéro de carte (espaces tous les 4 chiffres), date d'expiration (MM/AA) et CVC.
     * Récapitulatif dynamique du montant (switch mensuel/annuel ou total panier), code promo interactif (ex: 'STUDIO2026' donnant -20%), et modale de reçu de paiement instantané avec numéro de transaction.
   - 📅 MODULE AGENDA & PRISE DE RENDEZ-VOUS :
     * Calendrier interactif avec sélection de date, créneaux horaires matin/après-midi disponibles, choix de prestation (30 min / 1h) et formulaire de coordonnées.
     * Confirmation immédiate avec génération de fichier de calendrier iCalendar (.ics) téléchargeable au clic.
   - ✉️ MODULE CONTACT & ENVOI MAIL :
     * Formulaire avec validation en temps réel (regex email, téléphone, longueur du message).
     * Animation de chargement au clic, notification toast flottante élégante et intégration prête pour Web3Forms / Formspree / EmailJS.
   - 🤖 MODULE ASSISTANT IA / LIVE CHAT FLOTTANT :
     * Widget de chat rétractable en bas à droite avec bulle animée, réponses automatiques intelligentes aux questions fréquentes, simulateur de frappe et recherche dans le contenu du site.
   - 🛍️ MODULE E-COMMERCE & PANIER SLIDE-OVER :
     * Tiroir latéral (slide-over cart) avec badge de compteur dans le header, boutons +/- de quantité, calcul dynamique des frais de port et bouton vers le checkout Stripe.
   - 🌐 MODULE MULTILINGUE & DEVISES :
     * Sélecteur FR / EN qui traduit instantanément les textes de la page via un dictionnaire JavaScript fluide.
   - 🔒 MODULE RGPD & BANNIÈRE COOKIES :
     * Bannière de consentement avec modale de personnalisation des préférences (Nécessaires, Analytiques, Marketing).

3. VISUELS & CONTENU ÉDITORIAL RÉALISTE :
   - Conçois des illustrations vectorielles SVG immersives, des dégradés CSS riches et des icônes Lucide précises (zéro dépendance à des URLs mock tierces statiques non vérifiées).
   - Rédige des textes riches, percutants, professionnels et vendeurs en français impeccable (JAMAIS de "Lorem Ipsum" ou de texte tronqué).
4. ARCHITECTURE & STANDARDS HOSTINGER NEXT.JS 16 + PHP 8 (RÉFÉRENCE ÉPROUVÉE 2026) :
   - Déploiement : Hébergement mutualisé Hostinger (Apache/LiteSpeed), AUCUN Node.js en production.
   - Next.js 16 en export statique (output: "export", trailingSlash: true, images.unoptimized: true) + endpoints PHP 8.
   - Script scripts/assemble.mjs : fusionne out/ + server-static/ + php/ -> dist/ prêt pour public_html. Vérifie les fichiers critiques et REFUSE de livrer si config.local.php s'y trouve. Ne jamais nommer un dossier static/ à la racine (Next le recopie en doublon).
   - Front-end : Next.js 16 (App Router), React 19, TypeScript 6 strict, Tailwind CSS 4 (@tailwindcss/postcss, @theme, @utility, @custom-variant), Motion 14 (motion/react), Lenis 1.3 (défilement inertiel desktop), Lucide React, polices auto-hébergées via next/font/local (woff2 variables, zéro Google Fonts externe).
   - Architecture du code : src/lib/content.ts = source unique de tout le contenu éditorial (typé) ; SEO/JSON-LD dérivés de ce fichier. Composants sections/*, ui/*, motion/*. Composants lourds lazy (next/dynamic, ssr:false). Communication CustomEvent ('openChat()') sans contexte global.
   - Responsive d'office : .grid > * { min-width: 0 }, jamais hidden + inline-flex sur le même élément, variante @custom-variant float (@media (min-width:640px) and (min-height:600px)), bouton flottant masqué si hero visible, cibles tactiles >= 24px, Playwright 11 formats.
   - Back-end PHP : api/bootstrap.php (garde d'origine Origin/Referer, flock rate-limiting par visiteur/IP/global, nettoyage), contact.php (mail() Hostinger avec SPF, Reply-To, honeypot + délai minimal, repli mailto:), chat-health.php + health.html, cast (string)$k sur array_keys.
   - Assistant IA OpenRouter : proxy PHP, streaming SSE (X-Accel-Buffering: no, amorce anti-buffer), catalogue auto-free gratuit prompt=0 & completion=0 sans paramètre reasoning trié par contexte cache 6h, suppression <think>, détection monologue (~220 car), reasoning: {exclude: true}, RAG léger astuces JSON, ticket JSON, consentement AI Act art. 50.
   - Serveur .htaccess : ErrorDocument 404 /404.html, 301, www -> racine, HTTPS forcé, headers nosniff/X-Frame-Options/CSP/HSTS, cache _next/ immuable 1 an, blocage dotfiles et *.md/.log/.bak/.sql.
   - SEO / GEO / légal : Metadata Next, OG 1200x630, JSON-LD @graph, sitemap.xml, robots.txt, llms.txt, ai.txt, humans.txt, security.txt, mentions LCEN, politique RGPD sans cookie traceur.
   - Process de livraison : npm run deploy:build = typecheck + lint + build + assemblage. Deux livrables : zip déploiement (dist/) + zip sources.

5. ZÉRO TRONCATURE :
   - Fournis TOUJOURS le code 100% complet et exécutable de chaque fichier.
`;

/**
 * Modifies an existing web project based on natural language user instructions
 */
export async function modifyProjectWithAi(opts: {
  instruction: string;
  currentFiles: WebProjectFile[];
  model?: string;
  apiKeys?: ApiKeyRecord[];
  onProgress?: (status: string) => void;
}): Promise<AiModificationResult> {
  const { instruction, currentFiles, model = 'auto', apiKeys = [], onProgress } = opts;

  onProgress?.('🧠 Analyse architecturale des fichiers et conception des modules...');

  const filesFormatted = currentFiles
    .map(
      (f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE: ${f.path} ===`
    )
    .join('\n\n');

  const systemInstruction = `Tu es un Ingénieur Web Senior & Architecte Frontend d'élite (Spécialiste HTML5, Tailwind CSS, JavaScript moderne, SEO, UI/UX de classe mondiale).
L'utilisateur te fournit un projet web existant composé de plusieurs fichiers (HTML, CSS, JS, etc.) et une demande de modification précise.

${GLOBAL_STUDIO_STANDARDS}

TES RÈGLES STRICTES :
1. RESPECTE scrupuleusement la demande de l'utilisateur (ajouter des modules paiement, agenda, mail, chatbot, panier, changer le design, etc.).
2. Fournis TOUJOURS le code COMPLET et EXÉCUTABLE des fichiers modifiés ou créés (ne tronque JAMAIS de code avec des commentaires comme "// reste du code inchangé").
3. Pour chaque fichier modifié ou créé, utilise STRICTEMENT le format de délimiteur suivant :

=== FILE: nom_du_fichier.extension ===
[Code complet du fichier sans troncature]
=== END FILE: nom_du_fichier.extension ===

4. Termine ta réponse par une section :
=== SUMMARY ===
[Un résumé clair, structuré en 3-5 points des améliorations et fonctionnalités haut de gamme apportées]
=== END SUMMARY ===`;

  const userPrompt = `Voici les fichiers actuels du projet web :

${filesFormatted}

---
DEMANDE DE MODIFICATION HAUT DE GAMME :
"${instruction}"

Génère les versions complètes mises à jour des fichiers nécessaires en respectant scrupuleusement le format avec les balises === FILE: chemin ===.`;

  onProgress?.('⚡ Génération du code par le moteur IA...');

  const aiResult = await executeOrchestratedChat({
    messages: [{ id: 'user_prompt', role: 'user', content: userPrompt, timestamp: new Date().toISOString() }],
    systemInstruction,
    selectedModel: model,
    apiKeys,
    suppressMcpTools: true,
  });

  const responseText = aiResult.text || '';
  onProgress?.('✨ Validation et intégration des modules dans le bac à sable...');

  // Parse robuste partagé (délimiteurs END FILE lenients) + fusion honnête
  const { finalFiles, modifiedPaths } = mergeParsedFilesIntoProject(responseText, currentFiles);
  const summary = extractAiSummary(
    responseText,
    'Modifications et modules haut de gamme appliqués avec succès au projet.'
  );

  return {
    updatedFiles: finalFiles,
    summary,
    modifiedFilePaths: modifiedPaths,
    modelUsed: aiResult.model || model,
    tokensUsed: aiResult.usage?.totalTokens || 0,
  };
}

/**
 * Generates a full website from scratch using prompt and template criteria
 */
export async function generateWebsiteFromPrompt(opts: {
  prompt: string;
  category?: string;
  theme?: 'dark' | 'light' | 'cyber' | 'glass';
  includeComponents?: string[];
  model?: string;
  apiKeys?: ApiKeyRecord[];
  onProgress?: (status: string) => void;
}): Promise<AiModificationResult> {
  const {
    prompt,
    category = 'saas',
    theme = 'dark',
    includeComponents = ['hero', 'features', 'payment', 'agenda', 'mail', 'pricing', 'testimonials', 'faq', 'dark_mode', 'chatbot'],
    model = 'auto',
    apiKeys = [],
    onProgress,
  } = opts;

  onProgress?.('🎨 Architecture de la direction artistique & du design system haute fidélité...');

  let categoryGuidance = '';
  if (category === 'restaurant') {
    categoryGuidance = `DIRECTIVES HAUT DE GAMME POUR RESTAURANT / BISTRONOMIE :
- Hero immersif avec typographie de haute gastronomie (Playfair Display & Plus Jakarta Sans), slogan captivant et bouton d'action directe.
- 📅 MODULE DE RÉSERVATION DE TABLE & AGENDA EN DIRECT : Calendrier interactif avec choix de la date, du service (Midi / Soir), de l'heure précise, du nombre de convives, demandes d'allergies et confirmation instantanée avec export iCal/Google Calendar.
- Carte / Menu interactif d'exception organisé par onglets dynamiques (Entrées Signature, Plats d'Auteur, Desserts du Chef Pâtissier, Carte des Grands Crus) avec prix en euros (€) et badges allergènes/bio.
- ✉️ MODULE CONTACT & PRIVATISATION : Formulaire de demande d'événementiel/privatisation avec validation instantanée.
- Section Histoire du Chef Étoilé, philosophie du terroir et mise en scène des producteurs locaux.`;
  } else if (category === 'ecommerce') {
    categoryGuidance = `DIRECTIVES HAUT DE GAMME POUR BOUTIQUE & E-COMMERCE :
- Hero éditorial moderne avec mise en avant du drop exclusif ou de la collection vedette.
- Catalogue de produits avec photos Unsplash ultra-nettes, étiquettes de stock, sélection de tailles/couleurs, prix et boutons "Ajouter au panier".
- 🛍️ PANIER D'ACHAT INTERACTIF (Slide-Over Drawer) : Tiroir latéral complet avec compteur dans le header, boutons +/- de quantité, calcul dynamique des frais de port offerts et bouton de validation.
- 💳 MODULE PAIEMENT STRIPE & CHECKOUT : Modale de paiement avec simulation de carte bancaire, détection Visa/Mastercard, calcul taxes/livraison et génération de reçu d'achat.
- Badges de réassurance client (Expédition Express 24h, Paiement 100% Sécurisé, Retours 30 jours, Service Conciergerie).`;
  } else if (category === 'agency') {
    categoryGuidance = `DIRECTIVES HAUT DE GAMME POUR CABINET & AGENCE PROFESSIONNELLE :
- Hero à fort impact orienté résultats, confiance et autorité avec chiffres clés d'impact.
- 📅 MODULE AGENDA & PRISE DE RENDEZ-VOUS CONSEIL : Module interactif de réservation de consultation de 30 min / 1h avec créneaux dynamiques et confirmation automatique.
- Pôles d'expertise et méthodologie en cartes interactives avec micro-interactions subtiles.
- Études de cas (Case Studies) détaillées avec indicateurs de performance chiffrés (+320% de croissance, ROI x4).
- ✉️ MODULE DEVIS INTERACTIF : Formulaire avec sélecteur de budget, échéance du projet et validation instantanée.
- Témoignages clients vérifiés et logos de partenaires prestigieux.`;
  } else if (category === 'portfolio') {
    categoryGuidance = `DIRECTIVES HAUT DE GAMME POUR PORTFOLIO / CRÉATEUR D'ÉLITE :
- Hero affirmé avec typographie sculptée, spécialité, manifeste créatif et liens directs.
- Grille de projets / Réalisations avec filtres de catégories interactifs en JS (Web, Direction Artistique, 3D, Motion, Branding).
- Modale plein écran au clic sur un projet avec photos en grand format, genèse du projet et résultats.
- 📅 MODULE RÉSERVATION D'ENTRETIEN OU COLLABORATION : Calendrier de prise de contact pour briefs et disponibilités.
- ✉️ Formulaire de contact direct avec validation temps réel.`;
  } else if (category === 'clinic' || category === 'health') {
    categoryGuidance = `DIRECTIVES HAUT DE GAMME POUR SANTÉ, CLINIQUE & BIEN-ÊTRE :
- Hero rassurant, moderne et épuré avec présentation de l'équipe médicale et des spécialités.
- 📅 MODULE DOCTOLIB-STYLE : Sélecteur de praticien, choix du motif de consultation, sélection du créneau horaire sur calendrier interactif et confirmation par SMS/email simulée.
- Présentation des pôles de soins avec fiches explicatives interactives.
- FAQ médicale et formulaire de contact sécurisé.`;
  } else {
    categoryGuidance = `DIRECTIVES HAUT DE GAMME POUR SAAS & TECH MODERNE :
- Hero tech de classe internationale avec badge de version, titre percutant, boutons CTA et aperçu immersif du produit.
- Bento Grid asymétrique détaillant les fonctionnalités phares et l'infrastructure.
- 💳 MODULE TARIFS & PAIEMENT STRIPE : Grille tarifaire avec toggle Mensuel/Annuel (-20%), sélection de formule et ouverture directe de la modale de checkout Stripe avec code promo.
- 🤖 MODULE LIVE CHAT IA : Assistant interactif flottant pour répondre aux questions des prospects.
- 📅 MODULE RÉSERVATION DE DÉMO LIVE : Calendrier interactif pour planifier une démo produit de 20 minutes avec un expert.
- FAQ en accordéons animés et formulaire de contact rapide.`;
  }

  const systemInstruction = `Tu es le Générateur Suprême de Sites Web IA (Elite Web Architect & Creative Technologist).
Ton objectif est de générer un site web d'un niveau esthétique et technologique équivalent à Apple, Stripe, Linear ou Vercel.

${GLOBAL_STUDIO_STANDARDS}

${categoryGuidance}

COMPOSANTS ET MODULES DEMANDÉS :
${includeComponents.map((c) => `- ${c}`).join('\n')}

DIRECTIVES DE PRODUCTION DU CODE :
1. Code HTML5 sémantique avec Tailwind CSS, Google Fonts, et animations fluides en JS.
2. Tous les modules sélectionnés (${includeComponents.join(', ')}) DOIVENT être intégralement écrits et 100% interactifs dans le JavaScript (avec écouteurs d'événements, gestion d'état, modales, toasts et formulaires validés).
3. Découpe le projet en 3 fichiers complémentaires de haute qualité :
   - 'index.html' : Structure sémantique complète, balises OpenGraph, méta SEO, header, sections riches, modales intégrées et footer.
   - 'style.css' : Animations CSS personnalisées, effets glassmorphism, dégradés subtils, styles pour la scrollbar et micro-interactions.
   - 'script.js' : Toute la logique JavaScript interactive (gestion du panier, modale Stripe, calendrier de rendez-vous, validation de formulaire, chat IA, sélecteur dark/light, toast notifications).
4. Utilise STRICTEMENT le format de délimiteur :

=== FILE: index.html ===
[Code HTML complet sans troncature]
=== END FILE: index.html ===

=== FILE: style.css ===
[Code CSS personnalisé complet]
=== END FILE: style.css ===

=== FILE: script.js ===
[Code JavaScript complet avec toute l'interactivité des modules]
=== END FILE: script.js ===

=== SUMMARY ===
[Résumé des points forts du site généré et des technologies de pointe implémentées]
=== END SUMMARY ===`;

  const userPrompt = `Génère un site web de classe internationale pour :
- THÈME / SUJET : "${prompt}"
- CATÉGORIE : ${category}
- AMBIANCE VISUELLE : ${theme}
- MODULES TECHNIQUES REQUIS : ${includeComponents.join(', ')}

Fournis le code complet et irréprochable des fichiers sans aucune troncature en respectant scrupuleusement les balises === FILE: chemin ===.`;

  onProgress?.('⚡ Génération et assemblage des modules haute technologie (Mail, Paiement, Agenda)...');

  const aiResult = await executeOrchestratedChat({
    messages: [{ id: 'user_prompt_gen', role: 'user', content: userPrompt, timestamp: new Date().toISOString() }],
    systemInstruction,
    selectedModel: model,
    apiKeys,
    suppressMcpTools: true,
  });

  const responseText = aiResult.text || '';
  onProgress?.('✨ Finalisation du design et injection dans le Studio Live...');

  const { files: parsedFiles, paths: modifiedPaths } = parseFilesFromAiResponse(responseText);
  if (parsedFiles.size === 0) {
    throw new Error(
      "La génération IA n'a produit aucun fichier exploitable. " +
        'Vérifiez votre connexion au modèle, votre quota d\'API, ou reformulez la demande.'
    );
  }

  const projectFiles: WebProjectFile[] = [];
  for (const [filePath, content] of parsedFiles.entries()) {
    projectFiles.push({ path: filePath, content, isModified: true, size: new Blob([content]).size });
  }

  const summary = extractAiSummary(
    responseText,
    'Site web haut de gamme généré avec succès avec design premium et modules interactifs avancés.'
  );

  return {
    updatedFiles: projectFiles,
    summary,
    modifiedFilePaths: modifiedPaths,
    modelUsed: aiResult.model || model,
    tokensUsed: aiResult.usage?.totalTokens || 0,
  };
}

/**
 * Construit le HTML d'aperçu autonome (rendu des VRAIS fichiers HTML/CSS/JS du projet).
 * Le vrai moteur vit dans webStudioPreviewBuilder.ts ; ré-exporté ici pour compatibilité.
 */
export { buildPreviewHtml, buildReactLivePreviewHtml, stripLocalAssetRefs } from './webStudioPreviewBuilder';

/**
 * Generates a complete, structured premium website in React / Tailwind CSS
 * with modular components (Contact Form, Calendly, Stripe Checkout, Hero, Navbar, etc.)
 */
export async function generatePremiumReactProject(opts: {
  config: PremiumSiteConfig;
  apiKeys?: ApiKeyRecord[];
  onProgress?: (status: string) => void;
  signal?: AbortSignal;
}): Promise<AiModificationResult> {
  const { config, apiKeys = [], onProgress } = opts;

  onProgress?.('🎨 Conception architecturale de l’application React 19 & Tailwind CSS...');

  const enabledModules: string[] = [];
  if (config.modules.contactForm.enabled) enabledModules.push(`ContactForm (Service: ${config.modules.contactForm.service}, Validation temps réel, Toasts)`);
  if (config.modules.agendaCalendly.enabled) enabledModules.push(`AgendaCalendly (Type: ${config.modules.agendaCalendly.integrationType}, URL: ${config.modules.agendaCalendly.calendlyUrl || 'Intégration native'}, Réservation dynamique)`);
  if (config.modules.stripeCheckout.enabled) enabledModules.push(`StripeCheckout (Mode: ${config.modules.stripeCheckout.mode}, Type: ${config.modules.stripeCheckout.pricingType}, Carte animée, Code promo)`);
  if (config.modules.navbar.enabled) enabledModules.push('Navbar (Sticky, Responsive, Liens ancres fluides)');
  if (config.modules.hero.enabled) enabledModules.push(`Hero (Layout: ${config.modules.hero.layout}, Boutons d’action)`);
  if (config.modules.pricingTable.enabled) enabledModules.push(`PricingTable (${config.modules.pricingTable.plansCount} formules, Toggle Mensuel/Annuel)`);
  if (config.modules.faqAccordion.enabled) enabledModules.push(`FAQ Accordéons (${config.modules.faqAccordion.count} questions/réponses claires)`);
  if (config.modules.testimonials.enabled) enabledModules.push('Témoignages & Preuve Sociale (5 étoiles, Avatars)');
  if (config.modules.footer.enabled) enabledModules.push('Footer Complet (Newsletter, Liens, Copyright)');

  const systemInstruction = `Tu es le Directeur Technique & Architecte React/Tailwind d'élite (Spécialiste React 19, TypeScript, Tailwind CSS, Lucide Icons, Stripe, Calendly).
Ton objectif est de générer un squelette de site web complet, structuré, modulaire et 100% exécutable en React et Tailwind CSS.

EXIGENCES ARCHITECTURALES STRICTES :
1. CODE SOURCE STRUCTURÉ EN FICHIERS SÉPARÉS :
   - 'package.json' : Dépendances réelles (react, react-dom, lucide-react, motion, canvas-confetti, vite, tailwindcss, typescript).
   - 'index.html' : Entrypoint HTML5 avec balises OpenGraph, méta SEO et Google Fonts (Plus Jakarta Sans, Playfair Display).
   - 'src/App.tsx' : Composant racine orchestrant tous les modules avec gestion d'état centralisée.
   - 'src/components/Navbar.tsx' : Barre de navigation sticky responsive avec menu mobile et CTA.
   - 'src/components/Hero.tsx' : Hero à fort impact avec badges et boutons vers Calendly et Stripe.
   - 'src/components/ContactForm.tsx' : Formulaire de contact complet avec validation d'emails, téléphone, indicateur de chargement, toast notification et support Web3Forms/Formspree/EmailJS.
   - 'src/components/AgendaCalendly.tsx' : Intégration de l'agenda Calendly (script embed ou pop-up) avec planning de réservation de créneaux de consultation dynamique.
   - 'src/components/StripeCheckout.tsx' : Module de paiement Stripe interactif avec détection de carte bancaire, calcul dynamique, code promo (-20%), et lien vers Stripe Checkout hébergé à configurer, sans saisie de carte ni faux paiement réussi. Signale explicitement les services non configurés.
   - 'src/components/Pricing.tsx' : Grille tarifaire avec toggle Mensuel/Annuel (-20%) liée aux boutons Stripe.
   - 'src/components/FAQ.tsx' : Accordéons interactifs avec état React (open/close).
   - 'src/components/Footer.tsx' : Pied de page complet avec newsletter et mentions légales.
   - 'src/index.css' : Directives Tailwind CSS et styles personnalisés.
   - 'README.md' : Guide de démarrage rapide (npm install && npm run dev, déploiement Vercel / Netlify / Hostinger).

2. RÈGLES DE PRODUCTION :
   - Fournis TOUJOURS le code 100% COMPLET et EXÉCUTABLE de CHAQUE fichier (ne tronque JAMAIS avec "// reste du code").
   - Utilise des classes Tailwind CSS précises et raffinées (dégradés subtils, bordures border-white/10, glassmorphism).
   - Chaque fichier DOIT être délimité STRICTEMENT par :

=== FILE: chemin/du/fichier.extension ===
[Code complet sans troncature]
=== END FILE: chemin/du/fichier.extension ===

3. Termine par :
=== SUMMARY ===
[Résumé des composants modulaires créés et des technologies intégrées]
=== END SUMMARY ===`;

  const userPrompt = `Génère le squelette de site web premium complet en React/Tailwind :
- NOM DU PROJET : "${config.projectName}"
- SLOGAN / PITCH : "${config.tagline}"
- SECTEUR : ${config.sector}
- THÈME & STYLE : ${config.theme}
- COMPOSANTS MODULAIRES REQUIS :
${enabledModules.map((m) => `  * ${m}`).join('\n')}
${config.additionalInstructions ? `- INSTRUCTIONS COMPLÉMENTAIRES : "${config.additionalInstructions}"` : ''}

Génère tous les fichiers structurés de l'application React/Tailwind en respectant scrupuleusement le format === FILE: chemin ===.`;

  onProgress?.('⚡ Génération du code source structuré par le modèle IA...');
  let responseText = '';
  let modelUsed = config.selectedModel;
  let tokensUsed = 0;

  try {
    const aiResult = await executeOrchestratedChat({
      messages: [{ id: 'user_gen_react', role: 'user', content: userPrompt, timestamp: new Date().toISOString() }],
      systemInstruction,
      selectedModel: config.selectedModel,
      apiKeys,
      suppressMcpTools: true,
      signal: opts.signal,
    });
    responseText = aiResult.text || '';
    modelUsed = aiResult.model || config.selectedModel;
    tokensUsed = aiResult.usage?.totalTokens || 0;
  } catch (err: any) {
    // Charte Zero-Mock : jamais de synthèse silencieuse en cas d'échec IA.
    throw new Error(
      `Échec de la génération IA du projet React : ${err?.message || err}. ` +
        'Aucun contenu de remplacement n\'a été fabriqué (politique zéro simulacre).'
    );
  }

  onProgress?.('📦 Assemblage et validation de l’arborescence des fichiers React/Tailwind...');

  const { files: parsedFiles, paths: parsedPaths } = parseFilesFromAiResponse(responseText);
  if (parsedFiles.size === 0) {
    throw new Error(
      "La réponse de l'IA n'a produit aucun fichier React exploitable. " +
        'Vérifiez le modèle sélectionné ou reformulez les instructions du projet.'
    );
  }

  const filesMap = new Map<string, string>(parsedFiles);
  const modifiedPaths: string[] = [...parsedPaths];

  // Complétion technique légitime UNIQUEMENT pour les fichiers d'infrastructure manquants
  // (jamais de contenu éditorial fabriqué, jamais d'écrasement d'un fichier IA).
  const ensureFile = (path: string, content: string) => {
    if (!filesMap.has(path)) {
      filesMap.set(path, content);
      modifiedPaths.push(path);
    }
  };

  ensureFile('package.json', JSON.stringify({
    name: config.projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    private: true,
    version: '1.0.0',
    type: 'module',
    scripts: { dev: 'vite', build: 'tsc && vite build', preview: 'vite preview' },
    dependencies: {
      react: '^19.0.0',
      'react-dom': '^19.0.0',
      'lucide-react': '^0.460.0',
      motion: '^12.0.0',
      'canvas-confetti': '^1.9.4',
    },
    devDependencies: {
      '@types/react': '^19.0.0',
      '@types/react-dom': '^19.0.0',
      '@vitejs/plugin-react': '^4.3.0',
      tailwindcss: '^4.0.6',
      '@tailwindcss/vite': '^4.0.6',
      typescript: '^5.6.0',
      vite: '^6.0.0',
    },
  }, null, 2));

  ensureFile('index.html', `<!DOCTYPE html>
<html lang="fr" class="dark scroll-smooth">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${config.projectName} — ${config.tagline}</title>
  <meta name="description" content="${config.tagline}" />
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/main.tsx"></script>
</body>
</html>`);

  ensureFile('src/main.tsx', `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`);

  ensureFile('src/index.css', `@import "tailwindcss";

html {
  color-scheme: dark;
}

body {
  font-family: 'Plus Jakarta Sans', sans-serif;
  overflow-x: hidden;
}`);

  // Si App.tsx est absent mais que des composants ont été générés, on les ASSEMBLE
  // réellement (sans inventer leur contenu) pour que le projet soit exécutable.
  if (!filesMap.has('src/App.tsx') && !filesMap.has('src/App.jsx') && !filesMap.has('App.tsx')) {
    const componentEntries = [...filesMap.entries()]
      .filter(([p]) => /src\/components\/.+\.(tsx|jsx)$/.test(p))
      .slice(0, 12);
    if (componentEntries.length > 0) {
      const imports = componentEntries
        .map(([p], i) => {
          const name = p.split('/').pop()!.replace(/\.(tsx|jsx)$/, '').replace(/[^A-Za-z0-9_$]/g, '');
          return `import ${name || `Comp${i}`} from './${p.replace(/^src\//, '').replace(/\.(tsx|jsx)$/, '')}';`;
        })
        .join('\n');
      const names = componentEntries.map(([p], i) =>
        p.split('/').pop()!.replace(/\.(tsx|jsx)$/, '').replace(/[^A-Za-z0-9_$]/g, '') || `Comp${i}`
      );
      filesMap.set(
        'src/App.tsx',
        `${imports}

export default function App() {
  return (
    <div className="min-h-screen">
${names.map((n) => `      <${n} />`).join('\n')}
    </div>
  );
}`
      );
      modifiedPaths.push('src/App.tsx');
    }
  }

  const finalFiles: WebProjectFile[] = [...filesMap.entries()].map(([path, content]) => ({
    path,
    content,
    isModified: true,
    size: new Blob([content]).size,
  }));

  const summary = extractAiSummary(
    responseText,
    'Squelette de site web React/Tailwind généré avec succès à partir des fichiers IA.'
  );

  return {
    updatedFiles: finalFiles,
    summary,
    modifiedFilePaths: modifiedPaths,
    modelUsed,
    tokensUsed,
  };
}