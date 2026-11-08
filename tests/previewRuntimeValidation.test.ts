import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWebSources } from '../src/lib/webSourceValidation';
import { runProjectAutomatedVerification } from '../src/components/webStudio/webStudioAgentOrchestrator';
import { buildReactLivePreviewHtml } from '../src/components/webStudio/webStudioPreviewBuilder';
import { previewOutcomeFromMessage, previewLifecycleScript } from '../src/lib/previewLifecycle';
import { JSDOM } from 'jsdom';

const base=[{path:'index.html',content:'<!DOCTYPE html><html><head><meta name="viewport"></head><body><div id="root"></div></body></html>'}];
const app=(content:string)=>[...base,{path:'src/App.tsx',content}];
test('TSX réel : syntaxe, composants introuvables, imports et exports contrôlés',()=>{
 const missing=app('export default function App(){return <DoesNotExist/>}');
 assert.equal(runProjectAutomatedVerification(missing).passed,false);
 assert.match(validateWebSources(missing).join(' '),/DoesNotExist/);
 assert.match(validateWebSources(app('export default function App(){return <div>;}')).join(' '),/syntaxe/);
 assert.match(validateWebSources(app("import X from './missing'; export default ()=> <X/>;")).join(' '),/import introuvable/);
 assert.match(validateWebSources([...app("import {Missing} from './Widget'; export default ()=> <Missing/>;"),{path:'src/Widget.tsx',content:'export const Widget=()=> <p>ok</p>;'}]).join(' '),/export « Missing » absent/);
 assert.deepEqual(validateWebSources([...app("import Widget from './Widget'; export default ()=> <Widget/>;"),{path:'src/Widget.tsx',content:'export default function Widget(){return <p>ok</p>;}'},{path:'vite.config.ts',content:"import {defineConfig} from 'vite'; export default defineConfig({});"}]),[]);
});
test('dépendance inconnue jamais remplacée silencieusement par un composant vide',()=>{
 const files=app("import {Player} from '@remotion/player'; export default ()=> <Player/>;");
 assert.match(validateWebSources(files).join(' '),/@remotion\/player/);
 const html=buildReactLivePreviewHtml(files);
 const m=html.match(/window\.__PREVIEW_B64 = "([^"]+)"/)!;
 const code=Buffer.from(m[1],'base64').toString();
 assert.match(code,/Erreur de préparation/);assert.match(code,/@remotion\/player/);
});
test('protocole aperçu : refuse mauvais frame, ancienne révision, origine externe',()=>{
 const source={};const data={type:'NX_PREVIEW_STATE',session:'current',state:'error',message:'syntax error'};
 assert.equal(previewOutcomeFromMessage({source:{},origin:'null',data},source,'current','https://app.example'),null);
 assert.equal(previewOutcomeFromMessage({source,origin:'null',data},source,'old','https://app.example'),null);
 assert.equal(previewOutcomeFromMessage({source,origin:'https://other.example',data},source,'current','https://app.example'),null);
 assert.equal(previewOutcomeFromMessage({source,origin:'null',data},source,'current','https://app.example')?.state,'error');
});
test('script runtime exécuté : erreur visible, pas de ready tardif après erreur',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',pretendToBeVisual:true});
 const messages:unknown[]=[];
 dom.window.parent.postMessage=(data:unknown)=>messages.push(data);
 try {
  dom.window.eval(previewLifecycleScript('s1',true).replace(/^<script>|<\/script>$/g,''));
  dom.window.dispatchEvent(new dom.window.ErrorEvent('error',{message:'DoesNotExist is not defined'}));
  dom.window.dispatchEvent(new dom.window.Event('load'));
  await new Promise(r=>setTimeout(r,80));
  assert.ok(messages.some(m=>JSON.stringify(m).includes('DoesNotExist')));
  assert.ok(!messages.some(m=>JSON.stringify(m).includes('"state":"ready"')));
 }finally{dom.window.close();}
});

test('premier rendu : attend un montage React asynchrone sans faux échec immédiat',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{runScripts:'outside-only',pretendToBeVisual:true});
 const messages:Array<{state:string}>=[];dom.window.parent.postMessage=data=>messages.push(data);
 try{
  dom.window.eval(previewLifecycleScript('async',true).replace(/^<script>|<\/script>$/g,''));
  dom.window.dispatchEvent(new dom.window.Event('load'));
  await new Promise(r=>setTimeout(r,80));assert.equal(messages.length,0);
  dom.window.document.getElementById('root')!.innerHTML='<h1>Monté</h1>';
  await new Promise(r=>setTimeout(r,80));assert.ok(messages.some(m=>m.state==='ready'));assert.ok(!messages.some(m=>m.state==='error'));
 }finally{dom.window.close();}
});
