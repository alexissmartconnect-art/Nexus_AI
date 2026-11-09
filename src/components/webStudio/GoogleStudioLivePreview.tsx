import { previewLifecycleScript, previewOutcomeFromMessage, type PreviewOutcome } from '../../lib/previewLifecycle';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Monitor,
  Tablet,
  Smartphone,
  Laptop,
  RotateCcw,
  ExternalLink,
  Maximize2,
  Minimize2,
  Terminal,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  XCircle,
  AlertTriangle,
  Info,
  CheckCircle2,
  Eye,
  Camera,
  Sparkles,
  Loader2,
  Crosshair,
  Target,
  X,
  Check,
  ArrowRight,
  MoreHorizontal,
} from 'lucide-react';
import { WebProjectFile, ConsoleLogEntry } from './webStudioTypes';
import { VisualCorrectionModal } from './VisualCorrectionModal';
import { captureIframeVisualSnapshot, VisualRenderSnapshot } from '../../lib/visualCodeInspector';
import {
  VisualSelection,
  VisualSelectionSource,
  RevisionSourceManifest,
} from '../../lib/visualInspectorTypes';
import { instrumentProjectFilesForPreview } from '../../lib/previewSourceInstrumenter';
import { stripLocalAssetRefs, buildReactLivePreviewHtml, isReactSourceEntryPage, rewriteRelativeCssUrls } from './webStudioPreviewBuilder';
import { normalizeProjectPath } from './webStudioParser';
import { generatePreviewInspectorBridgeScript } from '../../lib/previewInspectorBridge';
import { PREVIEW_SANDBOX_STUDIO, withPreviewStorageShim, isMessageFromFrame } from '../../lib/previewSandbox';
import { detectEntry, dirnameOf, isBackupPath } from './zipPaths';
import { type SiteAssetState, getSiteAssets, getSiteAssetsVersion } from './siteAssetStore';
import { rewriteHtmlForVfs } from './siteAssetResolver';
import { buildSiteIndex, buildVfsPayload } from './siteVfsPayload';
import { buildVfsBootstrapSrcdoc } from './siteVfsRuntime';

/** Script de télémétrie injecté dans chaque page d'aperçu (console, liens, formulaires, navigation multi-pages). */
function buildTelemetryScript(knownPages: string, session: string): string {
  return `
<script>
  (function() {
    const knownHtmlPages = ${knownPages};

    // 0. Snapshot : l'aperçu est sandboxé (origine opaque), le parent ne peut pas lire son DOM.
    // Il demande donc un instantané sérialisé du DOM courant (rendu ensuite dans une copie inerte, sans script).
    window.addEventListener('message', (event) => {
      if (event.source !== window.parent) return;
      const d = event.data;
      if (!d || d.type !== 'STUDIO_REQUEST_SNAPSHOT') return;
      try {
        window.parent.postMessage({ type: 'STUDIO_SNAPSHOT_HTML', requestId: d.requestId, html: '<!DOCTYPE html>' + document.documentElement.outerHTML }, '*');
      } catch (err) {}
    });

    // 1. Console & Error Telemetry Dispatcher
    const sendLog = (type, args) => {
      try {
        const message = Array.from(args).map(a => {
          if (typeof a === 'object') {
            try { return JSON.stringify(a); } catch(e) { return String(a); }
          }
          return String(a);
        }).join(' ');
        window.parent.postMessage({ type: 'STUDIO_CONSOLE_LOG', session: ${JSON.stringify(session)}, logType: type, message }, '*');
      } catch(err) {}
    };

    const origLog = console.log;
    const origWarn = console.warn;
    const origError = console.error;
    const origInfo = console.info;

    console.log = function(...args) { sendLog('log', args); origLog.apply(console, args); };
    console.warn = function(...args) { sendLog('warn', args); origWarn.apply(console, args); };
    console.error = function(...args) { sendLog('error', args); origError.apply(console, args); };
    console.info = function(...args) { sendLog('info', args); origInfo.apply(console, args); };

    window.addEventListener('error', function(event) {
      sendLog('error', [event.message + ' at ' + (event.filename || 'script') + ':' + event.lineno]);
    });

    window.addEventListener('unhandledrejection', function(event) {
      sendLog('error', ['Promise Rejection: ' + (event.reason?.message || event.reason || 'Unknown error')]);
    });

    // 2. In-DOM Toast Notification Helper
    function showPreviewToast(message, icon) {
      icon = icon || '✨';
      let toastContainer = document.getElementById('studio-preview-toast-container');
      if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'studio-preview-toast-container';
        toastContainer.style.position = 'fixed';
        toastContainer.style.bottom = '20px';
        toastContainer.style.right = '20px';
        toastContainer.style.zIndex = '999999';
        toastContainer.style.display = 'flex';
        toastContainer.style.flexDirection = 'column';
        toastContainer.style.gap = '8px';
        toastContainer.style.pointerEvents = 'none';
        toastContainer.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        document.body.appendChild(toastContainer);
      }

      const toast = document.createElement('div');
      toast.style.background = 'rgba(15, 23, 42, 0.95)';
      toast.style.color = '#f8fafc';
      toast.style.padding = '10px 16px';
      toast.style.borderRadius = '10px';
      toast.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.15)';
      toast.style.fontSize = '13px';
      toast.style.fontWeight = '500';
      toast.style.display = 'flex';
      toast.style.alignItems = 'center';
      toast.style.gap = '8px';
      toast.style.backdropFilter = 'blur(8px)';
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px) scale(0.95)';
      toast.style.transition = 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)';
      toast.innerHTML = '<span style="font-size: 15px;">' + icon + '</span><span>' + message + '</span>';

      toastContainer.appendChild(toast);
      requestAnimationFrame(function() {
        toast.style.opacity = '1';
        toast.style.transform = 'translateY(0) scale(1)';
      });

      setTimeout(function() {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px) scale(0.95)';
        setTimeout(function() { toast.remove(); }, 300);
      }, 3200);
    }

    // 3. Real Website Direct DOM Link Interceptor (Anchors, Relative Pages, External)
    document.addEventListener('click', function(e) {
      const anchor = e.target.closest('a');
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      if (!href || href === '#' || href === 'javascript:void(0)' || href === 'javascript:;' || href.startsWith('javascript:')) {
        return;
      }

      // Special Protocols (mailto:, tel:)
      if (href.startsWith('mailto:') || href.startsWith('tel:')) {
        return;
      }

      // External Links (http / https)
      if (href.startsWith('http://') || href.startsWith('https://')) {
        e.preventDefault();
        try {
          window.open(href, '_blank', 'noopener,noreferrer');
        } catch(err) {}
        sendLog('info', ['Ouverture sécurisée du lien externe : ' + href]);
        showPreviewToast('Lien externe ouvert : ' + href, '🌐');
        return;
      }

      // Anchor Links (#section, #pricing, #hero, etc.)
      if (href.startsWith('#')) {
        e.preventDefault();
        const targetId = href.substring(1);
        if (!targetId || targetId === '' || targetId === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          sendLog('info', ['Défilement fluide vers le haut de page']);
          return;
        }

        const targetEl = document.getElementById(targetId) ||
          document.querySelector('[name="' + targetId + '"]') ||
          (targetId.match(/^[a-zA-Z0-9_-]+$/) ? document.querySelector('#' + targetId) : null) ||
          document.querySelector('.' + targetId);

        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          sendLog('info', ['Navigation fluide vers #' + targetId]);
        } else {
          showPreviewToast('Section #' + targetId + ' (Simulation ancre)', '🔍');
        }
        return;
      }

      // Relative Page Navigation (e.g. "about.html", "./contact.html", "/pricing.html", "services")
      e.preventDefault();
      // (antislashs doublés : dans un gabarit, \. et \/ perdraient leur antislash et casseraient la regex)
      const cleanPath = href.replace(/^(\\.\\/|\\/)/, '');
      const normalizedPath = cleanPath.endsWith('.html') || cleanPath.endsWith('.htm') ? cleanPath : cleanPath + '.html';

      const matchExists = knownHtmlPages.some(function(p) {
        return p.toLowerCase() === normalizedPath.toLowerCase() || p.endsWith('/' + normalizedPath);
      });

      if (matchExists) {
        sendLog('info', ['Navigation vers la page du projet : ' + normalizedPath]);
        window.parent.postMessage({ type: 'STUDIO_NAVIGATE_PAGE', targetPage: normalizedPath }, '*');
      } else {
        const localSection = document.getElementById(cleanPath.replace('.html', ''));
        if (localSection) {
          localSection.scrollIntoView({ behavior: 'smooth' });
          sendLog('info', ['Redirection locale vers la section #' + cleanPath]);
        } else {
          sendLog('info', ['Navigation vers : ' + href]);
          window.parent.postMessage({ type: 'STUDIO_NAVIGATE_PAGE', targetPage: normalizedPath }, '*');
        }
      }
    }, false);

    // 4. Form Submission Interceptor (Bubble phase to respect script handlers)
    document.addEventListener('submit', function(e) {
      const form = e.target;
      if (!form || !(form instanceof HTMLFormElement)) return;
      
      // If the page's own script didn't intercept it, provide smooth interactive feedback
      if (!e.defaultPrevented) {
        e.preventDefault();
        try {
          const formData = new FormData(form);
          const values = {};
          formData.forEach(function(val, key) { values[key] = val; });
          sendLog('log', ['Formulaire soumis dans le bac à sable (aucun envoi réseau) :', JSON.stringify(values)]);
          showPreviewToast('Aperçu bac à sable : soumission interceptée (aucune donnée envoyée)', 'ℹ️');
          if (typeof form.reset === 'function') {
            form.reset();
          }
        } catch(err) {
          showPreviewToast('Aperçu bac à sable : soumission interceptée (aucune donnée envoyée)', 'ℹ️');
        }
      }
    }, false);
  })();
</script>`;
}

