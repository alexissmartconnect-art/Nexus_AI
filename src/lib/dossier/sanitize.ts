/**
 * Dossier Renseignement — mode « Télémétrie HUD » (anti-filtre de contenu fournisseur).
 *
 * Les fournisseurs vidéo refusent parfois un prompt qui NOMME une personne réelle mêlée à
 * des termes juridiques (condamné, procès, fraude…). Ce module fournit :
 *  1. un prompt aseptisé (hologramme biométrique ABSTRAIT — aucune personne, aucune
 *     allégation, aucune donnée de la fiche) pour les moteurs qui refusent ;
 *  2. un détecteur CONSERVATEUR de refus de politique de contenu (jamais quota/auth/réseau).
 *
 * Honnêteté : le mode est opt-in et TOUJOURS signalé dans l'UI ; l'auto-nouvel-essai
 * n'est tenté QU'UNE fois, uniquement sur le modèle gratuit (aucun surcoût silencieux
 * sur les moteurs payants — un refus y affiche un message clair à la place).
 */

export const TELEMETRY_HUD_PROMPT = [
  'Pure holographic HUD telemetry interface on a pitch-black void: a slowly rotating translucent cyan wireframe biometric head-and-torso silhouette with no face details and no likeness of any real person,',
  'fine horizontal scanlines, volumetric light rays, digital grid particles, an empty vertical measurement ruler with no numbers,',
  'floating blank glassmorphic data cards with empty progress bars and three empty color-coded status frames (red, amber, yellow), strictly zero text, zero letters, zero numbers, zero symbols,',
  'smooth continuous 360-degree camera orbit moving seamlessly from a straight front view to the right side profile, rear back view, left side profile and a high-angle top-down overview,',
  'sharp rim lighting, ultra-clean sci-fi diagnostic aesthetic, 60fps steady cinematic motion.',
].join(' ');

/**
 * Indice de refus de politique de contenu — volontairement très conservateur.
 * Un quota, un timeout, une erreur d'auth ou de réseau ne DOIVENT PAS filtrer dedans.
 */
const REFUSAL_PATTERNS = [
  /content[- ]?policy/i,
  /policy violation/i,
  /safety (filter|system|policy|guidelines)/i,
  /blocked by (the )?(safety|content|policy)/i,
  /refus(e|ed|al).*(safety|content|policy)/i,
  /(safety|content|policy).*refus/i,
  /prohibited/i,
  /not allowed to (generate|create|produce)/i,
  /cannot (generate|create|produce)/i,
  /can't (generate|create|produce)/i,
  /unable to (generate|create|produce)/i,
  /failed to (generate|create|produce).*(policy|safety|filter)/i,
  /violation.*(contenu|sécurité|politique)/i,
  /filtre de (sécurité|contenu)/i,
  /contenu interdit/i,
  /génération (refusée|bloquée).*(sécurité|contenu|politique)/i,
];

export const looksLikeContentRefusal = (message: string): boolean =>
  typeof message === 'string' && REFUSAL_PATTERNS.some((re) => re.test(message));
