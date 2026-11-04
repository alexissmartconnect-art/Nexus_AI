/**
 * Lecture tolérante d'un objet JSON renvoyé par un modèle gratuit : fences markdown, guillemets typographiques,
 * `"cle="valeur"`, virgules finales, clés sans guillemets, retours à la ligne bruts dans les chaînes,
 * réponse tronquée (crochets non fermés). Lève une Error si rien n'est récupérable.
 */
export function parseLooseJson(text: string): unknown {
  const t = String(text ?? '').replace(/```(?:json|JSON)?/g, '');
  const start = t.search(/[{[]/);
  if (start < 0) throw new Error('JSON introuvable dans la réponse du modèle.');
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  const candidates = [end > start ? t.slice(start, end + 1) : '', t.slice(start)].filter(Boolean);
  let lastErr: unknown;
  for (const c of candidates) {
    for (const attempt of [c, repairJson(c), closeTruncated(repairJson(c))]) {
      try {
        return JSON.parse(attempt);
      } catch (err) {
        lastErr = err;
      }
    }
  }
  throw new Error(`JSON illisible : ${(lastErr as Error)?.message ?? 'erreur inconnue'}`);
}

/** Échappe les vrais retours à la ligne / tabulations à l'intérieur des chaînes. */
function escapeControlCharsInStrings(s: string): string {
  let out = '';
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (ch === '\\') { out += ch + (s[i + 1] ?? ''); i++; continue; }
      if (ch === '"') inStr = false;
      else if (ch === '\n') { out += '\\n'; continue; }
      else if (ch === '\r') { out += '\\r'; continue; }
      else if (ch === '\t') { out += '\\t'; continue; }
    } else if (ch === '"') inStr = true;
    out += ch;
  }
  return out;
}

export function repairJson(s: string): string {
  let r = s.replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"');
  r = r.replace(/"([A-Za-z_][\w-]*)="/g, '"$1":"'); // "label="98" → "label":"98" (avant le suivi des chaînes)
  r = r
    .replace(/([{,]\s*)"([A-Za-z_][\w-]*)\s+"(?=[^,:}\]])/g, '$1"$2":"') // "period "/kg" → "period":"/kg"
    .replace(/([{,]\s*)"([A-Za-z_][\w-]*)"\s+(?=["{[\d-]|true|false|null)/g, '$1"$2":'); // "key" "valeur" (deux-points oublié)
  r = escapeControlCharsInStrings(r);
  r = r
    .replace(/"([A-Za-z_][\w-]*)"\s*=\s*/g, '"$1":') // "label" = … → "label":…
    .replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":') // clés sans guillemets
    .replace(/,\s*([}\]])/g, '$1'); // virgules finales
  return r;
}

/** Ferme une réponse tronquée : coupe la dernière valeur incomplète puis ferme les crochets ouverts. */
export function closeTruncated(s: string): string {
  const stack: string[] = [];
  let inStr = false;
  let lastSafe = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') { stack.pop(); lastSafe = i + 1; }
    else if (ch === ',') lastSafe = i;
  }
  if (!stack.length && !inStr) return s;
  // Recalcule la pile jusqu'au dernier point sûr.
  const head = s.slice(0, lastSafe).replace(/,\s*$/, '');
  const st: string[] = [];
  let q = false;
  for (let i = 0; i < head.length; i++) {
    const ch = head[i];
    if (q) { if (ch === '\\') { i++; continue; } if (ch === '"') q = false; continue; }
    if (ch === '"') q = true;
    else if (ch === '{' || ch === '[') st.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') st.pop();
  }
  return head + st.reverse().join('');
}
