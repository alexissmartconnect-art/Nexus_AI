/**
 * Boîte à skills du compte : stockage côté serveur, PAR UID, dans le coffre chiffré du compte
 * (même fichier, même chiffrement AES-GCM par uid, même isolation que les clés et réglages).
 *
 * - Identité : uniquement un Firebase ID token vérifié (voir `resolveAuthenticatedUid`).
 * - Chaque skill passe par `sanitizeSkill` : tailles bornées, cible valide, secrets masqués (jamais enregistrés).
 * - Une opération touche un seul skill (upsert / suppression) : deux appareils n'écrasent pas la liste l'un de l'autre.
 */
import type { Express, Request, Response } from 'express';
import { getAccountState, resolveAuthenticatedUid, saveAccountState, sendVaultError } from './store.ts';
import { MAX_SKILLS, sanitizeSkill, sanitizeSkillList, type SkillBoxItem } from '../../src/lib/skillBoxCore';

export function listAccountSkills(uid: string): SkillBoxItem[] {
  return sanitizeSkillList(getAccountState(uid).skills ?? []).skills;
}

export type SkillWriteResult = { ok: true; skill: SkillBoxItem; masked: number } | { ok: false; status: number; error: string };

/** Crée ou met à jour un skill ; le plus récent (`updatedAt`) gagne. */
export function upsertAccountSkill(uid: string, raw: unknown, now: number = Date.now()): SkillWriteResult {
  const clean = sanitizeSkill(raw, now);
  if (!clean) return { ok: false, status: 400, error: 'Skill invalide : un nom et une consigne sont nécessaires.' };
  const current = listAccountSkills(uid);
  const prev = current.find((s) => s.id === clean.skill.id);
  if (!prev && current.length >= MAX_SKILLS) return { ok: false, status: 409, error: `Boîte pleine : ${MAX_SKILLS} skills au maximum.` };
  if (prev && prev.updatedAt > clean.skill.updatedAt) return { ok: true, skill: prev, masked: 0 };
  saveAccountState(uid, { skills: [clean.skill, ...current.filter((s) => s.id !== clean.skill.id)] });
  return { ok: true, skill: clean.skill, masked: clean.masked };
}

export function deleteAccountSkill(uid: string, id: string): boolean {
  const current = listAccountSkills(uid);
  if (!current.some((s) => s.id === id)) return false;
  saveAccountState(uid, { skills: current.filter((s) => s.id !== id) });
  return true;
}

export function registerSkillRoutes(app: Express): void {
  const authed = async (req: Request, res: Response): Promise<string | null> => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
    return uid;
  };
  const guard = async (res: Response, run: () => void) => {
    try { run(); } catch (err) { sendVaultError(res, err); }
  };

  app.get('/api/skills', async (req: Request, res: Response) => {
    const uid = await authed(req, res);
    if (!uid) return;
    await guard(res, () => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, skills: listAccountSkills(uid) });
    });
  });

  app.put('/api/skills/:id', async (req: Request, res: Response) => {
    const uid = await authed(req, res);
    if (!uid) return;
    await guard(res, () => {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const out = upsertAccountSkill(uid, { ...(body.skill && typeof body.skill === 'object' ? body.skill : body), id: req.params.id });
      res.setHeader('Cache-Control', 'no-store');
      if ('error' in out) { res.status(out.status).json({ ok: false, error: out.error }); return; }
      res.json({ ok: true, skill: out.skill, masked: out.masked });
    });
  });

  app.delete('/api/skills/:id', async (req: Request, res: Response) => {
    const uid = await authed(req, res);
    if (!uid) return;
    await guard(res, () => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, deleted: deleteAccountSkill(uid, String(req.params.id)) });
    });
  });
}
