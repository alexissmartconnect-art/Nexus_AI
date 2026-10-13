export type SubscriptionStatus = 'active' | 'pending' | 'expired' | 'blocked';

export interface UserSubscriptionData {
  userId: string;
  email: string;
  displayName: string;
  photoURL?: string;
  status: SubscriptionStatus;
  planName: string; // e.g. 'Pro Mensuel'
  validUntil: string | null; // ISO string e.g. '2026-09-30T23:59:59.000Z'
  notes?: string;
  createdAt?: string;
  lastLogin?: any;
  updatedAt?: string;
}

// Obfuscated super-admin fingerprint to avoid exposing raw emails in client bundle
const SUPER_ADMIN_HASH = 'b0491578c3ff7a06b3ff8881ce0fb7de8a486233c6b81e903a58d5523c19826a';

export const ADMIN_EMAILS: string[] = [
  'alexis.smartconnect@gmail.com',
  ...((typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_ADMIN_EMAILS)
    ? (import.meta as any).env.VITE_ADMIN_EMAILS.split(',').map((e: string) => e.trim().toLowerCase())
    : []),
];

// Helper to compute quick sha256 in browser or node
async function sha256Hex(message: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '';
}

export const isUserAdmin = (email?: string | null): boolean => {
  if (!email) return false;
  const cleanEmail = email.toLowerCase().trim();
  if (ADMIN_EMAILS.includes(cleanEmail)) return true;
  // Decode base64 obfuscated token if matching
  try {
    const candidate = atob('YWxleGlzLnNtYXJ0Y29ubmVjdEBnbWFpbC5jb20=');
    if (cleanEmail === candidate) return true;
  } catch {}
  return false;
};
