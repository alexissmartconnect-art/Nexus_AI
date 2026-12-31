/**
 * Lot C — effets avancés optionnels des sites « Service local pro ».
 * Règles : désactivés par défaut ; bibliothèques chargées depuis jsDelivr (versions figées + SRI)
 * uniquement quand le bloc arrive à l'écran (IntersectionObserver) ou au clic ;
 * coupés par prefers-reduced-motion ; repli statique toujours présent ; aucune dépendance payante.
 */
import type { LocalProPlan } from './localProSite';

export interface SiteEffects {
  gsap?: boolean;
  lenis?: boolean;
  lottie?: boolean;
  three?: boolean;
  splineUrl?: string;
  riveUrl?: string;
  parallax?: boolean;
  horizontal?: boolean;
  modelUrl?: string;
  panoramaUrl?: string;
  cursor?: boolean;
  textReveal?: boolean;
  aurora?: boolean;
  grain?: boolean;
  astroExport?: boolean;
}

/** Bibliothèques figées (jsDelivr) avec empreinte SRI calculée le 31/12/2026 depuis les fichiers officiels npm (servis tels quels par jsDelivr). */
export const CDN = {
  gsap: { src: 'https://cdn.jsdelivr.net/npm/gsap@3.15.1/dist/gsap.min.js', sri: 'sha384-3vCAhD+a3BOliP3QqjQINn6ZWiZxoqu0WFxX5ZQZgqekDZuSb1mJBrrLMmu94H8f' },
  st: { src: 'https://cdn.jsdelivr.net/npm/gsap@3.15.1/dist/ScrollTrigger.min.js', sri: 'sha384-H2WL1iy/jKQQ7MTHU2hskZKNHTYWWD/KgKE1vCNnaWY8An2ESTh23KN/fTp8XS3j' },
  lenis: { src: 'https://cdn.jsdelivr.net/npm/lenis@1.3.32/dist/lenis.min.js', sri: 'sha384-RQrdVij4tV17GVCNldm7ZbzebBRU7iihAQXwoA4F85FcNnzI8ONL7CQz4U/GWj1D' },
  lottie: { src: 'https://cdn.jsdelivr.net/npm/lottie-web@5.13.0/build/player/lottie_light.min.js', sri: 'sha384-Gr3FGWSrOz4fzm9bvrWwhuQH87JMUCLlOTaHhpddbnlHHWCZPxMeQ3KUPsomzIii' },
  three: { src: 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js', sri: 'sha384-9vh2m9jxTBz7Nzrn3F+w6G9U6cEKYWz38+lP7eUnwU1v/P+0IOKINWHo2k8Q4SnX', module: true },
  rive: { src: 'https://cdn.jsdelivr.net/npm/@rive-app/canvas@2.61.0/rive.js', sri: 'sha384-zf1R2eu9vW/7HPtc0oXGe8sjrWN0/O76ybLt4emO+xNimvmTMGiwIc68FYIKYaoo' },
  mv: { src: 'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.4.0/dist/model-viewer.min.js', sri: 'sha384-wjsPzEO+lXOf7d9csIDfAQpPt2OKuUU3m0K9qsdKIuzX4N8czSF6hdh23eAbZa3p', module: true },
  pano: { src: 'https://cdn.jsdelivr.net/npm/pannellum@2.5.7/build/pannellum.js', sri: 'sha384-ynERiwwVeRMDw4sOcewUSlt3GqiEr7HYphSk4Hh0iDivZBoXpRf7nC6ULoJ9mSxc' },
  panoCss: { src: 'https://cdn.jsdelivr.net/npm/pannellum@2.5.7/build/pannellum.css', sri: 'sha384-r9OnhfpOsYbUcBsiA2HDe+U8gpr4hjc6k0a3ClCY7/U6QYh+MugK4+LiX0fHWFpH' },
} as const;

/** Libellés + avertissements de poids (affichés dans le studio). */
export const EFFECT_INFO: Record<Exclude<keyof SiteEffects, 'astroExport'>, { label: string; weight: string }> = {
  gsap: { label: 'Animations scénarisées (GSAP + ScrollTrigger)', weight: '+116 ko (≈45 ko compressé)' },
  lenis: { label: 'Défilement fluide (Lenis)', weight: '+14 ko' },
  lottie: { label: 'Animation Lottie', weight: '+170 ko, peut ralentir le mobile' },
  three: { label: 'Fond 3D WebGL (Three.js)', weight: '+675 ko en module ESM, chargé à la demande — peut ralentir le mobile et le référencement' },
  splineUrl: { label: 'Scène 3D Spline', weight: '1 à 3 Mo, chargée seulement au clic' },
  riveUrl: { label: 'Animation Rive (.riv)', weight: '+220 ko + moteur WASM ≈ 1 Mo' },
  parallax: { label: 'Parallaxe multi-couches', weight: 'CSS seul, ≈1 ko' },
  horizontal: { label: 'Défilement horizontal épinglé', weight: 'CSS seul, ≈1 ko (GSAP si activé)' },
  modelUrl: { label: 'Produit en 3D (<model-viewer>)', weight: '+935 ko + le modèle, chargé à l’écran' },
  panoramaUrl: { label: 'Visite 360° (Pannellum)', weight: '+66 ko + l’image, chargée au clic' },
  cursor: { label: 'Curseur personnalisé', weight: '≈1 ko, souris uniquement' },
  textReveal: { label: 'Titres révélés au défilement', weight: 'CSS seul' },
  aurora: { label: 'Dégradé aurore animé', weight: 'CSS seul' },
  grain: { label: 'Grain photo léger', weight: 'CSS seul, ≈1 ko' },
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function httpsUrl(u: string | undefined, host?: RegExp, ext?: RegExp): string | null {
  if (!u) return null;
  try {
    const url = new URL(u.trim());
    if (url.protocol !== 'https:') return null;
    if (host && !host.test(url.hostname)) return null;
    if (ext && !ext.test(url.pathname)) return null;
    return url.toString();
  } catch { return null; }
}
/** Seules les scènes publiées « my.spline.design » (iframe) sont acceptées. */
export const safeSplineUrl = (u?: string) => httpsUrl(u, /^my\.spline\.design$/i);
export const safeRiveUrl = (u?: string) => httpsUrl(u, undefined, /\.riv$/i);
export const safeModelUrl = (u?: string) => httpsUrl(u, undefined, /\.(glb|gltf)$/i);
export const safePanoUrl = (u?: string) => httpsUrl(u, undefined, /\.(jpe?g|png|webp)$/i);

/** Options effectivement actives après validation des URL. */
export function activeEffects(e: SiteEffects = {}) {
  return {
    gsap: !!e.gsap, lenis: !!e.lenis, lottie: !!e.lottie, three: !!e.three, parallax: !!e.parallax, horizontal: !!e.horizontal,
    cursor: !!e.cursor, textReveal: !!e.textReveal, aurora: !!e.aurora, grain: !!e.grain, astroExport: !!e.astroExport,
    spline: safeSplineUrl(e.splineUrl), rive: safeRiveUrl(e.riveUrl), model: safeModelUrl(e.modelUrl), pano: safePanoUrl(e.panoramaUrl),
  };
}
export type ActiveEffects = ReturnType<typeof activeEffects>;
export const anyEffect = (a: ActiveEffects) => Object.entries(a).some(([k, v]) => k !== 'astroExport' && !!v);
const needsJs = (a: ActiveEffects) => a.gsap || a.lenis || a.lottie || a.three || a.cursor || a.horizontal || !!(a.spline || a.rive || a.model || a.pano);

/** Animation Lottie originale (cercles pulsés), créée pour Nexus — domaine public (CC0). */
export function lottieJson(accent: string): string {
  const h = accent.replace('#', '');
  const c = [0, 2, 4].map((i) => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3));
  const E = { i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } };
  const tr = { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } };
  const gr = (items: unknown[]) => [{ ty: 'gr', it: [...items, tr] }];
  const ring = (delay: number) => ({
    ty: 4, nm: 'ring', ind: 1, sr: 1, ao: 0, ip: 0, op: 120, st: 0, ks: { o: { a: 1, k: [{ t: delay, s: [90], ...E }, { t: delay + 60, s: [0] }] }, p: { a: 0, k: [100, 100] }, a: { a: 0, k: [0, 0] }, s: { a: 1, k: [{ t: delay, s: [20, 20], ...E }, { t: delay + 60, s: [100, 100] }] }, r: { a: 0, k: 0 } },
    shapes: gr([{ ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [160, 160] } }, { ty: 'st', c: { a: 0, k: [...c, 1] }, o: { a: 0, k: 100 }, w: { a: 0, k: 6 } }]),
  });
  const dot = { ty: 4, nm: 'dot', ind: 1, sr: 1, ao: 0, ip: 0, op: 120, st: 0, ks: { o: { a: 0, k: 100 }, p: { a: 0, k: [100, 100] }, a: { a: 0, k: [0, 0] }, s: { a: 1, k: [{ t: 0, s: [100, 100], ...E }, { t: 60, s: [80, 80], ...E }, { t: 120, s: [100, 100] }] }, r: { a: 0, k: 0 } }, shapes: gr([{ ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [40, 40] } }, { ty: 'fl', c: { a: 0, k: [...c, 1] }, o: { a: 0, k: 100 } }]) };
  return JSON.stringify({ v: '5.7.4', fr: 60, ip: 0, op: 120, w: 200, h: 200, nm: 'nexus-pulse', ddd: 0, assets: [], layers: [dot, ring(0), ring(40)] });
}

