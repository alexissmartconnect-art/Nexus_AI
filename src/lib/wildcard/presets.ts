import { applyAntiInventionGuards } from './guards';
import { parseProfileDraft } from './schema';
import type { WildCardLibraryEntry, WildCardProfile } from './types';

function fictionProfile(raw: Record<string, unknown>, query: string, id: string): WildCardProfile {
  return applyAntiInventionGuards(parseProfileDraft({ mode: 'fictional', isFiction: true, ...raw }, {
    mode: 'fictional',
    query,
    id,
  }));
}

/** Préréglages uniquement fictionnels : aucun dossier réel n’est fourni (les modèles Flow sur Turing/Curie mélangeaient des estimations non sourcées). */
export const FICTIONAL_PRESETS: WildCardLibraryEntry[] = [
  (() => {
    const profile = fictionProfile({
      classificationCode: 'WC-FIC-HOLMES',
      securityClearance: 'ARCHIVE FICTION / CANON CONAN DOYLE',
      identity: {
        fullName: 'Sherlock Holmes',
        aliases: 'M. Holmes, le détective consultant',
        occupation: 'Détective consultant',
        nationality: 'Britannique (fiction)',
        dateOfBirth: 'Canon victorien (créé en 1887 par Arthur Conan Doyle)',
        characterType: 'Personnage de fiction littéraire',
      },
      physical: {
        height: { value: 'Non trouvé dans les sources', sourceIds: [], verificationStatus: 'fictional' },
        weight: { value: 'Non trouvé dans les sources', sourceIds: [], verificationStatus: 'fictional' },
        posture: { value: 'Silhouette longiligne, maintien concentré (descriptions du canon, fiction)', sourceIds: [], verificationStatus: 'fictional' },
        description: { value: 'Visage anguleux, regard perçant, souvent en manteau et casquette (iconographie de l’œuvre)', sourceIds: [], verificationStatus: 'fictional' },
      },
      psychology: {
        archetype: { value: 'Analyste implacable et observateur solitaire', justification: 'Le canon le montre occupé à déduire à partir d’indices minimes, souvent au détriment des relations sociales.', sourceIds: [] },
        philosophy: { value: 'Positivisme indiciaire (fiction)', justification: 'Il affirme ne croire que ce que l’observation et la logique lui permettent d’établir.', sourceIds: [] },
        philosophyTranslation: { value: 'Il privilégie les faits observables et les enchaînements logiques plutôt que l’intuition romanesque.', justification: 'Traduction simple du mode de raisonnement décrit dans les récits.', sourceIds: [] },
      },
      competencies: {
        skill1: { name: 'Déduction et observation', score: 95, justification: 'Le canon le présente comme un expert de la lecture d’indices matériels et comportementaux.' },
        skill2: { name: 'Chimie et criminalistique', score: 88, justification: 'Les récits le montrent expérimentant au 221B et identifiant des poisons ou des traces.' },
        influenceNetworkScore: 70,
        influenceNetwork: { name: 'Réseau d’influence', score: 70, justification: 'Il s’appuie sur Watson, les Irregulars et quelques contacts officiels, tout en restant marginal.' },
        crisisResilienceScore: 80,
        crisisResilience: { name: 'Résilience face aux crises', score: 80, justification: 'Il affronte Moriarty et des affaires violentes, au prix d’un isolement et de consommations de stimulants dans le canon.' },
      },
      background: {
        biography: 'Détective consultant de fiction, créé par Arthur Conan Doyle en 1887, opérant principalement depuis le 221B Baker Street à Londres.',
        career: 'Enquêtes racontées dans les romans et nouvelles du canon holmesien.',
        achievements: 'Démantèlement du réseau de Moriarty ; popularisation fictionnelle de la méthode indiciaire.',
        education: 'Allusions à une formation scientifique, sans cursus officiel détaillé dans le canon.',
        majorEvents: 'Confrontation avec Moriarty aux chutes du Reichenbach.',
      },
      personality: {
        dominantTraits: ['observation', 'logique', 'impatience'],
        strengths: ['Lecture d’indices', 'Culture scientifique appliquée', 'Ténacité'],
        weaknesses: ['Détachement social', 'Usage de stimulants dans le canon', 'Mépris des formalités'],
      },
      legal: [{ kind: 'none_found', summary: '[Fiction] Pas d’historique judiciaire réel : personnage imaginaire.' }],
      synthesis: 'Personnage de fiction : détective consultant londonien dont la méthode repose sur l’observation et la déduction, clairement distingué de toute personne réelle.',
      voiceover: {
        phase1_faceBio: 'Face holographique : Sherlock Holmes, détective consultant de fiction créé par Arthur Conan Doyle en 1887, opérant depuis Baker Street.',
        phase2_skillsProfile: 'Rotation profil : Évaluation IA — maître de la déduction et de l’observation, guidé par un positivisme indiciaire à l’intérieur du canon.',
        phase3_achievements: 'Vue dorsale : Du 221B aux chutes du Reichenbach, il affronte Moriarty et popularise une méthode d’enquête fondée sur les traces.',
        phase4_controversies: 'Vue zénithale : Personnage imaginaire. Le canon le montre aussi solitaire et consommateur de stimulants ; rien de cela n’est un fait judiciaire réel.',
      },
    }, 'Sherlock Holmes', 'preset-sherlock-holmes');
    return {
      id: profile.id,
      mode: profile.mode,
      isFiction: true,
      name: profile.identity.fullName.value,
      occupation: profile.identity.occupation.value,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
      profile,
    };
  })(),
  (() => {
    const profile = fictionProfile({
      classificationCode: 'WC-FIC-BATMAN',
      securityClearance: 'ARCHIVE FICTION / CANON DC COMICS',
      identity: {
        fullName: 'Batman (Bruce Wayne)',
        aliases: 'Bruce Wayne, le Chevalier Noir',
        occupation: 'Justicier masqué de Gotham (fiction)',
        nationality: 'Américaine (fiction)',
        dateOfBirth: 'Personnage créé en mai 1939 par Bob Kane et Bill Finger',
        characterType: 'Personnage de fiction de comic book',
      },
      physical: {
        height: { value: '188 cm (fiche canonique DC, fiction)', sourceIds: [], verificationStatus: 'fictional' },
        weight: { value: '95 kg (fiche canonique DC, fiction)', sourceIds: [], verificationStatus: 'fictional' },
        posture: { value: 'Maintien athlétique et imposant, typique des représentations du canon', sourceIds: [], verificationStatus: 'fictional' },
        description: { value: 'Justicier en combinaison sombre et cape, identité civile d’industriel (canon DC, fiction)', sourceIds: [], verificationStatus: 'fictional' },
      },
      psychology: {
        archetype: { value: 'Gardien vigilant et stratège obsessionnel', justification: 'Le canon le montre transformant un traumatisme d’enfance en croisade contre le crime, avec une discipline extrême.', sourceIds: [] },
        philosophy: { value: 'Règle morale stricte (ne pas tuer), déontologisme fictionnel', justification: 'La plupart des arcs majeurs réaffirment son refus de tuer, y compris face au Joker.', sourceIds: [] },
        philosophyTranslation: { value: 'Il impose une limite infranchissable à sa violence, même quand cela complique ses victoires.', justification: 'Traduction simple de la règle du « no-kill » dans le canon.', sourceIds: [] },
      },
      competencies: {
        skill1: { name: 'Déduction et criminologie', score: 94, justification: 'Le canon le présente régulièrement comme l’un des meilleurs détectives de son univers.' },
        skill2: { name: 'Arts martiaux et tactique', score: 92, justification: 'Les récits décrivent un entraînement intensif et des plans de contingence détaillés.' },
        influenceNetwork: { name: 'Réseau d’influence', score: 88, justification: 'Wayne Enterprises, la Bat-Family et la Justice League lui donnent des relais étendus, dans la fiction.' },
        crisisResilience: { name: 'Résilience face aux crises', score: 90, justification: 'Il encaisse chutes, blessures et défaites répétées tout en poursuivant son rôle de protecteur de Gotham.' },
      },
      background: {
        biography: 'Justicier de fiction opérant à Gotham City, créé en 1939. Le jour, Bruce Wayne est un héritier industriel ; la nuit, il combat le crime sous le masque de Batman.',
        career: 'Vigilance extra-judiciaire et co-fondateur fictionnel de la Justice League.',
        achievements: 'Protection récurrente de Gotham et participation à des alliances de super-héros dans le canon DC.',
        education: 'Entraînement autodidacte et auprès de maîtres, selon les arcs du canon (fiction).',
        majorEvents: 'Meurtre de ses parents (origine du personnage) ; nombreuses confrontations avec le Joker.',
      },
      personality: {
        dominantTraits: ['discipline', 'vigilance', 'secret'],
        strengths: ['Planification', 'Ressources technologiques (fiction)', 'Détermination'],
        weaknesses: ['Difficulté à faire confiance', 'Obsession du contrôle', 'Vulnérabilité humaine dans le canon'],
      },
      legal: [
        { kind: 'allegation', summary: '[Fiction] Dans le canon, sa vigilante est illégale au regard du droit de Gotham.' },
        { kind: 'proceeding', summary: '[Fiction] Mandats et poursuites intermittents selon les arcs narratifs, sans équivalent réel.' },
      ],
      synthesis: 'Personnage de fiction DC : justicier masqué de Gotham, clairement distingué de toute personne réelle. Les mensurations et scores proviennent du canon ou d’une évaluation IA, pas d’une enquête réelle.',
      voiceover: {
        phase1_faceBio: 'Face holographique : Bruce Wayne, héritier industriel le jour et protecteur nocturne de Gotham dans le canon DC, personnage de fiction créé en 1939.',
        phase2_skillsProfile: 'Rotation profil : Évaluation IA — détective et tacticien hors pair, guidé par une règle morale fictionnelle : ne jamais tuer.',
        phase3_achievements: 'Vue dorsale : De la Batcave à la Justice League, le canon le montre planifiant des défenses contre les menaces de Gotham.',
        phase4_controversies: 'Vue zénithale : Justicier hors-la-loi dans son univers imaginaire. Rien de cela n’est un fait judiciaire réel.',
      },
    }, 'Batman Bruce Wayne', 'preset-batman');
    return {
      id: profile.id,
      mode: profile.mode,
      isFiction: true,
      name: profile.identity.fullName.value,
      occupation: profile.identity.occupation.value,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
      profile,
    };
  })(),
];

export const REAL_PRESETS_OMITTED = [
  { name: 'Alan Turing', reason: 'Le modèle Flow indiquait une taille et un poids estimés présentés comme des mensurations, sans source vérifiable.' },
  { name: 'Marie Curie', reason: 'Même problème : faits biométriques et scores non sourcés dans le fichier d’origine.' },
] as const;
