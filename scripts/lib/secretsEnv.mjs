/**
 * Lecture du fichier de secrets du box (format .env) pour les scripts de test réel.
 * Module pur : aucune valeur n'est jamais affichée, seuls les NOMS de variables sortent.
 *
 * Tolère ce qu'un copier-coller depuis une console fournisseur peut laisser :
 * BOM, fins de ligne CRLF, préfixe `export`, guillemets, espaces, commentaire en fin de ligne,
 * « Bearer » collé devant la clé, espaces insécables / caractères invisibles.
 */

const INVISIBLE_RE = /[\u200B-\u200D\u2060\uFEFF\u00A0]/g;

/** Nettoie une valeur de clé (jamais affichée). */
export function normalizeSecretValue(raw) {
  if (typeof raw !== 'string') return '';
  let v = raw.replace(INVISIBLE_RE, '').trim();
  if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2) || (v.startsWith("'") && v.endsWith("'") && v.length >= 2)) {
    v = v.slice(1, -1).trim();
  } else {
    // Commentaire en fin de ligne seulement s'il est précédé d'un espace (une clé peut contenir « # »).
    const hash = v.search(/\s#/);
    if (hash > 0) v = v.slice(0, hash).trim();
  }
  v = v.replace(/^Bearer\s+/i, '').trim();
  return v;
}

/** Analyse le contenu d'un fichier .env. Renvoie { NOM: valeur } (valeurs nettoyées). */
export function parseEnvText(text) {
  const out = {};
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (const rawLine of src.split(/\r?\n|\r/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const body = line.replace(/^export\s+/, '');
    const eq = body.indexOf('=');
    if (eq <= 0) continue;
    const name = body.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) continue;
    out[name] = normalizeSecretValue(body.slice(eq + 1));
  }
  return out;
}

/**
 * Variantes candidates d'un fournisseur, dans l'ordre d'essai, sans doublon de VALEUR
 * (deux variables identiques ne sont testées qu'une fois). Renvoie [{ name, value }].
 */
export function candidateKeys(secrets, names) {
  const seen = new Set();
  const out = [];
  for (const name of names) {
    const value = normalizeSecretValue(secrets?.[name] ?? '');
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push({ name, value });
  }
  return out;
}

/** Variables lues par le test réel, par fournisseur (ordre = priorité). */
export const SMOKE_KEY_VARIABLES = {
  ifm: ['IFM_API_KEY_NEW', 'IFM_API_KEY'],
  zai: ['ZAI_API_KEY_NEW', 'ZAI_API_KEY'],
  meta: ['META_API_KEY_NEW', 'META_API_KEY'],
  groq: ['GROQ_API_KEY_NEW', 'GROQ_API_KEY'],
  gemini: ['GEMINI_API_KEY_PAID', 'GEMINI_API_KEY', 'GEMINI_API_KEY_NEW', 'GEMINI_API_KEY_PASTED'],
  openrouter: ['OPENROUTER_API_KEY_NEW', 'OPENROUTER_API_KEY'],
};

/**
 * Variantes candidates venant de PLUSIEURS sources (ex. secrets injectés dans l'environnement du box, puis fichier),
 * dans l'ordre des sources puis des noms, sans doublon de valeur. Chaque candidat porte `source` (libellé, jamais la valeur).
 */
export function candidateKeysFrom(sources, names) {
  const seen = new Set();
  const out = [];
  for (const src of sources) {
    for (const c of candidateKeys(src.values, names)) {
      if (seen.has(c.value)) continue;
      seen.add(c.value);
      out.push({ ...c, source: src.label });
    }
  }
  return out;
}
