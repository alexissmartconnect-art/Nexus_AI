/**
 * Dossier Renseignement — « Lancement » : playbook local du compte social.
 *
 * Ce que fait ce module (honnêtement) : une PLANIFICATION locale, 100 % manuelle et
 * persistée sur la machine (localStorage). AUCUNE donnée n'est envoyée à TikTok,
 * Instagram, YouTube ou Facebook ; les métriques sont saisies à la main et les
 * moyennes sont calculées côté navigateur. Le générateur n'est pas sollicité ici.
 *
 * Source : brief « Plan TikTok viral fiches hologrammes 3D » (Gemini, 19/11/2026).
 */

export const LAUNCH_STORAGE_KEY = 'nexus.dossier.launch.v1';

export type LaunchStatus = 'a-generer' | 'fiche' | 'video' | 'programmee' | 'publiee';
export type LaunchPlatform = 'tiktok' | 'reels' | 'shorts' | 'facebook';

export interface LaunchPost {
  id: string;
  subject: string;
  status: LaunchStatus;
  views?: number | null;
  retention?: number | null; // % moyen regardé
  comments?: number | null;
  note?: string;
}

export interface LaunchState {
  handle: string;
  startDate: string; // yyyy-mm-dd
  time: string; // HH:mm
  platforms: Record<LaunchPlatform, boolean>;
  posts: LaunchPost[];
}

export const STATUS_ORDER: LaunchStatus[] = ['a-generer', 'fiche', 'video', 'programmee', 'publiee'];
export const STATUS_LABEL: Record<LaunchStatus, string> = {
  'a-generer': 'À générer',
  fiche: 'Fiche prête',
  video: 'Vidéo prête',
  programmee: 'Programmée',
  publiee: 'Publiée',
};
export const STATUS_TONE: Record<LaunchStatus, string> = {
  'a-generer': 'text-zinc-500 border-white/10',
  fiche: 'text-cyan-300 border-cyan-400/40 bg-cyan-500/10',
  video: 'text-violet-300 border-violet-400/40 bg-violet-500/10',
  programmee: 'text-amber-300 border-amber-400/40 bg-amber-500/10',
  publiee: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/10',
};
export const nextStatus = (s: LaunchStatus): LaunchStatus => STATUS_ORDER[(STATUS_ORDER.indexOf(s) + 1) % STATUS_ORDER.length];

/** Les 10 sujets d'amorçage du brief (mix internationaux très recherchés — modifiables). */
export const DEFAULT_SUBJECTS: string[] = [
  'Elon Musk',
  'Cristiano Ronaldo',
  'Napoléon Bonaparte',
  'Taylor Swift',
  'Pablo Escobar',
  'Steve Jobs',
  'Alan Turing',
  'Marie Curie',
  'Cléopâtre',
  'Albert Einstein',
];

export const MAX_LAUNCH_POSTS = 25;
export const DEFAULT_LAUNCH_COUNT = 10;

export const HASHTAGS_BASE: Record<LaunchPlatform, string[]> = {
  tiktok: ['#analyse', '#biographie', '#culturegenerale', '#hologramme'],
  reels: ['#analyse', '#biographie', '#hologramme', '#pourtoi'],
  shorts: ['#shorts', '#analyse', '#biographie', '#hologramme'],
  facebook: ['#histoire', '#biographie', '#analyse'],
};

const THEME_TAGS: Array<{ re: RegExp; tags: string[] }> = [
  { re: /turing|curie|einstein|newton|darwin|scientifique|science/i, tags: ['#science', '#genie'] },
  { re: /bonaparte|cleopatre|cléopâtre|cleopatra|napoleon|tsar|romain|antiquit/i, tags: ['#histoire', '#antiquité'] },
  { re: /ronaldo|messi|jordan|ali|sport|boxe|football|basket|ath/i, tags: ['#sport', '#légende'] },
  { re: /swift|taylor|musique|beatles|elvis|gaga/i, tags: ['#musique', '#pop'] },
  { re: /musk|jobs|gates|bezos|zuckerberg|business|entrepreneur/i, tags: ['#business', '#entrepreneuriat'] },
  { re: /escobar|pablo|crim|crime|mafia/i, tags: ['#vraiecrime', '#histoire'] },
];

