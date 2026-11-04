/**
 * « Roue à buzz » — studio de sketchs 9:16 (concept HOTDUCK, généralisé).
 *
 * Principe : on verrouille un casting (identité figée répétée dans CHAQUE prompt),
 * on tire une situation au hasard (roues verrouillables), on écrit un scénario en
 * N plans de 5 s (beats : setup → faille → escalade → rupture → twist → punchline),
 * puis on produit un prompt par plan AU FORMAT OFFICIEL du moteur choisi via le
 * calibreur vérifié (videoPromptFormats). Aucun format inventé : les validateurs
 * LTX / H3 ci-dessous reprennent les guides officiels des éditeurs.
 *
 * Module pur : pas de réseau, pas de React. Le RNG est injectable (testable).
 */
import { buildModelPrompt, type CameraMove, type FormatInput, type MotionStrength } from './videoPromptFormats';

/* ────────────────────────────────────────────────────────────────────────────
   CASTING VERROUILLÉ — la phrase d'identité ne change jamais (sauf la tenue).
   C'est elle qui empêche la dérive du personnage d'un plan à l'autre.
   ──────────────────────────────────────────────────────────────────────────── */
export interface BuzzOutfit { id: string; name: string; emoji: string; look: string; lookShort: string; }
export interface BuzzCast {
  id: string; name: string; emoji: string; tagline: string;
  /** Identité complète (H3 / images). */ lock: string;
  /** Identité courte (LTX, pour rester sous ~200 mots). */ lockShort: string;
  personality: string; catchphrases: string[]; voiceDesc: string;
  outfits: BuzzOutfit[];
}

export const BUZZ_CASTS: BuzzCast[] = [
  {
    id: 'hotduck', name: 'HOTDUCK', emoji: '🦆', tagline: 'Le canard qui n’a jamais tort.',
    lock: 'HOTDUCK, an adult anthropomorphic duck, stocky and broad-shouldered, pitch-black plumage, a tall spiky purple mohawk, a very wide flat orange bill whose corners turn down in a permanent scowl, a heavy black brow ridge overhanging large white eyeballs with small amber-brown irises, warm orange-brown feathers at the throat',
    lockShort: 'a black-feathered duck with a tall purple mohawk, a wide orange bill turned down at the corners, heavy brows over big white eyes',
    personality: 'Colérique, orgueilleux, refuse d’admettre la moindre erreur. Parle par phrases courtes. Ne sourit jamais.',
    catchphrases: ['C’est calculé.', 'Je gère.', 'Rien à signaler.', 'Ça s’est passé comme prévu.'],
    voiceDesc: 'deep, low-pitched, slightly raspy male voice with a dry, unimpressed delivery',
    outfits: [
      { id: 'biker', name: 'Biker', emoji: '🏍️', look: 'a black studded leather biker jacket with spikes on the shoulder epaulettes and a HOTDUCK patch on the chest, a black tee, studded leather trousers, studded fingerless gloves and heavy black engineer boots', lookShort: 'a black studded leather biker jacket, studded gloves and heavy boots' },
      { id: 'costard', name: 'Costard', emoji: '🕴️', look: 'a sharply tailored charcoal-black three-piece suit over a black shirt and a narrow black tie, black leather gloves and a shoulder-holster harness under the jacket', lookShort: 'a charcoal-black three-piece suit, narrow black tie and black leather gloves' },
      { id: 'wod', name: 'WOD Warrior', emoji: '🏋️', look: 'a tight black WOD WARRIOR tank top, a wide black lifting belt, black knee sleeves, fingerless lifting gloves and black-and-orange training shoes', lookShort: 'a black WOD WARRIOR tank top, lifting belt and knee sleeves' },
      { id: 'face', name: 'Face caméra', emoji: '🦆', look: 'bare plumage, head-and-shoulders framing, no clothing visible', lookShort: 'bare plumage, head-and-shoulders framing' },
    ],
  },
  {
    id: 'curly', name: 'CURLY', emoji: '🦆', tagline: 'Il filme tout. Toujours au pire moment.',
    lock: 'CURLY, an adult anthropomorphic duck, slim build, a dense cloud of glossy brown curls swallowing his head, a smooth orange bill, dark amber eyes behind black rectangular sunglasses, a black sports headband with a small orange swoosh, light brown feathered cheeks',
    lockShort: 'a duck with a dense cloud of curly brown hair, a smooth orange bill, black sunglasses pushed into a sports headband, a slim build',
    personality: 'Surexcité, toujours de bonne humeur, filme tout et poste avant d’avoir réfléchi. Adore la gêne des autres.',
    catchphrases: ['Attends… attends, je filme.', 'C’est déjà en ligne.', 'Franchement, bravo.', 'On refait ?'],
    voiceDesc: 'bright, fast, enthusiastic young male voice, slightly breathy',
    outfits: [
      { id: 'street', name: 'Streetwear', emoji: '😎', look: 'a black track jacket with three white stripes and a white trefoil logo over a black top, black skinny jeans and black-and-orange high-top sneakers', lookShort: 'a black track jacket with three white stripes, black jeans and high-top sneakers' },
      { id: 'gamer', name: 'Gamer', emoji: '🎮', look: 'the same black track jacket and black jeans, worn loose, slouched on a beanbag with a game controller in his gloved hands', lookShort: 'a black track jacket and black jeans, slouched with a game controller' },
    ],
  },
];

/* ────────────────────────────────────────────────────────────────────────────
   ROUES — chaque option porte un nom FR (affichage) + une description EN (prompts).
   ──────────────────────────────────────────────────────────────────────────── */
export interface WheelOption { id: string; name: string; emoji: string; desc: string; light?: string; where?: string; }
export interface SituationOption extends WheelOption { act: string; poses: Record<string, string>; }
export interface TwistOption extends WheelOption { tw: string; beat: string; }
export interface ToneOption extends WheelOption { tone: string; }

