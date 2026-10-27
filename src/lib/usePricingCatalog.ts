import { useEffect, useState } from 'react';
import fallbackJson from '../data/pricing-fallback.json';
import { isPricingCatalog, type PricingCatalog } from './pricingCatalog';
import { applyPricingCatalogToModels } from './pricing';

/** Catalogue embarqué dans l'application : sert tant que le serveur n'a pas répondu (ou hors ligne). */
export const BUNDLED_CATALOG = fallbackJson as unknown as PricingCatalog;

export type CatalogOrigin = 'server' | 'bundled';

let shared: { catalog: PricingCatalog; origin: CatalogOrigin } = { catalog: BUNDLED_CATALOG, origin: 'bundled' };
const listeners = new Set<() => void>();

/** Charge le catalogue courant du serveur, l'applique aux tarifs des modèles et au taux de change, puis prévient les écrans. */
export async function loadPricingCatalog(): Promise<void> {
  try {
    const res = await fetch('/api/pricing/catalog', { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    const data = await res.json();
    if (!isPricingCatalog(data?.catalog)) return;
    shared = { catalog: data.catalog, origin: 'server' };
    applyPricingCatalogToModels(data.catalog);
    listeners.forEach((l) => l());
  } catch {
    /* hors ligne ou non connecté : on garde le catalogue embarqué */
  }
}

export function usePricingCatalog(enabled = true): { catalog: PricingCatalog; origin: CatalogOrigin } {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    if (enabled) void loadPricingCatalog();
    return () => {
      listeners.delete(l);
    };
  }, [enabled]);
  return shared;
}
