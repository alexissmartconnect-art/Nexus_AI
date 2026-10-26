import type { LayoutId } from './types';
import type { OutlineItem } from './schema';
import { layoutWantsImage, type ImageLevel } from './imagePrompts';

export type Tone = 'professionnel' | 'pédagogique' | 'persuasif' | 'décontracté' | 'synthétique';
export const TONES: { id: Tone; label: string; hint: string }[] = [
  { id: 'professionnel', label: 'Professionnel', hint: 'sobre, factuel, précis' },
  { id: 'pédagogique', label: 'Pédagogique', hint: 'clair, progressif, avec des exemples' },
  { id: 'persuasif', label: 'Persuasif', hint: 'orienté décision et bénéfices' },
  { id: 'décontracté', label: 'Décontracté', hint: 'direct, accessible, vivant' },
  { id: 'synthétique', label: 'Synthétique', hint: 'très court, l\'essentiel seulement' },
];

export const LANGUAGES: { id: string; label: string; name: string }[] = [
  { id: 'fr', label: 'Français', name: 'français' },
  { id: 'en', label: 'English', name: 'anglais' },
  { id: 'es', label: 'Español', name: 'espagnol' },
  { id: 'de', label: 'Deutsch', name: 'allemand' },
  { id: 'it', label: 'Italiano', name: 'italien' },
  { id: 'pt', label: 'Português', name: 'portugais' },
];
export const languageName = (id: string) => LANGUAGES.find((l) => l.id === id)?.name ?? 'français';

export const LAYOUT_HELP: Record<LayoutId, string> = {
  cover: 'cover : couverture (1re slide uniquement)',
  agenda: 'agenda : sommaire (optionnel, si ≥ 8 slides)',
  section: 'section : titre de chapitre (optionnel, si ≥ 9 slides)',
  bullets: 'bullets : 3 à 5 puces courtes, idée simple',
  image_split: 'image_split : 2 à 4 puces + grande image (concept visuel, produit, lieu, ambiance)',
  two_column: 'two_column : deux blocs (ex. avant/après, forces/faiblesses, deux options)',
  stats: 'stats : 2 à 4 chiffres clés (uniquement si les chiffres sont fiables)',
  big_number: 'big_number : UN chiffre marquant + contexte (uniquement si fiable)',
  timeline: 'timeline : 3 à 6 étapes ordonnées (plan, historique, processus)',
  comparison: 'comparison : comparaison de 2 options avec verdict',
  quote: 'quote : citation (UNIQUEMENT si présente dans le texte source), sinon ne pas utiliser',
  chart: 'chart : graphique (bar, hbar, line, pie, doughnut) avec de vrais chiffres',
  table: 'table : tableau comparatif 2-5 colonnes × 2-7 lignes',
  closing: 'closing : conclusion + prochaines étapes (dernière slide uniquement)',
  sources: 'sources : (ajoutée automatiquement, ne pas utiliser)',
};

const HONESTY = `RÈGLES D'HONNÊTETÉ (impératives) :
- N'invente JAMAIS de statistique, de citation, de nom de personne, d'étude ou de source. 
- Les layouts stats, big_number, chart et table n'existent que si les chiffres viennent du TEXTE SOURCE fourni ou de faits très largement établis ; sinon choisis un layout qualitatif.
- Pour toute donnée chiffrée, renseigne "source" avec l'origine réelle (organisme + année). Si tu n'es pas certain, écris exactement "Estimation à vérifier".
- Si le TEXTE SOURCE contient une mention de source, recopie-la mot pour mot dans "source" (ne la reformule pas).
- Pas de formules creuses (« révolutionnaire », « leader mondial ») sans preuve.`;

export function outlineSystemPrompt(): string {
  return `Tu es un directeur de création de présentations de niveau cabinet de conseil. Tu construis d'abord un PLAN narratif, pas encore le contenu.
Tu réponds UNIQUEMENT par un objet JSON valide, sans texte autour, sans bloc markdown.`;
}

const IMAGE_PROMPT_RULES = `"imagePrompt" : description visuelle EN ANGLAIS (25 à 45 mots) = un sujet concret + composition + lumière. Jamais de texte, de lettres, de logo, de marque ni de visage de personne réelle dans l'image. Une image = un concept (métaphore visuelle ou scène), pas un graphique.`;