export const BUZZ_LIEUX: WheelOption[] = [
  { id: 'gym', name: 'Salle de sport', emoji: '🏋️', where: 'à la salle de sport', desc: 'a bare CrossFit box with black rubber flooring, stacked kettlebells, chalk dust hanging in the air and metal racks along the wall', light: 'cold white LED tubes overhead casting hard shadows' },
  { id: 'gamer', name: 'Chambre gamer', emoji: '🎮', where: 'dans sa chambre', desc: 'a small bedroom lit by a purple LED strip, a big TV showing a football game, game posters taped to the wall, empty cans and crisp packets on the carpet', light: 'a cool purple LED strip plus the hard glow of the TV screen' },
  { id: 'alley', name: 'Ruelle la nuit', emoji: '🌧️', where: 'dans une ruelle', desc: 'a narrow cobbled back alley at night with wet stone, a single flickering neon sign and steam rising from a grate', light: 'one flickering magenta neon and wet reflections on the cobbles' },
  { id: 'garage', name: 'Garage moto', emoji: '🏍️', where: 'dans le garage', desc: 'a cluttered motorbike garage with a half-dismantled chopper, oil drums, a tool board and a single swinging bulb', light: 'a single warm swinging bulb with deep shadows' },
  { id: 'studio', name: 'Studio photo', emoji: '📸', where: 'en studio photo', desc: 'a photo studio with a seamless black backdrop, a softbox, a c-stand and cables taped to the concrete floor', light: 'one large softbox from the left and black negative fill on the right' },
  { id: 'bakery', name: 'Boulangerie', emoji: '🥖', where: 'à la boulangerie', desc: 'a small Parisian bakery with a zinc counter, stacked baguettes and a pastry case glowing under warm lamps', light: 'warm tungsten display lamps with a soft falloff' },
  { id: 'laundry', name: 'Laverie', emoji: '🧺', where: 'à la laverie', desc: 'a 24-hour laundromat with rows of front-loading machines, a plastic chair and detergent boxes on a shelf', light: 'green-white fluorescent tubes giving flat, even light' },
  { id: 'office', name: 'Open space', emoji: '💼', where: 'au bureau', desc: 'a sterile open-plan office with grey desks, a loud photocopier and a dying ficus', light: 'flat office ceiling panels with a greenish cast' },
];

export const BUZZ_SITUATIONS: SituationOption[] = [
  { id: 'kettlebell', name: 'Kettlebell trop lourde', emoji: '🏋️', act: 'soulève une kettlebell beaucoup trop lourde', desc: 'heaves a chrome kettlebell that is far too heavy and loses his grip on it', poses: {
    calm: 'plants both boots in front of a row of kettlebells, rolls his shoulders and cracks his neck, chest out',
    doubt: 'grips the heaviest kettlebell, lifts it ten centimetres, and it sinks back to the floor with a dull clang while he checks whether anyone saw',
    panic: 'heaves again, boots skidding on the rubber floor, the kettlebell barely lifting, his mohawk trembling',
    crash: 'loses the handle and the kettlebell drops straight onto his own foot; he freezes, bill open, one eye twitching',
    twist: '', end: 'stares into the lens, deadpan, then very slowly raises one gloved finger to his own bill in a shushing gesture' } },
  { id: 'phone', name: 'Le téléphone sonne', emoji: '📱', act: 'reçoit un appel en pleine séance photo', desc: 'answers a call on speaker in the middle of a photoshoot', poses: {
    calm: 'holds a cold pose under the softbox, chin down, eyes narrowed, while the photographer circles him',
    doubt: 'a ringtone buzzes from his jacket; he ignores it, it rings again, louder, and the photographer lowers the camera',
    panic: 'the phone keeps buzzing across the concrete floor while he tries to hold the pose, one eye twitching',
    crash: 'the call connects on speaker and an older woman’s voice asks whether he has eaten; the studio goes completely silent',
    twist: '', end: 'hangs up with one gloved finger, straightens his jacket and stares into the lens, deadpan' } },
  { id: 'door', name: 'La porte qui grince', emoji: '🚪', act: 'ouvre une porte qui grince atrocement', desc: 'opens a shrieking door in a completely silent room', poses: {
    calm: 'pushes the heavy glass door of the laundromat, chin high, ready to walk in',
    doubt: 'the hinge shrieks; he freezes with the door half open, eyes sliding toward the room',
    panic: 'tries to slip through the gap while the hinge shrieks louder with every centimetre and every customer turns',
    crash: 'the door slams shut behind him and the whole row of dryers beeps at once',
    twist: '', end: 'stands very still among the machines and stares into the lens, deadpan' } },
  { id: 'puddle', name: 'La flaque', emoji: '💧', act: 'glisse sur une flaque dans le parking', desc: 'slips on a wet patch in an underground car park and lands flat on his back', poses: {
    calm: 'crosses the underground car park in a three-piece suit, umbrella closed, steps confident',
    doubt: 'notices a dark patch of water ahead, hesitates, and steps around it with exaggerated care',
    panic: 'his second step lands on an invisible slick and his legs shoot out from under him',
    crash: 'lands flat on his back and the umbrella pops open on impact like a flower',
    twist: '', end: 'lies there, umbrella open above him, and gives the lens a slow, dignified thumbs-up' } },
  { id: 'sneeze', name: 'L’éternuement', emoji: '🤧', act: 'éternue sur le gâteau d’anniversaire', desc: 'sneezes violently over a birthday cake on a bakery counter', poses: {
    calm: 'stands at the bakery counter holding a small birthday cake, extremely serious',
    doubt: 'his bill twitches, his eyes water, one glove comes up as he tries to hold it in',
    panic: 'turns away too late, cheeks puffing, the cake tilting in his grip',
    crash: 'sneezes with full force and icing and candles fly across the shop window',
    twist: '', end: 'wipes his bill with one glove and stares into the lens, deadpan, candle smoke curling around him' } },
  { id: 'paper', name: 'Le papier coincé', emoji: '🧻', act: 'traîne une bande de papier toilette au pied', desc: 'drags a long strip of toilet paper through a silent open-plan office', poses: {
    calm: 'strides down the office corridor, laptop under one arm, jacket perfect',
    doubt: 'feels a tug at his heel and glances down at nothing in particular',
    panic: 'the strip unrolls behind him past desk after desk and colleagues turn one by one',
    crash: 'it catches on a chair, snaps taut and yanks him into a full spin',
    twist: '', end: 'gathers the whole strip in one gloved hand and stares into the lens, deadpan' } },
  { id: 'mic', name: 'Le micro ouvert', emoji: '🎤', act: 'parle dans un micro resté ouvert', desc: 'leans into a live radio microphone and says exactly the wrong thing', poses: {
    calm: 'leans into a studio microphone, headphones on, gesturing like a professional',
    doubt: 'checks the ON AIR sign, shrugs, leans back, and the interview wraps',
    panic: 'mutters a private opinion and hears his own voice boom out of the studio speakers',
    crash: 'the engineer’s hand hovers over the fader while the whole studio freezes',
    twist: '', end: 'slides the headphones off one ear and stares into the lens, deadpan' } },
  { id: 'selfie', name: 'Le selfie au miroir', emoji: '🪞', act: 'pose devant le miroir pendant qu’un rack s’écroule', desc: 'poses for a mirror selfie while an entire plate rack collapses behind him', poses: {
    calm: 'poses in front of the gym mirror, flexing one arm, chin lifted',
    doubt: 'adjusts the phone angle, steps back, and his boot catches the base of a plate rack',
    panic: 'the rack wobbles, plates sliding, his reflection watching in horror',
    crash: 'every plate in the rack slams down in a cascade of iron while he holds the pose',
    twist: '', end: 'keeps the pose, looks into the lens and lowers his sunglasses very slowly' } },
];

