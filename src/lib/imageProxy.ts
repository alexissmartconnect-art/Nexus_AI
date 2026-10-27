/**
 * Le proxy d'images exige une URL signée par le serveur (balise <img> sans en-tête d'identité).
 * Les URL fournies par le serveur (proxyUrl) sont déjà signées ; pour une URL distante brute,
 * on demande une signature (fetch same-origin : le jeton Firebase est ajouté automatiquement).
 */
export async function fetchSignedProxyUrl(url: string): Promise<string | null> {
  if (!url || url.startsWith('data:')) return null;
  try {
    const res = await fetch('/api/media/image-proxy/sign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; proxyUrl?: unknown };
    return data.ok && typeof data.proxyUrl === 'string' && data.proxyUrl.startsWith('/api/media/image-proxy?') ? data.proxyUrl : null;
  } catch {
    return null;
  }
}
