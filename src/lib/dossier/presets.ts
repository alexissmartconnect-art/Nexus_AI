/**
 * Dossier Renseignement — personas d'exemple pré-validés (Alan Turing, Marie Curie, Sherlock Holmes).
 *
 * Ces fiches sont de la DÉMONSTRATION : données publiques vérifiables, biométrie
 * marquée « estimé »/« inconnu » (aucune mesure officielle), Holmes = personnage
 * de fiction (entityType: 'fictional', cloisonnement juridique vide).
 * Elles sont semées UNE SEULE FOIS dans la bibliothèque locale (drapeau dédié) ;
 * l'utilisateur peut les supprimer sans qu'elles reviennent.
 */

import type { DossierData, DossierLibraryEntry } from './types';

const GENERATED_AT = '2026-11-19T00:00:00.000Z';

const turing: DossierData = {
  entityType: 'real',
  fullName: 'Alan Turing',
  title: 'Mathématicien & cryptanalyste — père de l’informatique moderne',
  identityLine: '1912–1954 · Britannique · Mathématiques · Cryptographie · Informatique',
  era: '1912–1954',
  nationality: 'Britannique',
  domain: 'Mathématiques · Cryptographie · Informatique',
  summary:
    'Mathématicien britannique, il formalise la notion de calculabilité (machine de Turing, 1936) puis brise les codes de la machine Enigma à Bletchley Park pendant la Seconde Guerre mondiale. Ses travaux fondent l’informatique théorique et nourrissent l’intelligence artificielle (test de Turing, 1950). Condamné en 1952 pour gross indécence, il meurt deux ans plus tard ; la grâce royale ne lui sera accordée qu’en 2013.',
  objectivityNote:
    'Biographies de référence (A. Hodges), archives de Bletchley Park et du Bletchley Park Trust, jugement de 1952, grâce royale officielle 2013.',
  biometrics: {
    heightCm: null,
    weightKg: null,
    weightKind: 'inconnu',
    build: 'Mince, nerveux',
    posture: 'Droite, décontractée',
    distinctiveSigns: 'Visage anguleux ; apparence discrète, aucune mesure officielle publiée',
    measurementContext: 'Aucune mensuration officielle — estimations d’après photographies d’époque',
  },
  psychology: {
    dominantProfile: 'Stratège rationaliste',
    philosophicalCurrent: 'Utilitarisme & évolutionnisme',
    translationInActs:
      'Turing ne juge que par le problème : quand l’État refuse de construire le calculateur électronique ACE, il travaille seul plutôt que de composer avec les lenteurs administratives. Face à Enigma, il transforme une impasse pratique en défi mathématique pur — c’est exactement ce que fait son test de 1950 : refuser la spéculation philosophique au profit d’un critère expérimental mesurable.',
    temperament: ['Solitaire', 'Curieux insatiable', 'Compétitif'],
    motivators: ['Résoudre des problèmes réputés impossibles', 'Comprendre la nature de la pensée'],
  },
  skills: [
    { name: 'Génie mathématique', score: 100, impact: 'Invente la machine universelle (1936) — socle de l’informatique théorique.' },
    { name: 'Cryptanalyse', score: 98, impact: 'Conçoit la Bombe (1940-41) pour industrialiser le déchiffrage d’Enigma.' },
    { name: 'Informatique théorique', score: 96, impact: 'Machine ACE (1950) — ébauche des ordinateurs programmés modernes.' },
    { name: 'Influence & réseau', score: 72, impact: 'Conseiller décisif, mais personnalité trop en marge pour l’institution.' },
  ],
  strengths: [
    'Génie de l’abstraction formelle (calculabilité)',
    'Résolution de problèmes réputés insolubles (Enigma)',
    'Rigueur expérimentale avant la lettre',
  ],
  weaknesses: [
    'Malhabileté sociale marquée, isolement volontaire',
    'Désintérêt pour la politique et les honneurs',
    'Vulnérabilité émotionnelle face au rejet et à la stigmatisation',
  ],
  accomplishments: [
    { label: '« On Computable Numbers »', metric: 'Fonde la théorie de la calculabilité', year: '1936' },
    { label: 'Bombe de Bletchley Park', metric: 'Déchiffrage industrialisé d’Enigma — apport majeur à la victoire alliée', year: '1940–1941' },
    { label: 'Test de Turing', metric: 'Critère expérimental fondateur de l’IA', year: '1950' },
    { label: 'ACE — Automatic Computing Engine', metric: 'Conception d’un ordinateur électronique programmé', year: '1950' },
    { label: 'Grâce royale posthume', metric: 'Réhabilitation officielle de la condamnation de 1952', year: '2013' },
  ],
  legal: {
    proven: [
      {
        title: 'Condamnation de 1952 pour « gross indécence »',
        detail: 'Jugé coupable au titre de la loi britannique réprimant l’homosexualité ; traitement à l’œstrogène (castration chimique) comme alternative à la prison.',
        nuance: 'Condamnation légale de son époque, répudiée depuis — grâce royale accordée en 2013.',
      },
    ],
    ongoing: [],
    unproven: [],
  },
  voiceOff: {
    script:
      'Alan Turing. L’homme qui a appris aux machines à penser. Né à Londres en 1912, ce mathématicien britannique transforme en 1936 l’abstraction la plus pure en machine universelle : la machine de Turing. Pendant la guerre, à Bletchley Park, il brise les codes d’Enigma et change le cours du conflit. En 1950, il pose la question qui hante encore nos laboratoires : une machine peut-elle imiter l’esprit humain ? Le test de Turing est né. Génie solitaire, il sera condamné en 1952 pour son homosexualité, castré chimiquement, puis gracié à titre posthume en 2013. Son legs : l’informatique entière. Sa leçon : la logique la plus froide au service de la cause la plus humaine. Et vous, quelle question poseriez-vous à cette conscience calculable ?',
    beats: {
      face: 'Alan Turing. Né à Londres en 1912, le prodige britannique qui a imaginé la machine universelle.',
      profile: 'Mathématicien et cryptanalyste : Enigma brisée à Bletchley Park, la guerre raccourcie.',
      back: 'Test de Turing, 1950 : la question de l’esprit machine posée à la science.',
      top: 'Condamné en 1952, gracié en 2013 : un génie brisé par l’intolérance d’un siècle.',
    },
  },
  generatedAt: GENERATED_AT,
  generatedBy: 'exemple — fiche pré-validée',
};

