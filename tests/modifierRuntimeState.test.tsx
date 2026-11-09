import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {JSDOM} from 'jsdom';
import {registerHooks} from 'node:module';
import React,{act,useState} from 'react';
import type {WebProjectFile} from '../src/components/webStudio/webStudioTypes';

test('Modifier : attend le rendu, refuse un ancien message et conserve le code échoué restaurable',async()=>{
 if(!process.env.MODIFIER_RUNTIME_CHILD){
  execFileSync(process.execPath,['--import','tsx','--test','tests/modifierRuntimeState.test.tsx'],{env:{...process.env,MODIFIER_RUNTIME_CHILD:'1'},timeout:30000,stdio:'pipe'});return;
 }
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost',pretendToBeVisual:true});
 const old=new Map<string,PropertyDescriptor|undefined>();
 for(const k of ['window','document','navigator','localStorage','Element','HTMLElement','IS_REACT_ACT_ENVIRONMENT']){
  old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:k==='IS_REACT_ACT_ENVIRONMENT'?true:Reflect.get(dom.window,k)});
 }
 const {db}=await import('../src/lib/firebase');const {disableNetwork,terminate}=await import('firebase/firestore');await disableNetwork(db);
 const hooks=registerHooks({load(url,context,next){
  if(url.endsWith('/webStudioAgentOrchestrator.ts')) return{format:'module',shortCircuit:true,source:`export async function executeMultiAgentWebWorkflow(opts){return {updatedFiles:[{path:'index.html',content:'<!doctype html><html><head></head><body><h1>NEW_CODE</h1></body></html>'}],modifiedFilePaths:['index.html'],summary:'PROVIDER_SUMMARY_NOT_RENDER_VALIDATION',providerUsed:'test',modelUsed:'test',tokensUsed:0};}`};
  if(url.endsWith('.css'))return{format:'module',shortCircuit:true,source:'export default {}'};
  return next(url,context);
 }});
 const {createRoot}=await import('react-dom/client');
 const {WebLiveSandboxChat}=await import('../src/components/webStudio/WebLiveSandboxChat');
 let current:WebProjectFile[]=[];
 function Host(){const [files,setFiles]=useState([{path:'index.html',content:'<!doctype html><html><head></head><body><h1>OLD_HEALTHY</h1></body></html>'}]);current=files;return <WebLiveSandboxChat files={files} onFilesChange={setFiles}/>;}
 const root=createRoot(dom.window.document.getElementById('root')!);
 const wait=()=>new Promise(r=>setTimeout(r,60));
 const frame=()=>dom.window.document.querySelector('iframe')!;
 const sendState=async(state:string,session?:string)=>{
  const iframe=frame();const id=session||JSON.parse(iframe.srcdoc.match(/session:("[^"]+")/)![1]);
  await act(async()=>dom.window.dispatchEvent(new dom.window.MessageEvent('message',{source:iframe.contentWindow,origin:'null',data:{type:'NX_PREVIEW_STATE',session:id,state,message:'TEST_RENDER_FAILURE'}})));
 };
 try{
  await act(async()=>root.render(<Host/>));await act(wait);
  await sendState('ready');
  const input=dom.window.document.querySelector('textarea[aria-label="Demande une modification"]') as HTMLTextAreaElement;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(input,'change le titre');input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  const send=dom.window.document.querySelector('button[aria-label="Envoyer"]') as HTMLButtonElement;assert.equal(send.disabled,false);
  await act(async()=>send.click());await act(wait);
  assert.match(current[0].content,/NEW_CODE/);
  assert.doesNotMatch(dom.window.document.body.textContent||'',/PROVIDER_SUMMARY_NOT_RENDER_VALIDATION/);
  await sendState('ready','old-instance');
  await act(async()=>dom.window.dispatchEvent(new dom.window.MessageEvent('message',{source:frame().contentWindow,origin:'null',data:{type:'STUDIO_CONSOLE_LOG',session:'old-instance',logType:'error',message:'STALE_CONSOLE_FAILURE'}})));
  assert.doesNotMatch(dom.window.document.body.textContent||'',/STALE_CONSOLE_FAILURE/);
  assert.doesNotMatch(dom.window.document.body.textContent||'',/PROVIDER_SUMMARY_NOT_RENDER_VALIDATION/);
  await sendState('error');await act(wait);
  assert.match(dom.window.document.body.textContent||'',/TEST_RENDER_FAILURE/);
  assert.match(current[0].content,/NEW_CODE/,'échec de rendu ne détruit pas le code reçu');
  const restore=[...dom.window.document.querySelectorAll('button')].find(b=>b.textContent?.includes('Restaurer le dernier projet'));assert.ok(restore);
  await act(async()=>restore.click());assert.match(current[0].content,/OLD_HEALTHY/);
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(input,'ajoute un bouton');input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await act(async()=>send.click());await act(wait);
  assert.doesNotMatch(dom.window.document.body.textContent||'',/PROVIDER_SUMMARY_NOT_RENDER_VALIDATION/);
  await sendState('ready');await act(wait);
  assert.match(dom.window.document.body.textContent||'',/PROVIDER_SUMMARY_NOT_RENDER_VALIDATION/,'confirmation après premier rendu seulement');
  await sendState('error');await act(wait);
  assert.match(dom.window.document.body.textContent||'',/Aperçu en erreur/,'erreur tardive reste visible après le premier rendu');
 }finally{
  await act(async()=>root.unmount());await terminate(db);hooks.deregister();dom.window.close();for(const[k,d]of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}
 }
});
