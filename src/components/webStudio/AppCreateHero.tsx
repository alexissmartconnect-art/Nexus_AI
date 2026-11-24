import React from 'react';
import { Loader2, Rocket } from 'lucide-react';
import { LIBRARIES } from '../../lib/appBuilder/registry';
import { BTN_PRIMARY, BTN_SECONDARY, INPUT } from './webStudioUi';
import { WebStudioErrorAlert } from './WebStudioErrorAlert';

const IDEAS = [
  'Site vitrine premium avec animations fluides style MotionSites',
  'Suivi de mes dépenses du mois avec un graphique par catégorie',
  'Liste de tâches avec priorités, filtres et sauvegarde sur l’appareil',
  'Calculateur de devis pour un artisan, avec export du récapitulatif',
  'Planning de réservations de salle sur la semaine',
];

/** Écran « Créer une appli » : une description en français suffit. */
export const AppCreateHero: React.FC<{ value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean; error: string }> = ({ value, onChange, onSubmit, busy, error }) => {
  const included = LIBRARIES.filter((l) => l.allowedInApps && l.id !== 'react-dom').map((l) => l.label);
  return (
    <div className="flex h-full w-full items-start justify-center overflow-y-auto px-4 py-10 sm:py-16">
      <div className="w-full max-w-2xl space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Quelle appli veux-tu créer ?</h1>
          <p className="text-sm text-zinc-400">Décris-la en français. Je fais le plan, j’écris le code, je lance l’aperçu et je corrige seul les erreurs (3 essais maximum).</p>
        </div>
        <div className="space-y-3 rounded-2xl border border-white/10 bg-[#12131e] p-4 shadow-xl">
          <label htmlFor="app-create-input" className="text-xs font-semibold text-zinc-300">Ton appli</label>
          <textarea
            id="app-create-input"
            rows={4}
            value={value}
            disabled={busy}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (value.trim()) onSubmit(); } }}
            placeholder="Ex. : une appli pour suivre mes séances de sport, avec un graphique de progression"
            className={`${INPUT} resize-none`}
          />
          <WebStudioErrorAlert error={error} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-zinc-500">Modèles gratuits d’abord, avec tes clés du Coffre API.</p>
            <button type="button" onClick={onSubmit} disabled={busy || !value.trim()} className={BTN_PRIMARY}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />} Créer l’appli
            </button>
          </div>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {IDEAS.map((idea) => (
            <button key={idea} type="button" disabled={busy} onClick={() => onChange(idea)} className={BTN_SECONDARY}>{idea}</button>
          ))}
        </div>
        <p className="text-center text-[11px] text-zinc-500">Inclus d’office : TypeScript, Tailwind, {included.join(', ')}, animations fluides style MotionSites et finition webmaster pro. Export ZIP prêt pour Vite.</p>
      </div>
    </div>
  );
};
