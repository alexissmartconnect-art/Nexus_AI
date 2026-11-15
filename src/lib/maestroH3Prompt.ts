/**
 * Prompt vidéo Maestro + MiniMax Hailuo H3 : modèle scène par scène rempli
 * depuis l'histoire, les noms saisis et les images de référence. Le modèle
 * renvoie un plan JSON ; le code assemble le texte anglais du modèle, sans
 * inventer les champs manquants ni les noms.
 */
import { extractJson } from './deck/json';

export const MAESTRO_H3_SHOT_SEC_DEFAULT = 10;
export const MAESTRO_H3_SHOT_SEC_SHORT = 5;
export const MAESTRO_H3_MAX_CHARACTERS = 3;
export const MAESTRO_H3_DURATION_OPTIONS = [10, 15, 20, 30, 40, 50, 60, 90] as const;
export const MAESTRO_H3_SETTINGS_NOTE = 'Réglages Maestro : Director → Short Film, planification AI Faithful, Target duration = Window (prévois assez de fenêtres : 1 fenêtre ≈ 14 s est trop court). Dépose les mêmes images sur les fiches Cast, dans le même ordre (Picture 1, 2, 3).';
export const MAESTRO_H3_PLACEHOLDERS = {
  genreArtStyle: '[Genre + art style]',
  tone: '[tone]',
  mainLocation: '[Main location]',
  time: '[time]',
  lightingColors: '[lighting/colors]',
  weather: '[weather]',
  name1: '[NAME 1]',
  speciesType: '[species/type]',
  hairFace: '[fixed hair/face]',
  outfit: '[fixed outfit]',
  expression: '[usual expression]',
  name2: '[NAME 2]',
  name2Format: '[same format — 2-3 characters max per episode]',
  prop: '[PROP]',
  propDesc: '[short visual description]',
  belongsTo: '[NAME]',
  vehicle: '[VEHICLE]',
  intExt: 'INT./EXT.',
  place: '[PLACE]',
  nightDay: '[NIGHT/DAY]',
  shotLabel: '[SHOT]',
  shotType: '[Shot type: Medium shot / Close-up / Tracking shot from behind]',
  name: '[NAME]',
  physicalState: '[one simple physical state: sits / walks / stands next to]',
  setDetails: '[Set details + light]',
  action: '[ONE main action with a simple verb: places, opens, finds, puts, turns toward]',
  startState: '[Start = exact end state of the previous shot]',
  oneAction: '[ONE action]',
  transition: '[If the state changes, write the transition explicitly: stands up / steps off the bike / sits down]',
  endState: '[End state]',
  dialogueFirst: '[≤ 30 words for 10 s, ≤ 15 for 5 s]',
  dialogueMiddle: '[...]',
  finalShot: '[Stable final shot]',
  finalAction: '[Final action]',
  dialogueFinal: '[final line]',
} as const;

