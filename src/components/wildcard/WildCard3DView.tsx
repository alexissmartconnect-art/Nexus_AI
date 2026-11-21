import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyStepEvent,
  initialSteps,
  runWildcard,
  stepProgress,
  type WildcardEvent,
} from '../../lib/wildcard/client';
import { compareProfiles } from '../../lib/wildcard/compare';
import { exportCardPng, exportProfilePdf, exportProfilePng } from '../../lib/wildcard/exports';
import { downloadDataUrl, generateDossierInfographic } from '../../lib/wildcard/infographic';
import { formatAnalysisDateFr } from '../../lib/wildcard/analytics';
import { FICTIONAL_PRESETS } from '../../lib/wildcard/presets';
import { pullWildcardCloud, pushWildcardCloud } from '../../lib/wildcard/cloud';
import { libraryStats, loadLibrary, removeLibraryEntry, upsertLibraryEntry } from '../../lib/wildcard/library';
import { attachPhotoToProfile, type PreparedPhoto } from '../../lib/wildcard/photo';
import { WildCardPhotoPicker } from './WildCardPhotoPicker';
import { WildCardRadar } from './WildCardRadar';
import { WildCardControversies } from './WildCardControversies';
import { WildCardVoiceover } from './WildCardVoiceover';
import { WildCardVideoTab } from './WildCardVideoTab';
import {
  FICTION_BANNER,
  IA_EVAL_LABEL,
  NOT_FOUND,
  REAL_PERSON_BANNER,
  STAT_LABELS,
  type CharacterCandidate,
  type CharacterMode,
  type WildCardLibraryEntry,
  type WildCardProfile,
  type WildCardStepState,
} from '../../lib/wildcard/types';

const Card3D = React.lazy(() => import('./WildCardCard3D').then((m) => ({ default: m.WildCardCard3D })));

type Section = 'dashboard' | 'create' | 'dossier' | 'library' | 'compare';

const MODE_LABEL: Record<CharacterMode, string> = {
  real: 'Réel',
  historical: 'Historique',
  fictional: 'Fiction',
};

const LEGAL_LABEL: Record<string, string> = {
  allegation: 'Accusation',
  proceeding: 'Procédure',
  conviction: 'Condamnation',
  decision: 'Décision',
  acquittal: 'Acquittement',
  none_found: 'Non trouvé',
};

interface Props {
  apiKeys?: import('../../types').ApiKeyRecord[];
  userId?: string | null;
  onSendToNotes?: (title: string, content: string) => void;
  onNavigateTab?: (tab: string) => void;
}

type DossierTab = 'overview' | 'radar' | 'controversies' | 'script' | 'video';

const DOSSIER_TABS: Array<{ id: DossierTab; label: string }> = [
  { id: 'overview', label: 'Vue d’ensemble' },
  { id: 'radar', label: 'Radar de compétences' },
  { id: 'controversies', label: 'Controverses' },
  { id: 'script', label: 'Script voix off' },
  { id: 'video', label: 'Vidéo' },
];

