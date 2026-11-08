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

const DRAFT_SYNC_CHANNEL = 'nexus_creation_drafts_v1';

function broadcastDraftUpdate(key: string, writeId: string | null): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(DRAFT_SYNC_CHANNEL);
      ch.postMessage({ key, writeId });
      ch.close();
    }
  } catch {}
}

/** Async restoration never overwrites an edit made since mounting. Late callbacks cannot write to another account, while same-account completions after tool switch still persist to IndexedDB. */
export function useCreationDraft<T>(area: string, initial: T): [T, Dispatch<SetStateAction<T>>, string, boolean] {
  const key = useRef(creationDraftKey(auth?.currentUser?.uid ?? null, area)).current;
  const [value, setValue] = useState(initial);
  const valueRef = useRef<T>(initial);
  valueRef.current = value;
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
      if (!dirty.current && saved?.files[0]) {
        const parsed = JSON.parse(saved.files[0].content) as T;
        valueRef.current = parsed;
        setValue(parsed);
      }
      setReady(true);
    }).catch(() => { if (live.current) setError('Restauration locale impossible : sauvegarde existante conservée.'); });

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(DRAFT_SYNC_CHANNEL);
        channel.onmessage = (ev) => {
          const msg = ev?.data as { key?: string; writeId?: string | null } | null;
          if (!live.current || !msg || msg.key !== key || (msg.writeId && msg.writeId === version.current)) return;
          void loadWebProject(key).then(saved => {
            if (!live.current || creationDraftKey(auth?.currentUser?.uid ?? null, area) !== key || !saved?.files[0]) return;
            version.current = saved.writeId ?? null;
            const parsed = JSON.parse(saved.files[0].content) as T;
            dirty.current = false;
            valueRef.current = parsed;
            setValue(parsed);
          }).catch(() => {});
        };
      }
    } catch {}

    return () => {
      live.current = false;
      try { channel?.close(); } catch {}
    };
  }, [key]);
  const update: Dispatch<SetStateAction<T>> = next => {
    // Hard account boundary: never accept late writes if active account changed.
    if (creationDraftKey(auth?.currentUser?.uid ?? null, area) !== key) return;
    if (!live.current) {
      // Component unmounted due to tool navigation on the SAME account: persist completion to IndexedDB.
      void loadWebProject(key).then(saved => {
        if (creationDraftKey(auth?.currentUser?.uid ?? null, area) !== key) return;
        const base = saved?.files[0] ? (JSON.parse(saved.files[0].content) as T) : valueRef.current;
        const resolved = typeof next === 'function' ? (next as (prev: T) => T)(base) : next;
        valueRef.current = resolved;
        const verRef = { current: saved?.writeId ?? version.current };
        const snapshot = { files: [{ path: 'draft.json', content: JSON.stringify(resolved) }], name: area, revisions: [], assets: null };
        return saveWebProject(key, snapshot, verRef).then(() => {
          version.current = verRef.current;
          broadcastDraftUpdate(key, verRef.current);
        });
      }).catch(() => {});
      return;
    }
    dirty.current = true;
    setValue(next);
  };
  useEffect(() => {
    if (!ready || !dirty.current || creationDraftKey(auth?.currentUser?.uid ?? null, area) !== key) return;
    const snapshot = { files: [{ path: 'draft.json', content: JSON.stringify(value) }], name: area, revisions: [], assets: null };
    void saveWebProject(key, snapshot, version).then(() => {
      broadcastDraftUpdate(key, version.current);
    }).catch(() => {
      if (live.current) setError('Sauvegarde locale impossible. Exporte ou copie ton travail.');
    });
  }, [value, ready, key]);
  return [value, update, error, ready];
}
