import React, { useState } from 'react';
import { Globe, ArrowRight, Copy, Check, ExternalLink, Loader2, AlertTriangle, FileText, Send } from 'lucide-react';
import { ApiKeyRecord } from '../types';

interface ManusBrowserOperatorViewProps {
  apiKeys?: ApiKeyRecord[];
  onLogExpense?: (amount: number, desc: string, model: string, tokens: number) => void;
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (promptText: string) => void;
  onNavigateTab?: (tab: string) => void;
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

/**
 * Lecteur de page : récupère côté serveur une page publique (HTTP simple) et en affiche le titre, le texte et les liens.
 * Ce n'est PAS un navigateur : aucun JavaScript n'est exécuté, aucune session ni connexion de l'utilisateur n'est utilisée,
 * et les pages privées ou réservées aux comptes connectés ne sont pas lisibles.
 * (Le nom d'export est conservé pour ne pas toucher à App.tsx.)
 */
export const ManusBrowserOperatorView: React.FC<ManusBrowserOperatorViewProps> = ({
  onSendToNotes,
  onSendToOrchestrator,
}) => {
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
      const res = await fetch('/api/browser-operator/fetch-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data?.error === 'string' && data.error ? data.error : 'Impossible de lire cette page pour le moment.');
        return;
      }
      setResult(data as PageReadResult);
    } catch {
      setError('Le serveur est injoignable. Vérifie ta connexion et réessaie.');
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
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 sm:p-6">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-400">
          <Globe className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-white">Lecteur de page</h1>
          <p className="text-xs text-slate-400">Lit une page web publique et en extrait le texte et les liens.</p>
        </div>
      </header>

      <form onSubmit={readPage} className="flex flex-col gap-3">
        <div className="flex gap-2">
          <input
            type="text"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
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
              <input type="checkbox" checked={showLinks} onChange={(e) => setShowLinks(e.target.checked)} />
              Afficher les liens trouvés
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={fullText} onChange={(e) => setFullText(e.target.checked)} />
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
            <a
              href={result.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 break-all text-xs text-sky-400 hover:underline"
            >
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

export default ManusBrowserOperatorView;
