import React from 'react';
import { Check } from 'lucide-react';
import { FREE_BADGE, PAID_BADGE } from './webStudioUi';

export interface UsedModel {
  label: string;
  free: boolean;
  /** Vrai quand aucun modèle n'a servi (clonage déterministe). */
  noModel?: boolean;
}

/** Pastille unique : montre le modèle RÉEL utilisé et s'il est gratuit. */
export const WebModelBadge: React.FC<{ used: UsedModel | null }> = ({ used }) => {
  if (!used) {
    return (
      <span className={FREE_BADGE} title="Le routeur choisit un modèle gratuit en premier.">
        <Check className="h-3 w-3" /> Gratuit d'abord
      </span>
    );
  }
  return (
    <span className={used.free ? FREE_BADGE : PAID_BADGE} title="Modèle réellement utilisé pour la dernière action">
      {used.free && <Check className="h-3 w-3" />}
      {used.noModel ? used.label : `${used.free ? 'Gratuit' : 'Payant'} · ${used.label}`}
    </span>
  );
};