/** Modifie l'en-tête du hero (couches parallaxe, canvas WebGL) — le hero d'origine reste le repli. */
export function heroLayers(a: ActiveEffects): string {
  let s = '';
  if (a.three) s += '<canvas class="fx-three" data-fx="three" aria-hidden="true"></canvas>';
  if (a.parallax) s += '<div class="fx-parallax" aria-hidden="true"><i class="l1"></i><i class="l2"></i><i class="l3"></i></div>';
  if (a.aurora) s += '<div class="fx-aurora" aria-hidden="true"></div>';
  return s;
}

/** Sections ajoutées avant le contact. */
export function effectSections(p: LocalProPlan, a: ActiveEffects): string {
  const out: string[] = [];
  if (a.horizontal) out.push(`  <section id="parcours" class="section fx-hscroll" aria-labelledby="parcours-title">
    <div class="fx-hs-sticky"><div class="container"><p class="kicker mono">Parcours</p><h2 id="parcours-title">Votre projet, <em>étape par étape.</em></h2></div>
    <ol class="fx-hs-track">${p.steps.map((s, i) => `<li class="fx-hs-card"><span class="step-num">${i + 1}</span><h3>${esc(s.title)}</h3><p>${esc(s.description)}</p></li>`).join('')}</ol></div>
  </section>`);
  const media: string[] = [];
  if (a.lottie) media.push(`<figure class="fx-box"><div class="fx-lottie" data-fx="lottie" data-src="fx/anim.json"><svg viewBox="0 0 200 200" class="fx-fallback" aria-hidden="true"><circle cx="100" cy="100" r="20" fill="${p.accent}"/><circle cx="100" cy="100" r="60" fill="none" stroke="${p.accent}" stroke-width="4" opacity=".4"/></svg></div><figcaption>Toujours disponible pour vous</figcaption></figure>`);
  if (a.rive) media.push(`<figure class="fx-box"><canvas class="fx-rive" data-fx="rive" data-src="${esc(a.rive)}" width="400" height="300" aria-label="Animation"></canvas><noscript>Animation indisponible sans JavaScript.</noscript><figcaption>Animation</figcaption></figure>`);
  if (a.model) media.push(`<figure class="fx-box"><div class="fx-model" data-fx="model" data-src="${esc(a.model)}"><p class="fx-fallback">Aperçu 3D du produit (chargement à l’affichage)</p></div><figcaption>Faites pivoter le produit</figcaption></figure>`);
  if (a.spline) media.push(`<figure class="fx-box"><div class="fx-spline" data-src="${esc(a.spline)}"><button type="button" class="btn btn-primary" data-fx="spline">Afficher la scène 3D</button><p class="muted">Scène interactive (1 à 3 Mo)</p></div><figcaption>Scène 3D</figcaption></figure>`);
  if (a.pano) media.push(`<figure class="fx-box"><div class="fx-pano" id="fx-pano" data-src="${esc(a.pano)}" style="background-image:url('${esc(a.pano)}')"><button type="button" class="btn btn-primary" data-fx="pano">Lancer la visite 360°</button></div><figcaption>Visite virtuelle</figcaption></figure>`);
  if (media.length) out.push(`  <section id="immersion" class="section" aria-labelledby="immersion-title">
    <div class="container"><p class="kicker mono">Immersion</p><h2 id="immersion-title">Découvrez-nous <em>autrement.</em></h2>
    <div class="fx-grid">${media.join('')}</div></div>
  </section>`);
  return out.join('\n\n');
}

