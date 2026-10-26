import React, { useState } from 'react';
import {
  MoreHorizontal, History, ShieldCheck, ScanSearch, FileArchive, LayoutTemplate, Globe, Wand2, Atom, Crosshair,
} from 'lucide-react';
import { BTN_SECONDARY } from './webStudioUi';

export interface ToolAction {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
}

interface Props {
  actions: ToolAction[];
}

/** Menu unique « Plus d'outils » : tout ce qui n'est pas créer / modifier / exporter. */
export const WebToolsMenu: React.FC<Props> = ({ actions }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} className={BTN_SECONDARY}>
        <MoreHorizontal className="h-4 w-4" />
        Plus d'outils
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-11 z-50 w-80 rounded-xl border border-white/15 bg-[#12131e] p-1.5 shadow-2xl">
            {actions.map((a) => (
              <button
                key={a.id}
                role="menuitem"
                disabled={a.disabled}
                onClick={() => { setOpen(false); a.onSelect(); }}
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-white/5 disabled:opacity-40 cursor-pointer"
              >
                <span className="mt-0.5 text-violet-300">{a.icon}</span>
                <span>
                  <span className="block text-xs font-semibold text-white">{a.label}</span>
                  <span className="block text-[11px] text-zinc-400">{a.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export const TOOL_ICONS = {
  history: <History className="h-4 w-4" />,
  quickAudit: <ShieldCheck className="h-4 w-4" />,
  analyzer: <ScanSearch className="h-4 w-4" />,
  zip: <FileArchive className="h-4 w-4" />,
  templates: <LayoutTemplate className="h-4 w-4" />,
  cloner: <Globe className="h-4 w-4" />,
  builder: <Wand2 className="h-4 w-4" />,
  react: <Atom className="h-4 w-4" />,
  pick: <Crosshair className="h-4 w-4" />,
};
