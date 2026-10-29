/**
 * Noms de modèles venus des catalogues /models EN DIRECT (via /api/models/live-catalog).
 * Règle : quand le fournisseur publie un nom, c'est lui qu'on affiche ; le libellé codé en dur
 * n'est qu'un repli hors ligne. Pas de réseau ici : on est alimenté par les synchronisations existantes.
 */
const STORAGE_KEY = 'cockpit_live_model_labels_v1';
const labels = new Map<string, string>();

/** Identifiant sans préfixe de routage interne (openrouter/, groq/, agnes/, models/…). */
export function canonicalModelKey(id: string): string {
  return id.trim().toLowerCase().replace(/^(openrouter|groq|agnes|mistral|dashscope|gemini|models)[/:]/, '');
}

/** Nettoie un nom fournisseur (« Groq • x », « OpenAI: GPT-5 Nano ») pour l'affichage. */
export function cleanLiveName(name: string): string {
  return name.replace(/^[A-Za-z0-9 .-]{2,20}\s*[•:]\s*/, '').trim();
}

function loadOnce(): void {
  if (labels.size || typeof localStorage === 'undefined') return;
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as Record<string, string>;
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'string') labels.set(k, v);
  } catch { /* cache illisible : ignoré */ }
}

/** Enregistre les noms d'un catalogue vivant ({ id, name|label }). Un nom égal à l'id n'est pas un nom. */
export function setLiveModelLabels(models: Array<{ id?: unknown; name?: unknown; label?: unknown }>): number {
  let n = 0;
  for (const m of models) {
    const id = typeof m.id === 'string' ? m.id : '';
    const rawName = typeof m.name === 'string' ? m.name : typeof m.label === 'string' ? m.label : '';
    if (!id || !rawName) continue;
    const name = cleanLiveName(rawName);
    if (!name || canonicalModelKey(name) === canonicalModelKey(id)) continue;
    labels.set(canonicalModelKey(id), name);
    n++;
  }
  if (n && typeof localStorage !== 'undefined') {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(labels))); } catch { /* quota */ }
  }
  return n;
}

/** Nom live si connu, sinon le repli fourni. */
export function liveModelLabel(id: string, fallback: string): string {
  loadOnce();
  return labels.get(canonicalModelKey(id)) ?? fallback;
}

export function __resetLiveModelLabelsForTests(): void {
  labels.clear();
}
