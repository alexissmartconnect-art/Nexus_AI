/**
 * Ouverture d'une session Gemini Live fiable (règle d'or + attente de la configuration).
 *
 * Deux défauts constatés par appel réel (07/12/2026, @google/genai 2.29) :
 *  - `ai.live.connect()` ne se résout JAMAIS quand le modèle est retiré : Google ferme le socket (1008
 *    « models/… is not found … ») et la promesse reste pendante. La passerelle attendait indéfiniment et
 *    l'utilisateur restait bloqué sur « Connexion… ».
 *  - le nom du modèle était figé (gemini-3.8-live) : aucun remplacement automatique quand Google le remplace
 *    (gemini-4-live, sorti le 02/12/2026 au même prix).
 *
 * Ici : alias « live » résolu depuis GET /models pour la clé de l'utilisateur, session considérée ouverte
 * seulement après `setupComplete`, fermeture avant configuration → erreur typée (code + motif), et sur
 * « modèle introuvable » un remplaçant (recommandé par Google ou suivant de la liste) est essayé UNE fois
 * puis mémorisé par uid + clé (jamais partagé entre comptes).
 */
import { isModelGoneError, sharedGeminiDirectory, type GeminiModelDirectory } from '../ai/modelResolver';

export const LIVE_SETUP_TIMEOUT_MS = 15_000;

export class LiveSetupError extends Error {
  constructor(public readonly code: number | null, public readonly reason: string) {
    super(reason || `Session Live fermée (code ${code ?? 'inconnu'})`);
    this.name = 'LiveSetupError';
  }
  get modelGone(): boolean {
    return isModelGoneError(this.code === 1008 ? 404 : undefined, this.reason);
  }
}

export interface LiveCallbacks {
  onmessage: (msg: any) => void;
  onerror: (err: any) => void;
  onclose: (evt: any) => void;
}

export interface ClosableSession {
  close?: () => void;
}

/**
 * Attend `setupComplete` (et la session SDK) avant de rendre la main. Les messages reçus avant la fin de la
 * configuration ne sont pas relayés ; une fermeture/erreur avant configuration rejette avec LiveSetupError.
 */
export function connectAwaitingSetup<S extends ClosableSession>(
  connect: (callbacks: LiveCallbacks) => Promise<S>,
  user: LiveCallbacks,
  timeoutMs = LIVE_SETUP_TIMEOUT_MS
): Promise<S> {
  return new Promise<S>((resolve, reject) => {
    let session: S | null = null;
    let setupDone = false;
    let settled = false;
    const finish = (err: Error | null) => {
      if (settled) return;
      if (!err && !(session && setupDone)) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        try { session?.close?.(); } catch { /* déjà fermée */ }
        reject(err);
      } else {
        resolve(session as S);
      }
    };
    const timer = setTimeout(() => finish(new LiveSetupError(null, 'Délai dépassé pendant l’ouverture de la session vocale.')), timeoutMs);
    (timer as any).unref?.();

    connect({
      onmessage: (msg) => {
        if (!setupDone) {
          if (msg?.setupComplete) {
            setupDone = true;
            finish(null);
          }
          return;
        }
        user.onmessage(msg);
      },
      onerror: (err) => {
        if (!settled) return finish(new LiveSetupError(null, String(err?.message || err || 'Erreur Live')));
        user.onerror(err);
      },
      onclose: (evt) => {
        if (!settled) return finish(new LiveSetupError(typeof evt?.code === 'number' ? evt.code : null, String(evt?.reason ?? '')));
        user.onclose(evt);
      },
    }).then(
      (s) => {
        session = s;
        if (settled) {
          // Délai dépassé ou fermeture avant que le SDK ne rende la session : ne rien laisser ouvert.
          try { s.close?.(); } catch { /* déjà fermée */ }
          return;
        }
        finish(null);
      },
      (err) => finish(err instanceof Error ? err : new LiveSetupError(null, String(err)))
    );
  });
}

export interface LiveModelChoice {
  model: string;
  /** Réflexion approfondie demandée : niveau de réflexion (Gemini 4+), sinon variante « extended-thinking ». */
  thinkingLevel?: 'LOW';
}

/** Gemini 4 Live et suivants : réflexion réglable sur le même modèle (`thinkingLevel`). */
export function supportsThinkingLevel(model: string): boolean {
  const m = /^gemini-(\d+)/.exec(model);
  return Boolean(m && Number(m[1]) >= 4);
}