interface GoogleStudioLivePreviewProps {
  files: WebProjectFile[];
  assets?: SiteAssetState | null;
  onPreviewState?: (outcome: PreviewOutcome) => void;
  projectName?: string;
  onRefresh?: () => void;
  onRequestEditInChat?: (elementDesc: string) => void;
  onTriggerSelfCorrection?: (
    prompt: string,
    attachment: { name: string; type: string; size: number; dataUrl: string }
  ) => void;
  isInspectorActive?: boolean;
  onToggleInspector?: (active: boolean) => void;
  selectedElement?: VisualSelection | null;
  onSelectElement?: (selection: VisualSelection | null) => void;
}

export const GoogleStudioLivePreview: React.FC<GoogleStudioLivePreviewProps> = ({
  files,
  projectName = 'Studio Web Preview',
  onRefresh,
  onRequestEditInChat,
  onTriggerSelfCorrection,
  isInspectorActive: isInspectorActiveProp,
  onToggleInspector,
  selectedElement: selectedElementProp,
  onSelectElement,
  onPreviewState,
  assets: suppliedAssets,
}) => {
  const [deviceMode, setDeviceMode] = useState<'desktop' | 'laptop' | 'tablet' | 'mobile'>('desktop');
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogEntry[]>([]);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState<boolean>(false);

  // Visual Live Inspector Controller
  const [internalInspectorActive, setInternalInspectorActive] = useState<boolean>(false);
  const effectiveInspectorActive = isInspectorActiveProp !== undefined ? isInspectorActiveProp : internalInspectorActive;

  const [internalSelectedElement, setInternalSelectedElement] = useState<VisualSelection | null>(null);
  const effectiveSelectedElement = selectedElementProp !== undefined ? selectedElementProp : internalSelectedElement;

  const [hoveredElementInfo, setHoveredElementInfo] = useState<{ tagName: string; selector: string } | null>(null);

  const previewSessionIdRef = useRef<string>(`ses_${Math.random().toString(36).substring(2, 9)}`);
  const manifestRef = useRef<RevisionSourceManifest>({});

  const handleToggleInspector = (active: boolean) => {
    if (onToggleInspector) {
      onToggleInspector(active);
    } else {
      setInternalInspectorActive(active);
    }
  };

  const handleSelectElement = (sel: VisualSelection | null) => {
    if (onSelectElement) {
      onSelectElement(sel);
    } else {
      setInternalSelectedElement(sel);
    }
  };

  // Visual Inspection & Multimodal Self-Correction State
  const [isVisualModalOpen, setIsVisualModalOpen] = useState(false);
  const [visualSnapshot, setVisualSnapshot] = useState<VisualRenderSnapshot | null>(null);
  const [isCapturingSnapshot, setIsCapturingSnapshot] = useState(false);

  // Multi-page navigation history & current page state
  // Les sauvegardes (index.pre-fix-….html) ne sont jamais proposées ni choisies comme page d'accueil.
  const htmlFiles = files.filter(
    (f) => (f.path.toLowerCase().endsWith('.html') || f.path.toLowerCase().endsWith('.htm')) && !isBackupPath(f.path),
  );
  const siteAssets = suppliedAssets === undefined ? getSiteAssets() : suppliedAssets;
  const siteAssetsVersion = getSiteAssetsVersion();
  // Le magasin d'assets ne s'applique que si le projet courant est bien celui de l'archive (point d'entrée présent).
  const vfsActive = siteAssets !== null && (!siteAssets.entryPath || files.some((f) => f.path === siteAssets.entryPath));
  const pickEntryPage = (): string => {
    const storeEntry = siteAssets?.entryPath;
    if (storeEntry && htmlFiles.some((f) => f.path === storeEntry)) return storeEntry;
    return detectEntry(htmlFiles.map((f) => f.path)).entryPath || (htmlFiles[0]?.path ?? 'index.html');
  };
  const initialPage = pickEntryPage();
  const [currentPagePath, setCurrentPagePath] = useState<string>(initialPage);
  const runtimeSession = useMemo(() => crypto.randomUUID(), [files, currentPagePath]);
  const reportRef = useRef(onPreviewState);
  reportRef.current = onPreviewState;
  const [runtimeOutcome, setRuntimeOutcome] = useState<PreviewOutcome>({state:'preparing'});
  const runtimeOutcomeRef = useRef(runtimeOutcome); runtimeOutcomeRef.current = runtimeOutcome;
  useEffect(() => {
    const initial: PreviewOutcome = {state:'preparing',message:'Préparation et démarrage de l’aperçu…'};
    runtimeOutcomeRef.current = initial; setRuntimeOutcome(initial); reportRef.current?.(initial); setConsoleLogs([]);
    const timer = setTimeout(() => {
      if (runtimeOutcomeRef.current.state !== 'preparing') return;
      const next: PreviewOutcome = {state:'error',message:'Aucun rendu confirmé après 30 s. Le nouveau code est conservé.'};
      setRuntimeOutcome(next); reportRef.current?.(next);
    },30000);
    return () => clearTimeout(timer);
  },[runtimeSession]);

  const [navHistory, setNavHistory] = useState<string[]>([initialPage]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Capture Visual Snapshot
  const handleCaptureVisualInspection = useCallback(async () => {
    if (!iframeRef.current) return;
    setIsCapturingSnapshot(true);
    try {
      const errors = consoleLogs.filter((l) => l.type === 'error').map((l) => l.message);
      const snapshot = await captureIframeVisualSnapshot(
        iframeRef.current,
        deviceMode,
        currentPagePath,
        errors
      );
      setVisualSnapshot(snapshot);
      setIsVisualModalOpen(true);
    } catch (err) {
      console.warn('[GoogleStudioLivePreview] Capture error:', err);
    } finally {
      setIsCapturingSnapshot(false);
    }
  }, [consoleLogs, deviceMode, currentPagePath]);

  // Sync if files change and current page is deleted
  useEffect(() => {
    if (htmlFiles.length > 0 && !htmlFiles.some((f) => f.path === currentPagePath)) {
      const fallback = pickEntryPage();
      setCurrentPagePath(fallback);
      setNavHistory([fallback]);
      setHistoryIndex(0);
    }
  }, [files, htmlFiles, currentPagePath]);

  // Navigate to a page
  const navigateToPage = (targetPath: string) => {
    if (vfsActive && siteAssets) {
      // Site importé : la cible est résolue comme le ferait un serveur web (URL propres, index.html, casse).
      const index = buildSiteIndex(files, siteAssets);
      const hit = index.has(targetPath) ? targetPath : index.resolve(targetPath, dirnameOf(currentPagePath));
      if (!hit || !/\.html?$/i.test(hit) || isBackupPath(hit)) {
        setConsoleLogs((prev) => [
          ...prev.slice(-99),
          { id: Math.random().toString(36).substring(2, 9), type: 'warn', message: `Lien non résolu dans l'archive : ${targetPath}`, timestamp: Date.now() },
        ]);
        return;
      }
      const newHistory = navHistory.slice(0, historyIndex + 1);
      newHistory.push(hit);
      setNavHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);
      setCurrentPagePath(hit);
      return;
    }
    let cleanPath = targetPath.replace(/^\//, '').replace(/^\.\//, '');
    if (!cleanPath.endsWith('.html') && !cleanPath.endsWith('.htm')) {
      cleanPath = `${cleanPath}.html`;
    }

    const matchedFile = htmlFiles.find(
      (f) => f.path === cleanPath || f.path.toLowerCase() === cleanPath.toLowerCase() || f.path.endsWith('/' + cleanPath)
    );

    const destination = matchedFile ? matchedFile.path : cleanPath;
    const newHistory = navHistory.slice(0, historyIndex + 1);
    newHistory.push(destination);
    setNavHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    setCurrentPagePath(destination);
  };

  const handleBack = () => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      setCurrentPagePath(navHistory[prevIndex]);
    }
  };

  const handleForward = () => {
    if (historyIndex < navHistory.length - 1) {
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      setCurrentPagePath(navHistory[nextIndex]);
    }
  };

  // Instrument files for authoritative source mapping
  const { instrumentedFiles, manifest } = React.useMemo(() => {
    return instrumentProjectFilesForPreview(files, currentPagePath);
  }, [files, currentPagePath]);

  manifestRef.current = manifest;

  // Generate preview HTML for the current page
  const generatedHtml = React.useMemo(() => {
    // Site importé (ZIP) : rendu par le runtime VFS (voir plus bas), pas de bundle fusionné.
    if (vfsActive) return '';
    const currentTargetFile =
      instrumentedFiles.find(
        (f) => f.path === currentPagePath || f.path.toLowerCase() === currentPagePath.toLowerCase()
      ) ||
      instrumentedFiles.find((f) => f.path.toLowerCase().endsWith('.html') || f.path.toLowerCase().endsWith('.htm')) ||
      files[0];

    const htmlContent = currentTargetFile
      ? currentTargetFile.content
      : '<!DOCTYPE html><html><body class="p-8 text-center font-sans bg-slate-900 text-white"><h1 class="text-2xl font-bold">Page introuvable</h1><p class="text-slate-400 mt-2">La page demandée n\'existe pas dans le projet.</p></body></html>';

    // Extract all CSS files (rewriting relative url(../...) from subdirectories)
    const cssFiles = files.filter((f) => f.path.endsWith('.css'));
    const cssBundle = cssFiles.map((f) => `/* --- ${f.path} --- */\n${rewriteRelativeCssUrls(f.content, f.path)}`).join('\n\n');

    // Extract all JS files
    const jsFiles = files.filter((f) => f.path.endsWith('.js'));
    const jsBundle = jsFiles.map((f) => `/* --- ${f.path} --- */\n${f.content}`).join('\n\n');

    // List of known HTML pages for client-side routing
    const knownPages = JSON.stringify(htmlFiles.map((f) => f.path));

    // Inject console log interceptor, interactive DOM link stabilizer, anchor smoother, and multi-page router
    const telemetryScript = buildTelemetryScript(knownPages, runtimeSession) + previewLifecycleScript(runtimeSession, isReactSourceEntryPage(files, currentTargetFile?.path));

    let mergedHtml = htmlContent;

    // Projet Vite/React (source .tsx) : la page charge /src/main.tsx, illisible tel quel par le navigateur.
    // On rend les vrais modules via le mini-bundler, sinon l'aperçu reste noir (#root vide).
    const reactEntry = isReactSourceEntryPage(files, currentTargetFile?.path);
    if (reactEntry) {
      mergedHtml = buildReactLivePreviewHtml(files, 'Aperçu');
    } else {
    // Neutralise les références locales <link>/<script src> (404 dans un srcdoc) :
    // le contenu CSS/JS du projet est injecté juste en dessous.
    mergedHtml = stripLocalAssetRefs(mergedHtml, new Set(files.map((f) => normalizeProjectPath(f.path))));

    const baseResetStyle = `<style data-injected-reset="true">
html, body {
  width: 100% !important;
  min-height: 100% !important;
  margin: 0 !important;
  padding: 0 !important;
  box-sizing: border-box !important;
  overflow-x: hidden !important;
  overflow-y: auto !important;
}
</style>`;

    if (mergedHtml.includes('</head>')) {
      mergedHtml = mergedHtml.replace('</head>', `${baseResetStyle}\n</head>`);
    } else {
      mergedHtml = `${baseResetStyle}\n${mergedHtml}`;
    }

    if (cssBundle.trim()) {
      const styleTag = `<style data-injected-css="true">\n${cssBundle}\n</style>`;
      if (mergedHtml.includes('</head>')) {
        mergedHtml = mergedHtml.replace('</head>', `${styleTag}\n</head>`);
      } else {
        mergedHtml = `${styleTag}\n${mergedHtml}`;
      }
    }

    if (jsBundle.trim()) {
      const scriptTag = `<script data-injected-js="true">\n${jsBundle}\n</script>`;
      if (mergedHtml.includes('</body>')) {
        mergedHtml = mergedHtml.replace('</body>', `${scriptTag}\n</body>`);
      } else {
        mergedHtml = `${mergedHtml}\n${scriptTag}`;
      }
    }

    }

    // Inject Preview Inspector Bridge Script
    const bridgeScript = generatePreviewInspectorBridgeScript(previewSessionIdRef.current);
    if (mergedHtml.includes('</body>')) {
      mergedHtml = mergedHtml.replace('</body>', `${bridgeScript}\n</body>`);
    } else {
      mergedHtml = `${mergedHtml}\n${bridgeScript}`;
    }

    if (mergedHtml.includes('<head>')) {
      return withPreviewStorageShim(mergedHtml.replace('<head>', `<head>${telemetryScript}`));
    }
    return withPreviewStorageShim(`${telemetryScript}${mergedHtml}`);
  }, [files, currentPagePath, htmlFiles, instrumentedFiles, vfsActive, runtimeSession]);

  // ---------------------------------------------------------------------------
  // Aperçu d'un site importé (ZIP) : documents + assets servis par le runtime VFS de l'iframe.
  // ---------------------------------------------------------------------------
  const [vfsSession, setVfsSession] = useState<string>('');
  const [vfsStatus, setVfsStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [vfsError, setVfsError] = useState<string | null>(null);
  const [vfsNotice, setVfsNotice] = useState<string | null>(null);
  const [vfsReloadNonce, setVfsReloadNonce] = useState<number>(0);
  const vfsRuntimeRef = useRef<{ session: string; onReady: () => void } | null>(null);

  const htmlPathsKey = htmlFiles.map((f) => f.path).join('\n');
  const vfsPageHtml = React.useMemo(() => {
    if (!vfsActive || !siteAssets) return null;
    const target =
      instrumentedFiles.find((f) => f.path === currentPagePath) ||
      instrumentedFiles.find((f) => f.path.toLowerCase() === currentPagePath.toLowerCase()) ||
      // Page courante pas encore resynchronisée (nouveau projet) : même repli que l'aperçu fusionné,
      // sinon l'iframe VFS reste vide (écran noir).
      instrumentedFiles.find((f) => f.path === pickEntryPage()) ||
      instrumentedFiles.find((f) => /\.html?$/i.test(f.path) && !isBackupPath(f.path));
    if (!target) return null;
    const index = buildSiteIndex(files, siteAssets);
    const source = isReactSourceEntryPage(files, target.path) ? buildReactLivePreviewHtml(files, 'Aperçu') : target.content;
    let html = rewriteHtmlForVfs(source, target.path, index);
    const telemetry = buildTelemetryScript(JSON.stringify(htmlFiles.map((f) => f.path)), runtimeSession) + previewLifecycleScript(runtimeSession, isReactSourceEntryPage(files,target.path));
    const bridge = generatePreviewInspectorBridgeScript(previewSessionIdRef.current);
    if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => `${m}${telemetry}`);
    else if (/<html[^>]*>/i.test(html)) html = html.replace(/<html[^>]*>/i, (m) => `${m}<head>${telemetry}</head>`);
    else html = `${telemetry}${html}`;
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => `${bridge}\n</body>`) : `${html}\n${bridge}`;
    return { html: withPreviewStorageShim(html), pagePath: target.path, webRoot: siteAssets.webRoot };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vfsActive, siteAssets, siteAssetsVersion, files, currentPagePath, instrumentedFiles, htmlPathsKey, runtimeSession]);

  useEffect(() => {
    if (!vfsPageHtml || !siteAssets) {
      vfsRuntimeRef.current = null;
      setVfsSession('');
      setVfsStatus('idle');
      return;
    }
    const session = `vfs_${Math.random().toString(36).slice(2, 10)}`;
    let cancelled = false;
    let frameReady = false;
    let payload: Awaited<ReturnType<typeof buildVfsPayload>> | null = null;
    const trySend = () => {
      if (cancelled || !frameReady || !payload) return;
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      frameReady = false;
      win.postMessage(
        {
          type: 'NX_VFS_INIT',
          session,
          html: vfsPageHtml.html,
          pagePath: vfsPageHtml.pagePath,
          webRoot: vfsPageHtml.webRoot,
          paths: payload.paths,
          blobs: payload.blobs,
          css: payload.css,
        },
        '*',
      );
    };
    vfsRuntimeRef.current = {
      session,
      onReady: () => {
        frameReady = true;
        trySend();
      },
    };
    setVfsStatus('loading');
    setVfsError(null);
    setVfsSession(session);
    buildVfsPayload(files, siteAssets)
      .then((p) => {
        if (cancelled) return;
        payload = p;
        const notes: string[] = [];
        if (p.stats.skippedForBudget > 0) notes.push(`${p.stats.skippedForBudget} média(s) lourd(s) non chargé(s) dans l'aperçu (budget mémoire)`);
        if (p.stats.failed > 0) notes.push(`${p.stats.failed} fichier(s) illisible(s)`);
        setVfsNotice(notes.length ? notes.join(' · ') : null);
        trySend();
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[GoogleStudioLivePreview] Chargement des ressources du site:', err);
        setVfsStatus('error');
        const outcome: PreviewOutcome = {state:'error',message:'Impossible de charger les ressources du site.'};
        runtimeOutcomeRef.current=outcome; setRuntimeOutcome(outcome); reportRef.current?.(outcome);
        setVfsError(`Impossible de charger les ressources du site (${String(err?.message || err).slice(0, 140)}). Le navigateur manque peut-être de mémoire : retire les vidéos les plus lourdes de l'archive.`);
      });
    return () => {
      cancelled = true;
      if (vfsRuntimeRef.current?.session === session) vfsRuntimeRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vfsPageHtml, vfsReloadNonce]);

  // Nouvelle archive importée : on repart de sa page d'accueil.
  useEffect(() => {
    if (!vfsActive) return;
    const entry = pickEntryPage();
    setCurrentPagePath(entry);
    setNavHistory([entry]);
    setHistoryIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteAssets, siteAssetsVersion]);

  // Keep iframe srcdoc synchronized in real-time whenever generatedHtml changes
  useEffect(() => {
    if (!vfsActive && iframeRef.current) {
      iframeRef.current.srcdoc = generatedHtml;
    }
  }, [generatedHtml, vfsActive]);

  // Listen to postMessages from iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // L'aperçu est sandboxé (origine opaque « null ») : on n'accepte que les messages de CETTE iframe.
      if (!isMessageFromFrame(event, iframeRef.current)) return;
      const outcome = previewOutcomeFromMessage(event, iframeRef.current?.contentWindow, runtimeSession, window.location.origin);
      if (outcome) {
        if (runtimeOutcomeRef.current.state === 'error' && outcome.state === 'ready') return;
        runtimeOutcomeRef.current = outcome;
        setRuntimeOutcome(outcome); reportRef.current?.(outcome);
        return;
      }

      if (event.data && typeof event.data === 'object') {
        const { type } = event.data;

        if (typeof type === 'string' && type.startsWith('NX_VFS_')) {
          const rt = vfsRuntimeRef.current;
          if (!rt || event.data.session !== rt.session) return;
          if (type === 'NX_VFS_READY') rt.onReady();
          else if (type === 'NX_VFS_LOADED') setVfsStatus('ready');
          else if (type === 'NX_VFS_ERROR') {
            setVfsStatus('error');
            const result: PreviewOutcome = {state:'error',message:String(event.data.message || 'Erreur du site importé')};
            runtimeOutcomeRef.current = result; setRuntimeOutcome(result); reportRef.current?.(result);
            setVfsError(`Le site n'a pas pu démarrer dans l'aperçu : ${String(event.data.message || 'erreur inconnue').slice(0, 200)}`);
          }
          return;
        }

        if (type === 'STUDIO_CONSOLE_LOG') {
          if(event.data.session !== runtimeSession || (event.origin !== 'null' && event.origin !== window.location.origin) || typeof event.data.message !== 'string' || !['log','info','warn','error'].includes(event.data.logType)) return;
          const newEntry: ConsoleLogEntry = {
            id: Math.random().toString(36).substring(2, 9),
            type: event.data.logType || 'log',
            message: event.data.message || '',
            timestamp: Date.now(),
          };
          setConsoleLogs((prev) => [...prev.slice(-99), newEntry]);
          if (newEntry.type === 'error') { const result: PreviewOutcome = {state:'error',message:newEntry.message.slice(0,400)}; runtimeOutcomeRef.current = result; setRuntimeOutcome(result); reportRef.current?.(result); }
        } else if (type === 'STUDIO_NAVIGATE_PAGE' && event.data.targetPage) {
          navigateToPage(event.data.targetPage);
        } else if (type === 'NEXUS_ELEMENT_SELECTED') {
          const rawSel = event.data.selection;
          if (rawSel) {
            // Authoritative manifest lookup: NEVER invent file/line from DOM alone
            let resolvedSource: VisualSelectionSource | undefined = undefined;
            if (rawSel.rawSourceId && manifestRef.current[rawSel.rawSourceId]) {
              const entry = manifestRef.current[rawSel.rawSourceId];
              resolvedSource = {
                file: entry.file,
                line: entry.line,
                column: entry.column,
                component: entry.component,
              };
            }

            const completeSelection: VisualSelection = {
              projectId: projectName || 'current',
              revisionId: 'current',
              previewSessionId: previewSessionIdRef.current,
              sourceId: rawSel.rawSourceId,
              selector: rawSel.selector,
              tagName: rawSel.tagName,
              id: rawSel.id,
              classNames: rawSel.classNames,
              text: rawSel.text,
              viewport: rawSel.viewport,
              rect: rawSel.rect,
              computedStyle: rawSel.computedStyle,
              source: resolvedSource,
            };

            handleSelectElement(completeSelection);
          }
        } else if (type === 'NEXUS_ELEMENT_HOVERED') {
          if (event.data.info) {
            setHoveredElementInfo(event.data.info);
          }
        } else if (type === 'NEXUS_INSPECTOR_READY') {
          // Sync inspector mode to newly loaded iframe document
          if (iframeRef.current && iframeRef.current.contentWindow) {
            try {
              iframeRef.current.contentWindow.postMessage(
                {
                  type: 'NEXUS_SET_INSPECTOR_MODE',
                  enabled: effectiveInspectorActive,
                  previewSessionId: previewSessionIdRef.current,
                },
                '*'
              );
            } catch (e) {}
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [htmlFiles, navHistory, historyIndex, effectiveInspectorActive, projectName, runtimeSession]);

  // Synchronize inspector mode when user toggles it
  useEffect(() => {
    if (iframeRef.current && iframeRef.current.contentWindow) {
      try {
        iframeRef.current.contentWindow.postMessage(
          {
            type: 'NEXUS_SET_INSPECTOR_MODE',
            enabled: effectiveInspectorActive,
            previewSessionId: previewSessionIdRef.current,
          },
          '*'
        );
      } catch (e) {}
    }
  }, [effectiveInspectorActive, generatedHtml]);

  // Synchronize selection clearing
  useEffect(() => {
    if (!effectiveSelectedElement && iframeRef.current && iframeRef.current.contentWindow) {
      try {
        iframeRef.current.contentWindow.postMessage(
          {
            type: 'NEXUS_CLEAR_SELECTION',
            previewSessionId: previewSessionIdRef.current,
          },
          '*'
        );
      } catch (e) {}
    }
  }, [effectiveSelectedElement]);

  // Handle hard refresh
  const handleHardRefresh = () => {
    setIsRefreshing(true);
    setConsoleLogs([]);
    if (vfsActive) setVfsReloadNonce((n) => n + 1);
    else if (iframeRef.current) {
      iframeRef.current.srcdoc = generatedHtml;
    }
    onRefresh?.();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  // Keyboard shortcut: Escape to exit fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  // Open in new tab securely via Blob
  const handleOpenNewTab = () => {
    if (vfsActive) {
      setVfsNotice("« Ouvrir dans un onglet » n'est pas disponible pour un site importé (ses ressources ne vivent que dans l'aperçu). Utilise l'export ZIP.");
      return;
    }
    try {
      const blob = new Blob([generatedHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('Erreur lors de l\'ouverture dans un nouvel onglet:', err);
    }
  };

  // Get device container styles
  // Le cadre de l'appareil remplit toute la zone d'aperçu : en « ordinateur » il est
  // positionné en absolu (taille 100 % définie, compensée par le zoom) ; pour les autres
  // appareils la largeur est fixe et la hauteur s'étire (align-items: stretch) jusqu'à maxHeight.
  const getDeviceFrameStyles = (): React.CSSProperties => {
    switch (deviceMode) {
      case 'laptop':
        return { width: '100%', maxWidth: '1200px', maxHeight: '780px', alignSelf: 'center' };
      case 'tablet':
        return { width: '768px', maxWidth: '100%', maxHeight: '900px' };
      case 'mobile':
        return { width: '375px', maxWidth: '100%', maxHeight: '740px' };
      case 'desktop':
      default: {
        const factor = 100 / Math.max(zoomLevel, 10);
        return { width: `${factor * 100}%`, height: `${factor * 100}%` };
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className={`flex flex-col min-h-0 flex-1 w-full bg-[#080a14] border border-white/10 rounded-2xl overflow-hidden shadow-2xl transition-all ${
        isFullscreen ? 'fixed inset-0 z-[99999] rounded-none w-screen h-screen' : ''
      }`}
    >
      {/* Barre simple : appareils, rechargement, menu d'outils */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0e111d] px-3 py-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-white/5 p-0.5" role="group" aria-label="Taille de l'aperçu">
            {([
              ['desktop', Monitor, 'Ordinateur'],
              ['tablet', Tablet, 'Tablette'],
              ['mobile', Smartphone, 'Mobile'],
            ] as const).map(([mode, Icon, label]) => (
              <button
                key={mode}
                onClick={() => setDeviceMode(mode)}
                aria-pressed={deviceMode === mode}
                className={`inline-flex h-7 w-8 items-center justify-center rounded-md transition cursor-pointer ${
                  deviceMode === mode ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
                title={label}
                aria-label={label}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>

          {navHistory.length > 1 && (
            <div className="flex items-center">
              <button onClick={handleBack} disabled={historyIndex <= 0} className="p-1 rounded-lg text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer" title="Page précédente" aria-label="Page précédente">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button onClick={handleForward} disabled={historyIndex >= navHistory.length - 1} className="p-1 rounded-lg text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer" title="Page suivante" aria-label="Page suivante">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {htmlFiles.length > 1 && (
            <select
              value={currentPagePath}
              onChange={(e) => navigateToPage(e.target.value)}
              aria-label="Page affichée"
              className="max-w-[180px] truncate rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-200 focus:outline-none"
            >
              {htmlFiles.map((hf) => (
                <option key={hf.path} value={hf.path} className="bg-slate-900 text-white">
                  {hf.path}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1">
          {effectiveInspectorActive && (
            <span className="mr-1 inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-200">
              <Crosshair className="h-3 w-3" /> Sélection active
            </span>
          )}
          <button
            onClick={handleHardRefresh}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white cursor-pointer ${isRefreshing ? 'animate-spin' : ''}`}
            title="Recharger l'aperçu"
            aria-label="Recharger l'aperçu"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <div className="relative">
            <button
              onClick={() => setIsToolsMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={isToolsMenuOpen}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
              title="Outils de l'aperçu"
              aria-label="Outils de l'aperçu"
            >
              <MoreHorizontal className="h-4 w-4" />
              {consoleLogs.some((l) => l.type === 'error') && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}
            </button>
            {isToolsMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsToolsMenuOpen(false)} />
                <div role="menu" className="absolute right-0 top-9 z-50 w-72 rounded-xl border border-white/15 bg-[#12131e] p-1.5 shadow-2xl">
                  <button role="menuitem" onClick={() => { handleToggleInspector(!effectiveInspectorActive); setIsToolsMenuOpen(false); }} className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-white/5 cursor-pointer">
                    <Crosshair className="mt-0.5 h-4 w-4 text-violet-300" />
                    <span><span className="block text-xs font-semibold text-white">{effectiveInspectorActive ? 'Arrêter la sélection' : 'Choisir un élément à modifier'}</span><span className="block text-[11px] text-zinc-400">Clique sur une partie du site pour la cibler dans le chat.</span></span>
                  </button>
                  <button role="menuitem" disabled={isCapturingSnapshot} onClick={() => { setIsToolsMenuOpen(false); handleCaptureVisualInspection(); }} className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-white/5 disabled:opacity-50 cursor-pointer">
                    {isCapturingSnapshot ? <Loader2 className="mt-0.5 h-4 w-4 animate-spin text-violet-300" /> : <Eye className="mt-0.5 h-4 w-4 text-violet-300" />}
                    <span><span className="block text-xs font-semibold text-white">Vérifier le rendu et corriger</span><span className="block text-[11px] text-zinc-400">L'IA regarde la page et propose des corrections (Vision IA).</span></span>
                  </button>
                  <button role="menuitem" onClick={() => { setIsConsoleOpen((v) => !v); setIsToolsMenuOpen(false); }} className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-white/5 cursor-pointer">
                    <Terminal className="mt-0.5 h-4 w-4 text-violet-300" />
                    <span><span className="block text-xs font-semibold text-white">Messages d'erreur (console){consoleLogs.length > 0 ? ` · ${consoleLogs.filter(l => l.type === 'error').length} erreur(s) / ${consoleLogs.length} message(s)` : ''}</span><span className="block text-[11px] text-zinc-400">Voir ce que le navigateur signale sur la page.</span></span>
                  </button>
                  <button role="menuitem" onClick={() => { setIsToolsMenuOpen(false); handleOpenNewTab(); }} className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-white/5 cursor-pointer">
                    <ExternalLink className="mt-0.5 h-4 w-4 text-violet-300" />
                    <span><span className="block text-xs font-semibold text-white">Ouvrir dans un nouvel onglet</span><span className="block text-[11px] text-zinc-400">Le site seul, sans le studio.</span></span>
                  </button>
                  <button role="menuitem" onClick={() => { setIsFullscreen((v) => !v); setIsToolsMenuOpen(false); }} className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-white/5 cursor-pointer">
                    {isFullscreen ? <Minimize2 className="mt-0.5 h-4 w-4 text-violet-300" /> : <Maximize2 className="mt-0.5 h-4 w-4 text-violet-300" />}
                    <span><span className="block text-xs font-semibold text-white">{isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}</span><span className="block text-[11px] text-zinc-400">Échap pour revenir.</span></span>
                  </button>
                  <div className="mt-1 flex items-center justify-between border-t border-white/10 px-2.5 pb-1 pt-2 text-xs text-zinc-300">
                    <span>Zoom</span>
                    <span className="flex items-center gap-1">
                      <button onClick={() => setZoomLevel((z) => Math.max(50, z - 10))} className="rounded p-1 hover:bg-white/10 cursor-pointer" aria-label="Dézoomer"><ZoomOut className="h-3.5 w-3.5" /></button>
                      <span className="w-10 text-center font-mono text-[11px]">{zoomLevel}%</span>
                      <button onClick={() => setZoomLevel((z) => Math.min(150, z + 10))} className="rounded p-1 hover:bg-white/10 cursor-pointer" aria-label="Zoomer"><ZoomIn className="h-3.5 w-3.5" /></button>
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {effectiveInspectorActive && (
        <div className="flex items-center justify-between gap-2 border-b border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-xs shrink-0 min-w-0">
          <span className="truncate text-violet-100">
            Clique sur une partie du site pour la cibler.
            {hoveredElementInfo && (
              <span className="ml-2 font-mono text-[11px] text-violet-300">&lt;{hoveredElementInfo.tagName.toLowerCase()}&gt;</span>
            )}
          </span>
          <button onClick={() => handleToggleInspector(false)} className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/10 cursor-pointer">
            Terminer
          </button>
        </div>
      )}

      {/* Main Sandbox Canvas Area */}
      <div
        className={`flex-1 min-h-0 min-w-0 relative bg-[#04060b] flex ${
          deviceMode === 'desktop'
            ? 'items-stretch justify-start p-0 overflow-hidden'
            : 'items-stretch justify-center p-2 sm:p-4 overflow-auto'
        } w-full`}
      >
        {/* Device Wrapper */}
        <div
          style={{
            ...getDeviceFrameStyles(),
            transform: zoomLevel !== 100 ? `scale(${zoomLevel / 100})` : undefined,
            transformOrigin: deviceMode === 'desktop' ? 'top left' : 'center center',
            transition: 'width 0.2s ease, height 0.2s ease, max-width 0.2s ease, max-height 0.2s ease',
          }}
          className={`relative flex flex-col bg-white overflow-hidden shadow-2xl transition-all ${
            deviceMode !== 'desktop'
              ? 'rounded-2xl border-4 border-[#1f2438] ring-1 ring-white/10 shrink-0 min-h-[320px]'
              : 'absolute left-0 top-0'
          }`}
        >
          <div role={runtimeOutcome.state === 'error' ? 'alert' : 'status'} className="shrink-0 border-b border-white/10 px-3 py-2 text-xs text-zinc-200">
            {runtimeOutcome.state === 'error' ? 'Aperçu en erreur : ' : runtimeOutcome.state === 'preparing' ? 'En cours : ' : 'Premier rendu reçu : '}{runtimeOutcome.message}
            {files.some(f => /(?:motion\/react|framer-motion)/.test(f.content)) && <span className="ml-2 text-amber-300">Animations motion : aperçu statique limité, pas de vidéo MP4.</span>}
          </div>
          {/* Iframe Screen */}
          <iframe
            ref={iframeRef}
            key={vfsActive ? `vfs-${vfsSession}` : runtimeSession}
            srcDoc={vfsActive ? (vfsSession ? buildVfsBootstrapSrcdoc(vfsSession) : '') : generatedHtml}
            title="Google Studio Live Sandbox Preview"
            className="block min-h-0 w-full flex-1 border-0 bg-[#090b14]"
            sandbox={PREVIEW_SANDBOX_STUDIO}
          />
          {vfsActive && vfsStatus === 'loading' && (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#090b14]/90 text-sm text-zinc-300" role="status" aria-live="polite">
              <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
              <span>Chargement du site importé…</span>
            </div>
          )}
          {vfsActive && vfsStatus === 'error' && vfsError && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[#090b14]/95 p-6 text-center" role="alert">
              <AlertTriangle className="h-7 w-7 text-red-400" />
              <p className="max-w-md text-sm text-red-200">{vfsError}</p>
              <button
                onClick={() => setVfsReloadNonce((n) => n + 1)}
                className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                Réessayer
              </button>
            </div>
          )}
          {vfsActive && vfsNotice && vfsStatus !== 'error' && (
            <button
              type="button"
              onClick={() => setVfsNotice(null)}
              title="Masquer"
              className="absolute bottom-2 left-2 right-2 z-10 rounded-lg border border-amber-500/40 bg-[#1a1408]/95 px-3 py-1.5 text-left text-[11px] text-amber-200 cursor-pointer"
            >
              {vfsNotice}
            </button>
          )}
        </div>

        {/* Floating Selected Element Pill in Canvas */}
        {effectiveSelectedElement && (
          <div className="absolute bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-40 max-w-md bg-[#0e1220]/95 backdrop-blur-md border border-amber-500/40 rounded-2xl p-3 shadow-2xl flex flex-col gap-2 ring-1 ring-amber-500/20">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="px-2 py-0.5 rounded-md bg-amber-500 text-black text-[10px] font-black uppercase shrink-0">
                  &lt;{effectiveSelectedElement.tagName}&gt;
                </span>
                <span
                  className="text-xs font-bold text-white truncate"
                  title={effectiveSelectedElement.text ? effectiveSelectedElement.text : effectiveSelectedElement.selector}
                >
                  {effectiveSelectedElement.text ? `"${effectiveSelectedElement.text}"` : effectiveSelectedElement.selector}
                </span>
              </div>
              <button
                onClick={() => handleSelectElement(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                title="Désélectionner"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 text-zinc-400 min-w-0 flex-1">
                <span className="text-amber-400 font-semibold shrink-0">Source :</span>
                {effectiveSelectedElement.source ? (
                  <span
                    className="font-mono text-zinc-200 truncate"
                    title={`${effectiveSelectedElement.source.file} (Ligne ${effectiveSelectedElement.source.line})`}
                  >
                    {effectiveSelectedElement.source.file} (Ligne {effectiveSelectedElement.source.line})
                  </span>
                ) : (
                  <span className="italic text-zinc-500 truncate">Source non résolue (DOM pur)</span>
                )}
              </div>
              <button
                onClick={() => {
                  const desc = `Modifier l'élément <${effectiveSelectedElement.tagName}> : "${effectiveSelectedElement.text || effectiveSelectedElement.selector}"`;
                  onRequestEditInChat?.(desc);
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-[11px] transition-all cursor-pointer shrink-0"
              >
                <span>✏️ Éditer dans le Chat</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Embedded Terminal Console Drawer */}
      <AnimatePresence>
        {isConsoleOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 220, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-t border-white/10 bg-[#0a0d18] flex flex-col text-xs font-mono shrink-0 shadow-inner"
          >
            <div className="flex items-center justify-between px-3 py-1.5 bg-[#121626] border-b border-white/5 text-zinc-300">
              <div className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-violet-400" />
                <span className="font-bold">Console Live Sandbox</span>
                <span className="text-zinc-500">({consoleLogs.length} messages)</span>
              </div>
              <button
                onClick={() => setConsoleLogs([])}
                className="text-zinc-400 hover:text-white text-[11px] underline cursor-pointer"
              >
                Effacer
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {consoleLogs.length === 0 ? (
                <div className="text-zinc-500 italic py-4 text-center">
                  Aucun log émis par le bac à sable. Les appels console.log / warn / error s'afficheront ici.
                </div>
              ) : (
                consoleLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`flex items-start gap-2 py-0.5 px-1.5 rounded ${
                      log.type === 'error'
                        ? 'bg-rose-950/40 text-rose-300 border-l-2 border-rose-500'
                        : log.type === 'warn'
                        ? 'bg-amber-950/40 text-amber-300 border-l-2 border-amber-500'
                        : 'text-zinc-300'
                    }`}
                  >
                    {log.type === 'error' && <XCircle className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" />}
                    {log.type === 'warn' && <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />}
                    {log.type === 'info' && <Info className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />}
                    {log.type === 'log' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />}
                    <span className="text-[10px] text-zinc-500 select-none">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="break-all whitespace-pre-wrap">{log.message}</span>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Visual Inspection & Multimodal Self-Correction Modal */}
      <VisualCorrectionModal
        isOpen={isVisualModalOpen}
        onClose={() => setIsVisualModalOpen(false)}
        snapshot={visualSnapshot}
        files={files}
        onRetakeSnapshot={handleCaptureVisualInspection}
        isCapturing={isCapturingSnapshot}
        onTriggerSelfCorrection={(prompt, attachment) => {
          if (onTriggerSelfCorrection) {
            onTriggerSelfCorrection(prompt, attachment);
          } else if (onRequestEditInChat) {
            onRequestEditInChat(prompt);
          }
        }}
      />
    </div>
  );
};