export function bodyClasses(a: ActiveEffects): string {
  return [a.gsap && 'fx-gsap', a.lenis && 'fx-lenis', a.cursor && 'fx-cursor-on', a.textReveal && 'fx-textreveal', a.grain && 'fx-grain', a.aurora && 'fx-aurora-on'].filter(Boolean).join(' ');
}

export function lotCCss(a: ActiveEffects): string {
  if (!anyEffect(a)) return '';
  let c = '\n/* Lot C — effets avancés */\n.fx-grid{display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}.fx-box{margin:0;border:1px solid var(--line,#8883);border-radius:var(--radius,16px);overflow:hidden;background:var(--surface,#8881)}.fx-box>div,.fx-box>canvas{width:100%;aspect-ratio:4/3;display:grid;place-items:center;text-align:center}.fx-box figcaption{padding:.6rem 1rem;font-size:.85rem;opacity:.75}.fx-fallback{max-width:60%;opacity:.8}.fx-box iframe,.fx-box model-viewer{width:100%;height:100%;border:0}.fx-pano{background-size:cover;background-position:center}\n';
  if (a.gsap) c += 'html.fx-gsap-run .reveal{opacity:1;transform:none;animation:none;transition:none}\n';
  if (a.three) c += '.hero{position:relative}.fx-three{position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;opacity:.55}.hero>.container{position:relative;z-index:1}\n';
  if (a.parallax) c += '.hero{position:relative;overflow:hidden}.fx-parallax{position:absolute;inset:-10% 0;pointer-events:none;z-index:0}.fx-parallax i{position:absolute;border-radius:50%;filter:blur(40px);background:var(--accent);opacity:.18}.fx-parallax .l1{width:40vw;height:40vw;left:-10vw;top:10%}.fx-parallax .l2{width:25vw;height:25vw;right:5vw;top:30%;opacity:.12}.fx-parallax .l3{width:15vw;height:15vw;left:40%;bottom:0;opacity:.1}\n@media (prefers-reduced-motion:no-preference){@supports (animation-timeline:scroll()){.fx-parallax i{animation:fx-par linear both;animation-timeline:scroll()}.fx-parallax .l2{animation-name:fx-par2}.fx-parallax .l3{animation-name:fx-par3}}}@keyframes fx-par{to{transform:translateY(30vh)}}@keyframes fx-par2{to{transform:translateY(-20vh)}}@keyframes fx-par3{to{transform:translateY(50vh)}}\n';
  if (a.aurora) c += '.fx-aurora{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.35;background:radial-gradient(40% 50% at 20% 30%,var(--accent),transparent 70%),radial-gradient(35% 45% at 80% 20%,#7c5cff,transparent 70%),radial-gradient(40% 50% at 60% 80%,#00c2a8,transparent 70%);filter:blur(30px);background-size:200% 200%}@media (prefers-reduced-motion:no-preference){.fx-aurora{animation:fx-aur 18s ease-in-out infinite alternate}}@keyframes fx-aur{to{background-position:100% 100%}}\n';
  if (a.grain) c += '.fx-grain::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:9999;opacity:.06;background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'.9\' numOctaves=\'2\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/%3E%3C/svg%3E")}\n';
  if (a.textReveal) c += '@media (prefers-reduced-motion:no-preference){@supports (animation-timeline:view()){.fx-textreveal h2{animation:fx-tr linear both;animation-timeline:view();animation-range:entry 0% cover 35%}}}@keyframes fx-tr{from{clip-path:inset(0 100% 0 0);opacity:.2}to{clip-path:inset(0 0 0 0);opacity:1}}\n';
  if (a.cursor) c += '.fx-cursor{position:fixed;left:0;top:0;width:28px;height:28px;margin:-14px 0 0 -14px;border:2px solid var(--accent);border-radius:50%;pointer-events:none;z-index:10000;transition:width .2s,height .2s,margin .2s;mix-blend-mode:difference}.fx-cursor.big{width:56px;height:56px;margin:-28px 0 0 -28px}\n';
  if (a.horizontal) c += '.fx-hs-track{display:flex;gap:1.5rem;list-style:none;padding:1rem 5vw;margin:0;overflow-x:auto;scroll-snap-type:x mandatory}.fx-hs-card{flex:0 0 min(80vw,420px);scroll-snap-align:start;padding:2rem;border:1px solid var(--line,#8883);border-radius:var(--radius,16px);background:var(--surface,#8881)}\n@media (prefers-reduced-motion:no-preference) and (min-width:800px){@supports (animation-timeline:view()){.fx-hscroll{height:300vh;view-timeline:--fxhs block}.fx-hs-sticky{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;justify-content:center;overflow:hidden}.fx-hs-track{overflow:visible;width:max-content;animation:fx-hs linear both;animation-timeline:--fxhs;animation-range:contain 0% contain 100%}}}@keyframes fx-hs{to{transform:translateX(calc(-100% + 90vw))}}\n';
  return c;
}