const curie: DossierData = {
  entityType: 'real',
  fullName: 'Marie Curie',
  title: 'Physicienne & chimiste — double prix Nobel',
  identityLine: '1867–1934 · Polonaise puis Française · Physique · Chimie · Radioactivité',
  era: '1867–1934',
  nationality: 'Polonaise, naturalisée Française',
  domain: 'Physique · Chimie · Radioactivité',
  summary:
    'Physicienne et chimiste née Skłodowska à Varsovie, naturalisée française. Co-découvreuse du polonium et du radium (1898), elle reçoit les prix Nobel de physique (1903, avec Pierre Curie et Henri Becquerel) et de chimie (1911) — un record qui tient encore. Fondatrice de l’Institut du radium, elle déploie des unités de radiologie mobiles (« petits Curies ») pendant la Grande Guerre. Elle meurt en 1934 d’une anémie aplasique, conséquence d’expositions chroniques aux radiations.',
  objectivityNote:
    'Archives de l’Institut Curie et de l’Académie des sciences, discours Nobel 1903/1911, biographies scientifiques de référence (E. Curie, R. Reid).',
  biometrics: {
    heightCm: null,
    weightKg: null,
    weightKind: 'inconnu',
    build: 'Corpulence menue',
    posture: 'Réservée, déterminée',
    distinctiveSigns: 'Aucune mensuration officielle — silhouette menue décrite par ses proches',
    measurementContext: 'Aucune mensuration officielle publiée — portraits d’époque et témoignages',
  },
  psychology: {
    dominantProfile: 'Visionnaire rigoureuse',
    philosophicalCurrent: 'Humanisme scientifique',
    translationInActs:
      'Curie ne sépare jamais le savoir du devoir : elle refuse de breveter la méthode d’extraction du radium pour que toute l’humanité en bénéficie, offre « un gramme de radium » à la recherche française, et traverse le front de 1914-18 avec ses voitures de radiologie. La science n’est pas un prestige — c’est un service, et elle en paie le prix dans son propre corps.',
    temperament: ['Tenace', 'Réservée', 'Altruiste'],
    motivators: ['Élucider la matière invisible', 'Mettre la science au service de tous'],
  },
  skills: [
    { name: 'Physique expérimentale', score: 98, impact: 'Isole le polonium et le radium (1898) — radioactivité mesurée et quantifiée.' },
    { name: 'Chimie analytique', score: 96, impact: 'Traite des tonnes de pechblende pour extraire 0,1 g de radium.' },
    { name: 'Résilience', score: 92, impact: 'Surmonte pauvreté, sexisme académique et campagnes de presse — et tient.' },
    { name: 'Influence & réseau', score: 78, impact: 'Fondatrice de l’Institut du radium ; la science française rayonne par elle.' },
  ],
  strengths: [
    'Rigueur expérimentale dans des conditions extrêmes (hangar de la rue Lhomond)',
    'Ténacité absolue — campagnes de mesure de plusieurs tonnes de minerai',
    'Altruisme scientifique : renonce aux brevets sur le radium',
  ],
  weaknesses: [
    'Expositions imprudentes aux rayonnements (aucune protection connue)',
    'Mépris des dangers pour sa santé — porte presque des flacons sur elle',
    'Réserve extrême : peine à déléguer et à se protéger politiquement',
  ],
  accomplishments: [
    { label: 'Découverte du polonium et du radium', metric: 'Deux nouveaux éléments isolés', year: '1898' },
    { label: 'Prix Nobel de physique', metric: 'Partagé avec P. Curie et H. Becquerel — première femme Nobel', year: '1903' },
    { label: 'Prix Nobel de chimie', metric: 'Seule personne à ce jour double lauréate', year: '1911' },
    { label: '« Petits Curies »', metric: '~20 unités mobiles de radiologie sur le front, des milliers de blessés', year: '1914–1918' },
    { label: 'Panthéonisation', metric: 'Entrée au Panthéon avec Pierre Curie — première femme pour ses propres mérites', year: '1995' },
  ],
  legal: {
    proven: [],
    ongoing: [],
    unproven: [],
  },
  voiceOff: {
    script:
      'Marie Curie. La femme qui a mesuré l’invisible. Née à Varsovie en 1867, elle fuit l’occupation russe et s’installe à Paris, où la Sorbonne devient son laboratoire. En 1898, elle co-découvre deux éléments nouveaux : le polonium et le radium. En 1903, elle reçoit le prix Nobel de physique ; en 1911, celui de chimie. Personne, homme ou femme, n’a fait mieux depuis. Pendant la Grande Guerre, elle traverse le front à bord de ses « petits Curies », des voitures de radiologie qui sauvent des milliers de vies. Elle meurt en 1934 des suites de ses propres recherches, irradiée par la matière qu’elle a révélée. Son gramme de radium appartient à la science, jamais à elle. La science, pour elle, n’avait pas de propriétaire — seulement des héritiers.',
    beats: {
      face: 'Marie Curie, née Skłodowska à Varsovie en 1867 — la Sorbonne sera son laboratoire.',
      profile: '1898 : polonium et radium. La radioactivité reçoit enfin un nom et un visage.',
      back: 'Deux Nobel, 1903 et 1911 — jamais égalé, jamais dépassé depuis.',
      top: 'Irradiée par sa propre découverte, elle appartient à la science sans retour.',
    },
  },
  generatedAt: GENERATED_AT,
  generatedBy: 'exemple — fiche pré-validée',
};

