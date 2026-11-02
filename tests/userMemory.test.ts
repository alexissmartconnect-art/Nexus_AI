import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildMemoryPromptBlock, clearUserMemory, createFreeFactExtractor, deleteMemoryFact, getUserMemoryPrompt,
  isSensitiveFact, mergeFacts, parseExtraction, readUserMemory, setUserMemoryEnabled, updateUserMemory,
  appendMemoryToSystemPrompt, MEMORY_PROMPT_MARKER, addManualFact, applyCloudUserMemory, LEGACY_PROFILE_MEMORY_KEY, writeUserMemory, type FactExtractor, type ExtractInput,
} from '../src/lib/userMemory';
import type { Message } from '../src/types';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } as Storage;
}
const msgs = (pairs: string[]): Message[] => pairs.map((c, i) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', content: c }) as Message);
const conv4 = msgs(['Je suis architecte paysagiste à Lyon.', 'Noté.', 'Mon projet en cours s’appelle Jardin-Nord.', 'Très bien.']);
const spy = (facts: { text: string; category?: string; replaces?: string }[]) => {
  const calls: ExtractInput[] = [];
  const fn: FactExtractor = async (i) => { calls.push(i); return facts; };
  return { fn, calls };
};

describe('mémoire automatique inter-conversations', () => {
  it('extrait, enregistre et réinjecte les faits dans le prompt d’une nouvelle conversation', async () => {
    const st = memStorage();
    const s = spy([{ text: 'L’utilisateur est architecte paysagiste à Lyon.', category: 'metier' }, { text: 'Projet en cours : Jardin-Nord.', category: 'projet' }]);
    assert.equal(await updateUserMemory({ userId: 'A', conversationId: 'c1', messages: conv4, extract: s.fn, storage: st }), 'updated');
    const block = getUserMemoryPrompt('A', st);
    assert.match(block, /Jardin-Nord/);
    assert.match(appendMemoryToSystemPrompt('Tu es utile.', block), /^Tu es utile\.\n\n## /);
    assert.equal(appendMemoryToSystemPrompt(appendMemoryToSystemPrompt('x', block), block).split(MEMORY_PROMPT_MARKER).length, 2);
  });

  it('incrémental : ne relit pas les messages déjà traités', async () => {
    const st = memStorage();
    const s = spy([]);
    await updateUserMemory({ userId: 'A', conversationId: 'c1', messages: conv4, extract: s.fn, storage: st });
    assert.equal(await updateUserMemory({ userId: 'A', conversationId: 'c1', messages: conv4, extract: s.fn, storage: st }), 'not-enough');
    const more = [...conv4, ...msgs(['Je préfère les réponses en tutoiement.', 'OK', 'Et en listes à puces.', 'OK']).map((m, i) => ({ ...m, id: `n${i}` }))];
    await updateUserMemory({ userId: 'A', conversationId: 'c1', messages: more, extract: s.fn, storage: st });
    assert.equal(s.calls.length, 2);
    assert.doesNotMatch(s.calls[1].transcript, /paysagiste/);
    assert.match(s.calls[1].transcript, /tutoiement/);
  });

  it('fusion dédoublonnée et remplacement d’un fait corrigé', () => {
    const base = mergeFacts([], [{ text: 'L’utilisateur habite à Lyon.', category: 'autre' }], '2026-01-01');
    const dup = mergeFacts(base, [{ text: "L'utilisateur habite à Lyon", category: 'autre' }], '2026-01-02');
    assert.equal(dup.length, 1);
    const repl = mergeFacts(dup, [{ text: 'L’utilisateur habite désormais à Nantes.', replaces: dup[0].id }], '2026-01-03');
    assert.equal(repl.length, 1);
    assert.match(repl[0].text, /Nantes/);
  });

  it('jamais de clés, mots de passe ni données bancaires', async () => {
    for (const t of ['Son mot de passe est Soleil2024', 'Sa clé API est sk-abcdefghijklmnop1234', 'IBAN FR76 3000 6000 0112 3456 7890 189', 'Carte 4970 1012 3456 7890', 'Son code PIN est 1234'])
      assert.equal(isSensitiveFact(t), true, t);
    assert.equal(isSensitiveFact('L’utilisateur préfère le tutoiement.'), false);
    const st = memStorage();
    await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: st, extract: spy([{ text: 'Mot de passe Wi-Fi : abc' }, { text: 'Aime le café.' }]).fn });
    assert.deepEqual(readUserMemory('A', st).facts.map((f) => f.text), ['Aime le café.']);
  });

  it('la transcription envoyée est nettoyée des secrets', async () => {
    const st = memStorage();
    const s = spy([]);
    await updateUserMemory({ userId: 'A', conversationId: 'c', storage: st, extract: s.fn, messages: msgs(['ma clé sk-abcdefghijklmnopqrstuvwxyz123456', 'ok', 'merci', 'ok']) });
    assert.doesNotMatch(s.calls[0].transcript, /sk-abcdefghij/);
  });

  it('isolation stricte par compte', async () => {
    const st = memStorage();
    await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: st, extract: spy([{ text: 'Secret pro de A : projet Orion.' }]).fn });
    assert.equal(readUserMemory('B', st).facts.length, 0);
    assert.equal(getUserMemoryPrompt('B', st), '');
    assert.equal(readUserMemory(undefined, st).facts.length, 0);
    assert.equal(await updateUserMemory({ userId: '', conversationId: 'c', messages: conv4, storage: st, extract: spy([]).fn }), 'disabled');
  });

  it('désactivation : rien n’est appris ni injecté', async () => {
    const st = memStorage();
    await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: st, extract: spy([{ text: 'Aime le thé.' }]).fn });
    setUserMemoryEnabled('A', false, st);
    assert.equal(getUserMemoryPrompt('A', st), '');
    const s = spy([{ text: 'Aime le vélo.' }]);
    assert.equal(await updateUserMemory({ userId: 'A', conversationId: 'c2', messages: conv4, storage: st, extract: s.fn }), 'disabled');
    assert.equal(s.calls.length, 0);
  });

  it('supprimer un fait, tout effacer sans réapprendre les anciennes conversations', async () => {
    const st = memStorage();
    await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: st, extract: spy([{ text: 'Aime le thé.' }, { text: 'Fait du judo.' }]).fn });
    const [first] = readUserMemory('A', st).facts;
    deleteMemoryFact('A', first.id, st);
    assert.equal(readUserMemory('A', st).facts.length, 1);
    clearUserMemory('A', st);
    assert.equal(readUserMemory('A', st).facts.length, 0);
    const s = spy([{ text: 'Aime le thé.' }]);
    assert.equal(await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: st, extract: s.fn }), 'not-enough');
  });

  it('modèle local (Ollama) : rien n’est envoyé au cloud', async () => {
    const s = spy([]);
    assert.equal(await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: memStorage(), extract: s.fn, localOnly: true }), 'skipped-local');
    assert.equal(s.calls.length, 0);
  });

  it('échec du modèle : repli silencieux, mémoire intacte, nouvel essai possible', async () => {
    const st = memStorage();
    await updateUserMemory({ userId: 'A', conversationId: 'c0', messages: conv4, storage: st, extract: spy([{ text: 'Aime le thé.' }]).fn });
    const failing: FactExtractor = async () => { throw new Error('429'); };
    assert.equal(await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: st, extract: failing }), 'failed');
    assert.equal(readUserMemory('A', st).facts.length, 1);
    const s = spy([]);
    await updateUserMemory({ userId: 'A', conversationId: 'c', messages: conv4, storage: st, extract: s.fn });
    assert.equal(s.calls.length, 1);
  });

  it('lecture tolérante de la réponse du modèle', () => {
    assert.equal(parseExtraction('```json\n{"facts":[{"text":"A","category":"style"}]}\n```').length, 1);
    assert.deepEqual(parseExtraction('pas de json'), []);
    assert.deepEqual(parseExtraction('{"facts": "x"}'), []);
  });

  it('extracteur : strategy FREE seulement, réponse payante écartée', async () => {
    let body: any;
    const ok = createFreeFactExtractor((async (_u: any, init: any) => { body = JSON.parse(init.body); return new Response(JSON.stringify({ text: '{"facts":[{"text":"Aime le thé."}]}', tier: 'free', costEur: 0 })); }) as any);
    assert.equal((await ok({ knownFacts: [], transcript: 't' })).length, 1);
    assert.equal(body.strategy, 'FREE');
    assert.equal(body.paidConfirmToken, undefined);
    const paid = createFreeFactExtractor((async () => new Response(JSON.stringify({ text: '{"facts":[]}', tier: 'paid', costEur: 0.002 }))) as any);
    await assert.rejects(paid({ knownFacts: [], transcript: 't' }));
  });

  it('bloc de prompt borné', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, text: 'x'.repeat(230), category: 'autre' as const, createdAt: '', updatedAt: '' }));
    assert.ok(buildMemoryPromptBlock(many).length < 4300);
  });

  it('branché dans le chat et visible dans l’Académie', () => {
    const chat = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
    assert.match(chat, /appendMemoryToSystemPrompt\(baseSystemPrompt, getUserMemoryPrompt\(userId\)\)/);
    assert.match(chat, /void updateUserMemory\(/);
    assert.match(readFileSync('src/components/SkillsAcademyView.tsx', 'utf8'), /<UserMemoryPanel userId=\{userId\} \/>/);
  });
});

