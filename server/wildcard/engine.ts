import { AiOrchestratorError, runOrchestrated, type OrchestratorDeps, type OrchestratorInput, type OrchestratorOutput } from '../ai/orchestrator';
import type { ProviderId } from '../ai/types';
import { applyAntiInventionGuards, assertNoInventedConviction } from '../../src/lib/wildcard/guards';
import { isModelRefusal } from '../../src/lib/wildcard/refusal';
import { dossierPrompt, identificationPrompt, SYSTEM_INSTRUCTION } from '../../src/lib/wildcard/prompts';
import { extractJsonObject, parseCandidates, parseProfileDraft } from '../../src/lib/wildcard/schema';
import type {
  CharacterCandidate,
  CharacterMode,
  WildCardProfile,
  WildCardSource,
  WildCardStepId,
  WildCardStepStatus,
} from '../../src/lib/wildcard/types';

export type WildcardProgress = (event: {
  type: 'step';
  id: WildCardStepId;
  status: WildCardStepStatus;
  detail?: string;
}) => void;

export interface WildcardRunInput {
  mode: CharacterMode;
  query: string;
  candidateId?: string;
  confirmedName?: string;
  apiKeys?: Partial<Record<ProviderId, string>>;
  paidConfirmToken?: string;
  timeZone?: string;
  subject: string;
  sessionId?: string;
  signal?: AbortSignal;
}

export type WildcardEngineResult =
  | { kind: 'profile'; profile: WildCardProfile }
  | { kind: 'candidates'; candidates: CharacterCandidate[] };

export interface WildcardEngineDeps extends OrchestratorDeps {
  run?: typeof runOrchestrated;
}

function mergeWebSources(existing: WildCardSource[], web: Array<{ title: string; url: string }>, retrievedAt: string): WildCardSource[] {
  const have = new Set(existing.map((s) => s.url));
  const next = [...existing];
  let i = existing.length;
  for (const src of web) {
    if (!src.url || have.has(src.url)) continue;
    have.add(src.url);
    i += 1;
    next.push({
      id: `w${i}`,
      url: src.url,
      publisher: 'Recherche web',
      title: src.title || src.url,
      publicationDate: null,
      retrievedAt,
      supports: 'Source renvoyée par la recherche web (à qualifier).',
      reliability: 'unknown',
    });
  }
  return next;
}

const MAX_REFUSAL_ATTEMPTS = 6;

interface AskStructured {
  out: OrchestratorOutput;
  json: unknown | null;
  allRefused: boolean;
}

function sameCandidate(a: { provider: ProviderId; model: string }, provider: string, model: string): boolean {
  return a.provider === provider && a.model === model;
}

async function askStructured(
  deps: WildcardEngineDeps,
  input: WildcardRunInput,
  userPrompt: string,
  useSearch: boolean,
): Promise<AskStructured> {
  const run = deps.run ?? runOrchestrated;
  const excluded: Array<{ provider: ProviderId; model: string }> = [];
  let last: OrchestratorOutput | null = null;
  for (let attempt = 0; attempt < MAX_REFUSAL_ATTEMPTS; attempt++) {
    const payload: OrchestratorInput = {
      messages: [{ role: 'user', content: userPrompt }],
      systemInstruction: SYSTEM_INSTRUCTION,
      apiKeys: input.apiKeys,
      subject: input.subject,
      sessionId: input.sessionId,
      timeZone: input.timeZone || 'Europe/Paris',
      zeroRetentionPreference: true,
      requirePaidConfirmation: true,
      paidConfirmToken: input.paidConfirmToken,
      maxOutputTokens: 6000,
      temperature: input.mode === 'fictional' ? 0.8 : 0.2,
      ...(useSearch ? { webSearch: true, autoWebSearch: true } : {}),
      ...(excluded.length ? { excludeCandidates: excluded } : {}),
    };
    const out = await run(payload, deps);
    last = out;
    const text = out.text || '';
    try {
      const json = extractJsonObject(text);
      return { out, json, allRefused: false };
    } catch (err) {
      if (!isModelRefusal(text)) throw err;
      const provider = out.provider as ProviderId;
      const model = out.model;
      if (!provider || !model) break;
      if (excluded.some((e) => sameCandidate(e, provider, model))) break;
      excluded.push({ provider, model });
    }
  }
  if (!last) throw new Error('Aucun modèle n’a répondu.');
  return { out: last, json: null, allRefused: true };
}

function partialProfile(args: {
  mode: CharacterMode;
  query: string;
  identifiedName: string;
  seedSources: WildCardSource[];
  researchNotes: string;
  webSearchApplied: boolean;
  provider: string | null;
  model: string | null;
}): WildCardProfile {
  const name = args.identifiedName.trim() || args.query.trim();
  const notes = args.researchNotes.trim();
  let profile = parseProfileDraft({
    mode: args.mode,
    isFiction: args.mode === 'fictional',
    identity: { fullName: name },
    sources: args.seedSources,
    background: notes ? { biography: notes.slice(0, 4000) } : undefined,
    synthesis: 'Dossier partiel : les modèles ont refusé de développer ce personnage. Les faits sourcés disponibles ont été conservés ; aucun historique judiciaire n’a été inventé.',
    missingFields: ['dossier incomplet — refus des modèles'],
  }, {
    mode: args.mode,
    query: args.query,
    webSearchApplied: args.webSearchApplied,
    servedProvider: args.provider,
    servedModel: args.model,
  });
  profile.sources = args.seedSources;
  if (!args.webSearchApplied && args.mode !== 'fictional') profile.staleWarning = true;
  profile = applyAntiInventionGuards(profile);
  assertNoInventedConviction(profile);
  return profile;
}

