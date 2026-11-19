/**
 * Dossier Renseignement — « Prompts Flow » : génération du fichier .txt de prompts externes.
 *
 * Fidèle à la spec d'origine (Gemini « Plan TikTok viral fiches hologrammes 3D ») :
 * un personnage en hologramme 3D biométrique, rotation 360°, cartes HUD flottantes
 * STRICTEMENT vierges (zéro texte — les textes sont incrustés au montage), format
 * vertical 9:16. Les prompts sont paramétrés par la fiche réelle ; aucune donnée
 * biométrique officielle n'est inventée (on cite « estimé » quand c'est le cas).
 *
 * Les noms de plateformes (Veo, Imagen, « Flow », Kling…) servent d'intitulés de
 * plateforme cible — Nexus n'appelle pas ces plateformes.
 */

import type { DossierData } from './types';

const line = (n = 78) => '═'.repeat(n);

/** Phrase de morphologie pour les prompts (honnête sur la source). */
const buildHint = (d: DossierData): string => {
  const b = (d.biometrics.build || '').trim();
  const kind = d.biometrics.weightKind;
  if (!b || /inconnu|non mesur|non décrit/i.test(b)) {
    return 'accurately reflecting their real-life height, weight, and body build';
  }
  return `accurately reflecting their real-life build (${b}${d.biometrics.heightCm ? `, approximately ${d.biometrics.heightCm} cm` : ''}, ${
    kind === 'officiel' ? 'officially measured' : 'estimated'
  } — keep the estimate visible, never as an official measurement)`;
};

const fictionNote = (d: DossierData): string =>
  d.entityType === 'fictional'
    ? `\nNOTE PERSONNAGE FICTIF : ${d.fullName} est un personnage de fiction (canon littéraire). Les prompts doivent préserver\nson apparence canonique (vêtements d’époque, accessoires) sans prétendre à une réalité historique.\n`
    : '';

/**
 * Prompt de scène vidéo 9:16 (hologramme + cartes vierges) — utilisé pour
 * pré-remplir le champ vidéo de la vue ET comme section 1 du fichier « Prompts Flow ».
 * Cartes volontairement vides : les textes de la fiche sont incrustés au montage.
 */
export function buildVideoScenePrompt(d: DossierData): string {
  const name = d.fullName;
  return [
    `CONCEPT: A futuristic 3D holographic biometric identity card and psychological dossier presentation designed for vertical social media (9:16), presenting ${name} like an interactive sci-fi intelligence database scan with floating 3D holographic UI cards arranged around the subject for post-production text compositing.`,
    `SUBJECT & BIOMETRIC HOLOGRAM RENDER: Full-body 3D holographic scan of ${name}, ${buildHint(d)}, standing upright in a calm, neutral posture at the center-bottom of the 9:16 vertical frame. Rendered as a translucent glowing electric cyan and deep blue hologram with fine horizontal scanlines, volumetric light rays, and subtle vertical biometric height-scale ruler lines beside the body (no numbers).`,
    `FLOATING 3D DATA CARDS & PLACEHOLDERS: Surrounding the figure in 3D space, sleek, semi-transparent dark glassmorphic floating UI cards with glowing cyan neon borders, corner brackets, and thin pointer lines anchored to the hologram. A wide blank header card floats above the head; blank left and right side panels carry empty horizontal progress-bar slots; a bottom floating status panel shows three blank color-coded status slots (red, amber, yellow frames). CRITICAL RULE: All floating cards, ruler ticks, and slots must remain completely blank, containing strictly zero text, zero numbers, zero symbols, and no fake alien letters.`,
    `CAMERA & ENVIRONMENT: Smooth, continuous 360-degree orbital camera rotation moving seamlessly from a straight front view to the right side profile, rear back view, left side profile, and rising into a high-angle top-down overview while the floating UI cards smoothly parallax and face the camera. Isolated on a pure solid black void background (#000000), sharp rim lighting, ultra-crisp 4k, 60fps steady motion.`,
  ].join('\n\n');
}

