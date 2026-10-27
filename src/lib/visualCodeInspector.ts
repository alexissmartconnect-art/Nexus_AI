/**
 * NEXUS VISUAL CODE INSPECTOR & MULTIMODAL SELF-HEALING ENGINE
 * 
 * Permet à l'IA de voir visuellement le rendu réel de ce qu'elle code
 * afin de détecter les bugs graphiques, d'affichage, de responsive, de contrastes
 * et d'erreurs JavaScript pour se corriger en boucle fermée autonome.
 */

import html2canvas from 'html2canvas';
import { WebProjectFile } from '../components/webStudio/webStudioTypes';

export interface DomInspectionMetrics {
  totalElements: number;
  buttonCount: number;
  inputCount: number;
  imageCount: number;
  brokenImagesCount: number;
  overflowingElementsCount: number;
  hasHorizontalScrollbar: boolean;
  scriptCount: number;
  styleTagCount: number;
  title: string;
  detectedIssues: string[];
  healthScore: number; // 0 to 100
}

export interface VisualRenderSnapshot {
  screenshotUrl: string;
  timestamp: number;
  pagePath: string;
  metrics: DomInspectionMetrics;
  consoleErrors: string[];
  viewport: {
    width: number;
    height: number;
    deviceMode: string;
  };
}

/**
 * Capture le rendu visuel pixel-exact de l'iframe du bac à sable
 */
export async function captureIframeVisualSnapshot(
  iframe: HTMLIFrameElement,
  deviceMode = 'desktop',
  pagePath = 'index.html',
  consoleErrors: string[] = []
): Promise<VisualRenderSnapshot> {
  const width = iframe.clientWidth || 1024;
  const height = iframe.clientHeight || 768;

  // L'aperçu est sandboxé sans allow-same-origin : on demande à l'iframe un instantané sérialisé de son DOM,
  // puis on le rend dans une copie inerte (sandbox sans allow-scripts) lisible par l'application.
  const html = await requestIframeHtml(iframe);
  const inert = createInertSnapshotFrame(html, width, height);
  try {
    return await captureFromDocument(await inert.ready, iframe, width, height, deviceMode, pagePath, consoleErrors);
  } finally {
    inert.dispose();
  }
}

/** Demande au document sandboxé son HTML courant (protocole postMessage STUDIO_REQUEST_SNAPSHOT). */
export function requestIframeHtml(iframe: HTMLIFrameElement, timeoutMs = 4000): Promise<string> {
  return new Promise((resolve, reject) => {
    const target = iframe.contentWindow;
    if (!target) {
      reject(new Error("Impossible d'accéder à l'aperçu pour la capture visuelle."));
      return;
    }
    const requestId = `snap_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== target) return;
      const d = event.data;
      if (!d || d.type !== 'STUDIO_SNAPSHOT_HTML' || d.requestId !== requestId || typeof d.html !== 'string') return;
      cleanup();
      resolve(d.html);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("L'aperçu n'a pas répondu à la demande de capture visuelle."));
    }, timeoutMs);
    window.addEventListener('message', onMessage);
    // Origine opaque : seul '*' permet de joindre l'iframe ; le contenu du message n'a rien de sensible.
    target.postMessage({ type: 'STUDIO_REQUEST_SNAPSHOT', requestId }, '*');
  });
}

/**
 * Copie inerte : sandbox="allow-same-origin" SANS allow-scripts. Aucun script ne peut s'y exécuter, donc lire son
 * document depuis l'application est sans risque.
 */
function createInertSnapshotFrame(html: string, width: number, height: number): { ready: Promise<Document>; dispose: () => void } {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;border:0;visibility:hidden;pointer-events:none;`;
  const ready = new Promise<Document>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Copie de capture trop lente.')), 6000);
    frame.onload = () => {
      clearTimeout(timer);
      const doc = frame.contentDocument;
      if (!doc || !doc.body) reject(new Error("Impossible d'accéder au document de capture."));
      else resolve(doc);
    };
  });
  frame.srcdoc = html;
  document.body.appendChild(frame);
  return { ready, dispose: () => frame.remove() };
}

