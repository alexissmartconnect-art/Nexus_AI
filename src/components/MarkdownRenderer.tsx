import React, { useState, useMemo } from 'react';
import { requestRoute } from '../lib/toolRouting';
import { extractWebFilesFromMessage } from '../lib/webArtifactExtractor';
import Markdown from 'react-markdown';
import { Check, Copy, Terminal, Play, Loader2, RotateCcw, AlertCircle, CheckCircle2, Eye, Code2 } from 'lucide-react';
import { analyzeCodeWithController } from '../lib/codeControllerEngine';
import { CodeControllerDrawer } from './CodeControllerDrawer';
import { PREVIEW_SANDBOX_CHAT, withPreviewStorageShim } from '../lib/previewSandbox';

interface MarkdownRendererProps {
  content: string;
  isUser?: boolean;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  isUser = false,
}) => {
  return (
    <div className={`markdown-content w-full min-w-0 max-w-full overflow-x-auto break-words ${isUser ? 'text-white' : 'text-zinc-200'}`}>
      <Markdown
        components={{
          h1: ({ children }) => (
            <h1 className="text-base sm:text-lg font-bold text-white mt-3 mb-1.5 border-b border-white/10 pb-1">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-sm sm:text-base font-bold text-white mt-2.5 mb-1 text-violet-200">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-xs sm:text-sm font-semibold text-zinc-100 mt-2 mb-1">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="my-1.5 leading-relaxed text-xs sm:text-sm last:mb-0">
              {children}
            </p>
          ),
          ul: ({ children }) => (
            <ul className="my-1.5 ml-4 list-disc space-y-1 text-xs sm:text-sm text-zinc-200">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-1.5 ml-4 list-decimal space-y-1 text-xs sm:text-sm text-zinc-200">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed pl-1">
              {children}
            </li>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-white">
              {children}
            </strong>
          ),
          em: ({ children }) => (
            <em className="italic text-zinc-300">
              {children}
            </em>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2 border-l-2 border-violet-500/70 bg-violet-950/20 pl-3 py-1 text-xs sm:text-sm italic text-zinc-300 rounded-r-lg">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-white/10" />,
          table: ({ children }) => (
            <div className="my-2.5 overflow-x-auto rounded-lg border border-white/10">
              <table className="min-w-full divide-y divide-white/10 text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-white/5 font-semibold text-white">{children}</thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-white/5">{children}</tbody>
          ),
          tr: ({ children }) => <tr>{children}</tr>,
          th: ({ children }) => (
            <th className="px-3 py-2 text-zinc-300 font-semibold">{children}</th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 text-zinc-300">{children}</td>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-cyan-400 hover:text-cyan-300 underline font-medium"
            >
              {children}
            </a>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-(\w+)/.exec(className || '');
            const isInline = !match && !String(children).includes('\n');
            const codeString = String(children).replace(/\n$/, '');

            if (isInline) {
              return (
                <code
                  className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[11px] sm:text-xs text-violet-300 border border-white/10"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            return (
              <CodeBlock language={match ? match[1] : ''} code={codeString} />
            );
          },
        }}
      >
        {content}
      </Markdown>
    </div>
  );
};

interface ExecutionState {
  running: boolean;
  done: boolean;
  ok: boolean;
  stdout: string;
  stderr: string;
  durationMs?: number;
  exitCode?: number;
}

const CodeBlock: React.FC<{ language: string; code: string }> = ({
  language,
  code,
}) => {
  const [copied, setCopied] = useState(false);
  const [execState, setExecState] = useState<ExecutionState | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const cleanLang = (language || '').toLowerCase().trim();
  const isExecutable = ['python', 'py', 'javascript', 'js', 'node', 'sh', 'bash'].includes(cleanLang);

  // Check if code is web-renderable (HTML, SVG, JSX, Web UI)
  const isPreviewable = useMemo(() => {
    if (['html', 'htm', 'svg', 'xml'].includes(cleanLang)) return true;
    const lowerCode = code.toLowerCase();
    return (
      lowerCode.includes('<!doctype') ||
      lowerCode.includes('<html') ||
      lowerCode.includes('<svg') ||
      (lowerCode.includes('<div') && lowerCode.includes('>')) ||
      (lowerCode.includes('class=') && lowerCode.includes('<'))
    );
  }, [cleanLang, code]);

  // Construct iframe html with Tailwind CDN
  const preparedHtml = useMemo(() => {
    if (!isPreviewable) return '';
    const lowerCode = code.toLowerCase();
    if (lowerCode.includes('<!doctype') || lowerCode.includes('<html')) {
      if (!lowerCode.includes('cdn.tailwindcss.com') && !lowerCode.includes('@tailwindcss/browser')) {
        return code.replace(/<head>/i, '<head><script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>');
      }
      return code;
    }
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
  <style>
    body { background-color: #0b0f19; color: #f3f4f6; font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 1.25rem; margin: 0; min-height: 100vh; }
  </style>
</head>
<body>
  ${code}
</body>
</html>`;
  }, [code, isPreviewable]);

  // Analyse automatique et contrôle de conformité / sécurité du code
  const analysisReport = useMemo(() => {
    return analyzeCodeWithController(code, cleanLang);
  }, [code, cleanLang]);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRunCode = async () => {
    setExecState({
      running: true,
      done: false,
      ok: false,
      stdout: '',
      stderr: '',
    });

    try {
      const res = await fetch('/api/agent/execute-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang: cleanLang,
          code,
        }),
      });

      const data = await res.json();
      setExecState({
        running: false,
        done: true,
        ok: Boolean(data.ok),
        stdout: data.stdout || '',
        stderr: data.stderr || data.error || '',
        durationMs: data.durationMs,
        exitCode: data.exitCode,
      });
    } catch (err: any) {
      setExecState({
        running: false,
        done: true,
        ok: false,
        stdout: '',
        stderr: err?.message || 'Erreur de connexion au bac à sable serveur.',
      });
    }
  };

  return (
    <div className="group relative my-2.5 overflow-hidden rounded-xl border border-white/15 bg-[#0a0c14] shadow-md font-mono text-xs">
      {/* Code Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] text-zinc-400">
        <div className="flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-violet-400" />
          <span className="font-semibold uppercase tracking-wider text-zinc-300">
            {language || 'code'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isPreviewable && (
            <>
              <button
                onClick={() => {
                  const files = extractWebFilesFromMessage(code);
                  requestRoute({
                    type: 'web_studio',
                    kind: 'site',
                    mode: 'edit',
                    files: files.length ? files : [{ path: 'index.html', content: code }],
                  });
                }}
                className="flex items-center gap-1 rounded px-2.5 py-0.5 text-[10px] font-sans font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 hover:text-white transition-all cursor-pointer"
                title="Ouvrir ce code dans l’Usine Web (aperçu, modification, export)"
              >
                <Eye className="h-3 w-3 text-amber-400" />
                <span>Ouvrir dans l’Usine Web</span>
              </button>

              <button
                onClick={() => setShowPreview(!showPreview)}
                className={`flex items-center gap-1 rounded px-2.5 py-0.5 text-[10px] font-sans font-bold transition-all cursor-pointer ${
                  showPreview
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                    : 'bg-white/5 text-zinc-300 border border-white/10 hover:bg-white/10 hover:text-white'
                }`}
                title="Basculer l'aperçu inline rapide"
              >
                {showPreview ? (
                  <>
                    <Code2 className="h-3 w-3 text-cyan-400" />
                    <span>Code</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3 w-3 text-cyan-400" />
                    <span>Aperçu Inline</span>
                  </>
                )}
              </button>
            </>
          )}

          {isExecutable && (
            <button
              onClick={handleRunCode}
              disabled={execState?.running}
              className={`flex items-center gap-1 rounded px-2.5 py-0.5 text-[10px] font-sans font-bold transition-all cursor-pointer ${
                execState?.running
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 hover:text-white'
              }`}
              title="Exécuter dans le bac à sable serveur"
            >
              {execState?.running ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin text-amber-300" />
                  <span>Exécution...</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current text-emerald-400" />
                  <span>Exécuter</span>
                </>
              )}
            </button>
          )}

          <button
            onClick={handleCopy}
            className="flex items-center gap-1 rounded bg-white/5 hover:bg-white/10 px-2 py-0.5 text-[10px] text-zinc-300 transition-colors"
            title="Copier le code"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span className="text-emerald-400 font-sans">Copié</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span className="font-sans">Copier</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Code Body OR Live Preview Iframe */}
      {showPreview && isPreviewable ? (
        <div className="w-full bg-[#080b14] p-2 border-b border-white/10">
          <div className="flex items-center justify-between px-2 py-1 mb-1 text-[10px] text-zinc-400 font-sans border-b border-white/5">
            <span className="flex items-center gap-1.5 font-bold text-cyan-300">
              <Eye className="h-3 w-3 text-cyan-400" /> Rendu Sandbox Direct
            </span>
            <span className="text-zinc-500">Isolation Iframe & Tailwind</span>
          </div>
          <iframe
            srcDoc={withPreviewStorageShim(preparedHtml)}
            title="Live Code Preview"
            className="w-full h-80 rounded-lg border border-white/10 bg-[#0d0f17] shadow-inner"
            sandbox={PREVIEW_SANDBOX_CHAT}
          />
        </div>
      ) : (
        <div className="p-3.5">
          {/* Les longues lignes (prompts, textes) passent à la ligne au lieu d'être coupées
              horizontalement : tout le contenu est lisible sans défilement latéral. */}
          <pre className="text-zinc-200 leading-relaxed whitespace-pre-wrap break-words text-[13px]">
            <code>{code}</code>
          </pre>
        </div>
      )}

      {/* Execution Output Drawer */}
      {execState && (execState.running || execState.done) && (
        <div className="border-t border-white/10 bg-black/90 p-3 text-[11px] font-mono space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <div className="flex items-center gap-1.5">
              {execState.running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
              ) : execState.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
              )}
              <span className="font-bold text-white">
                {execState.running
                  ? 'Exécution en cours...'
                  : execState.ok
                  ? 'Sortie Sandbox (Code 0)'
                  : `Erreur d'exécution (Code ${execState.exitCode ?? 1})`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {execState.durationMs !== undefined && (
                <span className="text-[10px] text-zinc-500">{execState.durationMs}ms</span>
              )}
              {!execState.running && (
                <button
                  onClick={handleRunCode}
                  className="text-zinc-400 hover:text-white p-0.5 rounded hover:bg-white/10"
                  title="Réexécuter"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {execState.stdout && (
            <pre className="text-emerald-300 bg-black/60 p-2.5 rounded-lg border border-emerald-500/20 whitespace-pre-wrap overflow-x-auto">
              {execState.stdout}
            </pre>
          )}

          {execState.stderr && (
            <pre className="text-rose-300 bg-rose-950/30 p-2.5 rounded-lg border border-rose-500/20 whitespace-pre-wrap overflow-x-auto">
              {execState.stderr}
            </pre>
          )}

          {!execState.running && !execState.stdout && !execState.stderr && (
            <p className="text-zinc-500 italic">[Aucune sortie générée sur stdout/stderr]</p>
          )}
        </div>
      )}

      {/* Code Controller & Security Linter Bar */}
      <CodeControllerDrawer
        report={analysisReport}
        code={code}
        onRunCode={isExecutable ? handleRunCode : undefined}
      />
    </div>
  );
};
