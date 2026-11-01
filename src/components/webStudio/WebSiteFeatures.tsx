import React from 'react';
import type { SiteFeatures } from './localProLotB';
import { INPUT } from './webStudioUi';

type BoolKey = 'whatsapp' | 'multilingual' | 'pwa' | 'quote' | 'blog' | 'serviceFilters';
const TOGGLES: { key: BoolKey; label: string; hint: string }[] = [
  { key: 'whatsapp', label: 'Bouton WhatsApp + appel', hint: 'Boutons flottants, numéro du site' },
  { key: 'quote', label: 'Simulateur de devis', hint: 'Calcul à partir des prix des services' },
  { key: 'serviceFilters', label: 'Filtres de services', hint: 'Prix annoncé / sur devis' },
  { key: 'blog', label: 'Blog (3 articles + RSS)', hint: 'Rédigés dans le même appel' },
  { key: 'multilingual', label: 'Version anglaise (/en/)', hint: '1 appel IA en plus, gratuit d’abord' },
  { key: 'pwa', label: 'Mode hors-ligne', hint: 'Pages en cache (service worker)' },
];

/** Fonctions métier du site généré (lot B). Toutes désactivées par défaut. */
export const WebSiteFeatures: React.FC<{ value: SiteFeatures; onChange: (v: SiteFeatures) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const set = (patch: Partial<SiteFeatures>) => onChange({ ...value, ...patch });
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-1.5 text-xs font-semibold text-zinc-300">Fonctions du site <span className="font-normal text-zinc-500">(sites d’entreprise locale)</span></legend>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {TOGGLES.map((t) => (
          <label key={t.key} className="flex cursor-pointer items-start gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200">
            <input type="checkbox" className="mt-0.5" checked={!!value[t.key]} onChange={(e) => set({ [t.key]: e.target.checked })} />
            <span>{t.label}<span className="block text-[11px] text-zinc-500">{t.hint}</span></span>
          </label>
        ))}
      </div>
      <label className="block text-xs text-zinc-300">Lien de prise de rendez-vous <span className="text-zinc-500">(Cal.com ou Calendly, facultatif)</span>
        <input type="url" value={value.bookingUrl ?? ''} onChange={(e) => set({ bookingUrl: e.target.value })} placeholder="https://cal.com/mon-entreprise" className={`${INPUT} mt-1`} />
      </label>
      <label className="block text-xs text-zinc-300">Statistiques sans cookies <span className="text-zinc-500">(balise Umami, GoatCounter ou Plausible, facultatif)</span>
        <textarea rows={2} value={value.analyticsSnippet ?? ''} onChange={(e) => set({ analyticsSnippet: e.target.value })} placeholder='<script defer src="https://cloud.umami.is/script.js" data-website-id="…"></script>' className={`${INPUT} mt-1 resize-none font-mono`} />
      </label>
    </fieldset>
  );
};