export const BUZZ_TWISTS: TwistOption[] = [
  { id: 'curly-films', name: 'CURLY débarque et filme', emoji: '📱', tw: 'CURLY débarque et filme tout', desc: 'CURLY appears in the doorway filming on his phone, perfectly framed, giving a cheerful thumbs-up', beat: 'CURLY appears in the frame with his phone already raised and recording, and gives a cheerful thumbs-up' },
  { id: 'curly-claps', name: 'CURLY applaudit', emoji: '👏', tw: 'CURLY applaudit, très sérieux', desc: 'CURLY steps into frame and applauds slowly and sincerely', beat: 'CURLY steps in and applauds slowly and sincerely, as if at the theatre' },
  { id: 'mom-call', name: 'L’appel de maman', emoji: '📞', tw: 'sa mère appelle en haut-parleur', desc: 'a phone on speaker crackles with the voice of an older woman asking whether he has eaten', beat: 'a phone on speaker crackles with the voice of an older woman asking whether he has eaten' },
  { id: 'reflection', name: 'Le reflet applaudit', emoji: '🪞', tw: 'son propre reflet applaudit dans le miroir', desc: 'in the mirror behind him, his own reflection starts applauding a beat ahead of reality', beat: 'in the mirror behind him, his own reflection starts applauding, a beat ahead of reality' },
  { id: 'crown', name: 'La couronne', emoji: '👑', tw: 'une couronne en plastique tombe du ciel', desc: 'a cheap plastic crown drops from above and lands perfectly on his head', beat: 'a cheap plastic crown drops from above and lands perfectly on his mohawk' },
  { id: 'ovation', name: 'La standing ovation', emoji: '👏', tw: 'la salle entière applaudit', desc: 'a room full of people who were not there a second earlier applauds in perfect unison', beat: 'everyone in the room, who was not there a second earlier, applauds in perfect unison' },
  { id: 'second', name: 'Le second HOTDUCK', emoji: '🕴️', tw: 'un second HOTDUCK en costard entre et juge', desc: 'a second HOTDUCK in a black three-piece suit walks in, inspects the damage and takes notes', beat: 'a second HOTDUCK in a black three-piece suit walks in, inspects the damage and takes notes on a small pad' },
  { id: 'credits', name: 'Le générique', emoji: '✨', tw: 'le générique de fin s’affiche en plein désastre', desc: 'invisible end-credit music swells and the frame freezes like a series finale', beat: 'invisible end-credit music swells and the frame freezes like a series finale' },
];

export const BUZZ_STYLES: WheelOption[] = [
  { id: 'cg', name: '3D CG canon', emoji: '🎬', desc: 'high-end 3D CG animation, cinematic key light, shallow depth of field, soft feather and hair detail, Pixar-grade rendering' },
  { id: 'found', name: 'Found footage TikTok', emoji: '📱', desc: 'handheld phone footage, slight shake, auto-exposure shifts, vertical framing, casual amateur camerawork' },
  { id: 'clay', name: 'Claymation', emoji: '🧱', desc: 'claymation stop-motion style, plasticine texture with visible fingerprints, Aardman studio look' },
  { id: 'anime', name: 'Anime 90s', emoji: '🎌', desc: '90s anime style, hand-drawn cel animation, warm palette, soft grain, dramatic expressions' },
  { id: 'manga', name: 'Manga N&B', emoji: '🖤', desc: 'black and white manga style, stark ink outlines, screentones, dramatic contrast' },
  { id: 'pixel', name: 'Pixel art', emoji: '👾', desc: '16-bit pixel art style, sharp pixels, limited palette, retro video game aesthetic' },
  { id: 'water', name: 'Aquarelle', emoji: '🖌️', desc: 'watercolor painting style, soft bleeding edges, translucent washes, paper texture' },
  { id: 'anderson', name: 'Wes Anderson', emoji: '🌸', desc: 'Wes Anderson style, perfect bilateral symmetry, deadpan staging, pastel palette, 35mm grain' },
];

