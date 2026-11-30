import React, { useState } from 'react';
import type { ApiKeyRecord, PromptItem } from '../../types';
import { visibleVideoTabs, type VideoToolTab } from '../../lib/featureFlags';
import { peekVideoChainOpenTab } from '../../lib/videoChainPrefill';
import { stashVideoStudioPrefill } from '../../lib/videoRemake';
import { VideoPromptGeneratorWidget } from './VideoPromptGeneratorWidget';
import { BuzzSketchPanel } from './BuzzSketchPanel';
import { H3StoryPrefillPanel } from './H3StoryPrefillPanel';
import { LtxTikTokPromptWidget } from './LtxTikTokPromptWidget';

export const VIDEO_TAB_LABELS: Record<VideoToolTab, { label: string; help: string }> = {
  simple: { label: 'Simple : idée → prompt', help: 'Une idée, un modèle (LTX-2.5, H3, Kling, Krea) : le prompt prêt à copier au format officiel.' },
  sketch: { label: '🎰 Roue à buzz · Sketch 9:16', help: 'Casting verrouillé, situation tirée au sort, scénario en plans de 5 s et un prompt natif par plan (LTX-2.5 / MiniMax H3).' },
  h3: { label: 'Histoire → prompt Maestro + Hailuo H3', help: 'Une histoire, tes noms et tes images de référence. Découpe en fenêtres, puis un prompt « Pour Maestro » et un prompt « Pour Hailuo », prêts à copier, enregistrer ou envoyer au studio.' },
  ltx: { label: 'LTX TikTok 15 s (WanGP)', help: 'Image → histoire → prompts pour WanGP.' },
};

function initialTab(): VideoToolTab {
  try {
    return peekVideoChainOpenTab() === 'h3' ? 'h3' : 'simple';
  } catch {
    return 'simple';
  }
}

/** Point d'entrée unique des générateurs vidéo (mode simple par défaut, ou Maestro si un préremplissage arrive). */
export function UnifiedVideoGenerator(props: {
  apiKeys?: ApiKeyRecord[];
  userKey?: string | null;
  onSendToOrchestrator?: (t: string, m?: string) => void;
  onSavePrompt?: (p: PromptItem) => void;
  onNavigateTab?: (tab: string) => void;
}) {
  const tabs = visibleVideoTabs();
  const [tab, setTab] = useState<VideoToolTab>(initialTab);
  const sendToStudio = (prompt: string) => {
    stashVideoStudioPrefill(prompt);
    props.onNavigateTab?.('creative_studio');
  };
  return (
    <div data-testid="unified-video-generator" className="space-y-3">
      <div role="tablist" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} title={VIDEO_TAB_LABELS[t].help} onClick={() => setTab(t)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${tab === t ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40' : 'bg-white/5 text-zinc-300 border border-white/10 hover:bg-white/10'}`}>
            {VIDEO_TAB_LABELS[t].label}
          </button>
        ))}
      </div>
      <p className="text-xs text-zinc-400">{VIDEO_TAB_LABELS[tab].help}</p>
      {tab === 'simple' && <VideoPromptGeneratorWidget apiKeys={props.apiKeys} userKey={props.userKey} onSendToOrchestrator={props.onSendToOrchestrator} onSavePrompt={props.onSavePrompt} onOpenVideoStudio={props.onNavigateTab ? (p, meta) => { stashVideoStudioPrefill(p, meta); props.onNavigateTab?.('creative_studio'); } : undefined} />}
      {tab === 'sketch' && <BuzzSketchPanel apiKeys={props.apiKeys} userKey={props.userKey} onSendToOrchestrator={props.onSendToOrchestrator} onSavePrompt={props.onSavePrompt} />}
      {tab === 'h3' && (
        <div className="rounded-2xl border border-violet-500/30 bg-[#0f111d] p-4">
          <H3StoryPrefillPanel
            apiKeys={props.apiKeys}
            onSavePrompt={props.onSavePrompt}
            onSendToVideoStudio={sendToStudio}
          />
        </div>
      )}
      {tab === 'ltx' && <LtxTikTokPromptWidget apiKeys={props.apiKeys ?? []} />}
    </div>
  );
}