const P = MAESTRO_H3_PLACEHOLDERS;
const FILLER = /^(n\/?a|none|unknown|not specified|tbd|todo|à compléter|\.\.\.|…|-)$/i;
const HELD_OBJECT_RE = /\b(holding|holds|held|clutching|clutches|gripping|in (?:his|her|their) hand|tient|tenant|agrippe(?:r|é)?)\b/i;
const RISKY_VEHICLE_RE = /\b(roll(?:s|ing)?|ride[s]?|riding|driv(?:e|es|ing)|enfourche\w*|chevauch\w*|condui\w*|roul(?:e|er|ant)?)\b/i;
const VEHICLE_STEP_RE = /\b(mounts?|gets? on|sits? (?:down )?on|is seated|stops?|gets? off|steps? off|dismounts?|descends?|monte|est assis|s['’]arrête|descend)\b/i;

export function maestroH3ShotDuration(totalSec: number): 5 | 10 {
  const total = Math.max(5, Math.round(totalSec || 0));
  return total % 10 === 0 ? 10 : 5;
}

export function maestroH3BlockCount(totalSec: number): number {
  const total = Math.max(maestroH3ShotDuration(totalSec), Math.round(totalSec || 0));
  const shot = maestroH3ShotDuration(total);
  return Math.max(1, Math.round(total / shot));
}

export function maestroH3NormalizedTotal(totalSec: number): number {
  return maestroH3BlockCount(totalSec) * maestroH3ShotDuration(totalSec);
}

export function maestroH3MaxDialogueWords(shotSec: 5 | 10): number {
  return shotSec === 10 ? 30 : 15;
}

export function maestroH3Timecode(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function countDialogueWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function clean(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim().replace(/^["«“]+|["»”]+$/g, '').trim();
  return !s || FILLER.test(s) ? '' : s;
}

function slot(value: unknown, placeholder: string): string {
  return clean(value) || placeholder;
}

export interface MaestroH3Character {
  name?: string;
  speciesType?: string;
  hairFace?: string;
  outfit?: string;
  expression?: string;
  /** 1-based Picture N, uniquement si une image de référence est fournie. */
  picture?: number;
  locked?: boolean;
}

export interface MaestroH3Asset {
  name?: string;
  description?: string;
  belongsTo?: string;
}

export interface MaestroH3Scene {
  intExt?: string;
  place?: string;
  timeOfDay?: string;
  shotType?: string;
  name?: string;
  physicalState?: string;
  setDetails?: string;
  action?: string;
  startState?: string;
  transition?: string;
  endState?: string;
  dialogue?: string;
  dialogueTone?: string;
  finalShot?: string;
  finalAction?: string;
}

export interface MaestroH3Spec {
  genreArtStyle?: string;
  tone?: string;
  mainLocation?: string;
  time?: string;
  lightingColors?: string;
  weather?: string;
  characters?: MaestroH3Character[];
  props?: MaestroH3Asset[];
  vehicles?: MaestroH3Asset[];
  scenes?: MaestroH3Scene[];
}

export interface MaestroH3RosterCharacter {
  id: string;
  name: string;
  locked: boolean;
  speciesType: string;
  hairFace: string;
  outfit: string;
  expression: string;
  hasPicture: boolean;
}

export interface MaestroH3Appearance {
  speciesType: string;
  hairFace: string;
  outfit: string;
  expression: string;
}

export interface MaestroH3Result {
  prompt: string;
  warnings: string[];
  totalSec: number;
  shotSec: 5 | 10;
  blockCount: number;
  settingsNote: string;
  model?: string;
}

export function newMaestroH3RosterCharacter(id: string): Omit<MaestroH3RosterCharacter, 'hasPicture'> {
  return { id, name: '', locked: false, speciesType: '', hairFace: '', outfit: '', expression: '' };
}

export function appearanceIsEmpty(c: Pick<MaestroH3Appearance, keyof MaestroH3Appearance> | MaestroH3RosterCharacter | MaestroH3Character): boolean {
  return !clean(c.speciesType) && !clean(c.hairFace) && !clean(c.outfit) && !clean(c.expression);
}

export function appearanceCard(c: MaestroH3Character | MaestroH3RosterCharacter): string {
  return [clean(c.speciesType), clean(c.hairFace), clean(c.outfit), clean(c.expression)].filter(Boolean).join(', ');
}

/** Auto-description : image présente, perso non verrouillé, fiche d'apparence encore vide. */
export function shouldAutoDescribeAppearance(c: { locked: boolean; hasPicture: boolean } & Partial<MaestroH3Appearance>): boolean {
  return !!c.hasPicture && !c.locked && appearanceIsEmpty(c);
}

/** Re-décrire : image présente et perso non verrouillé (même si la fiche est déjà remplie). */
export function canRedescribeAppearance(c: { locked: boolean; hasPicture: boolean }): boolean {
  return !!c.hasPicture && !c.locked;
}

export function resolveRosterName(raw: unknown, rosterNames: string[]): string {
  const value = clean(raw);
  if (!rosterNames.length) return '';
  if (!value) return '';
  const hit = rosterNames.find((n) => n.toLowerCase() === value.toLowerCase());
  return hit || '';
}

export function characterLabel(c: MaestroH3Character, index: number): string {
  const name = slot(c.name, index === 0 ? P.name1 : index === 1 ? P.name2 : P.name);
  return c.picture && c.picture > 0 ? `${name} (Picture ${c.picture})` : name;
}

function formatCharacter(c: MaestroH3Character | undefined, index: number): string {
  if (index === 1 && !c) {
    return `- ${P.name2}: ${P.name2Format}`;
  }
  const row = c || {};
  const looks = `${slot(row.speciesType, P.speciesType)}, ${slot(row.hairFace, P.hairFace)}, ${slot(row.outfit, P.outfit)}, ${slot(row.expression, P.expression)}`;
  const standing = clean(row.name) || !appearanceIsEmpty(row) ? ' Remains standing in every shot unless a transition is written.' : '';
  return `- ${characterLabel(row, index)}: ${looks}.${standing}`;
}

function formatAsset(kind: 'prop' | 'vehicle', a: MaestroH3Asset | undefined): string {
  const name = slot(a?.name, kind === 'prop' ? P.prop : P.vehicle);
  return `- ${name}: ${slot(a?.description, P.propDesc)}, belongs to ${slot(a?.belongsTo, P.belongsTo)}.`;
}

function normalizeIntExt(v: unknown): string {
  const s = clean(v).toUpperCase().replace(/\s+/g, '');
  if (s === 'INT.' || s === 'INT') return 'INT.';
  if (s === 'EXT.' || s === 'EXT') return 'EXT.';
  if (s === 'INT./EXT.' || s === 'INT/EXT' || s === 'INT./EXT' || s === 'INT/EXT.') return 'INT./EXT.';
  return P.intExt;
}

function dialogueLine(scene: MaestroH3Scene | undefined, kind: 'first' | 'middle' | 'last', shotSec: 5 | 10, warnings: string[], index: number): string {
  const tone = slot(scene?.dialogueTone, P.tone);
  const empty = kind === 'first' ? P.dialogueFirst : kind === 'last' ? P.dialogueFinal : P.dialogueMiddle;
  const line = clean(scene?.dialogue);
  if (!line) return `Dialogue (French, ${tone}): "${empty}"`;
  const max = maestroH3MaxDialogueWords(shotSec);
  const words = countDialogueWords(line);
  if (words > max) warnings.push(`Plan ${index + 1} : dialogue à ${words} mots (maximum ${max} pour ${shotSec} s).`);
  return `Dialogue (French, ${tone}): "${line}"`;
}

function sceneHeading(scene: MaestroH3Scene | undefined, start: number, end: number, kind: 'first' | 'middle' | 'last'): string {
  const when = kind === 'first' ? slot(scene?.timeOfDay, P.nightDay) : slot(scene?.timeOfDay, kind === 'last' ? P.nightDay : P.shotLabel);
  return `[${maestroH3Timecode(start)} - ${maestroH3Timecode(end)}] ${normalizeIntExt(scene?.intExt)} ${slot(scene?.place, P.place)} - ${when}`;
}

function appearanceReminder(characters: MaestroH3Character[]): string {
  const bits = characters.map((c, i) => {
    const looks = appearanceCard(c);
    return looks ? `${characterLabel(c, i)}: ${looks}` : '';
  }).filter(Boolean);
  return bits.length ? `Appearance: ${bits.join('; ')}.` : '';
}

function repeatPlaceAndLook(scene: MaestroH3Scene | undefined, characters: MaestroH3Character[], fallbackPlace: string): string {
  const place = slot(scene?.place || fallbackPlace, P.place);
  const looks = appearanceReminder(characters);
  return looks ? `Place: ${place}. ${looks}` : `Place: ${place}.`;
}

function warnPhysicalContract(scene: MaestroH3Scene | undefined, index: number, warnings: string[]): void {
  const blob = [scene?.startState, scene?.physicalState, scene?.action, scene?.transition, scene?.endState, scene?.finalAction, scene?.setDetails].map(clean).filter(Boolean).join(' ');
  if (!blob) return;
  if (HELD_OBJECT_RE.test(blob)) {
    warnings.push(`Plan ${index + 1} : objet décrit comme tenu — écris plutôt une action (places, opens, puts, looks at), objet posé.`);
  }
  if (RISKY_VEHICLE_RE.test(blob) && !VEHICLE_STEP_RE.test(blob)) {
    warnings.push(`Plan ${index + 1} : trajet en véhicule incomplet — écris les transitions (monte, est assis pendant que le véhicule avance, s'arrête, descend).`);
  }
}

/** Recopie la Fin d'un bloc dans le Début du suivant si celui-ci est vide (continuité, pas d'invention). */
export function enforceSceneContinuity(scenes: MaestroH3Scene[]): MaestroH3Scene[] {
  return scenes.map((scene, i) => {
    const previous = i > 0 ? scenes[i - 1] : undefined;
    const prevEnd = clean(previous?.endState) || clean(previous?.physicalState);
    const startState = clean(scene.startState) || prevEnd;
    return startState ? { ...scene, startState } : { ...scene };
  });
}

function mergeAppearance(base: MaestroH3Appearance, incoming?: Partial<MaestroH3Appearance>, locked?: boolean): MaestroH3Appearance {
  if (locked) return base;
  return {
    speciesType: base.speciesType || clean(incoming?.speciesType),
    hairFace: base.hairFace || clean(incoming?.hairFace),
    outfit: base.outfit || clean(incoming?.outfit),
    expression: base.expression || clean(incoming?.expression),
  };
}

/**
 * Les noms viennent uniquement de la fiche saisie par l'utilisateur.
 * Une apparence déjà remplie ou verrouillée n'est pas écrasée par le modèle.
 */
export function mergeRosterIntoSpec(spec: MaestroH3Spec, roster?: MaestroH3RosterCharacter[]): MaestroH3Spec {
  const list = (roster || []).slice(0, MAESTRO_H3_MAX_CHARACTERS);
  const llmChars = Array.isArray(spec.characters) ? spec.characters : [];
  const llmAppearanceFor = (row: MaestroH3RosterCharacter, i: number): MaestroH3Character | undefined => {
    const ownName = clean(row.name);
    if (ownName) {
      const named = llmChars.find((c) => resolveRosterName(c.name, [ownName]));
      if (named) return named;
    }
    const byIndex = llmChars[i];
    // Une fiche dont le nom n'est pas celui de l'utilisateur n'est pas une source d'apparence.
    if (byIndex && !clean(byIndex.name)) return byIndex;
    return undefined;
  };
  let picture = 0;
  const characters: MaestroH3Character[] = list.length
    ? list.map((row, i) => {
      const appearance = mergeAppearance(
        { speciesType: clean(row.speciesType), hairFace: clean(row.hairFace), outfit: clean(row.outfit), expression: clean(row.expression) },
        llmAppearanceFor(row, i),
        row.locked,
      );
      return {
        name: clean(row.name),
        ...appearance,
        locked: row.locked,
        picture: row.hasPicture ? ++picture : undefined,
      };
    })
    : llmChars.slice(0, MAESTRO_H3_MAX_CHARACTERS).map((c) => ({
      ...c,
      name: '',
      picture: undefined,
    }));
  const names = characters.map((c) => clean(c.name)).filter(Boolean);
  const bindName = (raw: unknown) => resolveRosterName(raw, names);
  const bindAsset = (a: MaestroH3Asset): MaestroH3Asset => ({ ...a, belongsTo: bindName(a.belongsTo) });
  const scenes = (Array.isArray(spec.scenes) ? spec.scenes : []).map((scene) => ({
    ...scene,
    name: bindName(scene.name),
  }));
  return {
    ...spec,
    characters,
    props: (spec.props || []).map(bindAsset),
    vehicles: (spec.vehicles || []).map(bindAsset),
    scenes: enforceSceneContinuity(scenes),
  };
}

function sceneBody(scene: MaestroH3Scene | undefined, kind: 'first' | 'middle' | 'last', characters: MaestroH3Character[], fallbackPlace: string): string {
  const repeat = repeatPlaceAndLook(scene, characters, fallbackPlace);
  const start = slot(scene?.startState || (kind === 'first' ? scene?.physicalState : ''), kind === 'first' ? (clean(scene?.physicalState) ? clean(scene?.physicalState) : P.startState) : P.startState);
  const action = slot(kind === 'last' ? (scene?.finalAction || scene?.action) : scene?.action, kind === 'first' ? P.action : kind === 'last' ? P.finalAction : P.oneAction);
  const end = slot(scene?.endState, P.endState);
  if (kind === 'first') {
    return `${slot(scene?.shotType, P.shotType)}. ${slot(scene?.name, P.name)} ${slot(scene?.physicalState, P.physicalState)}. ${slot(scene?.setDetails, P.setDetails)}. ${repeat} Start: ${start}. Action: ${action}. End: ${end}.`;
  }
  if (kind === 'last') {
    const trans = clean(scene?.transition);
    const transBit = trans ? ` ${trans}.` : '';
    return `${slot(scene?.finalShot || scene?.shotType, P.finalShot)}. ${repeat} Start: ${start}. Action: ${action}.${transBit} End: ${end}. Fade to black.`;
  }
  const trans = clean(scene?.transition);
  const transBit = trans ? ` ${trans}.` : ` ${P.transition}.`;
  return `Start: ${start}. Action: ${action}.${transBit} ${repeat} End: ${end}.`;
}

/** Assemble le prompt anglais du modèle. Les champs vides restent des placeholders, jamais inventés. */
export function composeMaestroH3Prompt(spec: MaestroH3Spec, totalSec: number, roster?: MaestroH3RosterCharacter[]): MaestroH3Result {
  const merged = mergeRosterIntoSpec(spec, roster);
  const warnings: string[] = [];
  const shotSec = maestroH3ShotDuration(totalSec);
  const blocks = maestroH3BlockCount(totalSec);
  const total = maestroH3NormalizedTotal(totalSec);
  if (Math.round(totalSec || 0) !== total) {
    warnings.push(`Durée ajustée à ${total} s pour des blocs de ${shotSec} s (${blocks} plan(s)).`);
  }

  if ((roster || []).length > MAESTRO_H3_MAX_CHARACTERS || (spec.characters || []).length > MAESTRO_H3_MAX_CHARACTERS) {
    warnings.push(`Au plus ${MAESTRO_H3_MAX_CHARACTERS} personnages par épisode : les suivants sont ignorés.`);
  }
  const displayChars = (merged.characters || []).slice(0, MAESTRO_H3_MAX_CHARACTERS);
  const charLines = [
    formatCharacter(displayChars[0], 0),
    formatCharacter(displayChars[1], 1),
    ...displayChars.slice(2).map((c, i) => formatCharacter(c, i + 2)),
  ];

  const scenes = Array.isArray(merged.scenes) ? merged.scenes.slice(0, blocks) : [];
  if (scenes.length && scenes.length !== blocks) {
    warnings.push(`Nombre de plans (${scenes.length}) différent de la durée (${blocks} blocs de ${shotSec} s). Cases manquantes laissées en placeholder.`);
  }
  while (scenes.length < blocks) scenes.push({});
  scenes.forEach((scene, i) => warnPhysicalContract(scene, i, warnings));

  const fallbackPlace = clean(merged.mainLocation);
  const style = `STYLE & GLOBAL RULES:
${slot(merged.genreArtStyle, P.genreArtStyle)}, ${slot(merged.tone, P.tone)}. ${slot(merged.mainLocation, P.mainLocation)} at ${slot(merged.time, P.time)}, ${slot(merged.lightingColors, P.lightingColors)}, ${slot(merged.weather, P.weather)}, subtle film grain, moody shadows.
CRITICAL CONSISTENCY: Maintain strict visual continuity and physical logic across all shots. Each scene must advance the story linearly with zero repeated actions or duplicate angles.`;

  const assets = `CHARACTER & ASSETS:
${charLines.join('\n')}
${formatAsset('prop', merged.props?.[0])}
${formatAsset('vehicle', merged.vehicles?.[0])}`;

  const breakdown = scenes.map((scene, i) => {
    const kind: 'first' | 'middle' | 'last' = blocks === 1 ? 'last' : i === 0 ? 'first' : i === blocks - 1 ? 'last' : 'middle';
    const start = i * shotSec;
    const end = start + shotSec;
    if (blocks === 1) {
      const repeat = repeatPlaceAndLook(scene, displayChars, fallbackPlace);
      return `${sceneHeading(scene, start, end, 'first')}
${slot(scene?.shotType, P.shotType)}. ${slot(scene?.name, P.name)} ${slot(scene?.physicalState, P.physicalState)}. ${slot(scene?.setDetails, P.setDetails)}. ${repeat} Start: ${slot(scene?.startState || scene?.physicalState, P.startState)}. Action: ${slot(scene?.finalAction || scene?.action, P.action)}. End: ${slot(scene?.endState, P.endState)}. Fade to black.
${dialogueLine(scene, 'last', shotSec, warnings, i)}`;
    }
    return `${sceneHeading(scene, start, end, kind)}
${sceneBody(scene, kind, displayChars, fallbackPlace)}
${dialogueLine(scene, kind, shotSec, warnings, i)}`;
  }).join('\n\n');

  const prompt = `${style}

${assets}

SCENE-BY-SCENE BREAKDOWN (${String(total).padStart(2, '0')} SECONDS TOTAL):

${breakdown}`;

  return { prompt, warnings, totalSec: total, shotSec, blockCount: blocks, settingsNote: MAESTRO_H3_SETTINGS_NOTE };
}

export function emptyMaestroH3Prompt(totalSec = 60): MaestroH3Result {
  return composeMaestroH3Prompt({}, totalSec);
}

export const MAESTRO_H3_PREFILL_SYSTEM = `Tu prépares un prompt vidéo Maestro / MiniMax Hailuo H3 à partir d'une HISTOIRE et des FICHES PERSONNAGES fournies. Renvoie EXCLUSIVEMENT un objet JSON (ni Markdown ni commentaire) :
{"genreArtStyle":"","tone":"","mainLocation":"","time":"","lightingColors":"","weather":"",
 "characters":[{"speciesType":"","hairFace":"","outfit":"","expression":""}],
 "props":[{"name":"","description":"","belongsTo":""}],
 "vehicles":[{"name":"","description":"","belongsTo":""}],
 "scenes":[{"intExt":"INT. ou EXT. ou INT./EXT.","place":"","timeOfDay":"NIGHT ou DAY","shotType":"Medium shot / Close-up / Tracking shot from behind","name":"nom EXACT d'une fiche fournie, sinon vide","physicalState":"stands / walks / stands next to… (debout par défaut)","setDetails":"décor et lumière","action":"UN seul verbe d'action","startState":"état exact de fin du plan précédent","transition":"stands up / steps off the bike / sits down si l'état change, sinon vide","endState":"état stable en fin de plan","dialogue":"réplique EXACTE en français, sans guillemets","dialogueTone":"ton","finalShot":"uniquement le dernier plan : cadrage final stable","finalAction":"uniquement le dernier plan : action finale"}]}
Règles :
- Les NOMS de personnages sont ceux des fiches fournies, repris TEL QUELS. N'invente aucun nom. Si le nom n'est pas fourni, laisse le champ name vide (le code écrira [NAME]).
- Tout le reste vient de l'histoire et des fiches. N'invente ni lieu, ni réplique, ni objet, ni véhicule, ni apparence. Une information absente → chaîne vide (le code laissera un placeholder).
- N'écrase pas une apparence déjà remplie ou verrouillée : laisse ces champs vides pour que le code conserve la fiche.
- Au plus 2 ou 3 personnages par épisode, et par plan.
- Exactement le nombre de scènes demandé. Blocs de 10 s (ou 5 s si la durée l'impose), contigus, une seule action principale par plan.
- Format physique Début / Action / Fin : startState du plan N+1 = endState du plan N. Un perso qui reste debout est écrit « standing » dans les deux. Le dernier plan se termine par un fondu au noir (le code ajoute « Fade to black »).
- Objets POSÉS (on the desk, on the crate), jamais tenus comme un état : écris « places », « puts down », « looks at ». Pas de holding / clutched / in his hand.
- Trajet en véhicule : chaque étape est explicite (mounts, is seated while the vehicle moves, stops, steps off). N'écris pas ride, drive, roll, enfourcher, chevaucher, conduire. Une moto déjà garée reste l'option la plus sûre.
- Accessoires rattachés au propriétaire (belongsTo = nom exact de la fiche : « the motorcycle of Kwark »). Jamais un accessoire comme acteur.
- Répète le lieu (place) dans chaque scène. Persos debout par défaut. Évite accroupi, à genoux, assis, allongé (une chute indispensable = une seule transition finale). Un perso qui disparaît ne revient pas.
- Descriptions, lieux, tons et actions en ANGLAIS. Dialogues uniquement en français, copiés MOT POUR MOT depuis l'histoire, ≤ 30 mots pour 10 s, ≤ 15 mots pour 5 s. N'écris jamais « (français) » dans le texte.
- intExt parmi : INT., EXT., INT./EXT.`;

export const MAESTRO_H3_VISION_SYSTEM = `Tu décris l'apparence FIXE du personnage visible sur l'image de référence, pour une fiche Maestro / H3. Renvoie EXCLUSIVEMENT un objet JSON (ni Markdown ni commentaire) :
{"speciesType":"","hairFace":"","outfit":"","expression":""}
Règles :
- Décris seulement ce qui est visible, en ANGLAIS, de façon courte et stable (cheveux/visage, tenue, type, expression habituelle).
- N'invente aucun nom et n'ajoute pas de champ name.
- Un détail invisible → chaîne vide. Pas de lieu, pas d'action, pas d'histoire.`;

export function buildMaestroH3PrefillUser(story: string, totalSec: number, roster?: MaestroH3RosterCharacter[]): string {
  const shot = maestroH3ShotDuration(totalSec);
  const blocks = maestroH3BlockCount(totalSec);
  const total = maestroH3NormalizedTotal(totalSec);
  const cards = (roster || []).slice(0, MAESTRO_H3_MAX_CHARACTERS).map((c, i) => {
    const name = clean(c.name) || '(aucun nom saisi — laisse name vide)';
    const pic = c.hasPicture ? `Picture ${i + 1}` : 'sans image';
    const looks = appearanceCard(c) || (c.locked ? 'apparence verrouillée (ne pas modifier)' : 'apparence vide, tu peux la remplir depuis l\'histoire si elle y figure, sinon laisse vide');
    return `${i + 1}. ${name} (${pic}) — ${looks}${c.locked ? ' [verrouillé]' : ''}`;
  });
  const rosterBlock = cards.length
    ? `FICHES PERSONNAGES (noms à reprendre TEL QUELS, jamais en inventer d'autres) :\n${cards.join('\n')}`
    : 'FICHES PERSONNAGES : aucune. Laisse tous les noms vides.';
  return `HISTOIRE :\n${story.trim()}\n\n${rosterBlock}\n\nDurée totale : ${total} s. Exactement ${blocks} scènes de ${shot} s. Dialogues en français, au plus ${maestroH3MaxDialogueWords(shot)} mots par réplique.\nRenvoie uniquement le JSON.`;
}

export function parseMaestroH3Prefill(raw: string, totalSec: number, roster?: MaestroH3RosterCharacter[]): MaestroH3Result {
  const { value } = extractJson<MaestroH3Spec>(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Plan Maestro H3 inattendu (JSON invalide).');
  if (value.scenes !== undefined && !Array.isArray(value.scenes)) throw new Error('Plan Maestro H3 inattendu (scènes manquantes).');
  if (value.characters !== undefined && !Array.isArray(value.characters)) value.characters = [];
  return composeMaestroH3Prompt(value, totalSec, roster);
}

export type MaestroH3Llm = (a: { model: string; system: string; user: string; signal?: AbortSignal; images?: string[] }) => Promise<string>;

/** Essaie chaque modèle dans l'ordre (gratuits d'abord) ; premier JSON valide gagne. */
export async function prefillMaestroH3FromStory(o: {
  llm: MaestroH3Llm;
  models: string[];
  story: string;
  totalSec: number;
  roster?: MaestroH3RosterCharacter[];
  signal?: AbortSignal;
}): Promise<MaestroH3Result> {
  if (!o.story.trim()) throw new Error('Écris ou génère d’abord l’histoire.');
  const errors: string[] = [];
  for (const model of o.models) {
    if (o.signal?.aborted) throw new Error('Remplissage annulé.');
    try {
      const raw = await o.llm({ model, system: MAESTRO_H3_PREFILL_SYSTEM, user: buildMaestroH3PrefillUser(o.story, o.totalSec, o.roster), signal: o.signal });
      return { ...parseMaestroH3Prefill(raw, o.totalSec, o.roster), model };
    } catch (e) { errors.push(`${model} : ${e instanceof Error ? e.message : String(e)}`); }
  }
  throw new Error(`Aucun modèle n'a pu remplir le prompt Maestro H3. ${errors.join(' · ')}`);
}

function parseAppearance(raw: string): MaestroH3Appearance {
  const { value } = extractJson<Partial<MaestroH3Appearance>>(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Description d\'apparence inattendue (JSON invalide).');
  return {
    speciesType: clean(value.speciesType),
    hairFace: clean(value.hairFace),
    outfit: clean(value.outfit),
    expression: clean(value.expression),
  };
}

/** Vision : décrit l'apparence depuis l'image. N'invente pas de nom. Image non conservée par cette fonction. */
export async function describeMaestroH3Appearance(o: {
  llm: MaestroH3Llm;
  models: string[];
  imageDataUrl: string;
  characterName?: string;
  signal?: AbortSignal;
}): Promise<MaestroH3Appearance & { model?: string }> {
  if (!o.imageDataUrl) throw new Error('Ajoute d’abord une image de référence.');
  const name = clean(o.characterName);
  const user = name
    ? `Décris l'apparence fixe du personnage nommé « ${name} » visible sur l'image. N'utilise ce nom que comme contexte, ne le renvoie pas.`
    : 'Décris l\'apparence fixe du personnage visible sur l\'image.';
  const errors: string[] = [];
  for (const model of o.models) {
    if (o.signal?.aborted) throw new Error('Description annulée.');
    try {
      const raw = await o.llm({ model, system: MAESTRO_H3_VISION_SYSTEM, user, images: [o.imageDataUrl], signal: o.signal });
      return { ...parseAppearance(raw), model };
    } catch (e) { errors.push(`${model} : ${e instanceof Error ? e.message : String(e)}`); }
  }
  throw new Error(`Aucun modèle n'a pu décrire l'image. ${errors.join(' · ')}`);
}