async function captureFromDocument(
  iframeDoc: Document,
  iframe: HTMLIFrameElement,
  width: number,
  height: number,
  deviceMode: string,
  pagePath: string,
  consoleErrors: string[]
): Promise<VisualRenderSnapshot> {

  // 1. Audit DOM approfondi de la page
  const metrics = auditIframeDom(iframeDoc, consoleErrors);

  // 2. Capture d'écran du rendu réel via html2canvas
  let screenshotUrl = '';
  try {
    const canvas = await html2canvas(iframeDoc.body, {
      useCORS: true,
      allowTaint: true,
      scale: 1.5,
      logging: false,
      backgroundColor: '#090b11',
      width: Math.min(width, 1920),
      windowWidth: width,
      windowHeight: height,
    });
    screenshotUrl = canvas.toDataURL('image/png', 0.92);
  } catch (canvasErr) {
    console.warn('[VisualCodeInspector] html2canvas fallback to svg foreignObject:', canvasErr);
    // Fallback: SVG foreignObject snapshot
    screenshotUrl = await captureDomViaSvgFallback(iframeDoc.body, width, height);
  }

  return {
    screenshotUrl,
    timestamp: Date.now(),
    pagePath,
    metrics,
    consoleErrors,
    viewport: {
      width,
      height,
      deviceMode,
    },
  };
}

/**
 * Audit automatique du DOM dans le bac à sable pour repérer les anomalies
 */
export function auditIframeDom(doc: Document, consoleErrors: string[]): DomInspectionMetrics {
  const issues: string[] = [];

  const totalElements = doc.querySelectorAll('*').length;
  const buttons = doc.querySelectorAll('button, a[role="button"], input[type="button"], input[type="submit"]');
  const inputs = doc.querySelectorAll('input, select, textarea');
  const images = doc.querySelectorAll('img');
  
  let brokenImagesCount = 0;
  images.forEach((img) => {
    if (img.naturalWidth === 0 && img.getAttribute('src') && !img.getAttribute('src')?.startsWith('data:image/svg')) {
      brokenImagesCount++;
    }
  });

  if (brokenImagesCount > 0) {
    issues.push(`${brokenImagesCount} image(s) cassée(s) ou introuvable(s)`);
  }

  // Détection des débordements horizontaux (Layout Overflow)
  let overflowingElementsCount = 0;
  const bodyWidth = doc.body.clientWidth || window.innerWidth;
  const hasHorizontalScrollbar = (doc.documentElement.scrollWidth || doc.body.scrollWidth) > bodyWidth + 5;

  if (hasHorizontalScrollbar) {
    issues.push('Débordement horizontal anormal détecté (le site dépasse de l\'écran)');
  }

  doc.querySelectorAll('*').forEach((el) => {
    const htmlEl = el as HTMLElement;
    if (htmlEl.scrollWidth && htmlEl.clientWidth && htmlEl.scrollWidth > htmlEl.clientWidth + 10) {
      const overflowStyle = window.getComputedStyle(htmlEl).overflowX;
      if (overflowStyle !== 'auto' && overflowStyle !== 'scroll' && overflowStyle !== 'hidden') {
        overflowingElementsCount++;
      }
    }
  });

  // Erreurs console JS
  if (consoleErrors.length > 0) {
    issues.push(`${consoleErrors.length} erreur(s) JavaScript détectée(s) dans la console`);
  }

  // Boutons sans texte ni aria-label
  let unlabelledButtons = 0;
  buttons.forEach((btn) => {
    if (!btn.textContent?.trim() && !btn.getAttribute('aria-label') && !btn.querySelector('svg, img')) {
      unlabelledButtons++;
    }
  });
  if (unlabelledButtons > 0) {
    issues.push(`${unlabelledButtons} bouton(s) sans label ni icône`);
  }

  // Calcul du score de santé (0-100)
  let healthScore = 100;
  if (consoleErrors.length > 0) healthScore -= Math.min(40, consoleErrors.length * 20);
  if (hasHorizontalScrollbar) healthScore -= 20;
  if (brokenImagesCount > 0) healthScore -= Math.min(20, brokenImagesCount * 10);
  if (unlabelledButtons > 0) healthScore -= 10;
  healthScore = Math.max(0, healthScore);

  return {
    totalElements,
    buttonCount: buttons.length,
    inputCount: inputs.length,
    imageCount: images.length,
    brokenImagesCount,
    overflowingElementsCount,
    hasHorizontalScrollbar,
    scriptCount: doc.querySelectorAll('script').length,
    styleTagCount: doc.querySelectorAll('style, link[rel="stylesheet"]').length,
    title: doc.title || 'Sans titre',
    detectedIssues: issues,
    healthScore,
  };
}

