import React, { useState } from 'react';
import { stashVideoStudioPrefill } from '../../lib/videoRemake';
import { videoPromptFromProfile } from '../../lib/wildcard/analytics';
import { downloadDataUrl, generatePresentationKeyframe, KEYFRAME_SIZE } from '../../lib/wildcard/infographic';
import type { WildCardProfile } from '../../lib/wildcard/types';

interface Props {
  profile: WildCardProfile;
  onOpenStudio?: (tab: string) => void;
}

export const WildCardVideoTab: React.FC<Props> = ({ profile, onOpenStudio }) => {
  const [format, setFormat] = useState<'9:16' | '16:9'>('9:16');
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const make = async (kind: 'preview' | 'download' | 'studio') => {
    setBusy(kind);
    setError(null);
    try {
      const dataUrl = preview && kind !== 'preview' ? preview : await generatePresentationKeyframe(profile, format);
      setPreview(dataUrl);
      if (kind === 'download') {
        downloadDataUrl(dataUrl, `wildcard-keyframe-${format.replace(':', 'x')}.png`);
      }
      if (kind === 'studio') {
        stashVideoStudioPrefill(videoPromptFromProfile(profile, format), {
          imageDataUrl: dataUrl,
          aspectRatio: format,
          mode: 'keyframe',
        });
        onOpenStudio?.('creative_studio');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Préparation de la keyframe impossible.');
    } finally {
      setBusy(null);
    }
  };

  const size = KEYFRAME_SIZE[format];

  return (
    <div data-testid="wildcard-video-tab" className="flex flex-col gap-4">
      <p className="text-sm text-zinc-300">
        Une image de présentation {format} sert de point de départ au Studio vidéo. Les modèles gratuits sont proposés d’abord ; un coût est annoncé et ton accord est demandé avant tout appel payant. Aucune vidéo n’est stockée dans le dossier cloud.
      </p>
      <div className="flex flex-wrap gap-2">
        {(['9:16', '16:9'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => { setFormat(f); setPreview(null); }}
            className={`min-h-11 rounded-xl border px-3 text-sm ${format === f ? 'border-cyan-400 bg-cyan-400/15 text-cyan-100' : 'border-white/10 bg-white/5'}`}
          >
            {f === '9:16' ? '9:16 (story, Reels)' : '16:9 (paysage)'}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!!busy} className="min-h-11 rounded-xl border border-white/15 px-3 text-sm disabled:opacity-60" onClick={() => void make('preview')}>
          {busy === 'preview' ? 'Préparation…' : 'Prévisualiser la keyframe'}
        </button>
        <button type="button" disabled={!!busy} className="min-h-11 rounded-xl border border-white/15 px-3 text-sm disabled:opacity-60" onClick={() => void make('download')}>
          {busy === 'download' ? 'Export…' : 'Télécharger le PNG'}
        </button>
        <button type="button" disabled={!!busy || !onOpenStudio} className="min-h-11 rounded-xl bg-violet-400 px-3 text-sm font-semibold text-black disabled:opacity-60" onClick={() => void make('studio')}>
          {busy === 'studio' ? 'Envoi…' : 'Envoyer au Studio vidéo'}
        </button>
      </div>
      {error && <p className="text-sm text-red-200">{error}</p>}
      {preview && (
        <img
          src={preview}
          alt={`Keyframe de présentation ${format}`}
          className="max-h-[520px] w-auto max-w-full rounded-xl border border-white/10"
          width={size.width}
          height={size.height}
        />
      )}
    </div>
  );
};

export default WildCardVideoTab;
