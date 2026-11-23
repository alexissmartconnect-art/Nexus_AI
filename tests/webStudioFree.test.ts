import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_MODEL,
  WebStudioAiError,
  autoSiteCategory,
  detectIntent,
  friendlyAiError,
  modelBadge,
  projectNameFromPrompt,
  runWithModelChain,
  webModelChain,
} from '../src/lib/webStudioFree';
import { buildSiteSystemPrompt, generateSiteFromPrompt, type SimpleChatFn } from '../src/components/webStudio/webStudioSimpleGenerator';

describe('Usine Web : un champ, détection automatique URL / texte', () => {
  it('une URL seule → cloner', () => {
    assert.deepEqual(detectIntent('https://stripe.com'), { kind: 'clone', url: 'https://stripe.com/', extra: '' });
  });
  it('un domaine nu → cloner en https', () => {
    const r = detectIntent('linear.app');
    assert.equal(r.kind, 'clone');
    if (r.kind === 'clone') assert.equal(r.url, 'https://linear.app/');
  });
  it('« cloner URL + consigne » garde la consigne', () => {
    const r = detectIntent('cloner https://aesop.com en plus sombre');
    assert.equal(r.kind, 'clone');
    if (r.kind === 'clone') {
      assert.equal(r.url, 'https://aesop.com/');
      assert.equal(r.extra, 'en plus sombre');
    }
  });
  it('un nom de fichier n’est pas une URL', () => {
    for (const t of ['style.css', 'script.js', 'index.html', 'logo.png']) {
      assert.equal(detectIntent(t).kind, 'generate', t);
    }
  });
  it('une phrase est une génération, même avec un nom de domaine dedans', () => {
    assert.equal(detectIntent('Site pour mon restaurant italien à Lyon').kind, 'generate');
    assert.equal(detectIntent('mon-site.fr est trop lent, refais-le').kind, 'generate');
  });
  it('refuse les protocoles dangereux', () => {
    assert.equal(detectIntent('javascript:alert(1)').kind, 'generate');
    assert.equal(detectIntent('file:///etc/passwd').kind, 'generate');
  });
  it('vide → empty', () => {
    assert.deepEqual(detectIntent('   '), { kind: 'empty' });
  });
});

describe('Usine Web : chaîne de modèles gratuit d’abord', () => {
  it('par défaut : routeur automatique puis routeur gratuit OpenRouter', () => {
    assert.deepEqual(webModelChain(), [AUTO_MODEL, 'openrouter/free']);
    assert.deepEqual(webModelChain('auto'), [AUTO_MODEL, 'openrouter/free']);
  });
  it('un choix explicite passe en premier, sans doublon, sans ajouter de payant', () => {
    const c = webModelChain('groq/llama-3.3-70b');
    assert.equal(c[0], 'groq/llama-3.3-70b');
    assert.deepEqual(c.slice(1), [AUTO_MODEL, 'openrouter/free']);
    assert.equal(new Set(c).size, c.length);
  });
  it('runWithModelChain bascule sur le suivant et rapporte les échecs', async () => {
    const calls: string[] = [];
    const out = await runWithModelChain(['a', 'b', 'c'], async (m) => {
      calls.push(m);
      if (m !== 'c') throw new Error('429 quota');
      return 'ok';
    });
    assert.deepEqual(calls, ['a', 'b', 'c']);
    assert.equal(out.result, 'ok');
    assert.equal(out.modelTried, 'c');
    assert.equal(out.failures.length, 2);
  });
  it('si tout échoue : une erreur française claire, pas de faux résultat', async () => {
    // 429 = transitoire : la chaîne est tentée deux fois (2 modèles × 2 passes) avant l’échec final.
    await assert.rejects(
      runWithModelChain(['a', 'b'], async () => { throw new Error('429 quota exceeded'); }),
      (e: unknown) => e instanceof WebStudioAiError && /quota gratuit/i.test(e.message) && e.causeMessages.length === 4,
    );
  });
  it('échec transitoire puis succès à la seconde passe : jamais « aucun modèle disponible » prématuré', async () => {
    let n = 0;
    const out = await runWithModelChain(['a', 'b'], async (m) => {
      n += 1;
      if (n <= 2) throw new Error('HTTP 504 délai dépassé');
      return `ok-${m}`;
    });
    assert.equal(out.result, 'ok-a');
    assert.equal(out.modelTried, 'a');
    assert.equal(out.failures.length, 2);
  });
  it('échec définitif (clé invalide) : pas de seconde passe inutile', async () => {
    let n = 0;
    await assert.rejects(
      runWithModelChain(['a', 'b'], async () => { n += 1; throw new Error('HTTP 401 invalid api key'); }),
      (e: unknown) => e instanceof WebStudioAiError && /Coffre API/.test(e.message),
    );
    assert.equal(n, 2, 'une seule passe pour une erreur définitive');
  });
  it('annulation : arrêt immédiat sans essayer la suite', async () => {
    const ac = new AbortController();
    const calls: string[] = [];
    await assert.rejects(
      runWithModelChain(['a', 'b'], async (m) => { calls.push(m); ac.abort(); throw Object.assign(new Error('x'), { name: 'AbortError' }); }, ac.signal),
      /annulée/i,
    );
    assert.deepEqual(calls, ['a']);
  });
});

