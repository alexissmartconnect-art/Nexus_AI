/**
 * Formatage lisible d’une latence mesurée en millisecondes.
 * Évite l’affichage brut « 112296ms » dans la barre de métadonnées du chat :
 * 850 → « 850 ms », 12 345 → « 12,3 s », 112 296 → « 1 min 52 s ».
 */
export function formatLatencyMs(ms: number | undefined | null): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
  const rounded = Math.round(ms);
  if (rounded < 1000) return `${rounded} ms`;
  const totalSeconds = rounded / 1000;
  if (totalSeconds < 60) {
    const label = totalSeconds.toFixed(1).replace('.', ',').replace(/,0$/, '');
    return `${label} s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  if (seconds === 60) return `${minutes + 1} min`;
  return seconds > 0 ? `${minutes} min ${seconds} s` : `${minutes} min`;
}
