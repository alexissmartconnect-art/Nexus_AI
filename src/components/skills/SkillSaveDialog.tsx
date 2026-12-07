import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import type { ApiKeyRecord } from '../../types';
import { buildFallbackDraft, type SkillDraft, type SkillDraftInput } from '../../lib/skillBoxCore';
import { defaultRunText, generateSkillDraft, type RunText } from '../../lib/skillBoxAi';
import { saveSkill } from '../../lib/skillBoxStore';
import { requestRoute } from '../../lib/toolRouting';
import { SkillForm, type SkillFormState } from './SkillForm';

interface Props {
  source: SkillDraftInput;
  uid?: string | null;
  apiKeys: ApiKeyRecord[];
  onClose: () => void;
  /** Injectable pour les tests : par défaut, cascade gratuite d'abord. */
  runText?: RunText;
}

const toForm = (d: SkillDraft): SkillFormState => ({
  name: d.name, description: d.description, instruction: d.instruction, target: d.target, modelId: d.modelId ?? '', settings: d.settings, source: d.source,
});

/** Mini-fiche « Ajouter comme skill », pré-remplie tout de suite puis améliorée par l'IA gratuite si elle répond. */
export const SkillSaveDialog: React.FC<Props> = ({ source, uid, apiKeys, onClose, runText }) => {
  const [form, setForm] = useState<SkillFormState>(() => toForm(buildFallbackDraft(source)));
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<{ synced: boolean } | null>(null);
  const [error, setError] = useState('');
  const dirty = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const started = useRef(false);

  const generate = async (force: boolean) => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setNote('');
    const run: RunText = runText ?? ((a) => defaultRunText(apiKeys, a));
    const res = await generateSkillDraft(source, run, ctl.signal);
    if (ctl.signal.aborted || !mounted.current) return;
    setBusy(false);
    if (res.usedAi && (force || !dirty.current)) { setForm(toForm(res.draft)); dirty.current = false; }
    setNote(res.usedAi ? 'Consigne rédigée par l’IA : relis-la et ajuste si besoin.' : res.note ?? '');
  };

  useEffect(() => {
    mounted.current = true;
    // Une seule génération à l'ouverture (le double montage de StrictMode ne relance pas l'IA).
    if (!started.current) { started.current = true; void generate(false); }
    return () => { mounted.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    setError('');
    const r = await saveSkill(uid, { ...form, modelId: form.modelId || undefined, settings: form.settings || undefined });
    if (!r.ok) { setError(r.error ?? 'Enregistrement impossible.'); return; }
    setSaved({ synced: r.synced });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Ajouter comme skill" data-testid="skill-save-dialog">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#0c0d14] p-4 shadow-2xl sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white">Ajouter comme skill</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white" aria-label="Fermer"><X className="h-4 w-4" /></button>
        </div>
        {saved ? (
          <div className="space-y-3" data-testid="skill-saved">
            <p className="text-sm text-emerald-300">✅ Skill « {form.name} » ajouté à ta boîte{saved.synced || !uid ? '' : ' (enregistré sur cet appareil, synchronisation en attente)'}.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { requestRoute({ type: 'tab', tab: 'skills_box' }); onClose(); }} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500">Ouvrir la boîte à skills</button>
              <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10">Fermer</button>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center gap-2 text-[11px] text-zinc-400" role="status" data-testid="skill-gen-status">
              {busy ? (<><Loader2 className="h-3.5 w-3.5 animate-spin" /> Rédaction de la consigne (IA gratuite d’abord)…</>) : (note || 'Fiche pré-remplie avec ta demande.')}
            </div>
            <SkillForm value={form} onChange={(v) => { dirty.current = true; setForm(v); }} />
            {error && <p className="mt-2 text-xs font-semibold text-rose-300" role="alert">{error}</p>}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => void generate(true)} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-50">
                <Sparkles className="h-3.5 w-3.5" /> Réécrire avec l’IA
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={onClose} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10">Annuler</button>
                <button type="button" onClick={() => void submit()} disabled={!form.name.trim() || !form.instruction.trim()} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50">Enregistrer le skill</button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