/** Script des effets : ne contient que le code des options actives. */
export function lotCJs(a: ActiveEffects): string | null {
  if (!needsJs(a)) return null;
  const libs: Record<string, unknown> = {};
  const use = (k: keyof typeof CDN) => { libs[k] = CDN[k]; };
  if (a.gsap || a.horizontal) { if (a.gsap) { use('gsap'); use('st'); } }
  if (a.lenis) use('lenis');
  if (a.lottie) use('lottie');
  if (a.three) use('three');
  if (a.rive) use('rive');
  if (a.model) use('mv');
  if (a.pano) { use('pano'); use('panoCss'); }
  const parts: string[] = [];
  parts.push(`/* Effets avancés (lot C) — chargés à la demande depuis jsDelivr (SRI). */
(function(){'use strict';
var RM=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
var BASE=(document.currentScript&&document.currentScript.src)||location.href;
var LIBS=${JSON.stringify(libs)};var C={};
function load(k){if(C[k])return C[k];var l=LIBS[k];C[k]=new Promise(function(ok,ko){var css=/\\.css$/.test(l.src);var e=document.createElement(css?'link':'script');if(css){e.rel='stylesheet';e.href=l.src;}else{e.src=l.src;if(l.module)e.type='module';}e.integrity=l.sri;e.crossOrigin='anonymous';e.onload=ok;e.onerror=ko;document.head.appendChild(e);});return C[k];}
function seen(el,fn){if(!el)return;if(!('IntersectionObserver' in window)){fn();return;}var io=new IntersectionObserver(function(es){if(es[0].isIntersecting){io.disconnect();fn();}},{rootMargin:'200px'});io.observe(el);}
function $(s){return document.querySelector(s);}`);
  if (a.lenis) parts.push(`if(!RM)load('lenis').then(function(){var l=new window.Lenis({autoRaf:true});window.__lenis=l;}).catch(function(){});`);
  if (a.gsap) parts.push(`if(!RM)seen($('#main .section'),function(){Promise.all([load('gsap'),load('st')]).then(function(){document.documentElement.classList.add('fx-gsap-run');var g=window.gsap;g.registerPlugin(window.ScrollTrigger);if(window.__lenis)window.__lenis.on('scroll',window.ScrollTrigger.update);g.utils.toArray('#main .section .container').forEach(function(c){g.from(c.children,{y:40,opacity:0,duration:.8,stagger:.08,ease:'power2.out',scrollTrigger:{trigger:c,start:'top 85%'}});});${a.horizontal ? `if(!(window.CSS&&CSS.supports('animation-timeline:view()'))&&innerWidth>=800){var t=$('.fx-hs-track');if(t){t.style.overflow='visible';t.style.width='max-content';g.to(t,{x:function(){return -(t.scrollWidth-innerWidth*0.9);},ease:'none',scrollTrigger:{trigger:'.fx-hscroll',pin:true,scrub:1,end:function(){return '+='+t.scrollWidth;}}});}}` : ''}}).catch(function(){});});`);
  if (a.lottie) parts.push(`var lo=$('[data-fx="lottie"]');seen(lo,function(){load('lottie').then(function(){lo.innerHTML='';window.lottie.loadAnimation({container:lo,renderer:'svg',loop:!RM,autoplay:!RM,path:new URL(lo.dataset.src,BASE).href});}).catch(function(){});});`);
  if (a.three) parts.push(`var cv=$('[data-fx="three"]');var gl=false;try{gl=!!document.createElement('canvas').getContext('webgl');}catch(e){}
if(cv&&(RM||!gl))cv.remove();else seen(cv,function(){load('three').then(function(){return import(LIBS.three.src);}).then(function(T){var r=new T.WebGLRenderer({canvas:cv,alpha:true,antialias:false});r.setPixelRatio(Math.min(devicePixelRatio,1.5));var s=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.1,100);cam.position.z=6;var n=innerWidth<700?600:1500,pos=new Float32Array(n*3);for(var i=0;i<n*3;i++)pos[i]=(Math.random()-.5)*14;var geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));var col=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#888';var pts=new T.Points(geo,new T.PointsMaterial({color:new T.Color(col),size:.05}));s.add(pts);function size(){var w=cv.clientWidth,h=cv.clientHeight;r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();}size();addEventListener('resize',size);var vis=true;new IntersectionObserver(function(e){vis=e[0].isIntersecting;}).observe(cv);(function f(){requestAnimationFrame(f);if(!vis||document.hidden)return;pts.rotation.y+=.0008;pts.rotation.x+=.0003;r.render(s,cam);})();}).catch(function(){cv.remove();});});`);
  if (a.rive) parts.push(`var rv=$('[data-fx="rive"]');seen(rv,function(){load('rive').then(function(){new window.rive.Rive({src:rv.dataset.src,canvas:rv,autoplay:!RM});}).catch(function(){});});`);
  if (a.model) parts.push(`var mv=$('[data-fx="model"]');seen(mv,function(){load('mv').then(function(){var m=document.createElement('model-viewer');m.setAttribute('src',mv.dataset.src);m.setAttribute('camera-controls','');m.setAttribute('loading','lazy');if(!RM)m.setAttribute('auto-rotate','');m.setAttribute('alt','Produit en 3D');mv.innerHTML='';mv.appendChild(m);}).catch(function(){});});`);
  if (a.spline) parts.push(`var sb=$('[data-fx="spline"]');if(sb)sb.addEventListener('click',function(){var w=sb.parentNode,f=document.createElement('iframe');f.src=w.dataset.src;f.title='Scène 3D';f.loading='lazy';f.setAttribute('allow','fullscreen');w.innerHTML='';w.appendChild(f);});`);
  if (a.pano) parts.push(`var pb=$('[data-fx="pano"]');if(pb)pb.addEventListener('click',function(){Promise.all([load('panoCss'),load('pano')]).then(function(){var w=$('#fx-pano');w.innerHTML='';window.pannellum.viewer('fx-pano',{type:'equirectangular',panorama:w.dataset.src,autoLoad:true,autoRotate:RM?0:-2});}).catch(function(){});});`);
  if (a.cursor) parts.push(`if(!RM&&matchMedia('(pointer:fine)').matches){var cu=document.createElement('div');cu.className='fx-cursor';cu.setAttribute('aria-hidden','true');document.body.appendChild(cu);addEventListener('mousemove',function(e){cu.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)';},{passive:true});document.addEventListener('mouseover',function(e){cu.classList.toggle('big',!!e.target.closest('a,button'));});}`);
  parts.push('})();\n');
  return parts.join('\n');
}

