import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * Boîte à skills : ajout depuis une réponse, isolation entre deux comptes (client ET serveur),
 * utilisation qui route vers le bon outil, masquage des secrets, variables, export/import.
 * Serveur en mode PRODUCTION : identité = Firebase ID token vérifié, jamais un en-tête libre.
 */
process.env.NODE_ENV = 'production';
delete process.env.APP_API_KEY;
process.env.FIREBASE_PROJECT_ID = 'nexus-test-project';
process.env.ACCOUNT_VAULT_SECRET = 'secret-skills-de-test-0123456789abcdef';
process.env.ACCOUNT_VAULT_DIR = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-skills-')), 'accounts');
delete process.env.FIREBASE_CERTS_URL;

const auth = await import('../server/middleware/auth');
const store = await import('../server/account/store');
const skillsServer = await import('../server/account/skills');
const core = await import('../src/lib/skillBoxCore');
type SkillBoxItem = import('../src/lib/skillBoxCore').SkillBoxItem;
const sstore = await import('../src/lib/skillBoxStore');
const run = await import('../src/lib/skillBoxRun');
const ai = await import('../src/lib/skillBoxAi');
const { analyzeAssistantIntent, INTENT_ROUTES } = await import('../src/lib/assistantIntentRouter');
const { isRouteRequest, routeForIntent } = await import('../src/lib/toolRouting');
const { SYSTEM_TOOLS_CATALOG } = await import('../src/lib/toolsCatalog');
const { TAB_ALIASES } = await import('../src/lib/navigationTargets');

after(() => {
  store.clearAccountMemoryStoreForTests();
  fs.rmSync(path.dirname(process.env.ACCOUNT_VAULT_DIR!), { recursive: true, force: true });
});

const FAKE_KEY = 'sk-or-v1-' + 'a1b2c3d4e5f6'.repeat(4);
const GEMINI_LIKE = 'AIza' + 'Sy' + 'B1c2D3e4F5g6H7i8J9k0L1m2N3o4P5q6R7s';
const memStorage = (): Storage => {
  const m = new Map<string, string>();
  return { get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null, key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)) };
};

// --------------------------------------------------------------------------- masquage des secrets
describe('aucun secret dans un skill', () => {
  it('masque clés, jetons, mots de passe et chaînes opaques, garde le reste et les variables', () => {
    const text = `Écris à {client} avec ma clé ${FAKE_KEY} et ${GEMINI_LIKE}.\napi_key = abcdef123456\nmot de passe : hunter2hunter2\nBearer abcdefghijklmnop1234\nurl https://x.fr/?token=zzzzzzzz1234\nSecret ${'x9'.repeat(25)}\npostgres://admin:pa55w0rd@db.example.com/prod`;
    const { text: out, count } = core.maskSecrets(text);
    for (const leak of [FAKE_KEY, GEMINI_LIKE, 'abcdef123456', 'hunter2hunter2', 'abcdefghijklmnop1234', 'zzzzzzzz1234', 'x9'.repeat(25), 'pa55w0rd']) assert.ok(!out.includes(leak), `fuite : ${leak}`);
    assert.ok(count >= 7);
    assert.match(out, /\{client\}/);
    assert.match(out, /api_key = \[secret masqué\]/);
    assert.equal(core.maskSecrets('Fais un post LinkedIn sur {sujet}, ton direct, 120 mots.').count, 0);
  });

  it('sanitizeSkill : secrets masqués dans tous les champs, tailles bornées, cible inconnue → chat', () => {
    const r = core.sanitizeSkill({ name: `Clé ${FAKE_KEY}`, description: GEMINI_LIKE, instruction: `utilise ${FAKE_KEY}`, settings: 'password=motdepasse99', target: { type: 'tab', tab: '__admin__' }, modelId: 'bad id with spaces', source: 'zzz' })!;
    const all = JSON.stringify(r.skill);
    assert.ok(!all.includes(FAKE_KEY) && !all.includes(GEMINI_LIKE) && !all.includes('motdepasse99'));
    assert.ok(r.masked >= 4);
    assert.deepEqual(r.skill.target, { type: 'chat' });
    assert.equal(r.skill.modelId, undefined);
    assert.equal(r.skill.source, 'manual');
    assert.equal(core.sanitizeSkill({ name: 'x', instruction: 'y'.repeat(20000) })!.skill.instruction.length, core.LIMITS.instruction);
    assert.equal(core.sanitizeSkill({ name: 'sans consigne', instruction: '  ' }), null);
  });

  it('brouillon et prompt de génération : secrets masqués AVANT l’envoi à l’IA', () => {
    const req = `Fais un site pour ma clé ${FAKE_KEY}`;
    const p = core.buildSkillGenerationPrompt({ request: req, response: `voici ${GEMINI_LIKE}` });
    assert.ok(!p.user.includes(FAKE_KEY) && !p.user.includes(GEMINI_LIKE));
    assert.ok(!core.buildFallbackDraft({ request: req }).instruction.includes(FAKE_KEY));
  });
});

