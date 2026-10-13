import React, { useState } from 'react';
import { Palette, FileText, Image as ImageIcon, Film, Cpu, Sparkles, Award, Factory, Boxes, Wand2 } from 'lucide-react';
import { ImageStudioView } from './ImageStudioView';
import { DocumentStudioView } from './DocumentStudioView';
import { AgnesVideoStudioView } from './videoStudio/AgnesVideoStudioView';
import { AgnesCapacitiesView } from './studio/AgnesCapacitiesView';
import { OmniProductionFactoryView } from './studio/OmniProductionFactoryView';
import { AssetFactoryView, AssetOutputType } from './studio/AssetFactoryView';
import { NovaMotionVideoAgentView } from './videoStudio/NovaMotionVideoAgentView';
import { ApiKeyRecord } from '../types';
import { useLaptekTheme } from '../context/LaptekThemeContext';

interface CreativeStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  onSaveApiKey?: (record: ApiKeyRecord) => void;
  onSendToNotes?: (title: string, content: string) => void;
  initialTab?: 'factory' | 'image' | 'video' | 'nova' | 'document' | 'capacities';
}

export const CreativeStudioView: React.FC<CreativeStudioViewProps> = ({
  apiKeys,
  onSaveApiKey,
  onSendToNotes,
  initialTab = 'factory',
}) => {
  const { isDark } = useLaptekTheme();
  const [activeTab, setActiveTab] = useState<'factory' | 'image' | 'video' | 'nova' | 'document' | 'capacities'>(initialTab);
  const [factorySubMode, setFactorySubMode] = useState<'single_asset' | 'omni_pack'>('single_asset');

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  return (
    <div className="w-full min-h-0 animate-in fade-in">
      {/* Universal Studio Header */}
      <div className="mx-auto max-w-7xl w-full px-4 sm:px-6 pt-4 sm:pt-6 pb-2">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-fuchsia-600 via-violet-600 to-cyan-500 shadow-xl shadow-fuchsia-500/20 shrink-0">
              <Palette className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1
                  className={`text-xl sm:text-2xl font-bold font-['Plus_Jakarta_Sans'] ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Studio Visuel &amp; Documents
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-fuchsia-500/20 to-violet-500/20 text-fuchsia-300 border border-fuchsia-500/30">
                  <Award className="h-3 w-3" /> Agnes AI Asset Factory
                </span>
              </div>
              <p className={`text-xs sm:text-sm ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
                Usine de production omni-modale : Documents 512k, Clips vidéo 2.5, Photos HD (ELO 1,184) et Illustrations sur mesure.
              </p>
            </div>
          </div>

          {/* 5-Tab Switcher */}
          <div
            className={`flex items-center flex-wrap rounded-xl border p-1 shadow-inner gap-1 ${
              isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white'
            }`}
          >
            <button
              onClick={() => setActiveTab('factory')}
              className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'factory'
                  ? 'bg-gradient-to-r from-fuchsia-500/25 to-cyan-500/25 text-white border border-fuchsia-500/40 shadow-md font-bold'
                  : isDark
                  ? 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <Factory className="w-4 h-4 text-fuchsia-400" />
              <span>Asset Factory</span>
            </button>

            <button
              onClick={() => setActiveTab('image')}
              className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'image'
                  ? 'bg-fuchsia-500/20 text-fuchsia-400 border border-fuchsia-500/30 shadow-md'
                  : isDark
                  ? 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              <span>Image &amp; Retouche</span>
            </button>

            <button
              onClick={() => setActiveTab('video')}
              className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'video'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 shadow-md'
                  : isDark
                  ? 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>Vidéo Motion 2.5</span>
            </button>

            <button
              onClick={() => setActiveTab('nova')}
              className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'nova'
                  ? 'bg-gradient-to-r from-violet-600/30 to-fuchsia-600/30 text-white border border-violet-500/50 shadow-md font-bold'
                  : isDark
                  ? 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <Sparkles className="w-4 h-4 text-fuchsia-400" />
              <span>🎬 Nova Python Motion</span>
            </button>

            <button
              onClick={() => setActiveTab('document')}
              className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'document'
                  ? 'bg-violet-500/20 text-violet-400 border border-violet-500/30 shadow-md'
                  : isDark
                  ? 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Docs &amp; Slides 512k</span>
            </button>

            <button
              onClick={() => setActiveTab('capacities')}
              className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'capacities'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-md'
                  : isDark
                  ? 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <Cpu className="w-4 h-4" />
              <span>Documentation &amp; APIs</span>
            </button>
          </div>
        </div>
      </div>

      {/* Render selected child */}
      <div className="w-full">
        {activeTab === 'factory' && (
          <div className="w-full space-y-4">
            {/* Factory Mode Switcher: Single Asset vs Omni-Pack */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-end">
              <div
                className={`inline-flex items-center gap-1 p-1 rounded-xl border text-xs font-semibold ${
                  isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setFactorySubMode('single_asset')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    factorySubMode === 'single_asset'
                      ? 'bg-violet-600 text-white shadow-sm font-bold'
                      : isDark
                      ? 'text-zinc-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>Asset Factory (Par Type d'Asset)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFactorySubMode('omni_pack')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    factorySubMode === 'omni_pack'
                      ? 'bg-fuchsia-600 text-white shadow-sm font-bold'
                      : isDark
                      ? 'text-zinc-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Pack Global 360° (Tout-en-Un)</span>
                </button>
              </div>
            </div>

            {factorySubMode === 'single_asset' ? (
              <AssetFactoryView
                apiKeys={apiKeys}
                onNavigateToTab={(tab) => setActiveTab(tab as any)}
                onSendToNotes={onSendToNotes}
              />
            ) : (
              <OmniProductionFactoryView
                apiKeys={apiKeys}
                onNavigateToTab={(tab) => setActiveTab(tab as any)}
                onSendToNotes={onSendToNotes}
              />
            )}
          </div>
        )}
        {activeTab === 'image' && (
          <ImageStudioView apiKeys={apiKeys} onSaveApiKey={onSaveApiKey} />
        )}
        {activeTab === 'video' && (
          <AgnesVideoStudioView apiKeys={apiKeys} onSaveApiKey={onSaveApiKey} />
        )}
        {activeTab === 'nova' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-2">
            <NovaMotionVideoAgentView apiKeys={apiKeys} onSendToNotes={onSendToNotes} />
          </div>
        )}
        {activeTab === 'document' && (
          <DocumentStudioView apiKeys={apiKeys} onSendToNotes={onSendToNotes} />
        )}
        {activeTab === 'capacities' && (
          <AgnesCapacitiesView />
        )}
      </div>
    </div>
  );
};

