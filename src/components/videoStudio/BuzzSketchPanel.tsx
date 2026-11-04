import React, { useMemo, useState } from 'react';
import { Dices, Lock, Unlock, Copy, Check, Download, Wand2, Sparkles, Send, BookmarkPlus, AlertTriangle, ShieldCheck, Clapperboard } from 'lucide-react';
import type { ApiKeyRecord, PromptItem } from '../../types';
import {
  BUZZ_CASTS, BUZZ_LIEUX, BUZZ_SITUATIONS, BUZZ_TWISTS, BUZZ_STYLES, BUZZ_TONES,
  type BuzzPitch, type BuzzSketch, type ShotPrompt,
  drawPitch, buildSketch, buildShotPrompts, buildLtxMultiShotPrompt, bangerScore, autoFix, validateShotPrompt,
  exportSketchMarkdown, exportSketchJson, getCast, getOutfit, shotSecFor, SCENE_SEC,
} from '../../lib/buzzSketch';
import { VIDEO_PROMPT_FORMATS } from '../../lib/videoPromptFormats';

interface BuzzSketchPanelProps {
  apiKeys?: ApiKeyRecord[];
  userKey?: string | null;
  onSendToOrchestrator?: (promptText: string, modelId?: string) => void;
  onSavePrompt?: (prompt: PromptItem) => void;
}

const WHEELS = [
  { key: 'lieu', label: 'Lieu', options: BUZZ_LIEUX },
  { key: 'situation', label: 'Situation', options: BUZZ_SITUATIONS },
  { key: 'twist', label: 'Twist', options: BUZZ_TWISTS },
  { key: 'style', label: 'Style', options: BUZZ_STYLES },
  { key: 'tone', label: 'Ton', options: BUZZ_TONES },
] as const;

/** Modèles proposés pour le sketch : formalisme vérifié pour le 9:16 sonorisé.
 *  LTX-2.5 par défaut : son natif + multi-plans (un seul prompt à coller) ; plans de 6 s (min officiel).
 *  H3 accepte pile 5 s/plan (4–15 s). La durée d'un plan s'adapte au moteur via shotSecFor(). */
const SKETCH_MODELS = ['ltx-2.5', 'minimax-h3', 'veo-3.1', 'seedance-2.5', 'wan-3.0', 'kling-3.0'];

const chip = 'rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-zinc-200';
const btn = 'flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-bold text-zinc-200 cursor-pointer disabled:opacity-50';

