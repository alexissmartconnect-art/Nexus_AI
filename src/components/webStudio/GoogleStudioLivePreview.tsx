import React, { useState, useEffect, useRef, useCallback } from 'react';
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
import { stripLocalAssetRefs } from './webStudioPreviewBuilder';
import { normalizeProjectPath } from './webStudioParser';
import { generatePreviewInspectorBridgeScript } from '../../lib/previewInspectorBridge';

interface GoogleStudioLivePreviewProps {
  files: WebProjectFile[];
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
}) => {
  const [deviceMode, setDeviceMode] = useState<'desktop' | 'laptop' | 'tablet' | 'mobile'>('desktop');
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogEntry[]>([]);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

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
  const htmlFiles = files.filter((f) => f.path.toLowerCase().endsWith('.html') || f.path.toLowerCase().endsWith('.htm'));
  const initialPage = htmlFiles.find((f) => f.path.toLowerCase().includes('index'))?.path || (htmlFiles[0]?.path ?? 'index.html');
  const [currentPagePath, setCurrentPagePath] = useState<string>(initialPage);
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
      const fallback = htmlFiles.find((f) => f.path.toLowerCase().includes('index'))?.path || htmlFiles[0].path;
      setCurrentPagePath(fallback);
      setNavHistory([fallback]);
      setHistoryIndex(0);
    }
  }, [files, htmlFiles, currentPagePath]);

  // Navigate to a page
  const navigateToPage = (targetPath: string) => {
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
    const currentTargetFile =
      instrumentedFiles.find(
        (f) => f.path === currentPagePath || f.path.toLowerCase() === currentPagePath.toLowerCase()
      ) ||
      instrumentedFiles.find((f) => f.path.toLowerCase().endsWith('.html') || f.path.toLowerCase().endsWith('.htm')) ||
      files[0];

    const htmlContent = currentTargetFile
      ? currentTargetFile.content
      : '<!DOCTYPE html><html><body class="p-8 text-center font-sans bg-slate-900 text-white"><h1 class="text-2xl font-bold">Page introuvable</h1><p class="text-slate-400 mt-2">La page demandée n\'existe pas dans le projet.</p></body></html>';

    // Extract all CSS files
    const cssFiles = files.filter((f) => f.path.endsWith('.css'));
    const cssBundle = cssFiles.map((f) => `/* --- ${f.path} --- */\n${f.content}`).join('\n\n');

    // Extract all JS files
    const jsFiles = files.filter((f) => f.path.endsWith('.js'));
    const jsBundle = jsFiles.map((f) => `/* --- ${f.path} --- */\n${f.content}`).join('\n\n');

    // List of known HTML pages for client-side routing
    const knownPages = JSON.stringify(htmlFiles.map((f) => f.path));

    // Inject console log interceptor, interactive DOM link stabilizer, anchor smoother, and multi-page router
    const telemetryScript = `
<script>
  (function() {
    const knownHtmlPages = ${knownPages};

    // 1. Console & Error Telemetry Dispatcher
    const sendLog = (type, args) => {
      try {
        const message = Array.from(args).map(a => {
          if (typeof a === 'object') {
            try { return JSON.stringify(a); } catch(e) { return String(a); }
          }
          return String(a);
        }).join(' ');
        window.parent.postMessage({ type: 'STUDIO_CONSOLE_LOG', logType: type, message }, '*');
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
      const cleanPath = href.replace(/^(\.\/|\/)/, '');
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
          sendLog('log', ['Formulaire soumis dans le bac à sable :', JSON.stringify(values)]);
          showPreviewToast('Formulaire soumis avec succès dans la démo interactive !', '✅');
          if (typeof form.reset === 'function') {
            form.reset();
          }
        } catch(err) {
          showPreviewToast('Formulaire validé avec succès !', '✅');
        }
      }
    }, false);
  })();
</script>`;

    let mergedHtml = htmlContent;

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

    // Inject Preview Inspector Bridge Script
    const bridgeScript = generatePreviewInspectorBridgeScript(previewSessionIdRef.current);
    if (mergedHtml.includes('</body>')) {
      mergedHtml = mergedHtml.replace('</body>', `${bridgeScript}\n</body>`);
    } else {
      mergedHtml = `${mergedHtml}\n${bridgeScript}`;
    }

    if (mergedHtml.includes('<head>')) {
      return mergedHtml.replace('<head>', `<head>${telemetryScript}`);
    }
    return `${telemetryScript}${mergedHtml}`;
  }, [files, currentPagePath, htmlFiles, instrumentedFiles]);

  // Keep iframe srcdoc synchronized in real-time whenever generatedHtml changes
  useEffect(() => {
    if (iframeRef.current) {
      iframeRef.current.srcdoc = generatedHtml;
    }
  }, [generatedHtml]);

  // Listen to postMessages from iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === 'object') {
        const { type } = event.data;

        if (type === 'STUDIO_CONSOLE_LOG') {
          const newEntry: ConsoleLogEntry = {
            id: Math.random().toString(36).substring(2, 9),
            type: event.data.logType || 'log',
            message: event.data.message || '',
            timestamp: Date.now(),
          };
          setConsoleLogs((prev) => [...prev.slice(-99), newEntry]);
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
  }, [htmlFiles, navHistory, historyIndex, effectiveInspectorActive, projectName]);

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
    if (iframeRef.current) {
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
    try {
      const blob = new Blob([generatedHtml], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      console.error('Erreur lors de l\'ouverture dans un nouvel onglet:', err);
    }
  };

  // Get device container styles
  const getDeviceFrameStyles = () => {
    switch (deviceMode) {
      case 'laptop':
        return { width: '100%', maxWidth: '1200px', height: '100%', maxHeight: '780px' };
      case 'tablet':
        return { width: '768px', height: '100%', maxHeight: '900px' };
      case 'mobile':
        return { width: '375px', height: '100%', maxHeight: '740px' };
      case 'desktop':
      default:
        return { width: '100%', height: '100%' };
    }
  };

  return (
    <div
      ref={containerRef}
      className={`flex flex-col h-full w-full bg-[#080a14] border border-white/10 rounded-2xl overflow-hidden shadow-2xl transition-all ${
        isFullscreen ? 'fixed inset-0 z-[99999] rounded-none w-screen h-screen' : ''
      }`}
    >
      {/* Top Browser Chrome */}
      <div className="flex flex-wrap items-center justify-between px-3.5 py-2.5 bg-[#0e111d] border-b border-white/10 shrink-0 gap-2">
        {/* Left: Window Traffic Dots, History Buttons & Device Pickers */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 pr-2 border-r border-white/10">
            <span className="h-3 w-3 rounded-full bg-red-500/80 hover:opacity-100 transition-opacity"></span>
            <span className="h-3 w-3 rounded-full bg-amber-500/80 hover:opacity-100 transition-opacity"></span>
            <span className="h-3 w-3 rounded-full bg-emerald-500/80 hover:opacity-100 transition-opacity"></span>
          </div>

          {/* Back / Forward Buttons */}
          <div className="flex items-center gap-1">
            <button
              onClick={handleBack}
              disabled={historyIndex <= 0}
              className="p-1 rounded-lg text-zinc-400 hover:text-white disabled:opacity-30 disabled:hover:text-zinc-400 cursor-pointer transition-colors"
              title="Page précédente"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={handleForward}
              disabled={historyIndex >= navHistory.length - 1}
              className="p-1 rounded-lg text-zinc-400 hover:text-white disabled:opacity-30 disabled:hover:text-zinc-400 cursor-pointer transition-colors"
              title="Page suivante"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Device switch tabs */}
          <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-white/5 border border-white/10">
            <button
              onClick={() => setDeviceMode('desktop')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                deviceMode === 'desktop'
                  ? 'bg-amber-500 text-black shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Aperçu Bureau Fluide (100%)"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Desktop</span>
            </button>

            <button
              onClick={() => setDeviceMode('laptop')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                deviceMode === 'laptop'
                  ? 'bg-amber-500 text-black shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Aperçu Ordinateur Portable (1200px)"
            >
              <Laptop className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Laptop</span>
            </button>

            <button
              onClick={() => setDeviceMode('tablet')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                deviceMode === 'tablet'
                  ? 'bg-amber-500 text-black shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Aperçu Tablette (768px)"
            >
              <Tablet className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tablette</span>
            </button>

            <button
              onClick={() => setDeviceMode('mobile')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                deviceMode === 'mobile'
                  ? 'bg-amber-500 text-black shadow-md'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Aperçu Mobile Smartphone (375px)"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mobile</span>
            </button>
          </div>
        </div>

        {/* Center: Live Address Bar & Page Selector */}
        <div className="flex-1 max-w-md hidden md:flex items-center justify-between px-3 py-1 rounded-xl bg-black/40 border border-white/10 text-xs font-mono text-zinc-400 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
            <span className="text-zinc-500 shrink-0">https://</span>
            {htmlFiles.length > 1 ? (
              <select
                value={currentPagePath}
                onChange={(e) => navigateToPage(e.target.value)}
                className="bg-transparent text-amber-300 font-semibold focus:outline-none cursor-pointer text-xs truncate max-w-[200px]"
              >
                {htmlFiles.map((hf) => (
                  <option key={hf.path} value={hf.path} className="bg-slate-900 text-white">
                    studio-live.local/{hf.path}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-zinc-200 truncate" title={`studio-live.local/${currentPagePath}`}>
                studio-live.local/{currentPagePath}
              </span>
            )}
          </div>
          <span className="text-[10px] text-amber-400 font-sans font-bold uppercase tracking-wider bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0 ml-2">
            Direct DOM
          </span>
        </div>

        {/* Right: Actions & Tools */}
        <div className="flex items-center gap-1.5">
          {/* Zoom controls */}
          <div className="hidden lg:flex items-center gap-1 px-1.5 py-0.5 rounded-xl bg-white/5 border border-white/10 text-xs">
            <button
              onClick={() => setZoomLevel((z) => Math.max(50, z - 10))}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              title="Dézoomer"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <span className="font-mono text-[11px] text-zinc-300 w-9 text-center">{zoomLevel}%</span>
            <button
              onClick={() => setZoomLevel((z) => Math.min(150, z + 10))}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              title="Zoomer"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
          </div>

          {/* Refresh button */}
          <button
            onClick={handleHardRefresh}
            className={`p-1.5 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer ${
              isRefreshing ? 'animate-spin text-amber-400' : ''
            }`}
            title="Recharger le bac à sable"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          {/* Visual Live Inspector Button */}
          <button
            type="button"
            onClick={() => handleToggleInspector(!effectiveInspectorActive)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all shadow-md cursor-pointer ${
              effectiveInspectorActive
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black border-amber-300 ring-2 ring-amber-400/40 shadow-amber-500/20'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:text-white'
            }`}
            title="Activer l'Inspecteur Visuel Live (cliquez sur n'importe quel élément pour le cibler dans le Chat)"
          >
            <Crosshair className={`h-3.5 w-3.5 ${effectiveInspectorActive ? 'animate-pulse' : ''}`} />
            <span>{effectiveInspectorActive ? 'Inspecteur Actif' : 'Inspecter'}</span>
            {effectiveInspectorActive && (
              <span className="h-2 w-2 rounded-full bg-black animate-ping" />
            )}
          </button>

          {/* Vision IA & Auto-Correction Button */}
          <button
            type="button"
            onClick={handleCaptureVisualInspection}
            disabled={isCapturingSnapshot}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-cyan-400/50 bg-gradient-to-r from-violet-600/30 via-indigo-600/30 to-cyan-500/30 hover:from-violet-600/50 hover:to-cyan-500/50 text-cyan-200 text-xs font-bold transition-all shadow-md shadow-cyan-950/40 cursor-pointer disabled:opacity-50 group"
            title="Inspecter visuellement le rendu réel et corriger avec la Vision IA"
          >
            {isCapturingSnapshot ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
            ) : (
              <Eye className="h-3.5 w-3.5 text-cyan-300 group-hover:scale-110 transition-transform" />
            )}
            <span className="hidden sm:inline">Vision IA &amp; Auto-Correction</span>
            <span className="sm:hidden">Vision</span>
            {consoleLogs.some((l) => l.type === 'error') && (
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
            )}
          </button>

          {/* Console Drawer toggle */}
          <button
            onClick={() => setIsConsoleOpen((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
              isConsoleOpen
                ? 'bg-violet-600 border-violet-500 text-white shadow-md'
                : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
            }`}
            title="Ouvrir la console de logs du navigateur"
          >
            <Terminal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Console</span>
            {consoleLogs.length > 0 && (
              <span className="rounded-full bg-violet-400/20 text-violet-300 px-1.5 py-0.2 text-[10px] font-mono font-bold">
                {consoleLogs.length}
              </span>
            )}
          </button>

          {/* Open in New Tab */}
          <button
            onClick={handleOpenNewTab}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs font-semibold transition-all shadow-sm cursor-pointer"
            title="Ouvrir l'application dans un nouvel onglet autonome"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Nouvel Onglet</span>
          </button>

          {/* Fullscreen Adaptive Toggle */}
          <button
            onClick={() => setIsFullscreen((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all shadow-md cursor-pointer ${
              isFullscreen
                ? 'bg-amber-500 text-black border-amber-400 hover:bg-amber-400 ring-2 ring-amber-400/30'
                : 'border-white/20 bg-white/10 text-zinc-200 hover:text-white hover:bg-white/20'
            }`}
            title={isFullscreen ? 'Quitter le plein écran (Échap)' : 'Agrandir l’aperçu à la taille totale de l’écran (Adaptatif 100%)'}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Réduire' : 'Plein Écran'}</span>
          </button>
        </div>
      </div>

      {/* Inspector Mode Active Banner */}
      {effectiveInspectorActive && (
        <div className="flex items-center justify-between px-3 sm:px-4 py-2 bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-transparent border-b border-amber-500/30 text-xs shrink-0 min-w-0">
          <div className="flex items-center gap-2 text-amber-200 min-w-0 flex-1">
            <span className="flex h-2 w-2 rounded-full bg-amber-400 animate-ping shrink-0" />
            <span className="font-bold shrink-0">Mode Inspecteur Actif :</span>
            <span className="text-zinc-300 hidden sm:inline truncate">
              Survolez et cliquez sur n'importe quel élément du site pour le cibler dans le Chat.
            </span>
            {hoveredElementInfo && (
              <span className="hidden md:inline font-mono text-[11px] bg-black/50 px-2 py-0.5 rounded border border-white/10 text-cyan-300 truncate max-w-xs" title={`<${hoveredElementInfo.tagName.toLowerCase()}> ${hoveredElementInfo.selector}`}>
                &lt;{hoveredElementInfo.tagName.toLowerCase()}&gt; {hoveredElementInfo.selector}
              </span>
            )}
          </div>
          <button
            onClick={() => handleToggleInspector(false)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold transition-all cursor-pointer shrink-0 ml-2"
          >
            <X className="h-3 w-3" />
            <span>Fermer</span>
          </button>
        </div>
      )}

      {/* Main Sandbox Canvas Area */}
      <div
        className={`flex-1 min-h-0 relative bg-[#04060b] flex ${
          deviceMode === 'desktop'
            ? 'items-stretch justify-start p-0 overflow-hidden'
            : 'items-center justify-center p-2 sm:p-4 overflow-auto'
        } w-full h-full`}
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
              ? 'rounded-2xl border-4 border-[#1f2438] ring-1 ring-white/10 shrink-0'
              : 'w-full h-full flex-1 min-h-full'
          }`}
        >
          {/* Iframe Screen */}
          <iframe
            ref={iframeRef}
            key={currentPagePath + '-' + generatedHtml.length}
            srcDoc={generatedHtml}
            title="Google Studio Live Sandbox Preview"
            className="w-full h-full min-h-full border-0 bg-[#090b14]"
            sandbox="allow-scripts allow-forms allow-same-origin allow-modals allow-popups"
          />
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
