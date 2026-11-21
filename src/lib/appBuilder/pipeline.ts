/**
 * Pipeline du créateur d'applis : description → plan → fichiers → validation → rendu réel,
 * avec au plus MAX_AUTO_FIXES corrections automatiques renvoyant les VRAIES erreurs au modèle.
 * Le succès n'est déclaré qu'après le premier rendu réel signalé par l'aperçu (charte Zero-Mock).
 */
import type { WebProjectFile } from '../../components/webStudio/webStudioTypes';
import { normalizeProjectPath, parseFilesFromAiResponse, extractAiSummary } from '../../components/webStudio/webStudioParser';
import { validateWebSources } from '../webSourceValidation';
import { parseLooseJson } from '../looseJson';
import {
  AGENT_TOOL_IDS, APP_SPECIFIERS, EXPORT_ONLY_DIR_RE, LIBRARIES, MAX_AUTO_FIXES, detectSkills,
  exportDependencies, libraryForSpecifier, type AgentToolId,
} from './registry';
import type { AppBuilderEngine, AppBuilderEngineReply } from './engine';
import {
  SCAFFOLD_PATHS, codeSystemPrompt, codeUserPrompt, editSystemPrompt, editUserPrompt, fixSystemPrompt,
  fixUserPrompt, planSystemPrompt, type AppPlan,
} from './prompts';

export type { AppPlan } from './prompts';

// ---------------------------------------------------------------------------
// Progression réelle (étape + horodatage, jamais de pourcentage)
// ---------------------------------------------------------------------------

export type AppStepId = 'plan' | 'code' | 'validate' | 'render' | 'fix' | 'done';

export interface AppProgressEvent {
  step: AppStepId;
  label: string;
  /** Numéro de correction (1..MAX_AUTO_FIXES) pour l'étape `fix`. */
  attempt?: number;
  at: number;
  plan?: AppPlan;
}

export type RenderOutcome = { ok: true } | { ok: false; error: string };
/** Rend le projet et attend le premier rendu RÉEL (iframe d'aperçu dans l'UI, jsdom dans les tests). */
export type RenderCheck = (files: WebProjectFile[], signal?: AbortSignal) => Promise<RenderOutcome>;

export interface AppBuildResult {
  files: WebProjectFile[];
  plan?: AppPlan;
  summary: string;
  provider: string;
  model: string;
  /** Corrections automatiques réellement effectuées. */
  corrections: number;
  /** Erreurs rencontrées puis corrigées (transparence). */
  fixedErrors: string[];
}

export class AppBuildError extends Error {
  readonly candidateFiles?: WebProjectFile[];
  readonly errors: string[];
  constructor(message: string, errors: string[] = [], candidateFiles?: WebProjectFile[]) {
    super(message);
    this.name = 'AppBuildError';
    this.errors = errors;
    this.candidateFiles = candidateFiles;
  }
}

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Création annulée.', 'AbortError');
}

// ---------------------------------------------------------------------------
// Fichiers de base (déterministes, jamais écrits par le modèle)
// ---------------------------------------------------------------------------

export function slugify(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mon-appli';
}

function externalSpecs(files: WebProjectFile[]): Set<string> {
  const specs = new Set<string>();
  const re = /(?:import|export)\s+(?!type\s)[\s\S]*?\s+from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g;
  for (const f of files) {
    if (!/\.[cm]?[jt]sx?$/.test(f.path) || EXPORT_ONLY_DIR_RE.test(f.path) || /(^|\/)[\w-]+\.config\.[cm]?[jt]s$/.test(f.path)) continue;
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(f.content)) !== null) {
      const s = m[1] || m[2];
      if (s && !s.startsWith('.') && !s.startsWith('/')) specs.add(s);
    }
  }
  return specs;
}

