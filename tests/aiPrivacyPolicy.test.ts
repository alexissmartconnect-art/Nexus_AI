import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  assessRequest,
  classifyFindings,
  guardThirdPartyPrompt,
  ibanValid,
  interpretOpenRouterPolicyError,
  luhnValid,
  openRouterPrivacyProvider,
  PrivacyRefusalError,
  redactText,
} from '../server/ai/policy';

const SERVER_SRC = fs.readFileSync(new URL('../server.ts', import.meta.url), 'utf-8');
const POLICY_SRC = fs.readFileSync(new URL('../server/ai/policy.ts', import.meta.url), 'utf-8');

const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop';
const IBAN_VALID = 'FR76 3000 6000 0112 3456 7890 189';
const IBAN_INVALID = 'FR76 3000 6000 0112 3456 7890 180';

describe('validateurs', () => {
  it('Luhn accepte un numéro de carte de test et rejette un numéro de dossier', () => {
    assert.equal(luhnValid('4111111111111111'), true);
    assert.equal(luhnValid('1234567890123456'), false);
  });

  it('IBAN : mod 97 accepte un IBAN valide et rejette une somme de contrôle fausse', () => {
    assert.equal(ibanValid(IBAN_VALID), true);
    assert.equal(ibanValid(IBAN_INVALID), false);
  });
});

describe('détection et masquage (redactText)', () => {
  it('masque clés API, JWT et mots de passe assignés', () => {
    const input = `clé ${'sk-' + 'a'.repeat(30)} jwt ${FAKE_JWT} mot de passe : Hunter22!`;
    const { text, findings } = redactText(input);
    assert.ok(!text.includes('sk-aaaa'));
    assert.ok(!text.includes(FAKE_JWT));
    assert.ok(!text.includes('Hunter22'));
    assert.ok(text.includes('mot de passe : [VALEUR_MASQUÉE]'));
    assert.equal(classifyFindings(findings), 'secret');
  });

  it('masque un IBAN valide mais pas un IBAN à somme fausse', () => {
    assert.ok(!redactText(`IBAN ${IBAN_VALID}`).text.includes('3000 6000'));
    assert.ok(redactText(`IBAN ${IBAN_INVALID}`).text.includes(IBAN_INVALID));
  });

  it('masque une carte Luhn valide, pas un numéro de dossier', () => {
    assert.ok(redactText('carte 4111 1111 1111 1111').text.includes('[CARTE_MASQUÉE]'));
    const dossier = 'dossier n° 1234567890123456';
    assert.equal(redactText(dossier).text, dossier);
  });

  it('masque un bloc de clé privée', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIBOgIBAAJBAK\n-----END RSA PRIVATE KEY-----';
    const { text } = redactText(`voici ${pem} fin`);
    assert.ok(!text.includes('MIIBOg'));
    assert.ok(text.includes('[CLÉ_PRIVÉE_MASQUÉE]'));
  });

  it('ancre la phrase de récupération sur un mot-clé', () => {
    const words = 'abandon '.repeat(11) + 'about';
    assert.ok(redactText(`seed phrase : ${words}`).text.includes('[SEED_PHRASE_MASQUÉE]'));
    const courses = 'liste de courses : pain lait oeufs beurre sucre sel poivre farine riz thé café miel';
    assert.equal(redactText(courses).text, courses);
  });

  it('masque e-mails et téléphones FR', () => {
    const { text, findings } = redactText('écrire à jean.dupont@exemple.fr ou appeler 06 12 34 56 78 / +33 6 12 34 56 78');
    assert.ok(!text.includes('jean.dupont'));
    assert.ok(!text.includes('06 12 34'));
    assert.ok(!text.includes('+33 6'));
    assert.equal(classifyFindings(findings), 'personal');
  });

  it('les substitutions sont des fonctions : « $1 » et « $& » ne sont jamais corrompus', () => {
    const input = 'Le code $1 et $& et $$ restent intacts. mot de passe: hunter22';
    const { text } = redactText(input);
    assert.ok(text.startsWith('Le code $1 et $& et $$ restent intacts.'));
    assert.ok(text.includes('[VALEUR_MASQUÉE]'));
  });

  it('un texte public est renvoyé tel quel', () => {
    const t = 'Rédige un plan marketing pour une boulangerie à Lyon.';
    const r = redactText(t);
    assert.equal(r.text, t);
    assert.equal(classifyFindings(r.findings), 'public');
  });
});