const holmes: DossierData = {
  entityType: 'fictional',
  fullName: 'Sherlock Holmes',
  title: 'Détective consultatif — personnage fictif (canon Doyle)',
  identityLine: 'Époque victorienne · Britannique · Déduction criminelle (fiction)',
  era: 'Époque victorienne & édouardienne (1887–1927)',
  nationality: 'Britannique',
  domain: 'Déduction criminelle (fiction)',
  summary:
    'Détective consultatif créé par Sir Arthur Conan Doyle, apparu dans « Une étude en rouge » (1887). Résout des affaires par l’observation scientifique, la chimie et la déduction logique depuis le 221B Baker Street. Personnage de fiction : les mensurations et scores ci-dessous sont des estimations dérivées du canon littéraire, pas des mesures. Aucune allégation juridique n’est applicable.',
  objectivityNote:
    'Canon littéraire (4 romans, 56 nouvelles, 1887–1927) et exégèse holmésienne. Personnage fictif — aucune source primaire réelle.',
  biometrics: {
    heightCm: 183,
    weightKg: null,
    weightKind: 'estimé',
    build: 'Mince, athlétique',
    posture: 'Alerte, nerveuse',
    distinctiveSigns: 'Profil aquilin, pipe, deerstalker (illustrations), Violon',
    measurementContext: 'Descriptions du canon Doyle (« plutôt plus d’un mètre quatre-vingts ») — personnage fictif',
  },
  psychology: {
    dominantProfile: 'Observateur rationaliste',
    philosophicalCurrent: 'Rationalisme empirique',
    translationInActs:
      'Holmes ne théorise jamais sans données : « Quand on a éliminé l’impossible, ce qui reste, si improbable soit-il, est nécessairement la vérité. » La science du renseignement moderne repose sur le même socle — collecte, exclusion, conclusion. Mais son observation est aussi une arme sociale : un regard qui classe les gens en trois secondes.',
    temperament: ['Observateur', 'Déductif', 'Détaché émotionnellement'],
    motivators: ['La vérité factuelle', 'La stimulation intellectuelle — l’ennui le « possède »'],
  },
  skills: [
    { name: 'Observation', score: 100, impact: 'Déduit parcours, métier et dernière action en un regard (canon).' },
    { name: 'Déduction logique', score: 98, impact: '« Éliminer l’impossible » — méthode fondatrice de la criminalistique.' },
    { name: 'Sciences appliquées', score: 90, impact: 'Laboratoire improvisé au 221B : chimie, taches, dissolutions.' },
    { name: 'Dissuasion & filature', score: 85, impact: 'Maîtrise des déguisements et des filatures urbaines.' },
  ],
  strengths: [
    'Observation scientifique poussée à l’extrême',
    'Connaissance encyclopédique ciblée (cendres, sols, poisons)',
    'Déduction sous pression — immunisé contre la panique sociale',
  ],
  weaknesses: [
    'Ennui chronique sans affaire — colères noires, violon à 2h du matin',
    'Mépris des convenances et des hiérarchies (y compris policières)',
    'Dépendance aux stimulants en période de vache maigre (canon)',
  ],
  accomplishments: [
    { label: '« Une étude en rouge »', metric: 'Première apparition dans la presse (Beeton’s Christmas Annual)', year: '1887' },
    { label: 'Le canon Doyle', metric: '4 romans, 56 nouvelles — corpus fondateur du roman policier', year: '1887–1927' },
    { label: '« The Science of Deduction »', metric: 'Méthode structurée d’observation scientifique', year: '1888' },
    { label: 'Héritage criminalistique réel', metric: 'A inspiré les premières unités de police scientifique', year: 'XXe s.' },
  ],
  legal: {
    proven: [],
    ongoing: [],
    unproven: [],
  },
  voiceOff: {
    script:
      'Sherlock Holmes. L’homme qui n’existe pas, et pourtant. Créé par Arthur Conan Doyle en 1887, ce détective consultatif vit au 221B Baker Street, entre pipe, violon et fioles de chimie. Sa méthode tient en une phrase : quand on a éliminé l’impossible, la vérité qui reste est la seule possible. Il observe une montre et en déduit trois générations de chagrin. Il regarde un inconnu et lit sa profession comme un journal. Intelligence froide, ennui chronique, mépris des mondanités : le génie ne pardonne pas la médiocrité. Le canon compte soixante aventures, quatre romans, cinquante-six nouvelles. Londres ne l’a jamais rencontré — la police scientifique, si. La question n’est pas de savoir s’il a existé, mais pourquoi nous avons tant besoin qu’il ait existé.',
    beats: {
      face: 'Sherlock Holmes : l’homme qui n’existe pas — et pourtant.',
      profile: 'Déduction, observation, chimie : la vérité par élimination.',
      back: 'Soixante aventures, un fantôme plus réel que les vivants.',
      top: 'Pourquoi la science a-t-elle si bien retenu les leçons d’un fictif ?',
    },
  },
  generatedAt: GENERATED_AT,
  generatedBy: 'exemple — fiche pré-validée (personnage fictif)',
};

export const EXAMPLE_PERSONAS: DossierData[] = [turing, curie, holmes];

export const EXAMPLE_PERSONA_ENTRIES: DossierLibraryEntry[] = EXAMPLE_PERSONAS.map((dossier, i) => ({
  id: `example-${['alan-turing', 'marie-curie', 'sherlock-holmes'][i]}`,
  name: dossier.fullName,
  title: dossier.title,
  portraitUrl: null,
  createdAt: GENERATED_AT,
  clips: 0,
  example: true,
  dossier,
}));
