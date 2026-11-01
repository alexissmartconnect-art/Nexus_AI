import React from 'react';
import type { SiteFeatures } from './localProLotB';
import { INPUT } from './webStudioUi';
import { EFFECT_INFO, type SiteEffects } from './localProLotC';

type FxBool = 'gsap' | 'lenis' | 'lottie' | 'three' | 'parallax' | 'horizontal' | 'cursor' | 'textReveal' | 'aurora' | 'grain';
const FX_TOGGLES: FxBool[] = ['gsap', 'lenis', 'parallax', 'horizontal', 'textReveal', 'aurora', 'grain', 'cursor', 'lottie', 'three'];
const FX_URLS: { key: 'splineUrl' | 'riveUrl' | 'modelUrl' | 'panoramaUrl'; placeholder: string }[] = [
  { key: 'splineUrl', placeholder: 'https://my.spline.design/…' },
  { key: 'riveUrl', placeholder: 'https://…/animation.riv' },
  { key: 'modelUrl', placeholder: 'https://…/produit.glb' },
  { key: 'panoramaUrl', placeholder: 'https://…/panorama-360.jpg' },
];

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
  const fx: SiteEffects = value.effects ?? {};
  const setFx = (patch: Partial<SiteEffects>) => set({ effects: { ...fx, ...patch } });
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
      <details className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-amber-200">Effets avancés <span className="font-normal text-zinc-500">(désactivés par défaut, chargés à l’écran, coupés si « réduire les animations »)</span></summary>
        <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {FX_TOGGLES.map((k) => (
            <label key={k} className="flex cursor-pointer items-start gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200">
              <input type="checkbox" className="mt-0.5" checked={!!fx[k]} onChange={(e) => setFx({ [k]: e.target.checked })} />
              <span>{EFFECT_INFO[k].label}<span className="block text-[11px] text-amber-300/80">{EFFECT_INFO[k].weight}</span></span>
            </label>
          ))}
        </div>
        {FX_URLS.map((u) => (
          <label key={u.key} className="mt-2 block text-xs text-zinc-300">{EFFECT_INFO[u.key].label} <span className="text-amber-300/80">({EFFECT_INFO[u.key].weight})</span>
            <input type="url" value={fx[u.key] ?? ''} onChange={(e) => setFx({ [u.key]: e.target.value })} placeholder={u.placeholder} className={`${INPUT} mt-1`} />
          </label>
        ))}
        <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-zinc-200">
          <input type="checkbox" className="mt-0.5" checked={!!fx.astroExport} onChange={(e) => setFx({ astroExport: e.target.checked })} />
          <span>Ajouter une version Astro au zip <span className="block text-[11px] text-zinc-500">Dossier astro/ (layout + pages), pas de variante Tailwind</span></span>
        </label>
      </details>
    </fieldset>
  );
};
