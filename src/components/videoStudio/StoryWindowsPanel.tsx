import { accountCreation, useCreationDraft } from '../../hooks/useCreationDraft';
import React, { useRef, useState } from 'react';
import { BookOpen, Check, Copy, RefreshCw, Scissors, Sparkles } from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import {
  KWARK_APPEARANCE,
  StoryWindowsOptions,
  StoryWindowsResult,
  formatDelivery,
  generateStoryWindows,
  splitWindowInResult,
} from '../../lib/storyToWindows';

interface StoryWindowsPanelProps {
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
}

const LANGUAGES = ['French', 'English', 'Spanish', 'German', 'Italian', 'Portuguese', 'Japanese'];
const PLACEHOLDER = 'Colle ici une histoire, un script, une idée ou un épisode de Kwark.\nEx : Kwark veut une île rien qu\'à lui. Il reçoit sa lettre « ÎLE DE KWARK » sur son yacht, une mouette lui fait sur la tête, puis Rico le raton lui vend un terrain pourri…';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const StoryWindowsPanelInner: React.FC<StoryWindowsPanelProps> = ({ apiKeys = [], defaultModel = 'agnes/agnes-2.5-flash' }) => {
  const [story, setStory, storyStorageError] = useCreationDraft('story-windows-text', '');
  const [windowsCount, setWindowsCount] = useCreationDraft('story-windows-windowsCount', 0); // 0 = auto
  const [durationSec, setDurationSec] = useCreationDraft('story-windows-durationSec', 12);
  const [language, setLanguage] = useCreationDraft('story-windows-language', 'French');
  const [hasRef, setHasRef] = useCreationDraft('story-windows-hasRef', true);
  const [useEndFrame, setUseEndFrame] = useCreationDraft('story-windows-useEndFrame', false);
  const [kwarkAppearance, setKwarkAppearance] = useCreationDraft('story-windows-kwarkAppearance', '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult, resultStorageError] = useCreationDraft<StoryWindowsResult | null>('story-windows-result', null);
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState<number | 'all' | null>(null);
  const lastOptions = useRef<StoryWindowsOptions | null>(null);

  const buildOptions = (): StoryWindowsOptions => ({
    llm: makeClientLlm(apiKeys),
    models: modelChain(defaultModel),
    windows: windowsCount > 0 ? windowsCount : undefined,
    durationSec,
    language,
    hasReference: hasRef,
    useEndFrame,
    kwarkAppearance: kwarkAppearance.trim() || undefined,
  });

  const run = async (text: string) => {
    setBusy(true);
    setError(null);
    try {
      const o = buildOptions();
      lastOptions.current = o;
      const res = await generateStoryWindows(text, o);
      setResult(res);
      if (res.kind === 'windows') setAnswer('');
    } catch (e) {
      setError((e as Error).message || 'Génération impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = () => { setResult(null); void run(story); };

  const handleAnswer = () => {
    if (!result?.question || !answer.trim()) return;
    const next = `${story.trim()}\n\n(Précision : ${result.question.trim()} → ${answer.trim()})`;
    setStory(next);
    setResult(null);
    void run(next);
  };

  const handleSplit = (n: number) => {
    if (!result) return;
    try {
      setResult(splitWindowInResult(result, n, lastOptions.current || buildOptions()));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const doCopy = async (key: number | 'all', text: string) => {
    if (await copyText(text)) {
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    }
  };

  const windows = result?.windows ?? [];

  return (
    <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs" data-testid="story-windows-panel">
      <label className="font-semibold text-amber-200 flex items-center gap-1.5">
        <BookOpen className="h-3.5 w-3.5" />
        <span>Histoire → fenêtres vidéo : une série de prompts indépendants (un bloc par fenêtre), prêts à copier dans Maestro</span>
      </label>
      <textarea
        value={story}
        onChange={(e) => setStory(e.target.value)}
        rows={6}
        placeholder={PLACEHOLDER}
        className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-sans"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-zinc-300">
          <span>Fenêtres</span>
          <select value={windowsCount} onChange={(e) => setWindowsCount(Number(e.target.value))} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white">
            <option value={0}>Auto</option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (<option key={n} value={n}>{n}</option>))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-zinc-300">
          <span>Durée cible (s)</span>
          <input type="number" min={5} max={15} value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value) || 12)} className="w-16 rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white" />
        </label>
        <button
          onClick={handleGenerate}
          disabled={busy || !story.trim()}
          className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
        >
          {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          <span>{busy ? 'Génération…' : 'Générer les fenêtres'}</span>
        </button>
      </div>
      <details className="text-zinc-300">
        <summary className="cursor-pointer font-semibold">Réglages (langue des dialogues, image de référence, Kwark)</summary>
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">
              <span>Langue des dialogues</span>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white">
                {LANGUAGES.map((l) => (<option key={l} value={l}>{l}</option>))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={hasRef} onChange={(e) => setHasRef(e.target.checked)} />
              <span>Image de référence de Kwark jointe (Picture 1)</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={useEndFrame} onChange={(e) => setUseEndFrame(e.target.checked)} />
              <span>J'utiliserai la dernière image de chaque fenêtre comme image de départ de la suivante</span>
            </label>
          </div>
          <textarea
            value={kwarkAppearance}
            onChange={(e) => setKwarkAppearance(e.target.value)}
            rows={2}
            placeholder={`Apparence de Kwark à adapter à ton image (anglais). Par défaut : ${KWARK_APPEARANCE.slice(0, 90)}…`}
            className="w-full rounded-xl border border-white/10 bg-black/40 p-2 text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
          />
        </div>
      </details>

      {(error || storyStorageError || resultStorageError) && <p className="text-red-300">⛔ {error || storyStorageError || resultStorageError}</p>}

      {result?.kind === 'question' && (
        <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-black/30 p-2.5">
          <p className="font-semibold text-amber-200">❓ Une précision manque : {result.question}</p>
          <div className="flex gap-2">
            <input value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleAnswer(); }} placeholder="Ta réponse" className="flex-1 rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white" />
            <button onClick={handleAnswer} disabled={busy || !answer.trim()} className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">Répondre et générer</button>
          </div>
        </div>
      )}

      {result?.kind === 'windows' && (
        <div className="space-y-2">
          <p className={result.degraded ? 'text-amber-300' : 'text-emerald-300'}>
            {result.degraded
              ? '⚠️ Repli procédural (aucun modèle exploitable) : découpage simple, relis chaque fenêtre.'
              : `✅ ${windows.length} fenêtre${windows.length > 1 ? 's' : ''} générée${windows.length > 1 ? 's' : ''}${result.model ? ` par ${result.model}` : ''}, composée${windows.length > 1 ? 's' : ''} et vérifiée${windows.length > 1 ? 's' : ''}.`}
            {result.log.length > 0 && <span className="text-zinc-400"> · {result.log.join(' · ')}</span>}
          </p>
          {result.warnings.map((w) => (<p key={w} className="text-amber-300">⚠️ {w}</p>))}
          {result.alerts.map((a) => (
            <div key={`${a.window}-${a.kind}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-orange-500/40 bg-orange-500/10 p-2 text-orange-200">
              <span>⚠️ {a.message} {a.suggestion}</span>
              <button onClick={() => handleSplit(a.window)} className="flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1 font-bold text-white cursor-pointer">
                <Scissors className="h-3 w-3" /><span>Diviser en 2</span>
              </button>
            </div>
          ))}
          <div className="flex justify-end">
            <button onClick={() => doCopy('all', formatDelivery(windows))} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-white cursor-pointer">
              {copied === 'all' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-zinc-300" />}
              <span>{copied === 'all' ? 'Copié !' : 'Tout copier'}</span>
            </button>
          </div>
          {windows.map((w) => (
            <section key={w.index} className="space-y-1.5 rounded-xl border border-white/10 bg-black/30 p-2.5" data-testid={`story-window-${w.index}`}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-amber-200">{w.heading}</h4>
                <button onClick={() => doCopy(w.index, w.text)} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 font-bold text-white cursor-pointer">
                  {copied === w.index ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-zinc-300" />}
                  <span>{copied === w.index ? 'Copié !' : 'Copier'}</span>
                </button>
              </div>
              {w.gag && <p className="text-zinc-400">Gag : {w.gag}</p>}
              <pre className="whitespace-pre-wrap rounded-lg border border-white/15 bg-black/60 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-200">{w.text}</pre>
              {w.tips.map((t) => (<p key={t} className="text-sky-300">💡 {t}</p>))}
              {w.check.errors.map((m) => (<p key={m} className="text-red-300">⛔ {m}</p>))}
              {w.check.warnings.map((m) => (<p key={m} className="text-amber-300">⚠️ {m}</p>))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export const StoryWindowsPanel = accountCreation(StoryWindowsPanelInner);
