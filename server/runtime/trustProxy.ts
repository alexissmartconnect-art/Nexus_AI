import { isIP } from 'node:net';
/** Keep legacy one-hop proxy deployments working; allow direct/local deployments to opt out. */
export function trustProxySetting(raw: string | undefined): false | number | string[] {
  if (raw === undefined || !raw.trim()) return 1;
  const value = raw.trim().toLowerCase();
  if (value === 'false' || value === '0') return false;
  if (/^\d+$/.test(value) && Number(value) <= 10) return Number(value);
  // Never accept `true`: it would trust arbitrary client-supplied forwarding chains.
  const subnets = raw.split(',').map(s => s.trim());
  if (subnets.every(s => {
    if (/^(loopback|linklocal|uniquelocal)$/.test(s)) return true;
    const parts = s.split('/');
    const family = isIP(parts[0]);
    return family !== 0 && (parts.length === 1 || (parts.length === 2 && /^\d+$/.test(parts[1]) && Number(parts[1]) <= (family === 4 ? 32 : 128)));
  })) return subnets;
  throw new Error('TRUST_PROXY invalide : utiliser false, 0–10, ou des IP/sous-réseaux de proxy séparés par des virgules.');
}
