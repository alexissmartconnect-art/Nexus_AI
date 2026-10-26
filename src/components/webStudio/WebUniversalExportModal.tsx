import React from 'react';
import { X } from 'lucide-react';
import type { WebProjectFile } from './webStudioTypes';
import { WebExportPanel } from './WebExportPanel';
import { BTN_ICON } from './webStudioUi';

interface WebUniversalExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  files: WebProjectFile[];
  projectName?: string;
}

export const WebUniversalExportModal: React.FC<WebUniversalExportModalProps> = ({ isOpen, onClose, files, projectName }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" role="dialog" aria-label="Exporter">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#0f111d] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Exporter mon site</h2>
          <button onClick={onClose} className={BTN_ICON} aria-label="Fermer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <WebExportPanel files={files} projectName={projectName} />
      </div>
    </div>
  );
};
