import type { PreviewOutcome } from '../../lib/previewLifecycle';
import React, { useEffect, useRef, useState } from 'react';
import { Code, History, RotateCcw, Sparkles } from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { WebProjectFile, WebChatMessage, WebProjectRevision } from './webStudioTypes';
import { VisualSelection } from '../../lib/visualInspectorTypes';
import { executeMultiAgentWebWorkflow } from './webStudioAgentOrchestrator';
import { GoogleStudioLivePreview } from './GoogleStudioLivePreview';
import { SyntaxCodeEditor } from './SyntaxCodeEditor';
import { WebZipImportModal } from './WebZipImportModal';
import { clearSiteAssets, getSiteAssets, setSiteAssets, type SiteAssetState } from './siteAssetStore';
import { getUserStorageKey, ACTIVE_USER_UID_STORAGE_KEY } from '../../lib/userStorageKeys';
import { WebExportPanel } from './WebExportPanel';
import { WebCreateHero } from './WebCreateHero';
import { WebEditChat } from './WebEditChat';
import { WebModelBadge, type UsedModel } from './WebModelBadge';
import { WebToolsMenu, TOOL_ICONS, type ToolAction } from './WebToolsMenu';
import type { RoleMode } from './WebAdvancedOptions';
import { ZipAnalysisResult } from './zipProjectAnalyzer';
import { TEMPLATE_PRESETS } from './webTemplatesData';
import { isStarterProject } from './webStarter';
import { WebCloneInspectionResult } from '../../types/webClone';
import { generateCompleteProjectFiles } from '../../lib/webCloneGenerator';
import { generateSiteFromPrompt, makeVisionDescriber, makeWebChat } from './webStudioSimpleGenerator';
import { addSiteBinaryAssets, materializeIllustrations, prepareAttachments, validateAttachments } from './siteMedia';
import { fetchSignedProxyUrl } from '../../lib/imageProxy';
import { AppBuildError, buildApp, iterateApp, projectNameOf, type AppPlan, type AppProgressEvent, type RenderCheck } from '../../lib/appBuilder/pipeline';
import { createMonoAgentEngine } from '../../lib/appBuilder/engine';
import { AppBuildProgress } from './AppBuildProgress';
import { AppCreateHero } from './AppCreateHero';

/** Illustration générée → Blob via le proxy signé du serveur (annulable immédiatement par AbortSignal). */
async function fetchIllustration(url: string, signal?: AbortSignal): Promise<Blob | null> {
  for (let t = 0; t < 2; t++) {
    if (signal?.aborted) return null;
    const proxied = await fetchSignedProxyUrl(url);
    if (signal?.aborted) return null;
    if (proxied) {
      const r = await fetch(proxied, { signal }).catch(() => null);
      if (r?.ok) return r.blob();
    }
    if (t === 0 && !signal?.aborted) {
      await new Promise<void>((res) => {
        const timer = setTimeout(res, 1500);
        signal?.addEventListener('abort', () => { clearTimeout(timer); res(); }, { once: true });
      });
    }
  }
  return null;
}
import type { SiteFeatures } from './localProLotB';
import {
  AUTO_MODEL,
  WebStudioAiError,
  friendlyAiError,
  isAbortError,
  modelBadge,
  projectNameFromPrompt,
  routeStudioInput,
  type StudioRoute,
  runWithModelChain,
  webModelChain,
} from '../../lib/webStudioFree';
import { BTN_PRIMARY, BTN_SECONDARY } from './webStudioUi';

interface WebLiveSandboxChatProps {
  files: WebProjectFile[];
  onFilesChange: (files: WebProjectFile[]) => void;
  projectName?: string;
  onProjectNameChange?: (name: string) => void;
  revisions?: WebProjectRevision[];
  onRevisionsChange?: React.Dispatch<React.SetStateAction<WebProjectRevision[]>>;
  apiKeys?: ApiKeyRecord[];
  onOpenAuditor?: () => void;
  /** `app` : créateur d'applis (plan → code → aperçu → corrections bornées). Même studio, même aperçu. */
  kind?: 'site' | 'app';
  /** Demande transmise par le chat, l'orbe ou la voix : pré-remplit « Créer » ou « Modifier » (jamais envoyée seule). */
  prefill?: { id: string; prompt: string; mode: 'create' | 'edit' } | null;
}

type StudioTab = 'create' | 'edit' | 'export';

const TABS: { id: StudioTab; label: string }[] = [
  { id: 'create', label: 'Créer' },
  { id: 'edit', label: 'Modifier' },
  { id: 'export', label: 'Exporter' },
];

const uid = () => Math.random().toString(36).substring(2, 9);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

