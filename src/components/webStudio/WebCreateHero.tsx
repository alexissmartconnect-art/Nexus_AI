import React from 'react';
import { ChevronDown, FileText, Globe, Image as ImageIcon, Loader2, Paperclip, Sparkles, X } from 'lucide-react';
import { detectIntent } from '../../lib/webStudioFree';
import { TEMPLATE_PRESETS } from './webTemplatesData';
import { IMMERSIVE_3D_TEMPLATES } from './immersive3d';
import { TINY_TRAILS_TEMPLATE } from './tinyTrailsTemplate';
import { PREMIUM_WEBGL_TEMPLATE } from './premiumWebglTemplate';
import { WebSiteFeatures } from './WebSiteFeatures';
import type { SiteFeatures } from './localProLotB';
import { WebAdvancedOptions, type RoleMode } from './WebAdvancedOptions';
import type { UsedModel } from './WebModelBadge';
import { BTN_PRIMARY, BTN_SECONDARY, INPUT } from './webStudioUi';

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  busy: boolean;
  status: string;
  error: string;
  used: UsedModel | null;
  model: string;
  onModelChange: (v: string) => void;
  role: RoleMode;
  onRoleChange: (v: RoleMode) => void;
  onTemplate: (id: string) => void;
  onImportZip: () => void;
  advancedOpen: boolean;
  onAdvancedToggle: (open: boolean) => void;
  features?: SiteFeatures;
  onFeaturesChange?: (f: SiteFeatures) => void;
  /** Pièces jointes (PDF, photos) utilisées pour remplir le site. */
  attachments?: File[];
  onAttach?: (files: File[]) => void;
  onRemoveAttachment?: (index: number) => void;
}

const IDEAS = [
  'Site vitrine pour un restaurant italien à Lyon',
  'Portfolio d’une photographe indépendante',
  'Page de lancement pour une application mobile',
  'Portfolio interactif avec une scène 3D',
];

