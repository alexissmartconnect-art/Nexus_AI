import type { SiteAssetState } from './siteAssetStore';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { WebProjectFile, WebProjectRevision, WebFactoryMode } from './webStudioTypes';
import { WebLiveSandboxChat } from './WebLiveSandboxChat';
import { WebBuilderTab } from './WebBuilderTab';
import { WebClonerTab } from './WebClonerTab';
import { WebAuditorTab } from './WebAuditorTab';
import { WebPremiumReactGeneratorTab } from './WebPremiumReactGeneratorTab';
import { DEFAULT_STARTER_FILES } from './webStarter';
import { BTN_SECONDARY } from './webStudioUi';
import { getSiteAssets, setSiteAssets } from './siteAssetStore';
import { isStarterProject } from './webStarter';
import { loadWebProject, saveWebProject, webProjectStorageKey, type WebProjectKind, type WebProjectSnapshot } from './webProjectStorage';

interface WebFactoryStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  userId?: string | null;
  initialMode?: WebFactoryMode;
  /** `app` : créateur d'applis (sauvegarde séparée par compte, mêmes aperçu/export/historique). */
  kind?: WebProjectKind;
}

const TOOL_TITLES: Partial<Record<WebFactoryMode, string>> = {
  builder: 'Assistant de création guidé',
  cloner: 'Copier un site',
  auditor: 'Analyseur de projet',
  premium_generator: 'Site React 19 avec modules',
};

/**
 * Écran unique : le studio (Créer / Modifier / Exporter).
 * Les anciens outils s'ouvrent depuis « Plus d'outils », avec un bouton retour.
 * Le studio reste monté pendant qu'un outil est ouvert : rien n'est perdu.
 */
