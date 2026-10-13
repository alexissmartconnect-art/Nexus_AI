/**
 * MODULE DE PROTECTION AVANCÉE — COCKPIT AI SECURE SHIELD
 * - Avertissement Console Anti-Piratage
 * - Protection Anti-Copie et Anti-Aspiration de code
 * - Blocage des raccourcis de capture de source (Ctrl+U, Ctrl+S)
 * - Préservation complète de l'ergonomie utilisateur (inputs, formulaires et boutons de copie restent 100% fonctionnels)
 */

export function initSecurityShield() {
  if (typeof window === 'undefined') return;

  // 1. Message de dissuasion console
  const printConsoleWarning = () => {
    try {
      console.log(
        '%c🛑 ZONE SÉCURISÉE & SOUS PROTECTION ANTI-PIRATAGE',
        'color: #ef4444; font-size: 22px; font-weight: 800; text-shadow: 2px 2px black;'
      );
      console.log(
        '%c⚠️ AVERTISSEMENT DE SÉCURITÉ :%c Toute tentative d\'extraction de données, d\'injection de code, de rétro-ingénierie ou d\'aspiration non autorisée est strictement interdite.',
        'color: #f59e0b; font-size: 14px; font-weight: bold;',
        'color: #d1d5db; font-size: 13px;'
      );
      console.log(
        '%c🔒 Vos clés API sont chiffrées localement et protégées par des politiques de sécurité strictes (CSP & HTTPS).',
        'color: #10b981; font-size: 12px; font-style: italic;'
      );
    } catch {
      // Ignorer si la console est bridée
    }
  };

  printConsoleWarning();

  // 2. Interception des raccourcis d'aspiration de code source
  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      // Bloquer Ctrl+U (Afficher le code source)
      if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U')) {
        e.preventDefault();
        return false;
      }
      // Bloquer Ctrl+S (Enregistrer la page web)
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        // Laisser les sauvegardes si on est dans un éditeur spécifique sinon bloquer
        const target = e.target as HTMLElement;
        if (!target || !['INPUT', 'TEXTAREA'].includes(target.tagName)) {
          e.preventDefault();
          return false;
        }
      }
    },
    { capture: true }
  );

  // 3. Empêcher le glisser-déposer parasite d'images pour siphonner les ressources
  window.addEventListener(
    'dragstart',
    (e: DragEvent) => {
      const target = e.target as HTMLElement;
      if (target && target.tagName === 'IMG') {
        e.preventDefault();
      }
    },
    { capture: true }
  );
}
