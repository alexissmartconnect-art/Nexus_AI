import React, { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { loadWebProject, saveWebProject, webProjectStorageKey } from '../components/webStudio/webProjectStorage';

/** Same IndexedDB infrastructure as Web Studio. Shared legacy keys are never adopted. */
export function creationDraftKey(uid: string | null, area: string): string {
  return `creation:${webProjectStorageKey(uid)}:${area}`;
}

export function accountCreation<P extends object>(Component: React.ComponentType<P>): React.FC<P> {
  return function AccountCreation(props: P) {
    const [uid, setUid] = useState(auth?.currentUser?.uid ?? null);
    useEffect(() => auth ? onAuthStateChanged(auth, user => setUid(user?.uid ?? null)) : undefined, []);
    return <><p className="px-3 py-1 text-[11px] text-zinc-400">Sauvegarde locale sur cet appareil · export ou copie recommandé. Les anciennes données partagées ne sont pas importées.</p><Component key={uid ?? 'guest'} {...props} /></>;
  };
}

/** Async restoration never overwrites an edit made since mounting. Late callbacks cannot write to another account. */
export function useCreationDraft<T>(area: string, initial: T): [T, Dispatch<SetStateAction<T>>, string, boolean] {
  const key = useRef(creationDraftKey(auth?.currentUser?.uid ?? null, area)).current;
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const dirty = useRef(false);
  const live = useRef(true);
  const version = useRef<string | null>(null);
  useEffect(() => {
    live.current = true;
    loadWebProject(key).then(saved => {
      if (!live.current || creationDraftKey(auth?.currentUser?.uid ?? null, area) !== key) return;
      version.current = saved?.writeId ?? null;
      if (!dirty.current && saved?.files[0]) setValue(JSON.parse(saved.files[0].content));
      setReady(true);
    }).catch(() => { if (live.current) setError('Restauration locale impossible : sauvegarde existante conservée.'); });
    return () => { live.current = false; };
  }, [key]);
  const update: Dispatch<SetStateAction<T>> = next => {
    if (!live.current || creationDraftKey(auth?.currentUser?.uid ?? null, area) !== key) return;
    dirty.current = true;
    setValue(next);
  };
  useEffect(() => {
    if (!ready || !dirty.current || creationDraftKey(auth?.currentUser?.uid ?? null, area) !== key) return;
    const snapshot = { files: [{ path: 'draft.json', content: JSON.stringify(value) }], name: area, revisions: [], assets: null };
    void saveWebProject(key, snapshot, version).catch(() => {
      if (live.current) setError('Sauvegarde locale impossible. Exporte ou copie ton travail.');
    });
  }, [value, ready, key]);
  return [value, update, error, ready];
}