// --------------------------------------------------------------------------- variables
describe('variables {sujet}', () => {
  it('extraction, remplissage, manquantes', () => {
    const t = 'Écris un post sur {sujet} pour {public}. {sujet} doit être clair. JSON : { "a": 1 } {1}';
    assert.deepEqual(core.extractVariables(t), ['sujet', 'public']);
    assert.equal(core.fillVariables(t, { sujet: 'les chats', public: 'des enfants' }).startsWith('Écris un post sur les chats pour des enfants. les chats doit'), true);
    assert.deepEqual(core.missingVariables(t, { sujet: 'x' }), ['public']);
    assert.match(core.fillVariables('{a}', {}), /\{a\}/);
  });
  it('valeurs passées dans le chat : « sujet=chats; public=enfants » ou texte libre pour une seule variable', () => {
    assert.deepEqual(core.parseInvocationValues('sujet=les chats; public=des enfants', ['sujet', 'public']), { sujet: 'les chats', public: 'des enfants' });
    assert.deepEqual(core.parseInvocationValues('les chats', ['sujet']), { sujet: 'les chats' });
    assert.deepEqual(core.parseInvocationValues('les chats', ['sujet', 'public']), {});
  });
});

// --------------------------------------------------------------------------- cibles et routage unique
describe('utilisation : route vers le bon outil via le routeur unique', () => {
  const mk = (over: Partial<SkillBoxItem>): SkillBoxItem => core.sanitizeSkill({ name: 'S', instruction: 'Fais un truc sur {sujet}', ...over })!.skill;

  it('chaque cible proposée existe réellement (onglet ou Usine Web) et donne une demande de navigation valide', () => {
    const opts = core.skillTargetOptions();
    assert.ok(opts.length >= 8);
    for (const o of opts) {
      const route = core.skillRouteRequest(o.target, 'x');
      assert.ok(isRouteRequest(route), o.id);
      if (route.type === 'tab') assert.ok(route.tab in TAB_ALIASES, `${o.id} → ${route.tab}`);
    }
    assert.ok(!opts.some((o) => o.id.includes('skills_box')), 'la boîte ne se cible pas elle-même');
  });

  it('cibles : chat, Usine Web (site/appli, consigne pré-remplie, jamais auto), outils du Studio créatif', async () => {
    const sent: unknown[] = [];
    const deps = { route: (r: unknown) => (sent.push(r), true), copy: () => true, confirm: () => true };
    const chat = await run.useSkill(mk({ target: { type: 'chat' } }), { sujet: 'les chats' }, deps);
    assert.deepEqual(sent[0], { type: 'chat', prompt: 'Fais un truc sur les chats', autoSend: true });
    const site = await run.useSkill(mk({ target: { type: 'web_studio', kind: 'site' } }), { sujet: 'ma boulangerie' }, deps);
    assert.deepEqual(sent[1], { type: 'web_studio', kind: 'site', mode: 'create', prompt: 'Fais un truc sur ma boulangerie' });
    await run.useSkill(mk({ target: { type: 'web_studio', kind: 'app' } }), { sujet: 'x' }, deps);
    assert.equal((sent[2] as { kind: string }).kind, 'app');
    const img = await run.useSkill(mk({ target: { type: 'tab', tab: 'creative_studio', studioTab: 'image' } }), { sujet: 'x' }, deps);
    assert.deepEqual(sent[3], { type: 'tab', tab: 'creative_studio', studioTab: 'image' });
    const vid = await run.useSkill(mk({ target: { type: 'tab', tab: 'creative_studio', studioTab: 'video' } }), { sujet: 'x' }, deps);
    assert.deepEqual(sent[4], { type: 'tab', tab: 'creative_studio', studioTab: 'video' });
    assert.equal(chat.status === 'done' && site.status === 'done' && img.status === 'done' && vid.status === 'done', true);
    assert.equal(img.status === 'done' && img.copied, true, 'la consigne est copiée pour un outil sans champ pré-rempli');
  });

  it('variable manquante : rien n’est lancé', async () => {
    const sent: unknown[] = [];
    const out = await run.useSkill(mk({}), {}, { route: (r) => (sent.push(r), true) });
    assert.deepEqual(out, { status: 'missing', missing: ['sujet'] });
    assert.equal(sent.length, 0);
  });

  it('depuis le chat : la conversation en cours est gardée', () => {
    const plan = run.planSkillUse(mk({}), { sujet: 'x' }, { keepConversation: true });
    assert.equal(plan.status === 'ready' && plan.route.type === 'chat' && plan.route.keepConversation, true);
  });

  it('coût : modèle gratuit ou automatique = aucune question ; modèle payant = confirmation « ≈ » ; refus = rien lancé', async () => {
    assert.equal(run.skillCostNotice(mk({})), null);
    assert.equal(run.skillCostNotice(mk({ modelId: 'openrouter/free' })), null);
    const paid = run.skillCostNotice(mk({ modelId: 'openrouter/anthropic/claude-sonnet-4.5' }));
    assert.ok(paid?.needsConfirm && /≈|< 0,01|n’est pas connu/.test(paid.text), paid?.text);
    const sent: unknown[] = [];
    const refused = await run.useSkill(mk({ modelId: 'openrouter/anthropic/claude-sonnet-4.5' }), { sujet: 'x' }, { route: (r) => (sent.push(r), true), confirm: () => false });
    assert.deepEqual(refused, { status: 'cancelled' });
    assert.equal(sent.length, 0);
    // Un skill vers un outil ne lance rien lui-même : le devis « ≈ » de l'outil reste confirmé dans l'outil.
    assert.equal(run.skillCostNotice(mk({ target: { type: 'tab', tab: 'creative_studio', studioTab: 'video' }, modelId: 'x' })), null);
  });

  it('suggestion de cible : site, image, vidéo, document, équipe, texte', () => {
    assert.deepEqual(core.suggestSkillTarget('fais-moi un site pour ma boulangerie'), { type: 'web_studio', kind: 'site' });
    assert.deepEqual(core.suggestSkillTarget('crée une appli de tâches'), { type: 'web_studio', kind: 'app' });
    assert.deepEqual(core.suggestSkillTarget('un chat rigolo', 'image'), { type: 'tab', tab: 'creative_studio', studioTab: 'image' });
    assert.deepEqual(core.suggestSkillTarget('un chat rigolo', 'video'), { type: 'tab', tab: 'creative_studio', studioTab: 'video' });
    assert.deepEqual(core.suggestSkillTarget('fais-moi un PDF de mon CV'), { type: 'tab', tab: 'creative_studio', studioTab: 'document' });
    assert.deepEqual(core.suggestSkillTarget('compare ces modèles', 'team'), { type: 'tab', tab: 'arena' });
    assert.deepEqual(core.suggestSkillTarget('explique la photosynthèse'), { type: 'chat' });
  });
});

