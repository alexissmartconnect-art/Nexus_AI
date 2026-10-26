// Vérification réelle (pas de simulation) des cartes de la bibliothèque : ANCIENNES (git HEAD de la branche de base)
// vs NOUVELLES, envoyées à gemini-3.5-flash-lite puis validées par src/lib/promptStructures.ts.
// Usage : GEMINI_API_KEY=... npx tsx scripts/verify-prompt-structures.ts [sortie.json]
// La clé n'est jamais affichée ni écrite.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { MEDIA_PROMPT_CARDS } from '../src/data/mediaPromptCards';
import { generateFl2vaPrompt } from '../src/lib/fl2vaGenerate';
import {
  parseSunoPack, validateFl2vaPrompt, validateKlingPrompt, validateKreaPrompt, validateLtxPrompt, validateSunoPack, validateUdioPrompt,
  type PromptCheck,
} from '../src/lib/promptStructures';

const MODEL = 'gemini-3.5-flash-lite';
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error('GEMINI_API_KEY manquante.'); process.exit(1); }
const BASE_REF = process.env.BASE_REF || 'fiabilite/etape-4-byok';

const oldSource = execSync(`git show ${BASE_REF}:src/data/defaultData.ts`, { encoding: 'utf8', maxBuffer: 20_000_000 });
function oldCardText(id: string): string {
  const i = oldSource.indexOf(`id: '${id}'`);
  if (i < 0) throw new Error(`carte ${id} introuvable dans ${BASE_REF}`);
  const j = oldSource.indexOf('text: `', i);
  let k = j + 7;
  while (!(oldSource[k] === '`' && oldSource[k - 1] !== '\\')) k++;
  return oldSource.slice(j + 7, k).replace(/\\`/g, '`');
}

interface Idea {
  idea: string; genre: string; mood: string; voice: string; tempo: string; lang: string; char: string; dialogue: string;
  decor: string; style: string; evolution: string; sound: string;
}
const IDEAS: Record<string, Idea[]> = {
  video: [
    { idea: 'une coureuse cyberpunk saute entre deux toits sous la pluie à Tokyo, de nuit', genre: 'cyberpunk', mood: 'tendue', voice: '', tempo: '', lang: '', char: 'une jeune femme en veste jaune, souffle court, mâchoire serrée', dialogue: 'aucun', decor: 'toits de Tokyo sous la pluie', style: 'photo cinéma néon', evolution: 'la pluie s\'intensifie', sound: 'pluie battante, sirène lointaine' },
    { idea: 'un vieux pêcheur répare ses filets au lever du soleil dans un petit port breton', genre: 'drame intimiste', mood: 'apaisée', voice: '', tempo: '', lang: '', char: 'un homme de 70 ans à la barbe blanche, pull bleu usé', dialogue: 'anglais : "Another day, another net."', decor: 'port breton au lever du jour', style: 'documentaire chaud', evolution: 'le soleil monte', sound: 'vagues, mouettes, cordages' },
    { idea: 'un chef japonais dresse un plat dans une cuisine animée, gros plan sur ses mains', genre: 'gastronomie', mood: 'concentrée', voice: '', tempo: '', lang: '', char: 'un chef en tablier blanc, regard concentré', dialogue: 'aucun', decor: 'cuisine de restaurant étoilé', style: 'cinéma chaud', evolution: 'le plat se complète', sound: 'poêle qui grésille, couteaux, jazz doux' },
    { idea: 'un astronaute fatigué regarde la Terre à travers la visière, une larme coule', genre: 'science-fiction', mood: 'mélancolique', voice: '', tempo: '', lang: '', char: 'un astronaute au visage fatigué', dialogue: 'aucun', decor: 'orbite terrestre', style: 'réaliste IMAX', evolution: 'la Terre tourne lentement', sound: 'respiration, craquements radio' },
  ],
  music: [
    { idea: 'un road trip de nuit sur la côte, nostalgie de la fin de l\'été', genre: 'synthwave', mood: 'nostalgique', voice: 'voix masculine éthérée', tempo: '110 BPM, la mineur', lang: 'anglais', char: '', dialogue: '', decor: '', style: '', evolution: '', sound: '' },
    { idea: 'une mère qui chante à son enfant avant qu\'il parte à l\'étranger', genre: 'folk acoustique', mood: 'tendre', voice: 'voix féminine douce et intime', tempo: '78 BPM, ré majeur', lang: 'français', char: '', dialogue: '', decor: '', style: '', evolution: '', sound: '' },
    { idea: 'une soirée en club où tout le monde oublie ses soucis', genre: 'house', mood: 'euphorique', voice: 'voix féminine soul, puissante', tempo: '124 BPM', lang: 'anglais', char: '', dialogue: '', decor: '', style: '', evolution: '', sound: '' },
    { idea: 'un duel de rappeurs dans une ruelle de Marseille au coucher du soleil', genre: 'rap français', mood: 'fière', voice: 'rappeur mélodique', tempo: '92 BPM', lang: 'français', char: '', dialogue: '', decor: '', style: '', evolution: '', sound: '' },
  ],
};

function fill(text: string, ideaSet: Idea): string {
  return text.replace(/\[([A-ZÀÉÈÊÎÏÔÙÛÇ0-9_][A-ZÀÉÈÊÎÏÔÙÛÇ0-9_ \-:\/,'.?!]{1,90})\]/g, (_m, name: string) => {
    const n = name.toUpperCase();
    if (/IMAGE DE RÉFÉRENCE/.test(n)) return 'non';
    if (/TEXTE À L'ÉCRAN/.test(n)) return 'aucun';
    if (/DURÉE EN SECONDES/.test(n)) return '8';
    if (/DURÉE EN MINUTES/.test(n)) return '3';
    if (/VERSION KLING/.test(n)) return '4.0';
    if (/TEMPO|BPM/.test(n)) return ideaSet.tempo || '100 BPM';
    if (/LANGUE/.test(n)) return ideaSet.lang || 'anglais';
    if (/^GENRE|GENRE ET/.test(n)) return ideaSet.genre + (/AMBIANCE/.test(n) ? `, ambiance ${ideaSet.mood}` : '');
    if (/AMBIANCE SONORE|SONS D'AMBIANCE/.test(n)) return ideaSet.sound;
    if (/^AMBIANCE/.test(n)) return ideaSet.mood;
    if (/^PERSONNAGE/.test(n)) return ideaSet.char || 'aucun';
    if (/VOIX/.test(n) && !/PERSONNAGE/.test(n)) return ideaSet.voice || 'voix expressive';
    if (/PERSONNAGE ET VOIX|PERSONNAGE ET ACTION|DESCRIPTION DU PERSONNAGE/.test(n)) return ideaSet.char;
    if (/SECOND PERSONNAGE/.test(n)) return 'aucun';
    if (/RÉPLIQUE|DIALOGUE/.test(n)) return ideaSet.dialogue;
    if (/DÉCOR/.test(n) && !/SITUATION/.test(n)) return ideaSet.decor;
    if (/STYLE VISUEL/.test(n)) return ideaSet.style;
    if (/ÉVOLUTION/.test(n)) return ideaSet.evolution;
    if (/ARTISTE/.test(n)) return 'aucun';
    if (/MOTS CLÉS/.test(n)) return 'aucun';
    return ideaSet.idea;
  });
}

function blocks(out: string): string[] {
  return [...out.matchAll(/```[a-z]*\n([\s\S]*?)\n```/gi)].map((m) => m[1].trim());
}

type Kind = 'ltx' | 'h3' | 'kling' | 'krea' | 'suno' | 'udio';
interface CardPlan { id: string; kind: Kind; set: 'video' | 'music'; n: number }
const PLAN: CardPlan[] = [
  { id: 'p8_ltx2_cinematic', kind: 'ltx', set: 'video', n: 4 },
  { id: 'p9_minimax_h3', kind: 'h3', set: 'video', n: 4 },
  { id: 'p_kling_cinematic', kind: 'kling', set: 'video', n: 2 },
  { id: 'p_krea2_realtime', kind: 'krea', set: 'video', n: 2 },
  { id: 'p_suno_master', kind: 'suno', set: 'music', n: 4 },
  { id: 'p_suno_style', kind: 'udio', set: 'music', n: 2 },
];

function judge(kind: Kind, out: string): { check: PromptCheck; extracted: string } {
  const b = blocks(out);
  if (kind === 'ltx') { const t = (b.find((x) => x.length > 80 && !/[\u00C0-\u00FF]{2}/.test(x.slice(0, 40))) || b[0] || out).trim(); return { extracted: t, check: validateLtxPrompt(t) }; }
  if (kind === 'h3') { const t = (b[0] || out).trim(); return { extracted: t, check: validateFl2vaPrompt(t, { hasReference: false }) }; }
  if (kind === 'kling') { const t = (b[0] || out).trim(); return { extracted: t, check: validateKlingPrompt(t, { durationSec: 8 }) }; }
  if (kind === 'krea') { const t = (b[0] || out).trim(); return { extracted: t, check: validateKreaPrompt(t) }; }
  if (kind === 'suno') {
    const pack = parseSunoPack(out);
    if (pack) return { extracted: JSON.stringify(pack, null, 1), check: validateSunoPack(pack) };
    const errors = ['Pack Title / Style of Music / Exclude Styles / Lyrics absent (format non reconnu).'];
    const style = b[0] || '';
    if (style.length > 1000) errors.push(`Style trop long (${style.length}).`);
    if (!/\[(Intro|Verse|Chorus)/i.test(out)) errors.push('Aucune balise de section dans les paroles.');
    return { extracted: style.slice(0, 400), check: { ok: false, errors, warnings: [] } };
  }
  const style = (b[0] || out.split('\n').find((l) => /,/.test(l)) || '').trim();
  return { extracted: style, check: validateUdioPrompt(style, '') };
}

async function ask(prompt: string): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY! },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
    });
    if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 2500 * (attempt + 1))); continue; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j: any = await res.json();
    return (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('').trim();
  }
  throw new Error('Échec après 4 essais (429/5xx).');
}