/** Export Astro minimal : layout commun + une page .astro par page HTML, ressources dans public/. */
export function astroFiles(files: Record<string, string>, siteName: string): Record<string, string> {
  const out: Record<string, string> = {};
  const html = Object.keys(files).filter((k) => k.endsWith('.html') && !k.includes('/'));
  const any = files['index.html'] || '';
  const headInner = (any.match(/<head>([\s\S]*?)<\/head>/)?.[1] || '').replace(/<title>[\s\S]*?<\/title>|<meta name="description"[^>]*>|<link rel="canonical"[^>]*>|<meta property="og:(title|description|url)"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '').replace(/<script>([\s\S]*?)<\/script>/g, '<script is:inline>$1</script>');
  const fix = (s: string) => s.replace(/(href|src)="(?!https?:|#|mailto:|tel:|data:|\/)([^"]*)"/g, (_m, a, u) => `${a}="/${u.replace(/^index\.html/, '').replace(/\.html(#|$)/, '/$1')}"`);
  out['astro/package.json'] = JSON.stringify({ name: siteName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site', type: 'module', private: true, scripts: { dev: 'astro dev', build: 'astro build', preview: 'astro preview' }, dependencies: { astro: '^5.0.0' } }, null, 2);
  out['astro/astro.config.mjs'] = `import { defineConfig } from 'astro/config';\n// Sortie 100 % statique (dist/), compatible Hostinger.\nexport default defineConfig({ build: { format: 'directory' } });\n`;
  out['astro/README.md'] = `# ${siteName} — version Astro\n\nnpm install && npm run build → dossier dist/ à envoyer sur l'hébergeur.\n\nLimites : export minimal (layout + pages). Les pages du blog et /en/ ne sont pas converties ; formulaire PHP à copier à part (public/contact.php). Pas de variante Tailwind compilée (le site utilise déjà son propre CSS).\n`;
  out['astro/src/layouts/Base.astro'] = `---\nconst { title, description, jsonld } = Astro.props;\n---\n${fix((any.match(/^[\s\S]*?<head>/)?.[0] || '<!DOCTYPE html><html lang="fr"><head>'))}\n<title>{title}</title>\n<meta name="description" content={description}>\n<link rel="canonical" href={Astro.url.href}>\n{jsonld && <script type="application/ld+json" set:html={jsonld} />}\n${fix(headInner)}</head>\n<slot />\n</html>\n`;
  for (const k of html) {
    const src = files[k];
    const title = (src.match(/<title>([\s\S]*?)<\/title>/)?.[1] || siteName).replace(/`/g, '');
    const desc = (src.match(/<meta name="description" content="([^"]*)"/)?.[1] || '').replace(/`/g, '');
    const ld = src.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    const body = fix(src.match(/<body[\s\S]*<\/body>/)?.[0] || '').split(/(<script[\s\S]*?<\/script>)/).map((seg) => (seg.startsWith('<script') ? seg.replace(/^<script/, '<script is:inline') : seg.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;'))).join('');
    const name = k === 'index.html' ? 'index' : k.replace(/\.html$/, '');
    out[`astro/src/pages/${name}.astro`] = `---\nimport Base from '../layouts/Base.astro';\n${ld ? `const jsonld = ${JSON.stringify(ld)};\n` : 'const jsonld = undefined;\n'}---\n<Base title={${JSON.stringify(title)}} description={${JSON.stringify(desc)}} jsonld={jsonld}>\n${body}\n</Base>\n`;
  }
  for (const k of Object.keys(files)) if (!k.endsWith('.html') && !k.includes('/') ) out[`astro/public/${k}`] = files[k];
  if (files['fx/anim.json']) out['astro/public/fx/anim.json'] = files['fx/anim.json'];
  return out;
}
