import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

/**
 * ErrorAlert — composant d'erreur Web Studio (skills premium-web-designer + ui-ux-pro-max) :
 * - Hiérarchie visuelle claire (icône + message + suggestion d'action)
 * - Pas de flash rouge agressif : fond subtil, bordure fine 1px solid rgba(239,68,68,0.25)
 * - Transition douce cubic-bezier(0.16, 1, 0.3, 1) sur apparition
 * - Suggestion d'action utilisateur quand pertinent (retry/export/voir code)
 */
export function WebStudioErrorAlert({ error, onRetry }: { error: string; onRetry?: () => void }) {
  if (!error) return null;

  // Extraire suggestion d'action basique sur motifs connus
  const action = useActionSuggestion(error);

  return (
    <div role="alert" className="animate-[fadeIn_0.25s_cubic-bezier(0.16,1,0.3,1)_forwards] rounded-xl border border-red-500/25 bg-red-500/[0.07] px-4 py-3 text-xs text-red-100/90">
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
        <span className="leading-snug">{error}</span>
      </div>

      {action && (
        <div className="mt-2 flex items-center gap-2">
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-100 transition-colors hover:bg-red-500/25 active:bg-red-500/30"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" /> {action}
            </button>
          ) : (
            <span className="text-[11px] text-zinc-400">{action}</span>
          )}
        </div>
      )}

      <style>{`@keyframes fadeIn{from{opacity:0;transform:translateY(-2px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

/** Suggestion d'action utilisateur selon le type d'erreur (guidage UX ui-ux-pro-max) */
function useActionSuggestion(error: string): string | null {
  const msg = error.toLowerCase();

  if (/quota|stockage.*plein|espace/i.test(msg)) return 'Exporte ton projet en ZIP, puis vide les sauvegardes.';
  if (/annulé|abandonné/i.test(msg)) return null; // Pas de retry suggéré pour annulation volontaire
  if (/échoué[e]?|impossible/i.test(msg) && /génération|création|modif/i.test(msg)) return 'Essaie encore avec une description plus précise.';
  if (/timeout|délai.*dépassé/i.test(msg)) return 'Réessaie — le modèle peut mettre du temps sur un gros projet.';
  if (/clé|apikey?|provider.*indisponible/i.test(msg)) return 'Vérifie tes clés dans le Coffre API ou choisis un autre modèle.';

  return null; // Erreur générique : on affiche juste le message sans suggestion forcée
}