export const WebCreateHero: React.FC<Props> = (p) => {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const intent = detectIntent(p.value);
  const hint =
    intent.kind === 'clone'
      ? `Adresse détectée : je copie la structure et le style de ${new URL(intent.url).hostname}.`
      : intent.kind === 'generate'
      ? 'Je rédige et construis le site à partir de ta description.'
      : 'Décris ton site, ou colle l’adresse d’un site à copier.';

  return (
    <div className="flex h-full w-full items-start justify-center overflow-y-auto px-4 py-10 sm:py-16">
      <div className="w-full max-w-2xl space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Quel site veux-tu créer ?</h1>
          <p className="text-sm text-zinc-400">Une phrase suffit. Le modèle et la mise en page sont choisis pour toi.</p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#12131e] p-4 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="web-create-input" className="text-xs font-semibold text-zinc-300">Ton idée ou l’adresse d’un site</label>
          </div>
          <div className="relative">
            <textarea
              id="web-create-input"
              rows={3}
              value={p.value}
              disabled={p.busy}
              onChange={(e) => p.onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  p.onSubmit();
                }
              }}
              placeholder="Ex. Site vitrine pour une boulangerie artisanale à Bordeaux, ou https://stripe.com"
              className={`${INPUT} resize-none pr-9 ${p.onAttach ? 'pb-10' : ''}`}
            />
            {intent.kind === 'clone' && <Globe className="absolute right-3 top-3 h-4 w-4 text-violet-300" />}
            {p.onAttach && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/gif,image/avif"
                  className="hidden"
                  data-testid="web-create-file"
                  onChange={(e) => { const fl = Array.from(e.target.files ?? []); e.target.value = ''; if (fl.length) p.onAttach!(fl); }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={p.busy}
                  aria-label="Joindre un PDF ou des photos"
                  title="Joindre un PDF (plaquette, menu, tarifs) ou des photos"
                  className="absolute bottom-2 left-2 flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  <Paperclip className="h-3.5 w-3.5" /> PDF ou photos
                </button>
              </>
            )}
          </div>
          {!!p.attachments?.length && (
            <ul className="flex flex-wrap gap-2" aria-label="Pièces jointes">
              {p.attachments.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 py-1 pl-2.5 pr-1 text-[11px] text-zinc-300">
                  {/pdf/i.test(f.type) || /\.pdf$/i.test(f.name) ? <FileText className="h-3 w-3" /> : <ImageIcon className="h-3 w-3" />}
                  <span className="max-w-[160px] truncate">{f.name}</span>
                  <button type="button" onClick={() => p.onRemoveAttachment?.(i)} disabled={p.busy} aria-label={`Retirer ${f.name}`} className="rounded-full p-0.5 hover:bg-white/10 cursor-pointer"><X className="h-3 w-3" /></button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-zinc-500">{hint}</p>

          {p.error && (
            <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {p.error}
            </div>
          )}

          {p.busy ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-4 py-3">
              <span className="flex items-center gap-2 text-sm text-white"><Loader2 className="h-4 w-4 animate-spin text-violet-300" />{p.status || 'Création en cours…'}</span>
              <button onClick={p.onCancel} className={BTN_SECONDARY}><X className="h-3.5 w-3.5" />Annuler</button>
            </div>
          ) : (
            <button onClick={p.onSubmit} disabled={!p.value.trim()} className={`${BTN_PRIMARY} w-full py-3.5`}>
              <Sparkles className="h-4 w-4" /> Créer mon site
            </button>
          )}
        </div>

        {!p.busy && !p.value.trim() && (
          <div className="flex flex-wrap justify-center gap-2">
            {IDEAS.map((idea) => (
              <button key={idea} onClick={() => p.onChange(idea)} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/10 hover:text-white cursor-pointer">
                {idea}
              </button>
            ))}
          </div>
        )}

        <button type="button" onClick={() => p.onTemplate(PREMIUM_WEBGL_TEMPLATE.id)} disabled={p.busy} className="w-full rounded-2xl border border-lime-400/30 bg-lime-400/10 p-4 text-left transition hover:bg-lime-400/15 disabled:opacity-40">
          <span className="block text-sm font-bold text-white">Forma · Studio premium WebGL</span>
          <span className="mt-1 block text-xs text-zinc-400">Ouvrir un site original avec objet 3D interactif, sans dépendance externe.</span>
        </button>

        <button type="button" onClick={() => p.onTemplate(TINY_TRAILS_TEMPLATE.id)} disabled={p.busy} className="w-full rounded-2xl border border-orange-400/30 bg-orange-400/10 p-4 text-left transition hover:bg-orange-400/15 disabled:opacity-40">
          <span className="block text-sm font-bold text-white">TinyTrails · Exemple de page 404 animée</span>
          <span className="mt-1 block text-xs text-zinc-400">Ouvrir le modèle React, avec vidéo distante et menu interactif, puis le modifier ou l’exporter.</span>
        </button>

        <section aria-labelledby="immersive-templates-title" className="space-y-3 rounded-2xl border border-teal-400/20 bg-gradient-to-br from-teal-400/10 to-indigo-400/5 p-4">
          <div>
            <h2 id="immersive-templates-title" className="text-sm font-bold text-white">Modèles 3D interactifs</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">Des scènes géométriques originales à faire tourner, inspirées des sites immersifs. Prêtes à modifier et exporter, sans IA ni dépendance externe.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {IMMERSIVE_3D_TEMPLATES.map((t) => (
              <button key={t.id} type="button" onClick={() => p.onTemplate(t.id)} disabled={p.busy} className="rounded-xl border border-white/10 bg-black/20 p-3 text-left transition hover:border-teal-300/50 hover:bg-white/5 disabled:opacity-40">
                <span className="block text-xs font-bold text-white">{t.title.split(' — ')[0]}</span>
                <span className="mt-1 block text-xs text-zinc-400">{t.title.split(' — ')[1]}</span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-500">Pour un site personnalisé, décris ton projet en mentionnant « 3D ».</p>
        </section>

        <details open={p.advancedOpen} onToggle={(e) => p.onAdvancedToggle((e.currentTarget as HTMLDetailsElement).open)} className="group rounded-xl border border-white/10 bg-black/20 p-3">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-zinc-300">
            <span>Options <span className="font-normal text-zinc-500">(facultatif)</span></span>
            <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
          </summary>
          <div className="mt-4 space-y-4">
            {p.onFeaturesChange && <WebSiteFeatures value={p.features ?? {}} onChange={p.onFeaturesChange} disabled={p.busy} />}
            <WebAdvancedOptions model={p.model} onModelChange={p.onModelChange} role={p.role} onRoleChange={p.onRoleChange} idPrefix="hero" />
            <div>
              <div className="mb-1.5 text-xs font-semibold text-zinc-300">Partir d’un modèle</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TEMPLATE_PRESETS.filter((t) => !t.id.startsWith('3d_') && t.id !== TINY_TRAILS_TEMPLATE.id && t.id !== PREMIUM_WEBGL_TEMPLATE.id).map((t) => (
                  <button key={t.id} onClick={() => p.onTemplate(t.id)} disabled={p.busy} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10 disabled:opacity-40 cursor-pointer">
                    {t.title.split(' — ')[0]}
                  </button>
                ))}
              </div>
            </div>
            <button onClick={p.onImportZip} disabled={p.busy} className={BTN_SECONDARY}>Importer un site existant (ZIP)</button>
          </div>
        </details>
      </div>
    </div>
  );
};
