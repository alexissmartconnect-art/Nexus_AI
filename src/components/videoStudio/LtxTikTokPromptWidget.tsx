import React, { useEffect, useRef, useState } from 'react';
import type { ApiKeyRecord } from '../../types';
import { makeClientLlm } from '../../lib/deck/llmAdapter';
import { readReferenceImage } from '../../lib/readReferenceImage';
import { exportLtxTikTok, generateLtxTikTok, LTX_TIKTOK_MODES, LTX_TIKTOK_RULES, type LtxTikTokMode, type LtxTikTokPlan } from '../../lib/ltxTikTokPrompt';

export function LtxTikTokPromptWidget({ apiKeys }: { apiKeys: ApiKeyRecord[] }) {
  const [image, setImage] = useState('');
  const [idea, setIdea] = useState('');
  const [kind, setKind] = useState('Aléatoire : histoire, monologue ou scène');
  const [mode, setMode] = useState<LtxTikTokMode>('single');
  const [count, setCount] = useState(3);
  const [plan, setPlan] = useState<LtxTikTokPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const upload = useRef(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; upload.current++; abort.current?.abort(); }; }, []);
  const reset = () => { setPlan(null); setCopyStatus(''); setError(''); };
  const text = plan ? exportLtxTikTok(plan, mode) : '';
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setCopyStatus('Copié'); }
    catch { setError('Copie refusée par le navigateur. Sélectionnez le texte et copiez-le manuellement.'); }
  };
  const generate = async () => {
    reset(); setBusy(true);
    const controller = new AbortController(); abort.current = controller;
    try {
      const result = await generateLtxTikTok({ llm: makeClientLlm(apiKeys), image, idea, kind, mode, count, signal: controller.signal });
      if (mounted.current && !controller.signal.aborted) setPlan(result);
    } catch (e) { if (mounted.current) setError(controller.signal.aborted ? 'Génération annulée.' : e instanceof Error ? e.message : 'Génération impossible.'); }
    finally { if (mounted.current) setBusy(false); }
  };
  return <section className="my-5 space-y-4 rounded-2xl border border-cyan-500/30 bg-cyan-950/15 p-4 md:p-6" aria-label="LTX TikTok 15 secondes">
    <h3 className="text-lg font-bold text-cyan-300">LTX · TikTok cartoon · 15 secondes</h3>
    <p className="text-sm text-zinc-300">Image → analyse du personnage → histoire surprise → prompts prêts pour WanGP. Voix cartoon et paroles françaises. Cette fonction génère du texte, pas la vidéo.</p>
    <fieldset disabled={busy || reading} className="space-y-3 disabled:opacity-60">
      <label className="block text-sm text-zinc-300">Image du personnage (obligatoire, 20 Mo maximum)
        <input type="file" accept="image/*" className="mt-2 block w-full text-sm" onChange={async e => {
          const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
          const version = ++upload.current; reset(); setImage(''); setReading(true);
          try { const value = await readReferenceImage(file); if (mounted.current && version === upload.current) setImage(value); }
          catch (e) { if (mounted.current && version === upload.current) setError(e instanceof Error ? e.message : 'Image illisible.'); }
          finally { if (mounted.current && version === upload.current) setReading(false); }
        }} />
      </label>
      {image && <div className="flex items-center gap-3"><img src={image} alt="Référence du personnage" className="h-28 w-28 rounded-xl object-contain" /><button type="button" onClick={() => { setImage(''); reset(); }} className="text-sm text-zinc-300 underline">Retirer l’image</button></div>}
      <label className="block text-sm text-zinc-300">Idée facultative — laisser vide pour une surprise inspirée de l’image
        <textarea value={idea} maxLength={4000} onChange={e => { setIdea(e.target.value); reset(); }} className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-950 p-3 text-white" rows={2} />
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm text-zinc-300">Type de scène
          <select value={kind} onChange={e => { setKind(e.target.value); reset(); }} className="mt-1 w-full rounded-lg bg-zinc-900 p-2 text-white">
            {['Aléatoire : histoire, monologue ou scène', 'Histoire à chute', 'Monologue comique', 'Scène muette'].map(k => <option key={k}>{k}</option>)}
          </select>
        </label>
        <label className="text-sm text-zinc-300">Interprétation des lignes dans WanGP
          <select value={mode} onChange={e => { setMode(e.target.value as LtxTikTokMode); reset(); }} className="mt-1 w-full rounded-lg bg-zinc-900 p-2 text-white">
            {Object.entries(LTX_TIKTOK_MODES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      {mode !== 'single' && <label className="block text-sm text-zinc-300">Nombre d’unités — total toujours 15 s
        <select value={count} onChange={e => { setCount(Number(e.target.value)); reset(); }} className="ml-3 rounded-lg bg-zinc-900 p-2">{[2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}</select>
      </label>}
    </fieldset>
    <p className="text-xs text-amber-200">{mode.startsWith('queue') ? 'File de requêtes : clips indépendants, à assembler pour obtenir 15 s. Réappliquez la même référence à chaque requête ; la continuité n’est pas automatique.' : mode.startsWith('window') ? 'Sliding Windows : une seule vidéo de 15 s. Réglez taille, chevauchement et stride dans WanGP ; les budgets ci-dessous excluent le temps recouvert.' : 'Un seul prompt pour la vidéo complète de 15 s. La durée se règle dans WanGP, pas dans le texte.'} À 24 fps : 361 images (8n+1) ≈ 15 s ; vérifiez les limites de votre checkpoint et ajustez au montage.</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={!image || busy || reading} onClick={generate} className="rounded-xl bg-cyan-500 px-4 py-2 font-bold text-black disabled:opacity-40">{reading ? 'Lecture de l’image…' : busy ? 'Analyse et génération…' : 'Analyser l’image et créer le prompt'}</button>
      {busy && <button type="button" onClick={() => abort.current?.abort()} className="text-sm text-zinc-300 underline">Annuler</button>}
      <button type="button" onClick={() => copy(LTX_TIKTOK_RULES)} className="rounded-xl border border-white/20 px-3 py-2 text-sm text-zinc-200">Copier le prompt expert</button>
    </div>
    <p className="text-xs text-zinc-400">L’image est transmise au modèle vision via votre configuration IA habituelle. Les contrôles portent sur le texte : ni viralité, ni cohérence parfaite du rendu, ni durée exacte garanties. Vérifiez visage, mains, objets, tenues, voix et raccords après génération.</p>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {copyStatus && <p role="status" className="text-sm text-emerald-300">{copyStatus}</p>}
    {plan && <div className="space-y-3">
      <h4 className="font-bold text-white">{plan.title}</h4>
      <details className="text-sm text-zinc-300"><summary>Analyse visuelle et bible de cohérence</summary><p className="mt-2 whitespace-pre-wrap">{plan.bible}</p></details>
      <p className="text-xs text-zinc-300">Budget de montage : {plan.units.map((u, i) => `unité ${i + 1} : ${u.seconds} s`).join(' · ')} — total 15 s.</p>
      <label className="block text-sm text-zinc-300">Export brut — ne copier que ce champ dans WanGP
        <textarea readOnly value={text} rows={12} className="mt-2 w-full rounded-lg border border-white/15 bg-zinc-950 p-3 font-mono text-xs text-zinc-200" />
      </label>
      <button type="button" onClick={() => copy(text)} className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-black">Copier l’export WanGP</button>
    </div>}
    <details className="text-xs text-zinc-400"><summary>Voir le prompt expert complet</summary><pre className="mt-3 whitespace-pre-wrap">{LTX_TIKTOK_RULES}</pre></details>
  </section>;
}
