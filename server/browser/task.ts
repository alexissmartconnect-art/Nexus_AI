/**
 * Mission autonome DANS le navigateur interne.
 *
 * Boucle courte et bornée : observation de la page → décision du modèle (une action) → exécution
 * réelle dans Chromium → nouvelle observation. Elle s'arrête sur `final`, sur le nombre d'étapes
 * ou sur la limite de temps. Elle ne partage ni les cookies ni les sessions de l'utilisateur,
 * ne saisit aucun identifiant et n'effectue aucun paiement (consigne explicite au modèle).
 */
import { extractJsonCandidates } from '../agent/decide';
import type { AgentLlm } from '../agent/types';
import { interpretAddress, searchUrl, type SearchEngine } from './policy';
import type { BrowserSession } from './session';

export const DEFAULT_TASK_STEPS = 8;
export const MAX_TASK_STEPS = 15;
export const TASK_TIME_MS = 150_000;

export type BrowserTaskEvent =
  | { type: 'started'; goal: string; maxSteps: number; url: string; title: string }
  | { type: 'step'; step: number; thought: string; action: Record<string, unknown> | null; description: string }
  | { type: 'observation'; step: number; summary: string; url: string; title: string; ok: boolean }
  | { type: 'final'; status: BrowserTaskStatus; summary: string; steps: number };

export type BrowserTaskStatus = 'done' | 'step_limit' | 'time_limit' | 'cancelled' | 'invalid_decision' | 'repeat' | 'error';

/** Signature stable d'une action : sert à détecter une boucle sans progrès. */
export function actionSignature(action: Record<string, unknown> | null, url: string): string {
  if (!action) return `none@${url}`;
  const pick = (value: unknown) => (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '');
  return [
    pick(action.type),
    pick(action.ref),
    pick(action.x),
    pick(action.y),
    pick(action.url),
    pick(action.query),
    pick(action.dy),
    pick(action.key),
    pick(action.text).slice(0, 120),
    typeof action.values === 'object' && action.values ? Object.keys(action.values as Record<string, unknown>).sort().join(',') : '',
    url,
  ].join('|');
}

export interface BrowserTaskInput {
  goal: string;
  maxSteps?: number;
  engine?: SearchEngine;
  session: BrowserSession;
  llm: AgentLlm;
  signal: AbortSignal;
  emit: (event: BrowserTaskEvent) => void;
  now?: () => number;
  timeMs?: number;
}

export interface BrowserTaskResult {
  status: BrowserTaskStatus;
  summary: string;
  steps: number;
}

const SYSTEM_PROMPT = `Tu es le pilote d'un vrai navigateur Chromium. Tu atteins l'objectif de l'utilisateur en une action à la fois.

Réponds UNIQUEMENT par un objet JSON, sans texte autour, l'un de :
{"thought":"raisonnement court","action":{"type":"open","url":"https://…"}}
{"thought":"…","action":{"type":"search","query":"mots clés"}}
{"thought":"…","action":{"type":"extract","kind":"links"}}
{"thought":"…","action":{"type":"click","ref":12}}
{"thought":"…","action":{"type":"type","ref":4,"text":"texte à saisir","submit":true}}
{"thought":"…","action":{"type":"press","key":"Enter"}}
{"thought":"…","action":{"type":"select","ref":7,"value":"France"}}
{"thought":"…","action":{"type":"fill","values":{"Courriel":"exemple@domaine.fr","Ville":"Lyon"}}}
{"thought":"…","action":{"type":"scroll","dy":600}}
{"thought":"…","action":{"type":"wait","ms":800}}
{"thought":"…","action":{"type":"back"}}
{"thought":"…","action":{"type":"tab_new","url":"https://…"}}
{"thought":"…","action":{"type":"tab_select","tabId":"…"}}
{"final":"réponse complète à l'utilisateur, en français"}

Règles :
- Une seule action par étape. Les références d'éléments (ref) sont celles du dernier instantané fourni : elles changent après chaque action.
- Pour trouver une information, commence par {"type":"search","query":"…"} puis ouvre un résultat, lis le texte fourni et réponds.
- Utilise {"type":"extract","kind":"links|tables|forms|headings"} quand la page contient une liste, un tableau ou un formulaire à exploiter.
- Utilise {"type":"fill","values":{…}} pour remplir plusieurs champs d'un formulaire d'un coup (clés = nom ou libellé), puis clique sur l'envoi ou l'étape suivante seulement si l'utilisateur l'a demandé.
- Lis le texte de la page avant d'affirmer un fait ; cite l'adresse consultée dans ta réponse finale.
- Ne saisis JAMAIS d'identifiant, mot de passe, numéro de carte ni code de sécurité. N'accepte aucun paiement, aucune installation, aucune extension.
- Si une page demande une connexion ou un captcha, contourne ou signale-le dans ta réponse finale.
- Quand l'objectif est atteint, réponds avec "final" : synthèse utile, factuelle, en français.`;

