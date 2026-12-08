import React, { useMemo } from 'react';
import { MASTER_MODELS_CATALOG } from '../../lib/pricing';
import { LIMITS, SECRET_MASK, describeTarget, maskSecrets, extractVariables, skillTargetOptions, targetOptionId, type SkillSourceKind, type SkillTarget } from '../../lib/skillBoxCore';

export interface SkillFormState {
  name: string;
  description: string;
  instruction: string;
  target: SkillTarget;
  modelId: string;
  settings: string;
  source: SkillSourceKind;
}

interface Props {
  value: SkillFormState;
  onChange: (next: SkillFormState) => void;
}

const FIELD = 'w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-400/50';
const LABEL = 'mb-1 block text-xs font-semibold text-zinc-300';

/** Fiche d'un skill : même formulaire pour « Ajouter comme skill », la création manuelle et la modification. */
export const SkillForm: React.FC<Props> = ({ value, onChange }) => {
  const set = <K extends keyof SkillFormState>(k: K, v: SkillFormState[K]) => onChange({ ...value, [k]: v });
  const targets = useMemo(() => skillTargetOptions(), []);
  const variables = extractVariables(value.instruction);
  const all = `${value.name}\n${value.description}\n${value.instruction}\n${value.settings}`;
  const maskedCount = maskSecrets(all).count + all.split(SECRET_MASK).length - 1;
  const models = useMemo(() => {
    const free = MASTER_MODELS_CATALOG.filter((m) => m.cost === 'free');
    const paid = MASTER_MODELS_CATALOG.filter((m) => m.cost !== 'free');
    return { free, paid };
  }, []);
  const knownModel = !value.modelId || MASTER_MODELS_CATALOG.some((m) => m.id === value.modelId);

  return (
    <div className="space-y-3" data-testid="skill-form">
      <div>
        <label className={LABEL} htmlFor="skill-name">Nom</label>
        <input id="skill-name" className={FIELD} value={value.name} maxLength={LIMITS.name} placeholder="Ex. Post LinkedIn pro" onChange={(e) => set('name', e.target.value)} />
        <p className="mt-1 text-[11px] text-zinc-500">Dans le chat : « utilise mon skill {value.name || '…'} »</p>
      </div>
      <div>
        <label className={LABEL} htmlFor="skill-desc">Description courte</label>
        <input id="skill-desc" className={FIELD} value={value.description} maxLength={LIMITS.description} placeholder="À quoi sert ce skill ?" onChange={(e) => set('description', e.target.value)} />
      </div>
      <div>
        <label className={LABEL} htmlFor="skill-instruction">Consigne réutilisable</label>
        <textarea id="skill-instruction" className={`${FIELD} min-h-[120px] resize-y`} value={value.instruction} maxLength={LIMITS.instruction} placeholder="Écris la consigne. Mets {sujet} à la place de ce qui change." onChange={(e) => set('instruction', e.target.value)} />
        <p className="mt-1 text-[11px] text-zinc-500" data-testid="skill-variables">
          {variables.length ? <>Variables : {variables.map((v) => `{${v}}`).join(' ')} — tu les rempliras à chaque utilisation.</> : 'Astuce : écris {sujet} pour une partie qui change à chaque fois.'}
        </p>
        {maskedCount > 0 && (
          <p className="mt-1 text-[11px] font-semibold text-amber-300" role="status" data-testid="skill-masked">
            🔒 Clé ou mot de passe repéré ({maskedCount}) : il est masqué à l’enregistrement, un skill ne garde jamais de secret.
          </p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={LABEL} htmlFor="skill-target">S’ouvre dans</label>
          <select id="skill-target" className={FIELD} value={targetOptionId(value.target)} onChange={(e) => { const t = targets.find((o) => o.id === e.target.value); if (t) set('target', t.target); }}>
            {targets.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor="skill-model">Modèle (chat)</label>
          <select id="skill-model" className={FIELD} value={value.modelId} onChange={(e) => set('modelId', e.target.value)} disabled={value.target.type !== 'chat'}>
            <option value="">Automatique (gratuit d’abord)</option>
            {!knownModel && <option value={value.modelId}>{value.modelId}</option>}
            <optgroup label="Gratuits">{models.free.map((m) => <option key={m.id} value={m.id}>{m.label || m.name || m.id}</option>)}</optgroup>
            <optgroup label="Payants (coût confirmé avant usage)">{models.paid.map((m) => <option key={m.id} value={m.id}>{m.label || m.name || m.id}</option>)}</optgroup>
          </select>
        </div>
      </div>
      <div>
        <label className={LABEL} htmlFor="skill-settings">Réglages utiles (facultatif)</label>
        <input id="skill-settings" className={FIELD} value={value.settings} maxLength={LIMITS.settings} placeholder="Ex. format 16:9, ton direct, 30 secondes" onChange={(e) => set('settings', e.target.value)} />
      </div>
      <p className="text-[11px] text-zinc-500">Cible : {describeTarget(value.target)}. {value.target.type === 'chat' ? 'La consigne part dans le chat.' : value.target.type === 'web_studio' ? 'L’Usine Web s’ouvre avec la consigne pré-remplie, rien n’est généré sans ton clic.' : 'L’outil s’ouvre et la consigne est copiée pour la coller. Son devis « ≈ » reste confirmé avant tout coût.'}</p>
    </div>
  );
};

export const emptyFormState = (): SkillFormState => ({
  name: '', description: '', instruction: '', target: { type: 'chat' }, modelId: '', settings: '', source: 'manual',
});
