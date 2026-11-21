/**
 * Résolution des clés et des options de la chaîne d'image — partagée par /api/ai/image et
 * /api/media/generate-image pour qu'elles se comportent exactement pareil.
 *
 * Règles (AGENTS.md) : la clé personnelle (Coffre du compte) passe toujours en premier ; la clé du
 * serveur n'est utilisée que pour un compte administrateur. Rien n'est jamais renvoyé au client.
 */
import type { ImageChainInput } from './imageChain';

export interface ImageKeySources {
  /** Clés du Coffre du compte (par fournisseur). */
  accountKeys: Record<string, string>;
  accountSettings: Record<string, unknown>;
  /** Corps de la requête (clés fournies à la volée, options). */
  body: Record<string, unknown>;
  /** Clés du serveur : à ne fournir que si le repli serveur est activé. */
  serverKeys: Partial<Record<string, string | undefined>>;
  serverCloudflareAccountId?: string;
  isAdmin: boolean;
  env: NodeJS.ProcessEnv;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export type ImageKeyBundle = Pick<ImageChainInput, 'agnesKey' | 'geminiKey' | 'cloudflareToken' | 'cloudflareAccountId' | 'openrouterKey' | 'allowPublicFree' | 'allowPaid'>;

export function resolveImageKeys(src: ImageKeySources): ImageKeyBundle {
  const server = (p: string): string => (src.isAdmin ? str(src.serverKeys[p]) : '');
  const body = src.body;
  const cloudflareToken = str(body.cloudflareApiToken) || str(src.accountSettings.cloudflareApiToken) || str(src.accountKeys.cloudflare) || server('cloudflare');
  const cloudflareAccountId =
    str(body.cloudflareAccountId) || str(src.accountSettings.cloudflareAccountId) || (src.isAdmin ? str(src.serverCloudflareAccountId) : '');
  return {
    agnesKey: str(src.accountKeys.agnes) || server('agnes') || undefined,
    geminiKey: str(src.accountKeys.gemini) || server('gemini') || undefined,
    cloudflareToken: cloudflareToken || undefined,
    cloudflareAccountId: cloudflareAccountId || undefined,
    openrouterKey: str(body.openrouterApiKey) || str(src.accountKeys.openrouter) || server('openrouter') || undefined,
    // Options explicites : jamais activées par défaut côté serveur sans demande ni variable d'environnement.
    allowPublicFree: body.allowPublicFree === true || src.env.AI_IMAGE_PUBLIC_FREE === 'true',
    allowPaid: body.allowPaid === true || src.env.AI_IMAGE_ALLOW_PAID === 'true',
  };
}
