/**
 * Fraîcheur des réponses du Chat et de l'ORB (pur, sans E/S, partagé client/serveur).
 *
 * - `currentDateContext` : date, heure et fuseau du moment, injectés par le serveur dans CHAQUE appel modèle.
 * - `needsLiveSearch` : questions qui exigent une source récente (actualité, météo, cours, scores…).
 *   Volontairement plus étroit que la détection de l'agent : une simple question de date/heure n'en fait pas partie
 *   (la date injectée suffit), et on ne déclenche pas la recherche pour « explique-moi l'API Gemini ».
 * - `isTimeSensitivePrompt` : à ne jamais servir depuis le cache sémantique (date/heure ou info récente).
 */

export const DEFAULT_TIME_ZONE = 'Europe/Paris';

/** Fuseau IANA valide, sinon Europe/Paris (une valeur reçue du client n'est jamais utilisée telle quelle). */
export function safeTimeZone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz.trim() || tz.length > 64 || !/^[A-Za-z_+\-/0-9]+$/.test(tz)) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: tz }).format(0);
    return tz;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** Date ISO (aaaa-mm-jj) dans le fuseau donné. */
export function isoDateIn(nowMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs));
}

/** Bloc système ajouté en tête de chaque appel modèle. */
export function currentDateContext(nowMs: number = Date.now(), tz?: unknown): string {
  const timeZone = safeTimeZone(tz);
  const d = new Date(nowMs);
  const day = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone });
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone });
  return (
    `[CONTEXTE TEMPOREL] Nous sommes le ${day} (${isoDateIn(nowMs, timeZone)}), il est ${time}, fuseau ${timeZone}. ` +
    "Utilise cette date pour « aujourd'hui », « demain », les âges et les délais. Ta mémoire d'entraînement est plus ancienne : " +
    "pour une information qui a pu changer (actualité, prix, météo, résultats, versions…), ne réponds pas de mémoire comme si c'était actuel ; " +
    "sans source récente fournie, dis clairement que ta réponse peut ne pas être à jour et n'invente rien."
  );
}

const LIVE_PATTERNS: RegExp[] = [
  /\b(actualit[ée]s?|les infos|derni[èe]res? (?:infos?|nouvelles|news)|breaking|news|quoi de neuf)\b/i,
  /\b(m[ée]t[ée]o|temp[ée]rature (?:à|a|de|ext[ée]rieure)|pr[ée]visions? (?:m[ée]t[ée]o|pour)|va-t-il pleuvoir|il pleut|weather|forecast)\b/i,
  /\b(cours (?:du|de l'|de la|des)|bourse|cac ?40|nasdaq|bitcoin|btc|ethereum|crypto|taux de change|prix (?:du|de l'|de la|des|actuel)|combien co[uû]te (?:aujourd|actuellement|en ce moment)|stock price)\b/i,
  /\b(score|r[ée]sultats? (?:du|de la|des) (?:match|[ée]lection|course)|classement (?:actuel|de la ligue|du championnat))\b/i,
  /\bqui a (?:gagn|remport)/i,
  /\b(trafic|embouteillages?|gr[èe]ve|horaires? (?:d'ouverture|du train|des trains)|est-(?:il|elle) ouvert)\b/i,
  /\b(aujourd'?hui|ce soir|ce matin|en ce moment|actuellement|cette semaine|ce week-?end|right now|today|tonight|latest|currently)\b.*\b(qu(?:oi|e|el|elle|els)|qui|combien|est-ce|y a-t-il|se passe|what|who|how much)\b/i,
  /\b(qu(?:oi|e|el|elle|els)|qui|combien|est-ce|y a-t-il|se passe|what|who|how much)\b.*\b(aujourd'?hui|ce soir|ce matin|en ce moment|actuellement|cette semaine|ce week-?end|right now|today|tonight|latest|currently)\b/i,
];

/** Une pure question de date/heure : la date injectée suffit, aucune recherche web. */
export function isDateTimeQuestion(prompt: string): boolean {
  const p = String(prompt || '').toLowerCase();
  return /\b(quelle (?:est la )?date|quel jour (?:on est|sommes|est-on|nous sommes|c'est)|on est quel jour|quelle heure|what (?:day|date|time) is it|today'?s date|date du jour|date d'aujourd'?hui)\b/.test(p);
}

export function needsLiveSearch(prompt: string): boolean {
  const p = String(prompt || '');
  if (!p.trim() || p.length > 4000) return false;
  if (isDateTimeQuestion(p) && !/\b(m[ée]t[ée]o|actualit|cours|score|prix)\b/i.test(p)) return false;
  return LIVE_PATTERNS.some((re) => re.test(p));
}

/** Ne jamais servir depuis le cache : la bonne réponse dépend du moment. */
export function isTimeSensitivePrompt(prompt: string): boolean {
  const p = String(prompt || '');
  return isDateTimeQuestion(p) || needsLiveSearch(p) || /\b(aujourd'?hui|demain|hier|maintenant|actuel(?:le)?s?|actuellement|r[ée]cent|derni(?:er|ère)s?|cette (?:semaine|année)|ce mois|today|tomorrow|yesterday|now|current|latest)\b/i.test(p);
}

/** Navigateur : fuseau de l'utilisateur (repli Europe/Paris). */
export function clientTimeZone(): string {
  try {
    return safeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}