async function main() {
  const results: any[] = [];
  for (const plan of PLAN) {
    const card = MEDIA_PROMPT_CARDS.find((c) => c.id === plan.id)!;
    const ideas = IDEAS[plan.set].slice(0, plan.n);
    for (const [k, idea] of ideas.entries()) {
      for (const version of ['old', 'new'] as const) {
        const text = fill(version === 'old' ? oldCardText(plan.id) : card.text, idea);
        let out = '', error = '';
        try { out = await ask(text); } catch (e: any) { error = String(e.message || e); }
        const verdict = out ? judge(plan.kind, out) : { extracted: '', check: { ok: false, errors: [error], warnings: [] } };
        results.push({ card: plan.id, kind: plan.kind, idea: k + 1, version, ok: verdict.check.ok, errors: verdict.check.errors, warnings: verdict.check.warnings, extracted: verdict.extracted, output: out });
        console.log(`${plan.id} #${k + 1} ${version}: ${verdict.check.ok ? 'OK' : 'KO'} ${verdict.check.errors.slice(0, 2).join(' | ').slice(0, 140)}`);
      }
    }
  }
  // Chaîne complète FL2VA : prompt utilisateur court → spec JSON (modèle) → composition + validation déterministes.
  let pipeline = 0;
  for (const [k, idea] of IDEAS.video.entries()) {
    const quoted = /"[^"]+"/.test(idea.dialogue) ? ` Il dit ${idea.dialogue.replace(/^[^:]*:\s*/, '')}` : '';
    const r = await generateFl2vaPrompt(`${idea.idea}.${quoted}`, { llm: ({ system, user }) => ask(`${system}\n\n${user}`), models: ['pipeline'], attemptsPerModel: 2 });
    if (r.check.ok && !r.degraded) pipeline++;
    results.push({ card: 'fl2va_pipeline', kind: 'h3', idea: k + 1, version: 'new', ok: r.check.ok && !r.degraded, errors: r.check.errors, warnings: r.check.warnings, extracted: r.text, output: r.text, source: r.source, log: r.log });
    console.log(`fl2va_pipeline #${k + 1}: ${r.check.ok ? 'OK' : 'KO'} source=${r.source}${r.degraded ? ' (dégradé)' : ''}`);
  }
  console.log(`Chaîne FL2VA (idée courte → format) : ${pipeline}/${IDEAS.video.length} conformes sans repli.`);
  const summary: Record<string, { old: string; new: string }> = {};
  for (const plan of PLAN) {
    const r = results.filter((x) => x.card === plan.id);
    const f = (v: string) => { const s = r.filter((x) => x.version === v); return `${s.filter((x) => x.ok).length}/${s.length}`; };
    summary[plan.id] = { old: f('old'), new: f('new') };
  }
  console.log('\nRésumé conformes (ancien → nouveau) :', JSON.stringify(summary));
  writeFileSync(process.argv[2] || '/tmp/prompt-verification.json', JSON.stringify({ model: MODEL, date: new Date().toISOString(), summary, results }, null, 2));
}
main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