export const BUZZ_TONES: ToneOption[] = [
  { id: 'iro', name: 'Pince-sans-rire', emoji: '🎭', tone: 'iro', desc: 'deadpan comedy: the character never reacts, the world overreacts for him' },
  { id: 'cringe', name: 'Gênant', emoji: '😬', tone: 'cringe', desc: 'cringe comedy: awkward silences and social embarrassment that keeps growing' },
  { id: 'slap', name: 'Slapstick', emoji: '🤕', tone: 'slap', desc: 'physical comedy: falls, impacts, exaggerated facial expressions, cartoon physics' },
  { id: 'abs', name: 'Absurde', emoji: '🤔', tone: 'abs', desc: 'absurdist humour: surreal logic and deadpan reactions to impossible events' },
  { id: 'paro', name: 'Parodique', emoji: '📰', tone: 'paro', desc: 'parody humour: mockumentary and news formats applied to a trivial disaster' },
  { id: 'burl', name: 'Burlesque', emoji: '🤡', tone: 'burl', desc: 'burlesque humour with theatrical gestures and silent-movie overacting' },
  { id: 'meta', name: 'Méta', emoji: '🎪', tone: 'meta', desc: 'meta humour: the characters know they are in a vertical video and talk to the editor' },
  { id: 'cute', name: 'Mignon absurde', emoji: '🥺', tone: 'cute', desc: 'cute-meets-absurd: an adorable face reacting to a ridiculous disaster' },
];

export const BUZZ_LINES: Record<string, Record<string, string[]>> = {
  slap: { calm: ['Tranquille.', 'Rien à signaler.'], doubt: ['Hein ?', 'C’est quoi ce bruit ?'], panic: ['Non non non…', 'Attention… ATTENTION !'], crash: ['AÏE !', 'BOUM.'], twist: ['MAIS QUOI ?!', 'Sérieux ?!'], end: ['… Bon.', 'Personne n’a rien vu.'] },
  abs: { calm: ['Belle journée pour exister.', 'Tout est calculé.'], doubt: ['Le sol me regarde.', 'Ça sent le piège.'], panic: ['La gravité est contre moi.', 'Je refuse cette réalité.'], crash: ['…', 'Intéressant.'], twist: ['Évidemment.', 'Logique.'], end: ['On recommence mardi.', 'Je gère.'] },
  cringe: { calm: ['Ok, reste naturel.', 'Personne ne me regarde.'], doubt: ['Pourquoi ils me fixent ?', 'Ah. Euh.'], panic: ['Respire. Souris.', 'C’est pas ce que vous croyez.'], crash: ['…', 'Je veux disparaître.'], twist: ['Pitié non.', 'Encore pire.'], end: ['Je déménage.', 'Nouveau pays, nouveau moi.'] },
  iro: { calm: ['Rien ne peut mal tourner.', 'Journée parfaite.'], doubt: ['Tout est sous contrôle.', 'Comme prévu.'], panic: ['Excellent. Vraiment.', 'Super plan.'], crash: ['Magnifique.', 'Bravo moi.'], twist: ['Évidemment.', 'Bien sûr.'], end: ['10 sur 10.', 'À refaire.'] },
  cute: { calm: ['Coucou ! 🥺', 'Petite mission.'], doubt: ['Oh ?', 'Mmh ?'], panic: ['Oh non oh non…', 'Au secours…'], crash: ['Ouille…', 'Snif.'], twist: ['Wouaaah !', 'C’est pour moi ?'], end: ['Câlin ?', 'Meilleur jour.'] },
  paro: { calm: ['Ici, le spécimen est calme.', 'Flash spécial.'], doubt: ['Il flaire un danger.', 'Nous apprenons à l’instant…'], panic: ['La nature est cruelle.', 'Situation critique.'], crash: ['Terrible.', 'Images choquantes.'], twist: ['Rebondissement.', 'Incroyable.'], end: ['Retour plateau.', 'À vous les studios.'] },
  burl: { calm: ['Mesdames, messieurs !', 'Voyez ma grâce.'], doubt: ['Ô ciel !', 'Diantre !'], panic: ['Malheur !', 'Que nenni !'], crash: ['PATATRAS !', 'Quelle infamie !'], twist: ['Par exemple !', 'Sapristi !'], end: ['Rideau !', 'Révérence.'] },
  meta: { calm: ['Salut TikTok.', 'Je suis le perso principal.'], doubt: ['Le scénariste prépare un truc.', 'Je sens le twist.'], panic: ['Coupez ! COUPEZ !', 'C’est pas dans le script !'], crash: ['Le monteur va garder ça.', 'Super, en 4K.'], twist: ['Qui a écrit ça ?', 'Ok, j’ai rien dit.'], end: ['Abonne-toi, je t’en supplie.', 'Like si t’as eu pitié.'] },
};
export const BUZZ_HOOKS: Record<string, string[]> = {
  slap: ['Attends la fin 💀', 'Il savait pas ce qui l’attendait…', 'Le pire réflexe de l’histoire'],
  abs: ['Personne n’explique cette vidéo', 'POV : la logique a quitté le canard', 'Je ne comprends toujours pas'],
  cringe: ['POV : ton pire cauchemar social', 'Le moment le plus gênant de sa vie', 'Je peux pas regarder ça 😬'],
  iro: ['Rien ne pouvait mal tourner…', 'Plan parfait, exécution parfaite', 'Il était si confiant'],
  cute: ['Le plus mignon des désastres 🥺', 'Il a fait de son mieux', 'Protégez-le à tout prix'],
  paro: ['Flash info : drame en direct', 'Documentaire : une espèce en danger', 'Images exclusives'],
  burl: ['Le spectacle le plus raté du siècle', 'Mesdames et messieurs…', 'Applaudissez (par pitié)'],
  meta: ['Ce canard sait qu’il est filmé', 'Le scénariste m’en veut', 'Il a lu le script trop tard'],
};
export const BUZZ_TAGS = ['#hotduck', '#curly', '#humour', '#drole', '#pourtoi', '#fyp', '#animation3d', '#ia'];