// --------------------------------------------------------------------------- appel depuis le chat
describe('le chat déclenche un skill par son nom', () => {
  const skills = ['Post LinkedIn', 'Rapport mensuel', 'Rapport', 'image'].map((n) => core.sanitizeSkill({ name: n, instruction: 'x {sujet}' })!.skill);
  const nameOf = (t: string) => core.matchSkillInvocation(t, skills)?.skill.name;
  it('« utilise mon skill X », « /X », accents et casse ignorés, nom le plus long gagnant', () => {
    assert.equal(nameOf('utilise mon skill Post LinkedIn'), 'Post LinkedIn');
    assert.equal(nameOf('Utilise mon skill « post linkedin » sur les chats'), 'Post LinkedIn');
    assert.equal(nameOf('/post-linkedin'), 'Post LinkedIn');
    assert.equal(nameOf('/Post LinkedIn sujet=les chats'), 'Post LinkedIn');
    assert.equal(nameOf('lance le skill rapport mensuel'), 'Rapport mensuel');
    assert.equal(nameOf('/rapport'), 'Rapport');
    assert.equal(core.matchSkillInvocation('utilise mon skill Post LinkedIn pour les chats', skills)?.rest, 'les chats');
  });
  it('rien d’autre n’est capté : conversation normale, skill inconnu, commandes du chat', () => {
    for (const t of ['bonjour', 'utilise mon skill inconnu', '/inconnu', '/image un chat', '/pdf', 'comment utiliser un skill ?', '/home/user/fichier']) assert.equal(nameOf(t), undefined, t);
    assert.equal(core.mayBeSkillInvocation('/image un chat'), false, '/image n’interroge même pas la boîte');
    assert.equal(core.mayBeSkillInvocation('bonjour'), false);
    assert.equal(core.mayBeSkillInvocation('utilise mon skill X'), true);
  });
});

