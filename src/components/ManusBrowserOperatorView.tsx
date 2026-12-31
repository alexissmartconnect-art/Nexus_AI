import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Camera,
  Check,
  Compass,
  ClipboardList,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Info,
  Keyboard,
  Loader2,
  MousePointerClick,
  Play,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { ApiKeyRecord } from '../types';
import { csvDownload, csvFileName } from '../lib/tableCsv';

interface ManusBrowserOperatorViewProps {
  apiKeys?: ApiKeyRecord[];
  onLogExpense?: (amount: number, desc: string, model: string, tokens: number) => void;
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (promptText: string) => void;
  onNavigateTab?: (tab: string) => void;
}

/* -------------------------------------------------------------------------- */
/*  Types des réponses du serveur                                             */
/* -------------------------------------------------------------------------- */

interface BrowserElement {
  ref: number;
  box?: { x: number; y: number; w: number; h: number };
  tag: string;
  role: string;
  name: string;
  href?: string;
  type?: string;
  value?: string;
  disabled?: boolean;
  checked?: boolean;
}

interface BrowserSnapshot {
  url: string;
  title: string;
  text: string;
  elements: BrowserElement[];
  scroll: { y: number; maxY: number };
  viewport: { width: number; height: number };
  capturedAt: string;
}

interface BrowserStatePayload {
  ok: true;
  sessionId: string;
  engine: string;
  url: string;
  title: string;
  snapshot: BrowserSnapshot;
  tabs: Array<{ id: string; url: string; title: string; active: boolean }>;
  screenshot?: string;
  screenshotError?: string;
  interrupted?: string[];
  submits?: SubmitView[];
  recentActions?: Array<{ at: number; summary: string }>;
  summary?: string;
  kind?: 'url' | 'search';
  query?: string;
}

interface SubmitView {
  at: number;
  label: string;
  decision: 'confirme' | 'annule' | 'expire';
  ok?: boolean;
  formAction?: string;
}

interface BrowserStatus {
  ok: boolean;
  available: boolean;
  engine: string | null;
  executable?: string;
  reason?: string;
  hint?: string;
  launchError?: string;
  sessions: number;
  maxSessionsPerUser: number;
  idleTimeoutMs: number;
  searchEngine?: string;
  maxTaskSteps?: number;
}

interface ExtractionView {
  kind: 'text' | 'links' | 'tables' | 'forms' | 'headings' | string;
  url?: string;
  title?: string;
  text?: string;
  links?: Array<{ text: string; href: string }>;
  tables?: Array<{ caption?: string; headers: string[]; rows: string[][]; truncated?: boolean }>;
  forms?: Array<{ action?: string; method?: string; fields: Array<{ name?: string; type: string; label?: string; placeholder?: string; required?: boolean }> }>;
  headings?: Array<{ level: number; text: string }>;
  truncated?: boolean;
  capturedAt?: string;
}

interface FormFieldView {
  ref: number;
  name?: string;
  id?: string;
  label: string;
  placeholder?: string;
  kind: string;
  type: string;
  required: boolean;
  filled: boolean;
  options?: string[];
  sensitive?: string;
}

interface FormSubmitView {
  ref: number;
  label: string;
  risky: boolean;
  step: boolean;
}

interface FormView {
  index: number;
  name?: string;
  action?: string;
  method: string;
  orphan?: boolean;
  fields: FormFieldView[];
  submit: FormSubmitView[];
}

interface FormSurveyView {
  url: string;
  title: string;
  forms: FormView[];
}

interface FillPlanView {
  assignments: Array<{ ref: number; label: string; action: string; value: string }>;
  skipped: Array<{ label: string; reason: string }>;
  unmatchedKeys: string[];
}

interface PendingSubmitView {
  id: string;
  createdAt: number;
  expiresAt: number;
  targetLabel: string;
  formIndex?: number;
  formAction?: string;
  fields: Array<{ label: string; value: string }>;
  warning: string;
  risky: boolean;
}

interface TaskEvent {
  type: 'started' | 'step' | 'observation' | 'final';
  step?: number;
  thought?: string;
  description?: string;
  summary?: string;
  ok?: boolean;
  status?: string;
  url?: string;
  title?: string;
}

interface PageReadResult {
  url: string;
  title: string;
  status: number;
  contentSnippet: string;
  links: Array<{ text: string; href: string }>;
  truncated?: boolean;
  timestamp: string;
}

const COLLAPSED_CHARS = 3000;