export function outlineUserPrompt(o: { topic: string; slideCount: number; tone: Tone; language: string; sourceText?: string; audience?: string; withImages: boolean; imageLevel?: ImageLevel }): string {
  const level: ImageLevel = o.withImages ? o.imageLevel ?? 'key' : 'none';
  const imgLayouts = (['cover', 'image_split', 'section', 'closing', 'bullets'] as LayoutId[]).filter((l) => layoutWantsImage(l, level));
  const layouts = Object.values(LAYOUT_HELP).filter((l) => !l.startsWith('sources')).map((l) => `- ${l}`).join('\n');
  return `SUJET : ${o.topic}
${o.audience ? `PUBLIC : ${o.audience}\n` : ''}LANGUE DES TEXTES : ${languageName(o.language)}
TON : ${o.tone}
NOMBRE DE SLIDES : exactement ${o.slideCount} (couverture et conclusion comprises)
${o.sourceText ? `\nTEXTE SOURCE (seule base autorisée pour les chiffres et citations) :\n"""\n${o.sourceText.slice(0, 12000)}\n"""\n` : ''}
BIBLIOTHÈQUE DE MISES EN PAGE (champ "layout") :
${layouts}

${HONESTY}

CONSIGNES DE NARRATION :
- Slide 1 = cover, dernière slide = closing. Une idée forte par slide, un TITRE-MESSAGE (une phrase qui énonce la conclusion, pas un simple thème).
- Alterne les mises en page : jamais deux identiques à la suite ; utilise au moins ${Math.min(6, Math.max(3, Math.floor(o.slideCount / 2)))} layouts différents.
- Fil logique : contexte → enjeu → analyse/solution → preuves → plan d'action → décision.
${level !== 'none' ? `- IMAGES : ajoute "imagePrompt" à CHAQUE slide de layout ${imgLayouts.join(', ')} (obligatoire, aucune exception). ${IMAGE_PROMPT_RULES}
- Ajoute aussi au niveau du deck "visualStyle" : UNE phrase en anglais qui fixe la direction artistique commune de toutes les images (matière, lumière, ambiance, palette) adaptée au sujet, pour que les images forment une série cohérente.` : '- N\'ajoute aucun "imagePrompt".'}

FORMAT EXACT :
{"title":"titre du deck","subtitle":"sous-titre",${level !== 'none' ? '"visualStyle":"direction artistique des images",' : ''}"slides":[{"title":"titre-message","layout":"cover","keyMessage":"ce que cette slide doit faire comprendre"${level !== 'none' ? ',"imagePrompt":"…"' : ''}}]}`;
}

const LAYOUT_SHAPES: Record<LayoutId, string> = {
  cover: '{"layout":"cover","title":"…","subtitle":"promesse en une phrase","kicker":"type de document (≤ 3 mots)","notes":"…"}',
  agenda: '{"layout":"agenda","title":"Au programme","notes":"…"}',
  section: '{"layout":"section","title":"…","subtitle":"une ligne","notes":"…"}',
  bullets: '{"layout":"bullets","title":"titre-message ≤ 70 car.","kicker":"rubrique","bullets":["3 à 5 puces, chacune ≤ 110 caractères, une idée, pas de phrase fleuve"],"notes":"…"}',
  image_split: '{"layout":"image_split","title":"…","bullets":["2 à 4 puces ≤ 100 car."],"notes":"…"}',
  two_column: '{"layout":"two_column","title":"…","columns":[{"heading":"≤ 30 car.","points":["2 à 4 points ≤ 90 car."]},{"heading":"…","points":["…"]}],"notes":"…"}',
  stats: '{"layout":"stats","title":"…","stats":[{"value":"42 %","label":"≤ 40 car.","detail":"≤ 70 car."}],"source":"origine réelle ou Estimation à vérifier","notes":"…"}',
  big_number: '{"layout":"big_number","title":"…","stats":[{"value":"12 M€","label":"ce que représente le chiffre","detail":"contexte"}],"bullets":["1 à 2 puces de contexte"],"source":"…","notes":"…"}',
  timeline: '{"layout":"timeline","title":"…","steps":[{"label":"date ou phase","title":"≤ 30 car.","detail":"≤ 80 car."}],"notes":"…"}',
  comparison: '{"layout":"comparison","title":"…","columns":[{"heading":"Option A","points":["…"]},{"heading":"Option B","points":["…"]}],"subtitle":"verdict en une phrase","notes":"…"}',
  quote: '{"layout":"quote","title":"rubrique","quote":{"text":"citation exacte du texte source","author":"auteur du texte source"},"notes":"…"}',
  chart: '{"layout":"chart","title":"titre-message","chart":{"kind":"bar|hbar|line|pie|doughnut","title":"titre du graphique","unit":"%|M€|…","labels":["A","B","C"],"series":[{"name":"Série","values":[1,2,3]}],"takeaway":"ce qu\'il faut retenir en ≤ 90 car."},"source":"…","notes":"…"}',
  table: '{"layout":"table","title":"…","table":{"headers":["Critère","A","B"],"rows":[["…","…","…"]]},"source":"…","notes":"…"}',
  closing: '{"layout":"closing","title":"message final","subtitle":"appel à l\'action","bullets":["2 à 4 prochaines étapes concrètes ≤ 80 car."],"notes":"…"}',
  sources: '{"layout":"sources","title":"Sources","bullets":[],"notes":""}',
};

