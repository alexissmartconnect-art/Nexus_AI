/**
 * Interface unique d'appel au modèle pour le créateur d'applis.
 *
 * Le pipeline ne connaît QUE cette interface : brancher le futur mode Équipe multi-API
 * (runTeam, voir docs/app-builder.md) revient à fournir une autre implémentation.
 */
import { runWithModelChain, webModelChain, AUTO_MODEL } from '../webStudioFree';

export type AppBuilderPurpose = 'plan' | 'code' | 'fix' | 'edit';

export interface AppBuilderEngineRequest {
  purpose: AppBuilderPurpose;
  system: string;
  user: string;
  signal?: AbortSignal;
}

export interface AppBuilderEngineReply {
  text: string;
  /** Fournisseur et modèle RÉELLEMENT utilisés (jamais le modèle demandé). */
  provider: string;
  model: string;
}

export interface AppBuilderEngine {
  readonly kind: 'mono' | 'team';
  complete(req: AppBuilderEngineRequest): Promise<AppBuilderEngineReply>;
}

/** Signature d'un appel modèle simple (identique à makeWebChat du studio). */
export type AppChatFn = (args: { model: string; system: string; user: string; signal?: AbortSignal }) => Promise<AppBuilderEngineReply>;

/**
 * Mono-agent : cascade existante, gratuit d'abord (routeur automatique puis routeur gratuit OpenRouter),
 * clés de l'utilisateur issues du Coffre API (transmises par `chat`). Le modèle payant n'est utilisé
 * que si l'utilisateur l'a explicitement choisi (`selectedModel`).
 */
export function createMonoAgentEngine(opts: { chat: AppChatFn; selectedModel?: string }): AppBuilderEngine {
  const chain = webModelChain(opts.selectedModel || AUTO_MODEL);
  return {
    kind: 'mono',
    async complete({ system, user, signal }) {
      const { result } = await runWithModelChain(chain, (model) => opts.chat({ model, system, user, signal }), signal);
      if (!result.text?.trim()) throw new Error('Réponse vide du modèle.');
      return result;
    },
  };
}
