import React, { useState } from 'react';
import { AppWindow, Globe } from 'lucide-react';
import { ApiKeyRecord, ExpenseRecord } from '../types';
import { WebFactoryStudioView } from './webStudio/WebFactoryStudioView';
import { getUserStorageKey } from '../lib/userStorageKeys';

interface ProjectAuditorViewProps {
  apiKeys?: ApiKeyRecord[];
  userId?: string | null;
  onLogExpense?: ((amount: number, desc: string, model: string, tokens: number) => void) | ((expense: any) => void);
  initialMode?: 'chat_sandbox' | 'builder' | 'cloner' | 'auditor' | 'premium_generator';
  onSendToNotes?: (title: string, content: string) => void;
  onInjectToOrchestrator?: (text: string, modelId?: string) => void;
  initialSubTab?: string;
}

type FactoryKind = 'site' | 'app';

/** Usine Web : deux points d'entrée distincts, « Nouveau site » et « Créer une appli », sur le même studio. */
export const ProjectAuditorView: React.FC<ProjectAuditorViewProps> = ({
  apiKeys = [],
  userId,
  initialMode = 'chat_sandbox',
  initialSubTab,
}) => {
  const mode = (initialSubTab === 'chat_sandbox' || initialSubTab === 'premium_generator' ? initialSubTab : initialMode) as 'chat_sandbox' | 'builder' | 'cloner' | 'auditor' | 'premium_generator';
  const kindKey = getUserStorageKey(userId, 'web_factory_kind');
  const [kind, setKind] = useState<FactoryKind>(() => {
    if (initialSubTab === 'app_builder') return 'app';
    try { return typeof localStorage !== 'undefined' && localStorage.getItem(kindKey) === 'app' ? 'app' : 'site'; } catch { return 'site'; }
  });
  const choose = (next: FactoryKind) => {
    setKind(next);
    try { localStorage.setItem(kindKey, next); } catch { /* stockage indisponible : choix non mémorisé */ }
  };
  const tab = (id: FactoryKind, label: string, Icon: typeof Globe) => (
    <button
      type="button"
      role="tab"
      aria-selected={kind === id}
      onClick={() => choose(id)}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${kind === id ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'}`}
    >
      <Icon className="h-3.5 w-3.5" /> {label}
    </button>
  );
  return (
    <div className="flex w-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-[#080a14] px-4 py-2">
        <div role="tablist" aria-label="Que veux-tu créer ?" className="inline-flex gap-0.5 rounded-xl border border-white/10 bg-white/5 p-0.5">
          {tab('site', 'Nouveau site', Globe)}
          {tab('app', 'Créer une appli', AppWindow)}
        </div>
        <span className="hidden text-[11px] text-zinc-500 sm:inline">{kind === 'app' ? 'Appli React + TypeScript : plan, code, aperçu en direct, corrections automatiques.' : 'Site vitrine, copie de site, import ZIP.'}</span>
      </div>
      {/* Un seul studio monté à la fois : chacun a sa propre sauvegarde par compte. */}
      <WebFactoryStudioView
        key={kind}
        apiKeys={apiKeys}
        userId={userId}
        initialMode={kind === 'app' ? 'chat_sandbox' : mode}
        kind={kind}
      />
    </div>
  );
};