/* ────────────────────────────────────────────────────────────────────────────
   BEATS — structure narrative. 3 plans (15 s) ou 6 plans (30 s), 5 s chacun.
   ──────────────────────────────────────────────────────────────────────────── */
export const SCENE_SEC = 5;
export interface Beat { k: string; name: string; }
export const BEATS: Record<number, Beat[]> = {
  6: [
    { k: 'calm', name: 'Setup' }, { k: 'doubt', name: 'Faille' }, { k: 'panic', name: 'Escalade' },
    { k: 'crash', name: 'Rupture' }, { k: 'twist', name: 'Twist' }, { k: 'end', name: 'Punchline' },
  ],
  3: [
    { k: 'calm', name: 'Setup' }, { k: 'crash', name: 'Rupture' }, { k: 'end', name: 'Twist & chute' },
  ],
};

/** Caméra + intensité par beat (vocabulaire du calibreur, mappé ensuite par modèle). */
export const BEAT_CAMERA: Record<string, { camera: CameraMove; motion: MotionStrength }> = {
  calm: { camera: 'static', motion: 'low' },
  doubt: { camera: 'push_in', motion: 'low' },
  panic: { camera: 'tracking', motion: 'high' },
  crash: { camera: 'handheld', motion: 'high' },
  twist: { camera: 'pull_out', motion: 'medium' },
  end: { camera: 'push_in', motion: 'low' },
};

/* ────────────────────────────────────────────────────────────────────────────
   PITCH & SCÉNARIO
   ──────────────────────────────────────────────────────────────────────────── */
export interface BuzzPitch {
  castId: string; outfitId: string;
  lieu: WheelOption; situation: SituationOption; twist: TwistOption; style: WheelOption; tone: ToneOption;
}
export interface BuzzScene { scene_number: number; beat: string; action: string; dialogue_fr: string; caption_fr: string; }
export interface BuzzFrame { frame_number: number; prompt: string; }
export interface BuzzSketch {
  n: number; title: string; logline: string; hook_fr: string;
  scenes: BuzzScene[]; frames: BuzzFrame[];
  caption_post: string; hashtags: string;
}

export type Rng = () => number;
const pick = <T,>(a: T[], rng: Rng): T => a[Math.floor(rng() * a.length)];
const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function getCast(id: string): BuzzCast { return BUZZ_CASTS.find((c) => c.id === id) ?? BUZZ_CASTS[0]; }
export function getOutfit(cast: BuzzCast, id: string): BuzzOutfit { return cast.outfits.find((o) => o.id === id) ?? cast.outfits[0]; }

/** Tire un pitch ; `locks` conserve les roues verrouillées d'un tirage précédent. */
export function drawPitch(prev: Partial<BuzzPitch> | null, locks: Record<string, boolean>, rng: Rng = Math.random): BuzzPitch {
  const castId = locks.cast && prev?.castId ? prev.castId : pick(BUZZ_CASTS, rng).id;
  const cast = getCast(castId);
  const outfitId = locks.outfit && prev?.outfitId ? prev.outfitId : pick(cast.outfits, rng).id;
  return {
    castId, outfitId,
    lieu: locks.lieu && prev?.lieu ? prev.lieu : pick(BUZZ_LIEUX, rng),
    situation: locks.situation && prev?.situation ? prev.situation : pick(BUZZ_SITUATIONS, rng),
    twist: locks.twist && prev?.twist ? prev.twist : pick(BUZZ_TWISTS, rng),
    style: locks.style && prev?.style ? prev.style : pick(BUZZ_STYLES, rng),
    tone: locks.tone && prev?.tone ? prev.tone : pick(BUZZ_TONES, rng),
  };
}

/** Met une pose à la 3e personne sans doubler le sujet. */
function person(t: string): string {
  const s = (t || '').trim();
  if (!s) return '';
  if (/^(he|she|it|hotduck|curly|the|a|an|his|her)\b/i.test(s)) return cap(s);
  return `He ${s}`;
}
function poseFor(sit: SituationOption, twist: TwistOption, beat: string, n: number): string {
  if (beat === 'twist') return twist.beat ? person(twist.beat) : 'A surprise interrupts the scene';
  if (beat === 'end') return sit.poses.end ? person(sit.poses.end) : 'He stares into the lens, deadpan, in total silence';
  if (n === 3 && beat === 'crash') return sit.poses.crash ? person(sit.poses.crash) : 'The disaster happens';
  return sit.poses[beat] ? person(sit.poses[beat]) : 'He is going about his business';
}

