/**
 * Catalogue de tarifs dynamique (abonnements IA, modèles, taux de change).
 *  - GET  /api/pricing/catalog : catalogue courant (lecture ouverte à tout compte connecté ; l'actualisation due part en arrière-plan) ;
 *  - POST /api/pricing/refresh : actualisation forcée, réservée à l'administrateur du serveur.
 * Les deux routes sont derrière la barrière /api/* et le limiteur de débit globaux (server.ts). Aucune donnée utilisateur.
 */
import type { Request, Response, Router } from 'express';
import express from 'express';
import type { PricingStore } from '../pricing/store';

export function createPricingRouter(store: PricingStore, isAdmin: (req: Request) => boolean): Router {
  const router = express.Router();

  router.get('/catalog', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ catalog: store.getAndRefreshIfDue(), refreshing: store.isRefreshing() });
  });

  router.post('/refresh', async (req: Request, res: Response) => {
    if (!isAdmin(req)) {
      res.status(403).json({ error: 'Actualisation des tarifs réservée à l’administrateur.' });
      return;
    }
    const catalog = await store.refreshNow();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ catalog, refreshing: false });
  });

  return router;
}
