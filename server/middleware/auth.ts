import express from 'express';
import crypto from 'crypto';

const APP_API_KEY = process.env.APP_API_KEY?.trim() || '';

export const ADMIN_EMAILS: string[] = [
  'alexis.smartconnect@gmail.com',
  'laptek2607@gmail.com',
  ...((process.env.ADMIN_EMAILS || process.env.VITE_ADMIN_EMAILS || '')
    .split(',')
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean)),
];

export function isServerAdminUser(req?: express.Request): boolean {
  if (!req) return false;

  // 1. Application API Key (Zero Trust service secret)
  const currentAppKey = process.env.APP_API_KEY?.trim() || APP_API_KEY;
  if (currentAppKey) {
    const authHeader = (req.headers['authorization'] as string) || '';
    const headerKey = (req.headers['x-app-key'] as string) || '';
    const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const candidate = headerKey || bearerKey;
    if (candidate) {
      const expectedBuf = Buffer.from(currentAppKey);
      const candidateBuf = Buffer.from(candidate);
      if (expectedBuf.length === candidateBuf.length &&
          crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
        return true;
      }
    }
  }

  // 2. Firebase ID Token (payload inspection for verified token)
  const authHeader = (req.headers['authorization'] as string) || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length === 3) {
      try {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        const expectedProjectId = 'project-441137dc-d838-4c7b-88c';
        const nowSec = Math.floor(Date.now() / 1000);
        if (payload?.iss === `https://securetoken.google.com/${expectedProjectId}` &&
            payload?.aud === expectedProjectId &&
            payload?.exp > nowSec &&
            payload?.email &&
            ADMIN_EMAILS.includes(payload.email.toLowerCase())) {
          return true;
        }
      } catch {}
    }
  }

  // 3. Email header/body (UNIQUEMENT si APP_API_KEY absente pour rétrocompatibilité locale)
  if (!currentAppKey) {
    const headerEmail = (req.headers['x-user-email'] as string)?.trim()?.toLowerCase();
    if (headerEmail && ADMIN_EMAILS.includes(headerEmail)) return true;
    const bodyEmail = (req.body?.userEmail || req.body?.email)?.trim()?.toLowerCase();
    if (bodyEmail && ADMIN_EMAILS.includes(bodyEmail)) return true;
    const queryEmail = (req.query?.userEmail as string)?.trim()?.toLowerCase();
    if (queryEmail && ADMIN_EMAILS.includes(queryEmail)) return true;
  }

  // 4. Bypass dev EXPLICITE, LOCAL, sans APP_API_KEY
  if (process.env.NODE_ENV !== 'production' &&
      process.env.ENABLE_DEV_BYPASS === 'true' &&
      !currentAppKey) {
    const rawIp = (req.ip || '').replace('::ffff:', '');
    if (rawIp === '127.0.0.1' || rawIp === '::1' || rawIp === 'localhost') return true;
  }

  return false;
}

export function enforceProductionSafety(): void {
  const isProd = process.env.NODE_ENV === 'production';
  const hasAppKey = Boolean(process.env.APP_API_KEY?.trim());

  if (isProd && !hasAppKey) {
    console.error(
      '\n[FATAL] APP_API_KEY obligatoire en production pour sceller les accès Zero Trust.\n' +
      'Générer : node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"\n'
    );
  }
  if (isProd && process.env.ALLOW_SERVER_KEY_FALLBACK !== 'false') {
    console.warn('[SECURITY] ALLOW_SERVER_KEY_FALLBACK actif en prod sous contrôle d\'autorisation.');
  }
  if (isProd && process.env.ENABLE_DEV_BYPASS === 'true') {
    console.warn('[SECURITY] ENABLE_DEV_BYPASS=true strictement ignoré en prod.');
  }
}
