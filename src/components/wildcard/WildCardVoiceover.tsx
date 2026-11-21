import React, { useEffect, useState } from 'react';
import { NexusSpeechSynthesizer } from '../../lib/nexusSpeechSynthesis';
import { buildVoiceoverScript } from '../../lib/wildcard/analytics';
import type { WildCardProfile } from '../../lib/wildcard/types';

interface Props {
  profile: WildCardProfile;
  geminiKey?: string;
}

const PHASES: Array<{ key: 'phase1_faceBio' | 'phase2_skillsProfile' | 'phase3_achievements' | 'phase4_controversies'; label: string }> = [
  { key: 'phase1_faceBio', label: '1. Visage et biographie' },
  { key: 'phase2_skillsProfile', label: '2. Compétences et profil' },
  { key: 'phase3_achievements', label: '3. Réalisations' },
  { key: 'phase4_controversies', label: '4. Controverses' },
];

export const WildCardVoiceover: React.FC<Props> = ({ profile, geminiKey }) => {
  const script = profile.voiceover?.text ? profile.voiceover : buildVoiceoverScript(profile);
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => () => { NexusSpeechSynthesizer.getInstance().stop(); }, []);

  const toggle = async () => {
    const synth = NexusSpeechSynthesizer.getInstance({
      onEnd: () => setPlaying(false),
    }, geminiKey ? { apiKey: geminiKey } : undefined);
    if (synth.getIsSpeaking()) {
      synth.stop();
      setPlaying(false);
      setMessage('Lecture arrêtée.');
      return;
    }
    setPlaying(true);
    setMessage('Lecture du script en français…');
    const ok = await synth.speak(script.text, { lang: 'fr-FR', apiKey: geminiKey, rate: 1 });
    if (!ok) {
      setPlaying(false);
      setMessage('Lecture vocale indisponible sur cet appareil.');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(script.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage('Copie impossible.');
    }
  };

  return (
    <div data-testid="wildcard-voiceover" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-zinc-300">{script.totalWords} mots · {script.estimatedSeconds} s environ</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="min-h-11 rounded-xl bg-cyan-400 px-4 text-sm font-semibold text-black" onClick={() => void toggle()}>
            {playing ? 'Arrêter' : 'Écouter'}
          </button>
          <button type="button" className="min-h-11 rounded-xl border border-white/15 px-4 text-sm" onClick={() => void copy()}>
            {copied ? 'Copié' : 'Copier'}
          </button>
        </div>
      </div>
      {message && <p className="text-xs text-zinc-400">{message}</p>}
      <ol className="space-y-2">
        {PHASES.map((p) => (
          <li key={p.key} className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="text-[10px] uppercase tracking-wider text-cyan-300">{p.label}</div>
            <p className="mt-1 text-sm leading-relaxed text-zinc-100">{script[p.key]}</p>
          </li>
        ))}
      </ol>
      <p className="text-xs italic text-zinc-500">{script.text}</p>
    </div>
  );
};

export default WildCardVoiceover;