export const WebFactoryStudioView: React.FC<WebFactoryStudioViewProps> = ({ apiKeys = [], userId, initialMode = 'chat_sandbox', kind = 'site' }) => {
  const isApp = kind === 'app';
  const [currentMode, setCurrentMode] = useState<WebFactoryMode>(initialMode === 'export' ? 'chat_sandbox' : initialMode);
  const [projectFiles, setProjectFiles] = useState<WebProjectFile[]>(DEFAULT_STARTER_FILES);
  const [projectName, setProjectName] = useState<string>(isApp ? 'Mon appli' : 'Mon site');
  const [revisions, setRevisions] = useState<WebProjectRevision[]>([]);
  const [saveStatus, setSaveStatus] = useState<'loading' | 'saved' | 'saving' | 'error'>('loading');
  const [saveError, setSaveError] = useState('');
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [storageDisabled, setStorageDisabled] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const storageKey = webProjectStorageKey(userId, kind);
  const latest = useRef<WebProjectSnapshot | null>(null);
  const mounted = useRef(false);
  const generation = useRef(0);
  const pendingWrites = useRef(0);
  const storageVersion = useRef<string | null>(null);
  const restored = useRef<{ files: WebProjectFile[]; name: string; revisions: WebProjectRevision[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    mounted.current = true;
    setSaveStatus('loading');
    loadWebProject(storageKey).then((saved) => {
      if (cancelled) return;
      storageVersion.current = saved?.writeId ?? null;
      setSiteAssets(saved?.assets ?? null);
      if (saved) { restored.current = saved; setProjectFiles(saved.files); setProjectName(saved.name); setRevisions(saved.revisions); }
      setRestoreFailed(false); setSaveError(''); setSaveStatus('saved');
    }).catch((err) => {
      if (!cancelled) { setRestoreFailed(true); setSaveError(err instanceof Error ? err.message : 'Lecture impossible.'); setSaveStatus('error'); }
    });
    return () => { cancelled = true; mounted.current = false; };
  }, [storageKey, reloadKey]);

  // Ne jamais remplacer une sauvegarde par le projet vierge pendant le chargement.
  useEffect(() => {
    if (storageDisabled || saveStatus === 'loading' || restoreFailed || isStarterProject(projectFiles)) return;
    if (restored.current?.files === projectFiles && restored.current.name === projectName && restored.current.revisions === revisions) {
      restored.current = null;
      return;
    }
    restored.current = null;
    const snapshot = { files: projectFiles, name: projectName, revisions, assets: getSiteAssets() };
    latest.current = snapshot;
    const id = ++generation.current;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      if (latest.current === snapshot) latest.current = null;
      pendingWrites.current++;
      saveWebProject(storageKey, snapshot, storageVersion).then(() => {
        if (mounted.current && generation.current === id) { setSaveError(''); setSaveStatus('saved'); }
      }).catch((err) => {
        if (mounted.current && generation.current === id) { latest.current = snapshot; setSaveError(err instanceof Error ? err.message : 'Sauvegarde impossible.'); setSaveStatus('error'); }
      }).finally(() => { pendingWrites.current--; });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [projectFiles, projectName, revisions, storageKey, storageDisabled, restoreFailed]);

  useEffect(() => {
    const flush = () => {
      const snapshot = latest.current;
      if (snapshot) {
        latest.current = null;
        pendingWrites.current++;
        void saveWebProject(storageKey, snapshot, storageVersion).catch((err) => {
          if (mounted.current) { latest.current = snapshot; setSaveError(err instanceof Error ? err.message : 'Sauvegarde impossible.'); setSaveStatus('error'); }
        }).finally(() => { pendingWrites.current--; });
      }
    };
    const warn = (event: BeforeUnloadEvent) => { if (storageDisabled || latest.current || pendingWrites.current > 0) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('pagehide', flush); window.removeEventListener('beforeunload', warn); flush(); };
  }, [storageKey, storageDisabled]);

  const handleLoadProject = (newFiles: WebProjectFile[], name: string, assets: SiteAssetState | null = null) => {
    if (!isStarterProject(projectFiles) && !window.confirm('Remplacer le site actuel par ce projet ? Exporte d’abord un ZIP si tu veux le conserver.')) return;
    setSiteAssets(assets);
    setRevisions([]);
    setProjectFiles(newFiles);
    setProjectName(name);
    setCurrentMode('chat_sandbox');
  };

  const inStudio = currentMode === 'chat_sandbox';

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#080a14] text-white">
      {saveStatus === 'loading' ? <div role="status" className="p-4 text-sm text-zinc-300">Restauration du projet local…</div> : restoreFailed ? <div role="alert" className="space-y-3 p-4 text-sm text-red-200"><p>Impossible de restaurer le projet : {saveError}. La sauvegarde existante n’a pas été remplacée.</p><button className={BTN_SECONDARY} onClick={() => setReloadKey(n => n + 1)}>Réessayer</button> <button className={BTN_SECONDARY} onClick={() => { setSiteAssets(null); setStorageDisabled(true); setRestoreFailed(false); }}>Continuer sans sauvegarde locale</button></div> : <>
      <div role={saveStatus === 'error' ? 'alert' : 'status'} className={`shrink-0 px-4 py-1 text-xs ${saveStatus === 'error' ? 'bg-red-950 text-red-200' : 'bg-[#0d101c] text-zinc-400'}`}>{saveStatus === 'saving' ? 'Sauvegarde locale en cours…' : saveStatus === 'error' ? `Sauvegarde locale impossible : ${saveError}. Exporte ton site en ZIP pour le conserver.` : `Sauvegarde locale de ${isApp ? 'ton appli' : 'ton site'} sur cet appareil (par compte) · export ZIP recommandé`}{saveStatus === 'error' && !storageDisabled && <button className="ml-2 underline" onClick={() => setProjectFiles(f => [...f])}>Réessayer</button>}</div>
      {!inStudio && (
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-[#0d101c] px-4 py-2.5">
          <button onClick={() => setCurrentMode('chat_sandbox')} className={BTN_SECONDARY}>
            <ArrowLeft className="h-4 w-4" /> Retour à mon site
          </button>
          <span className="text-sm font-bold text-white">{TOOL_TITLES[currentMode] ?? 'Outil'}</span>
        </div>
      )}

      <div className={inStudio ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
        <WebLiveSandboxChat
          key={storageKey}
          files={projectFiles}
          onFilesChange={setProjectFiles}
          projectName={projectName}
          onProjectNameChange={setProjectName}
          revisions={revisions}
          onRevisionsChange={setRevisions}
          apiKeys={apiKeys}
          kind={kind}
          onOpenBuilder={isApp ? undefined : () => setCurrentMode('builder')}
          onOpenCloner={isApp ? undefined : () => setCurrentMode('cloner')}
          onOpenAuditor={isApp ? undefined : () => setCurrentMode('auditor')}
          onOpenPremiumGenerator={isApp ? undefined : () => setCurrentMode('premium_generator')}
        />
      </div>

      {!inStudio && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {currentMode === 'builder' && <WebBuilderTab onProjectCreated={handleLoadProject} apiKeys={apiKeys} />}
          {currentMode === 'cloner' && <WebClonerTab onProjectCreated={handleLoadProject} apiKeys={apiKeys} />}
          {currentMode === 'auditor' && (
            <WebAuditorTab onOpenLiveStudioWithFiles={handleLoadProject} apiKeys={apiKeys} onOpenPremiumGenerator={() => setCurrentMode('premium_generator')} />
          )}
          {currentMode === 'premium_generator' && <WebPremiumReactGeneratorTab onOpenLiveStudioWithFiles={handleLoadProject} apiKeys={apiKeys} />}
        </div>
      )}
      </>}
    </div>
  );
};