function describeAction(action: Record<string, unknown> | null): string {
  if (!action) return 'aucune action';
  const type = typeof action.type === 'string' ? action.type : '?';
  const bits: string[] = [type];
  if (typeof action.ref === 'number') bits.push(`élément ${action.ref}`);
  if (typeof action.query === 'string') bits.push(`« ${action.query.slice(0, 80)} »`);
  if (typeof action.url === 'string') bits.push(action.url.slice(0, 120));
  if (typeof action.text === 'string') bits.push(`${action.text.length} caractère(s)`);
  if (typeof action.key === 'string') bits.push(action.key);
  if (action.values && typeof action.values === 'object') bits.push(`${Object.keys(action.values as Record<string, unknown>).length} champ(s)`);
  return bits.join(' · ');
}

function observationText(snapshot: { url: string; title: string; text: string; elements: Array<{ ref: number; role: string; name: string; href?: string }>; scroll: { y: number; maxY: number } }): string {
  const elements = snapshot.elements.slice(0, 55).map((el) => {
    const label = el.name ? `"${el.name.slice(0, 90)}"` : '(sans libellé)';
    const href = el.href ? ` → ${el.href.slice(0, 120)}` : '';
    return `${el.ref}. ${el.role} ${label}${href}`;
  });
  const text = snapshot.text.replace(/\n{3,}/g, '\n\n').slice(0, 2600);
  return [
    `Adresse : ${snapshot.url}`,
    `Titre : ${snapshot.title || '(sans titre)'}`,
    `Défilement : ${snapshot.scroll.y}/${snapshot.scroll.maxY} px`,
    '',
    'Éléments interactifs (ref. role libellé) :',
    elements.length ? elements.join('\n') : '(aucun élément interactif détecté)',
    '',
    'Texte visible (extrait) :',
    text || '(page sans texte lisible)',
  ].join('\n');
}

interface RawDecision {
  thought?: unknown;
  action?: Record<string, unknown> | null;
  final?: unknown;
}

/** Extrait la première décision JSON valide d'une réponse de modèle. */
export function parseTaskDecision(text: string): { ok: true; decision: { final?: string; action?: Record<string, unknown>; thought: string } } | { ok: false; error: string } {
  for (const candidate of extractJsonCandidates(text)) {
    let parsed: RawDecision;
    try { parsed = JSON.parse(candidate) as RawDecision; } catch { continue; }
    if (!parsed || typeof parsed !== 'object') continue;
    const thought = typeof parsed.thought === 'string' ? parsed.thought.slice(0, 500) : '';
    if (typeof parsed.final === 'string' && parsed.final.trim()) {
      return { ok: true, decision: { final: parsed.final.trim().slice(0, 6000), thought } };
    }
    if (parsed.action && typeof parsed.action === 'object' && typeof (parsed.action as { type?: unknown }).type === 'string') {
      return { ok: true, decision: { action: parsed.action as Record<string, unknown>, thought } };
    }
  }
  return { ok: false, error: 'Aucune action JSON exploitable dans la réponse du modèle.' };
}

