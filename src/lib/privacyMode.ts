/**
 * LAPTEK - Mode Démonstration & Privacy Cloak
 * Permet de masquer instantanément les informations sensibles (clés d'API,
 * numéros de téléphone clients, adresses email, soldes budgétaires)
 * lors d'un partage d'écran, d'une visio ou d'une démonstration client.
 */

const PRIVACY_STORAGE_KEY = 'cockpit_privacy_cloak_enabled';

export function isPrivacyModeActive(): boolean {
  try {
    return localStorage.getItem(PRIVACY_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPrivacyModeActive(active: boolean): void {
  try {
    localStorage.setItem(PRIVACY_STORAGE_KEY, active ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent('cockpit_privacy_mode_changed', { detail: { active } }));
  } catch (e) {
    console.error('Erreur setPrivacyModeActive:', e);
  }
}

export function togglePrivacyMode(): boolean {
  const next = !isPrivacyModeActive();
  setPrivacyModeActive(next);
  return next;
}

/**
 * Masque un numéro de téléphone si le mode privacy est actif
 * ex: "06 12 34 56 78" -> "06 •• •• •• 78"
 */
export function maskPhone(phone: string, force = false): string {
  if (!force && !isPrivacyModeActive()) return phone;
  if (!phone || phone.length < 4) return '•• •• ••';
  const clean = phone.replace(/\s+/g, '');
  const start = clean.slice(0, 2);
  const end = clean.slice(-2);
  return `${start} •• •• •• ${end}`;
}

/**
 * Masque une adresse email
 * ex: "client.dupont@orange.fr" -> "c•••••@orange.fr"
 */
export function maskEmail(email: string, force = false): string {
  if (!force && !isPrivacyModeActive()) return email;
  if (!email || !email.includes('@')) return '••••@••••.••';
  const [user, domain] = email.split('@');
  const maskedUser = user.length > 2 ? `${user[0]}••••${user[user.length - 1]}` : '••';
  return `${maskedUser}@${domain}`;
}

/**
 * Masque un montant financier
 * ex: "124.50 €" -> "••• €"
 */
export function maskCurrency(amount: string | number, force = false): string {
  if (!force && !isPrivacyModeActive()) {
    return typeof amount === 'number' ? `${amount.toFixed(2)} €` : `${amount}`;
  }
  return '•••,•• €';
}
