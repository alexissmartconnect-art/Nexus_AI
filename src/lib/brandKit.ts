export interface BrandKit {
  brandName: string;
  logoUrl?: string;
  primaryColor: string; // hex, e.g. '#0052FF'
  secondaryColor: string; // hex, e.g. '#1e293b'
  accentColor: string; // hex, e.g. '#F59E0B'
  fontFamily: string;
}

export const DEFAULT_BRAND_KIT: BrandKit = {
  brandName: 'GenSpark Enterprise',
  primaryColor: '#7c3aed',
  secondaryColor: '#06b6d4',
  accentColor: '#f59e0b',
  fontFamily: 'Plus Jakarta Sans',
};

const BRAND_KIT_STORAGE_KEY = 'cockpit_brand_kit_v1';

export function getStoredBrandKit(): BrandKit {
  try {
    const raw = localStorage.getItem(BRAND_KIT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_BRAND_KIT, ...parsed };
    }
  } catch {}
  return DEFAULT_BRAND_KIT;
}

export function saveStoredBrandKit(kit: BrandKit): void {
  try {
    localStorage.setItem(BRAND_KIT_STORAGE_KEY, JSON.stringify(kit));
  } catch {}
  // Synchronisation des préférences du compte (Local + Coffre Serveur + Firestore)
  try {
    window.dispatchEvent(new CustomEvent('cockpit_account_settings_changed', { detail: { brandKit: kit } }));
  } catch {}
}

// Convert Hex color to RGB tuple [R, G, B] for jsPDF
export function hexToRgb(hex: string): [number, number, number] {
  let clean = hex.replace('#', '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const num = parseInt(clean, 16);
  if (isNaN(num)) return [124, 58, 237];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}
