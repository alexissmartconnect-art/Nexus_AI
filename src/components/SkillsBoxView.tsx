import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Download, Pencil, Play, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { ApiKeyRecord } from '../types';
import {
  describeTarget, extractVariables, searchSkills, type SkillBoxItem,
} from '../lib/skillBoxCore';
import {
  SKILLS_CHANGED_EVENT, deleteSkill, exportLocalSkills, importSkills, loadLocalSkills, markSkillUsed, saveSkill, syncSkills,
} from '../lib/skillBoxStore';
import { skillCostNotice, useSkill } from '../lib/skillBoxRun';
import { SkillForm, emptyFormState, type SkillFormState } from './skills/SkillForm';

interface Props {
  userId?: string | null;
  apiKeys?: ApiKeyRecord[];
}

const BTN = 'inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60';

const toForm = (s: SkillBoxItem): SkillFormState => ({
  name: s.name, description: s.description, instruction: s.instruction, target: s.target, modelId: s.modelId ?? '', settings: s.settings ?? '', source: s.source,
});

/** Boîte à skills : liste, recherche, création, modification, suppression confirmée, export/import JSON, « Utiliser ». */
export const SkillsBoxView: React.FC<Props> = ({ userId }) => {
  const uid = userId || null;
  const [skills, setSkills] = useState<SkillBoxItem[]>(() => loadLocalSkills(uid));
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ id?: string; form: SkillFormState } | null>(null);
  const [formError, setFormError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [using, setUsing] = useState<{ id: string; values: Record<string, string> } | null>(null);
  const [pendingCost, setPendingCost] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => setSkills(loadLocalSkills(uid)), [uid]);

  useEffect(() => {
    let alive = true;
    refresh();
    void syncSkills(uid).then((list) => { if (alive) setSkills(list); });
    const onChange = () => { if (alive) refresh(); };
    window.addEventListener(SKILLS_CHANGED_EVENT, onChange);
    return () => { alive = false; window.removeEventListener(SKILLS_CHANGED_EVENT, onChange); };
  }, [uid, refresh]);

  const shown = useMemo(() => searchSkills(skills, query), [skills, query]);

  const submitEdit = async () => {
    if (!editing) return;
    setFormError('');
    const f = editing.form;
    const r = await saveSkill(uid, { ...(editing.id ? { id: editing.id } : {}), ...f, modelId: f.modelId || undefined, settings: f.settings || undefined });
    if (!r.ok) { setFormError(r.error ?? 'Enregistrement impossible.'); return; }
    setEditing(null);
    setMessage(r.masked > 0 ? `Skill enregistré. ${r.masked} clé(s) ou mot(s) de passe masqué(s).` : 'Skill enregistré.');
    refresh();
  };

  const launch = async (skill: SkillBoxItem, values: Record<string, string>, confirmed = false) => {
    const cost = skillCostNotice(skill);
    if (cost?.needsConfirm && !confirmed) { setPendingCost(cost.text); return; }
    const out = await useSkill(skill, values, {
      confirm: () => true,
      copy: async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } },
      markUsed: (id) => markSkillUsed(uid, id),
    });
    setPendingCost(null);
    if (out.status === 'missing') { setMessage(`Il manque : ${out.missing.map((m) => `{${m}}`).join(', ')}`); return; }
    if (out.status === 'done') {
      setUsing(null);
      setMessage(out.route.type === 'tab' ? `${out.targetLabel} ouvert${out.copied ? ' : la consigne est copiée, colle-la dans l’outil.' : '. Copie la consigne depuis la fiche pour la coller.'}` : `Lancé : ${out.targetLabel}.`);
      refresh();
    }
  };

  const startUse = (skill: SkillBoxItem) => {
    setPendingCost(null);
    if (extractVariables(skill.instruction).length === 0) { void launch(skill, {}); return; }
    setUsing({ id: skill.id, values: {} });
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const r = await importSkills(uid, text);
    setMessage(r.ok ? `${r.added} skill(s) importé(s)${r.masked ? `, ${r.masked} secret(s) masqué(s)` : ''}${r.skipped ? `, ${r.skipped} ignoré(s)` : ''}.` : r.error ?? 'Import impossible.');
    refresh();
    if (fileRef.current) fileRef.current.value = '';
  };

  const doExport = () => {
    const blob = new Blob([exportLocalSkills(uid)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexus-skills.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 p-3 sm:p-5" data-testid="skills-box">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-white"><BookmarkPlus className="h-5 w-5 text-amber-400" /> Boîte à skills</h1>
          <p className="text-xs text-zinc-400">Ce qui a bien marché, à relancer en un clic. Propre à ton compte ; les clés et mots de passe sont masqués.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${BTN} bg-violet-600 text-white border-transparent hover:bg-violet-500`} onClick={() => { setFormError(''); setEditing({ form: emptyFormState() }); }}><Plus className="h-3.5 w-3.5" /> Nouveau skill</button>
          <button type="button" className={BTN} onClick={doExport} disabled={skills.length === 0}><Download className="h-3.5 w-3.5" /> Exporter</button>
          <button type="button" className={BTN} onClick={() => fileRef.current?.click()}><Upload className="h-3.5 w-3.5" /> Importer</button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" data-testid="skills-import-input" onChange={(e) => void doImport(e.target.files?.[0])} />
        </div>
      </header>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un skill…" aria-label="Rechercher un skill" className="w-full rounded-xl border border-white/15 bg-black/40 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-400/50" />
      </div>

      {message && <p className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200" role="status" data-testid="skills-message">{message}</p>}

      {editing && (
        <section className="rounded-2xl border border-violet-500/30 bg-[#0c0d14] p-4" aria-label={editing.id ? 'Modifier le skill' : 'Nouveau skill'} data-testid="skill-editor">
          <h2 className="mb-3 text-sm font-bold text-white">{editing.id ? 'Modifier le skill' : 'Nouveau skill'}</h2>
          <SkillForm value={editing.form} onChange={(form) => setEditing({ ...editing, form })} />
          {formError && <p className="mt-2 text-xs font-semibold text-rose-300" role="alert">{formError}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className={BTN} onClick={() => setEditing(null)}>Annuler</button>
            <button type="button" className={`${BTN} bg-violet-600 text-white border-transparent hover:bg-violet-500`} disabled={!editing.form.name.trim() || !editing.form.instruction.trim()} onClick={() => void submitEdit()}>Enregistrer</button>
          </div>
        </section>
      )}

      {shown.length === 0 && !editing ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-zinc-400" data-testid="skills-empty">
          {skills.length === 0
            ? <>Ta boîte est vide. Sous une réponse réussie du chat, clique sur « Ajouter comme skill », ou crée-en un avec « Nouveau skill ».</>
            : <>Aucun skill ne correspond à « {query} ».</>}
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((s) => {
            const vars = extractVariables(s.instruction);
            const isUsing = using?.id === s.id;
            return (
              <li key={s.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3" data-testid="skill-card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-white">{s.name}</div>
                    {s.description && <div className="text-xs text-zinc-400">{s.description}</div>}
                    <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-zinc-400">
                      <span className="rounded bg-white/10 px-1.5 py-0.5">{describeTarget(s.target)}</span>
                      {vars.map((v) => <span key={v} className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">{`{${v}}`}</span>)}
                      {s.usedCount > 0 && <span className="rounded bg-white/10 px-1.5 py-0.5">utilisé {s.usedCount} fois</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button type="button" className={`${BTN} bg-emerald-600/20 text-emerald-200`} onClick={() => startUse(s)} aria-label={`Utiliser ${s.name}`}><Play className="h-3.5 w-3.5" /> Utiliser</button>
                    <button type="button" className={BTN} onClick={() => { setFormError(''); setEditing({ id: s.id, form: toForm(s) }); }} aria-label={`Modifier ${s.name}`}><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" className={`${BTN} text-rose-300`} onClick={() => setConfirmDelete(s.id)} aria-label={`Supprimer ${s.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                <p className="mt-2 line-clamp-2 whitespace-pre-line text-xs text-zinc-300">{s.instruction}</p>
                {confirmDelete === s.id && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-200" role="alertdialog" aria-label="Confirmer la suppression">
                    Supprimer « {s.name} » ? C’est définitif.
                    <button type="button" className={`${BTN} text-rose-200`} onClick={async () => { await deleteSkill(uid, s.id); setConfirmDelete(null); setMessage('Skill supprimé.'); refresh(); }}>Oui, supprimer</button>
                    <button type="button" className={BTN} onClick={() => setConfirmDelete(null)}>Non</button>
                  </div>
                )}
                {isUsing && using && (
                  <div className="mt-2 space-y-2 rounded-lg border border-white/10 bg-black/30 p-2" data-testid="skill-variables-form">
                    {vars.map((v) => (
                      <label key={v} className="block text-xs text-zinc-300">
                        {`{${v}}`}
                        <input className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-400/50" value={using.values[v] ?? ''} onChange={(e) => setUsing({ id: s.id, values: { ...using.values, [v]: e.target.value } })} aria-label={`Valeur de ${v}`} />
                      </label>
                    ))}
                    <div className="flex justify-end gap-2">
                      <button type="button" className={BTN} onClick={() => { setUsing(null); setPendingCost(null); }}>Annuler</button>
                      <button type="button" className={`${BTN} bg-emerald-600 text-white border-transparent`} onClick={() => void launch(s, using.values)}>Lancer</button>
                    </div>
                  </div>
                )}
                {pendingCost && (isUsing || (!using && !vars.length)) && skillCostNotice(s)?.text === pendingCost && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200" role="alertdialog" aria-label="Confirmer le coût" data-testid="skill-cost-confirm">
                    {pendingCost}
                    <button type="button" className={BTN} onClick={() => void launch(s, using?.values ?? {}, true)}>Oui, lancer</button>
                    <button type="button" className={BTN} onClick={() => setPendingCost(null)}>Non</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
