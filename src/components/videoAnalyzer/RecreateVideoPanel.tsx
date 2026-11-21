import React, { useMemo, useState } from 'react';
import { Copy, Check, Clapperboard, Send } from 'lucide-react';
import type { VideoViralAnalysis } from '../../types/videoAnalysis';
import { buildRemakePrompts, stashVideoStudioPrefill } from '../../lib/videoRemake';
import { remakeToChainPrefill, stashVideoChainPrefill } from '../../lib/videoChainPrefill';

/** « Recréer cette vidéo » : prompts FR/EN tirés des seuls faits observés par l'analyse. */
export const RecreateVideoPanel: React.FC<{ analysis: Partial<VideoViralAnalysis>; onNavigateTab?: (tab: string) => void }> = ({ analysis, onNavigateTab }) => {
  const result = useMemo(() => buildRemakePrompts(analysis), [analysis]);
  const [lang, setLang] = useState<'fr' | 'en'>('fr');
  const [copied, setCopied] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 1500); } catch { /* presse-papiers refusé */ }
  };

  if ('reason' in result) {
    return (
      <section id="recreateVideoPanel" data-remake="refused" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
        <strong className="flex items-center gap-1.5"><Clapperboard className="h-4 w-4" /> Recréer cette vidéo</strong>
        <p className="mt-1">{result.reason}</p>
      </section>
    );
  }
  const main = lang === 'fr' ? result.fr : result.en;
  return (
    <section id="recreateVideoPanel" data-remake="ready" className="space-y-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="flex items-center gap-1.5 text-sm text-white"><Clapperboard className="h-4 w-4 text-cyan-300" /> Recréer cette vidéo</strong>
        <div className="flex gap-1" role="group" aria-label="Langue du prompt">
          {(['fr', 'en'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${lang === l ? 'bg-cyan-500/30 text-cyan-100' : 'text-zinc-400 hover:text-white'}`}>
              {l === 'fr' ? 'Français' : 'English'}
            </button>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-zinc-400">Construit uniquement à partir des scènes horodatées et du style observés — compatible studio vidéo Nexus, Veo, Kling, Runway.</p>
      <pre id="remakeMainPrompt" className="max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 p-3 text-[11px] text-zinc-100">{main}</pre>
      <div className="flex flex-wrap gap-2">
        <button type="button" id="remakeCopyMain" onClick={() => void copy('main', main)} className="flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-100 hover:bg-white/10">
          {copied === 'main' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copied === 'main' ? 'Copié' : 'Copier le prompt'}
        </button>
        {onNavigateTab && (
          <button type="button" id="remakeSendToStudio" onClick={() => { stashVideoStudioPrefill(main); setSent(true); onNavigateTab('creative_studio'); }}
            className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:opacity-90">
            <Send className="h-3 w-3" /> {sent ? 'Envoyé au studio vidéo' : 'Envoyer au studio vidéo'}
          </button>
        )}
        {onNavigateTab && (
          <button type="button" id="remakeOpenMaestro" data-testid="remake-open-maestro" onClick={() => {
            const prefill = remakeToChainPrefill(result);
            if (prefill) stashVideoChainPrefill(prefill);
            onNavigateTab('prompts_notes');
          }}
            className="flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/20 px-2.5 py-1.5 text-[11px] font-bold text-violet-100 hover:bg-violet-500/30">
            <Send className="h-3 w-3" /> Ouvrir dans Maestro / Hailuo
          </button>
        )}
      </div>
      <ol className="space-y-1.5">
        {result.scenes.map((s, i) => {
          const t = lang === 'fr' ? s.fr : s.en;
          return (
            <li key={s.timestamp + i} className="flex items-start justify-between gap-2 rounded-lg bg-black/30 p-2 text-[11px] text-zinc-200">
              <span>{t}</span>
              <button type="button" aria-label={`Copier la scène ${s.timestamp}`} onClick={() => void copy(`s${i}`, t)} className="shrink-0 rounded p-1 hover:bg-white/10">
                {copied === `s${i}` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};
export default RecreateVideoPanel;