// --------------------------------------------------------------------------- une seule entrée
describe('boîte à skills : une seule entrée (hub, chat, routeur)', () => {
  it('hub d’outils : une seule fiche, qui ouvre l’onglet skills_box', () => {
    const tools = SYSTEM_TOOLS_CATALOG.filter((t) => t.target === 'skills_box');
    assert.equal(tools.length, 1);
    assert.equal(TAB_ALIASES.skills_box, 'skills_box');
    assert.equal(TAB_ALIASES.skills, 'skills_box');
  });
  it('chat : « ouvre ma boîte à skills » → UN onglet skills_box ; « méthodes » reste l’Académie', () => {
    for (const p of ['ouvre ma boîte à skills', 'montre mes skills', 'je veux ajouter un skill']) {
      const intent = analyzeAssistantIntent(p);
      assert.equal(intent.routeTab, 'skills_box', p);
      assert.deepEqual(routeForIntent(intent, p), { type: 'tab', tab: 'skills_box', studioTab: undefined });
    }
    assert.equal(analyzeAssistantIntent('ouvre mes compétences').routeTab, 'skills_academy');
    assert.equal(INTENT_ROUTES.filter((r) => r.tab === 'skills_box').length, 1);
  });
});

// --------------------------------------------------------------------------- stockage client par uid
describe('stockage client : par uid, repli invité, synchronisation serveur', () => {
  it('deux comptes et l’invité ne voient jamais les skills des autres', async () => {
    const st = memStorage();
    const deps = { storage: st, fetchImpl: undefined as never };
    await sstore.saveSkill(null, { name: 'Invité', instruction: 'a' }, { storage: st });
    await sstore.saveSkill('uid-A', { name: 'Secret de A', instruction: 'b' }, { storage: st, fetchImpl: (async () => new Response('{}', { status: 503 })) as never, getToken: async () => '' });
    assert.deepEqual(sstore.loadLocalSkills('uid-B', { storage: st }), []);
    assert.deepEqual(sstore.loadLocalSkills('uid-A', { storage: st }).map((s) => s.name), ['Secret de A']);
    assert.deepEqual(sstore.loadLocalSkills(null, { storage: st }).map((s) => s.name), ['Invité']);
    assert.equal(sstore.skillBoxKey('uid-A') !== sstore.skillBoxKey('uid-B'), true);
    void deps;
  });

  it('ajout depuis une réponse : brouillon IA masqué, repli sur la demande brute sans IA, enregistrement', async () => {
    const st = memStorage();
    const input = { request: `écris un post sur mes chats, clé ${FAKE_KEY}`, response: 'Voici le post…', kind: 'text' as const, modelLabel: 'Gemini 3.5 Flash' };
    // IA disponible : JSON (même mal formé) accepté, secrets masqués.
    const withAi = await ai.generateSkillDraft(input, async () => '```json\n{"name":"Post animaux","description":"Un post court","instruction":"Écris un post sur {sujet} (clé ' + FAKE_KEY + ')","settings":"ton direct"}\n```');
    assert.equal(withAi.usedAi, true);
    assert.equal(withAi.draft.name, 'Post animaux');
    assert.ok(!JSON.stringify(withAi.draft).includes(FAKE_KEY));
    // Sans IA : demande brute, éditable, jamais d'échec.
    const noAi = await ai.generateSkillDraft(input, async () => { throw new Error('aucun fournisseur'); });
    assert.equal(noAi.usedAi, false);
    assert.match(noAi.draft.instruction, /écris un post sur mes chats/);
    assert.ok(!noAi.draft.instruction.includes(FAKE_KEY));
    assert.match(noAi.note ?? '', /Aucune IA disponible/);
    const garbage = await ai.generateSkillDraft(input, async () => 'désolé je ne peux pas');
    assert.equal(garbage.usedAi, false);
    const saved = await sstore.saveSkill('uid-A', { ...withAi.draft }, { storage: st, fetchImpl: (async () => new Response('{}', { status: 503 })) as never, getToken: async () => '' });
    assert.equal(saved.ok, true);
    assert.equal(saved.synced, false);
    assert.equal(sstore.loadLocalSkills('uid-A', { storage: st })[0].name, 'Post animaux');
  });

  it('suppression : une pierre tombale empêche le retour du skill à la synchronisation', async () => {
    const st = memStorage();
    const remoteSkills = new Map<string, unknown>();
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      const m = /\/api\/skills(?:\/([^/?]+))?/.exec(String(url))!;
      if (init?.method === 'PUT') { const b = JSON.parse(String(init.body)); remoteSkills.set(m[1], b.skill); return Response.json({ ok: true }); }
      if (init?.method === 'DELETE') { remoteSkills.delete(m[1]); return Response.json({ ok: true }); }
      return Response.json({ ok: true, skills: [...remoteSkills.values()] });
    }) as never;
    const deps = { storage: st, fetchImpl, getToken: async () => 'tok' };
    const a = await sstore.saveSkill('uid-A', { name: 'À supprimer', instruction: 'x' }, deps);
    assert.equal(a.synced, true);
    assert.equal(remoteSkills.size, 1);
    // Le serveur est injoignable pendant la suppression → le skill reste côté serveur.
    await sstore.deleteSkill('uid-A', a.skill!.id, { storage: st, fetchImpl: (async () => new Response('', { status: 503 })) as never, getToken: async () => 'tok' });
    assert.equal(remoteSkills.size, 1);
    const merged = await sstore.syncSkills('uid-A', deps);
    assert.deepEqual(merged, [], 'le skill supprimé ne revient pas');
    assert.equal(remoteSkills.size, 0, 'la suppression est rejouée côté serveur');
  });

  it('export / import JSON : aller-retour, identifiants refaits, secrets masqués, fichier invalide refusé', async () => {
    const st = memStorage();
    await sstore.saveSkill(null, { name: 'Un', instruction: 'Consigne {sujet}', target: { type: 'web_studio', kind: 'app' } }, { storage: st });
    const json = sstore.exportLocalSkills(null, { storage: st });
    assert.equal(JSON.parse(json).format, core.SKILL_BOX_FORMAT);
    const st2 = memStorage();
    const r = await sstore.importSkills('uid-B', json.replace('Consigne', `Consigne ${FAKE_KEY}`), { storage: st2, fetchImpl: (async () => new Response('', { status: 503 })) as never, getToken: async () => '' });
    assert.equal(r.ok && r.added === 1, true);
    assert.equal(r.masked, 1);
    const [imp] = sstore.loadLocalSkills('uid-B', { storage: st2 });
    assert.equal(imp.name, 'Un');
    assert.deepEqual(imp.target, { type: 'web_studio', kind: 'app' });
    assert.ok(!imp.instruction.includes(FAKE_KEY));
    assert.notEqual(imp.id, sstore.loadLocalSkills(null, { storage: st })[0].id);
    for (const bad of ['pas du json', '{"skills":"non"}', '[]', '[{"name":"x"}]']) assert.equal((await sstore.importSkills('uid-B', bad, { storage: st2 })).ok, false, bad);
  });
});