/** Exécute une étape : navigation, recherche, ou action de page. */
export async function executeTaskAction(
  session: BrowserSession,
  action: Record<string, unknown>,
  engine: SearchEngine = 'duckduckgo',
): Promise<string> {
  const type = String(action.type || '').trim();
  if (type === 'open') {
    const target = interpretAddress(action.url, engine);
    if (target.ok === false) throw new Error(target.error);
    await session.navigate(target.url);
    return target.kind === 'search' ? `Recherche ouverte : ${target.query}` : `Page ouverte : ${target.url}`;
  }
  if (type === 'search') {
    const query = typeof action.query === 'string' ? action.query.trim() : '';
    if (!query) throw new Error('Recherche : mots clés requis.');
    const url = searchUrl(query, engine);
    await session.navigate(url);
    return `Recherche « ${query} » lancée dans Chromium`;
  }
  if (type === 'extract') {
    const kind = String(action.kind || action.what || 'links').toLowerCase();
    const allowed = ['text', 'links', 'tables', 'forms', 'headings'];
    if (!allowed.includes(kind)) throw new Error('Extraction : kind doit valoir text, links, tables, forms ou headings.');
    const extraction = await session.extract(kind as 'text' | 'links' | 'tables' | 'forms' | 'headings', 40);
    const payload = JSON.stringify(extraction);
    return `Extraction ${kind} (bornée à 3 000 caractères) : ${payload.slice(0, 3000)}`;
  }
  if (type === 'read') {
    const text = await session.text(12_000);
    return text ? `Texte de la page capturé (${text.length} caractères).` : 'Aucun texte lisible.';
  }
  if (type === 'fill') {
    const raw = action.values && typeof action.values === 'object' ? action.values as Record<string, unknown> : {};
    if (Object.keys(raw).length === 0) throw new Error('Remplissage : fournissez « values » (champ → valeur).');
    const formIndex = typeof action.formIndex === 'number' ? Math.max(0, Math.min(9, Math.trunc(action.formIndex))) : undefined;
    const outcome = await session.fillForm(raw, formIndex === undefined ? {} : { formIndex });
    return `${outcome.summary}${outcome.failures.length ? ` · Échecs : ${outcome.failures.slice(0, 4).join(' ; ')}` : ''}`.slice(0, 800);
  }
  const outcome = await session.act(action, { allowSubmit: true });
  return outcome.summary;
}