export const WebLiveSandboxChat: React.FC<WebLiveSandboxChatProps> = ({
  files,
  onFilesChange,
  projectName = 'Mon site',
  onProjectNameChange,
  revisions: storedRevisions,
  onRevisionsChange,
  apiKeys = [],
  onOpenAuditor,
  kind = 'site',
  prefill = null,
}) => {
  const isApp = kind === 'app';
  const noun = isApp ? 'appli' : 'site';
  const [tab, setTab] = useState<StudioTab>(() => (isStarterProject(files) ? 'create' : 'edit'));
  const [showCode, setShowCode] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [attachments, setAttachments] = useState<File[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string>(() => files[0]?.path || 'index.html');
  const [isZipImportModalOpen, setIsZipImportModalOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>(AUTO_MODEL);
  const [activeRoleMode, setActiveRoleMode] = useState<RoleMode>('moa_full');

  const activeUid = typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_USER_UID_STORAGE_KEY) : null;
  const heroDraftKey = getUserStorageKey(activeUid, isApp ? 'app_builder_hero_draft' : 'web_studio_hero_draft');
  const editDraftKey = getUserStorageKey(activeUid, isApp ? 'app_builder_edit_draft' : 'web_studio_edit_draft');

  const [heroInput, setHeroInput] = useState(() => {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem(heroDraftKey)) || ''; } catch { return ''; }
  });
  const [features, setFeatures] = useState<SiteFeatures>({});
  const [createError, setCreateError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [status, setStatus] = useState('');
  const [used, setUsed] = useState<UsedModel | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [operationOutcome, setOperationOutcome] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);
  const pendingRender = useRef<{files: WebProjectFile[]; resolve: () => void; reject: (error: Error) => void} | null>(null);
  const lastHealthy = useRef<WebProjectFile[] | null>(null);
  const previousHealthy = useRef<WebProjectFile[] | null>(null);
  const [canRestoreHealthy, setCanRestoreHealthy] = useState(false);
  const [appEvents, setAppEvents] = useState<AppProgressEvent[]>([]);
  const [appPlan, setAppPlan] = useState<AppPlan | null>(null);
  useEffect(() => {
    if (!isProcessing) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now()-startedAt.current)/1000)),1000);
    return () => clearInterval(timer);
  },[isProcessing]);
  const reportPreview = (outcome: PreviewOutcome) => {
    if (outcome.state === 'ready') {
      if(lastHealthy.current !== files) { previousHealthy.current=lastHealthy.current; lastHealthy.current=files; }
      setCanRestoreHealthy(false);
    } else if (outcome.state === 'error') {
      if(lastHealthy.current === files) lastHealthy.current=previousHealthy.current;
      setOperationOutcome('Aperçu en erreur : ' + (outcome.message || 'rendu impossible'));
      setCanRestoreHealthy(!!lastHealthy.current && lastHealthy.current !== files);
    }
    const pending = pendingRender.current;
    if (!pending || pending.files !== files) return;
    if (outcome.state === 'preparing') { setStatus('Démarrage de l’aperçu…'); return; }
    if (outcome.state === 'error') {
      setCanRestoreHealthy(!!lastHealthy.current && lastHealthy.current !== files);
      pending.reject(new Error('Aperçu en erreur : ' + (outcome.message || 'rendu impossible')));
    } else pending.resolve();
    pendingRender.current = null;
  };


  const [chatMessages, setChatMessages] = useState<WebChatMessage[]>([]);
  const [draft, setDraft] = useState(() => {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem(editDraftKey)) || ''; } catch { return ''; }
  });
  const [failedCandidate, setFailedCandidate] = useState<{ files: WebProjectFile[]; prompt: string; reason: string } | null>(null);
  const revisionAssetsRef = useRef<Map<string, SiteAssetState | null>>(new Map());

  useEffect(() => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(heroDraftKey, heroInput); } catch {}
  }, [heroDraftKey, heroInput]);

  useEffect(() => {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(editDraftKey, draft); } catch {}
  }, [editDraftKey, draft]);
  const [isInspectorActive, setIsInspectorActive] = useState(false);
  const [activeVisualSelection, setActiveVisualSelection] = useState<VisualSelection | null>(null);
  const [localRevisions, setLocalRevisions] = useState<WebProjectRevision[]>([]);
  const revisions = storedRevisions ?? localRevisions;
  const setRevisions = onRevisionsChange ?? setLocalRevisions;
  const filesRef = useRef(files);
  filesRef.current = files;

  const hasProject = !isStarterProject(files);

  useEffect(() => () => { abortRef.current?.abort(); pendingRender.current?.reject(new Error('Studio fermé')); pendingRender.current=null; }, []);

  useEffect(() => {
    setActiveVisualSelection(null);
    if (pendingRender.current && pendingRender.current.files !== files) {
      pendingRender.current.reject(new Error('Le projet a changé pendant le rendu.'));
      pendingRender.current=null;
    }
  }, [files]);

  useEffect(() => {
    if (!files.some((f) => f.path === selectedFilePath) && files.length > 0) {
      setSelectedFilePath(files[0].path);
    }
  }, [files, selectedFilePath]);

  // Un projet chargé depuis un autre outil (analyseur, générateur React…) ouvre directement la modification.
  useEffect(() => {
    if (hasProject && tab === 'create' && !isProcessing) setTab('edit');
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps

  // Demande transmise depuis le chat : appliquée une seule fois par identifiant.
  const appliedPrefill = useRef<string>('');
  useEffect(() => {
    if (!prefill || appliedPrefill.current === prefill.id) return;
    appliedPrefill.current = prefill.id;
    if (prefill.mode === 'edit' && hasProject) {
      setDraft(prefill.prompt);
      setTab('edit');
    } else {
      setHeroInput(prefill.prompt);
      setTab('create');
    }
  }, [prefill?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const addMessage = (m: Omit<WebChatMessage, 'id' | 'timestamp'>) =>
    setChatMessages((prev) => [...prev, { ...m, id: uid(), timestamp: Date.now() }]);

  const addRevision = (prompt: string, model: string, newFiles: WebProjectFile[], summary: string, tokensUsed?: number) => {
    const revId = uid();
    revisionAssetsRef.current.set(revId, getSiteAssets());
    setRevisions((prev) => [{ id: revId, timestamp: Date.now(), prompt, model, files: clone(newFiles), summary, tokensUsed }, ...prev].slice(0, 5));
  };

  /** Une erreur s'affiche là où l'utilisateur regarde : sous le champ (Créer) ou dans le chat (Modifier). */
  const reportError = (message: string, where: StudioTab) => {
    if (where === 'create') setCreateError(message);
    else addMessage({ role: 'system', content: message });
  };

  const beginRun = () => {
    const ac = new AbortController();
    abortRef.current = ac;
    startedAt.current = Date.now(); setElapsed(0); setOperationOutcome('');
    setIsProcessing(true);
    setCreateError('');
    return ac;
  };
  const endRun = () => {
    abortRef.current = null;
    setIsProcessing(false);
    setStatus('');
  };
  const cancelRun = () => { abortRef.current?.abort(); pendingRender.current?.reject(new Error('Opération annulée. Le code reçu est conservé.')); pendingRender.current = null; };

  // ---------------------------------------------------------------- Créer (texte → site réel)
  const handleCreateSite = async (prompt: string) => {
    if (isProcessing || (hasProject && !window.confirm('Remplacer le site actuel ? Exporte-le en ZIP pour le conserver.'))) return;
    const ac = beginRun();
    setStatus('Choix du modèle gratuit et rédaction du site…');
    const previousAssets = getSiteAssets();
    let assetsChanged = false;
    try {
      let prepared: Awaited<ReturnType<typeof prepareAttachments>> | null = null;
      if (attachments.length) {
        setStatus('Lecture de tes documents et photos…');
        prepared = await prepareAttachments(attachments, makeVisionDescriber(apiKeys, ac.signal));
      }
      const site = await generateSiteFromPrompt({
        prompt,
        context: prepared?.context || undefined,
        userImages: prepared?.images.map((im) => ({ src: im.path, alt: im.alt, width: im.width, height: im.height })),
        chat: makeWebChat(apiKeys),
        selectedModel,
        signal: ac.signal,
        onStatus: setStatus,
        features,
      });
      const newAssets = prepared?.images.map((im) => ({ path: im.path, blob: im.blob })) ?? [];
      if (site.files.some((f) => f.content.includes('data-illus='))) {
        const m = await materializeIllustrations(site.files, (url) => fetchIllustration(url, ac.signal), { onProgress: (d, t) => setStatus(`Illustrations ${d + 1}/${t}…`) });
        site.files = m.files;
        newAssets.push(...m.assets);
      }
      if (ac.signal.aborted) throw new DOMException('Annulé', 'AbortError');
      if (filesRef.current !== files) throw new Error('Le projet a changé pendant la création. Aucun remplacement n’a été appliqué.');
      clearSiteAssets();
      assetsChanged = true;
      await addSiteBinaryAssets(newAssets);
      if (ac.signal.aborted) throw new DOMException('Annulé', 'AbortError');
      if (prepared?.warnings.length) site.summary += `\n\n${prepared.warnings.join('\n')}`;
      setAttachments([]);
      onFilesChange(site.files);
      onProjectNameChange?.(site.name);
      const badge = modelBadge(site.provider, site.model);
      setUsed(badge);
      setRevisions([{ id: uid(), timestamp: Date.now(), prompt, model: badge.label, files: clone(site.files), summary: site.summary }]);
      setChatMessages([
        { id: uid(), role: 'user', content: prompt, timestamp: Date.now() },
        {
          id: uid(),
          role: 'assistant',
          content: site.summary,
          timestamp: Date.now(),
          modelUsed: site.model,
          providerUsed: site.provider,
          modifiedFiles: site.files.map((f) => f.path),
        },
      ]);
      setHeroInput('');
      setShowCode(false);
      setShowHistory(false);
      setTab('edit');
    } catch (err) {
      if (assetsChanged) setSiteAssets(previousAssets);
      reportError(err instanceof WebStudioAiError ? err.message : friendlyAiError(err), 'create');
    } finally {
      endRun();
    }
  };

  // ---------------------------------------------------------------- Créer (adresse → copie réelle, sans IA)
  const handleDirectClone = async (targetUrl: string, customPrompt?: string) => {
    if (isProcessing || (hasProject && !window.confirm('Remplacer le site actuel par une copie ? Exporte-le en ZIP pour le conserver.'))) return;
    const from: StudioTab = tab === 'create' ? 'create' : 'edit';
    const ac = beginRun();
    setStatus(`Analyse de ${targetUrl}…`);
    try {
      const res = await fetch('/api/web-clone/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
        signal: ac.signal,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Impossible d'analyser cette adresse (statut ${res.status}).`);
      }
      const data: WebCloneInspectionResult = await res.json();
      const archetype = data.extractedContent?.archetype || 'saas';
      setStatus('Construction du site à partir de la page analysée…');
      const generated = generateCompleteProjectFiles(data, {
        targetStack: 'html_tailwind',
        targetTheme: data.designSystem?.hasDarkMode ? 'dark_oled' : 'auto',
        includeSections: {
          navbar: true,
          hero: true,
          bentoFeatures: true,
          pricing: archetype === 'saas',
          testimonials: true,
          faq: true,
          footer: true,
          interactiveCart: archetype === 'ecommerce',
        },
        enableAnimations: true,
        dmcaSafeContent: true,
        customPrompt,
      });
      const finalFiles: WebProjectFile[] = Object.entries(generated.files).map(([path, content]) => ({
        path,
        content,
        size: new Blob([content]).size,
        isModified: true,
      }));
      if (ac.signal.aborted) throw new DOMException('Annulé', 'AbortError');
      if (filesRef.current !== files) throw new Error('Le projet a changé pendant la copie. Aucun remplacement n’a été appliqué.');
      const siteTitle = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : new URL(targetUrl).hostname;
      clearSiteAssets();
      onFilesChange(finalFiles);
      onProjectNameChange?.(`Copie de ${siteTitle}`);
      setUsed({ label: 'Copie directe, sans modèle IA', free: true, noModel: true });
      const summary = `J'ai analysé ${targetUrl} et reconstruit un site avec sa structure et son style (type : ${archetype}).`;
      setRevisions([{ id: uid(), timestamp: Date.now(), prompt: `Copie de ${targetUrl}`, model: 'Copie directe', files: clone(finalFiles), summary }]);
      setChatMessages([
        { id: uid(), role: 'user', content: customPrompt ? `Copier ${targetUrl} — ${customPrompt}` : `Copier ${targetUrl}`, timestamp: Date.now() },
        { id: uid(), role: 'assistant', content: summary, timestamp: Date.now(), modifiedFiles: Object.keys(generated.files) },
      ]);
      setHeroInput('');
      setShowCode(false);
      setShowHistory(false);
      setTab('edit');
    } catch (err) {
      reportError(
        isAbortError(err)
          ? 'Copie annulée.'
          : `La copie a échoué : ${(err as Error)?.message || 'adresse inaccessible'}. Vérifie que le site est public (ex. https://stripe.com).`,
        from,
      );
    } finally {
      endRun();
    }
  };

  // ---------------------------------------------------------------- Créateur d'applis
  /** Applique les fichiers et attend le PREMIER RENDU RÉEL signalé par l'aperçu (ou son erreur console). */
  const renderAndWait: RenderCheck = (next, signal) => new Promise((resolve) => {
    if (signal?.aborted) { resolve({ ok: false, error: 'Opération annulée.' }); return; }
    setTab('edit');
    setShowHistory(false);
    const timer = setTimeout(() => {
      if (pendingRender.current?.files === next) pendingRender.current = null;
      resolve({ ok: false, error: 'Délai de rendu dépassé (30 s) : aucun premier rendu reçu.' });
    }, 30000);
    pendingRender.current = {
      files: next,
      resolve: () => { clearTimeout(timer); resolve({ ok: true }); },
      reject: (e) => { clearTimeout(timer); resolve({ ok: false, error: e.message.replace(/^Aperçu en erreur : /, '') }); },
    };
    onFilesChange(next);
  });

  const onAppProgress = (e: AppProgressEvent) => {
    setAppEvents((prev) => [...prev, e]);
    if (e.plan) setAppPlan(e.plan);
    setStatus(e.label);
  };

  // WebStudioAiError porte déjà un message français final (runWithModelChain) : ne pas le retraduire,
  // sinon friendlyAiError re-préfixe (« La génération a échoué : La génération a échoué : … »).
  const appFailureMessage = (err: unknown) =>
    isAbortError(err) ? 'Opération annulée. Le code déjà reçu reste visible.' : err instanceof AppBuildError || err instanceof WebStudioAiError ? err.message : friendlyAiError(err);

  const handleCreateApp = async (prompt: string) => {
    if (isProcessing || !prompt.trim() || (hasProject && !window.confirm('Remplacer l’appli actuelle ? Exporte-la d’abord en ZIP pour la conserver.'))) return;
    const ac = beginRun();
    setAppEvents([]);
    setAppPlan(null);
    const before = files;
    try {
      const engine = createMonoAgentEngine({ chat: makeWebChat(apiKeys), selectedModel });
      const result = await buildApp({ prompt, engine, render: renderAndWait, signal: ac.signal, onProgress: onAppProgress, fallbackName: projectNameFromPrompt(prompt) });
      const name = result.plan?.name || projectNameFromPrompt(prompt);
      clearSiteAssets();
      onProjectNameChange?.(name);
      const badge = modelBadge(result.provider, result.model);
      setUsed(badge);
      setRevisions([{ id: uid(), timestamp: Date.now(), prompt, model: badge.label, files: clone(result.files), summary: result.summary }]);
      const notes = [
        result.plan?.refusedLibraries.length ? `Non disponibles dans l’aperçu, donc non utilisées : ${result.plan.refusedLibraries.join(', ')}.` : '',
        result.corrections ? `${result.corrections} correction${result.corrections > 1 ? 's' : ''} automatique${result.corrections > 1 ? 's' : ''} après une erreur réelle.` : '',
        'Premier rendu reçu. Teste les boutons et les formulaires : ce n’est pas une validation complète.',
      ].filter(Boolean);
      setChatMessages([
        { id: uid(), role: 'user', content: prompt, timestamp: Date.now() },
        { id: uid(), role: 'assistant', content: `${result.summary}\n\nFichiers : ${result.files.filter((f) => f.path.startsWith('src/')).map((f) => f.path).join(', ')}\n\n${notes.join('\n')}`, timestamp: Date.now(), modelUsed: result.model, providerUsed: result.provider, modifiedFiles: result.files.map((f) => f.path) },
      ]);
      setOperationOutcome('Premier rendu reçu. Vérifie le fonctionnement de l’appli.');
      setHeroInput('');
      setShowCode(false);
    } catch (err) {
      const message = appFailureMessage(err);
      setOperationOutcome(message);
      if (filesRef.current === before) { setTab('create'); setCreateError(message); }
      else addMessage({ role: 'system', content: `${message}\nLe code affiché n’a pas de rendu confirmé : décris le problème dans le chat ou ouvre le Code.` });
    } finally {
      endRun();
    }
  };

  const handleIterateApp = async (text: string) => {
    const target = activeVisualSelection;
    addMessage({ role: 'user', content: target ? `[Cible : <${target.tagName.toLowerCase()}>] ${text}` : text });
    const ac = beginRun();
    setAppEvents([]);
    setAppPlan(null);
    const before = files;
    try {
      const engine = createMonoAgentEngine({ chat: makeWebChat(apiKeys), selectedModel });
      const instruction = target ? `${text}\n(Élément ciblé : <${target.tagName.toLowerCase()}> ${String(target.text || '').slice(0, 120)} ${target.selector})` : text;
      const result = await iterateApp({ instruction, files, name: projectNameOf(files, projectName), engine, render: renderAndWait, signal: ac.signal, onProgress: onAppProgress });
      const badge = modelBadge(result.provider, result.model);
      setUsed(badge);
      setActiveVisualSelection(null);
      addRevision(text, badge.label, result.files, result.summary);
      addMessage({
        role: 'assistant',
        content: `${result.summary}${result.corrections ? `\n\n${result.corrections} correction${result.corrections > 1 ? 's' : ''} automatique${result.corrections > 1 ? 's' : ''} après une erreur réelle.` : ''}\nPremier rendu reçu.`,
        modelUsed: result.model,
        providerUsed: result.provider,
        modifiedFiles: result.files.filter((f) => !before.some((b) => b.path === f.path && b.content === f.content)).map((f) => f.path),
      });
      setOperationOutcome('Premier rendu reçu. Vérifie le résultat.');
    } catch (err) {
      const message = appFailureMessage(err);
      setOperationOutcome(message);
      if (filesRef.current !== before) {
        addRevision(`Avant : ${text}`, 'Sauvegarde', before, 'Version précédente');
        setCanRestoreHealthy(!!lastHealthy.current && lastHealthy.current !== filesRef.current);
      }
      addMessage({ role: 'system', content: message });
    } finally {
      endRun();
    }
  };

  // ---------------------------------------------------------------- Modifier (site) : workflow multi-agents
  const handleEditSite = async (text: string) => {
    const target = activeVisualSelection;
    addMessage({ role: 'user', content: target ? `[Cible : <${target.tagName.toLowerCase()}>] ${text}` : text });
    const ac = beginRun();
    setStatus('Requête IA : ' + (target ? `modification de <${target.tagName.toLowerCase()}>…` : 'modification du site…'));
    try {
      const { result } = await runWithModelChain(
        webModelChain(selectedModel),
        (model) =>
          executeMultiAgentWebWorkflow({
            userInstruction: text,
            currentFiles: files,
            selectedModel: model,
            apiKeys,
            activeRoleMode,
            targetSelection: target,
            signal: ac.signal,
            onStepUpdate: (_steps, msg) => setStatus(msg.replace(/^[^\p{L}\p{N}]+/u, '')),
          }),
        ac.signal,
      );
      if (ac.signal.aborted) throw new DOMException('Annulé', 'AbortError');
      if (filesRef.current !== files) throw new Error('Le projet a changé pendant la modification. Aucune réponse IA n’a été appliquée ; réessaie.');
      addRevision('Avant : ' + text, 'Sauvegarde avant modification', files, 'Version précédente');
      setFailedCandidate(null);
      setStatus('Validation statique terminée · préparation de l’aperçu…');
      const rendered = new Promise<void>((resolve,reject) => { pendingRender.current = {files:result.updatedFiles,resolve,reject}; });
      const timer = setTimeout(() => {
        pendingRender.current?.reject(new Error('Délai de rendu dépassé (30 s). Le nouveau code est conservé, mais son rendu n’est pas confirmé.'));
        pendingRender.current = null;
      },30000);
      onFilesChange(result.updatedFiles);
      try { await rendered; } finally { clearTimeout(timer); }
      if(ac.signal.aborted) throw new Error('Opération annulée');
      setOperationOutcome('Premier rendu reçu. Vérifie visuellement le résultat ; ce n’est pas une validation fonctionnelle complète.');
      setActiveVisualSelection(null);
      const badge = modelBadge(result.providerUsed, result.modelUsed);
      setUsed(badge);
      addRevision(text, badge.label, result.updatedFiles, result.summary, result.tokensUsed);
      addMessage({
        role: 'assistant',
        content: result.summary,
        modelUsed: result.modelUsed,
        providerUsed: result.providerUsed,
        modifiedFiles: result.modifiedFilePaths,
        tokens: result.tokensUsed,
      });
    } catch (err) {
      setOperationOutcome(err instanceof Error ? err.message : 'Modification échouée');
      setCanRestoreHealthy(!!lastHealthy.current && lastHealthy.current !== filesRef.current);
      const candidateFiles =
        (err instanceof WebStudioAiError ? (err.candidateFiles as WebProjectFile[] | undefined) : undefined) ??
        ((err as { candidateFiles?: WebProjectFile[] } | null)?.candidateFiles);
      if (Array.isArray(candidateFiles) && candidateFiles.length > 0) {
        setFailedCandidate({
          files: clone(candidateFiles),
          prompt: text,
          reason: err instanceof WebStudioAiError ? err.message : friendlyAiError(err),
        });
      }
      addMessage({ role: 'system', content: err instanceof WebStudioAiError ? err.message : friendlyAiError(err) });
    } finally {
      endRun();
    }
  };

  // ---------------------------------------------------------------- Un seul routage pour toutes les entrées
  /** Onglet « Créer » et chat « Modifier » passent par la MÊME décision (pure et testée). */
  const executeRoute = async (route: StudioRoute) => {
    switch (route.action) {
      case 'clone-site': await handleDirectClone(route.url, route.extra || undefined); break;
      case 'create-site': await handleCreateSite(route.prompt); break;
      case 'create-app': await handleCreateApp(route.prompt); break;
      case 'edit-site': await handleEditSite(route.text); break;
      case 'edit-app': await handleIterateApp(route.text); break;
      case 'noop': break;
    }
  };

  /** Entrée de l'onglet « Créer » (hero site + hero appli) : toujours une création (remplacement confirmé). */
  const handleCreateSubmit = () => {
    const route = routeStudioInput(heroInput, { kind: isApp ? 'app' : 'site', hasProject, entry: 'create' });
    if (route.action === 'noop') return;
    void executeRoute(route);
  };

  /** Entrée du chat « Modifier » : clonage, modification, ou création si le projet est encore vide. */
  const handleSendMessage = async (text: string) => {
    if (!text || isProcessing) return;
    const route = routeStudioInput(text, { kind: isApp ? 'app' : 'site', hasProject, entry: 'chat' });
    if (route.action === 'noop') return;
    await executeRoute(route);
  };

  // ---------------------------------------------------------------- Modèles, ZIP, audit rapide, historique
  const handleLoadTemplate = (presetId: string) => {
    if (isProcessing) return;
    const tpl = TEMPLATE_PRESETS.find((p) => p.id === presetId);
    if (!tpl || (hasProject && !window.confirm('Remplacer le site actuel par ce modèle ? Exporte-le en ZIP pour le conserver.'))) return;
    const title = tpl.title.split(' — ')[0];
    clearSiteAssets();
    onFilesChange(tpl.defaultFiles);
    onProjectNameChange?.(title);
    setUsed({ label: 'Modèle prêt à l\'emploi, sans IA', free: true, noModel: true });
    setRevisions([{ id: uid(), timestamp: Date.now(), prompt: `Modèle : ${title}`, model: 'Modèle', files: clone(tpl.defaultFiles), summary: tpl.description }]);
    setChatMessages([{ id: uid(), role: 'assistant', content: `Modèle « ${title} » chargé. Dis-moi ce que tu veux changer.`, timestamp: Date.now() }]);
    setShowCode(false);
    setShowHistory(false);
    setTab('edit');
  };

  const handleZipProjectLoaded = (newFiles: WebProjectFile[], newProjectName: string, analysis: ZipAnalysisResult) => {
    if (isProcessing || (hasProject && !window.confirm('Remplacer le site actuel par le ZIP ? Exporte-le d’abord pour le conserver.'))) return;
    // Les binaires (images, polices, vidéos) vivent dans le magasin d'assets, pas dans les fichiers texte.
    if (analysis.assetStore) setSiteAssets(analysis.assetStore);
    else clearSiteAssets();
    onFilesChange(newFiles);
    onProjectNameChange?.(newProjectName);
    const entry = analysis.site.entryPath;
    setSelectedFilePath(entry && newFiles.some((f) => f.path === entry) ? entry : newFiles[0]?.path || 'index.html');
    setRevisions([{ id: uid(), timestamp: Date.now(), prompt: `Import ZIP : ${newProjectName}`, model: 'Analyseur ZIP', files: clone(newFiles), summary: analysis.summary }]);
    setChatMessages([
      {
        id: uid(),
        role: 'assistant',
        content: `Projet « ${newProjectName} » importé (${analysis.typeLabel}, ${newFiles.length} fichiers de code${analysis.site.assetCount > 0 ? ` et ${analysis.site.assetCount} ressources (images, polices, médias)` : ''}). Page d'accueil : ${analysis.site.entryPath ?? 'index.html'}.${analysis.site.warnings.length ? `\n\nÀ noter :\n- ${analysis.site.warnings.join('\n- ')}` : ''}\n\nDis-moi ce que tu veux modifier.`,
        timestamp: Date.now(),
      },
    ]);
    setShowHistory(false);
    setTab('edit');
  };

  const handleRunAuditInChat = () => {
    if (isProcessing) return;
    let critical = 0;
    let warning = 0;
    const issues: string[] = [];
    files.forEach((f) => {
      if (f.content.includes('sk-') || f.content.includes('AIzaSy') || f.content.includes('ghp_') || f.content.includes('AKIA')) {
        critical++;
        issues.push(`Clé secrète probablement exposée dans ${f.path}`);
      }
      if (f.content.includes('target="_blank"') && !f.content.includes('rel="noopener')) {
        critical++;
        issues.push(`Lien target="_blank" sans rel="noopener" dans ${f.path}`);
      }
      if (f.path.endsWith('.html') && !f.content.includes('<meta name="viewport"')) {
        critical++;
        issues.push(`Balise viewport (affichage mobile) manquante dans ${f.path}`);
      }
      if (f.content.includes('<img') && !f.content.includes('alt=')) {
        warning++;
        issues.push(`Image sans texte alternatif (accessibilité, SEO) dans ${f.path}`);
      }
    });
    const score = Math.max(25, 100 - critical * 20 - warning * 5);
    addMessage({
      role: 'assistant',
      content: `Vérification rapide : ${score}/100 (${files.length} fichiers analysés).\n\n${
        issues.length ? issues.map((i) => `• ${i}`).join('\n') : 'Aucun problème évident détecté.'
      }${issues.length ? '\n\nDemande-moi « corrige ces problèmes » pour que je les répare.' : ''}`,
    });
    setShowHistory(false);
    setTab('edit');
  };

  const handleRestoreRevision = (rev: WebProjectRevision) => {
    if (isProcessing || !window.confirm(`Revenir à la version « ${rev.prompt} » ?`)) return;
    addRevision('Avant restauration', 'Sauvegarde', files, 'Version précédente');
    if (revisionAssetsRef.current.has(rev.id)) {
      const savedAssets = revisionAssetsRef.current.get(rev.id) ?? null;
      if (savedAssets) setSiteAssets(savedAssets);
      else clearSiteAssets();
    }
    onFilesChange(clone(rev.files));
    addMessage({ role: 'assistant', content: `Version restaurée : « ${rev.prompt} » (${new Date(rev.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}).` });
    setShowHistory(false);
  };

  const allTools: ToolAction[] = [
    { id: 'pick', label: 'Choisir un élément à modifier', hint: 'Clique sur une partie du site pour la cibler dans le chat.', icon: TOOL_ICONS.pick, disabled: !hasProject, onSelect: () => { setTab('edit'); setShowHistory(false); setIsInspectorActive(true); } },
    { id: 'history', label: `Historique des versions${revisions.length ? ` (${revisions.length})` : ''}`, hint: 'Revenir à une version précédente de ton site.', icon: TOOL_ICONS.history, disabled: revisions.length === 0, onSelect: () => { setTab('edit'); setShowHistory(true); } },
    { id: 'quick', label: 'Vérification rapide', hint: 'Sécurité, mobile et accessibilité, en quelques secondes.', icon: TOOL_ICONS.quickAudit, disabled: !hasProject, onSelect: handleRunAuditInChat },
    { id: 'analyzer', label: 'Analyseur de projet', hint: 'Analyse complète (sécurité, SEO, code) avec corrections.', icon: TOOL_ICONS.analyzer, disabled: !onOpenAuditor, onSelect: () => onOpenAuditor?.() },
    { id: 'zip', label: 'Importer un ZIP', hint: 'Reprendre un site existant pour le modifier.', icon: TOOL_ICONS.zip, onSelect: () => setIsZipImportModalOpen(true) },
    { id: 'templates', label: 'Partir d\'un modèle', hint: 'Choisir un site prêt à personnaliser.', icon: TOOL_ICONS.templates, onSelect: () => { setTab('create'); setAdvancedOpen(true); } },
  ];

  const tools = isApp ? allTools.filter((t) => ['pick', 'history', 'quick'].includes(t.id)) : allTools;

  const renderEditBody = () => {
    if (!hasProject) {
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-sm text-zinc-300">Il n'y a pas encore {isApp ? 'd’appli' : 'de site'} à modifier.</p>
          <button onClick={() => setTab('create')} className={BTN_PRIMARY}><Sparkles className="h-4 w-4" /> Créer mon {noun}</button>
        </div>
      );
    }
    const preview = (
      <GoogleStudioLivePreview
        files={files}
        onPreviewState={reportPreview}
        projectName={projectName}
        isInspectorActive={isInspectorActive}
        onToggleInspector={setIsInspectorActive}
        selectedElement={activeVisualSelection}
        onSelectElement={setActiveVisualSelection}
        onRequestEditInChat={(prompt) => setDraft(prompt)}
        onRefresh={() => {}}
      />
    );
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 lg:flex-row lg:overflow-hidden">
        <div className="flex h-72 shrink-0 flex-col gap-2 lg:h-auto lg:w-[340px]">
          {failedCandidate && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-100 space-y-2">
              <div className="font-semibold text-amber-200">Dernier site fonctionnel conservé</div>
              <div className="text-[11px] text-amber-200/80 line-clamp-2">{failedCandidate.reason}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    addRevision('Avant récupération du brouillon échoué', 'Sauvegarde sécurité', files, 'Dernier site fonctionnel');
                    onFilesChange(clone(failedCandidate.files));
                    setShowCode(true);
                    setFailedCandidate(null);
                  }}
                  className={BTN_SECONDARY}
                >
                  Inspecter / récupérer le code généré
                </button>
                <button
                  type="button"
                  onClick={() => setFailedCandidate(null)}
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Ignorer
                </button>
              </div>
            </div>
          )}
          <WebEditChat
            messages={chatMessages}
            onSend={(t) => void handleSendMessage(t)}
            onCancel={cancelRun}
            busy={isProcessing}
            status={status}
            selection={activeVisualSelection}
            onClearSelection={() => setActiveVisualSelection(null)}
            model={selectedModel}
            onModelChange={setSelectedModel}
            role={activeRoleMode}
            onRoleChange={setActiveRoleMode}
            draft={draft}
            onDraftConsumed={() => setDraft('')}
          />
        </div>
        <div className="flex min-h-[max(26rem,75dvh)] min-w-0 flex-1 gap-3 lg:min-h-0">
          {showHistory ? (
            <div className="flex-1 space-y-2 overflow-y-auto rounded-2xl border border-white/10 bg-[#0d101c] p-4">
              <div className="flex items-center justify-between pb-2">
                <h3 className="text-sm font-semibold text-white">Historique des versions</h3>
                <button onClick={() => setShowHistory(false)} className={BTN_SECONDARY}>Retour à l'aperçu</button>
              </div>
              {revisions.map((rev, i) => (
                <div key={rev.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#141726]/60 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-white">#{revisions.length - i} · {rev.prompt}</div>
                    <div className="truncate text-[11px] text-zinc-400">{rev.summary}</div>
                    <div className="text-[10px] text-zinc-500">{new Date(rev.timestamp).toLocaleString('fr-FR')} · {rev.model} · {rev.files.length} fichiers</div>
                  </div>
                  <button onClick={() => handleRestoreRevision(rev)} className={BTN_SECONDARY}><RotateCcw className="h-3.5 w-3.5" />Restaurer</button>
                </div>
              ))}
            </div>
          ) : showCode && !isProcessing ? (
            <>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10">
                <SyntaxCodeEditor className="min-h-0 flex-1" files={files} onFilesChange={onFilesChange} selectedFilePath={selectedFilePath} onSelectFilePath={setSelectedFilePath} hideSidebar={false} />
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10">{preview}</div>
            </>
          ) : (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10">{preview}</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#080a14]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0d101c] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-4">
          <span className="max-w-[220px] truncate text-sm font-bold text-white" title={projectName}>{hasProject ? projectName : isApp ? 'Nouvelle appli' : 'Nouveau site'}</span>
          <div className="inline-flex items-center gap-0.5 rounded-xl border border-white/10 bg-white/5 p-0.5" role="tablist" aria-label="Étapes">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${tab === t.id ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <WebModelBadge used={used} />
          {tab === 'edit' && hasProject && (
            <button
              onClick={() => { if (!showCode) addRevision('Avant édition du code', 'Sauvegarde', files, 'Version précédente'); setShowCode((v) => !v); setShowHistory(false); }}
              aria-pressed={showCode}
              disabled={isProcessing}
              className={`${BTN_SECONDARY} ${showCode ? '!border-violet-500/60 !bg-violet-500/20 !text-white' : ''}`}
              title="Afficher ou masquer le code du site"
            >
              <Code className="h-4 w-4" /> Code
            </button>
          )}
          <WebToolsMenu actions={tools.map((tool) => ({ ...tool, disabled: tool.disabled || isProcessing }))} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {isApp && isProcessing && <AppBuildProgress events={appEvents} elapsed={elapsed} plan={appPlan} onCancel={cancelRun} />}
        {((isProcessing && !isApp) || (!isProcessing && operationOutcome)) && <div role="status" className="shrink-0 border-b border-white/10 p-2 text-xs text-zinc-200">{isProcessing ? `${status || 'Traitement…'} · ${elapsed} s` : operationOutcome}</div>}
        {canRestoreHealthy && <button className="p-2 text-xs text-amber-300" onClick={() => {
          if (!lastHealthy.current) return;
          addRevision('Code reçu avant restauration', 'Sauvegarde', files, 'Conservation de la tentative');
          onFilesChange(lastHealthy.current); setCanRestoreHealthy(false);
        }}>Restaurer le dernier projet ayant affiché un rendu (nouveau code conservé dans l’historique)</button>}
        {tab === 'create' && isApp && (
          <AppCreateHero value={heroInput} onChange={setHeroInput} onSubmit={handleCreateSubmit} busy={isProcessing} error={createError} />
        )}
        {tab === 'create' && !isApp && (
          <WebCreateHero
            value={heroInput}
            onChange={setHeroInput}
            onSubmit={handleCreateSubmit}
            attachments={attachments}
            onAttach={(fl) => {
              const { accepted, errors } = validateAttachments(fl, attachments.length);
              setAttachments((a) => [...a, ...accepted]);
              setCreateError(errors.join(' '));
            }}
            onRemoveAttachment={(i) => setAttachments((a) => a.filter((_, k) => k !== i))}
            onCancel={cancelRun}
            busy={isProcessing}
            status={status}
            error={createError}
            used={used}
            model={selectedModel}
            onModelChange={setSelectedModel}
            role={activeRoleMode}
            onRoleChange={setActiveRoleMode}
            onTemplate={handleLoadTemplate}
            onImportZip={() => setIsZipImportModalOpen(true)}
            advancedOpen={advancedOpen}
            onAdvancedToggle={setAdvancedOpen}
            features={features}
            onFeaturesChange={setFeatures}
          />
        )}
        {tab === 'edit' && renderEditBody()}
        {tab === 'export' && (
          <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 py-10">
            <div className="w-full max-w-lg space-y-4">
              <h2 className="text-lg font-bold text-white">Exporter mon {noun}</h2>
              {hasProject ? (
                <WebExportPanel files={files} projectName={projectName} />
              ) : (
                <p className="text-sm text-zinc-400">Crée d'abord {isApp ? 'une appli' : 'un site'}, {isApp ? 'elle' : 'il'} pourra ensuite être exporté{isApp ? 'e' : ''}.</p>
              )}
            </div>
          </div>
        )}
      </div>

      <WebZipImportModal
        isOpen={isZipImportModalOpen}
        onClose={() => setIsZipImportModalOpen(false)}
        onProjectLoaded={handleZipProjectLoaded}
        onOpenExporter={() => setTab('export')}
      />
    </div>
  );
};