/** Génère le scénario localement (aucune clé API requise). */
export function buildSketch(pitch: BuzzPitch, n: number, rng: Rng = Math.random): BuzzSketch {
  const beats = BEATS[n] ?? BEATS[6];
  const cast = getCast(pitch.castId);
  const outfit = getOutfit(cast, pitch.outfitId);
  const lines = BUZZ_LINES[pitch.tone.tone] ?? BUZZ_LINES.iro;
  const nScenes = beats.length;

  const scenes: BuzzScene[] = beats.map((b, i) => {
    let dlg: string;
    if (b.k === 'end' && cast.catchphrases.length) dlg = pick(cast.catchphrases, rng);
    else dlg = pick(lines[b.k] ?? lines.calm, rng);
    const caption = ({
      calm: `${cast.name}, ${pitch.lieu.where}.`,
      doubt: 'Vu quelque chose ?',
      panic: 'Ça part en vrille.',
      crash: `${cast.name} ${pitch.situation.act} !`,
      twist: `Et là… ${pitch.twist.tw}.`,
      end: pick(['Fin.', 'Moralité : aucune.', 'On ne l’a plus jamais revu ici.', 'Épisode 2 ?'], rng),
    } as Record<string, string>)[b.k];
    return { scene_number: i + 1, beat: b.k, dialogue_fr: dlg, caption_fr: caption, action: `${poseFor(pitch.situation, pitch.twist, b.k, n)}.` };
  });

  // Images clés : la dernière image d'un plan = la première du suivant (film continu).
  const still = (beat: string) => {
    const p = pitch.situation.poses;
    if (beat === 'twist') return pitch.twist.desc || 'an unexpected arrival';
    if (beat === 'end') return p.end || 'stares into the lens, deadpan';
    return p[beat] || 'stands calmly in the middle of the scene';
  };
  const frames: BuzzFrame[] = [{ frame_number: 0, prompt: `Vertical 9:16 still. ${cast.lock}, wearing ${outfit.look}, in ${pitch.lieu.desc}. Pose: he ${still('calm')}. ${cap(pitch.style.desc)}. No text, no watermark.` }];
  for (let i = 0; i < nScenes; i++) {
    frames.push({ frame_number: i + 1, prompt: `Vertical 9:16 still. ${cast.lock}, wearing ${outfit.look}, in ${pitch.lieu.desc}. Pose: he ${still(beats[i].k)}. ${cap(pitch.style.desc)}. No text, no watermark.` });
  }

  const hook = pick(BUZZ_HOOKS[pitch.tone.tone] ?? BUZZ_HOOKS.iro, rng);
  return {
    n: nScenes,
    title: `${cast.name} — ${pitch.situation.name}`,
    logline: `${cast.name} ${pitch.situation.act} ${pitch.lieu.where}. Puis ${pitch.twist.tw}.`,
    hook_fr: hook,
    scenes, frames,
    caption_post: `${hook} ${cast.emoji}${pitch.situation.emoji}${pitch.twist.emoji}\n${cast.name}, ${pitch.lieu.where}… évidemment, ça a mal fini.`,
    hashtags: [...BUZZ_TAGS, `#${slug(cast.name.split(' ')[0])}`, `#${slug(pitch.lieu.name)}`, `#humour${slug(pitch.tone.name)}`].filter((v, i, a) => a.indexOf(v) === i).join(' '),
  };
}

/* ────────────────────────────────────────────────────────────────────────────
   PROMPTS PAR PLAN — on réutilise le calibreur vérifié (videoPromptFormats).
   L'identité verrouillée + le décor sont injectés dans chaque idée pour que
   chaque plan soit autonome et cohérent.
   ──────────────────────────────────────────────────────────────────────────── */
export interface ShotPromptOptions { modelId: string; fromFrame?: boolean; vo?: 'none' | 'punchline' | 'all'; }
export interface ShotPrompt { index: number; beat: string; startSec: number; input: FormatInput; prompt: string; warnings: string[]; }

export function buildShotPrompts(sketch: BuzzSketch, pitch: BuzzPitch, opts: ShotPromptOptions): ShotPrompt[] {
  const cast = getCast(pitch.castId);
  const outfit = getOutfit(cast, pitch.outfitId);
  const isLtx = opts.modelId.startsWith('ltx');
  const identity = isLtx ? cast.lockShort : cast.lock;
  const wardrobe = isLtx ? outfit.lookShort : outfit.look;
  return sketch.scenes.map((sc, i) => {
    const cam = BEAT_CAMERA[sc.beat] ?? BEAT_CAMERA.calm;
    const say = opts.vo === 'all' || (opts.vo !== 'none' && sc.beat === 'end');
    const idea = `${identity}, wearing ${wardrobe}, in ${pitch.lieu.desc}. ${sc.action}`;
    const input: FormatInput = {
      idea, aspect: '9:16', durationSec: SCENE_SEC, camera: cam.camera, motion: cam.motion,
      style: pitch.style.desc, dialogue: say ? sc.dialogue_fr : '', dialogueLang: 'French',
      hasImage: !!opts.fromFrame,
    };
    const r = buildModelPrompt(opts.modelId, input);
    return { index: i, beat: sc.beat, startSec: i * SCENE_SEC, input, prompt: r.prompt, warnings: r.warnings };
  });
}

/* ────────────────────────────────────────────────────────────────────────────
   VALIDATEURS — on vérifie le formalisme, pas l'inspiration.
   Règles tirées des guides officiels LTX (docs.ltx.io) et MiniMax H3 (MiniMaxAI).
   ──────────────────────────────────────────────────────────────────────────── */
const words = (s: string) => (String(s).trim().match(/\S+/g) || []).length;
const sentences = (s: string) => (String(s).match(/[^.!?]+[.!?]+/g) || []).length;
export interface PromptCheck { ok: boolean; issues: string[]; stats: { words: number; sentences: number; chars: number }; }

export const LTX_MAX_WORDS = 200;
export function validateLtxPrompt(text: string): PromptCheck {
  const issues: string[] = [];
  const w = words(text);
  if (w < 35) issues.push(`Trop court : vise 4 à 8 phrases (${w} mots).`);
  if (w > LTX_MAX_WORDS) issues.push(`Trop long : ${w} mots (max ${LTX_MAX_WORDS}).`);
  if (/[[\]]/.test(text)) issues.push('Crochets interdits en LTX (syntaxe d’un autre moteur).');
  if (/\n/.test(text)) issues.push('LTX attend un seul paragraphe, pas de sauts de ligne.');
  if (/\b(4k|8k|masterpiece|best quality|ultra detailed|trending on artstation)\b/i.test(text)) issues.push('Tags de qualité inutiles en LTX : supprime-les.');
  if (!/\bAudio:|ambient sound|accompanies the action/i.test(text)) issues.push('Il manque la phrase audio (ambiance / « Audio: … »).');
  if (/\b(will|would|was going to)\b/i.test(text)) issues.push('Futur/passé détecté : LTX veut du présent.');
  const n = sentences(text);
  if (n < 4) issues.push(`Seulement ${n} phrase(s) : 4 minimum pour un plan de 5 s.`);
  return { ok: issues.length === 0, issues, stats: { words: w, sentences: n, chars: text.length } };
}