describe('masquage avant envoi', () => {
  it('masque les mots de passe et IBAN annoncés', async () => {
    const { redactSecrets } = await import('../src/lib/userMemory');
    const out = redactSecrets('Mon mot de passe Wix est Lac2026! et mon IBAN FR7630006000011234567890189, je suis ostéopathe.');
    assert.doesNotMatch(out, /Lac2026|FR763000/);
    assert.match(out, /ostéopathe/);
  });
});

describe('fusion de l’ancienne « Mémoire de profil »', () => {
  const legacy = JSON.stringify([
    { id: 'mem_1', category: 'identity', content: 'Prénom : Alexis. Fondateur de SmartConnect.', created: 'x', isActive: true },
    { id: 'mem_99', category: 'identity', content: 'Je suis kiné à Nantes.', created: 'x', isActive: true },
    { id: 'mem_98', category: 'convention', content: 'Toujours répondre en tableaux.', created: 'x', isActive: true },
    { id: 'mem_97', category: 'project', content: 'Ancien projet désactivé.', created: 'x', isActive: false },
  ]);

  it('migre une seule fois vers le premier uid connecté, sans les exemples codés en dur, puis supprime la clé globale', () => {
    const st = memStorage();
    st.setItem(LEGACY_PROFILE_MEMORY_KEY, legacy);
    const a = readUserMemory('A', st);
    assert.deepEqual(a.facts.map((f) => [f.text, f.category, f.source]), [
      ['Je suis kiné à Nantes.', 'metier', 'manuel'],
      ['Toujours répondre en tableaux.', 'style', 'manuel'],
    ]);
    assert.equal(st.getItem(LEGACY_PROFILE_MEMORY_KEY), null);
    assert.equal(readUserMemory('B', st).facts.length, 0);
    assert.equal(a.enabled, true);
  });

  it('ajout manuel : refuse les données sensibles, déduplique', () => {
    const st = memStorage();
    assert.equal(addManualFact('A', 'Mon mot de passe est hunter2', 'autre', st), 'sensitive');
    assert.equal(addManualFact('A', 'Je préfère les réponses courtes.', 'preference', st), 'ok');
    assert.equal(addManualFact('A', 'Je préfère les réponses courtes.', 'preference', st), 'ok');
    assert.equal(readUserMemory('A', st).facts.length, 1);
    assert.equal(addManualFact(null, 'x', 'autre', st), 'no-account');
  });

  it('synchro cloud : le plus récent gagne et l’ancienne mémoire cloud n’est importée qu’une fois', () => {
    const st = memStorage();
    applyCloudUserMemory('A', { persistentMemories: JSON.parse(legacy) }, st);
    const first = readUserMemory('A', st);
    assert.equal(first.facts.length, 2);
    assert.equal(first.legacyImported, true);
    writeUserMemory('A', { ...first, facts: [] }, st); // l’utilisateur efface
    applyCloudUserMemory('A', { persistentMemories: JSON.parse(legacy) }, st);
    assert.equal(readUserMemory('A', st).facts.length, 0); // pas de résurrection
    applyCloudUserMemory('A', { userMemory: { ...first, updatedAt: 1 } }, st); // ancien état distant ignoré
    assert.equal(readUserMemory('A', st).facts.length, 0);
    applyCloudUserMemory('A', { userMemory: { ...first, updatedAt: Date.now() + 60_000 } }, st);
    assert.equal(readUserMemory('A', st).facts.length, 2);
  });
});