export function slideSystemPrompt(): string {
  return `Tu rédiges UNE diapositive de présentation, avec la rigueur d'un consultant senior.
Tu réponds UNIQUEMENT par un objet JSON valide (une seule slide), sans texte autour.
"notes" = notes de l'orateur : 60 à 120 mots, à dire à l'oral, avec transition vers la slide suivante.`;
}

export function slideUserPrompt(o: {
  deckTitle: string;
  item: OutlineItem;
  index: number;
  total: number;
  outlineTitles: string[];
  tone: Tone;
  language: string;
  sourceText?: string;
  userInstruction?: string;
  previous?: string;
  imageLevel?: ImageLevel;
  visualStyle?: string;
}): string {
  const wantsImage = layoutWantsImage(o.item.layout, o.imageLevel ?? 'none');
  const shape = wantsImage ? LAYOUT_SHAPES[o.item.layout].replace(/,"notes":"…"\}$/, ',"imagePrompt":"…","notes":"…"}') : LAYOUT_SHAPES[o.item.layout];
  return `DECK : ${o.deckTitle}
PLAN : ${o.outlineTitles.map((t, i) => `${i + 1}. ${t}`).join(' | ')}
SLIDE ${o.index + 1}/${o.total} — titre prévu : « ${o.item.title} » — message clé : ${o.item.keyMessage}
LAYOUT À UTILISER : ${o.item.layout}
LANGUE : ${languageName(o.language)} — TON : ${o.tone}
${o.sourceText ? `\nTEXTE SOURCE (seule base pour chiffres/citations) :\n"""\n${o.sourceText.slice(0, 9000)}\n"""\n` : ''}${o.userInstruction ? `\nINSTRUCTION DE L'UTILISATEUR POUR CETTE SLIDE : ${o.userInstruction}\n` : ''}${o.previous ? `\nVERSION ACTUELLE (à améliorer) : ${o.previous}\n` : ''}
${HONESTY}
- Si les chiffres fiables manquent pour ce layout, remplace "layout" par "bullets" ou "two_column" et rédige qualitativement.
- Texte concis : jamais de paragraphe dans une puce.
${wantsImage ? `- IMAGE OBLIGATOIRE pour cette slide : ${IMAGE_PROMPT_RULES}${o.item.imagePrompt ? ` Base proposée par le plan : ${o.item.imagePrompt}` : ''}${o.visualStyle ? ` Direction artistique du deck à respecter : ${o.visualStyle}` : ''}\n` : ''}
FORMAT EXACT pour ce layout :
${shape}`;
}

export function repairSuffix(error: string): string {
  return `\n\nTA RÉPONSE PRÉCÉDENTE ÉTAIT INVALIDE : ${error}\nRenvoie uniquement le JSON corrigé, complet, conforme au FORMAT EXACT.`;
}