describe('garde des tiers gratuits / URL', () => {
  it('REFUSE un contenu sensible (jamais transmis)', () => {
    assert.throws(
      () => guardThirdPartyPrompt(`voici ma clé ${'sk-' + 'b'.repeat(30)}`),
      (err: unknown) => err instanceof PrivacyRefusalError && err.code === 'PRIVACY_REFUSED'
    );
  });

  it('masque un contenu personnel au lieu de le refuser', () => {
    const out = guardThirdPartyPrompt('réponds à jean@exemple.fr');
    assert.ok(out.includes('[EMAIL_MASQUÉ]'));
    assert.ok(!out.includes('jean@'));
  });
});

describe('décision serveur (assessRequest)', () => {
  it('un secret impose ZDR même si le curseur client est éteint (mode client)', () => {
    const a = assessRequest({
      text: `mot de passe: Hunter22!`,
      zeroRetentionPreference: false,
      env: { AI_ZDR_MODE: 'client' },
    });
    assert.equal(a.zeroRetention, true);
    assert.equal(a.level, 'secret');
    assert.ok(a.reasons.includes('zdr_forced_by_content'));
  });

  it('une requête publique respecte le curseur uniquement en mode client', () => {
    assert.equal(
      assessRequest({ text: 'bonjour', zeroRetentionPreference: false, env: { AI_ZDR_MODE: 'client' } }).zeroRetention,
      false
    );
    assert.equal(assessRequest({ text: 'bonjour', zeroRetentionPreference: false, env: {} }).zeroRetention, true);
  });

  it("l'absence d'avis compte comme protégé", () => {
    assert.equal(assessRequest({ text: 'bonjour', env: { AI_ZDR_MODE: 'client' } }).zeroRetention, true);
  });

  it('un contenu sensible exclut les fournisseurs qui ne garantissent pas la rétention zéro', () => {
    const a = assessRequest({ text: 'clé sk-' + 'c'.repeat(30), env: {} });
    assert.ok(a.allowedProviders.includes('openrouter'));
    assert.ok(!a.allowedProviders.includes('gemini'));
    assert.ok(!a.allowedProviders.includes('pollinations'));
  });

  it('Z.ai international reste ZDR, la région Chine est exclue quand le ZDR est requis', () => {
    const intl = assessRequest({
      text: 'clé sk-' + 'c'.repeat(30),
      env: {},
      allProviders: ['zai', 'ifm', 'openrouter'],
    });
    assert.ok(intl.allowedProviders.includes('zai'));
    assert.ok(intl.allowedProviders.includes('ifm'));
    const china = assessRequest({
      text: 'clé sk-' + 'c'.repeat(30),
      env: {},
      allProviders: ['zai', 'ifm', 'openrouter'],
      providerRegions: { zai: { region: 'china' } },
    });
    assert.ok(!china.allowedProviders.includes('zai'));
    assert.ok(china.allowedProviders.includes('ifm'));
  });
});

describe('OpenRouter : filtre ZDR et erreurs honnêtes', () => {
  it('le filtre imposé est data_collection=deny + zdr=true', () => {
    assert.deepEqual(openRouterPrivacyProvider(), { data_collection: 'deny', zdr: true });
  });

  it("aucun endpoint conforme : message explicite, pas d'envoi non protégé", () => {
    const msg = interpretOpenRouterPolicyError(404, '{"error":{"message":"No endpoints found matching your data policy"}}');
    assert.ok(msg && msg.includes('ne respecte la politique'));
    assert.equal(interpretOpenRouterPolicyError(429, '{"error":{"message":"rate limited"}}'), null);
  });
});

describe('garde-fous (lisent le source)', () => {
  it('plus aucune URL Pollinations côté serveur (secours silencieux supprimé : un prompt ne part jamais en URL tierce)', () => {
    assert.equal((SERVER_SRC.match(/pollinations\.ai\//g) || []).length, 0);
    assert.ok(!/gen\.pollinations|image\.pollinations/.test(SERVER_SRC));
  });

  it("aucun data_collection:'deny' en dur hors de la politique (une seule source)", () => {
    assert.equal((SERVER_SRC.match(/data_collection:\s*'deny'/g) || []).length, 0);
    assert.ok(POLICY_SRC.includes("data_collection: 'deny'"));
  });

  it("aucune exemption ':free' pour la rétention dans server.ts", () => {
    const lines = SERVER_SRC.split('\n').filter((l) => /endsWith\(':free'\)/.test(l));
    for (const l of lines) assert.ok(!/zeroRetention/.test(l), `exemption ':free' liée à zeroRetention : ${l.trim()}`);
  });

  it('le module de politique ne journalise jamais de contenu (aucun console.*)', () => {
    assert.equal((POLICY_SRC.match(/console\./g) || []).length, 0);
  });
});
