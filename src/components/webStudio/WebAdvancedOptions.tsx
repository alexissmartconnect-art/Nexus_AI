import React from 'react';
import { WEB_MODEL_OPTIONS } from '../../lib/webStudioFree';
import type { SpecializedAgentRole } from './webStudioTypes';
import { INPUT } from './webStudioUi';

export type RoleMode = 'moa_full' | SpecializedAgentRole;

export const ROLE_OPTIONS: { value: RoleMode; label: string }[] = [
  { value: 'moa_full', label: 'Équipe complète (recommandé)' },
  { value: 'ui_designer', label: 'Design et mise en page' },
  { value: 'frontend_dev', label: 'Interactions et JavaScript' },
  { value: 'backend_security', label: 'Sécurité et serveur' },
  { value: 'qa_auditor', label: 'Qualité et référencement (SEO)' },
];

interface Props {
  model: string;
  onModelChange: (v: string) => void;
  role: RoleMode;
  onRoleChange: (v: RoleMode) => void;
  idPrefix: string;
}

/** Les deux seuls réglages techniques, toujours repliés par défaut. */
export const WebAdvancedOptions: React.FC<Props> = ({ model, onModelChange, role, onRoleChange, idPrefix }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <div>
      <label htmlFor={`${idPrefix}-model`} className="mb-1 block text-xs font-semibold text-zinc-300">Modèle IA</label>
      <select id={`${idPrefix}-model`} value={model} onChange={(e) => onModelChange(e.target.value)} className={INPUT}>
        {WEB_MODEL_OPTIONS.map((o) => (
          <option key={o.value} value={o.value} className="bg-[#121422]">{o.label}</option>
        ))}
      </select>
    </div>
    <div>
      <label htmlFor={`${idPrefix}-role`} className="mb-1 block text-xs font-semibold text-zinc-300">Façon de travailler (modifications)</label>
      <select id={`${idPrefix}-role`} value={role} onChange={(e) => onRoleChange(e.target.value as RoleMode)} className={INPUT}>
        {ROLE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value} className="bg-[#121422]">{o.label}</option>
        ))}
      </select>
    </div>
  </div>
);
