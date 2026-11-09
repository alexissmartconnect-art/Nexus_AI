import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';

export const accountPreferenceKey = (uid: string | null | undefined, name: string) => `nexus:preferences:${uid ? `user:${uid}` : 'guest'}:${name}`;
export function usePreferenceUid(): string | null {
  const [uid,setUid]=useState(auth.currentUser?.uid ?? null);
  useEffect(()=>onAuthStateChanged(auth,u=>setUid(u?.uid ?? null)),[]);
  return uid;
}
function read<T>(key:string,initial:T):T {
  try {
    const raw=localStorage.getItem(key);
    if(raw===null)return initial;
    const value: unknown=JSON.parse(raw);
    if(typeof value!==typeof initial || Array.isArray(value)!==Array.isArray(initial))return initial;
    return value as T;
  } catch {return initial;}
}
/** No shared-key migration. A delayed setter from account A cannot write to B. */
export function useAccountPreference<T>(uid:string|null|undefined,name:string,initial:T):[T,Dispatch<SetStateAction<T>>] {
  const key=accountPreferenceKey(uid,name);
  const [state,setState]=useState(()=>({key,value:read(key,initial)}));
  const active=useRef(key); active.current=key;
  const value=state.key===key?state.value:read(key,initial);
  const current=useRef(value);current.current=value;
  useEffect(()=>{setState({key,value:read(key,initial)});},[key]);
  const update:Dispatch<SetStateAction<T>>=next=>{
    if(active.current!==key)return;
    const v=typeof next==='function'?(next as (old:T)=>T)(current.current):next;
    current.current=v;
    try{localStorage.setItem(key,JSON.stringify(v));}catch{/* preferences remain usable in memory */}
    setState({key,value:v});
  };
  return [value,update];
}
