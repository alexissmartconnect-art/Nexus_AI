import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { analyzeAndExtractZip } from '../src/components/webStudio/zipProjectAnalyzer';
import { saveWebProject, loadWebProject } from '../src/components/webStudio/webProjectStorage';
import { buildSiteIndex, buildVfsPayload } from '../src/components/webStudio/siteVfsPayload';
import { rewriteHtmlForVfs } from '../src/components/webStudio/siteAssetResolver';
import { useAccountPreference, accountPreferenceKey } from '../src/hooks/useAccountPreference';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';

test('ZIP analyseur : image et CSS relatifs conservés après édition et restauration IndexedDB',async()=>{
 const zip=new JSZip();
 zip.file('site/index.html','<!doctype html><html><head><link rel="stylesheet" href="css/main.css"></head><body><h1>Original</h1><img src="images/test.png"></body></html>');
 zip.file('site/css/main.css','body { background:url(../images/test.png) }');
 const image=new Uint8Array([137,80,78,71,1,2,3]);zip.file('site/images/test.png',image);
 const analysis=await analyzeAndExtractZip(await zip.generateAsync({type:'arraybuffer'}),'site.zip');
 assert.ok(analysis.assetStore);
 const files=analysis.files.map(f=>({...f,content:f.content.replace('Original','Modifié')}));
 await saveWebProject('test-auditor-transfer',{files,name:'ZIP',revisions:[],assets:analysis.assetStore});
 const restored=await loadWebProject('test-auditor-transfer');assert.ok(restored?.assets);
 const payload=await buildVfsPayload(restored.files,restored.assets);
 const path=Object.keys(payload.blobs).find(p=>p.endsWith('test.png'))!;
 assert.ok(path);assert.deepEqual(new Uint8Array(await payload.blobs[path].arrayBuffer()),image);
 const page=restored.files.find(f=>f.path.endsWith('index.html'))!;
 const rendered=rewriteHtmlForVfs(page.content,page.path,buildSiteIndex(restored.files,restored.assets));
 assert.match(rendered,/Modifié/);assert.match(rendered,/test\.png/);
 const auditor=readFileSync('src/components/webStudio/WebAuditorTab.tsx','utf8');
 assert.match(auditor,/onOpenLiveStudioWithFiles\(files, projectName, assets\)/);
 const factory=readFileSync('src/components/webStudio/WebFactoryStudioView.tsx','utf8');
 assert.match(factory,/setSiteAssets\(assets\)/);
});
test('préférences React : compte B sans héritage de A ni de clé partagée, callback A ignoré',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'});
 const old=new Map<string,PropertyDescriptor|undefined>();
 for(const k of ['window','document','navigator','localStorage','IS_REACT_ACT_ENVIRONMENT']){
  old.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:k==='IS_REACT_ACT_ENVIRONMENT'?true:Reflect.get(dom.window,k)});
 }
 const {createRoot}=await import('react-dom/client');const root=createRoot(dom.window.document.getElementById('root')!);
 let update:React.Dispatch<React.SetStateAction<boolean>>=()=>{};
 function Probe({uid}:{uid:string}){const [v,set]=useAccountPreference(uid,'agent',false);update=set;return <span>{String(v)}</span>;}
 try{
  dom.window.localStorage.setItem('cockpit_agent_mode','true');
  await act(async()=>root.render(<Probe uid="A"/>));assert.equal(dom.window.document.body.textContent,'false');
  await act(async()=>update(true));const late=update;
  await act(async()=>root.render(<Probe uid="B"/>));assert.equal(dom.window.document.body.textContent,'false');
  await act(async()=>late(true));assert.equal(dom.window.localStorage.getItem(accountPreferenceKey('B','agent')),null);
  await act(async()=>root.render(<Probe uid="A"/>));assert.equal(dom.window.document.body.textContent,'true');
 }finally{await act(async()=>root.unmount());dom.window.close();for(const[k,d]of old){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}}
});

test('ZIP React : fichiers binaires également préservés pour réexport/reprise',async()=>{
 const zip=new JSZip();
 zip.file('index.html','<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>');
 zip.file('package.json',JSON.stringify({dependencies:{react:'19.0.0',vite:'6.0.0'}}));
 zip.file('src/main.tsx',"import React from 'react'; export default function App(){return <h1>Test</h1>}");
 const bytes=new Uint8Array([137,80,78,71,12]);zip.file('public/picture.png',bytes);
 const analysis=await analyzeAndExtractZip(await zip.generateAsync({type:'arraybuffer'}),'react.zip');
 assert.ok(analysis.stats.hasReactOrVite);assert.ok(analysis.assetStore);
 await saveWebProject('test-react-binary',{files:analysis.files,name:'React',revisions:[],assets:analysis.assetStore});
 const restored=await loadWebProject('test-react-binary');assert.ok(restored?.assets);
 const payload=await buildVfsPayload(restored.files,restored.assets);
 assert.deepEqual(new Uint8Array(await payload.blobs['public/picture.png'].arrayBuffer()),bytes);
});