/**
 * Choisit le modèle Live pour CETTE clé : meilleur modèle « live » actuel de l'API. Réflexion : `thinkingLevel`
 * sur Gemini 4+, sinon variante « -extended-thinking » si l'API la liste encore pour la clé.
 */
export async function chooseLiveModel(args: {
  apiKey: string;
  uid?: string;
  thinking: boolean;
  directory?: GeminiModelDirectory;
  fetchImpl?: typeof fetch;
}): Promise<LiveModelChoice> {
  const directory = args.directory ?? sharedGeminiDirectory;
  const fetchImpl = args.fetchImpl ?? globalThis.fetch;
  const { model } = await directory.resolveAlias('live', { apiKey: args.apiKey, uid: args.uid, fetchImpl });
  if (!args.thinking) return { model };
  if (supportsThinkingLevel(model)) return { model, thinkingLevel: 'LOW' };
  const listed = (await directory.list({ apiKey: args.apiKey, uid: args.uid, fetchImpl })) ?? [];
  const variant = `${model}-extended-thinking`;
  const isReplaced = directory.replacements.isReplaced('gemini', args.uid, args.apiKey, variant);
  return listed.some((m) => m.id === variant) && !isReplaced ? { model: variant } : { model };
}

/**
 * Ouvre la session avec le modèle choisi ; si Google répond « modèle introuvable/retiré », essaie UNE fois le
 * remplaçant (recommandé dans le message, sinon suivant de la liste) et mémorise le remplacement.
 */
export async function openLiveWithReplacement<S extends ClosableSession>(args: {
  apiKey: string;
  uid?: string;
  thinking: boolean;
  open: (choice: LiveModelChoice) => Promise<S>;
  directory?: GeminiModelDirectory;
  fetchImpl?: typeof fetch;
}): Promise<{ session: S; model: string }> {
  const directory = args.directory ?? sharedGeminiDirectory;
  const fetchImpl = args.fetchImpl ?? globalThis.fetch;
  const choice = await chooseLiveModel({ ...args, directory, fetchImpl });
  try {
    return { session: await args.open(choice), model: choice.model };
  } catch (err) {
    if (!(err instanceof LiveSetupError) || !err.modelGone) throw err;
    const next = await directory.replacementFor(choice.model, err.reason, { apiKey: args.apiKey, uid: args.uid, fetchImpl });
    if (!next) throw err;
    const nextChoice: LiveModelChoice = {
      model: next.model,
      ...(choice.thinkingLevel || (args.thinking && supportsThinkingLevel(next.model)) ? { thinkingLevel: 'LOW' as const } : {}),
    };
    const session = await args.open(nextChoice);
    directory.replacements.remember('gemini', args.uid, args.apiKey, choice.model, next.model);
    return { session, model: next.model };
  }
}

/** Paramètres d'une session Live Nexus (voix, langue épinglée, transcriptions activées). */
export interface GeminiLiveOpenParams {
  /** Classe GoogleGenAI (injectée : tests et script réel utilisent exactement le même chemin que le serveur). */
  GoogleGenAI: new (opts: { apiKey: string }) => { live: { connect: (params: any) => Promise<any> } };
  apiKey: string;
  uid?: string;
  thinking: boolean;
  voiceName: string;
  languageCode: string;
  systemInstruction: string;
  callbacks: LiveCallbacks;
  directory?: GeminiModelDirectory;
  fetchImpl?: typeof fetch;
}

/** Ouvre la session Live exactement comme la passerelle /api/live (utilisé par server.ts et scripts/voice-live-e2e). */
export async function openGeminiLive(p: GeminiLiveOpenParams): Promise<ClosableSession & { model: string }> {
  const ai = new p.GoogleGenAI({ apiKey: p.apiKey });
  const { session, model } = await openLiveWithReplacement({
    apiKey: p.apiKey,
    uid: p.uid,
    thinking: p.thinking,
    directory: p.directory,
    fetchImpl: p.fetchImpl,
    open: (choice) =>
      connectAwaitingSetup(
        (cbs) =>
          ai.live.connect({
            model: choice.model,
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                languageCode: p.languageCode,
                voiceConfig: { prebuiltVoiceConfig: { voiceName: p.voiceName } },
              },
              ...(choice.thinkingLevel ? { thinkingConfig: { thinkingLevel: choice.thinkingLevel } } : {}),
              systemInstruction: p.systemInstruction,
              outputAudioTranscription: {},
              inputAudioTranscription: {},
            },
            callbacks: cbs,
          }),
        p.callbacks
      ),
  });
  return Object.assign(session, { model });
}
