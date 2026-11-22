import type { SupportKind } from './types';

/** Instructions neutres : elles s'appliquent à un produit, un être vivant ou un véhicule
 * sans inventer de mains, de roues ou de composants qui ne sont pas dans le sujet. */
interface EffectProfile { geometryFr: string; geometryEn: string; fanAction: string; fanLabel: string; fanDescription: string }
export const EFFECT_PROFILES: Record<string, EffectProfile> = {
  knocking_screen: {
    geometryFr: 'Partie avant identifiable du sujet et zone de contact, sans inventer de membres.',
    geometryEn: 'identify the subject’s nearest existing feature and its contact point, without inventing limbs or extra parts',
    fanAction: 'the nearest existing feature of the subject makes a few rhythmic taps against an implied invisible plane; show the contact using a small local highlight, no visible screen or device',
    fanLabel: 'Toc-toc sur plan invisible',
    fanDescription: 'Le sujet semble taper sur un plan invisible, sans vitre ou cadre dessiné.',
  },
  glass_shatter: {
    geometryFr: 'Point d’impact frontal et quelques éclats distincts, sans dupliquer le sujet.',
    geometryEn: 'a single frontal impact point and a few distinct fragments, keeping the original subject intact and unduplicated',
    fanAction: 'a frontal impact releases a small number of luminous fragments from an implied transparent plane, with the intact subject centered behind them; no visible screen or bezel',
    fanLabel: 'Impact et éclats',
    fanDescription: 'Un impact et des éclats restent dans la zone d’affichage de l’hélice.',
  },
  charging_run: {
    geometryFr: 'Silhouette entière et éléments avant propres au sujet, mis en perspective.',
    geometryEn: 'the complete recognizable subject and its existing front features with coherent foreshortening',
    fanAction: 'the subject approaches the viewer from the dark with perspective and restrained motion trails, keeping the whole subject inside the display area',
    fanLabel: 'Approche frontale',
    fanDescription: 'Le sujet s’approche du spectateur sans quitter la zone de l’hélice.',
  },
  screen_escape: {
    geometryFr: 'Silhouette complète et éléments avant du sujet, en profondeur ; aucun cadre matériel ajouté.',
    geometryEn: 'the complete silhouette and its existing front features, layered in depth without adding a physical frame',
    fanAction: 'the subject seems to emerge from darkness toward the viewer through perspective alone; no physical screen, border, bezel or rectangular frame',
    fanLabel: 'Émergence du noir',
    fanDescription: 'Le sujet semble émerger du noir par perspective, sans cadre de téléphone.',
  },
  touch_poke: {
    geometryFr: 'Un point de contact sur une partie existante du sujet et une onde autour.',
    geometryEn: 'a contact point on an existing part of the subject surrounded by a subtle localized ripple',
    fanAction: 'an existing front detail gently touches an implied plane and creates a small localized luminous ripple, with no visible screen or device',
    fanLabel: 'Contact lumineux',
    fanDescription: 'Une onde lumineuse apparaît au point de contact, sans écran représenté.',
  },
  extreme_burst: {
    geometryFr: 'Composants propres au sujet, distincts et espacés, sans pièces inventées ou doublonnées.',
    geometryEn: 'only the subject’s actual components, separated and evenly spaced, no invented or duplicate pieces',
    fanAction: 'an ordered exploded view of the subject with its distinct actual components separated in depth; all pieces remain visible inside the display area',
    fanLabel: 'Vue éclatée',
    fanDescription: 'Les pièces réelles du sujet se séparent en restant lisibles sur l’hélice.',
  },
  orbit_levitate: {
    geometryFr: 'Sujet complet, proportions conservées et contours reconnaissables pendant la rotation.',
    geometryEn: 'the complete subject with its original proportions and recognizable silhouette throughout the turn',
    fanAction: 'the complete subject rotates smoothly in place on an invisible axis, with no stand or ground, remaining centered and fully visible',
    fanLabel: 'Rotation en lévitation',
    fanDescription: 'Le sujet entier tourne au centre, sans socle ni fond.',
  },
  telescopic_zoom: {
    geometryFr: 'Sujet entier et détails réels du premier plan, proportions cohérentes.',
    geometryEn: 'the complete subject with its actual foreground details and consistent proportions',
    fanAction: 'a restrained frontal push-in creates depth while keeping the complete subject inside the display area',
    fanLabel: 'Zoom en profondeur',
    fanDescription: 'Un zoom donne de la profondeur sans couper le sujet.',
  },
};

export function effectProfile(effectId: string): EffectProfile {
  return EFFECT_PROFILES[effectId] ?? EFFECT_PROFILES.knocking_screen;
}
export function automaticGeometry(effectId: string, support: SupportKind): { fr: string; en: string } {
  const p = effectProfile(effectId);
  return {
    fr: `${p.geometryFr} ${support === 'fan' ? 'Composition centrée dans la zone utile LED.' : 'Composition adaptée au format vertical du téléphone.'}`,
    en: `${p.geometryEn}; ${support === 'fan' ? 'center the composition within the LED display area' : 'compose for the vertical phone screen'}`,
  };
}
