import type { RequestHandler } from 'express';
import fs from 'fs';
import path from 'path';

/** Only these two fixed paths are public; never expose arbitrary dotfiles. */
export function androidDownloads(root: string): RequestHandler {
  const files: Record<string, { file: string; type: string }> = {
    '/.well-known/assetlinks.json': { file: '.well-known/assetlinks.json', type: 'application/json' },
    '/downloads/Nexus-Android.apk': { file: 'downloads/Nexus-Android.apk', type: 'application/vnd.android.package-archive' },
  };
  return (req, res, next) => {
    const asset = files[req.path];
    if (!asset || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    const file = path.join(root, asset.file);
    if (!fs.existsSync(file)) return res.status(404).type('text/plain').send('Fichier Android indisponible');
    res.setHeader('Cache-Control', 'no-cache');
    res.type(asset.type);
    return res.sendFile(file, { dotfiles: 'allow' }, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  };
}
