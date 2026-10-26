import React, { useState } from 'react';
import { ChevronDown, Download, Check, Loader2 } from 'lucide-react';
import type { ExportFormatId, WebProjectFile } from './webStudioTypes';
import { createExportZipBlob } from './webStudioExportEngine';
import { MAIN_EXPORTS, OTHER_EXPORTS, exportErrorMessage } from './webExportChoices';
import { BTN_PRIMARY } from './webStudioUi';

interface Props {
  files: WebProjectFile[];
  projectName?: string;
}

export const WebExportPanel: React.FC<Props> = ({ files, projectName = 'mon-site' }) => {
  const [format, setFormat] = useState<ExportFormatId>('zip_production');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setBusy(true);
    setDone(false);
    setError('');
    try {
      const { blob, filename } = await createExportZipBlob({ files, format, projectName });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setDone(true);
      setTimeout(() => setDone(false), 3500);
    } catch (err) {
      setError(exportErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const row = (c: { id: ExportFormatId; label: string; hint: string }) => (
    <label
      key={c.id}
      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition ${
        format === c.id ? 'border-violet-500/60 bg-violet-500/10' : 'border-white/10 bg-black/20 hover:border-white/25'
      }`}
    >
      <input type="radio" name="export-format" checked={format === c.id} onChange={() => setFormat(c.id)} className="mt-1 accent-violet-500" />
      <span>
        <span className="block text-sm font-semibold text-white">{c.label}</span>
        <span className="block text-xs text-zinc-400">{c.hint}</span>
      </span>
    </label>
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-zinc-400">{files.length} fichier{files.length > 1 ? 's' : ''} dans ce site.</p>
      <div className="space-y-2">{MAIN_EXPORTS.map(row)}</div>
      <details className="group rounded-xl border border-white/10 bg-black/20 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-zinc-300">
          <span>Autres formats</span>
          <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
        </summary>
        <div className="mt-3 space-y-2">{OTHER_EXPORTS.map(row)}</div>
      </details>
      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}
      {done && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <Check className="h-4 w-4" /> Téléchargement lancé.
        </div>
      )}
      <button onClick={download} disabled={busy || files.length === 0} className={`${BTN_PRIMARY} w-full`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {busy ? 'Préparation…' : 'Télécharger'}
      </button>
    </div>
  );
};