function Banner({ profile }: { profile: WildCardProfile }) {
  return (
    <div className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${profile.isFiction ? 'border-violet-400/40 bg-violet-500/10 text-violet-100' : 'border-amber-400/30 bg-amber-500/10 text-amber-100'}`}>
      {profile.isFiction ? FICTION_BANNER : REAL_PERSON_BANNER}
      {profile.staleWarning && !profile.isFiction ? ' La recherche web n’a pas pu être faite : certaines informations peuvent ne pas être à jour.' : ''}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  const missing = !value || value === NOT_FOUND;
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-cyan-400/80">{label}</div>
      <div className={`text-sm ${missing ? 'italic text-zinc-500' : 'text-zinc-100'}`}>{missing ? NOT_FOUND : value}</div>
    </div>
  );
}

export const WildCard3DView: React.FC<Props> = ({ apiKeys, userId = null, onSendToNotes, onNavigateTab }) => {
  const [section, setSection] = useState<Section>('dashboard');
  const [entries, setEntries] = useState<WildCardLibraryEntry[]>(() => loadLibrary(userId));
  const [mode, setMode] = useState<CharacterMode>('fictional');
  const [query, setQuery] = useState('');
  const [draftPhoto, setDraftPhoto] = useState<PreparedPhoto | null>(null);
  const [steps, setSteps] = useState<WildCardStepState[]>(initialSteps);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CharacterCandidate[]>([]);
  const [profile, setProfile] = useState<WildCardProfile | null>(null);
  const [dossierTab, setDossierTab] = useState<DossierTab>('overview');
  const [paid, setPaid] = useState<{ message: string; token?: string } | null>(null);
  const [leftId, setLeftId] = useState('');
  const [rightId, setRightId] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const dossierRef = useRef<HTMLDivElement>(null);
  const captureRef = useRef<() => string | null>(() => null);
  const onCaptureReady = useCallback((fn: () => string | null) => { captureRef.current = fn; }, []);

  useEffect(() => {
    setEntries(loadLibrary(userId));
    if (!userId) return;
    let cancelled = false;
    void pullWildcardCloud(userId).then((list) => { if (!cancelled) setEntries(list); });
    return () => { cancelled = true; };
  }, [userId]);

  const geminiKey = useMemo(() => {
    const rec = (apiKeys || []).find((k) => ['gemini', 'google'].includes(String(k.provider || '').toLowerCase()) && k.key?.trim());
    return rec?.key?.trim() || '';
  }, [apiKeys]);
  const stats = useMemo(() => libraryStats(entries), [entries]);
  const recent = entries.slice(0, 6);
  const progress = stepProgress(steps);

  const applyDraftPhoto = (next: WildCardProfile, photo = draftPhoto): WildCardProfile => {
    if (!photo) return next;
    return attachPhotoToProfile(next, photo);
  };

  const persist = (next: WildCardProfile) => {
    setProfile(next);
    setEntries((prev) => {
      const list = upsertLibraryEntry(userId, prev, next);
      if (userId) void pushWildcardCloud(userId, list);
      return list;
    });
    setSection('dossier');
  };

  const startRun = async (opts?: { candidateId?: string; confirmedName?: string; paidConfirmToken?: string }) => {
    const q = query.trim();
    if (q.length < 2) {
      setError('Indique au moins un nom ou une description.');
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setRunning(true);
    setError(null);
    setPaid(null);
    setCandidates([]);
    setSteps(initialSteps());
    try {
      const last = await runWildcard({
        mode,
        query: q,
        candidateId: opts?.candidateId,
        confirmedName: opts?.confirmedName,
        apiKeys,
        paidConfirmToken: opts?.paidConfirmToken,
        signal: ac.signal,
        onEvent: (event: WildcardEvent) => {
          if (event.type === 'step') setSteps((prev) => applyStepEvent(prev, event));
        },
      });
      if (last.type === 'candidates') {
        setCandidates(last.candidates);
      } else if (last.type === 'profile') {
        persist(applyDraftPhoto(last.profile));
      } else if (last.type === 'paid') {
        setPaid({ message: last.message, token: last.paid?.confirmToken });
      } else if (last.type === 'error') {
        setError(last.message);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') setError('Génération arrêtée.');
      else setError(err instanceof Error ? err.message : 'La création du dossier a échoué.');
    } finally {
      setRunning(false);
    }
  };

  const openEntry = (entry: WildCardLibraryEntry) => {
    setProfile(entry.profile);
    setDossierTab('overview');
    setSection('dossier');
  };

  const handleExport = async (kind: 'png' | 'pdf' | 'card' | 'infographic') => {
    if (!profile) return;
    setExporting(kind);
    try {
      if (kind === 'png' && dossierRef.current) await exportProfilePng(dossierRef.current, profile.identity.fullName.value);
      if (kind === 'card') {
        const url = captureRef.current?.();
        if (!url) throw new Error('La carte 3D n’est pas prête.');
        await exportCardPng(url, profile.identity.fullName.value);
      }
      if (kind === 'pdf') await exportProfilePdf(profile, captureRef.current?.() || null);
      if (kind === 'infographic') {
        const url = await generateDossierInfographic(profile);
        downloadDataUrl(url, 'wildcard-fiche-biometrique.png');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export impossible.');
    } finally {
      setExporting(null);
    }
  };

  const navBtn = (id: Section, label: string) => (
    <button
      type="button"
      onClick={() => setSection(id)}
      className={`min-h-11 rounded-xl px-3 py-2 text-xs font-semibold uppercase tracking-wide ${section === id ? 'bg-cyan-400 text-black' : 'bg-white/5 text-zinc-200 hover:bg-white/10'}`}
    >
      {label}
    </button>
  );

  const left = entries.find((e) => e.id === leftId)?.profile || null;
  const right = entries.find((e) => e.id === rightId)?.profile || null;
  const cmp = left && right ? compareProfiles(left, right) : null;

  return (
    <div className="wildcard-root flex h-full min-h-0 flex-col bg-zinc-950 text-zinc-100">
      <header className="flex flex-col gap-3 border-b border-cyan-500/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-[0.3em] text-cyan-400">Nexus · Outil</div>
          <h1 className="text-lg font-semibold text-white">Wild Card 3D</h1>
          <p className="text-xs text-zinc-400">Moteur d’intelligence de personnages — dossiers sourcés et carte holographique</p>
        </div>
        <nav className="flex flex-wrap gap-2">{navBtn('dashboard', 'Accueil')}{navBtn('create', 'Créer')}{navBtn('library', 'Bibliothèque')}{navBtn('compare', 'Comparer')}{profile ? navBtn('dossier', 'Dossier') : null}</nav>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {section === 'dashboard' && (
          <div className="mx-auto flex max-w-5xl flex-col gap-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Profils', stats.total],
                ['Réels', stats.byMode.real],
                ['Historiques', stats.byMode.historical],
                ['Fiction', stats.byMode.fictional],
              ].map(([label, n]) => (
                <div key={String(label)} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="text-[10px] uppercase tracking-wider text-cyan-400">{label}</div>
                  <div className="mt-1 text-2xl font-semibold">{n}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="min-h-11 rounded-xl bg-cyan-400 px-4 text-sm font-semibold text-black" onClick={() => setSection('create')}>Nouveau dossier</button>
            </div>
            <h2 className="text-sm font-semibold text-cyan-200">Récents</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recent.length === 0 && <p className="text-sm text-zinc-500">Aucun profil pour l’instant. Crée-en un pour commencer.</p>}
              {recent.map((e) => (
                <button key={e.id} type="button" onClick={() => openEntry(e)} className="rounded-2xl border border-white/10 bg-white/5 p-4 text-left hover:border-cyan-400/40">
                  <div className="flex items-center gap-3">
                    {e.profile.physical.portraitUrl && e.profile.physical.portraitUrl !== 'local' ? (
                      <img src={e.profile.physical.portraitUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs text-zinc-400">{e.name.slice(0, 2).toUpperCase()}</div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-cyan-400">{MODE_LABEL[e.mode]}</div>
                      <div className="mt-1 font-medium">{e.name}</div>
                      <div className="text-xs text-zinc-400">{e.occupation}</div>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {section === 'create' && (
          <div className="mx-auto flex max-w-2xl flex-col gap-4">
            <div className="grid grid-cols-3 gap-2">
              {(['real', 'historical', 'fictional'] as CharacterMode[]).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} className={`min-h-11 rounded-xl border px-2 text-sm ${mode === m ? 'border-cyan-400 bg-cyan-400/15 text-cyan-100' : 'border-white/10 bg-white/5'}`}>
                  {MODE_LABEL[m]}
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-400">
              {mode === 'fictional' ? 'Création libre d’un personnage imaginaire, clairement marqué « fiction ».' : 'Enquête documentaire : chaque fait doit avoir une source. Rien n’est inventé.'}
            </p>
            <label className="text-sm">
              Nom ou description
              <textarea
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                rows={4}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/40 p-3 text-sm text-white outline-none ring-cyan-400/40 focus:ring-2"
                placeholder={mode === 'fictional' ? 'Ex. Lyra Voss, capitaine d’un vaisseau d’exploration' : 'Ex. Marie Curie, physicienne'}
              />
            </label>
            <WildCardPhotoPicker photo={draftPhoto} onPhoto={setDraftPhoto} disabled={running} />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={running} onClick={() => void startRun()} className="min-h-11 rounded-xl bg-cyan-400 px-5 text-sm font-semibold text-black disabled:opacity-60">
                {running ? 'Enquête en cours…' : 'Créer le dossier'}
              </button>
              {running && (
                <button type="button" onClick={() => abortRef.current?.abort()} className="min-h-11 rounded-xl border border-red-400/40 px-4 text-sm text-red-200">Arrêter</button>
              )}
            </div>
            {(running || steps.some((s) => s.status !== 'pending')) && (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className="mb-2 flex items-center justify-between text-xs text-cyan-200">
                  <span>Progression réelle</span>
                  <span>{progress.done}/{progress.total} · {progress.percent} %</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-black/50">
                  <div className="h-full bg-cyan-400 transition-all" style={{ width: `${progress.percent}%` }} />
                </div>
                <ul className="mt-3 space-y-1 text-xs">
                  {steps.map((s) => (
                    <li key={s.id} className="flex justify-between gap-2">
                      <span>{s.label}</span>
                      <span className={s.status === 'error' ? 'text-red-300' : s.status === 'done' ? 'text-cyan-300' : 'text-zinc-500'}>
                        {s.status === 'pending' ? 'en attente' : s.status === 'running' ? 'en cours' : s.status === 'done' ? 'terminé' : s.status === 'skipped' ? 'ignoré' : 'erreur'}
                        {s.detail ? ` — ${s.detail}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {error && <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100">{error}</div>}
            {paid && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-sm text-amber-100">
                <p>{paid.message}</p>
                {paid.token && (
                  <button type="button" className="mt-2 min-h-11 rounded-xl bg-amber-300 px-4 text-sm font-semibold text-black" onClick={() => void startRun({ paidConfirmToken: paid.token })}>
                    Autoriser l’appel payant
                  </button>
                )}
              </div>
            )}
            {candidates.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <h2 className="text-sm font-semibold">Plusieurs personnes possibles — confirme l’identité</h2>
                <ul className="mt-3 space-y-2">
                  {candidates.map((c) => (
                    <li key={c.id}>
                      <button type="button" className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-left hover:border-cyan-400/40" onClick={() => void startRun({ candidateId: c.id, confirmedName: c.fullName })}>
                        <div className="font-medium">{c.fullName}</div>
                        <div className="text-xs text-zinc-400">{[c.occupation, c.nationality, c.lifespan, c.disambiguation].filter(Boolean).join(' · ')}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {section === 'dossier' && profile && (
          <div className="mx-auto flex max-w-6xl flex-col gap-3">
          <nav className="flex flex-wrap gap-2" data-testid="wildcard-dossier-tabs">
            {DOSSIER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDossierTab(tab.id)}
                className={`min-h-11 rounded-xl px-3 text-sm ${dossierTab === tab.id ? 'bg-cyan-400 font-semibold text-black' : 'border border-white/10 bg-white/5'}`}
              >
                {tab.label}
              </button>
            ))}
            <button type="button" className="min-h-11 rounded-xl border border-white/10 bg-white/5 px-3 text-sm" onClick={() => setSection('library')}>Bibliothèque</button>
          </nav>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(260px,0.9fr)]">
            <div ref={dossierRef} className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-zinc-950 p-4">
              {dossierTab === 'radar' && <WildCardRadar competencies={profile.competencies} />}
              {dossierTab === 'controversies' && <WildCardControversies profile={profile} />}
              {dossierTab === 'script' && <WildCardVoiceover profile={profile} geminiKey={geminiKey} />}
              {dossierTab === 'video' && <WildCardVideoTab profile={profile} onOpenStudio={onNavigateTab} />}
              {dossierTab === 'overview' && (
              <>
              <Banner profile={profile} />
              <div>
                <div className="text-[10px] uppercase tracking-[0.25em] text-cyan-400">{MODE_LABEL[profile.mode]}</div>
                <h2 className="text-2xl font-semibold text-white">{profile.identity.fullName.value}</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Autres noms" value={profile.identity.aliases.value} />
                <Field label="Naissance" value={profile.identity.dateOfBirth.value} />
                <Field label="Âge" value={profile.identity.age.value} />
                <Field label="Nationalité" value={profile.identity.nationality.value} />
                <Field label="Occupation" value={profile.identity.occupation.value} />
                <Field label="Fonction" value={profile.identity.currentFunction.value} />
                <Field label="Taille" value={profile.physical.height.value} />
                <Field label="Poids" value={profile.physical.weight.value} />
                <Field label="Posture" value={profile.physical.posture.value} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 text-sm">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">Code de classification (décoratif)</div>
                  <div className="font-mono text-cyan-200">{profile.classificationCode}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">Niveau d’habilitation (décoratif)</div>
                  <div className="text-zinc-200">{profile.securityClearance}</div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">Date d’analyse</div>
                  <div className="text-zinc-200">{formatAnalysisDateFr(profile.analysisDate) || profile.analysisDate}</div>
                </div>
              </div>
              <h3 className="text-sm font-semibold text-cyan-200">Profil psychologique</h3>
              <p className="text-[11px] uppercase tracking-wider text-amber-200">{IA_EVAL_LABEL}</p>
              <Field label="Archétype" value={profile.psychology.archetype.value || NOT_FOUND} />
              {profile.psychology.archetype.justification && <p className="text-xs text-zinc-400">{profile.psychology.archetype.justification}</p>}
              <Field label="Philosophie dominante" value={profile.psychology.philosophy.value || NOT_FOUND} />
              <Field label="Traduction simple" value={profile.psychology.philosophyTranslation.value || NOT_FOUND} />
              <h3 className="text-sm font-semibold text-cyan-200">Enquête documentaire</h3>
              <Field label="Biographie" value={profile.background.biography.value} />
              <Field label="Formation" value={profile.background.education.value} />
              <Field label="Parcours" value={profile.background.career.value} />
              <Field label="Événements" value={profile.background.majorEvents.value} />
              <Field label="Accomplissements" value={profile.background.achievements.value} />
              <h3 className="text-sm font-semibold text-cyan-200">Historique judiciaire</h3>
              <ul className="space-y-2 text-sm">
                {profile.legal.map((l, i) => (
                  <li key={`${l.kind}-${i}`} className="rounded-xl border border-white/10 bg-black/30 p-3">
                    <div className="text-[10px] uppercase tracking-wider text-amber-200">{LEGAL_LABEL[l.kind] || l.kind}</div>
                    <div>{l.summary}</div>
                    <div className="mt-1 text-xs text-zinc-400">{l.jurisdiction} · {l.decisionDate} · {l.finality}</div>
                  </li>
                ))}
              </ul>
              <h3 className="text-sm font-semibold text-cyan-200">Personnalité</h3>
              <Field label="Traits" value={profile.personality.dominantTraits.join(', ') || NOT_FOUND} />
              <Field label="Forces" value={profile.personality.strengths.join(', ') || NOT_FOUND} />
              <Field label="Faiblesses" value={profile.personality.weaknesses.join(', ') || NOT_FOUND} />
              <Field label="Communication" value={profile.personality.communicationStyle} />
              {profile.personality.caveats.length > 0 && <p className="text-xs text-amber-200">{profile.personality.caveats.join(' ')}</p>}
              <h3 className="text-sm font-semibold text-cyan-200">Indicateurs</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {profile.statistics.map((s) => (
                  <div key={s.key}>
                    <div className="flex justify-between text-xs"><span>{STAT_LABELS[s.key]}</span><span>{s.score === null ? 'n/d' : `${s.score}/100`}</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-black/50"><div className="h-full rounded-full bg-cyan-400" style={{ width: `${s.score ?? 0}%` }} /></div>
                    <div className="mt-1 text-[11px] text-zinc-500">{s.evidence}</div>
                  </div>
                ))}
              </div>
              <h3 className="text-sm font-semibold text-cyan-200">Synthèse</h3>
              <p className="text-sm leading-relaxed text-zinc-200">{profile.synthesis}</p>
              <h3 className="text-sm font-semibold text-cyan-200">Sources</h3>
              {profile.sources.length === 0 ? <p className="text-sm italic text-zinc-500">{NOT_FOUND}</p> : (
                <ul className="space-y-1 text-xs">
                  {profile.sources.map((s) => (
                    <li key={s.id}>
                      {s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="text-cyan-300 underline">{s.title || s.url}</a> : s.title}
                      <span className="text-zinc-500"> — {s.publisher}</span>
                    </li>
                  ))}
                </ul>
              )}
              {profile.missingFields.length > 0 && (
                <p className="text-xs text-zinc-500">Champs non trouvés : {profile.missingFields.join(', ')}</p>
              )}
              </>
              )}
            </div>
            <aside className="flex flex-col gap-3">
              <div className="min-h-[360px] rounded-2xl border border-cyan-500/20 bg-zinc-950 p-2">
                <React.Suspense fallback={<div className="flex h-80 items-center justify-center text-xs text-zinc-500">Chargement de la carte 3D…</div>}>
                  <Card3D profile={profile} className="h-[420px]" onCaptureReady={onCaptureReady} />
                </React.Suspense>
              </div>
              <WildCardPhotoPicker
                compact
                photo={draftPhoto && profile && draftPhoto.dataUrl === profile.physical.portraitUrl ? draftPhoto : null}
                previewUrl={profile.physical.portraitUrl && profile.physical.portraitUrl !== 'local' ? profile.physical.portraitUrl : null}
                onPhoto={(photo) => {
                  setDraftPhoto(photo);
                  if (!photo) {
                    persist({
                      ...profile,
                      physical: { ...profile.physical, portraitUrl: null, cardPalette: null, photoFocus: null, photoSource: 'none' },
                      updatedAt: new Date().toISOString(),
                    });
                    return;
                  }
                  persist(attachPhotoToProfile(profile, photo));
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="min-h-11 rounded-xl bg-cyan-400 px-3 text-sm font-semibold text-black disabled:opacity-60" disabled={!!exporting} onClick={() => void handleExport('png')}>{exporting === 'png' ? 'Export…' : 'Export PNG'}</button>
                <button type="button" className="min-h-11 rounded-xl bg-violet-400 px-3 text-sm font-semibold text-black disabled:opacity-60" disabled={!!exporting} onClick={() => void handleExport('pdf')}>{exporting === 'pdf' ? 'Export…' : 'Export PDF'}</button>
                <button type="button" className="min-h-11 rounded-xl border border-white/15 px-3 text-sm disabled:opacity-60" disabled={!!exporting} onClick={() => void handleExport('card')}>PNG de la carte</button>
                <button type="button" className="min-h-11 rounded-xl border border-cyan-400/40 px-3 text-sm disabled:opacity-60" disabled={!!exporting} onClick={() => void handleExport('infographic')}>{exporting === 'infographic' ? 'Export…' : 'Fiche biométrique PNG'}</button>
                {onSendToNotes && (
                  <button type="button" className="min-h-11 rounded-xl border border-white/15 px-3 text-sm" onClick={() => onSendToNotes(`Wild Card — ${profile.identity.fullName.value}`, profile.synthesis)}>
                    Envoyer aux notes
                  </button>
                )}
              </div>
            </aside>
          </div>
          </div>
        )}

        {section === 'library' && (
          <div className="mx-auto max-w-4xl">
            {entries.length === 0 && <p className="text-sm text-zinc-500">La bibliothèque de ce compte est vide.</p>}
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-cyan-200">Préréglages fiction</h3>
              <p className="mb-2 text-xs text-zinc-500">Aucun préréglage de personne réelle : les modèles d’origine mélangeaient des mensurations estimées non sourcées.</p>
              <ul className="grid gap-3 sm:grid-cols-2">
                {FICTIONAL_PRESETS.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4">
                    <button type="button" className="flex-1 text-left" onClick={() => { persist(e.profile); setDossierTab('overview'); }}>
                      <div className="text-[10px] uppercase tracking-wider text-violet-300">Fiction · préréglage</div>
                      <div className="font-medium">{e.name}</div>
                      <div className="text-xs text-zinc-400">{e.occupation}</div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {entries.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openEntry(e)}>
                    {e.profile.physical.portraitUrl && e.profile.physical.portraitUrl !== 'local' ? (
                      <img src={e.profile.physical.portraitUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs text-zinc-400">{e.name.slice(0, 2).toUpperCase()}</div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-cyan-400">{MODE_LABEL[e.mode]}{e.isFiction ? ' · fiction' : ''}</div>
                      <div className="font-medium">{e.name}</div>
                      <div className="text-xs text-zinc-400">{e.occupation}</div>
                    </div>
                  </button>
                  <button type="button" className="min-h-11 text-xs text-red-300" onClick={() => setEntries((prev) => { const list = removeLibraryEntry(userId, prev, e.id); if (userId) void pushWildcardCloud(userId, list); return list; })}>Supprimer</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {section === 'compare' && (
          <div className="mx-auto flex max-w-5xl flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Premier profil
                <select value={leftId} onChange={(e) => setLeftId(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3">
                  <option value="">Choisir…</option>
                  {entries.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
              <label className="text-sm">Second profil
                <select value={rightId} onChange={(e) => setRightId(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3">
                  <option value="">Choisir…</option>
                  {entries.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </label>
            </div>
            {!cmp && <p className="text-sm text-zinc-500">Choisis deux profils de ta bibliothèque pour les comparer.</p>}
            {cmp && left && right && (
              <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[left, right].map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                    {p.physical.portraitUrl && p.physical.portraitUrl !== 'local' ? (
                      <img src={p.physical.portraitUrl} alt="" className="h-16 w-16 rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-white/10 text-sm text-zinc-400">{p.identity.fullName.value.slice(0, 2).toUpperCase()}</div>
                    )}
                    <div>
                      <div className="font-medium">{p.identity.fullName.value}</div>
                      <div className="text-xs text-zinc-400">{p.identity.occupation.value}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto rounded-2xl border border-white/10">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="bg-white/5 text-cyan-200">
                    <tr><th className="p-3">Champ</th><th className="p-3">{left.identity.fullName.value}</th><th className="p-3">{right.identity.fullName.value}</th></tr>
                  </thead>
                  <tbody>
                    {[...cmp.identity, ...cmp.background, ...cmp.personality].map((row) => (
                      <tr key={row.key} className={row.differ ? 'bg-violet-500/10' : ''}>
                        <td className="p-3 text-xs uppercase tracking-wider text-zinc-400">{row.label}</td>
                        <td className="p-3 align-top">{row.left}</td>
                        <td className="p-3 align-top">{row.right}</td>
                      </tr>
                    ))}
                    {cmp.statistics.map((s) => (
                      <tr key={s.key}>
                        <td className="p-3 text-xs uppercase tracking-wider text-zinc-400">{s.label}</td>
                        <td className="p-3">{s.left === null ? 'n/d' : s.left}</td>
                        <td className="p-3">{s.right === null ? 'n/d' : s.right}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default WildCard3DView;
