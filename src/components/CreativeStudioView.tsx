import React, { useState } from 'react';
import { Palette, FileText, Image as ImageIcon, Film, ChevronDown, ChevronUp } from 'lucide-react';
import { ImageStudioView } from './ImageStudioView';
import { DocumentStudioView } from './DocumentStudioView';
import { hasVideoStudioPrefill } from '../lib/videoRemake';
import { AgnesVideoStudioView } from './videoStudio/AgnesVideoStudioView';
import { AgnesCapacitiesView } from './studio/AgnesCapacitiesView';
import { OmniProductionFactoryView } from './studio/OmniProductionFactoryView';
import { AssetFactoryView } from './studio/AssetFactoryView';
import { ToonViralView } from './videoStudio/ToonViralView';
import { NovaMotionVideoAgentView } from './videoStudio/NovaMotionVideoAgentView';
import { ApiKeyRecord } from '../types';
import { useLaptekTheme } from '../context/LaptekThemeContext';
import {
  DEFAULT_STUDIO_TAB,
  STUDIO_MAIN_CHOICES,
  STUDIO_MORE_CHOICES,
  isMoreTab,
  type StudioChoice,
  type StudioTab,
} from '../lib/studioFree';
import { VIDEO_TOOL_FLAGS, visibleStudioMoreChoices } from '../lib/featureFlags';

interface CreativeStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  onSaveApiKey?: (record: ApiKeyRecord) => void;
  onSendToNotes?: (title: string, content: string) => void;
  initialTab?: StudioTab;
}

const MAIN_ICONS: Record<string, React.ReactNode> = {
  image: <ImageIcon className="w-4 h-4" />,
  document: <FileText className="w-4 h-4" />,
  video: <Film className="w-4 h-4" />,
};

export const CreativeStudioView: React.FC<CreativeStudioViewProps> = ({
  apiKeys,
  onSaveApiKey,
  onSendToNotes,
  initialTab = DEFAULT_STUDIO_TAB,
}) => {
  const { isDark } = useLaptekTheme();
  // Un prompt « Recréer cette vidéo » en attente ouvre directement l'onglet vidéo.
  const [activeTab, setActiveTab] = useState<StudioTab>(() => (hasVideoStudioPrefill() ? ('video' as StudioTab) : initialTab));
  const [showMore, setShowMore] = useState(isMoreTab(initialTab));
  const [factorySubMode, setFactorySubMode] = useState<'single_asset' | 'omni_pack'>('single_asset');

  React.useEffect(() => {
    if (initialTab && !hasVideoStudioPrefill()) {
      setActiveTab(initialTab);
      if (isMoreTab(initialTab)) setShowMore(true);
    }
  }, [initialTab]);

  const goTo = (tab: string) => {
    const next = tab as StudioTab;
    setActiveTab(next);
    if (isMoreTab(next)) setShowMore(true);
  };

  const tabClass = (id: StudioTab) =>
    `flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer border ${
      activeTab === id
        ? 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40 shadow-md'
        : isDark
        ? 'text-zinc-300 hover:text-white hover:bg-white/5 border-transparent'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-transparent'
    }`;

  const renderChoice = (c: StudioChoice) => (
    <button
      key={c.id}
      type="button"
      onClick={() => setActiveTab(c.id)}
      className={tabClass(c.id)}
      title={c.hint}
      aria-pressed={activeTab === c.id}
      data-testid={`studio-tab-${c.id}`}
    >
      {MAIN_ICONS[c.id]}
      <span>{c.label}</span>
      {c.free && (
        <span className="hidden sm:inline text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          Gratuit
        </span>
      )}
    </button>
  );

  const moreChoices = visibleStudioMoreChoices(STUDIO_MORE_CHOICES);
  const activeChoice = [...STUDIO_MAIN_CHOICES, ...moreChoices].find((c) => c.id === activeTab);

  return (
    <div className="w-full min-h-0 animate-in fade-in">
      <div className="mx-auto max-w-7xl w-full px-4 sm:px-6 pt-4 sm:pt-6 pb-2 space-y-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-fuchsia-600 via-violet-600 to-cyan-500 shadow-xl shadow-fuchsia-500/20 shrink-0">
            <Palette className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className={`text-xl sm:text-2xl font-bold font-['Plus_Jakarta_Sans'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Studio créatif
            </h1>
            <p className={`text-xs sm:text-sm ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
              Images, documents et vidéos. Les services gratuits sont essayés en premier.
            </p>
          </div>
        </div>

        <div
          className={`flex items-center flex-wrap rounded-xl border p-1 gap-1 ${
            isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white'
          }`}
          role="tablist"
          aria-label="Que voulez-vous créer ?"
        >
          {STUDIO_MAIN_CHOICES.map(renderChoice)}
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className={`flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer border border-transparent ${
              isDark ? 'text-zinc-400 hover:text-white hover:bg-white/5' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            } ${isMoreTab(activeTab) ? 'text-fuchsia-300' : ''}`}
            aria-expanded={showMore}
            data-testid="studio-more-toggle"
          >
            <span>Plus d’outils</span>
            {showMore ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {showMore && (
          <div className="flex items-center flex-wrap gap-1" data-testid="studio-more-list">
            {moreChoices.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveTab(c.id)}
                className={`${tabClass(c.id)} text-xs`}
                title={c.hint}
                aria-pressed={activeTab === c.id}
                data-testid={`studio-tab-${c.id}`}
              >
                <span>{c.label}</span>
              </button>
            ))}
          </div>
        )}

        {activeChoice && (
          <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>{activeChoice.hint}</p>
        )}
      </div>

      <div className="w-full">
        {activeTab === 'factory' && (
          <div className="w-full space-y-4">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-end">
              <div
                className={`inline-flex items-center gap-1 p-1 rounded-xl border text-xs font-semibold ${
                  isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setFactorySubMode('single_asset')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    factorySubMode === 'single_asset' ? 'bg-violet-600 text-white font-bold' : isDark ? 'text-zinc-400 hover:text-white' : 'text-slate-600'
                  }`}
                >
                  Un seul contenu
                </button>
                <button
                  type="button"
                  onClick={() => setFactorySubMode('omni_pack')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    factorySubMode === 'omni_pack' ? 'bg-fuchsia-600 text-white font-bold' : isDark ? 'text-zinc-400 hover:text-white' : 'text-slate-600'
                  }`}
                >
                  Pack complet
                </button>
              </div>
            </div>

            {factorySubMode === 'single_asset' ? (
              <AssetFactoryView apiKeys={apiKeys} onNavigateToTab={goTo} onSendToNotes={onSendToNotes} />
            ) : (
              <OmniProductionFactoryView apiKeys={apiKeys} onNavigateToTab={goTo} onSendToNotes={onSendToNotes} />
            )}
          </div>
        )}
        {activeTab === 'image' && <ImageStudioView apiKeys={apiKeys} onSaveApiKey={onSaveApiKey} />}
        {activeTab === 'video' && <AgnesVideoStudioView apiKeys={apiKeys} onSaveApiKey={onSaveApiKey} />}
        {activeTab === 'toon' && VIDEO_TOOL_FLAGS.toonViral && <ToonViralView apiKeys={apiKeys} />}
        {activeTab === 'nova' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-2">
            <NovaMotionVideoAgentView apiKeys={apiKeys} onSendToNotes={onSendToNotes} />
          </div>
        )}
        {activeTab === 'document' && <DocumentStudioView apiKeys={apiKeys} onSendToNotes={onSendToNotes} />}
        {activeTab === 'capacities' && <AgnesCapacitiesView />}
      </div>
    </div>
  );
};
