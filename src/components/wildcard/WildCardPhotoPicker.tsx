import React, { useCallback, useRef, useState } from 'react';
import { preparePhoto, type PreparedPhoto } from '../../lib/wildcard/photo';

interface Props {
  photo: PreparedPhoto | null;
  previewUrl?: string | null;
  onPhoto: (photo: PreparedPhoto | null) => void;
  disabled?: boolean;
  compact?: boolean;
}

export const WildCardPhotoPicker: React.FC<Props> = ({ photo, previewUrl, onPhoto, disabled, compact }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const shown = photo?.dataUrl || previewUrl || null;

  const ingest = useCallback(async (file: File | undefined) => {
    if (!file || disabled) return;
    setBusy(true);
    setError(null);
    try {
      onPhoto(await preparePhoto(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image illisible.');
    } finally {
      setBusy(false);
    }
  }, [disabled, onPhoto]);

  return (
    <div
      className={`rounded-2xl border p-3 ${dragging ? 'border-cyan-400 bg-cyan-400/10' : 'border-white/10 bg-white/5'}`}
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void ingest(e.dataTransfer.files?.[0]);
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="sr-only"
        data-testid="wildcard-photo-input"
        disabled={disabled || busy}
        onChange={(e) => { void ingest(e.target.files?.[0]); e.target.value = ''; }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        data-testid="wildcard-photo-camera"
        disabled={disabled || busy}
        onChange={(e) => { void ingest(e.target.files?.[0]); e.target.value = ''; }}
      />
      <div className={`flex gap-3 ${compact ? 'items-center' : 'flex-col sm:flex-row sm:items-center'}`}>
        <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-black/40">
          {shown ? (
            <img src={shown} alt="Aperçu de la photo choisie pour la carte" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-[10px] uppercase tracking-wider text-zinc-500">Aucune photo</div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-sm text-zinc-200">Photo pour le visuel de la carte</p>
          <p className="text-xs text-zinc-500">La photo sert uniquement au visuel. Le nom vient de toi, pas de la reconnaissance faciale. Les photos de personnalités publiques sont acceptées.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} onClick={() => fileRef.current?.click()} className="min-h-11 rounded-xl bg-cyan-400 px-3 text-sm font-semibold text-black disabled:opacity-60">
              {busy ? 'Préparation…' : 'Choisir une photo'}
            </button>
            <button type="button" disabled={disabled || busy} onClick={() => cameraRef.current?.click()} className="min-h-11 rounded-xl border border-white/15 px-3 text-sm disabled:opacity-60">
              Prendre une photo
            </button>
            {shown && (
              <button type="button" disabled={disabled || busy} onClick={() => { setError(null); onPhoto(null); }} className="min-h-11 rounded-xl border border-red-400/30 px-3 text-sm text-red-200 disabled:opacity-60">
                Retirer
              </button>
            )}
          </div>
        </div>
      </div>
      {error && <p className="mt-2 text-xs text-red-200">{error}</p>}
    </div>
  );
};

export default WildCardPhotoPicker;