export function buildScaffold(name: string, files: WebProjectFile[]): WebProjectFile[] {
  const title = name.replace(/[<>&"]/g, '');
  const deps = exportDependencies(externalSpecs(files));
  const scaffold: Record<(typeof SCAFFOLD_PATHS)[number], string> = {
    'index.html': `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0f172a" />
    <title>${title}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`,
    'src/main.tsx': `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`,
    'package.json': JSON.stringify({
      name: slugify(name), private: true, version: '1.0.0', type: 'module',
      scripts: { dev: 'vite', build: 'tsc -b && vite build', preview: 'vite preview' },
      dependencies: deps,
      devDependencies: {
        '@tailwindcss/vite': '^4.1.0', '@types/react': '^19.0.0', '@types/react-dom': '^19.0.0',
        '@vitejs/plugin-react': '^5.0.0', tailwindcss: '^4.1.0', typescript: '~5.8.0', vite: '^6.2.0',
      },
    }, null, 2),
    'vite.config.ts': `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({ plugins: [react(), tailwindcss()] });`,
    'tsconfig.json': JSON.stringify({
      compilerOptions: {
        target: 'ES2022', lib: ['ES2022', 'DOM', 'DOM.Iterable'], module: 'ESNext', moduleResolution: 'bundler',
        jsx: 'react-jsx', strict: true, noEmit: true, skipLibCheck: true, isolatedModules: true,
      },
      include: ['src'],
    }, null, 2),
  };
  return SCAFFOLD_PATHS.map((path) => ({ path, content: scaffold[path], size: scaffold[path].length, isModified: true }));
}

/** Assemble le projet : fichiers du modèle (hors fichiers protégés) + base déterministe + index.css garanti. */
export function assembleProject(name: string, modelFiles: WebProjectFile[]): WebProjectFile[] {
  const own = modelFiles
    .filter((f) => !(SCAFFOLD_PATHS as readonly string[]).includes(f.path))
    .map((f) => (f.path === 'src/index.css' && !/@import\s+["']tailwindcss["']/.test(f.content) ? { ...f, content: `@import "tailwindcss";\n${f.content}` } : f));
  if (!own.some((f) => f.path === 'src/index.css')) own.push({ path: 'src/index.css', content: '@import "tailwindcss";\n', size: 22, isModified: true });
  return [...buildScaffold(name, own), ...own.sort((a, b) => a.path.localeCompare(b.path))];
}

/** Nom d'appli stocké dans le package.json (retrouvé pour les itérations). */
export function projectNameOf(files: WebProjectFile[], fallback: string): string {
  const title = files.find((f) => f.path === 'index.html')?.content.match(/<title>([^<]+)<\/title>/)?.[1]?.trim();
  return title || fallback;
}

// ---------------------------------------------------------------------------
// Lecture des réponses modèle
// ---------------------------------------------------------------------------

const SAFE_PATH_RE = /^(src\/[\w\-./]+\.(tsx|ts|jsx|js|css|json|svg)|server\/[\w\-./]+\.(mjs|js|ts|py|json)|scripts\/[\w\-./]+\.py|README\.md)$/;

export function parsePlan(text: string, fallbackName: string): AppPlan {
  let raw: unknown;
  try { raw = parseLooseJson(text); } catch { raw = null; }
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(o.files) ? o.files : [];
  const files = list
    .map((f) => (typeof f === 'string' ? { path: f, role: '' } : f && typeof f === 'object' ? { path: String((f as Record<string, unknown>).path ?? ''), role: String((f as Record<string, unknown>).role ?? '') } : null))
    .filter((f): f is { path: string; role: string } => !!f)
    .map((f) => ({ path: normalizeProjectPath(f.path), role: f.role.slice(0, 160) }))
    .filter((f) => SAFE_PATH_RE.test(f.path) && !f.path.includes('..') && !(SCAFFOLD_PATHS as readonly string[]).includes(f.path));
  if (!files.length && !list.length) throw new AppBuildError('Le modèle n’a pas renvoyé de plan exploitable.');
  if (!files.some((f) => f.path === 'src/App.tsx')) files.unshift({ path: 'src/App.tsx', role: 'Composant principal' });
  const requested = (Array.isArray(o.libraries) ? o.libraries : []).map(String);
  const libraries: string[] = [];
  const refusedLibraries: string[] = [];
  for (const id of requested) {
    const lib = LIBRARIES.find((l) => l.id === id) || libraryForSpecifier(id);
    if (lib?.allowedInApps) { if (!libraries.includes(lib.id)) libraries.push(lib.id); }
    else if (!refusedLibraries.includes(id)) refusedLibraries.push(id);
  }
  return {
    name: (typeof o.name === 'string' && o.name.trim() ? o.name.trim() : fallbackName).slice(0, 60),
    summary: typeof o.summary === 'string' ? o.summary.slice(0, 300) : '',
    features: (Array.isArray(o.features) ? o.features : []).map(String).slice(0, 12),
    libraries,
    refusedLibraries,
    files: files.slice(0, 12),
  };
}

export function parseModelFiles(text: string): WebProjectFile[] {
  const parsed = parseFilesFromAiResponse(text);
  const out: WebProjectFile[] = [];
  for (const [path, content] of parsed.files) {
    if (!SAFE_PATH_RE.test(path) || path.includes('..')) continue;
    out.push({ path, content, size: content.length, isModified: true });
  }
  return out;
}

function mergeFiles(base: WebProjectFile[], updates: WebProjectFile[]): WebProjectFile[] {
  const map = new Map(base.map((f) => [f.path, f]));
  for (const u of updates) if (!(SCAFFOLD_PATHS as readonly string[]).includes(u.path)) map.set(u.path, u);
  return [...map.values()];
}

// ---------------------------------------------------------------------------
// Validation statique propre aux applis (en plus de la validation TSX existante)
// ---------------------------------------------------------------------------

const SECRET_RES: [RegExp, string][] = [
  [/\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}/, 'clé OpenAI/Anthropic'],
  [/\bAIza[0-9A-Za-z_-]{30,}/, 'clé Google'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'jeton GitHub'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'clé AWS'],
  [/\b(?:gsk|xai)-?_?[A-Za-z0-9]{30,}/, 'clé Groq/xAI'],
  [/Bearer\s+[A-Za-z0-9._-]{24,}/, 'jeton Bearer'],
];

export function validateAppFiles(files: WebProjectFile[]): string[] {
  const errors = validateWebSources(files);
  if (!files.some((f) => f.path === 'src/App.tsx')) errors.push('src/App.tsx manquant (composant principal).');
  for (const f of files) {
    if (EXPORT_ONLY_DIR_RE.test(f.path) || !/\.[cm]?[jt]sx?$/.test(f.path)) {
      for (const [re, label] of SECRET_RES) if (re.test(f.content)) errors.push(`${f.path} : secret détecté (${label}). Aucune clé dans le code.`);
      continue;
    }
    for (const [re, label] of SECRET_RES) if (re.test(f.content)) errors.push(`${f.path} : secret détecté (${label}). Aucune clé dans le code.`);
    if (/\bimport\.meta\b/.test(f.content)) errors.push(`${f.path} : import.meta interdit (utiliser src/config.ts).`);
    if (f.path.startsWith('src/') && /\bprocess\.env\b/.test(f.content)) errors.push(`${f.path} : process.env interdit dans le navigateur.`);
  }
  for (const spec of externalSpecs(files)) {
    if (!APP_SPECIFIERS.has(spec)) errors.push(`Dépendance refusée « ${spec} » : non disponible dans l’aperçu des applis.`);
  }
  return [...new Set(errors)];
}

// ---------------------------------------------------------------------------
// Outils de l'agent générateur (ids déclarés dans le registre)
// ---------------------------------------------------------------------------

export type AppToolbox = {
  listFiles: () => string[];
  readFile: (path: string) => string | null;
  writeFiles: (updates: WebProjectFile[]) => WebProjectFile[];
  validate: () => string[];
  runPreview: (signal?: AbortSignal) => Promise<RenderOutcome>;
  readConsoleErrors: () => string[];
  current: () => WebProjectFile[];
};

export function createAppToolbox(initial: WebProjectFile[], render: RenderCheck): AppToolbox {
  let files = initial;
  let consoleErrors: string[] = [];
  const box: AppToolbox = {
    listFiles: () => files.map((f) => f.path),
    readFile: (path) => files.find((f) => f.path === normalizeProjectPath(path))?.content ?? null,
    writeFiles: (updates) => { files = mergeFiles(files, updates); return files; },
    validate: () => validateAppFiles(files),
    runPreview: async (signal) => {
      const r = await render(files, signal);
      consoleErrors = 'error' in r ? [r.error] : [];
      return r;
    },
    readConsoleErrors: () => consoleErrors.slice(),
    current: () => files,
  };
  // Garantit que chaque outil déclaré dans le registre est réellement implémenté.
  for (const id of AGENT_TOOL_IDS) if (typeof box[id as AgentToolId] !== 'function') throw new Error(`Outil ${id} non implémenté`);
  return box;
}

// ---------------------------------------------------------------------------
// Boucle commune : valider → rendre → corriger (≤ MAX_AUTO_FIXES)
// ---------------------------------------------------------------------------

interface LoopOpts {
  engine: AppBuilderEngine;
  render: RenderCheck;
  onProgress?: (e: AppProgressEvent) => void;
  signal?: AbortSignal;
  maxFixes?: number;
  skillsText: string;
}

async function verifyAndFix(name: string, start: WebProjectFile[], opts: LoopOpts, reply: AppBuilderEngineReply) {
  const max = Math.min(opts.maxFixes ?? MAX_AUTO_FIXES, MAX_AUTO_FIXES);
  const skills = detectSkills(opts.skillsText);
  let box = createAppToolbox(start, opts.render);
  const emit = (step: AppStepId, label: string, attempt?: number) => opts.onProgress?.({ step, label, attempt, at: Date.now() });
  const fixedErrors: string[] = [];
  let last = reply;
  for (let corrections = 0; ; corrections++) {
    abortIfNeeded(opts.signal);
    emit('validate', corrections ? `Vérification du code corrigé (${corrections}/${max})…` : 'Vérification du code (TSX, imports, dépendances, secrets)…');
    let errors = box.validate();
    if (!errors.length) {
      emit('render', 'Lancement de l’aperçu, attente du premier rendu réel…');
      const r = await box.runPreview(opts.signal);
      abortIfNeeded(opts.signal);
      if (r.ok) {
        emit('done', 'Premier rendu reçu.');
        return { files: box.current(), corrections, fixedErrors, reply: last };
      }
      errors = box.readConsoleErrors();
    }
    if (corrections >= max) {
      throw new AppBuildError(
        `L’appli ne s’affiche toujours pas après ${max} corrections automatiques. Dernière erreur : ${errors.join(' ; ').slice(0, 400)}`,
        errors,
        box.current(),
      );
    }
    fixedErrors.push(...errors);
    emit('fix', `Correction automatique ${corrections + 1}/${max} : ${errors[0].slice(0, 140)}`, corrections + 1);
    last = await opts.engine.complete({
      purpose: 'fix',
      system: fixSystemPrompt(skills),
      user: fixUserPrompt(box.current(), errors, corrections + 1, max),
      signal: opts.signal,
    });
    abortIfNeeded(opts.signal);
    const updates = parseModelFiles(last.text);
    if (!updates.length) {
      throw new AppBuildError('La correction automatique n’a renvoyé aucun fichier exploitable.', errors, box.current());
    }
    box.writeFiles(updates);
    // Réassemble (package.json suit les imports corrigés) et reprend la vérification sur ce projet.
    box = createAppToolbox(assembleProject(name, box.current()), opts.render);
  }
}

/** Création : description → plan → fichiers → validation → rendu réel (+ corrections bornées). */
export async function buildApp(opts: Omit<LoopOpts, 'skillsText'> & { prompt: string; fallbackName?: string }): Promise<AppBuildResult> {
  const prompt = opts.prompt.trim();
  if (!prompt) throw new AppBuildError('Décris ton appli en une ou deux phrases.');
  const skills = detectSkills(prompt);
  const emit = (step: AppStepId, label: string, plan?: AppPlan) => opts.onProgress?.({ step, label, at: Date.now(), plan });

  abortIfNeeded(opts.signal);
  emit('plan', 'Plan de l’appli et liste des fichiers…');
  const planReply = await opts.engine.complete({ purpose: 'plan', system: planSystemPrompt(skills), user: prompt, signal: opts.signal });
  abortIfNeeded(opts.signal);
  const plan = parsePlan(planReply.text, opts.fallbackName || 'Mon appli');

  emit('code', `Écriture de ${plan.files.length} fichier${plan.files.length > 1 ? 's' : ''}…`, plan);
  const codeReply = await opts.engine.complete({ purpose: 'code', system: codeSystemPrompt(skills), user: codeUserPrompt(prompt, plan), signal: opts.signal });
  abortIfNeeded(opts.signal);
  const generated = parseModelFiles(codeReply.text);
  if (!generated.length) throw new AppBuildError('Le modèle n’a renvoyé aucun fichier exploitable. Reformule ta demande ou réessaie.');
  const files = assembleProject(plan.name, generated);

  const out = await verifyAndFix(plan.name, files, { ...opts, skillsText: prompt }, codeReply);
  const summary = extractAiSummary(out.reply.text, plan.summary || `Appli « ${plan.name} » créée.`);
  return { files: out.files, plan, summary, provider: out.reply.provider, model: out.reply.model, corrections: out.corrections, fixedErrors: out.fixedErrors };
}

/** Itération par chat : demande → fichiers modifiés → validation → rendu réel (+ corrections bornées). */
export async function iterateApp(opts: Omit<LoopOpts, 'skillsText'> & { instruction: string; files: WebProjectFile[]; name: string }): Promise<AppBuildResult> {
  const instruction = opts.instruction.trim();
  if (!instruction) throw new AppBuildError('Dis ce que tu veux changer.');
  const skills = detectSkills(`${instruction}\n${opts.files.map((f) => f.content).join('\n').slice(0, 4000)}`);
  abortIfNeeded(opts.signal);
  opts.onProgress?.({ step: 'code', label: 'Modification des fichiers…', at: Date.now() });
  const reply = await opts.engine.complete({ purpose: 'edit', system: editSystemPrompt(skills), user: editUserPrompt(opts.files, instruction), signal: opts.signal });
  abortIfNeeded(opts.signal);
  const updates = parseModelFiles(reply.text);
  if (!updates.length) throw new AppBuildError('Le modèle n’a renvoyé aucune modification exploitable. Reformule ta demande.');
  const files = assembleProject(opts.name, mergeFiles(opts.files, updates));
  const out = await verifyAndFix(opts.name, files, { ...opts, skillsText: instruction }, reply);
  const summary = extractAiSummary(out.reply.text, 'Modification appliquée.');
  return { files: out.files, summary, provider: out.reply.provider, model: out.reply.model, corrections: out.corrections, fixedErrors: out.fixedErrors };
}