/** Erreur d'API lisible : message + procédure éventuelle. */
class ApiError extends Error {
  hint?: string;
  code?: string;
  data?: Record<string, unknown>;
  constructor(message: string, hint?: string, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.hint = hint;
    this.code = code;
    this.data = data;
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

async function callApi(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
  } catch {
    throw new ApiError('Le serveur est injoignable. Vérifie ta connexion et réessaie.');
  }
  const data = await readJson(res);
  if (!res.ok) {
    const message = typeof data.error === 'string' && data.error ? data.error : `La requête a échoué (HTTP ${res.status}).`;
    throw new ApiError(message, typeof data.hint === 'string' ? data.hint : undefined, typeof data.code === 'string' ? data.code : undefined, data);
  }
  return data;
}

/* -------------------------------------------------------------------------- */
/*  Panneau Chromium                                                          */
/* -------------------------------------------------------------------------- */

/** Conversion Markdown d'une extraction, pour les notes et la copie. */
function extractionToMarkdown(view: ExtractionView): string {
  const header = `# Extraction ${view.kind} — ${view.title || view.url || ''}\n\nSource : ${view.url || ''}\n`;
  if (view.text) return `${header}\n${view.text}`;
  if (view.links) return `${header}\n${view.links.map((link) => `- [${link.text || link.href}](${link.href})`).join('\n')}`;
  if (view.tables) {
    return `${header}\n${view.tables.map((table) => {
      const rows = [table.headers, ...table.rows].filter((row) => row.length > 0);
      const body = rows.map((row) => `| ${row.join(' | ')} |`).join('\n');
      return `${table.caption ? `**${table.caption}**\n\n` : ''}${body}`;
    }).join('\n\n')}`;
  }
  if (view.forms) {
    return `${header}\n${view.forms.map((form) => `- ${form.method || 'GET'} ${form.action || ''}\n${form.fields.map((field) => `  - ${field.label || field.name || field.type} (${field.type}${field.required ? ', requis' : ''})`).join('\n')}`).join('\n')}`;
  }
  if (view.headings) return `${header}\n${view.headings.map((heading) => `${'#'.repeat(Math.min(4, heading.level + 1))} ${heading.text}`).join('\n')}`;
  return header;
}

const formatAge = (ms: number): string => {
  if (!Number.isFinite(ms) || ms <= 0) return 'à l’instant';
  const s = Math.round(ms / 1000);
  if (s < 60) return `il y a ${s} s`;
  const m = Math.round(s / 60);
  return `il y a ${m} min`;
};

const TEXT_PROVIDERS = ['openrouter', 'gemini', 'groq', 'mistral', 'qwen', 'agnes'] as const;

/** Clés texte du Coffre côté client (BYOK) : transmises uniquement pour les missions, jamais journalisées. */
const clientTextKeys = (records?: ApiKeyRecord[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const record of records || []) {
    const provider = String(record.provider || '').toLowerCase();
    if (!(TEXT_PROVIDERS as readonly string[]).includes(provider)) continue;
    const key = String(record.key || '').trim();
    if (key.length >= 8) out[provider] = key;
  }
  return out;
};

const ChromiumPanel: React.FC<{
  apiKeys?: ApiKeyRecord[];
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (promptText: string) => void;
}> = ({ apiKeys, onSendToNotes, onSendToOrchestrator }) => {
  const [status, setStatus] = useState<BrowserStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [state, setState] = useState<BrowserStatePayload | null>(null);
  const [busy, setBusy] = useState<'' | 'start' | 'navigate' | 'act' | 'refresh' | 'task'>('');
  const [error, setError] = useState<{ message: string; hint?: string; code?: string } | null>(null);
  const [address, setAddress] = useState('');
  const [typing, setTyping] = useState('');
  const [targetRef, setTargetRef] = useState<number | ''>('');
  const [mission, setMission] = useState('');
  const [missionLog, setMissionLog] = useState<TaskEvent[]>([]);
  const [showFullText, setShowFullText] = useState(false);
  const [live, setLive] = useState(false);
  const [extraction, setExtraction] = useState<ExtractionView | null>(null);
  const [extractBusy, setExtractBusy] = useState<'' | 'text' | 'links' | 'tables' | 'forms' | 'headings' | 'copied'>('');
  const [formSurvey, setFormSurvey] = useState<FormSurveyView | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formBusy, setFormBusy] = useState<'' | 'survey' | 'fill'>('');
  const [formPlan, setFormPlan] = useState<{ summary: string; plan: FillPlanView; failures: string[] } | null>(null);
  const [pendingSubmit, setPendingSubmit] = useState<PendingSubmitView | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmNotice, setConfirmNotice] = useState('');
  const [showMarks, setShowMarks] = useState(false);
  const missionAbort = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const addressRef = useRef<HTMLInputElement | null>(null);

  const applyState = useCallback((data: Record<string, unknown>) => {
    const next = data as unknown as BrowserStatePayload;
    if (!next || !next.sessionId) return;
    setState(next);
    if (next.url && next.url !== 'about:blank') setAddress((current) => (current ? current : next.url));
  }, []);

  const loadStatus = useCallback(async () => {
    setStatusError('');
    try {
      const data = await callApi('/api/browser/status', { method: 'GET' });
      setStatus(data as unknown as BrowserStatus);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Disponibilité du navigateur inconnue.');
    }
  }, []);

  useEffect(() => { void loadStatus(); }, [loadStatus]);

  // Reprise : après un rechargement de page, la session déjà ouverte du compte est réutilisée.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await callApi('/api/browser/sessions', { method: 'GET' });
        const sessions = Array.isArray((list as { sessions?: unknown }).sessions)
          ? ((list as { sessions: Array<{ sessionId?: string; closed?: boolean }> }).sessions)
          : [];
        const active = sessions.find((entry) => entry && entry.sessionId && !entry.closed);
        if (!active?.sessionId || cancelled) return;
        const data = await callApi(`/api/browser/sessions/${encodeURIComponent(active.sessionId)}`);
        if (!cancelled) applyState(data);
      } catch {
        /* aucune session à reprendre */
      }
    })();
    return () => { cancelled = true; };
  }, [applyState]);

  // Ctrl/Cmd + L : revenir à la barre d'adresse.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
        const target = addressRef.current;
        if (!target) return;
        event.preventDefault();
        target.focus();
        target.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!live || !state?.sessionId) return;
    const timer = setInterval(() => {
      void callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}`)
        .then(applyState)
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [live, state?.sessionId, applyState]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [missionLog]);

  const start = useCallback(async () => {
    setBusy('start');
    setError(null);
    try {
      const data = await callApi('/api/browser/sessions', { method: 'POST' });
      applyState(data);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Démarrage impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
      void loadStatus();
    } finally {
      setBusy('');
    }
  }, [applyState, loadStatus]);

  const navigate = useCallback(async (raw?: string) => {
    const target = (raw ?? address).trim();
    if (!target || !state?.sessionId) return;
    setBusy('navigate');
    setError(null);
    try {
      const data = await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/navigate`, {
        method: 'POST',
        body: JSON.stringify({ address: target }),
      });
      applyState(data);
      setAddress(target);
      setTargetRef('');
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Navigation impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
    } finally {
      setBusy('');
    }
  }, [address, state?.sessionId, applyState]);

  const act = useCallback(async (action: Record<string, unknown>) => {
    if (!state?.sessionId) return;
    setBusy('act');
    setError(null);
    try {
      const data = await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/act`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      applyState(data);
      setPendingSubmit(null);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Action impossible.');
      const pending = apiErr.code === 'SUBMIT_CONFIRMATION_REQUIRED' ? (apiErr.data?.pending as PendingSubmitView | null) : null;
      if (pending) {
        // Envoi intercepté : aucune donnée n'est partie, l'utilisateur décide explicitement.
        setPendingSubmit(pending);
        setError(null);
      } else {
        setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
      }
    } finally {
      setBusy('');
    }
  }, [state?.sessionId, applyState]);

  const refresh = useCallback(async () => {
    if (!state?.sessionId) return;
    setBusy('refresh');
    try {
      applyState(await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}`));
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Actualisation impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
    } finally {
      setBusy('');
    }
  }, [state?.sessionId, applyState]);

  const closeSession = useCallback(async () => {
    if (!state?.sessionId) return;
    try {
      await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}`, { method: 'DELETE' });
    } catch {
      /* la session expirera de toute façon */
    }
    setState(null);
    setMissionLog([]);
  }, [state?.sessionId]);

  const submitTyping = useCallback(() => {
    const text = typing;
    if (!text) return;
    const ref = typeof targetRef === 'number' ? targetRef : undefined;
    void act({ type: 'type', ...(ref ? { ref } : {}), text, submit: false });
    setTyping('');
  }, [typing, targetRef, act]);

  /** Clic direct sur la capture : coordonnées converties en pixels de la page. */
  const onShotClick = useCallback((event: React.MouseEvent<HTMLImageElement>) => {
    if (!state || busy) return;
    const img = event.currentTarget;
    const rect = img.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const viewport = state.snapshot?.viewport || { width: 1280, height: 900 };
    const x = Math.round(((event.clientX - rect.left) / rect.width) * viewport.width);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * viewport.height);
    void act({ type: 'click', x, y });
  }, [state, busy, act]);

  const runMission = useCallback(async () => {
    const goal = mission.trim();
    if (!goal || !state?.sessionId || busy === 'task') return;
    const ctrl = new AbortController();
    missionAbort.current = ctrl;
    setBusy('task');
    setError(null);
    setMissionLog([]);
    try {
      const res = await fetch(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/task`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal, ...(Object.keys(clientTextKeys(apiKeys)).length ? { apiKeys: clientTextKeys(apiKeys) } : {}) }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const data = await readJson(res);
        throw new ApiError(
          typeof data.error === 'string' && data.error ? data.error : 'La mission n’a pas pu démarrer.',
          typeof data.hint === 'string' ? data.hint : undefined,
          typeof data.code === 'string' ? data.code : undefined,
        );
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';
        for (const chunk of chunks) {
          const line = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          try {
            const event = JSON.parse(line.slice(6)) as TaskEvent;
            setMissionLog((prev) => [...prev, event]);
            if (event.type === 'observation' || event.type === 'final') {
              void callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}`)
                .then(applyState)
                .catch(() => undefined);
            }
          } catch {
            /* trame incomplète : ignorée */
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        const apiErr = err instanceof ApiError ? err : new ApiError(err instanceof Error ? err.message : 'Mission interrompue.');
        setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
      }
    } finally {
      missionAbort.current = null;
      setBusy('');
    }
  }, [mission, state?.sessionId, busy, applyState, apiKeys]);

  const runExtraction = useCallback(async (kind: 'text' | 'links' | 'tables' | 'forms' | 'headings') => {
    if (!state?.sessionId) return;
    setExtractBusy(kind);
    setError(null);
    try {
      const data = await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/extract`, {
        method: 'POST',
        body: JSON.stringify({ kind }),
      });
      const payload = data.extraction as ExtractionView | undefined;
      if (payload) {
        setExtraction(payload);
        setTargetRef('');
      }
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Extraction impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
    } finally {
      setExtractBusy('');
    }
  }, [state?.sessionId]);

  const copyExtraction = useCallback(async () => {
    if (!extraction) return;
    try {
      await navigator.clipboard.writeText(extractionToMarkdown(extraction));
      setExtractBusy('copied');
      setTimeout(() => setExtractBusy(''), 1200);
    } catch {
      /* presse-papiers indisponible */
    }
  }, [extraction]);

  /** Charge la description des formulaires de la page courante (jamais les valeurs). */
  const loadForms = useCallback(async () => {
    if (!state?.sessionId) return;
    setFormBusy('survey');
    setError(null);
    try {
      const data = await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/forms`, { method: 'GET' });
      const survey = data.survey as FormSurveyView | undefined;
      setFormSurvey(survey ?? null);
      setFormPlan(null);
      const pending = data.pending as PendingSubmitView | null;
      if (pending) setPendingSubmit(pending);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Observation des formulaires impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
    } finally {
      setFormBusy('');
    }
  }, [state?.sessionId]);

  /** Remplit les champs saisis : aucun envoi, uniquement des saisies réelles. */
  const fillPageForm = useCallback(async () => {
    if (!state?.sessionId) return;
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(formValues)) if (value.trim()) values[key] = value;
    if (Object.keys(values).length === 0) {
      setError({ message: 'Saisis au moins un champ avant de remplir le formulaire.' });
      return;
    }
    setFormBusy('fill');
    setError(null);
    try {
      const data = await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/fill`, {
        method: 'POST',
        body: JSON.stringify({ values }),
      });
      const plan = data.plan as FillPlanView;
      setFormPlan({ summary: String(data.summary || ''), plan, failures: Array.isArray(data.failures) ? data.failures.map(String) : [] });
      setFormValues({});
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Remplissage impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
    } finally {
      setFormBusy('');
    }
  }, [state?.sessionId, formValues]);

  /** Efface le brouillon conservé côté serveur (valeurs des étapes précédentes). */
  const clearFormDraft = useCallback(async () => {
    if (!state?.sessionId) return;
    try {
      await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/draft`, { method: 'DELETE' });
      setFormValues({});
      setFormPlan(null);
      setConfirmNotice('Brouillon effacé : plus aucune valeur conservée.');
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Effacement impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
    }
  }, [state?.sessionId]);

  /** Décision explicite de l'utilisateur sur un envoi intercepté. */
  const decideSubmit = useCallback(async (decision: 'approve' | 'cancel') => {
    if (!state?.sessionId || !pendingSubmit) return;
    setConfirmBusy(true);
    setConfirmNotice('');
    try {
      const data = await callApi(`/api/browser/sessions/${encodeURIComponent(state.sessionId)}/submit-confirmation`, {
        method: 'POST',
        body: JSON.stringify({ decision, id: pendingSubmit.id }),
      });
      if (decision === 'approve') applyState(data);
      setPendingSubmit(null);
      setConfirmNotice(decision === 'approve' ? 'Envoi confirmé.' : 'Envoi annulé : rien n’a été transmis.');
      setFormPlan(null);
      setFormSurvey(null);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError('Confirmation impossible.');
      setError({ message: apiErr.message, hint: apiErr.hint, code: apiErr.code });
      setPendingSubmit(null);
    } finally {
      setConfirmBusy(false);
    }
  }, [state?.sessionId, pendingSubmit, applyState]);

  const snapshotMarkdown = state
    ? `# ${state.snapshot.title || state.url}\n\nSource : ${state.url}\n\n${state.snapshot.text}`
    : '';

  const engineLabel = status?.engine === 'remote-cdp' ? 'Chromium distant (CDP)' : 'Chromium local';
  const unavailable = status && !status.available;

  return (
    <div className="flex flex-col gap-4">
      {/* En-tête */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/10 text-cyan-300">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">Navigateur Chromium</h1>
            <p className="text-xs text-slate-400">
              Un vrai Chrome headless piloté par le serveur : il exécute le JavaScript, clique, saisit et cherche pour toi.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${status?.available ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-200'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${status?.available ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {status ? (status.available ? engineLabel : 'Moteur absent') : statusError ? 'Moteur inconnu' : 'Vérification…'}
          </span>
          {state && (
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-slate-300">
              session {state.sessionId.slice(-6)} · {state.snapshot.elements.length} éléments
            </span>
          )}
          <button type="button" onClick={() => void loadStatus()} className="rounded-full border border-white/10 px-2.5 py-1 text-slate-300 hover:bg-white/5">
            Rafraîchir l’état
          </button>
        </div>
      </header>

      {unavailable && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="space-y-2">
              <p className="font-semibold">Le navigateur interne n’est pas encore disponible sur ce serveur.</p>
              <p className="text-xs text-amber-200/90">{status?.launchError || status?.reason || 'Aucun Chromium détecté.'}</p>
              {status?.hint && <p className="text-xs leading-relaxed text-amber-200/80">{status.hint}</p>}
              <p className="text-[11px] leading-relaxed text-amber-200/70">
                Aucune capture ni page simulée n’est affichée : l’onglet « Lecteur de page » reste utilisable pour lire une page publique sans navigateur.
              </p>
            </div>
          </div>
        </section>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>{error.message}</p>
            {error.hint && <p className="mt-1 text-xs text-red-200/80">{error.hint}</p>}
          </div>
        </div>
      )}

      {!state && (
        <section className={`rounded-2xl border border-white/10 bg-gradient-to-br from-cyan-950/20 via-[#080b14] to-violet-950/20 p-5 ${unavailable ? 'opacity-70' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-xl space-y-2">
              <h2 className="text-sm font-semibold text-white">Démarrer une session de navigation</h2>
              <p className="text-xs leading-relaxed text-slate-300">
                Chaque compte dispose d’un profil Chromium temporaire et isolé : aucun cookie, mot de passe ou session de ton navigateur
                personnel n’est utilisé. Les adresses internes (réseau local, métadonnées cloud, fichiers) sont refusées.
              </p>
              <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Profil jetable par compte</span>
                <span className="inline-flex items-center gap-1"><Globe className="h-3.5 w-3.5 text-cyan-400" /> Sites publics uniquement</span>
                <span className="inline-flex items-center gap-1"><Bot className="h-3.5 w-3.5 text-violet-400" /> Missions Agent Smith</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void start()}
              disabled={busy === 'start' || Boolean(unavailable)}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy === 'start' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Démarrer le navigateur
            </button>
          </div>
        </section>
      )}

      {state && (
        <>
          {/* Barre d'adresse */}
          <form
            onSubmit={(event) => { event.preventDefault(); void navigate(); }}
            className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-1">
              <button type="button" title="Page précédente" onClick={() => void act({ type: 'back' })} disabled={Boolean(busy)} className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 disabled:opacity-40">
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button type="button" title="Page suivante" onClick={() => void act({ type: 'forward' })} disabled={Boolean(busy)} className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 disabled:opacity-40">
                <ArrowRight className="h-4 w-4" />
              </button>
              <button type="button" title="Recharger" onClick={() => void act({ type: 'reload' })} disabled={Boolean(busy)} className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 disabled:opacity-40">
                <RotateCw className="h-4 w-4" />
              </button>
            </div>
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                ref={addressRef}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="Adresse (exemple.fr) ou recherche (« prix du café à Lyon »)"
                aria-label="Adresse ou recherche"
                className="w-full rounded-xl border border-white/10 bg-black/30 py-2.5 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-500/60"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={Boolean(busy) || !address.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === 'navigate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUpRight className="h-4 w-4" />}
                Ouvrir
              </button>
              <button type="button" onClick={() => void refresh()} disabled={Boolean(busy)} className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2.5 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-40">
                <RefreshCw className={`h-3.5 w-3.5 ${busy === 'refresh' ? 'animate-spin' : ''}`} />
                Actualiser
              </button>
            </div>
          </form>

          {state.tabs.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {state.tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => void act({ type: 'tab_select', tabId: tab.id })}
                  className={`inline-flex max-w-[240px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] ${tab.active ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200' : 'border-white/10 text-slate-300 hover:bg-white/5'}`}
                  title={tab.url}
                >
                  <span className="max-w-[190px] truncate">{tab.title || tab.url}</span>
                  {state.tabs.length > 1 && (
                    <span
                      role="button"
                      tabIndex={-1}
                      aria-label={`Fermer l’onglet ${tab.title || tab.url}`}
                      onClick={(event) => { event.stopPropagation(); void act({ type: 'tab_close', tabId: tab.id }); }}
                      className="rounded px-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      ×
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            {/* Vue de la page */}
            <section className="flex flex-col gap-3">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-white">{state.snapshot.title || '(sans titre)'}</p>
                    <p className="truncate text-[10px] text-slate-500">{state.url}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-400" title="Affiche les numéros d’éléments sur la capture">
                      <input type="checkbox" checked={showMarks} onChange={(event) => setShowMarks(event.target.checked)} />
                      repères
                    </label>
                    <label className="flex cursor-pointer items-center gap-1 text-[10px] text-slate-400">
                      <input type="checkbox" checked={live} onChange={(event) => setLive(event.target.checked)} />
                      direct
                    </label>
                    <span className="text-[10px] text-slate-500">
                      {state.snapshot.scroll.y}/{state.snapshot.scroll.maxY} px
                    </span>
                  </div>
                </div>
                {state.screenshot ? (
                  <>
                  <div className="relative">
                    <img
                      src={state.screenshot}
                      alt={`Capture de ${state.snapshot.title || state.url}`}
                      onClick={onShotClick}
                      className="block w-full cursor-crosshair select-none"
                      title="Cliquer ici clique réellement dans la page"
                      draggable={false}
                    />
                    {showMarks && (
                      <div className="pointer-events-none absolute inset-0">
                        {state.snapshot.elements.filter((element) => element.box).map((element) => {
                          const box = element.box!;
                          const viewport = state.snapshot.viewport || { width: 1280, height: 900 };
                          const left = ((box.x + box.w / 2) / Math.max(1, viewport.width)) * 100;
                          const top = ((box.y + box.h / 2) / Math.max(1, viewport.height)) * 100;
                          return (
                            <button
                              key={element.ref}
                              type="button"
                              onClick={(event) => { event.stopPropagation(); setTargetRef(element.ref); void act({ type: 'click', ref: element.ref }); }}
                              disabled={Boolean(busy)}
                              title={`${element.ref} · ${element.role} « ${element.name || '(sans libellé)'} »`}
                              style={{ left: `${left}%`, top: `${top}%` }}
                              className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded bg-cyan-400/90 px-1 text-[9px] font-semibold leading-4 text-black shadow hover:bg-cyan-300 disabled:opacity-50"
                            >
                              {element.ref}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-white/[0.02] px-3 py-1.5 text-[10px] text-slate-500">
                    <span>Clique sur l’image pour cliquer dans la page · repères = numéros cliquables · Ctrl/Cmd + L : barre d’adresse</span>
                    <a href={state.screenshot} download={`capture-${state.sessionId}.jpg`} className="inline-flex items-center gap-1 text-slate-300 hover:text-white">
                      <Camera className="h-3 w-3" /> Télécharger
                    </a>
                  </div>
                  </>
                ) : (
                  <div className="flex min-h-[280px] flex-col items-center justify-center gap-2 p-6 text-center text-xs text-slate-400">
                    <Camera className="h-6 w-6 text-slate-500" />
                    <p>Capture indisponible pour le moment.</p>
                    {state.screenshotError && <p className="text-[10px] text-slate-500">{state.screenshotError}</p>}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button type="button" onClick={() => void act({ type: 'scroll', dy: 600 })} disabled={Boolean(busy)} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-slate-200 hover:bg-white/5 disabled:opacity-40">
                  Défiler ↓
                </button>
                <button type="button" onClick={() => void act({ type: 'scroll', dy: -600 })} disabled={Boolean(busy)} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-slate-200 hover:bg-white/5 disabled:opacity-40">
                  Défiler ↑
                </button>
                <button type="button" onClick={() => void act({ type: 'press', key: 'Enter' })} disabled={Boolean(busy)} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-slate-200 hover:bg-white/5 disabled:opacity-40">
                  Entrée
                </button>
                <button type="button" onClick={() => void act({ type: 'tab_new' })} disabled={Boolean(busy)} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-slate-200 hover:bg-white/5 disabled:opacity-40">
                  Nouvel onglet
                </button>
                <button type="button" onClick={() => void closeSession()} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-red-300 hover:bg-red-500/10">
                  <Square className="h-3 w-3" />
                  Fermer la session
                </button>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  <Keyboard className="h-3.5 w-3.5" /> Saisie dans la page
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="number"
                    min={1}
                    value={targetRef}
                    onChange={(event) => setTargetRef(event.target.value === '' ? '' : Number(event.target.value))}
                    placeholder="n° champ"
                    aria-label="Numéro du champ"
                    className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-xs text-white outline-none focus:border-cyan-500/60 sm:w-24"
                  />
                  <input
                    value={typing}
                    onChange={(event) => setTyping(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); submitTyping(); } }}
                    placeholder="Texte à saisir puis Entrée (le champ reste choisi)"
                    aria-label="Texte à saisir"
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-500 focus:border-cyan-500/60"
                  />
                  <button type="button" onClick={submitTyping} disabled={Boolean(busy) || !typing} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-40">
                    Saisir
                  </button>
                </div>
              </div>
            </section>

            {/* Observation et mission */}
            <section className="flex flex-col gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                    <MousePointerClick className="h-3.5 w-3.5" /> Éléments interactifs ({state.snapshot.elements.length})
                  </div>
                  {onSendToNotes && (
                    <button type="button" onClick={() => onSendToNotes(state.snapshot.title || state.url, snapshotMarkdown)} className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-white">
                      <FileText className="h-3 w-3" /> Notes
                    </button>
                  )}
                </div>
                <div className="max-h-56 space-y-1 overflow-auto pr-1">
                  {state.snapshot.elements.length === 0 && <p className="text-xs text-slate-500">Aucun élément interactif détecté.</p>}
                  {state.snapshot.elements.map((element) => (
                    <button
                      key={element.ref}
                      type="button"
                      onClick={() => { setTargetRef(element.ref); void act({ type: 'click', ref: element.ref }); }}
                      disabled={Boolean(busy)}
                      className="flex w-full items-start gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-2 py-1.5 text-left text-[11px] text-slate-200 hover:border-cyan-500/30 hover:bg-cyan-500/5 disabled:opacity-50"
                      title={element.href || element.name}
                    >
                      <span className="mt-0.5 rounded bg-black/40 px-1 text-[10px] text-cyan-300">{element.ref}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{element.name || '(sans libellé)'}</span>
                        <span className="text-[10px] text-slate-500">
                          {element.role}
                          {element.href ? ' · lien' : ''}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Texte de la page</span>
                  <button type="button" onClick={() => setShowFullText((value) => !value)} className="text-[10px] text-cyan-300 hover:underline">
                    {showFullText ? 'Réduire' : 'Tout voir'}
                  </button>
                </div>
                <p className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-2 text-[11px] leading-relaxed text-slate-200">
                  {state.snapshot.text || 'Aucun texte lisible sur cette page.'}
                </p>
                {showFullText && <p className="mt-1 text-[10px] text-slate-500">Texte borné par le serveur (8 000 caractères) pour rester utilisable.</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(snapshotMarkdown).catch(() => undefined);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/5"
                  >
                    <Copy className="h-3 w-3" /> Copier
                  </button>
                  <a href={state.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/5">
                    <ExternalLink className="h-3 w-3" /> Ouvrir dans mon navigateur
                  </a>
                  {onSendToOrchestrator && (
                    <button
                      type="button"
                      onClick={() => onSendToOrchestrator(`Résume cette page ouverte dans le navigateur interne et donne-moi les points clés.\n\n${snapshotMarkdown}`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/5"
                    >
                      <Send className="h-3 w-3" /> Résumer avec l’IA
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Extraction structurée</span>
                  {extraction && (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => void copyExtraction()} className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-white">
                        {extractBusy === 'copied' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {extractBusy === 'copied' ? 'Copié' : 'Copier'}
                      </button>
                      <a
                        href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(extraction, null, 2))}`}
                        download={`extraction-${extraction.kind}.json`}
                        className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-white"
                      >
                        <ExternalLink className="h-3 w-3" /> JSON
                      </a>
                      {onSendToNotes && (
                        <button type="button" onClick={() => onSendToNotes(`Extraction ${extraction.kind} — ${extraction.title || extraction.url || ''}`, extractionToMarkdown(extraction))} className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-white">
                          <FileText className="h-3 w-3" /> Notes
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['text', 'Texte'],
                    ['links', 'Liens'],
                    ['tables', 'Tableaux'],
                    ['forms', 'Formulaires'],
                    ['headings', 'Titres'],
                  ] as const).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => void runExtraction(kind)}
                      disabled={Boolean(busy) || Boolean(extractBusy)}
                      className={`rounded-lg border px-2 py-1 text-[10px] ${extraction?.kind === kind ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200' : 'border-white/10 text-slate-300 hover:bg-white/5'} disabled:opacity-40`}
                    >
                      {extractBusy === kind ? '…' : label}
                    </button>
                  ))}
                </div>
                {extraction && (
                  <div className="mt-2 max-h-52 overflow-auto rounded-lg bg-black/30 p-2 text-[11px] text-slate-200">
                    {extraction.kind === 'text' && <pre className="whitespace-pre-wrap break-words">{extraction.text || '(vide)'}</pre>}
                    {extraction.kind === 'links' && (
                      <ul className="space-y-0.5">
                        {(extraction.links || []).map((link) => (
                          <li key={link.href} className="truncate">
                            <a href={link.href} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">{link.text || link.href}</a>
                          </li>
                        ))}
                        {(extraction.links || []).length === 0 && <li className="text-slate-500">Aucun lien.</li>}
                      </ul>
                    )}
                    {extraction.kind === 'tables' && (
                      <div className="space-y-2">
                        {(extraction.tables || []).map((table, index) => (
                          <div key={index}>
                            <div className="mb-1 flex items-center justify-between gap-2">
                              {table.caption ? <p className="text-[10px] text-slate-400">{table.caption}</p> : <span />}
                              <a
                                href={`data:text/csv;charset=utf-8,${encodeURIComponent(csvDownload([table]))}`}
                                download={csvFileName(table, index)}
                                className="inline-flex items-center gap-1 text-[10px] text-cyan-300 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" /> CSV
                              </a>
                            </div>
                            <table className="w-full border-collapse text-[10px]">
                              <thead><tr>{table.headers.map((header, h) => <th key={h} className="border border-white/10 px-1 py-0.5 text-left text-slate-300">{header}</th>)}</tr></thead>
                              <tbody>{table.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c} className="border border-white/10 px-1 py-0.5">{cell}</td>)}</tr>)}</tbody>
                            </table>
                          </div>
                        ))}
                        {(extraction.tables || []).length === 0 && <p className="text-slate-500">Aucun tableau.</p>}
                        {(extraction.tables || []).length > 1 && (
                          <a
                            href={`data:text/csv;charset=utf-8,${encodeURIComponent(csvDownload(extraction.tables || []))}`}
                            download="tableaux.csv"
                            className="inline-flex items-center gap-1 text-[10px] text-cyan-300 hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" /> Tous les tableaux (CSV)
                          </a>
                        )}
                      </div>
                    )}
                    {extraction.kind === 'forms' && (
                      <div className="space-y-2">
                        {(extraction.forms || []).map((form, index) => (
                          <div key={index}>
                            <p className="text-[10px] text-slate-400">{form.method || 'GET'} {form.action || ''}</p>
                            <ul className="mt-0.5 space-y-0.5">
                              {form.fields.map((field, f) => (
                                <li key={f} className="text-slate-200">
                                  {field.label || field.name || field.placeholder || '(champ)'}
                                  <span className="ml-1 text-[10px] text-slate-500">{field.type}{field.required ? ' · requis' : ''}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                        {(extraction.forms || []).length === 0 && <p className="text-slate-500">Aucun formulaire.</p>}
                      </div>
                    )}
                    {extraction.kind === 'headings' && (
                      <ul className="space-y-0.5">
                        {(extraction.headings || []).map((heading, index) => (
                          <li key={index} style={{ paddingLeft: `${Math.max(0, heading.level - 1) * 10}px` }} className="truncate text-slate-200">
                            <span className="mr-1 text-[10px] text-slate-500">H{heading.level}</span>{heading.text}
                          </li>
                        ))}
                      </ul>
                    )}
                    {extraction.truncated && <p className="mt-1 text-[10px] text-amber-300">Résultat borné (limite serveur).</p>}
                  </div>
                )}
              </div>

              {/* Formulaires : remplissage assisté, envoi jamais automatique */}
              <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-amber-200">
                    <ClipboardList className="h-3.5 w-3.5" /> Formulaires de la page
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadForms()}
                    disabled={Boolean(formBusy) || Boolean(busy)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10px] text-slate-200 hover:bg-white/5 disabled:opacity-40"
                  >
                    {formBusy === 'survey' ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                    {formSurvey ? 'Rafraîchir' : 'Analyser'}
                  </button>
                </div>

                {formSurvey && formSurvey.forms.length === 0 && (
                  <p className="text-[11px] text-slate-400">Aucun formulaire détecté sur cette page.</p>
                )}

                {formSurvey && formSurvey.forms.map((form) => (
                  <div key={form.index} className="mb-2 rounded-xl border border-white/10 bg-black/20 p-2">
                    <p className="mb-1 text-[10px] text-slate-400">
                      {form.name ? `Formulaire « ${form.name} »` : form.orphan ? 'Champs hors formulaire' : `Formulaire ${form.index + 1}`}
                      {' · '}{form.method}{form.action ? ` → ${form.action}` : ''}
                    </p>
                    <div className="space-y-1">
                      {form.fields.map((field) => {
                        const key = field.name || field.id || field.label || `champ-${field.ref}`;
                        const sensitive = Boolean(field.sensitive);
                        return (
                          <label key={`${form.index}-${field.ref}`} className="flex flex-col gap-0.5 text-[10px] text-slate-300">
                            <span className="truncate">
                              {field.label || field.name || `champ ${field.ref}`}
                              <span className="ml-1 text-slate-500">
                                {field.kind}{field.required ? ' · requis' : ''}{field.filled ? ' · rempli' : ''}{sensitive ? ' · protégé' : ''}
                              </span>
                            </span>
                            {sensitive ? (
                              <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200">
                                Jamais rempli automatiquement
                              </span>
                            ) : field.kind === 'select' ? (
                              <select
                                value={formValues[key] ?? ''}
                                onChange={(event) => setFormValues((prev) => ({ ...prev, [key]: event.target.value }))}
                                aria-label={`Valeur pour ${field.label || field.name || key}`}
                                className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-[11px] text-white outline-none focus:border-amber-500/60"
                              >
                                <option value="">(laisser tel quel)</option>
                                {(field.options || []).map((option) => <option key={option} value={option}>{option}</option>)}
                              </select>
                            ) : (
                              <input
                                value={formValues[key] ?? ''}
                                onChange={(event) => setFormValues((prev) => ({ ...prev, [key]: event.target.value }))}
                                placeholder={field.placeholder || ''}
                                aria-label={`Valeur pour ${field.label || field.name || key}`}
                                className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-[11px] text-white outline-none placeholder:text-slate-500 focus:border-amber-500/60"
                              />
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {formSurvey && formSurvey.forms.length > 0 && (
                  <>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void fillPageForm()}
                        disabled={Boolean(formBusy) || Boolean(busy)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30 disabled:opacity-40"
                      >
                        {formBusy === 'fill' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                        Remplir les champs
                      </button>
                      <button
                        type="button"
                        onClick={() => void clearFormDraft()}
                        disabled={Boolean(formBusy) || Boolean(busy)}
                        className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/5 disabled:opacity-40"
                      >
                        Effacer le brouillon
                      </button>
                      <span className="text-[10px] text-slate-400">Remplir n’envoie rien : l’envoi demande toujours une confirmation.</span>
                    </div>
                    {formPlan && (
                      <div className="mt-2 space-y-1 rounded-lg bg-black/30 p-2 text-[10px] text-slate-300">
                        <p className="text-emerald-300">{formPlan.summary}</p>
                        {formPlan.plan.assignments.slice(0, 8).map((assignment) => (
                          <p key={`${assignment.ref}-${assignment.label}`} className="truncate">
                            {assignment.label} ← {assignment.value.slice(0, 60)}
                          </p>
                        ))}
                        {formPlan.plan.skipped.slice(0, 4).map((skip) => (
                          <p key={skip.label} className="text-amber-300">{skip.label} : {skip.reason}</p>
                        ))}
                        {formPlan.failures.slice(0, 4).map((failure, index) => (
                          <p key={index} className="text-red-300">{failure}</p>
                        ))}
                        {formPlan.plan.unmatchedKeys.length > 0 && (
                          <p className="text-slate-500">Sans champ correspondant : {formPlan.plan.unmatchedKeys.slice(0, 6).join(', ')}</p>
                        )}
                      </div>
                    )}
                  </>
                )}
                {confirmNotice && <p className="mt-1 text-[10px] text-cyan-300">{confirmNotice}</p>}

                {state.submits && state.submits.length > 0 && (
                  <details className="mt-2 rounded-lg bg-black/25 p-2 text-[10px] text-slate-300" open={false}>
                    <summary className="cursor-pointer select-none uppercase tracking-wide text-slate-500">
                      Derniers envois ({state.submits.length})
                    </summary>
                    <ul className="mt-1 space-y-0.5">
                      {[...state.submits].reverse().map((submit, index) => (
                        <li key={`${submit.at}-${index}`} className="flex items-center gap-2">
                          <span className="shrink-0 text-slate-500">{new Date(submit.at).toLocaleTimeString('fr-FR')}</span>
                          <span className="min-w-0 flex-1 truncate">{submit.label}</span>
                          <span className={
                            submit.decision === 'confirme'
                              ? (submit.ok === false ? 'text-red-300' : 'text-emerald-300')
                              : submit.decision === 'annule' ? 'text-slate-400' : 'text-amber-300'
                          }>
                            {submit.decision === 'confirme' ? (submit.ok === false ? 'échec' : 'confirmé') : submit.decision === 'annule' ? 'annulé' : 'expiré'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>

              {/* Mission autonome */}
              <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-3">
                <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-violet-200">
                  <Bot className="h-3.5 w-3.5" /> Mission Agent Smith dans ce navigateur
                </div>
                <textarea
                  value={mission}
                  onChange={(event) => setMission(event.target.value)}
                  rows={3}
                  placeholder="Ex. : cherche le prix public du Fairphone 5 sur deux boutiques et compare-les."
                  className="w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-500 focus:border-violet-500/60"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[
                    ['Résumer', `Résume la page « ${state.snapshot.title || state.url} » : points clés, chiffres et sources consultées.`],
                    ['Comparer', `Compare l’offre présentée sur ${state.url} avec deux concurrents : prix, disponibilité, garanties, et cite les adresses consultées.`],
                    ['Support', `Trouve sur ${state.url} les moyens de contacter le service client (téléphone, e-mail, formulaire) et la procédure à suivre.`],
                  ].map(([label, goal]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setMission(goal)}
                      className="rounded-full border border-violet-400/30 px-2 py-0.5 text-[10px] text-violet-200 hover:bg-violet-500/10"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void runMission()}
                    disabled={busy === 'task' || mission.trim().length < 5}
                    className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy === 'task' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    Lancer la mission
                  </button>
                  {busy === 'task' && (
                    <button type="button" onClick={() => missionAbort.current?.abort()} className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-200 hover:bg-red-500/10">
                      <Square className="h-3 w-3" /> Arrêter
                    </button>
                  )}
                  <span className="text-[10px] text-violet-200/70">
                    {status?.maxTaskSteps ? `${status.maxTaskSteps} étapes max` : 'étapes bornées'} · aucune identifiant saisi
                  </span>
                </div>

                <div ref={logRef} className="mt-2 max-h-56 space-y-1.5 overflow-auto rounded-lg bg-black/30 p-2">
                  {missionLog.length === 0 && <p className="text-[11px] text-slate-500">Les étapes réelles de la mission apparaîtront ici.</p>}
                  {missionLog.map((event, index) => (
                    <div key={`${event.type}-${index}`} className="text-[11px] leading-relaxed">
                      {event.type === 'started' && (
                        <p className="text-cyan-300">Mission lancée · {event.step ?? ''} {event.url}</p>
                      )}
                      {event.type === 'step' && (
                        <p className="text-slate-200">
                          <span className="text-violet-300">Étape {event.step}</span> · {event.description}
                          {event.thought ? <span className="block text-[10px] text-slate-500">{event.thought}</span> : null}
                        </p>
                      )}
                      {event.type === 'observation' && (
                        <p className={event.ok === false ? 'text-amber-300' : 'text-emerald-300'}>
                          {event.ok === false ? '✗' : '✓'} {event.summary}
                        </p>
                      )}
                      {event.type === 'final' && (
                        <p className={event.status === 'done' ? 'whitespace-pre-wrap text-white' : 'text-amber-300'}>
                          {event.status === 'done' ? '🏁 ' : '⚠️ '}
                          {event.summary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {state.recentActions && state.recentActions.length > 0 && (
                <details className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 text-[11px] text-slate-300">
                  <summary className="cursor-pointer select-none text-[10px] uppercase tracking-wide text-slate-400">Journal des actions ({state.recentActions.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {[...state.recentActions].reverse().map((entry, index) => (
                      <li key={`${entry.at}-${index}`} className="flex gap-2">
                        <span className="shrink-0 text-slate-500">{new Date(entry.at).toLocaleTimeString('fr-FR')}</span>
                        <span className="text-slate-300">{entry.summary}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {state.interrupted && state.interrupted.length > 0 && (
                <details className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] text-amber-100">
                  <summary className="cursor-pointer select-none text-[10px] uppercase tracking-wide text-amber-300">Requêtes bloquées / dialogues ({state.interrupted.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {state.interrupted.map((line, index) => <li key={index}>{line}</li>)}
                  </ul>
                </details>
              )}
            </section>
          </div>
        </>
      )}

      <p className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] leading-relaxed text-slate-500">
        <Info className="mt-0.5 h-3 w-3 shrink-0" />
        Session anonyme et isolée par compte, fermée automatiquement après inactivité ({status ? Math.round(status.idleTimeoutMs / 60000) : 5} min).
        Aucune connexion à tes comptes, aucun paiement, aucun téléchargement. Les adresses internes sont bloquées par le serveur.
      </p>

      {/* Confirmation explicite avant tout envoi de formulaire */}
      {pendingSubmit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="nexus-submit-title">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-slate-900 p-4 shadow-2xl">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-200">
              <ShieldAlert className="h-4 w-4" /> Confirmation requise avant envoi
            </div>
            <p id="nexus-submit-title" className="text-xs text-slate-200">
              « {pendingSubmit.targetLabel} »
              {pendingSubmit.formAction ? <span className="text-slate-400"> → {pendingSubmit.formAction}</span> : null}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">{pendingSubmit.warning}</p>
            {pendingSubmit.fields.length > 0 && (
              <div className="mt-2 max-h-32 overflow-auto rounded-lg bg-black/40 p-2 text-[10px] text-slate-300">
                <p className="mb-1 uppercase tracking-wide text-slate-500">Champs du brouillon</p>
                {pendingSubmit.fields.map((field, index) => (
                  <p key={`${field.label}-${index}`} className="truncate">{field.label} : {field.value}</p>
                ))}
              </div>
            )}
            <p className="mt-2 text-[10px] text-slate-500">
              Rien n’a été envoyé. La demande expire après deux minutes.
            </p>
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void decideSubmit('cancel')}
                disabled={confirmBusy}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-40"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void decideSubmit('approve')}
                disabled={confirmBusy}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 ${pendingSubmit.risky ? 'bg-red-600 hover:bg-red-500' : 'bg-cyan-600 hover:bg-cyan-500'}`}
              >
                {confirmBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                {pendingSubmit.risky ? 'Envoyer quand même' : 'Continuer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Lecteur de page (HTTP simple, sans navigateur)                            */
/* -------------------------------------------------------------------------- */

const PageReaderPanel: React.FC<{
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (promptText: string) => void;
}> = ({ onSendToNotes, onSendToOrchestrator }) => {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PageReadResult | null>(null);
  const [showLinks, setShowLinks] = useState(true);
  const [fullText, setFullText] = useState(false);
  const [copied, setCopied] = useState(false);

  const readPage = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!url.trim() || loading) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await callApi('/api/browser-operator/fetch-page', {
        method: 'POST',
        body: JSON.stringify({ url: url.trim() }),
      });
      setResult(data as unknown as PageReadResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de lire cette page pour le moment.');
    } finally {
      setLoading(false);
    }
  };

  const text = result?.contentSnippet || '';
  const shownText = fullText ? text : text.slice(0, COLLAPSED_CHARS);
  const asMarkdown = result ? `# ${result.title}\n\nSource : ${result.url}\n\n${text}` : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers indisponible */
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-400">
          <Globe className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-white">Lecteur de page</h1>
          <p className="text-xs text-slate-400">Lit une page web publique et en extrait le texte et les liens, sans exécuter son JavaScript.</p>
        </div>
      </header>

      <form onSubmit={readPage} className="flex flex-col gap-3">
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://exemple.com/article"
            aria-label="Adresse de la page à lire"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-sky-500/60"
          />
          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            Lire la page
          </button>
        </div>

        <details className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2 text-sm text-slate-300">
          <summary className="cursor-pointer select-none text-xs text-slate-400">Options</summary>
          <div className="mt-3 flex flex-col gap-2 pb-1">
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={showLinks} onChange={(event) => setShowLinks(event.target.checked)} />
              Afficher les liens trouvés
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={fullText} onChange={(event) => setFullText(event.target.checked)} />
              Afficher tout le texte extrait (sinon les {COLLAPSED_CHARS} premiers caractères)
            </label>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Lecture simple depuis nos serveurs : le JavaScript de la page n’est pas exécuté, et tes sessions ou connexions
              (réseaux sociaux, messageries, comptes) ne sont pas utilisées. Les pages qui demandent une connexion ne sont pas lisibles.
            </p>
          </div>
        </details>
      </form>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <section className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-white">{result.title}</h2>
            <a href={result.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-xs text-sky-400 hover:underline">
              {result.url}
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
            <span className="text-[11px] text-slate-500">
              Réponse HTTP {result.status}
              {result.truncated ? ' · page très volumineuse, lecture limitée aux premiers 1,5 Mo' : ''}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copié' : 'Copier'}
            </button>
            {onSendToNotes && (
              <button type="button" onClick={() => onSendToNotes(result.title, asMarkdown)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5">
                <FileText className="h-3.5 w-3.5" />
                Envoyer aux notes
              </button>
            )}
            {onSendToOrchestrator && (
              <button
                type="button"
                onClick={() => onSendToOrchestrator(`Résume cette page web et donne-moi les points clés.\n\n${asMarkdown}`)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5"
              >
                <Send className="h-3.5 w-3.5" />
                Résumer avec l’IA
              </button>
            )}
          </div>

          <div className="whitespace-pre-wrap break-words rounded-xl bg-black/30 p-3 text-sm leading-relaxed text-slate-200">
            {shownText || 'Aucun texte lisible trouvé sur cette page.'}
            {!fullText && text.length > COLLAPSED_CHARS ? '…' : ''}
          </div>

          {showLinks && result.links.length > 0 && (
            <div className="flex flex-col gap-1">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-400">Liens ({result.links.length})</h3>
              <ul className="flex flex-col gap-1">
                {result.links.map((link) => (
                  <li key={link.href} className="truncate text-xs">
                    <a href={link.href} target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">
                      {link.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Vue principale                                                            */
/* -------------------------------------------------------------------------- */

type BrowserMode = 'chromium' | 'reader';

export const ManusBrowserOperatorView: React.FC<ManusBrowserOperatorViewProps> = ({
  apiKeys,
  onSendToNotes,
  onSendToOrchestrator,
}) => {
  const [mode, setMode] = useState<BrowserMode>('chromium');

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      <div className="inline-flex w-fit items-center gap-1.5 rounded-2xl border border-white/10 bg-[#0e101a] p-1">
        <button
          type="button"
          onClick={() => setMode('chromium')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${mode === 'chromium' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'}`}
        >
          <Compass className="h-4 w-4 text-cyan-400" />
          Navigateur Chromium
          <span className="rounded bg-cyan-400 px-1.5 text-[9px] font-black uppercase text-black">Réel</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('reader')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${mode === 'reader' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'}`}
        >
          <Globe className="h-4 w-4 text-sky-400" />
          Lecteur de page
        </button>
      </div>

      {mode === 'chromium'
        ? <ChromiumPanel apiKeys={apiKeys} onSendToNotes={onSendToNotes} onSendToOrchestrator={onSendToOrchestrator} />
        : <PageReaderPanel onSendToNotes={onSendToNotes} onSendToOrchestrator={onSendToOrchestrator} />}
    </div>
  );
};

export default ManusBrowserOperatorView;
