export type PreviewOutcome = { state: 'preparing' | 'ready' | 'error'; message?: string };
export function previewOutcomeFromMessage(event: {source: unknown; origin: string; data: unknown}, source: unknown, session: string, origin: string): PreviewOutcome | null {
  if (!source || event.source !== source || (event.origin !== 'null' && event.origin !== origin)) return null;
  const d = event.data;
  if (!d || typeof d !== 'object' || !('type' in d) || d.type !== 'NX_PREVIEW_STATE' || !('session' in d) || d.session !== session || !('state' in d)) return null;
  if (d.state !== 'ready' && d.state !== 'error') return null;
  return {state:d.state, message:'message' in d && typeof d.message === 'string' ? d.message.slice(0,400) : undefined};
}
/** Per-document session; stale frame messages never validate another revision. */
export function previewLifecycleScript(session: string, react: boolean): string {
  return `<script>(function(){
var failed=false;
function send(state,message){parent.postMessage({type:'NX_PREVIEW_STATE',session:${JSON.stringify(session)},state:state,message:String(message||'').slice(0,400)},'*');}
function fail(message){failed=true;send('error',message);}
window.addEventListener('error',function(e){if(e.message)fail(e.message);else if(e.target&&e.target.tagName==='SCRIPT')fail('Dépendance JavaScript impossible à charger.');},true);
window.addEventListener('unhandledrejection',function(e){fail(e.reason&&e.reason.message||'Erreur asynchrone du site');});
var original=console.error;console.error=function(){fail(Array.from(arguments).map(String).join(' '));original.apply(console,arguments);};
window.addEventListener('load',function(){var deadline=Date.now()+29000;requestAnimationFrame(function(){requestAnimationFrame(function check(){
if(failed)return;
var root=${react ? "document.getElementById('root')" : 'document.body'};
if(!root||!root.children.length&&!root.textContent.trim()){if(Date.now()<deadline){requestAnimationFrame(check);return;}fail('Aperçu vide : aucun contenu monté après attente.');return;}
send('ready','Premier rendu reçu. Le fonctionnement complet reste à vérifier.');
});});});
})();</script>`;
}
