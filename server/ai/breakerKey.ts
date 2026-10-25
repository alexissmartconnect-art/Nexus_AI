import { createHash } from 'node:crypto';
import type { ProviderId } from './types';

/**
 * Clé du disjoncteur serveur : fournisseur + empreinte de la clé API + modèle.
 * Le disjoncteur n'est plus partagé entre tous les utilisateurs : la clé (ou le modèle) d'un
 * utilisateur en échec ne coupe jamais le même fournisseur pour les autres.
 * L'empreinte est un SHA-256 tronqué : la clé API n'est jamais stockée ni journalisée.
 */
export function breakerKey(provider: ProviderId, apiKey: string, model: string): string {
  const fingerprint = createHash('sha256').update(apiKey).digest('hex').slice(0, 12);
  return `${provider}:${fingerprint}:${model}`;
}