export async function runWildcardEngine(
  input: WildcardRunInput,
  deps: WildcardEngineDeps,
  onProgress?: WildcardProgress,
): Promise<WildcardEngineResult> {
  const query = (input.query || '').trim();
  if (query.length < 2) throw new Error('Indique au moins un nom ou une description.');
  if (query.length > 4000) throw new Error('La description est trop longue (4000 caractères maximum).');
  const mode = input.mode;
  const useSearch = mode !== 'fictional';
  const step = (id: WildCardStepId, status: WildCardStepStatus, detail?: string) => onProgress?.({ type: 'step', id, status, detail });

  let identifiedName = input.confirmedName?.trim() || '';
  let researchNotes = '';
  let seedSources: WildCardSource[] = [];
  let webSearchApplied = false;
  let provider: string | null = null;
  let model: string | null = null;

  if (mode === 'fictional') {
    step('identify', 'skipped', 'Mode fiction : pas d’identification réelle.');
    step('research', 'skipped', 'Pas de recherche documentaire en fiction.');
  } else {
    step('identify', 'running');
    const identAsk = await askStructured(deps, input, identificationPrompt(query, mode), useSearch);
    const identOut = identAsk.out;
    webSearchApplied = identOut.webSearch.applied || webSearchApplied;
    provider = identOut.provider;
    model = identOut.model;
    if (identAsk.allRefused || !identAsk.json) {
      identifiedName = identifiedName || query;
      seedSources = mergeWebSources([], identOut.webSearch.sources || [], new Date().toISOString().slice(0, 10));
      step('identify', 'done', `${identifiedName} (identification partielle)`);
      step('research', 'done', identOut.webSearch.applied ? `${identOut.webSearch.sources.length} source(s) web.` : 'Recherche web indisponible.');
    } else {
      const identJson = identAsk.json as Record<string, unknown>;
      const candidates = parseCandidates(identJson);
      if (identJson.status === 'ambiguous' || (candidates.length > 1 && !input.confirmedName && !input.candidateId)) {
        step('identify', 'done', `${candidates.length} personnes possibles.`);
        if (candidates.length === 0) throw new Error('Plusieurs personnes possibles, mais la liste est vide. Reformule la demande.');
        return { kind: 'candidates', candidates };
      }
      if (input.candidateId) {
        const chosen = candidates.find((c) => c.id === input.candidateId);
        if (chosen) identifiedName = chosen.fullName;
      }
      if (!identifiedName) {
        const ident = identJson.identity && typeof identJson.identity === 'object' ? (identJson.identity as { fullName?: string }) : null;
        identifiedName = ident?.fullName || candidates[0]?.fullName || query;
      }
      researchNotes = typeof identJson.researchNotes === 'string' ? identJson.researchNotes : identOut.text;
      const parsed = Array.isArray(identJson.sources) ? identJson.sources : [];
      const draft = parseProfileDraft(
        { sources: parsed, identity: { fullName: identifiedName }, mode, isFiction: false },
        { mode, query, webSearchApplied },
      );
      seedSources = mergeWebSources(draft.sources, identOut.webSearch.sources || [], new Date().toISOString().slice(0, 10));
      step('identify', 'done', identifiedName);
      step('research', identOut.webSearch.applied ? 'done' : 'done', identOut.webSearch.applied ? `${identOut.webSearch.sources.length} source(s) web.` : 'Recherche web indisponible.');
    }
  }

  step('extract', 'running');
  step('legal', 'running');
  step('personality', 'running');
  const dossierAsk = await askStructured(
    deps,
    input,
    dossierPrompt({
      query,
      mode,
      confirmedName: identifiedName || undefined,
      researchNotes: researchNotes || undefined,
      sourcesJson: seedSources.length ? JSON.stringify(seedSources) : undefined,
    }),
    useSearch,
  );
  const dossierOut = dossierAsk.out;
  webSearchApplied = dossierOut.webSearch.applied || webSearchApplied;
  provider = dossierOut.provider || provider;
  model = dossierOut.model || model;
  step('extract', 'done');

  let profile: WildCardProfile;
  if (dossierAsk.allRefused || !dossierAsk.json) {
    profile = partialProfile({
      mode,
      query,
      identifiedName: identifiedName || query,
      seedSources: mergeWebSources(seedSources, dossierOut.webSearch.sources || [], new Date().toISOString().slice(0, 10)),
      researchNotes,
      webSearchApplied,
      provider,
      model,
    });
  } else {
    profile = parseProfileDraft(dossierAsk.json, {
      mode,
      query,
      webSearchApplied,
      servedProvider: provider,
      servedModel: model,
    });
    profile.sources = mergeWebSources(profile.sources, dossierOut.webSearch.sources || [], new Date().toISOString().slice(0, 10));
    if (seedSources.length) {
      const have = new Set(profile.sources.map((s) => s.url || s.id));
      for (const s of seedSources) {
        if (!have.has(s.url || s.id)) profile.sources.push(s);
      }
    }
    if (!webSearchApplied && mode !== 'fictional') profile.staleWarning = true;
    profile = applyAntiInventionGuards(profile);
    assertNoInventedConviction(profile);
  }

  step('legal', 'done', profile.legal[0]?.kind === 'none_found' ? 'Aucun historique judiciaire sourcé.' : `${profile.legal.length} élément(s) qualifié(s).`);
  step('personality', 'done');
  step('synthesis', 'done');
  return { kind: 'profile', profile };
}

export { AiOrchestratorError };
