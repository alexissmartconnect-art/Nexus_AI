/**
 * Dossier Renseignement — durée automatique du clip (4–6 s) selon la densité de la fiche.
 *
 * Règle volontairement simple et lisible (jamais un faux calcul « IA ») :
 *  - base 4 s ;
 *  - +1 s si 5 accomplissements ou plus (plus d'actes à évoquer) ;
 *  - +1 s si le script dépasse 124 mots (fiche dense — on laisse respirer l'image) ;
 *  - +1 s si 3 entrées juridiques ou plus (plus de matière à l'écran) ;
 *  - plafond 6 s (décision produit : clip court TikTok/Reels).
 */

import type { DossierData } from './types';
import { countWords } from './generate';

export const AUTO_DURATION_MIN = 4;
export const AUTO_DURATION_MAX = 6;

export function computeAutoSeconds(d: DossierData | null | undefined): 4 | 5 | 6 {
  if (!d) return 5;
  let seconds = 4;
  if (Array.isArray(d.accomplishments) && d.accomplishments.length >= 5) seconds += 1;
  if (countWords(d.voiceOff?.script ?? '') > 124) seconds += 1;
  const legalEntries =
    (d.legal?.proven?.length ?? 0) + (d.legal?.ongoing?.length ?? 0) + (d.legal?.unproven?.length ?? 0);
  if (legalEntries >= 3) seconds += 1;
  return Math.min(AUTO_DURATION_MAX, Math.max(AUTO_DURATION_MIN, seconds)) as 4 | 5 | 6;
}
