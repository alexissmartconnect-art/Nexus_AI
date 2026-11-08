import { execFileSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { JSDOM } from 'jsdom';
import { registerHooks } from 'node:module';
import React, { act } from 'react';

test('Premium : aucun appel au montage, export vide bloqué, erreur visible et annulation transmise', async () => {
  if (!process.env.CREATION_PREMIUM_TEST_CHILD) {
    execFileSync(process.execPath, ['--import', 'tsx', '--test', 'tests/premiumCreationState.test.tsx'], {
      env: {...process.env, CREATION_PREMIUM_TEST_CHILD:'1'}, timeout:30000, stdio:'pipe',
    });
    return;
  }
  const {db} = await import('../src/lib/firebase');
  const {disableNetwork, terminate} = await import('firebase/firestore');
  await disableNetwork(db);
  const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost'});
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for(const k of ['window','document','navigator','IS_REACT_ACT_ENVIRONMENT']) {
    originals.set(k,Object.getOwnPropertyDescriptor(globalThis,k));
    Object.defineProperty(globalThis,k,{configurable:true,value:k==='IS_REACT_ACT_ENVIRONMENT'?true:Reflect.get(dom.window,k)});
  }
  const requests: AbortSignal[] = [];
  let pending = false;
  Reflect.set(globalThis,'__premiumTestGenerate',async (args: {signal: AbortSignal}) => {
    requests.push(args.signal);
    if (!pending) throw new Error('Test : fournisseur indisponible');
    return new Promise((_,reject)=>args.signal.addEventListener('abort',()=>reject(new Error('annulé')),{once:true}));
  });
  const hooks = registerHooks({load(url,context,next) {
    if(url.endsWith('/webStudioAiService.ts')) return {format:'module',shortCircuit:true,source:'export const generatePremiumReactProject = (...args) => globalThis.__premiumTestGenerate(...args); export const buildReactLivePreviewHtml = () => "";'};
    if(url.endsWith('.css'))return{format:'module',shortCircuit:true,source:'export default {}'};
    return next(url,context);
  }});
  const {createRoot} = await import('react-dom/client');
  const {WebPremiumReactGeneratorTab} = await import('../src/components/webStudio/WebPremiumReactGeneratorTab');
  const root=createRoot(dom.window.document.getElementById('root')!);
  const wait=()=>new Promise(r=>setTimeout(r,60));
  const button=(text:string)=>[...dom.window.document.querySelectorAll('button')].find(b=>b.textContent?.includes(text));
  try {
    await act(async()=>root.render(<WebPremiumReactGeneratorTab onOpenLiveStudioWithFiles={()=>{}}/>));
    await act(wait);
    assert.equal(requests.length,0,'aucune génération automatique');
    assert.equal(button('ZIP React')?.disabled,true);
    assert.equal(button('Pack Hostinger')?.disabled,true);
    await act(async()=>button('Générer mon site React')!.click());
    assert.equal(requests.length,1);
    assert.match(dom.window.document.querySelector('[role="alert"]')?.textContent||'',/fournisseur indisponible/);
    pending=true;
    await act(async()=>button('Générer mon site React')!.click());
    await act(async()=>button('Annuler la génération')!.click());
    assert.equal(requests[1].aborted,true);
    assert.match(dom.window.document.querySelector('[role="alert"]')?.textContent||'',/arrêtée/);
  } finally {
    await act(async()=>root.unmount());await terminate(db);hooks.deregister();dom.window.close();Reflect.deleteProperty(globalThis,'__premiumTestGenerate');
    for(const [k,d]of originals){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}
  }
});
