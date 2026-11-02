import React, { useCallback, useEffect, useState } from 'react';
import { Brain, Trash2, ShieldCheck, Plus } from 'lucide-react';
import {
  MEMORY_CATEGORY_LABELS,
  addManualFact,
  applyCloudUserMemory,
  type MemoryCategory,
  USER_MEMORY_EVENT,
  clearUserMemory,
  deleteMemoryFact,
  readUserMemory,
  setUserMemoryEnabled,
  type UserMemoryState,
} from '../lib/userMemory';
import { loadUserDataFromCloud } from '../lib/firebase';

/** Mémoire automatique du compte : voir, supprimer un fait, tout effacer, désactiver. */
export const UserMemoryPanel: React.FC<{ userId?: string; allowManualAdd?: boolean }> = ({ userId, allowManualAdd = true }) => {
  const [draft, setDraft] = useState('');
  const [draftCategory, setDraftCategory] = useState<MemoryCategory>('preference');
  const [addError, setAddError] = useState('');
  const [state, setState] = useState<UserMemoryState>(() => readUserMemory(userId));
  const [confirmClear, setConfirmClear] = useState(false);
  const reload = useCallback(() => setState(readUserMemory(userId)), [userId]);

  useEffect(() => {
    reload();
    setConfirmClear(false);
    window.addEventListener(USER_MEMORY_EVENT, reload);
    return () => window.removeEventListener(USER_MEMORY_EVENT, reload);
  }, [reload]);

  // Import unique de l’ancienne « Mémoire de profil » synchronisée dans le cloud de CE compte.
  useEffect(() => {
    if (!userId || readUserMemory(userId).legacyImported) return;
    let cancelled = false;
    loadUserDataFromCloud(userId)
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.memories)) return;
        applyCloudUserMemory(userId, { persistentMemories: data.memories });
      })
      .catch(() => { /* hors ligne : on réessaiera à la prochaine ouverture */ });
    return () => { cancelled = true; };
  }, [userId]);

  if (!userId) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#090a12]/70 p-4 text-xs text-zinc-400" id="userMemoryPanel">
        Connecte-toi pour activer la mémoire automatique : elle est rangée par compte.
      </div>
    );
  }

  return (
    <section className="rounded-2xl border border-violet-500/25 bg-[#0d0e17] p-4 sm:p-5 space-y-3" id="userMemoryPanel" aria-labelledby="userMemoryTitle">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
            <Brain className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 id="userMemoryTitle" className="text-sm font-bold text-white">
              Ma mémoire <span className="ml-1 rounded-full bg-violet-500/20 px-1.5 text-[10px] text-violet-200">{state.facts.length}</span>
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Ce que l’IA retient de tes conversations (préférences, métier, projets, style) et réutilise dans les nouvelles.
              Extraction par un modèle gratuit uniquement ; jamais de clés, mots de passe ni données bancaires.
            </p>
          </div>
        </div>
        <button
          onClick={() => { setUserMemoryEnabled(userId, !state.enabled); reload(); }}
          role="switch"
          aria-checked={state.enabled}
          aria-label="Activer la mémoire automatique"
          id="userMemoryToggle"
          className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${state.enabled ? 'bg-violet-500' : 'bg-zinc-700'}`}
        >
          <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${state.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
      </div>

      {!state.enabled && (
        <p className="text-[11px] text-amber-300" id="userMemoryDisabled">
          Mémoire désactivée : rien n’est appris ni ajouté au chat. Les faits ci-dessous sont conservés jusqu’à ce que tu les effaces.
        </p>
      )}

      {allowManualAdd && (
        <form
          id="userMemoryAddForm"
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const r = addManualFact(userId, draft, draftCategory);
            if (r === 'ok') { setDraft(''); setAddError(''); reload(); }
            else setAddError(r === 'sensitive' ? 'Refusé : cela ressemble à une donnée sensible (clé, mot de passe, IBAN…).' : r === 'empty' ? '' : 'Connecte-toi d’abord.');
          }}
        >
          <select
            value={draftCategory}
            onChange={(e) => setDraftCategory(e.target.value as MemoryCategory)}
            className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-zinc-200"
            aria-label="Catégorie du fait"
          >
            {(Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map((c) => (
              <option key={c} value={c}>{MEMORY_CATEGORY_LABELS[c]}</option>
            ))}
          </select>
          <input
            id="userMemoryAddInput"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={240}
            placeholder="Ajouter un fait à retenir (ex. « Je préfère des réponses courtes »)"
            className="min-w-[12rem] flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
          />
          <button type="submit" disabled={!draft.trim()} className="flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-violet-500 disabled:opacity-40">
            <Plus className="h-3.5 w-3.5" /> Ajouter
          </button>
          {addError && <p className="w-full text-[11px] text-rose-300" id="userMemoryAddError">{addError}</p>}
        </form>
      )}

      {state.facts.length === 0 ? (
        <p className="text-xs text-zinc-500" id="userMemoryEmpty">Aucun fait retenu pour l’instant.</p>
      ) : (
        <ul className="space-y-1.5" id="userMemoryList">
          {state.facts.map((f) => (
            <li key={f.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
              <div className="min-w-0">
                <span className="mr-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">{MEMORY_CATEGORY_LABELS[f.category]}</span>
                <span className="text-xs text-zinc-100">{f.text}</span>
              </div>
              <button
                onClick={() => { deleteMemoryFact(userId, f.id); reload(); }}
                className="flex-shrink-0 rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300"
                aria-label={`Oublier : ${f.text}`}
                title="Oublier ce fait"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="flex items-center gap-1.5 text-[10px] text-zinc-500">
          <ShieldCheck className="h-3 w-3" /> Stockée sur cet appareil, pour ce compte seulement.
        </span>
        {state.facts.length > 0 && (confirmClear ? (
          <span className="flex items-center gap-2">
            <button onClick={() => { clearUserMemory(userId); setConfirmClear(false); reload(); }} className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-500" id="userMemoryClearConfirm">
              Tout effacer
            </button>
            <button onClick={() => setConfirmClear(false)} className="rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-zinc-300">Annuler</button>
          </span>
        ) : (
          <button onClick={() => setConfirmClear(true)} className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/10" id="userMemoryClear">
            Tout effacer…
          </button>
        ))}
      </div>
    </section>
  );
};