export const BuzzSketchPanel: React.FC<BuzzSketchPanelProps> = ({ onSendToOrchestrator, onSavePrompt, userKey }) => {
  const [pitch, setPitch] = useState<BuzzPitch | null>(null);
  const [sketch, setSketch] = useState<BuzzSketch | null>(null);
  const [locks, setLocks] = useState<Record<string, boolean>>({});
  const [n, setN] = useState<3 | 6>(3);
  const [chaos, setChaos] = useState(3);
  const [modelId, setModelId] = useState('ltx-2.5');
  const [vo, setVo] = useState<'none' | 'punchline' | 'all'>('all');
  const [fromFrame, setFromFrame] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const spin = () => {
    const p = drawPitch(pitch, locks);
    setPitch(p);
    setSketch(buildSketch(p, n));
  };
  const rebuild = (nextN: 3 | 6) => { setN(nextN); if (pitch) setSketch(buildSketch(pitch, nextN)); };
  const toggleLock = (k: string) => setLocks((l) => ({ ...l, [k]: !l[k] }));

  const shots: ShotPrompt[] = useMemo(
    () => (sketch && pitch ? buildShotPrompts(sketch, pitch, { modelId, fromFrame, vo }) : []),
    [sketch, pitch, modelId, fromFrame, vo],
  );
  const banger = useMemo(() => (sketch && pitch ? bangerScore(sketch, pitch, chaos) : null), [sketch, pitch, chaos]);
  const checks = useMemo(() => shots.map((s) => ({ shot: s, check: validateShotPrompt(modelId, s.prompt) })), [shots, modelId]);

  const copy = (text: string, id: string) => { void navigator.clipboard?.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1800); };
  const download = (content: string, name: string, type: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const cast = pitch ? getCast(pitch.castId) : null;
  const outfit = pitch && cast ? getOutfit(cast, pitch.outfitId) : null;
  const fmtLabel = VIDEO_PROMPT_FORMATS.find((f) => f.id === modelId)?.label ?? modelId;
  const shotSec = shotSecFor(modelId);
  // « Tout copier » : texte brut (pas de markdown ###), un bloc par plan, prêt à lire/partager.
  // Pour coller DANS le moteur : un plan à la fois (bouton copier par plan), ou le multi-plans LTX ci-dessous.
  const allPrompts = shots.map((s, i) => `Plan ${i + 1} · ${s.beat} · ${s.startSec}–${s.startSec + shotSec} s\n${s.prompt}`).join('\n\n');
  // LTX-2.5 : un SEUL prompt multi-plans (2–4 plans) à coller en une fois — formalisme officiel.
  const multiShot = useMemo(
    () => (sketch && pitch && modelId === 'ltx-2.5' ? buildLtxMultiShotPrompt(sketch, pitch, { vo }) : null),
    [sketch, pitch, modelId, vo],
  );

  const handleSave = () => {
    if (!onSavePrompt || !sketch || !pitch) return;
    onSavePrompt({ id: `p_buzz_${Date.now()}`, cat: 'video', title: `Sketch 9:16 – ${sketch.title}`, model: fmtLabel, text: exportSketchMarkdown(sketch, pitch, shots), isCustom: true, color: 'rose' });
    setSaved(true); setTimeout(() => setSaved(false), 2200);
  };

  return (
    <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-b from-[#140d18] via-[#0f111d] to-[#0a0c16] p-4 sm:p-6 shadow-2xl space-y-4 text-xs">
      <div className="flex items-center gap-3 border-b border-white/10 pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600/20 border border-rose-500/30"><Clapperboard className="h-5 w-5 text-rose-400" /></div>
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white">Roue à buzz · Sketch 9:16</h3>
          <p className="text-zinc-400">Casting verrouillé → situation tirée au sort → scénario en plans de 5 s → un prompt par plan au format officiel du moteur.</p>
        </div>
      </div>

      {/* 1. Casting + roues */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-zinc-300">Casting verrouillé</span>
          <select value={pitch?.castId ?? 'hotduck'} onChange={(e) => { const c = getCast(e.target.value); const p: BuzzPitch = { ...(pitch ?? drawPitch(null, {})), castId: c.id, outfitId: c.outfits[0].id }; setPitch(p); if (sketch) setSketch(buildSketch(p, n)); }} className={`${chip} w-auto`}>
            {BUZZ_CASTS.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
          </select>
          <select value={pitch?.outfitId ?? ''} onChange={(e) => { if (!pitch) return; const p = { ...pitch, outfitId: e.target.value }; setPitch(p); if (sketch) setSketch(buildSketch(p, n)); }} className={`${chip} w-auto`}>
            {(cast ?? BUZZ_CASTS[0]).outfits.map((o) => <option key={o.id} value={o.id}>{o.emoji} {o.name}</option>)}
          </select>
          <button type="button" onClick={() => toggleLock('cast')} className={btn} title="Verrouiller le casting">
            {locks.cast ? <Lock className="h-3.5 w-3.5 text-rose-400" /> : <Unlock className="h-3.5 w-3.5" />}<span>Casting</span>
          </button>
        </div>
        {cast && outfit && (
          <p className="rounded-lg bg-white/5 p-2 text-zinc-400"><ShieldCheck className="inline h-3.5 w-3.5 text-emerald-400 mr-1" />Identité figée dans chaque plan : <span className="text-zinc-300">{cast.lockShort}</span>, tenue <span className="text-zinc-300">{outfit.name}</span>.</p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {WHEELS.map((w) => {
            const cur = pitch ? (pitch as unknown as Record<string, { name: string; emoji: string }>)[w.key] : null;
            return (
              <div key={w.key} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5">
                <button type="button" onClick={() => toggleLock(w.key)} title={locks[w.key] ? 'Déverrouiller' : 'Verrouiller'} className="cursor-pointer text-zinc-400 hover:text-white">
                  {locks[w.key] ? <Lock className="h-3.5 w-3.5 text-rose-400" /> : <Unlock className="h-3.5 w-3.5" />}
                </button>
                <span className="text-zinc-500">{w.label}</span>
                <span className="ml-auto truncate text-zinc-200">{cur ? `${cur.emoji} ${cur.name}` : '—'}</span>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={spin} className="flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-2 font-bold text-white cursor-pointer">
            <Dices className="h-4 w-4" /><span>🎰 Tourner</span>
          </button>
          <label className="flex items-center gap-1.5 text-zinc-300">Durée
            <select value={n} onChange={(e) => rebuild(Number(e.target.value) as 3 | 6)} className={`${chip} w-auto`}>
              <option value={3}>15 s · 3 plans</option><option value={6}>30 s · 6 plans</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-zinc-300">Chaos {chaos}/5
            <input type="range" min={1} max={5} value={chaos} onChange={(e) => setChaos(Number(e.target.value))} className="w-24 accent-rose-500" />
          </label>
        </div>
      </div>

      {!sketch && <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-zinc-400">Lance la roue pour obtenir ton sketch. Tout fonctionne en local, sans clé API.</p>}

      {sketch && pitch && (
        <>
          {/* 2. Scénario */}
          <div className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-rose-300">{sketch.title}</span>
              {banger && (
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${banger.tone === 'hot' ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : banger.tone === 'warm' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-zinc-500/20 text-zinc-300 border-zinc-500/40'}`}>
                  Banger {banger.score}/99 · {banger.label}
                </span>
              )}
            </div>
            <p className="text-zinc-400">{sketch.logline}</p>
            <label className="block space-y-1"><span className="text-zinc-300">Hook à l’écran (0–2 s)</span>
              <input value={sketch.hook_fr} onChange={(e) => setSketch({ ...sketch, hook_fr: e.target.value })} className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-white" />
            </label>
            <div className="space-y-1.5">
              {sketch.scenes.map((sc, i) => (
                <div key={i} className="rounded-lg border border-white/5 bg-black/30 p-2 space-y-1">
                  <div className="flex items-center gap-2 text-zinc-400"><span className="font-bold text-zinc-300">Plan {i + 1}</span><span>{sc.beat}</span><span className="ml-auto">{i * shotSec}–{i * shotSec + shotSec} s</span></div>
                  <input value={sc.action} onChange={(e) => { const scenes = [...sketch.scenes]; scenes[i] = { ...sc, action: e.target.value }; setSketch({ ...sketch, scenes }); }} className="w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-zinc-200" />
                  <input value={sc.dialogue_fr} onChange={(e) => { const scenes = [...sketch.scenes]; scenes[i] = { ...sc, dialogue_fr: e.target.value }; setSketch({ ...sketch, scenes }); }} placeholder="Réplique (fr)" className="w-full rounded border border-white/10 bg-black/40 px-2 py-1 text-zinc-300" />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { const r = autoFix(sketch, pitch); setSketch(r.sketch); }} className={btn}><Wand2 className="h-3.5 w-3.5" /><span>Auto-fix</span></button>
              {banger && banger.notes.length > 0 && <span className="text-zinc-500 self-center">{banger.notes.slice(0, 3).map((nt) => `${nt.p > 0 ? '+' : ''}${nt.p} ${nt.t}`).join(' · ')}</span>}
            </div>
          </div>

          {/* 3. Prompts natifs par plan */}
          <div className="rounded-xl border border-rose-500/30 bg-black/30 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-rose-300">Prompts format natif</span>
              <select value={modelId} onChange={(e) => setModelId(e.target.value)} className={`${chip} w-auto`}>
                {SKETCH_MODELS.map((id) => <option key={id} value={id}>{VIDEO_PROMPT_FORMATS.find((f) => f.id === id)?.label ?? id}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-zinc-300">Voix
                <select value={vo} onChange={(e) => setVo(e.target.value as typeof vo)} className={`${chip} w-auto`}>
                  <option value="none">Aucune</option><option value="punchline">Punchline</option><option value="all">Tous les plans</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                <input type="checkbox" checked={fromFrame} onChange={(e) => setFromFrame(e.target.checked)} className="accent-rose-500" />Image de départ (I2V)
              </label>
            </div>
            <p className="text-zinc-500">Copie <span className="text-zinc-300">un plan à la fois</span> dans le moteur (bouton copier par plan) : chaque prompt est au format officiel du moteur sélectionné, audio inclus. {modelId === 'ltx-2.5' ? 'Ou colle le prompt multi-plans ci-dessus en une seule fois.' : ''} Ne colle pas un prompt LTX dans un autre moteur (la syntaxe n’est pas portable).</p>
            <div className="space-y-2">
              {checks.map(({ shot, check }, i) => (
                <div key={i} className="rounded-lg border border-white/10 bg-black/40 p-2 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-zinc-300">Plan {i + 1} · {shot.beat}</span>
                    {check && (check.ok
                      ? <span className="flex items-center gap-1 text-emerald-400"><ShieldCheck className="h-3.5 w-3.5" />formalisme OK</span>
                      : <span className="flex items-center gap-1 text-amber-400"><AlertTriangle className="h-3.5 w-3.5" />{check.issues.length} point(s) à vérifier</span>)}
                    <button type="button" onClick={() => copy(shot.prompt, `shot-${i}`)} className={`${btn} ml-auto`}>{copied === `shot-${i}` ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}</button>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-zinc-200 max-h-40 overflow-y-auto">{shot.prompt}</pre>
                  {check && !check.ok && <ul className="text-amber-300 space-y-0.5">{check.issues.map((iss) => <li key={iss}>· {iss}</li>)}</ul>}
                </div>
              ))}
            </div>
            {multiShot && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-rose-300">LTX-2.5 multi-plans · 1 seul collage</span>
                  <span className="text-zinc-500">{sketch.n} plans dans un prompt (coupes nommées, sujet ré-identifié, continuité audio)</span>
                  <button type="button" onClick={() => copy(multiShot, 'multi')} className={`${btn} ml-auto`}>{copied === 'multi' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}<span>Copier le prompt unique</span></button>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-zinc-200 max-h-32 overflow-y-auto">{multiShot}</pre>
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={() => copy(allPrompts, 'all')} className={btn}>{copied === 'all' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}<span>Tout copier (texte)</span></button>
              <button type="button" onClick={() => download(exportSketchMarkdown(sketch, pitch, shots), `${sketch.title.replace(/\s+/g, '-').toLowerCase()}.md`, 'text/markdown')} className={btn}><Download className="h-3.5 w-3.5" /><span>.md</span></button>
              <button type="button" onClick={() => download(exportSketchJson(sketch, pitch, shots), `${sketch.title.replace(/\s+/g, '-').toLowerCase()}.json`, 'application/json')} className={btn}><Download className="h-3.5 w-3.5" /><span>JSON</span></button>
              {onSavePrompt && <button type="button" onClick={handleSave} className={btn}><BookmarkPlus className="h-3.5 w-3.5" /><span>{saved ? 'Enregistré' : 'Sauvegarder'}</span></button>}
              {onSendToOrchestrator && <button type="button" onClick={() => onSendToOrchestrator(allPrompts)} className="flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 font-bold text-white cursor-pointer"><Send className="h-3.5 w-3.5" /><span>Envoyer au studio</span></button>}
            </div>
            <p className="text-zinc-500">Légende : {sketch.caption_post.replace(/\n/g, ' ')} · {sketch.hashtags}</p>
          </div>
        </>
      )}
    </div>
  );
};