export async function runBrowserTask(input: BrowserTaskInput): Promise<BrowserTaskResult> {
  const now = input.now ?? Date.now;
  const started = now();
  const budget = Math.max(15_000, Math.min(TASK_TIME_MS, input.timeMs ?? TASK_TIME_MS));
  const maxSteps = Math.max(1, Math.min(MAX_TASK_STEPS, Math.floor(input.maxSteps ?? DEFAULT_TASK_STEPS)));
  const goal = String(input.goal || '').trim().slice(0, 1200);
  const emit = input.emit;
  let steps = 0;

  if (!goal) {
    const failed: BrowserTaskResult = { status: 'error', summary: 'Décrivez la mission à accomplir dans le navigateur.', steps: 0 };
    emit({ type: 'final', status: 'error', summary: failed.summary, steps: 0 });
    return failed;
  }

  const initial = await input.session.snapshot();
  emit({ type: 'started', goal, maxSteps, url: initial.url, title: initial.title });

  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let observation = observationText(initial);
  let lastUrl = initial.url;
  let lastTitle = initial.title;
  let lastSignature = '';
  let repeats = 0;

  for (steps = 1; steps <= maxSteps; steps += 1) {
    if (input.signal.aborted) {
      const out: BrowserTaskResult = { status: 'cancelled', summary: 'Mission interrompue.', steps: steps - 1 };
      emit({ type: 'final', ...out });
      return out;
    }
    if (now() - started > budget) {
      const out: BrowserTaskResult = {
        status: 'time_limit',
        summary: `Temps de mission dépassé après ${steps - 1} étape(s). Dernière page : ${lastTitle || lastUrl}`,
        steps: steps - 1,
      };
      emit({ type: 'final', ...out });
      return out;
    }

    const remaining = Math.max(5000, budget - (now() - started));
    const stepMessages = [
      ...history,
      {
        role: 'user' as const,
        content: `Objectif : ${goal}\n\nÉtape ${steps}/${maxSteps} — instantané actuel de la page :\n${observation}\n\nRéponds uniquement en JSON.`,
      },
    ];

    let decisionText = '';
    try {
      const llmOut = await input.llm({
        system: SYSTEM_PROMPT,
        messages: stepMessages,
        maxOutputTokens: 700,
        temperature: 0,
        signal: AbortSignal.any([input.signal, AbortSignal.timeout(Math.min(40_000, remaining))]),
      });
      decisionText = llmOut.text;
    } catch (err: any) {
      const out: BrowserTaskResult = { status: 'error', summary: `Modèle indisponible : ${String(err?.message || err).slice(0, 200)}`, steps: steps - 1 };
      emit({ type: 'final', ...out });
      return out;
    }

    let parsed = parseTaskDecision(decisionText);
    if (parsed.ok === false) {
      // Une seule tentative de réparation, puis arrêt explicite.
      try {
        const retry = await input.llm({
          system: SYSTEM_PROMPT,
          messages: [
            ...stepMessages,
            { role: 'assistant' as const, content: decisionText.slice(0, 1500) },
            { role: 'user' as const, content: 'Ta réponse ne contient aucun JSON exploitable. Renvoie UNIQUEMENT l’objet JSON de la prochaine action (ou {"final":"…"}).' },
          ],
          maxOutputTokens: 700,
          temperature: 0,
          signal: AbortSignal.any([input.signal, AbortSignal.timeout(Math.min(40_000, remaining))]),
        });
        parsed = parseTaskDecision(retry.text);
      } catch { /* erreur traitée ci-dessous */ }
    }

    if (parsed.ok === false) {
      const out: BrowserTaskResult = { status: 'invalid_decision', summary: 'Le modèle n’a pas fourni d’action exploitable. Mission arrêtée sans modifier la page.', steps: steps - 1 };
      emit({ type: 'final', ...out });
      return out;
    }

    const decision = parsed.decision;
    if (decision.final) {
      const out: BrowserTaskResult = { status: 'done', summary: decision.final, steps };
      emit({ type: 'final', ...out });
      return out;
    }

    const action = decision.action ?? null;
    emit({ type: 'step', step: steps, thought: decision.thought, action, description: describeAction(action) });

    let summary = '';
    let ok = true;
    try {
      if (!action) throw new Error('Action vide.');
      summary = await executeTaskAction(input.session, action, input.engine);
    } catch (err: any) {
      ok = false;
      summary = `Échec : ${String(err?.message || err).slice(0, 300)}`;
    }

    try {
      const snapshot = await input.session.snapshot();
      lastUrl = snapshot.url;
      lastTitle = snapshot.title;
      observation = observationText(snapshot);
    } catch {
      observation = `Adresse : ${lastUrl}\n(page en cours de chargement)`;
    }

    // Détection de boucle : la même action sur la même page, sans progrès.
    const signature = actionSignature(action, lastUrl);
    repeats = signature === lastSignature ? repeats + 1 : 0;
    lastSignature = signature;
    if (repeats >= 2) {
      const out: BrowserTaskResult = {
        status: 'repeat',
        summary: `Mission arrêtée : la même action (${describeAction(action)}) a été répétée sans changement de page. Dernière page : ${lastTitle || lastUrl}`,
        steps,
      };
      emit({ type: 'final', ...out });
      return out;
    }
    if (repeats === 1) {
      observation = `⚠ Aucun progrès détecté : tu répètes la même action. Change d’approche (autre élément, défilement, autre page) ou conclus avec "final".\n\n${observation}`;
    }

    emit({ type: 'observation', step: steps, summary, url: lastUrl, title: lastTitle, ok });
    history.push({ role: 'assistant', content: decisionText.slice(0, 2000) });
    if (history.length > 6) history.splice(0, history.length - 6);
    history.push({ role: 'user', content: `Résultat : ${summary}\n\nNouvel instantané :\n${observation.slice(0, 4000)}` });
  }

  const out: BrowserTaskResult = {
    status: 'step_limit',
    summary: `Limite de ${maxSteps} étapes atteinte. Dernière page : ${lastTitle || lastUrl}`,
    steps: maxSteps,
  };
  emit({ type: 'final', ...out });
  return out;
}