describe('Usine Web : badge du modèle réel', () => {
  it('gratuit pour Gemini Flash, Groq, OpenRouter :free et Agnes (secours)', () => {
    assert.equal(modelBadge('gemini', 'gemini-3.5-flash-lite').free, true);
    assert.equal(modelBadge('groq', 'llama-3.3-70b').free, true);
    assert.equal(modelBadge('openrouter', 'openrouter/google/gemma:free').free, true);
    assert.equal(modelBadge('agnes', 'agnes-3.0-flash').free, true);
  });
  it('payant signalé : Gemini Pro, OpenAI, OpenRouter non-free', () => {
    assert.equal(modelBadge('gemini', 'gemini-3-pro').free, false);
    assert.equal(modelBadge('openai', 'gpt-5').free, false);
    assert.equal(modelBadge('openrouter', 'anthropic/claude-x').free, false);
  });
  it('libellé lisible avec le fournisseur', () => {
    assert.equal(modelBadge('gemini', 'gemini-3.5-flash-lite').label, 'Gemini · gemini-3.5-flash-lite');
    assert.equal(modelBadge().label, 'Routeur automatique');
  });
});

describe('Usine Web : erreurs et gabarits', () => {
  it('traduit clé manquante, quota, réponse vide, réseau', () => {
    assert.match(friendlyAiError(new Error('HTTP 401 unauthorized')), /Coffre API/);
    assert.match(friendlyAiError(new Error('RESOURCE_EXHAUSTED quota')), /quota gratuit/i);
    assert.match(friendlyAiError(new Error("Aucun fournisseur IA n'a pu répondre. Détails…")), /Aucun modèle/);
    assert.match(friendlyAiError(new Error('Réponse vide du modèle.')), /Reformulez/);
    assert.match(friendlyAiError(new Error('Failed to fetch')), /Connexion impossible/);
  });
  it('504 / délai serveur : message clair, jamais « Réponse invalide » brut', () => {
    assert.match(friendlyAiError(new Error('Réponse invalide du serveur IA (HTTP 504).')), /délai dépassé/i);
    assert.match(friendlyAiError(new Error('Délai d’attente dépassé (timeout Groq LPU)')), /délai dépassé/i);
    assert.match(friendlyAiError(new Error('HTTP 503 Service Unavailable')), /délai dépassé/i);
  });
  it('idempotent : une erreur déjà traduite n’est jamais re-préfixée (bug capture : « La génération a échoué : La génération a échoué : »)', () => {
    const once = friendlyAiError(new Error('Réponse invalide du serveur IA (HTTP 504).'));
    const twice = friendlyAiError(new Error(once));
    assert.equal(twice, once);
    assert.equal((twice.match(/La génération a échoué/g) || []).length, 0, 'le message 504 ne porte plus le préfixe générique');
    const generic = friendlyAiError(new Error('boom inconnu'));
    assert.equal(friendlyAiError(new Error(generic)), generic);
    assert.equal((generic.match(/La génération a échoué/g) || []).length, 1);
    // Une erreur déjà préfixée à la main reste stable.
    assert.equal(friendlyAiError(new Error('La génération a échoué : La génération a échoué : boom')), 'La génération a échoué : boom');
  });
  it('déduit le type de site', () => {
    assert.equal(autoSiteCategory('site pour mon restaurant italien'), 'restaurant');
    assert.equal(autoSiteCategory('boutique en ligne de bougies'), 'ecommerce');
    assert.equal(autoSiteCategory('portfolio de photographe'), 'portfolio');
    assert.equal(autoSiteCategory('landing page pour mon SaaS'), 'saas');
    assert.equal(autoSiteCategory('quelque chose de joli'), 'vitrine');
  });
  it('nom de projet lisible', () => {
    assert.equal(projectNameFromPrompt('  site pour mon restaurant italien à Lyon !! '), 'Site pour mon restaurant italien');
    assert.equal(projectNameFromPrompt('!!!'), 'Mon site');
  });
});

