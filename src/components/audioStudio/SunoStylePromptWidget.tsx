import React, { useMemo, useState } from 'react';
import { Music4, Search, Shuffle, Sparkles, RefreshCw, Copy, Check, Send, AlertTriangle, Info, Mic, ShieldCheck, Flame, X, Star } from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import { SUNO_TRANSFORM_TARGETS, HUMAN_VOICE_AND_INSTRUMENTS_RULES } from '../../lib/promptStructures';
import { SUNO_PRESET_FAMILIES, getSunoStylePreset, presetStyleText, sunoPresetsByFamily } from '../../lib/sunoStylePresets';
import { generateSunoStylePack, sunoPackToText, type SunoMode, type SunoModeResult } from '../../lib/sunoStylePrompt';

interface SunoStylePromptWidgetProps {
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
  userKey?: string | null;
  /** Envoie le pack au studio / à l'orchestrateur. */
  onSendToOrchestrator?: (text: string) => void;
  /** Recherche web (mode Analyse) : documente le morceau connu. */
  webSearch?: boolean;
  /**
   * Mesures réelles du fichier audio chargé dans le studio (BPM, énergie, durée) :
   * sert d'ancrage factuel quand on transforme SON propre morceau.
   */
  sourceHint?: string;
}

const field = 'w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-amber-500/50';

const MODE_CARDS: Array<{ id: SunoMode; label: string; hint: string; icon: React.ElementType }> = [
  {
    id: 'analyse',
    label: 'Analyse — inspiration ultra-proche',
    hint: 'Tu donnes un style connu (ex. Petit Papa Noël) : on l’analyse sur internet et on garde précisément le style (musique ou parole), sans le cloner.',
    icon: Search,
  },
  {
    id: 'transform',
    label: 'Transforme — même chanson, autre univers',
    hint: 'Tu gardes ton original et tu le mixes dans un mode demandé (techno electro, classique, jazz…) : instruments réels et voix humaine même en électro.',
    icon: Shuffle,
  },
];

const LANGUAGES = ['Français', 'English', 'Español', 'Italiano', 'Deutsch', 'Português', 'العربية'];