export const H3_MAX_CHARS = 7000;
export function validateH3Prompt(text: string, mode: 'base' | 'ref2va' = 'base'): PromptCheck {
  const issues: string[] = [];
  if (text.length > H3_MAX_CHARS) issues.push(`Dépasse ${H3_MAX_CHARS} caractères (${text.length}).`);
  if (mode === 'ref2va') {
    const order = ['subject_definitions:', 'summary:', 'retention_analysis:', 'detailed_description:', 'overall_soundscape:', 'non_diegetic_music:'];
    let last = -1;
    for (const k of order) {
      const idx = text.indexOf(k);
      if (idx === -1) issues.push(`Section manquante : ${k}`);
      else if (idx < last) issues.push(`Ordre des sections incorrect autour de ${k}`);
      else last = idx;
    }
    if (!/\[[^\]]+\]/.test(text.slice(text.indexOf('summary:'), text.indexOf('retention_analysis:')))) issues.push('summary doit commencer par un préfixe [type de tâche].');
    if (!/<Subject 1>/.test(text)) issues.push('<Subject 1> non défini.');
  } else {
    const core = text.trim().split(/\n\s*\n/).slice(text.trim().startsWith('integrated_multimodal_description:') ? 0 : 1).join('\n\n').trim();
    if (!/^integrated_multimodal_description: \[Shot 1\]/.test(core)) issues.push('Doit enchaîner sur « integrated_multimodal_description: [Shot 1] … » (après l’instruction d’alignement le cas échéant).');
    if (!/\n\noverall_soundscape: /.test(text)) issues.push('Champ overall_soundscape manquant ou mal séparé.');
    if (!/\n\nnon_diegetic_music: /.test(text)) issues.push('Champ non_diegetic_music manquant ou mal séparé.');
  }
  if (!/\[Shot 1\]/.test(text)) issues.push('Aucun marqueur [Shot 1].');
  if (/\[Shot 2\]/.test(text) && !/\[Shot \d+\] At \d{2}:\d{2}\.\d{3}/.test(text)) issues.push('Coupe sans horodatage « At 00:05.000, the camera cuts to… ».');
  const open = (text.match(/<d>/g) || []).length, close = (text.match(/<\/d>/g) || []).length;
  if (open !== close) issues.push('Balises <d>…</d> déséquilibrées.');
  if (open && !/\(S\d\)/.test(text)) issues.push('Dialogue sans identifiant de locuteur (S1).');
  if (open && !/<d>\[[A-Za-z]+\]/.test(text)) issues.push('Dialogue sans étiquette de langue, ex. <d>[French] …</d>.');
  if (/voiceover/i.test(text) && !/lips remain completely closed|bill remains completely closed/.test(text)) issues.push('Voix off sans la mention « lips remain completely closed ».');
  return { ok: issues.length === 0, issues, stats: { words: words(text), sentences: sentences(text), chars: text.length } };
}

export function validateShotPrompt(modelId: string, text: string): PromptCheck | null {
  if (modelId.startsWith('ltx')) return validateLtxPrompt(text);
  if (modelId === 'minimax-h3') return validateH3Prompt(text, 'base');
  return null;
}

/* ────────────────────────────────────────────────────────────────────────────
   LAB — score « banger » + auto-fix (règles mécaniques, aucun appel réseau).
   ──────────────────────────────────────────────────────────────────────────── */
export interface BangerNote { p: number; t: string; }
export interface BangerResult { score: number; label: string; tone: 'hot' | 'warm' | 'cold'; notes: BangerNote[]; }

export function bangerScore(sketch: BuzzSketch, pitch: BuzzPitch, chaos = 3): BangerResult {
  const notes: BangerNote[] = [];
  let score = 34;
  const hw = words(sketch.hook_fr);
  if (hw && hw <= 7) { score += 9; notes.push({ p: 9, t: 'hook ≤ 7 mots' }); }
  else if (hw) { score -= 4; notes.push({ p: -4, t: `hook trop long (${hw})` }); }
  if (/[?!…]|💀|😬|🥺/.test(sketch.hook_fr || '')) { score += 4; notes.push({ p: 4, t: 'hook qui accroche' }); }
  const dlg = sketch.scenes.map((x) => words(x.dialogue_fr));
  const avg = dlg.reduce((a, b) => a + b, 0) / Math.max(1, dlg.length);
  if (avg <= 4) { score += 7; notes.push({ p: 7, t: 'répliques courtes' }); }
  else if (avg > 6) { score -= 5; notes.push({ p: -5, t: 'répliques bavardes' }); }
  const last = sketch.scenes[sketch.scenes.length - 1];
  if (/lens|camera|deadpan|silence|thumbs|bill/i.test(last?.action || '')) { score += 9; notes.push({ p: 9, t: 'punchline muette' }); }
  if (/CURLY|HOTDUCK|reflet|maman|applaud|couronne|générique/i.test(pitch.twist.tw + ' ' + pitch.twist.beat)) { score += 6; notes.push({ p: 6, t: 'twist joué par le casting' }); }
  if (/rêve|c’était un rêve|tout était un rêve/i.test(pitch.twist.tw)) { score -= 8; notes.push({ p: -8, t: 'twist « c’était un rêve »' }); }
  const verbs = new Set<string>();
  sketch.scenes.forEach((sc) => { const m = (sc.action || '').match(/\b(plants|grips|heaves|loses|pushes|slips|sneezes|drags|poses|crosses|opens|answers|stands|strides|leans|notices|adjusts|checks|tries|freezes|stares|appears)\b/gi); if (m) m.forEach((v) => verbs.add(v.toLowerCase())); });
  if (verbs.size >= 4) { score += 8; notes.push({ p: 8, t: `${verbs.size} verbes d’action distincts` }); }
  else if (verbs.size <= 2) { score -= 4; notes.push({ p: -4, t: 'peu de variété de gestes' }); }
  if (chaos >= 3 && chaos <= 4) { score += 5; notes.push({ p: 5, t: 'chaos bien dosé' }); }
  if (sketch.hashtags.includes('#hotduck')) { score += 3; notes.push({ p: 3, t: 'identité de série (hashtag)' }); }
  if (sketch.n === 3) { score += 4; notes.push({ p: 4, t: '15 s = meilleur taux de complétion' }); }
  const long = sketch.scenes.filter((sc) => (sc.action || '').length > 170).length;
  if (long) { score -= long * 3; notes.push({ p: -3 * long, t: `${long} action(s) trop longue(s)` }); }
  score = Math.max(5, Math.min(99, Math.round(score)));
  const label = score >= 88 ? 'BANGER INTERGALACTIQUE' : score >= 76 ? 'Ça va faire des commentaires' : score >= 62 ? 'Solide, publiable' : score >= 48 ? 'Il manque un gag' : 'Ça sent le flop';
  const tone = score >= 76 ? 'hot' : score >= 55 ? 'warm' : 'cold';
  return { score, label, tone, notes: notes.sort((a, b) => Math.abs(b.p) - Math.abs(a.p)).slice(0, 6) };
}

