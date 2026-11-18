import React, { useEffect, useRef, useState } from 'react';
import { Clapperboard, Download, Sparkles, Upload, Smartphone, Volume2, Square, Film, CheckCircle2 } from 'lucide-react';
import type { ApiKeyRecord } from '../../types';
import { runFreeTextModel } from '../../lib/chatCompaction';
import { parseToonStory, requestToonStory, scenePrompt, storyRequest, TOON_PHASES, type ToonStory } from '../../lib/toonViral';
import { exportToonMontage } from '../../lib/toonMontage';

type Slot = { taskId?: string; url?: string; file?: File; status?: string };
const blank = () => Array.from({ length: 6 }, () => ({} as Slot));
const field = 'w-full rounded-xl border border-purple-800/50 bg-purple-950/40 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none';
const button = 'rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 disabled:cursor-not-allowed';
const secondary = 'rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs text-zinc-100 disabled:opacity-40';
const STYLES = [
  { name: 'Dessin animé science-fiction adulte', description: '2D colorée, expressions vives et humour décalé' },
  { name: 'Animation japonaise comique', description: 'Réactions exagérées et rythme dynamique' },
  { name: 'Animation 3D burlesque', description: 'Personnages expressifs et gags visuels' },
  { name: 'Cartoon rétro et comédie physique', description: 'Physique élastique et gags en cascade' },
];
const THEMES = [
  ['Entretien infernal', 'Un candidat tente de cacher une gaffe absurde face à un recruteur suspect.'],
  ['Rendez-vous catastrophe', 'Un rendez-vous au restaurant tourne à la série de gaffes monumentales.'],
  ['Espion maladroit', 'Un agent secret tente de dérober un objet précieux sans faire de bruit.'],
  ['Fortune surprise', 'Un personnage fête sa fortune soudaine avant de réaliser sa méprise.'],
  ['Salle de sport', 'Un personnage veut prouver sa force sur une machine qui se rebelle.'],
];
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function download(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }

