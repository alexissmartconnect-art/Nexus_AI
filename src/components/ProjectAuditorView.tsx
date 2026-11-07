import React from 'react';
import { ApiKeyRecord, ExpenseRecord } from '../types';
import { WebFactoryStudioView } from './webStudio/WebFactoryStudioView';

interface ProjectAuditorViewProps {
  apiKeys?: ApiKeyRecord[];
  userId?: string | null;
  onLogExpense?: ((amount: number, desc: string, model: string, tokens: number) => void) | ((expense: any) => void);
  initialMode?: 'chat_sandbox' | 'builder' | 'cloner' | 'auditor' | 'premium_generator';
  onSendToNotes?: (title: string, content: string) => void;
  onInjectToOrchestrator?: (text: string, modelId?: string) => void;
  initialSubTab?: string;
}

export const ProjectAuditorView: React.FC<ProjectAuditorViewProps> = ({
  apiKeys = [],
  userId,
  initialMode = 'chat_sandbox',
  initialSubTab,
}) => {
  const mode = (initialSubTab === 'chat_sandbox' || initialSubTab === 'premium_generator' ? initialSubTab : initialMode) as 'chat_sandbox' | 'builder' | 'cloner' | 'auditor' | 'premium_generator';
  return (
    <div className="flex w-full min-h-0 flex-1 flex-col overflow-hidden">
      <WebFactoryStudioView
        apiKeys={apiKeys}
        userId={userId}
        initialMode={mode}
      />
    </div>
  );
};