const cut = (t: string, n: number) => words(t) ? t.trim().split(/\s+/).slice(0, n).join(' ') : '';
/** Auto-fix : 7 règles mécaniques. Retourne une copie corrigée + le nombre de corrections. */
export function autoFix(sketch: BuzzSketch, pitch: BuzzPitch): { sketch: BuzzSketch; fixes: number } {
  const s: BuzzSketch = JSON.parse(JSON.stringify(sketch));
  const cast = getCast(pitch.castId);
  const outfit = getOutfit(cast, pitch.outfitId);
  let fixes = 0;
  if (words(s.hook_fr) > 7) { s.hook_fr = cut(s.hook_fr, 7).replace(/[,;:]$/, ''); fixes++; }
  if (!/[?!…]$/.test(s.hook_fr || '')) { s.hook_fr = (s.hook_fr || '').replace(/[.]+$/, '') + '…'; fixes++; }
  s.scenes.forEach((sc) => {
    if (words(sc.dialogue_fr) > 6) { sc.dialogue_fr = cut(sc.dialogue_fr, 6).replace(/[,;:]$/, '') + '.'; fixes++; }
    if (words(sc.caption_fr) > 8) { sc.caption_fr = cut(sc.caption_fr, 8) + '…'; fixes++; }
    let a = String(sc.action || '').replace(/\s+/g, ' ').trim();
    const before = a;
    a = cap(a);
    if (!/^(He|CURLY|HOTDUCK|She|The|A|An|His|Her)\b/.test(a)) a = `${cast.name === 'CURLY' ? 'CURLY' : 'He'} ${a.charAt(0).toLowerCase()}${a.slice(1)}`;
    a = a.replace(/[.!?]+$/, '') + '.';
    const first = a.match(/^[^.?!]+[.?!]/);
    if (first && first[0].length < a.length - 4) a = first[0];
    if (a !== before) fixes++;
    sc.action = a;
  });
  // Garde d'identité : chaque prompt d'image doit contenir le marqueur du casting.
  const marker = cast.id !== 'curly' ? 'purple mohawk' : 'curly brown hair';
  s.frames.forEach((f) => {
    if (f.prompt && !f.prompt.toLowerCase().includes(marker)) { f.prompt = `${cast.lock}, wearing ${outfit.look}, ${f.prompt}`; fixes++; }
  });
  return { sketch: s, fixes };
}

/* ────────────────────────────────────────────────────────────────────────────
   EXPORT — pack .md + JSON (casting verrouillé, prompts natifs par plan).
   ──────────────────────────────────────────────────────────────────────────── */
export function exportSketchMarkdown(sketch: BuzzSketch, pitch: BuzzPitch, shots: ShotPrompt[]): string {
  const cast = getCast(pitch.castId);
  const outfit = getOutfit(cast, pitch.outfitId);
  const out: string[] = [];
  out.push(`# ${sketch.title}`, sketch.logline, '');
  out.push(`CASTING VERROUILLÉ : ${cast.name} — ${outfit.name}`);
  out.push(`TENUE : ${outfit.look}`);
  out.push(`LIEU : ${pitch.lieu.name} — ${pitch.lieu.light}`);
  out.push(`STYLE : ${pitch.style.name} — ${pitch.style.desc}`);
  out.push(`HOOK (0–2 s) : ${sketch.hook_fr}`);
  out.push(`FORMAT : 9:16 · ${sketch.n * SCENE_SEC} s · ${sketch.n} plans de ${SCENE_SEC} s`, '', '---', '');
  shots.forEach((sh, i) => {
    const sc = sketch.scenes[i];
    out.push(`## Plan ${i + 1} · ${sh.beat} · ${sh.startSec}–${sh.startSec + SCENE_SEC} s`, '');
    out.push(`**Image de départ :** ${sketch.frames[i].prompt}`, '');
    out.push('```text', sh.prompt, '```', '');
  });
  out.push('---', '', `LÉGENDE : ${sketch.caption_post}`, `HASHTAGS : ${sketch.hashtags}`);
  return out.join('\n');
}

export function exportSketchJson(sketch: BuzzSketch, pitch: BuzzPitch, shots: ShotPrompt[]): string {
  return JSON.stringify({ pitch, sketch, prompts: shots.map((s) => ({ plan: s.index + 1, beat: s.beat, start_s: s.startSec, prompt: s.prompt })) }, null, 2);
}