export function ToonViralView({ apiKeys = [] }: { apiKeys?: ApiKeyRecord[] }) {
  const [idea, setIdea] = useState('');
  const [dialogue, setDialogue] = useState('');
  const [description, setDescription] = useState('');
  const [style, setStyle] = useState(STYLES[0].name);
  const [image, setImage] = useState('');
  const [imageName, setImageName] = useState('');
  const [story, setStory] = useState<ToonStory | null>(null);
  const [storyStyle, setStoryStyle] = useState('');
  const [manualDescription, setManualDescription] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [showFinal, setShowFinal] = useState(false);
  const [voiceFiles, setVoiceFiles] = useState<(File | undefined)[]>(Array(6).fill(undefined));
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [resultUrl, setResultUrl] = useState('');
  const [slots, setSlots] = useState<Slot[]>(blank);
  const slotsRef = useRef(slots);
  const patch = (i: number, update: Partial<Slot>) => { const next = slotsRef.current.map((s, n) => n === i ? { ...s, ...update } : s); slotsRef.current = next; setSlots(next); };
  const reset = () => { const next = blank(); slotsRef.current = next; setSlots(next); };
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ blob: Blob; extension: string } | null>(null);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { const urls = slots.map(s => s.file ? URL.createObjectURL(s.file) : ''); setPreviewUrls(urls); return () => urls.forEach(u => { if (u) URL.revokeObjectURL(u); }); }, [slots]);
  useEffect(() => {
    if (!result) { setResultUrl(''); return; }
    const url = URL.createObjectURL(result.blob); setResultUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const load = () => setVoices(synth.getVoices().filter(v => /^fr(?:-|$)/i.test(v.lang)));
    load(); synth.addEventListener('voiceschanged', load);
    return () => { synth.removeEventListener('voiceschanged', load); synth.cancel(); };
  }, []);
  const key = apiKeys.find(k => (k.provider === 'agnes' || (k.service || '').toLowerCase().includes('agnes')) && k.key?.trim())?.key?.trim() || '';

  const createStory = async () => {
    if (!image || !idea.trim() || (manualDescription && !description.trim())) return;
    if (story && slots.some(s => s.file || s.taskId || s.url) && !window.confirm('Créer un nouveau scénario effacera les clips et suivis de cette page. Continuer ?')) return;
    setBusy('Écriture du scénario…'); setError('');
    try {
      const textKeys = Object.fromEntries(apiKeys.filter(k => ['gemini', 'openrouter', 'mistral', 'groq'].includes(k.provider) && k.key?.trim()).map(k => [k.provider, k.key.trim()]));
      const parsed = manualDescription
        ? parseToonStory(await runFreeTextModel({ systemInstruction: 'Tu es scénariste de comédies courtes. Réponds uniquement en français et en JSON valide.', content: storyRequest(idea, dialogue, style, description).replace('Image jointe : inspire-toi des détails réellement visibles du personnage et de sa tenue.', 'Aucune image jointe : utilise uniquement la description fournie.'), maxOutputTokens: 2500, apiKeys: textKeys, signal: AbortSignal.timeout(90000) }))
        : await requestToonStory({ image, idea, dialogue, style, description, apiKeys: textKeys, signal: AbortSignal.timeout(90000) });
      setStory(parsed); setStoryStyle(style); reset(); setVoiceFiles(Array(6).fill(undefined)); setActiveIndex(0); setShowFinal(false); setResult(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Erreur de scénario.'); }
    finally { setBusy(''); }
  };
  const importImage = (file?: File) => {
    if (!file) return;
    if (story && !window.confirm('Changer l’image effacera le scénario et les clips de cette page. Continuer ?')) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type) || file.size > 2 * 1024 * 1024) { setError('Choisissez une image PNG, JPEG, WebP ou GIF de 2 Mo maximum.'); return; }
    const reader = new FileReader(); reader.onload = () => { setImage(String(reader.result)); setImageName(file.name); setStory(null); reset(); setVoiceFiles(Array(6).fill(undefined)); setResult(null); setShowFinal(false); setError(''); }; reader.onerror = () => setError('Impossible de lire cette image.'); reader.readAsDataURL(file);
  };
  const generate = async (indices: number[]) => {
    if (!story || !key || !image) { setError('Une image de référence et une clé Agnes dans le coffre API sont nécessaires.'); return; }
    setError(''); setBusy('Génération des séquences…');
    try {
      for (const i of indices) {
        if (!alive.current) break;
        let current = slotsRef.current[i];
        if (current.url || current.file) continue;
        if (current.status === 'Création incertaine' || current.status === 'Échec fournisseur') throw new Error(`Séquence ${i + 1} : vérifiez la tâche auprès du fournisseur avant de réinitialiser et relancer.`);
        setActiveIndex(i); setShowFinal(false); setBusy(`Séquence ${i + 1}/6 : génération ou suivi…`);
        if (!current.taskId) {
          let response: Response;
          try { response = await fetch('/api/media/generate-video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: scenePrompt(story, i, storyStyle), mode: 'reference', images: [image], seconds: '10', size: '720P', aspectRatio: '9:16', engine: 'agnes-video', model: 'agnes-video-2.5-flash', customApiKey: key }), signal: AbortSignal.timeout(60000) }); } catch { patch(i, { status: 'Création incertaine' }); throw new Error(`La réponse de création de la séquence ${i + 1} est inconnue. Vérifiez votre compte fournisseur avant toute nouvelle tentative.`); }
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !data.ok) { if (response.status >= 500) patch(i, { status: 'Création incertaine' }); throw new Error(data.error || `Échec de création de la séquence ${i + 1} (HTTP ${response.status}).`); }
          if (!data.videoId && !data.taskId && !data.videoUrl) throw new Error('Le fournisseur n’a renvoyé ni vidéo ni identifiant.');
          patch(i, { taskId: data.videoId || data.taskId, url: data.videoUrl, status: data.videoUrl ? 'Terminée' : 'En cours' });
          current = slotsRef.current[i];
        }
        if (!current.url && current.taskId) {
          const until = Date.now() + 15 * 60 * 1000;
          while (Date.now() < until && alive.current) {
            await wait(5000);
            const response = await fetch(`/api/media/agnes-video/status?video_id=${encodeURIComponent(current.taskId)}&model=agnes-video-2.5-flash`, { headers: { 'x-api-key': key }, signal: AbortSignal.timeout(20000) });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || !data.ok) throw new Error(data.error || 'Suivi indisponible. Relancez le suivi sans recréer la tâche.');
            const status = String(data.status || '').toLowerCase();
            if (['failed', 'error', 'cancelled'].includes(status)) { patch(i, { status: 'Échec fournisseur' }); throw new Error(`La séquence ${i + 1} a échoué chez le fournisseur. Identifiant conservé : ${current.taskId}.`); }
            if (data.videoUrl) { patch(i, { url: data.videoUrl, status: 'Terminée' }); break; }
          }
          if (!alive.current) break;
          if (!slotsRef.current[i].url) throw new Error(`Suivi interrompu pour la séquence ${i + 1}. Relancez pour reprendre la tâche existante.`);
        }
        // Certains hébergeurs vidéo interdisent CORS : l'import manuel reste possible.
        try {
          const url = slotsRef.current[i].url!;
          const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
          if (!res.ok) throw new Error('Téléchargement refusé');
          const blob = await res.blob();
          if (!blob.type.startsWith('video/')) throw new Error('Format non vidéo');
          patch(i, { file: new File([blob], `sequence-${i + 1}.mp4`, { type: blob.type }) });
        } catch { patch(i, { status: 'Terminée — téléchargez puis importez le clip si nécessaire' }); }
      }
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Génération interrompue.'); }
    finally { if (alive.current) setBusy(''); }
  };
  const montage = async () => {
    setBusy('Préparation du montage…'); setError(''); setResult(null);
    try { const output = await exportToonMontage(slots.map(s => s.file!), i => setBusy(`Montage en cours : séquence ${i + 1}/6`), voiceFiles); setResult(output); setShowFinal(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Échec du montage.'); }
    finally { setBusy(''); }
  };
  const listen = () => {
    if (!story || !('speechSynthesis' in window)) return;
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
    const utterance = new SpeechSynthesisUtterance(story.scenes[activeIndex].dialogue);
    utterance.lang = 'fr-FR'; utterance.voice = voices.find(v => v.name === voiceName) || voices[0] || null;
    utterance.onend = () => setSpeaking(false); utterance.onerror = () => setSpeaking(false);
    setSpeaking(true); window.speechSynthesis.speak(utterance);
  };
  const ready = slots.filter(s => !!s.file).length;
  const active = story?.scenes[activeIndex];
  const sceneSlot = slots[activeIndex];
  return <div className="mx-auto max-w-7xl px-3 sm:px-6 pb-10 text-slate-100">
    <div className="overflow-hidden rounded-3xl border border-purple-500/25 bg-[#13101f] shadow-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-900/50 bg-[#120f1e] px-5 py-4">
        <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-500 to-rose-500"><Clapperboard className="h-5 w-5 text-white" /></div><div><h2 className="text-lg font-black text-white">ToonViral · Histoire 60 s</h2><p className="text-xs text-purple-300">Dessin animé pour TikTok & Instagram · vertical 9:16</p></div></div>
        <span className="rounded-full border border-purple-500/30 bg-purple-950/50 px-3 py-1 text-xs text-purple-200">{ready}/6 clips disponibles pour le montage</span>
      </header>
      {error && <div role="alert" className="border-b border-rose-800 bg-rose-950/80 px-5 py-3 text-sm text-rose-200">{error} <button type="button" onClick={() => setError('')} className="ml-2 underline">Fermer</button></div>}
      {busy && <p role="status" className="border-b border-purple-800/50 bg-purple-950/50 px-5 py-2 text-sm text-amber-200">{busy}</p>}
      <div className="grid lg:h-[min(82vh,920px)] lg:min-h-[560px] lg:grid-cols-[minmax(0,1fr)_minmax(390px,520px)]">
        <main className="flex min-h-[460px] flex-col items-center justify-center bg-[#07060c] p-4 lg:min-h-0 lg:overflow-y-auto">
          <div className="relative flex aspect-[9/16] w-full max-w-[280px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-purple-700/40 bg-[#171322] shadow-2xl lg:max-w-[min(460px,39vh)]">
            {showFinal && resultUrl ? <video key={resultUrl} src={resultUrl} controls playsInline className="h-full w-full object-contain" aria-label="Aperçu du montage final" />
              : previewUrls[activeIndex] ? <video key={previewUrls[activeIndex]} src={previewUrls[activeIndex]} controls playsInline className="h-full w-full object-contain" aria-label={`Aperçu de la séquence ${activeIndex + 1}`} />
              : image ? <div className="p-6 text-center"><img src={image} alt="Personnage de référence" className="mx-auto max-h-64 rounded-xl object-contain" /><p className="mt-3 text-xs text-purple-200">Image de référence · sélectionnez une séquence pour prévisualiser son clip</p></div>
              : <div className="max-w-[250px] p-6 text-center"><div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-purple-700/50 bg-purple-950/70"><Smartphone className="h-8 w-8 text-purple-400" /></div><p className="text-sm font-bold text-white">Zone de prévisualisation TikTok</p><p className="mt-2 text-xs leading-relaxed text-slate-400">Importez une image pour débuter la conception de votre dessin animé.</p></div>}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {story && <button type="button" onClick={() => setShowFinal(false)} className={secondary}>Séquence {activeIndex + 1}</button>}
            {result && <><button type="button" onClick={() => setShowFinal(true)} className={secondary}>Voir le montage</button><button type="button" className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500" onClick={() => download(result.blob, `histoire-virale.${result.extension}`)}><Download className="inline h-4 w-4 mr-1" />Exporter .{result.extension}</button></>}
          </div>
        </main>
        <aside aria-label="Création de l’histoire" className="space-y-4 border-t border-purple-900/40 bg-[#13101f] p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:border-l lg:border-t-0">
          <section className="space-y-3 rounded-2xl border border-purple-900/50 bg-[#1a1628] p-4"><h3 className="text-sm font-bold text-white"><span className="mr-2 text-amber-300">01</span> Image de référence</h3>
            <label className="block cursor-pointer rounded-xl border-2 border-dashed border-purple-700/50 bg-purple-950/30 p-4 text-center text-xs text-purple-200 hover:border-amber-400 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-400/50">
              {image ? <div className="flex items-center gap-3 text-left"><img src={image} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" /><span className="min-w-0 flex-1"><span className="block truncate font-bold text-white">{imageName || 'Personnage principal'}</span><span className="mt-1 block text-slate-400">Image de référence chargée</span></span><span className="rounded-lg bg-purple-800/50 px-3 py-2 font-bold">Changer</span></div> : <><Upload className="mx-auto mb-2 h-5 w-5" /><span className="block font-bold text-white">Choisir une image de référence</span><span className="mt-1 block text-slate-400">Depuis votre appareil · 2 Mo maximum</span></>}
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={!!busy} onChange={e => { importImage(e.target.files?.[0]); e.currentTarget.value = ''; }} className="sr-only" />
            </label>
            <p className="text-xs leading-relaxed text-slate-400">L’image sera envoyée au scénariste vision et au fournisseur vidéo. Le respect du personnage n’est pas garanti.</p>
          </section>
          <section className="space-y-4 rounded-2xl border border-purple-900/50 bg-[#1a1628] p-4"><h3 className="text-sm font-bold text-white"><span className="mr-2 text-amber-300">02</span> Style cartoon & idée de pitch</h3>
            <fieldset disabled={!!busy}><legend className="mb-2 text-xs font-semibold text-slate-300">Style de dessin animé</legend><div className="grid grid-cols-2 gap-2">{STYLES.map(item => <button type="button" key={item.name} aria-pressed={style === item.name} onClick={() => setStyle(item.name)} className={`rounded-xl border p-3 text-left ${style === item.name ? 'border-amber-400 bg-amber-500/10' : 'border-purple-900/60 bg-purple-950/30 hover:bg-purple-900/30'}`}><span className="block text-xs font-bold text-white">{item.name}</span><span className="mt-1 block text-[11px] text-slate-400">{item.description}</span></button>)}</div></fieldset>
            <div><p className="mb-2 text-xs font-semibold text-slate-300">Thèmes comiques à explorer</p><div className="flex flex-wrap gap-1.5">{THEMES.map(([name, pitch]) => <button type="button" key={name} disabled={!!busy} onClick={() => setIdea(pitch)} className="rounded-lg border border-purple-800/50 bg-purple-950/50 px-2 py-1 text-xs text-purple-200 hover:bg-purple-800/50">{name}</button>)}</div></div>
            <label className="block text-xs font-semibold text-slate-300">Idée d’histoire (adaptée aux 6 séquences)<textarea value={idea} disabled={!!busy} onChange={e => setIdea(e.target.value)} className={`${field} mt-2 block min-h-20`} placeholder="Le personnage déclenche une série de catastrophes…" /></label>
            <label className="block text-xs font-semibold text-slate-300">Idée de dialogue / punchlines en français<textarea value={dialogue} disabled={!!busy} onChange={e => setDialogue(e.target.value)} className={`${field} mt-2 block min-h-20`} placeholder="Répliques ironiques, chute inattendue…" /></label>
            <label className="block text-xs font-semibold text-slate-300">Précisions sur le personnage {manualDescription ? '(obligatoire)' : '(facultatif)'}<textarea value={description} disabled={!!busy} onChange={e => setDescription(e.target.value)} className={`${field} mt-2 block`} placeholder="Tenue, accessoires, nom…" /></label>
            <label className="flex gap-2 text-xs text-slate-300"><input type="checkbox" checked={manualDescription} disabled={!!busy} onChange={e => setManualDescription(e.target.checked)} /> Écrire sans analyser l’image, à partir de ma description</label>
            {voices.length > 0 && <label className="block text-xs font-semibold text-slate-300">Voix française pour écouter les dialogues
              <select value={voiceName} onChange={e => setVoiceName(e.target.value)} className={`${field} mt-2 block`}><option value="">Voix française par défaut</option>{voices.map(v => <option value={v.name} key={`${v.name}-${v.lang}`}>{v.name} ({v.lang})</option>)}</select>
              <span className="mt-1 block font-normal text-slate-400">Aperçu uniquement ; cette voix n’est pas automatiquement ajoutée à l’export.</span>
            </label>}
            <button type="button" disabled={!!busy || !image || !idea.trim() || (manualDescription && !description.trim())} onClick={createStory} className={`${button} w-full bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600`}><Sparkles className="inline h-4 w-4 mr-2" />{story ? 'Réécrire l’histoire 60 s' : 'Écrire l’histoire 60 s'}</button>
            <p className="text-xs leading-relaxed text-slate-400">{manualDescription ? 'Le scénario est écrit sans voir l’image.' : 'Le scénario nécessite un modèle vision compatible dans la cascade gratuite de Nexus.'} Les résultats doivent être vérifiés : français, voix, raccords et absence de texte parasite ne peuvent pas être garantis.</p>
          </section>
          {story && active && <section className="space-y-4 rounded-2xl border border-purple-900/50 bg-[#1a1628] p-4"><div><h3 className="text-sm font-bold text-white"><span className="mr-2 text-amber-300">03</span>{story.titre}</h3><p className="mt-2 text-xs text-purple-200">Personnage : {story.personnage} · {storyStyle}</p></div>
            <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-slate-300">Séquences · 6 × 10 s</p><button type="button" disabled={!!busy || !key || !image} onClick={() => generate([0,1,2,3,4,5])} className="text-xs font-bold text-amber-300 disabled:opacity-40">Générer / reprendre tout</button></div>
            <div className="grid grid-cols-6 gap-1">{story.scenes.map((_, i) => <button type="button" key={i} onClick={() => { setActiveIndex(i); setShowFinal(false); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); setSpeaking(false); }} aria-pressed={activeIndex === i && !showFinal} aria-label={`Séquence ${i + 1} : ${TOON_PHASES[i]}`} className={`rounded-xl border p-2 text-center ${activeIndex === i && !showFinal ? 'border-amber-400 bg-amber-500/15' : 'border-purple-800/50 bg-purple-950/30'}`}><span className="block text-[10px] text-slate-400">{i * 10}s</span><span className="block text-xs font-bold">#{i + 1}</span>{slots[i].file ? <CheckCircle2 className="mx-auto mt-1 h-3 w-3 text-emerald-400" /> : <span className="mx-auto mt-1 block h-2 w-2 rounded-full bg-slate-600" />}</button>)}</div>
            <article className="space-y-3 rounded-xl border border-purple-800/50 bg-purple-950/30 p-3"><h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">Séquence {activeIndex + 1} · {TOON_PHASES[activeIndex]} · {activeIndex * 10}–{(activeIndex + 1) * 10} s</h4>
              {(['action', 'dialogue', 'raccord'] as const).map(name => <label key={name} className="block text-xs text-purple-200">{name === 'action' ? 'Action visuelle' : name === 'dialogue' ? 'Dialogue en français' : 'Raccord avec la suite'}<textarea className={`${field} mt-1 block`} value={active[name]} disabled={!!busy} onChange={e => setStory({ ...story, scenes: story.scenes.map((s, n) => n === activeIndex ? { ...s, [name]: e.target.value } : s) })} /></label>)}
              <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={listen} disabled={!voices.length || !active.dialogue} className={secondary}>{speaking ? <Square className="inline h-3 w-3 mr-1" /> : <Volume2 className="inline h-3 w-3 mr-1" />}{speaking ? 'Arrêter' : 'Écouter la réplique'}</button></div>
              <p className="text-[11px] text-slate-400">L’écoute utilise la voix du navigateur : elle n’est pas enregistrée dans la vidéo. Pour ajouter une voix au montage, importez un fichier audio ci-dessous.</p>
              <details className="text-xs text-slate-400"><summary className="cursor-pointer">Voir les instructions vidéo</summary><pre className="mt-2 whitespace-pre-wrap font-sans">{scenePrompt(story, activeIndex, storyStyle)}</pre></details>
              <div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={!!busy || !key || !image || !!sceneSlot.url || !!sceneSlot.file} onClick={() => generate([activeIndex])}>{sceneSlot.taskId ? 'Reprendre le suivi' : 'Générer cette séquence'}</button>{sceneSlot.url && <a className={secondary} href={sceneSlot.url} target="_blank" rel="noreferrer">Ouvrir / enregistrer le clip</a>}{sceneSlot.file && <button type="button" className={secondary} onClick={() => download(sceneSlot.file!, sceneSlot.file!.name)}><Download className="inline h-3 w-3 mr-1" />Enregistrer le clip</button>}</div>
              {sceneSlot.status && <p className="text-xs text-slate-400">{sceneSlot.status}</p>}
              {['Création incertaine', 'Échec fournisseur'].includes(sceneSlot.status || '') && <button type="button" disabled={!!busy} className={secondary} onClick={() => { if (window.confirm('Vérifiez auprès du fournisseur que la tâche ne fonctionne plus. Réinitialiser pour autoriser une nouvelle requête ?')) patch(activeIndex, { taskId: undefined, status: undefined }); }}>Réinitialiser cette tâche</button>}
              <label className="block text-xs text-slate-300">Importer ou remplacer le clip (10 s minimum)<input key={`video-${activeIndex}`} type="file" accept="video/*" disabled={!!busy} className="mt-2 block w-full text-xs" onChange={e => { const file = e.target.files?.[0]; if (file) { patch(activeIndex, { file }); setResult(null); } }} /></label>
              <label className="block text-xs text-slate-300">Voix ou son supplémentaire (facultatif, 10 s maximum)<input key={`audio-${activeIndex}`} type="file" accept="audio/*" disabled={!!busy} className="mt-2 block w-full text-xs" onChange={e => { const file = e.target.files?.[0]; setVoiceFiles(prev => prev.map((v, i) => i === activeIndex ? file : v)); setResult(null); }} /></label>
              {voiceFiles[activeIndex] && <p className="text-xs text-emerald-300">Audio : {voiceFiles[activeIndex]?.name} <button type="button" className="underline" disabled={!!busy} onClick={() => { setVoiceFiles(prev => prev.map((v, i) => i === activeIndex ? undefined : v)); setResult(null); }}>Retirer</button></p>}
            </article>
            <p className="text-xs leading-relaxed text-amber-200">Agnes Video Flash nécessite une clé Agnes et peut refuser l’image ou générer sans son. Les requêtes consomment du quota. Les tâches et clips de cette page ne sont pas sauvegardés après fermeture.</p>
            {!key && <p className="text-xs text-amber-200">Ajoutez une clé Agnes dans le Coffre API, ou importez vos propres clips.</p>}
            <p className="text-xs text-slate-400">Les modifications du scénario s’appliquent uniquement aux futures générations. Réécrire l’histoire remplace les clips de cette page.</p>
            <div className="space-y-3 border-t border-purple-900/50 pt-4"><div className="flex justify-between text-xs font-bold"><span>04 · Montage & export</span><span className="text-emerald-300">{ready}/6 clips</span></div><p className="text-xs leading-relaxed text-slate-400">Les 10 premières secondes de chaque clip sont assemblées dans l’ordre, recadrées en 9:16, avec leur son et les voix importées. Aucun texte ou prompt n’est ajouté.</p><p className="text-xs text-amber-200">Montage en temps réel : gardez la page active environ une minute. La durée peut varier légèrement. MP4 si disponible, sinon WebM.</p><button type="button" className={`${button} w-full`} disabled={!!busy || ready !== 6} onClick={montage}><Film className="inline h-4 w-4 mr-2" />Assembler les six clips</button>{result && <button type="button" className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white" onClick={() => download(result.blob, `histoire-virale.${result.extension}`)}><Download className="inline h-4 w-4 mr-2" />Exporter la vidéo .{result.extension}</button>}</div>
          </section>}
        </aside>
      </div>
    </div>
  </div>;
}