describe('Usine Web : générateur simple (appel modèle injecté)', () => {
  const goodReply = [
    '=== FILE: index.html ===',
    '<!DOCTYPE html><html><body><h1>Chez Luigi</h1><script src="script.js"></script></body></html>',
    '=== END FILE ===',
    '=== FILE: style.css ===',
    'body{margin:0}',
    '=== END FILE ===',
    '=== SUMMARY ===Site vitrine pour Chez Luigi.=== END SUMMARY ===',
  ].join('\n');

  it('plan inexploitable sur toute la cascade → repli génération directe : vrais fichiers, modèle RÉEL et résumé', async () => {
    const seen: string[] = [];
    const chat: SimpleChatFn = async ({ model, system }) => {
      seen.push(model);
      if (/directeur artistique/.test(system)) return { text: 'pas de JSON', model, provider: 'groq' };
      assert.match(system, /Sections : hero accueillant, carte/);
      return { text: goodReply, model: 'llama-3.3-70b', provider: 'groq' };
    };
    const site = await generateSiteFromPrompt({ prompt: 'Site pour mon restaurant italien', chat });
    assert.deepEqual(seen, ['auto', 'openrouter/free', 'auto']);
    assert.equal(site.model, 'llama-3.3-70b');
    assert.equal(site.provider, 'groq');
    assert.equal(site.category, 'restaurant');
    assert.ok(site.files.some((f) => f.path === 'index.html' && f.content.includes('Chez Luigi')));
    assert.match(site.summary, /Chez Luigi/);
  });

  it('repli direct : réponse sans index.html → essai suivant, puis succès', async () => {
    let n = 0;
    const chat: SimpleChatFn = async ({ system }) => {
      if (/directeur artistique/.test(system)) throw new Error('plan indisponible');
      n += 1;
      return n === 1
        ? { text: 'Désolé, je ne peux pas.', model: 'x', provider: 'groq' }
        : { text: goodReply, model: 'y', provider: 'openrouter' };
    };
    const site = await generateSiteFromPrompt({ prompt: 'un site', chat });
    assert.equal(n, 2);
    assert.equal(site.model, 'y');
  });

  it('tout échoue → erreur réelle, aucun site inventé', async () => {
    const chat: SimpleChatFn = async () => { throw new Error('429 quota'); };
    await assert.rejects(generateSiteFromPrompt({ prompt: 'un site', chat }), /quota gratuit/i);
  });

  it('le prompt système interdit les images externes et impose les fichiers', () => {
    const p = buildSiteSystemPrompt('vitrine');
    assert.match(p, /=== FILE: index\.html ===/);
    assert.match(p, /Aucune image externe/);
  });
});
