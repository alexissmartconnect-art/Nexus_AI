/**
 * Outils GitHub du mini-agent : même couche que la page Connecteurs (server/connectors/github.ts).
 * Lecture : sans confirmation. Écriture (ticket, PR, commentaire) : confirmation explicite à chaque appel.
 */
import { GITHUB_TOOLS, describeGithubWrite, runGithubTool, validateGithubArgs, type GithubToolDef } from '../../connectors/github';
import type { AgentTool, ArgSpec } from '../types';

function toAgentTool(def: GithubToolDef): AgentTool {
  const args: Record<string, ArgSpec> = {};
  for (const [k, s] of Object.entries(def.args)) {
    args[k] = s.type === 'number'
      ? { type: 'number', description: s.description, required: s.required, integer: true, min: 1 }
      : { type: 'string', description: s.description, required: s.required, max: s.max };
  }
  return {
    name: def.name,
    description: def.description,
    args,
    kind: 'server',
    confirm: def.write ? 'always' : 'never',
    timeoutMs: 20_000,
    label: (a) => ({
      label: def.write ? describeGithubWrite(def.name, a) : `GitHub : ${def.description.replace(/\.$/, '')}`,
      spoken: def.write ? 'Je prépare une action GitHub.' : 'Je consulte GitHub.',
    }),
    async run(ctx, raw) {
      const token = ctx.keys.githubToken || '';
      if (!token) return { ok: false, summary: 'GitHub non connecté.', data: "Échec : GitHub n'est pas connecté pour ce compte (page Connecteurs)." };
      const a = validateGithubArgs(def, raw);
      if (def.write) {
        const ok = await ctx.confirm({ summary: describeGithubWrite(def.name, a), details: typeof a.body === 'string' && a.body ? [a.body.slice(0, 300)] : [] });
        if (!ok) return { ok: false, summary: 'Action refusée.', data: "L'utilisateur a refusé cette action GitHub." };
      }
      const out = await runGithubTool(def.name, a, { token, fetchImpl: ctx.fetchImpl, signal: ctx.signal });
      return { ok: true, summary: out.summary, data: JSON.stringify(out.data).slice(0, 20_000) };
    },
  };
}

export const GITHUB_AGENT_TOOLS: AgentTool[] = GITHUB_TOOLS.filter((tool) => tool.name !== 'github_update_file').map(toAgentTool);
export const isGithubTool = (name: string) => name.startsWith('github_');
