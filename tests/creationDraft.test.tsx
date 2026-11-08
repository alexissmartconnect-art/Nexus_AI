import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { auth } from '../src/lib/firebase';
import { useCreationDraft, creationDraftKey } from '../src/hooks/useCreationDraft';
import { loadWebProject, saveWebProject } from '../src/components/webStudio/webProjectStorage';
import { isExportableReactProject } from '../src/lib/creationValidation';

test('brouillons : reprise réelle IndexedDB, isolation uid, data: conservées et callbacks tardifs ignorés', async () => {
  const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost'});
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const k of ['window','document','navigator','IS_REACT_ACT_ENVIRONMENT']) {
    originals.set(k, Object.getOwnPropertyDescriptor(globalThis,k));
    Object.defineProperty(globalThis,k,{configurable:true,value:k==='IS_REACT_ACT_ENVIRONMENT'?true:Reflect.get(dom.window,k)});
  }
  const originalUser = auth.currentUser;
  const uid = (id: string) => Object.defineProperty(auth, 'currentUser', {configurable:true,writable:true,value:{uid:id}});
  const {createRoot} = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('root')!);
  let update: React.Dispatch<React.SetStateAction<string>> = () => {};
  function Probe() { const [v,set] = useCreationDraft('test-gallery','initial'); update=set; return <span>{v}</span>; }
  const wait = () => new Promise(r=>setTimeout(r,40));
  const mount = async (id: string) => { uid(id); await act(async()=>root.render(<Probe key={id}/>)); await act(wait); };
  try {
    const key = creationDraftKey('draft-A','test-gallery');
    await saveWebProject(key,{files:[{path:'draft.json',content:JSON.stringify('restored')}], name:'test',revisions:[],assets:null});
    await mount('draft-A'); assert.equal(dom.window.document.body.textContent,'restored');
    await act(async()=>update('data:image/png;base64,AAAA')); await act(wait);
    assert.equal(JSON.parse((await loadWebProject(key))!.files[0].content),'data:image/png;base64,AAAA');
    const late = update;
    await mount('draft-B'); assert.equal(dom.window.document.body.textContent,'initial');
    await act(async()=>late('private-A')); await act(wait);
    assert.equal(await loadWebProject(creationDraftKey('draft-B','test-gallery')),null);
    await mount('draft-A'); assert.equal(dom.window.document.body.textContent,'data:image/png;base64,AAAA');
  } finally {
    await act(async()=>root.unmount()); Object.defineProperty(auth,'currentUser',{configurable:true,writable:true,value:originalUser});dom.window.close();
    for (const [k,d] of originals) { if(d) Object.defineProperty(globalThis,k,d); else Reflect.deleteProperty(globalThis,k); }
  }
});

test('exports React : vide ou source isolée refusés, projet source + package accepté', () => {
  assert.equal(isExportableReactProject([]),false);
  assert.equal(isExportableReactProject([{path:'src/App.tsx',content:'export default ()=>null'}]),false);
  assert.equal(isExportableReactProject([{path:'package.json',content:'{}'},{path:'src/App.tsx',content:'export default ()=>null'}]),true);
});