/** Hashtags suggérés : base de la plateforme + tags du thème du sujet (heuristique, éditable). */
export function suggestHashtags(subject: string, platforms: LaunchPlatform[]): string[] {
  const out = new Set<string>();
  for (const p of platforms) for (const t of HASHTAGS_BASE[p] ?? []) out.add(t);
  for (const theme of THEME_TAGS) if (theme.re.test(subject)) for (const t of theme.tags) out.add(t);
  return [...out].slice(0, 8);
}

export const newPost = (subject = ''): LaunchPost => ({
  id: `post_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  subject,
  status: 'a-generer',
  views: null,
  retention: null,
  comments: null,
  note: '',
});

export function defaultLaunchState(): LaunchState {
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
  const iso = tomorrow.toISOString().slice(0, 10);
  return {
    handle: '@NomDuCompte',
    startDate: iso,
    time: '18:30',
    platforms: { tiktok: true, reels: true, shorts: true, facebook: true },
    posts: DEFAULT_SUBJECTS.map((s) => newPost(s)),
  };
}

export function loadLaunch(): LaunchState {
  try {
    const raw = localStorage.getItem(LAUNCH_STORAGE_KEY);
    if (!raw) return defaultLaunchState();
    const parsed = JSON.parse(raw) as Partial<LaunchState>;
    const base = defaultLaunchState();
    return {
      handle: typeof parsed.handle === 'string' ? parsed.handle : base.handle,
      startDate: typeof parsed.startDate === 'string' ? parsed.startDate : base.startDate,
      time: typeof parsed.time === 'string' ? parsed.time : base.time,
      platforms: { ...base.platforms, ...(parsed.platforms ?? {}) },
      posts: Array.isArray(parsed.posts) && parsed.posts.length
        ? parsed.posts.slice(0, MAX_LAUNCH_POSTS).map((p: any) => ({
            id: typeof p?.id === 'string' ? p.id : newPost().id,
            subject: typeof p?.subject === 'string' ? p.subject : '',
            status: STATUS_ORDER.includes(p?.status) ? (p.status as LaunchStatus) : 'a-generer',
            views: typeof p?.views === 'number' ? p.views : null,
            retention: typeof p?.retention === 'number' ? p.retention : null,
            comments: typeof p?.comments === 'number' ? p.comments : null,
            note: typeof p?.note === 'string' ? p.note : '',
          }))
        : base.posts,
    };
  } catch {
    return defaultLaunchState();
  }
}

export function saveLaunch(state: LaunchState): void {
  try { localStorage.setItem(LAUNCH_STORAGE_KEY, JSON.stringify(state)); } catch { /* quota — silencieux */ }
}

export interface ScheduleRow {
  index: number;
  subject: string;
  status: LaunchStatus;
  date: Date;
  label: string;
}

/** Calcule la date de publication de chaque ligne (1 vidéo / jour à l'heure choisie). */
export function buildSchedule(state: LaunchState): ScheduleRow[] {
  const [hh = 18, mm = 30] = (state.time || '18:30').split(':').map((n) => parseInt(n, 10) || 0);
  const start = new Date(`${state.startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return [];
  start.setHours(hh, mm, 0, 0);
  const fmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return state.posts.map((post, i) => {
    const date = new Date(start.getTime() + i * 24 * 3600 * 1000);
    return { index: i + 1, subject: post.subject, status: post.status, date, label: fmt.format(date) };
  });
}

export interface LaunchAverages {
  published: number;
  views: number | null;
  retention: number | null;
  comments: number | null;
}

export function averages(posts: LaunchPost[]): LaunchAverages {
  const pub = posts.filter((p) => p.status === 'publiee');
  const nums = (key: 'views' | 'retention' | 'comments') => pub.map((p) => p[key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avg = (arr: number[]) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);
  return { published: pub.length, views: avg(nums('views')), retention: avg(nums('retention')), comments: avg(nums('comments')) };
}

/** Verdict d'optimisation selon la rétention moyenne (règles du brief). */
export function retentionAdvice(avgRetention: number | null): string {
  if (avgRetention == null) return 'Publiez quelques vidéos et saisissez la rétention moyenne : le diagnostic s’affichera ici.';
  if (avgRetention < 40) return 'Rétention < 40 % — le public décroche tôt : raccourcissez le beat « philosophie » à 4 s, passez plus vite aux accomplissements et aux controverses.';
  if (avgRetention < 60) return 'Rétention correcte — testez des accroches plus agressives sur les 3 premières secondes (question directe à l’écran).';
  return 'Rétention excellente — doublez la mise sur le format « Duel » (les vidéos comparatives doublent généralement les commentaires).';
}

export const LAUNCH_ADVICE: string[] = [
  'Batching : produisez vos 10 vidéos AVANT la première publication — jamais en flux tendu.',
  'Rythme : 1 vidéo par jour, idéalement entre 18h00 et 20h00.',
  'TikTok : mots-clés SEO dans la description + 3–4 hashtags ciblés ; activez les sous-titres dynamiques.',
  'YouTube Shorts : un titre clair avec le nom de la personnalité (« Analyse 3D : le vrai profil de … ») — les Shorts ont une durée de vie bien plus longue grâce à la recherche.',
  'Instagram Reels : publiez en Reel, puis un sondage en Story lié au sujet (ex. « D’accord avec la note de charisme ? ») pour booster l’engagement.',
  'Facebook Reels : publiez en parallèle via Meta Business Suite et partagez dans des groupes thématiques (histoire, actu, pop culture).',
  'La même vidéo part sur les 4 réseaux ; seules les métadonnées changent — ne publiez pas deux montages différents.',
  'Analysez la courbe de rétention : si la chute arrive pendant « Philosophie », raccourcissez ce beat et passez aux controverses.',
  'Après 20 modèles 3D : format « Duel » (deux fiches côte à côte) — généralement le double des commentaires. Voir l’onglet Duel.',
  'Mélangez des profils internationaux très recherchés pour tester ce qui retient (sport, business, histoire, pop).',
];

/** Export Markdown du plan de lancement (calendrier + conseils + moyennes). */
export function launchToMarkdown(state: LaunchState): string {
  const schedule = buildSchedule(state);
  const avg = averages(state.posts);
  const activePlatforms = (Object.keys(state.platforms) as LaunchPlatform[]).filter((p) => state.platforms[p]).join(' · ');
  const lines: string[] = [
    `# 🚀 PLAN DE LANCEMENT — ${state.handle}`,
    '',
    `**Plateformes :** ${activePlatforms || '(aucune sélectionnée)'} · **Rythme :** 1 vidéo/jour à ${state.time} · **Départ :** ${state.startDate}`,
    '',
    '## Calendrier éditorial',
    '',
    '| # | Date | Sujet | Statut |',
    '|---|------|-------|--------|',
    ...schedule.map((row) => `| ${row.index} | ${row.label} | ${row.subject || '—'} | ${STATUS_LABEL[row.status]} |`),
    '',
    '## Métriques publiées (saisie manuelle)',
    '',
    `- Vidéos publiées : **${avg.published}**`,
    `- Vues moyennes : **${avg.views ?? '—'}**`,
    `- Rétention moyenne : **${avg.retention != null ? `${avg.retention} %` : '—'}**`,
    `- Commentaires moyens : **${avg.comments ?? '—'}**`,
    `- Diagnostic : ${retentionAdvice(avg.retention)}`,
    '',
    '## Conseils du playbook',
    '',
    ...LAUNCH_ADVICE.map((a) => `- ${a}`),
    '',
    "_Plan local — aucune donnée envoyée aux plateformes. Synthèse Dossier Renseignement · Studio Nexus._",
  ];
  return lines.join('\n');
}