export function buildFlowPrompts(d: DossierData): string {
  const name = d.fullName;
  const skillsList = d.skills.map((s) => `${s.name} ${s.score}/100`).join(' · ');
  const accompCount = d.accomplishments.length;
  const fiction = fictionNote(d);

  return `${line()}
PROMPTS GOOGLE FLOW & EXTERNES — ${name.toUpperCase()}
${line()}
${d.title}
${d.identityLine}
Généré le ${new Date(d.generatedAt).toLocaleString('fr-FR')} · ${d.generatedBy}
${fiction}
⚠️ SYNTHÈSE IA — les faits de la fiche doivent être vérifiés auprès des sources primaires avant publication.
Format cible : vertical 9:16 (TikTok / Reels / Shorts) · 1080×1920 · 60 fps · clip unique 4–6 s (4–12 s plafond fournisseur)
ou montage de clips × 8 s via la fonction « Extend » de Flow. Voix off : 115–130 mots,
rotation Face → Profil → Arrière → Dessus (0–12,5 s · 12,5–25 s · 25–37,5 s · 37,5–50 s).

${line()}
1 · PROMPT PRINCIPAL — TEXT-TO-VIDEO (9:16)
${line()}
${buildVideoScenePrompt(d)}

${line()}
2 · VARIANTE IMAGE-TO-VIDEO (si vous importez d'abord un portrait de référence)
${line()}
CONCEPT: Futuristic 3D holographic identity dossier and biometric scanner for vertical social media (9:16), designed with open screen space for post-production text and data overlays.

ACTION & FLOATING CARDS: Transform the subject into a glowing translucent electric cyan 3D hologram projection with fine horizontal scanlines, positioned cleanly in the center so floating 3D glassmorphic HUD cards orbit around them. Generate sleek, dark translucent floating panels with glowing cyan borders and thin connector lines: a wide blank header card at the top, empty side cards with blank stat-bar frames on the left and right, and a bottom card with three blank color-coded status boxes (red, orange, yellow). All floating panels must be 100% empty inside with zero text, numbers, or unreadable characters. The camera executes a smooth, continuous 360-degree orbit around the standing figure, capturing front, side profile, back, and a slight top-down angle on a pure solid black background (#000000), steady 60fps motion.

${line()}
3 · RAPPEL DES EMPLACEMENTS (incrustation CapCut / After Effects)
${line()}
Ces zones sont VOLONTAIREMENT vierges dans le rendu — c'est vous qui incrustez la fiche au montage :

Vue de Face        (0–12,5 s)  → Carte haute : Nom · Titre · Archétype · Courant philosophique
Profil droit       (12,5–25 s) → Carte gauche : ${skillsList || 'Jauges /100'} + Forces / Failles
Vue arrière        (25–37,5 s) → Carte droite : Accomplissements majeurs (texte VERT) — ${accompCount} repères chiffrés sur la fiche
Profil gauche+     (37,5–50 s) → Bandeau bas  : [PROUVÉ] rouge · [EN COURS] ambre · [SUSPICION] jaune
Vue de dessus      (fin)       → Zoom arrière + question ouverte pour les commentaires

Table des matières vidéo (50 s) : FACE → identité & compétences · PROFIL → forces & accomplissements · ARRIÈRE → philosophie & failles · DESSUS → controverses cloisonnées.

${line()}
4 · « EXTEND » CLIP PAR CLIP (si vous travaillez en clips de 8 s dans Flow)
${line()}
Clip 1 (0–8 s)   : Front view, slow push-in on the hologram, glowing cyan wireframe, pure black background, blank header card above the head. No text.
Clip 2 (8–16 s)  : Camera orbits smoothly to the right side profile, empty stat-bar frames float at frame left. No text.
Clip 3 (16–24 s) : Camera continues orbiting to the rear back view, empty achievement panel at frame right with blank slots. No text.
Clip 4 (24–32 s) : Camera orbits to the left side profile and rises to a high top-down angle, bottom panel shows three blank color-coded status frames (red, amber, yellow). No text.
Clip 5 (32–50 s) : Camera settles back behind the face, slow zoom out to full body, floating cards parallax and face the camera. No text, no logo.

Astuce : avec le contrôle caméra intégré de Flow, sélectionnez « Orbit Left » ou « Orbit Right » en complément du prompt pour stabiliser la rotation. Le terme « zero text or readable letters » empêche les faux textes illisibles (« lettres aliens ») dans les cartes — n'enlevez pas cette clause.

${line()}
5 · ADAPTATION VERS D'AUTRES OUTILS
${line()}
MIDJOURNEY (v6.1+) — image seule (portrait/planche) :
full body 3D holographic wireframe scan of ${name}, standing upright in neutral posture, glowing electric cyan translucent hologram, fine horizontal scanlines, blank floating glassmorphic HUD cards around the figure with zero text, vertical biometric height-scale ruler lines, pure solid black background, futuristic sci-fi biometric scanner aesthetic, sharp details --ar 9:16 --style raw

FLUX (dev/schnell) — image seule :
Same brief as Midjourney; emphasize "blank empty HUD cards, strictly no text, no letters, no numbers" — Flux respects negative-space instructions better with an explicit negative prompt: negative: text, letters, numbers, watermark, logo, typography.

IDEOGRAM — image seule :
Insist on "completely blank floating frames, no characters of any kind". Ideogram is strong on text rendering — it will happily draw fake lettering if the zero-text clause is weakened.

KLING / RUNWAY / MINIMAX (image-to-vidéo) — à partir du portrait généré par Nexus :
Transform the subject into a glowing translucent cyan 3D hologram with fine scanlines and volumetric light beams, framed with generous empty black negative space around the upper, side and lower edges for UI text placement. Thin, empty futuristic HUD callout frames float beside the hologram with zero text or letters. The camera performs a smooth, continuous 360-degree orbit around the standing figure, capturing front, side profile, back and a slight top-down angle. Pure solid black background, steady cinematic 60fps motion.

KLING (texte→vidéo) / MINIMAX — sans référence :
Use the Section 1 prompt verbatim (it is self-contained: CONCEPT + SUBJECT + FLOATING 3D DATA CARDS + CAMERA). Keep 9:16.

${line()}
6 · CONFIGURATION RECOMMANDÉE (FLOW)
${line()}
· Format : 9:16 portrait · résolution 720P minimum (1080P si disponible) · 60 fps
· Caméra : Orbit Left/Right intégré si disponible, sinon compter sur le prompt
· Priorité des plans : montrer TOUJOURS les zones vides — ne jamais accepter un rendu où les cartes sont générées avec du texte
· Montage : CapCut ou After Effects pour incruster la fiche (fichier .md / .json / PNG Nexus ou ce .txt sections 3–4) sous chaque angle
· Voix off : script 115–130 mots de la fiche (TTS Gemini dans Nexus « Voix off » ou votre outil audio), sur la rotation Face → Profil → Arrière → Dessus
· Publication : 1 vidéo/jour 18h–20h, hashtags #analyse #biographie #hologramme #culture — garder le format < 60 s (rétention)

${line()}
Fiche source : ${name} — ${d.title}
Exporté depuis Nexus « Dossier Renseignement » — synthèse assistée par IA, vérifiez les sources primaires avant publication.
${line()}
`;
}
