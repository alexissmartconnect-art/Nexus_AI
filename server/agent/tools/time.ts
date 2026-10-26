import type { AgentTool } from '../types';

export function formatParisNow(ms: number): { iso: string; text: string } {
  const d = new Date(ms);
  const text = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(d);
  return { iso: d.toISOString(), text };
}

export const getTimeTool: AgentTool = {
  name: 'get_time',
  description: "Donne la date et l'heure actuelles (fuseau Europe/Paris).",
  args: {},
  kind: 'server',
  confirm: 'never',
  timeoutMs: 2000,
  label: () => ({ label: "Je regarde la date et l'heure", spoken: 'Je vérifie la date.' }),
  async run(ctx) {
    const { iso, text } = formatParisNow(ctx.now());
    return { ok: true, summary: text, data: `Date et heure à Paris : ${text} (UTC : ${iso}).` };
  },
};