export const SunoStylePromptWidget: React.FC<SunoStylePromptWidgetProps> = ({
  apiKeys = [],
  defaultModel = 'agnes/agnes-2.5-flash',
  userKey,
  onSendToOrchestrator,
  webSearch = true,
  sourceHint,
}) => {
  const [mode, setMode] = useState<SunoMode>('analyse');
  const [reference, setReference] = useState('');
  const [keep, setKeep] = useState('');
  const [originalStyle, setOriginalStyle] = useState('');
  const [targetId, setTargetId] = useState(SUNO_TRANSFORM_TARGETS[0].id);
  const [presetId, setPresetId] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [theme, setTheme] = useState('');
  const [language, setLanguage] = useState('Français');
  const [instrumental, setInstrumental] = useState(false);
  const [useWeb, setUseWeb] = useState(webSearch);
  const [result, setResult] = useState<SunoModeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const preset = useMemo(() => getSunoStylePreset(presetId), [presetId]);
  const ready = useMemo(
    () => (mode === 'analyse'
      ? reference.trim().length > 0 || !!presetId
      : (originalStyle.trim() || lyrics.trim() || theme.trim()).length > 0 || !!presetId),
    [mode, reference, originalStyle, lyrics, theme, presetId],
  );

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const llm = makeClientLlm(apiKeys, { webSearch: mode === 'analyse' ? useWeb : false });
      setResult(
        await generateSunoStylePack({
          mode,
          llm,
          models: modelChain(defaultModel),
          reference,
          keep,
          originalStyle,
          targetId,
          lyrics,
          theme,
          language,
          instrumental,
          presetId: presetId || undefined,
          sourceHint,
          webSearch: mode === 'analyse' ? useWeb : false,
        }),
      );
    } catch (e) {
      setError((e as Error).message || 'Génération impossible.');
    } finally {
      setBusy(false);
    }
  };

  const text = result ? sunoPackToText(result.pack) : '';
  const copy = () => {
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div data-testid="suno-style-widget" className="rounded-2xl border border-amber-500/30 bg-gradient-to-b from-[#151009] via-[#101222] to-[#0a0c16] p-4 sm:p-6 shadow-2xl space-y-4 text-xs">
      <div className="flex items-center gap-3 border-b border-white/10 pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-600/20 border border-amber-500/30"><Music4 className="h-5 w-5 text-amber-400" /></div>
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white">Prompt Suno : analyse d’un style connu ou transformation</h3>
          <p className="text-zinc-400">Deux modes, un seul pack prêt à coller : voix humaine avec souffle, instruments réels, aucun bruit IA.</p>
        </div>
      </div>

      {/* 1. Choix du mode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Mode du prompt Suno">
        {MODE_CARDS.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={active}
              data-testid={`suno-mode-${m.id}`}
              onClick={() => { setMode(m.id); setResult(null); }}
              className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${active ? 'border-amber-500/60 bg-amber-500/10' : 'border-white/10 bg-black/20 hover:border-white/25'}`}
            >
              <span className="flex items-center gap-2 font-bold text-white"><Icon className={`h-4 w-4 ${active ? 'text-amber-300' : 'text-zinc-400'}`} />{m.label}</span>
              <span className="mt-1 block text-zinc-400 leading-relaxed">{m.hint}</span>
            </button>
          );
        })}
      </div>

      {/* 1 bis. Styles pré-enregistrés (modernes + légendes FR/US) */}
      <div className="rounded-xl border border-amber-500/20 bg-black/20 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold text-amber-200"><Star className="h-3.5 w-3.5" />Styles pré-enregistrés (modernes &amp; légendes FR / US)</span>
          {presetId && (
            <button type="button" onClick={() => { setPresetId(''); setResult(null); }} className="text-[11px] text-zinc-400 underline cursor-pointer">
              Retirer le style
            </button>
          )}
        </div>
        <select data-testid="suno-preset" value={presetId} onChange={(e) => { setPresetId(e.target.value); setResult(null); }} className={field}>
          <option value="">— Aucun : je décris le style moi-même —</option>
          {SUNO_PRESET_FAMILIES.map((f) => (
            <optgroup key={f.id} label={f.label}>
              {sunoPresetsByFamily(f.id).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </optgroup>
          ))}
        </select>
        {preset ? (
          <div className="space-y-1 rounded-lg bg-amber-500/5 p-2 text-[11px] text-zinc-300">
            <p>{preset.productionNote}</p>
            <p className="font-mono text-[11px] text-amber-200/90 break-words">{presetStyleText(preset)}</p>
            <p className="text-zinc-500">
              Le nom de l’artiste / du groupe ci-dessus n’est qu’une référence interne : il n’est <strong>jamais</strong> écrit dans le Style, le titre ou les paroles (anti-blocage Suno).
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-zinc-500">{SUNO_PRESET_FAMILIES.map((f) => f.label).join(' · ')} — 40 styles prêts à coller, voix humaine et instruments réels.</p>
        )}
      </div>

      {/* 2. Champs propres au mode */}
      {mode === 'analyse' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 sm:col-span-2"><span className="font-semibold text-zinc-300">Style connu à analyser <span className="font-normal text-zinc-500">(ou choisis un style pré-enregistré ci-dessus)</span></span>
            <input data-testid="suno-reference" value={reference} onChange={(e) => { setReference(e.target.value); setResult(null); }} placeholder="Petit Papa Noël" className={field} />
            <span className="block text-[11px] text-zinc-500">On garde le style (voix, époque, instruments, tempo) — jamais les paroles ni la mélodie d’origine. Le titre sert uniquement à l’analyse : il n’est jamais recopié dans le pack (c’est ce qui évite un blocage Suno).</span>
          </label>
          <label className="space-y-1"><span className="font-semibold text-zinc-300">Ce que tu veux garder précisément</span>
            <input value={keep} onChange={(e) => { setKeep(e.target.value); setResult(null); }} placeholder="voix d’homme chaude, piano droit, ambiance féerique" className={field} />
          </label>
          <label className="space-y-1"><span className="font-semibold text-zinc-300">Langue des paroles</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value)} className={field}>{LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}</select>
          </label>
          <label className="flex items-center gap-2 text-zinc-300 sm:col-span-2">
            <input type="checkbox" checked={useWeb} onChange={(e) => setUseWeb(e.target.checked)} className="accent-amber-500" />
            <span>Écouter / documenter le morceau sur internet avant de rédiger</span>
          </label>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1"><span className="font-semibold text-zinc-300">Style original</span>
            <input data-testid="suno-original-style" value={originalStyle} onChange={(e) => { setOriginalStyle(e.target.value); setResult(null); }} placeholder="chanson de Noël, Papa Noël" className={field} />
          </label>
          <label className="space-y-1"><span className="font-semibold text-zinc-300">Mode cible</span>
            <select data-testid="suno-target" value={targetId} onChange={(e) => { setTargetId(e.target.value); setResult(null); }} className={field}>
              {SUNO_TRANSFORM_TARGETS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            <span className="block text-[11px] text-zinc-500">{SUNO_TRANSFORM_TARGETS.find((t) => t.id === targetId)?.productionNote}</span>
          </label>
          <label className="space-y-1 sm:col-span-2"><span className="font-semibold text-zinc-300">Paroles ou thème à conserver</span>
            <textarea value={lyrics} onChange={(e) => { setLyrics(e.target.value); setResult(null); }} rows={3} placeholder="Colle tes paroles (elles seront gardées mot pour mot) ou décris le thème à conserver" className={`${field} resize-y`} />
          </label>
          <label className="space-y-1"><span className="font-semibold text-zinc-300">Thème / histoire du morceau</span>
            <input value={theme} onChange={(e) => { setTheme(e.target.value); setResult(null); }} placeholder="la nuit de Noël, un enfant qui attend" className={field} />
          </label>
          <label className="space-y-1"><span className="font-semibold text-zinc-300">Langue des paroles</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value)} className={field}>{LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}</select>
          </label>
        </div>
      )}

      {sourceHint && (
        <p className="rounded-lg bg-white/5 p-2 text-[11px] text-zinc-400">
          <span className="font-semibold text-zinc-300">Fichier audio analysé : </span>{sourceHint}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-zinc-300">
          <input type="checkbox" checked={instrumental} onChange={(e) => setInstrumental(e.target.checked)} className="accent-amber-500" />
          <span>Instrumental (sans voix)</span>
        </label>
        <button type="button" onClick={run} disabled={busy || !ready} data-testid="suno-generate"
          className="ml-auto flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
          {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          <span>{busy ? 'Rédaction…' : mode === 'analyse' ? 'Analyser et rédiger le pack' : 'Transformer et rédiger le pack'}</span>
        </button>
      </div>

      {/* 3. Résultat */}
      <div className="rounded-xl border border-amber-500/30 bg-black/30 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-amber-300">{result ? `Pack Suno · ${result.mode === 'analyse' ? 'analyse' : 'transformation'}` : 'Résultat'}</span>
          <div className="flex gap-2">
            <button type="button" onClick={copy} disabled={!text} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}<span>{copied ? 'Copié' : 'Copier'}</span>
            </button>
            {onSendToOrchestrator && (
              <button type="button" onClick={() => onSendToOrchestrator(text)} disabled={!text} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
                <Send className="h-3.5 w-3.5" /><span>Envoyer au studio</span>
              </button>
            )}
          </div>
        </div>

        <pre data-testid="suno-style-output" className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-zinc-200 min-h-[3rem]">
          {text || 'Choisis un mode, décris le style : le pack Suno (Style, Exclude, paroles) s’affiche ici.'}
        </pre>

        {result && result.safety.length > 0 && (
          <div data-testid="suno-safety" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-emerald-200">
            <p className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-3.5 w-3.5" />Anti-blocage Suno : pack nettoyé</p>
            <ul className="mt-1 space-y-0.5 text-[11px] text-emerald-100/90">
              {result.safety.map((c) => <li key={c}>• {c}</li>)}
            </ul>
          </div>
        )}

        {result && result.lyricCraft.length > 1 && (
          <div data-testid="suno-lyric-craft" className="rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/10 p-2 text-fuchsia-100">
            <p className="flex items-center gap-1.5 font-semibold text-fuchsia-200"><Flame className="h-3.5 w-3.5" />Machine à tube — paroles</p>
            <ul className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
              {result.lyricCraft.map((item) => (
                <li key={item.id} title={item.hint} className={item.ok ? 'text-emerald-200' : 'text-amber-200'}>
                  {item.ok ? <Check className="mr-1 inline h-3 w-3" /> : <X className="mr-1 inline h-3 w-3" />}
                  {item.label}
                </li>
              ))}
            </ul>
            {result.lyricCraft.some((i) => !i.ok) && (
              <ul className="mt-1 space-y-0.5 text-[11px] text-amber-200/90">
                {result.lyricCraft.filter((i) => !i.ok).map((i) => <li key={i.id}>• {i.hint}</li>)}
              </ul>
            )}
          </div>
        )}

        {result?.analysis && (
          <details className="rounded-lg bg-white/5 p-2 text-zinc-300">
            <summary className="cursor-pointer font-semibold">Analyse du style</summary>
            <p className="mt-1 whitespace-pre-wrap text-zinc-400">{result.analysis}</p>
          </details>
        )}
        {result && result.check.warnings.length > 0 && (
          <ul className="space-y-1 text-amber-300">
            {result.check.warnings.map((w) => <li key={w} className="flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />{w}</li>)}
          </ul>
        )}
        {result && result.log.length > 0 && <p className="text-[11px] text-zinc-500">{result.log.join(' · ')}</p>}
        {error && <p role="alert" className="text-red-400">{error}</p>}

        <div className="flex gap-1.5 rounded-lg bg-white/5 p-2 text-zinc-400">
          <Info className="h-3.5 w-3.5 shrink-0 mt-px" />
          <div>
            <p className="flex items-start gap-1.5"><ShieldCheck className="h-3 w-3 mt-0.5 shrink-0 text-emerald-400" /><span><span className="font-semibold text-zinc-300">Anti-blocage copyright : </span>aucun nom d’artiste, aucun titre d’origine, aucune mention « cover / remix / à la manière de », paroles neuves et titre original. Le Style ne décrit que la musique — c’est ce que Suno accepte sans broncher.</span></p>
            <p><span className="font-semibold text-zinc-300">Garde-fou qualité : </span>instruments réels et voix soufflée dans les deux modes.</p>
            <p className="mt-1 flex items-start gap-1.5"><Mic className="h-3 w-3 mt-0.5 shrink-0" />{HUMAN_VOICE_AND_INSTRUMENTS_RULES.split('\n')[1]}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SunoStylePromptWidget;
