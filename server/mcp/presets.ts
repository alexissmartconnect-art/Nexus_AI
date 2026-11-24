/**
 * Connecteurs MCP « en 1 clic » : uniquement des serveurs distants OFFICIELS, vérifiés en direct le 03/11/2026
 * (POST initialize → 401 + en-tête WWW-Authenticate OAuth, ou 200 pour les serveurs publics).
 * auth = oauth : connexion par compte (OAuth 2.1 + PKCE + enregistrement dynamique du client), aucun jeton à copier.
 * auth = token : jeton personnel à coller (le lien pour le créer est fourni).
 * auth = none  : serveur public, rien à fournir.
 * Écartés : Slack (pas d'enregistrement dynamique : exige une app Slack approuvée par l'admin),
 * Google Drive (aucun serveur MCP distant officiel joignable), Brave (pas de serveur distant officiel).
 */
export type McpAuthKind = 'oauth' | 'token' | 'none';

export interface McpPresetDef {
  id: string;
  name: string;
  emoji: string;
  category: string;
  description: string;
  url: string;
  auth: McpAuthKind;
  /** Jeton : où le créer et quoi cocher (texte simple). */
  tokenHelp?: string;
  tokenUrl?: string;
  tokenPlaceholder?: string;
  /** Jeton facultatif (le serveur marche sans, avec des limites). */
  tokenOptional?: boolean;
}

export const MCP_PRESETS: McpPresetDef[] = [
  { id: 'bionic', name: 'Bionic / LM Studio', emoji: '⚡', category: 'IA locale', description: 'IA locale via LM Studio : modèles, chat, outils. Sert si vous avez LM Studio en cours d’exécution.', url: 'http://localhost:1235/mcp', auth: 'none', tokenOptional: true, tokenHelp: 'Aucun jeton requis. Pour que la connexion marche : 1) LM Studio doit tourner (port 1234 par défaut — 1235 sur ce poste, vérifiez le port affiché dans l’app), 2) le SERVEUR MCP doit être activé dans l’app LM Studio (toggle « MCP ») : sans lui, l’adresse renvoie « Unexpected endpoint ». Le script de dev pose déjà NEXUS_ALLOW_LOCAL_MCP=1.' },
  { id: 'github', name: 'GitHub', emoji: '🐙', category: 'Développement', description: 'Dépôts, tickets, pull requests et code.', url: 'https://api.githubcopilot.com/mcp/', auth: 'token', tokenUrl: 'https://github.com/settings/personal-access-tokens/new', tokenPlaceholder: 'github_pat_…', tokenHelp: 'Créez un jeton « fine-grained » : choisissez vos dépôts, puis cochez Contents, Issues et Pull requests (lecture, ou écriture si vous voulez créer des tickets).' },
  { id: 'notion', name: 'Notion', emoji: '📓', category: 'Productivité', description: 'Chercher, lire et rédiger vos pages et bases Notion.', url: 'https://mcp.notion.com/mcp', auth: 'oauth' },
  { id: 'canva', name: 'Canva', emoji: '🎨', category: 'Création', description: 'Trouver, créer et exporter vos designs Canva.', url: 'https://mcp.canva.com/mcp', auth: 'oauth' },
  { id: 'linear', name: 'Linear', emoji: '📐', category: 'Productivité', description: 'Tickets, projets et cycles Linear.', url: 'https://mcp.linear.app/mcp', auth: 'oauth' },
  { id: 'atlassian', name: 'Jira & Confluence', emoji: '🧭', category: 'Productivité', description: 'Tickets Jira et pages Confluence (Atlassian).', url: 'https://mcp.atlassian.com/v1/mcp', auth: 'oauth' },
  { id: 'figma', name: 'Figma', emoji: '✏️', category: 'Création', description: 'Lire vos fichiers et composants Figma.', url: 'https://mcp.figma.com/mcp', auth: 'oauth' },
  { id: 'supabase', name: 'Supabase', emoji: '🟢', category: 'Développement', description: 'Projets, tables et requêtes Supabase.', url: 'https://mcp.supabase.com/mcp', auth: 'oauth' },
  { id: 'vercel', name: 'Vercel', emoji: '▲', category: 'Développement', description: 'Projets, déploiements et journaux Vercel.', url: 'https://mcp.vercel.com', auth: 'oauth' },
  { id: 'sentry', name: 'Sentry', emoji: '🛰️', category: 'Développement', description: 'Erreurs et incidents de vos applications.', url: 'https://mcp.sentry.dev/mcp', auth: 'oauth' },
  { id: 'stripe', name: 'Stripe', emoji: '💳', category: 'Business', description: 'Clients, paiements et factures Stripe.', url: 'https://mcp.stripe.com', auth: 'token', tokenUrl: 'https://dashboard.stripe.com/apikeys', tokenPlaceholder: 'rk_live_… ou rk_test_…', tokenHelp: 'Créez une clé « restreinte » (rk_…) avec seulement les droits utiles. N’utilisez jamais votre clé secrète complète.' },
  { id: 'huggingface', name: 'Hugging Face', emoji: '🤗', category: 'IA', description: 'Chercher des modèles, jeux de données et Spaces.', url: 'https://huggingface.co/mcp', auth: 'token', tokenOptional: true, tokenUrl: 'https://huggingface.co/settings/tokens', tokenPlaceholder: 'hf_… (facultatif)', tokenHelp: 'Facultatif : sans jeton, la recherche publique fonctionne déjà. Un jeton « Read » suffit.' },
  { id: 'context7', name: 'Context7', emoji: '📚', category: 'Développement', description: 'Documentation à jour des bibliothèques de code. Gratuit, sans compte.', url: 'https://mcp.context7.com/mcp', auth: 'none' },
  { id: 'deepwiki', name: 'DeepWiki', emoji: '🔎', category: 'Développement', description: 'Questions sur n’importe quel dépôt GitHub public. Gratuit, sans compte.', url: 'https://mcp.deepwiki.com/mcp', auth: 'none' },
];

export const findPreset = (id: unknown): McpPresetDef | undefined => MCP_PRESETS.find((p) => p.id === id);

const READ = new Set(['get', 'list', 'search', 'read', 'fetch', 'find', 'query', 'describe', 'view', 'show', 'lookup', 'resolve', 'retrieve', 'ask', 'whoami', 'check', 'explain', 'analyze']);
const WRITE = /^(create|update|delete|remove|send|post|write|edit|add|set|move|merge|push|publish|deploy|cancel|archive|upload|comment|assign|close|run|execute|invoke|apply|import|export|generate|reply|pay|refund|invite|share)(s|d|ed)?$/i;

/** Outil en lecture seule ? Annotation MCP d'abord, sinon le nom. Dans le doute : écriture (donc confirmation). */
export function isReadOnlyTool(tool: { name: string; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }): boolean {
  const a = tool.annotations;
  if (a?.destructiveHint === true || a?.readOnlyHint === false) return false;
  if (a?.readOnlyHint === true) return true;
  const words = tool.name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[_\-.\s]+/).filter(Boolean);
  if (words.some((w) => WRITE.test(w) && !READ.has(w))) return false;
  return READ.has(words[0]) || READ.has(words[1]);
}
