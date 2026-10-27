import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { WebProjectFile, WebFactoryMode } from './webStudioTypes';
import { WebLiveSandboxChat } from './WebLiveSandboxChat';
import { WebBuilderTab } from './WebBuilderTab';
import { WebClonerTab } from './WebClonerTab';
import { WebAuditorTab } from './WebAuditorTab';
import { WebPremiumReactGeneratorTab } from './WebPremiumReactGeneratorTab';
import { DEFAULT_STARTER_FILES } from './webStarter';
import { BTN_SECONDARY } from './webStudioUi';

interface WebFactoryStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  initialMode?: WebFactoryMode;
}

const TOOL_TITLES: Partial<Record<WebFactoryMode, string>> = {
  builder: 'Assistant de création guidé',
  cloner: 'Copier un site',
  auditor: 'Analyseur de projet',
  premium_generator: 'Site React 19 avec modules',
};

/**
 * Écran unique : le studio (Créer / Modifier / Exporter).
 * Les anciens outils s'ouvrent depuis « Plus d'outils », avec un bouton retour.
 * Le studio reste monté pendant qu'un outil est ouvert : rien n'est perdu.
 */
export const WebFactoryStudioView: React.FC<WebFactoryStudioViewProps> = ({ apiKeys = [], initialMode = 'chat_sandbox' }) => {
  const [currentMode, setCurrentMode] = useState<WebFactoryMode>(initialMode === 'export' ? 'chat_sandbox' : initialMode);
  const [projectFiles, setProjectFiles] = useState<WebProjectFile[]>(DEFAULT_STARTER_FILES);
  const [projectName, setProjectName] = useState<string>('Mon site');

  const handleLoadProject = (newFiles: WebProjectFile[], name: string) => {
    setProjectFiles(newFiles);
    setProjectName(name);
    setCurrentMode('chat_sandbox');
  };

  const inStudio = currentMode === 'chat_sandbox';

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#080a14] text-white">
      {!inStudio && (
        <div className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-[#0d101c] px-4 py-2.5">
          <button onClick={() => setCurrentMode('chat_sandbox')} className={BTN_SECONDARY}>
            <ArrowLeft className="h-4 w-4" /> Retour à mon site
          </button>
          <span className="text-sm font-bold text-white">{TOOL_TITLES[currentMode] ?? 'Outil'}</span>
        </div>
      )}

      <div className={inStudio ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'hidden'}>
        <WebLiveSandboxChat
          files={projectFiles}
          onFilesChange={setProjectFiles}
          projectName={projectName}
          onProjectNameChange={setProjectName}
          apiKeys={apiKeys}
          onOpenBuilder={() => setCurrentMode('builder')}
          onOpenCloner={() => setCurrentMode('cloner')}
          onOpenAuditor={() => setCurrentMode('auditor')}
          onOpenPremiumGenerator={() => setCurrentMode('premium_generator')}
        />
      </div>

      {!inStudio && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {currentMode === 'builder' && <WebBuilderTab onProjectCreated={handleLoadProject} apiKeys={apiKeys} />}
          {currentMode === 'cloner' && <WebClonerTab onProjectCreated={handleLoadProject} apiKeys={apiKeys} />}
          {currentMode === 'auditor' && (
            <WebAuditorTab onOpenLiveStudioWithFiles={handleLoadProject} apiKeys={apiKeys} onOpenPremiumGenerator={() => setCurrentMode('premium_generator')} />
          )}
          {currentMode === 'premium_generator' && <WebPremiumReactGeneratorTab onOpenLiveStudioWithFiles={handleLoadProject} apiKeys={apiKeys} />}
        </div>
      )}
    </div>
  );
};
