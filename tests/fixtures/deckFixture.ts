import { deflateSync } from 'node:zlib';
import type { Deck, DeckSlide, ThemeId } from '../../src/lib/deck/types';

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** PNG dégradé synthétique (pour les tests de rendu uniquement). */
export function makePngDataUrl(w: number, h: number, c1 = [60, 90, 200], c2 = [220, 90, 160]): string {
  const raw = new Uint8Array((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const t = (x / w + y / h) / 2;
      for (let k = 0; k < 3; k++) raw[y * (w * 3 + 1) + 1 + x * 3 + k] = Math.round(c1[k] + (c2[k] - c1[k]) * t);
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(raw))), chunk('IEND', new Uint8Array(0))];
  const total = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return `data:image/png;base64,${Buffer.from(out).toString('base64')}`;
}

/** Deck de TEST (contenu fictif, chiffres d'exemple) couvrant les 15 mises en page. */
export function fixtureDeck(theme: ThemeId = 'obsidian', withImages = true): Deck {
  const img = (w: number, h: number, prompt: string) => ({ prompt, status: 'ok' as const, data: makePngDataUrl(w, h), provider: 'test', free: true });
  const slides: DeckSlide[] = [
    { layout: 'cover', title: 'Stratégie produit 2027 : accélérer sans perdre en qualité', subtitle: 'Deck de test : contenu fictif servant à valider la mise en page', kicker: 'Revue stratégique', notes: 'Ouverture : rappeler le contexte et l\'objectif de la réunion.', image: withImages ? img(384, 512, 'abstract') : undefined },
    { layout: 'agenda', title: 'Au programme', bullets: ['Contexte et enjeux', 'Marché et chiffres clés', 'Notre approche en 4 étapes', 'Comparaison des options', 'Feuille de route', 'Décisions attendues'], notes: 'Présenter le déroulé.' },
    { layout: 'section', title: 'Contexte et enjeux', subtitle: 'Pourquoi agir maintenant', notes: 'Transition.' },
    { layout: 'bullets', title: 'Trois constats qui justifient le changement', bullets: ['Les cycles de livraison se sont allongés de manière continue depuis deux ans', 'Les équipes passent plus de temps à coordonner qu\'à construire', 'Les clients attendent des mises à jour visibles chaque trimestre'], notes: 'Insister sur le deuxième constat.', image: withImages ? img(256, 256, 'team') : undefined, kicker: 'Contexte' },
    { layout: 'image_split', title: 'Une expérience pensée de bout en bout', bullets: ['Un parcours unique du premier contact au support', 'Des écrans simples, testés avec de vrais utilisateurs', 'Des défauts raisonnables qui évitent les réglages'], notes: 'Montrer la maquette.', image: withImages ? img(384, 512, 'ux', ) : undefined },
    { layout: 'stats', title: 'Les chiffres clés du trimestre', stats: [{ value: '42 %', label: 'Taux d\'adoption', detail: 'Part des comptes actifs sur la nouvelle version' }, { value: '3,1 j', label: 'Délai moyen de réponse', detail: 'Mesuré sur les tickets de niveau 1' }, { value: '+18', label: 'Score de satisfaction', detail: 'Enquête interne, échantillon test' }], source: 'Données d\'exemple (test)', notes: 'Commenter chaque chiffre.' },
    { layout: 'big_number', title: 'Un levier majeur : la réduction des délais', stats: [{ value: '-35 %', label: 'de délai de livraison après automatisation', detail: 'Hypothèse de travail, à confirmer' }], bullets: ['Moins de relectures manuelles', 'Déploiements plus fréquents'], source: 'Estimation à vérifier (aucune source fournie)', notes: 'Rester prudent sur le chiffre.' },
    { layout: 'chart', title: 'Un chiffre d\'affaires en nette progression', chart: { kind: 'bar', title: 'CA par trimestre (M€)', unit: 'M€', labels: ['T1', 'T2', 'T3', 'T4'], series: [{ name: 'CA', values: [12.4, 15.1, 17.8, 21.3] }], takeaway: 'Croissance régulière de +17 % par trimestre' }, source: 'Données d\'exemple (test)', notes: 'Détailler T4.' },
    { layout: 'chart', title: 'Répartition des canaux', chart: { kind: 'doughnut', labels: ['Direct', 'Partenaires', 'Web', 'Autres'], series: [{ name: 'Part', values: [45, 25, 20, 10] }] }, source: 'Données d\'exemple (test)', notes: 'Part des canaux.' },
    { layout: 'chart', title: 'Évolution comparée sur 5 mois', chart: { kind: 'line', title: 'Indice (base 100)', labels: ['Jan', 'Fév', 'Mar', 'Avr', 'Mai'], series: [{ name: 'Produit A', values: [100, 108, 115, 124, 133] }, { name: 'Produit B', values: [100, 103, 101, 107, 111] }] }, source: 'Données d\'exemple (test)', notes: 'Comparer.' },
    { layout: 'chart', title: 'Poids de chaque levier', chart: { kind: 'hbar', unit: '%', labels: ['Automatisation', 'Formation', 'Outils internes', 'Partenariats'], series: [{ name: 'Impact', values: [38, 27, 21, 14] }] }, source: 'Données d\'exemple (test)', notes: 'Classer.' },
    { layout: 'timeline', title: 'Feuille de route en 5 jalons', steps: [{ label: 'T1 2027', title: 'Cadrage', detail: 'Objectifs, périmètre et équipe projet' }, { label: 'T2 2027', title: 'Prototype', detail: 'Première version testée en interne' }, { label: 'T3 2027', title: 'Pilote', detail: 'Déploiement auprès de dix clients' }, { label: 'T4 2027', title: 'Lancement', detail: 'Ouverture à tous les clients' }, { label: 'T1 2028', title: 'Optimisation', detail: 'Mesure et ajustements' }], notes: 'Insister sur le pilote.' },
    { layout: 'comparison', title: 'Construire en interne ou acheter ?', columns: [{ heading: 'Construire', points: ['Maîtrise totale de la feuille de route', 'Coût initial élevé', 'Délai de 12 mois minimum'] }, { heading: 'Acheter', points: ['Mise en route en quelques semaines', 'Dépendance à un fournisseur', 'Personnalisation limitée'] }], subtitle: 'Recommandation : acheter, puis internaliser les briques stratégiques', notes: 'Trancher.' },
    { layout: 'two_column', title: 'Forces et points de vigilance', columns: [{ heading: 'Forces', points: ['Équipe expérimentée', 'Base clients fidèle', 'Marque reconnue'] }, { heading: 'Vigilance', points: ['Dette technique', 'Dépendance à deux clients', 'Recrutements tendus'] }], notes: 'Équilibrer.' },
    { layout: 'table', title: 'Comparatif des offres', table: { headers: ['Offre', 'Prix mensuel', 'Utilisateurs', 'Support'], rows: [['Essentiel', '19 €', '5', 'Email'], ['Pro', '49 €', '25', 'Email + chat'], ['Entreprise', 'Sur devis', 'Illimité', 'Dédié']] }, source: 'Grille d\'exemple (test)', notes: 'Choisir Pro.' },
    { layout: 'quote', title: 'Principe directeur', quote: { text: 'La qualité n\'est pas un coût : c\'est ce qui nous permet d\'aller vite longtemps.' }, notes: 'Pause.' },
    { layout: 'closing', title: 'Décisions attendues aujourd\'hui', subtitle: 'Trois validations pour lancer le projet', bullets: ['Valider le périmètre du pilote', 'Désigner le sponsor exécutif', 'Libérer le budget du premier trimestre'], notes: 'Conclure et demander les décisions.' },
    { layout: 'sources', title: 'Sources', bullets: ['Données d\'exemple (test)', 'Grille d\'exemple (test)'], notes: '' },
  ];
  return { title: 'Stratégie produit 2027', subtitle: 'Deck de test', author: 'Équipe produit', language: 'fr', theme, slides, createdAt: '2026-10-26T10:00:00.000Z' };
}