// --------------------------------------------------------------------------- serveur : isolation par uid, chiffrement
const now = Math.floor(Date.now() / 1000);
const base0 = { iss: 'https://securetoken.google.com/nexus-test-project', aud: 'nexus-test-project', exp: now + 3600, iat: now, email_verified: true, auth_time: now - 20 };
const CLAIMS: Record<string, Record<string, unknown>> = {
  'tok.user.A': { ...base0, sub: 'uid-A', email: 'a@example.test' },
  'tok.user.B': { ...base0, sub: 'uid-B', email: 'b@example.test' },
};
const H = (t?: string) => ({ ...(t ? { 'x-id-token': t } : {}), 'content-type': 'application/json' });

async function withServer(fn: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use(auth.createAdminAuthContextMiddleware({ force: true, verify: async (t) => (CLAIMS[t] as never) ?? null }));
  app.use(auth.createApiAuthGate());
  skillsServer.registerSkillRoutes(app);
  store.registerAccountRoutes(app);
  const server: Server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try { await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { await new Promise((r) => server.close(r)); }
}

describe('serveur /api/skills : par uid, chiffré, secrets masqués', () => {
  it('sans identité vérifiée : 401 ; chaque compte ne lit que ses skills ; suppression limitée au propriétaire', async () => {
    await withServer(async (url) => {
      assert.equal((await fetch(`${url}/api/skills`, { headers: H() })).status, 401);
      assert.equal((await fetch(`${url}/api/skills`, { headers: H('tok.user.inconnu') })).status, 401);
      // Un en-tête d'uid libre n'ouvre rien en production.
      assert.equal((await fetch(`${url}/api/skills`, { headers: { ...H(), 'x-account-uid': 'uid-A' } })).status, 401);

      const put = await fetch(`${url}/api/skills/sk_a1`, { method: 'PUT', headers: H('tok.user.A'), body: JSON.stringify({ skill: { name: 'Skill de A', instruction: `Consigne ${FAKE_KEY} {sujet}`, target: { type: 'web_studio', kind: 'site' } } }) });
      assert.equal(put.status, 200);
      const body = await put.json() as { skill: SkillBoxItem; masked: number };
      assert.equal(body.masked, 1);
      assert.ok(!body.skill.instruction.includes(FAKE_KEY));

      const listA = await (await fetch(`${url}/api/skills`, { headers: H('tok.user.A') })).json() as { skills: SkillBoxItem[] };
      const listB = await (await fetch(`${url}/api/skills`, { headers: H('tok.user.B') })).json() as { skills: SkillBoxItem[] };
      assert.deepEqual(listA.skills.map((s) => s.id), ['sk_a1']);
      assert.deepEqual(listB.skills, [], 'B ne voit rien de A');

      // B tente de supprimer / écraser le skill de A (même identifiant) : seul son propre espace est touché.
      assert.equal(((await (await fetch(`${url}/api/skills/sk_a1`, { method: 'DELETE', headers: H('tok.user.B') })).json()) as { deleted: boolean }).deleted, false);
      await fetch(`${url}/api/skills/sk_a1`, { method: 'PUT', headers: H('tok.user.B'), body: JSON.stringify({ name: 'Version de B', instruction: 'autre' }) });
      const stillA = await (await fetch(`${url}/api/skills`, { headers: H('tok.user.A') })).json() as { skills: SkillBoxItem[] };
      assert.equal(stillA.skills[0].name, 'Skill de A');
      assert.equal(skillsServer.listAccountSkills('uid-B')[0].name, 'Version de B');

      // Le coffre ne renvoie jamais les skills (route dédiée), et rien n'est lisible sur disque.
      const vault = await (await fetch(`${url}/api/account/state`, { headers: H('tok.user.A') })).json() as Record<string, unknown>;
      assert.ok(!JSON.stringify(vault).includes('Skill de A'));
      for (const f of fs.readdirSync(process.env.ACCOUNT_VAULT_DIR!)) {
        const raw = fs.readFileSync(path.join(process.env.ACCOUNT_VAULT_DIR!, f), 'utf8');
        assert.ok(!raw.includes('Skill de A') && !raw.includes('Version de B'), `${f} lisible en clair`);
      }
      // Rechargement depuis le disque.
      store.clearAccountMemoryStoreForTests();
      assert.equal(skillsServer.listAccountSkills('uid-A')[0].name, 'Skill de A');

      assert.equal(((await (await fetch(`${url}/api/skills/sk_a1`, { method: 'DELETE', headers: H('tok.user.A') })).json()) as { deleted: boolean }).deleted, true);
      assert.deepEqual(skillsServer.listAccountSkills('uid-A'), []);
    });
  });

  it('enregistrer des clés API ne touche pas aux skills, et inversement', () => {
    skillsServer.upsertAccountSkill('uid-C', { name: 'Garde-moi', instruction: 'x' });
    store.saveAccountState('uid-C', { apiKeys: [{ id: 'k_openrouter', provider: 'openrouter', key: FAKE_KEY }], settings: { zeroRetentionEnabled: true } });
    assert.equal(skillsServer.listAccountSkills('uid-C').length, 1);
    skillsServer.upsertAccountSkill('uid-C', { name: 'Deux', instruction: 'y' });
    assert.equal(store.getAccountApiKeysMap('uid-C').openrouter, FAKE_KEY);
    assert.equal(store.getAccountState('uid-C').settings.zeroRetentionEnabled, true);
  });

  it('la plus récente version gagne ; plafond de skills', () => {
    const first = skillsServer.upsertAccountSkill('uid-D', { id: 'sk_x', name: 'Nouveau', instruction: 'x', updatedAt: 2000 });
    assert.equal(first.ok, true);
    const stale = skillsServer.upsertAccountSkill('uid-D', { id: 'sk_x', name: 'Périmé', instruction: 'x', updatedAt: 1000 });
    assert.equal(stale.ok && stale.skill.name, 'Nouveau');
    for (let i = 0; i < core.MAX_SKILLS - 1; i++) skillsServer.upsertAccountSkill('uid-D', { id: `sk_${i}`, name: `S${i}`, instruction: 'x' });
    const over = skillsServer.upsertAccountSkill('uid-D', { id: 'sk_over', name: 'Trop', instruction: 'x' });
    assert.equal(over.ok, false);
  });
});
