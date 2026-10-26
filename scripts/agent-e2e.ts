/**
 * Essai RÉEL du mini-agent (modèles gratuits, vrai réseau) — outil de développement, pas de test automatique.
 * Usage : NEXUS_ENV_FILE=/chemin/nexus.env tsx scripts/agent-e2e.ts "<objectif>" <dossier-sortie> [--tools a,b]
 * Les clés sont lues dans le fichier d'environnement et ne sont JAMAIS affichées ni écrites.
 */
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { buildRouteDeps } from '../server/ai/routes';
import { AgentAudit } from '../server/agent/audit';
import { registerAgentRoutes } from '../server/agent/routes';

const [goal, outDir, ...rest] = process.argv.slice(2);
if (!goal || !outDir) { console.error('usage: agent-e2e "<objectif>" <dossier-sortie> [--tools a,b]'); process.exit(2); }
const toolsArg = rest[0] === '--tools' ? rest[1].split(',') : undefined;
const envFile = process.env.NEXUS_ENV_FILE || '/home/box/secrets/nexus.env';
const env: Record<string, string> = {};
for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}
const apiKeys: Record<string, string> = {};
const put = (p: string, v?: string) => { if (v) apiKeys[p] = v; };
put('gemini', env.GEMINI_API_KEY_PASTED); put('openrouter', env.OPENROUTER_API_KEY); put('groq', env.GROQ_API_KEY);
put('qwen', env.QWEN_API_KEY); put('agnes', env.AGNES_API_KEY);

fs.mkdirSync(outDir, { recursive: true });
const app = express();
app.use(express.json());
const aiDeps = { ...buildRouteDeps({ NODE_ENV: 'development' } as NodeJS.ProcessEnv), serverKeys: {} };
registerAgentRoutes(app, aiDeps, {
  resolveContext: async () => ({ uid: 'e2e-user', apiKeys, settings: {} }),
  // Bac à sable de la boîte : son DNS renvoie une adresse factice 198.18.x que la protection SSRF refuse à juste titre.
  ...(process.env.NEXUS_E2E_SANDBOX_DNS === '1' ? { lookup: async () => ['93.184.216.34'] } : {}),
  audit: new AgentAudit({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'agent-e2e-')), secret: () => 'e2e-secret' }),
});
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const log: unknown[] = [];
const t0 = Date.now();
const res = await fetch(`${base}/api/agent/runs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ goal, ...(toolsArg ? { tools: toolsArg } : {}) }) });
if (!res.ok || !res.body) { console.error('HTTP', res.status, await res.text()); process.exit(1); }
const reader = res.body.getReader();
const dec = new TextDecoder();
let buf = '';
let runId = '';
const notes: unknown[] = [];
let finalEvent: any = null;
const post = (p: string, body: unknown) => fetch(`${base}/api/agent/runs/${runId}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
for (;;) {
  const { done, value } = await reader.read();
  if (done) break;
  buf += dec.decode(value, { stream: true });
  let i: number;
  while ((i = buf.indexOf('\n\n')) >= 0) {
    const block = buf.slice(0, i); buf = buf.slice(i + 2);
    const data = block.split('\n').find((l) => l.startsWith('data: '));
    if (!data) continue;
    const ev = JSON.parse(data.slice(6));
    log.push(ev);
    const short = ev.type === 'step_result' ? `${ev.tool} ${ev.ok ? 'ok' : 'ÉCHEC'} — ${String(ev.summary).slice(0, 140)}` : ev.type === 'step_started' ? `${ev.tool} ${JSON.stringify(ev.args).slice(0, 120)}` : ev.type === 'final' ? `FINAL(${ev.status}) ${String(ev.text).slice(0, 200)}` : ev.type === 'thinking' ? ev.message : ev.type;
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${ev.type}: ${short}`);
    if (ev.type === 'run_started') runId = ev.runId;
    if (ev.type === 'client_action') { notes.push({ tool: ev.tool, args: ev.args }); await post('client-result', { actionId: ev.actionId, ok: true, summary: `${ev.tool} simulé par le script d'essai` }); }
    if (ev.type === 'needs_confirmation') { console.log('  carte de confirmation → REFUSÉE par le script (aucun appel payant)'); await post('confirm', { confirmId: ev.confirmId, approve: false }); }
    if (ev.type === 'step_result' && ev.artifact?.kind === 'image' && typeof ev.artifact.src === 'string') {
      const m = ev.artifact.src.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
      if (m) { const f = path.join(outDir, `image-${log.length}.${m[1].replace('jpeg', 'jpg')}`); fs.writeFileSync(f, Buffer.from(m[2], 'base64')); console.log('  image enregistrée :', f); }
    }
    if (ev.type === 'step_result' && ev.artifact?.kind === 'image' && /^\/api\/media\/image-proxy\?/.test(ev.artifact.src)) {
      // Le navigateur passerait par le proxy du serveur ; ici on récupère directement l'adresse d'origine pour garder une trace.
      try {
        const origin = new URL(ev.artifact.src, 'http://x').searchParams.get('url');
        const img = await fetch(origin!);
        const type = img.headers.get('content-type') || '';
        const f = path.join(outDir, `image-${log.length}.${/png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg'}`);
        fs.writeFileSync(f, Buffer.from(await img.arrayBuffer()));
        console.log('  image enregistrée :', f);
      } catch (e: any) { console.log('  image non récupérée :', e?.message); }
    }
    if (ev.type === 'final') finalEvent = ev;
  }
}
fs.writeFileSync(path.join(outDir, 'events.json'), JSON.stringify(log.map((e: any) => (e.artifact?.src?.startsWith('data:') ? { ...e, artifact: { ...e.artifact, src: '[image omise]' } } : e)), null, 2));
fs.writeFileSync(path.join(outDir, 'client-actions.json'), JSON.stringify(notes, null, 2));
if (finalEvent) fs.writeFileSync(path.join(outDir, 'final.txt'), String(finalEvent.text));
console.log(`terminé en ${((Date.now() - t0) / 1000).toFixed(1)} s — statut : ${finalEvent?.status ?? 'aucun'}`);
server.close();
process.exit(finalEvent?.status === 'done' ? 0 : 1);
