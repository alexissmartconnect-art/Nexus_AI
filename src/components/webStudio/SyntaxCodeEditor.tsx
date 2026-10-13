import React, { useState, useEffect, useRef, useMemo } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-python';
import 'prismjs/themes/prism-tomorrow.css';
import {
  Copy,
  Check,
  Download,
  Search,
  RotateCcw,
  Sparkles,
  FileCode,
  FilePlus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import { WebProjectFile } from './webStudioTypes';

interface SyntaxCodeEditorProps {
  files: WebProjectFile[];
  onFilesChange: (files: WebProjectFile[]) => void;
  selectedFilePath?: string;
  onSelectFilePath?: (path: string) => void;
  readOnly?: boolean;
  className?: string;
  hideSidebar?: boolean;
}

export const SyntaxCodeEditor: React.FC<SyntaxCodeEditorProps> = ({
  files,
  onFilesChange,
  selectedFilePath: externalSelectedPath,
  onSelectFilePath: externalOnSelectPath,
  readOnly = false,
  className = '',
  hideSidebar = false,
}) => {
  const [internalSelectedPath, setInternalSelectedPath] = useState<string>(
    externalSelectedPath || files[0]?.path || 'index.html'
  );

  const activePath = externalSelectedPath || internalSelectedPath;
  const currentFile = files.find((f) => f.path === activePath) || files[0];

  const [code, setCode] = useState<string>(currentFile?.content || '');
  const [isCopied, setIsCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [isSaved, setIsSaved] = useState(true);
  const [newFileName, setNewFileName] = useState('');
  const [isAddingFile, setIsAddingFile] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);

  // Sync internal state when active file changes
  useEffect(() => {
    if (currentFile) {
      setCode(currentFile.content);
      setIsSaved(true);
    }
  }, [currentFile?.path, currentFile?.content]);

  // Determine Prism language from file extension
  const prismLanguage = useMemo(() => {
    if (!currentFile) return 'markup';
    const path = currentFile.path.toLowerCase();
    if (path.endsWith('.html') || path.endsWith('.htm') || path.endsWith('.svg') || path.endsWith('.xml')) return 'markup';
    if (path.endsWith('.css')) return 'css';
    if (path.endsWith('.tsx')) return 'tsx';
    if (path.endsWith('.jsx')) return 'jsx';
    if (path.endsWith('.ts')) return 'typescript';
    if (path.endsWith('.js') || path.endsWith('.mjs') || path.endsWith('.cjs')) return 'javascript';
    if (path.endsWith('.json')) return 'json';
    if (path.endsWith('.md')) return 'markdown';
    if (path.endsWith('.py')) return 'python';
    return 'markup';
  }, [currentFile?.path]);

  // Highlighted HTML using Prism
  const highlightedCode = useMemo(() => {
    const grammar = Prism.languages[prismLanguage] || Prism.languages.markup;
    try {
      return Prism.highlight(code, grammar, prismLanguage);
    } catch (e) {
      return code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }, [code, prismLanguage]);

  // Compute line count
  const lines = useMemo(() => {
    const count = code.split('\n').length;
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [code]);

  // Synchronize scrolling between textarea and highlighted code & line numbers
  const handleScroll = () => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = scrollTop;
    }
  };

  // Handle live manual editing with real-time propagation
  const handleCodeChange = (newCode: string) => {
    setCode(newCode);
    setIsSaved(false);

    // Propagate to parent project files immediately for instant live preview reload
    if (currentFile) {
      const updated = files.map((f) =>
        f.path === currentFile.path
          ? { ...f, content: newCode, isModified: true, size: new Blob([newCode]).size }
          : f
      );
      onFilesChange(updated);
    }

    // Mark saved shortly after debounce
    setTimeout(() => {
      setIsSaved(true);
    }, 400);
  };

  // Update cursor position
  const updateCursorPosition = () => {
    if (!textareaRef.current) return;
    const pos = textareaRef.current.selectionStart;
    const textBefore = textareaRef.current.value.substring(0, pos);
    const line = textBefore.split('\n').length;
    const col = pos - textBefore.lastIndexOf('\n');
    setCursorPos({ line, col });
  };

  // Handle Tab key and auto-indent
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;
    const textarea = textareaRef.current;
    if (!textarea) return;

    // TAB key: Insert 2 spaces
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;

      const newCode = code.substring(0, start) + '  ' + code.substring(end);
      handleCodeChange(newCode);

      setTimeout(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      }, 0);
      return;
    }

    // ENTER key: Maintain indentation
    if (e.key === 'Enter') {
      const start = textarea.selectionStart;
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.substring(lineStart, start);
      const matchIndent = currentLine.match(/^\s*/);
      const indent = matchIndent ? matchIndent[0] : '';

      // If line ends with opening brace, increase indent
      const extraIndent = currentLine.trim().endsWith('{') || currentLine.trim().endsWith('(') ? '  ' : '';

      e.preventDefault();
      const insertion = '\n' + indent + extraIndent;
      const newCode = code.substring(0, start) + insertion + code.substring(textarea.selectionEnd);
      handleCodeChange(newCode);

      setTimeout(() => {
        textarea.selectionStart = textarea.selectionEnd = start + insertion.length;
      }, 0);
      return;
    }
  };

  // Copy code to clipboard
  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  // Download current file
  const handleDownload = () => {
    if (!currentFile) return;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFile.path.split('/').pop() || 'code.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Simple clean formatting for JSON / HTML
  const handleFormat = () => {
    if (!currentFile) return;
    try {
      if (currentFile.path.endsWith('.json')) {
        const parsed = JSON.parse(code);
        const formatted = JSON.stringify(parsed, null, 2);
        handleCodeChange(formatted);
      }
    } catch (err) {
      // ignore
    }
  };

  // File selection
  const selectFile = (path: string) => {
    if (externalOnSelectPath) {
      externalOnSelectPath(path);
    } else {
      setInternalSelectedPath(path);
    }
  };

  // Add file
  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFileName.trim();
    if (!clean) return;
    if (files.some((f) => f.path === clean)) {
      alert(`Le fichier "${clean}" existe déjà.`);
      return;
    }

    let initial = '';
    if (clean.endsWith('.html')) initial = '<!DOCTYPE html>\n<html>\n<head>\n  <title>Page</title>\n</head>\n<body>\n</body>\n</html>';
    else if (clean.endsWith('.css')) initial = '/* Styles */\n';
    else if (clean.endsWith('.js') || clean.endsWith('.ts') || clean.endsWith('.tsx')) initial = '// Code source\n';

    const newF: WebProjectFile = {
      path: clean,
      content: initial,
      size: new Blob([initial]).size,
      isModified: true,
    };

    onFilesChange([...files, newF]);
    selectFile(clean);
    setNewFileName('');
    setIsAddingFile(false);
  };

  // Delete file
  const handleDeleteFile = (pathToDelete: string) => {
    if (files.length <= 1) {
      alert('Impossible de supprimer le dernier fichier.');
      return;
    }
    if (confirm(`Supprimer définitivement "${pathToDelete}" ?`)) {
      const remaining = files.filter((f) => f.path !== pathToDelete);
      onFilesChange(remaining);
      if (activePath === pathToDelete && remaining.length > 0) {
        selectFile(remaining[0].path);
      }
    }
  };

  return (
    <div className={`flex h-full w-full bg-[#090b14] border border-white/10 rounded-2xl overflow-hidden shadow-2xl text-slate-100 ${className}`}>
      {/* Optional Left File Explorer Sidebar */}
      {!hideSidebar && (
        <div className="w-48 sm:w-56 bg-[#070910] border-r border-white/10 flex flex-col shrink-0">
          <div className="p-2.5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-300">
              <FileCode className="h-3.5 w-3.5 text-amber-400" />
              <span>Fichiers ({files.length})</span>
            </div>
            {!readOnly && (
              <button
                onClick={() => setIsAddingFile(!isAddingFile)}
                className="p-1 rounded-md bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                title="Nouveau fichier"
              >
                <FilePlus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Quick Create Input */}
          {isAddingFile && (
            <form onSubmit={handleCreateFile} className="p-2 border-b border-amber-500/30 bg-amber-500/10 flex items-center gap-1">
              <input
                type="text"
                autoFocus
                placeholder="nom.extension"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                className="w-full bg-black/60 border border-white/20 rounded px-1.5 py-0.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              />
              <button type="submit" className="px-1.5 py-0.5 bg-amber-500 text-black text-xs font-bold rounded">
                +
              </button>
              <button type="button" onClick={() => setIsAddingFile(false)} className="p-0.5 text-zinc-400 hover:text-white">
                <X className="h-3 w-3" />
              </button>
            </form>
          )}

          {/* File Items */}
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {files.map((f) => {
              const isSelected = f.path === activePath;
              return (
                <div
                  key={f.path}
                  onClick={() => selectFile(f.path)}
                  className={`group flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-mono cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40 font-bold'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate">
                    <span className="text-[10px] text-zinc-500 font-sans shrink-0">
                      {f.path.split('.').pop()?.toUpperCase() || 'FILE'}
                    </span>
                    <span className="truncate" title={f.path}>{f.path}</span>
                    {f.isModified && <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />}
                  </div>

                  {!readOnly && files.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteFile(f.path);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-500 hover:text-red-400 transition-opacity"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Code Editing Canvas */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#070912]">
        {/* Editor Tab & Action Toolbar */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-[#0d101d] shrink-0">
          {/* File Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto max-w-[65%] no-scrollbar">
            {files.map((f) => {
              const isSelected = f.path === activePath;
              return (
                <button
                  key={f.path}
                  onClick={() => selectFile(f.path)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#181d30] text-amber-300 border border-amber-500/40 shadow-sm font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
                  }`}
                >
                  <span>{f.path}</span>
                  {f.isModified && <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />}
                </button>
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5">
            {/* Live Save Status */}
            <div className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-zinc-400">
              {isSaved ? (
                <>
                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                  <span className="text-emerald-300">Synchronisé en direct</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                  <span className="text-amber-300">Édition manuelle...</span>
                </>
              )}
            </div>

            {/* Search Toggle */}
            <button
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              className={`p-1.5 rounded-lg border text-xs transition-colors ${
                isSearchOpen
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white hover:bg-white/10'
              }`}
              title="Rechercher dans le fichier"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            {/* Format (if JSON) */}
            {currentFile?.path.endsWith('.json') && (
              <button
                onClick={handleFormat}
                className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10 text-xs transition-colors"
                title="Formater le code"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              </button>
            )}

            {/* Copy Button */}
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
              title="Copier le code"
            >
              {isCopied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span className="text-emerald-300 font-bold text-[11px]">Copié !</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span className="text-[11px] hidden sm:inline">Copier</span>
                </>
              )}
            </button>

            {/* Download File */}
            <button
              onClick={handleDownload}
              className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
              title="Télécharger ce fichier"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Search Bar if open */}
        {isSearchOpen && (
          <div className="px-3 py-1.5 border-b border-amber-500/20 bg-amber-500/10 flex items-center justify-between">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <Search className="h-3.5 w-3.5 text-amber-400" />
              <input
                type="text"
                autoFocus
                placeholder="Rechercher une chaîne de caractères..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-black/40 border border-white/15 rounded px-2 py-0.5 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              {searchQuery && (
                <span>
                  {code.toLowerCase().split(searchQuery.toLowerCase()).length - 1} occurrence(s)
                </span>
              )}
              <button onClick={() => setIsSearchOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Editor Body: Line Numbers + Synchronized Syntax Highlighting Overlay */}
        <div className="flex-1 relative flex overflow-hidden font-mono text-xs">
          {/* Line Numbers Column */}
          <div
            ref={lineNumbersRef}
            className="w-11 sm:w-14 bg-[#07080e] border-r border-white/5 select-none py-3 text-right pr-2 sm:pr-3 text-zinc-600 overflow-hidden leading-relaxed shrink-0 font-mono text-[11px]"
          >
            {lines.map((num) => (
              <div
                key={num}
                className={cursorPos.line === num ? 'text-amber-400 font-bold' : ''}
              >
                {num}
              </div>
            ))}
          </div>

          {/* Syntax Highlighted & Editable Area */}
          <div className="flex-1 relative overflow-hidden h-full">
            {/* Background: Preformatted Syntax Highlighted Code */}
            <pre
              ref={preRef}
              aria-hidden="true"
              className="absolute inset-0 m-0 p-3 overflow-hidden pointer-events-none font-mono text-xs leading-relaxed text-zinc-300 bg-transparent whitespace-pre break-normal"
              dangerouslySetInnerHTML={{ __html: highlightedCode + '\n' }}
            />

            {/* Foreground: Fully Interactive Transparent Textarea with Live Sync */}
            <textarea
              ref={textareaRef}
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              onScroll={handleScroll}
              onKeyDown={handleKeyDown}
              onClick={updateCursorPosition}
              onKeyUp={updateCursorPosition}
              readOnly={readOnly}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="absolute inset-0 m-0 p-3 w-full h-full font-mono text-xs leading-relaxed bg-transparent text-transparent caret-amber-400 resize-none border-none outline-none overflow-auto whitespace-pre selection:bg-amber-500/30 selection:text-white"
              style={{
                tabSize: 2,
                fontFamily: 'Consolas, Monaco, "Ubuntu Mono", monospace',
              }}
            />
          </div>
        </div>

        {/* Editor Bottom Status Bar */}
        <div className="flex items-center justify-between px-3 py-1 bg-[#090b14] border-t border-white/10 text-[10px] text-zinc-500 shrink-0 font-mono">
          <div className="flex items-center gap-3">
            <span>
              Ln {cursorPos.line}, Col {cursorPos.col}
            </span>
            <span>{lines.length} lignes</span>
            <span>{currentFile?.size ? `${(currentFile.size / 1024).toFixed(1)} Ko` : ''}</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-amber-400/90 font-semibold">{prismLanguage.toUpperCase()}</span>
            <span>UTF-8</span>
            <span className="text-emerald-400">● Live Preview Sync</span>
          </div>
        </div>
      </div>
    </div>
  );
};