/**
 * Fallback SVG foreignObject si html2canvas échoue
 */
async function captureDomViaSvgFallback(bodyEl: HTMLElement, width: number, height: number): Promise<string> {
  const clone = bodyEl.cloneNode(true) as HTMLElement;
  const htmlStr = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <foreignObject width="100%" height="100%">
      <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;background:#090b11;color:#fff;">
        ${htmlStr}
      </div>
    </foreignObject>
  </svg>`;

  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();

  return new Promise((resolve) => {
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#090b11';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png'));
      } else {
        URL.revokeObjectURL(url);
        resolve('');
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve('');
    };
    img.src = url;
  });
}

/**
 * Construit un prompt optimisé de correction visuelle multimodale
 */
export function buildVisualSelfCorrectionPrompt(
  snapshot: VisualRenderSnapshot,
  files: WebProjectFile[],
  userDirective?: string
): {
  prompt: string;
  attachment: {
    name: string;
    type: string;
    size: number;
    dataUrl: string;
  };
} {
  const fileSummary = files.map((f) => `- \`${f.path}\` (${f.content.length} octets)`).join('\n');
  const issuesList = snapshot.metrics.detectedIssues.length > 0
    ? snapshot.metrics.detectedIssues.map((issue) => `  * ⚠️ ${issue}`).join('\n')
    : '  * Aucun problème bloquant critique détecté automatiquement, audit d\'amélioration visuelle requis.';

  const errorsList = snapshot.consoleErrors.length > 0
    ? snapshot.consoleErrors.map((err) => `  * 🚨 \`${err}\``).join('\n')
    : '  * Aucune erreur d\'exécution console capturée.';

  const prompt = `[AUTO-CORRECTION MULTIMODALE PAR VISION DU RENDU RÉEL]

Je te fournis la CAPTURE D'ÉCRAN RÉELLE (image jointe ci-dessus) de ce que ton code produit actuellement à l'écran dans le navigateur (résolution : ${snapshot.viewport.width}x${snapshot.viewport.height}px, page: \`${snapshot.pagePath}\`).

📊 DIAGNOSTIC DE SANTÉ DU RENDU :
- Score de conformité : ${snapshot.metrics.healthScore}/100
- Éléments DOM analysés : ${snapshot.metrics.totalElements}
- Boutons : ${snapshot.metrics.buttonCount} | Champs : ${snapshot.metrics.inputCount} | Images : ${snapshot.metrics.imageCount}
- Problèmes visuels & mise en page :
${issuesList}
- Erreurs JavaScript capturées :
${errorsList}

📁 FICHIERS ACTUELS DU PROJET :
${fileSummary}

🎯 MISSION D'AUTO-CORRECTION VISUELLE :
1. Examine visuellement l'image jointe pixel par pixel : alignements, contrastes de couleurs (WCAG), typographie, espacements (paddings/margins), aspect premium et responsive.
2. Corrige toutes les erreurs JavaScript, les éléments qui débordent, les boutons inactifs ou les images cassées.
${userDirective ? `3. Demande spécifique de l'utilisateur : "${userDirective}"` : '3. Perfectionne le design pour qu\'il soit ultra moderne, fonctionnel, fluide et professionnel.'}
4. Réécris les fichiers de code complets et corrigés dans des blocs de code explicites (ex: \`\`\`html index.html ... \`\`\` ou \`\`\`js style.css ... \`\`\`) prêts à être réinjectés directement dans le Live Sandbox.`;

  return {
    prompt,
    attachment: {
      name: `rendu-live-${snapshot.pagePath.replace(/[^a-zA-Z0-9.-]/g, '_')}.png`,
      type: 'image/png',
      size: Math.round(snapshot.screenshotUrl.length * 0.75),
      dataUrl: snapshot.screenshotUrl,
    },
  };
}
