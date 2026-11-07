import type { SiteTemplatePreset, WebProjectFile } from './webStudioTypes';

/** Une scène géométrique originale, projetée en perspective sur canvas, sans CDN ni modèle externe. */
const SCENE_MARKUP = `<div class="nexus-scene" data-nexus-scene>
  <canvas aria-hidden="true"></canvas>
  <div class="nexus-scene-controls"><span>SCÈNE INTERACTIVE · GLISSEZ POUR TOURNER</span><button type="button" data-scene-toggle aria-pressed="false">Pause animation</button></div>
</div>`;

const SCENE_CSS = `
.nexus-scene{position:relative;min-height:360px;overflow:hidden;border-radius:28px;background:radial-gradient(circle at 50% 45%,var(--scene-glow,#294153),transparent 55%),#0b1019;color:#fff;isolation:isolate}
.nexus-scene canvas{display:block;width:100%;height:100%;position:absolute;inset:0;touch-action:pan-y;cursor:grab}
.nexus-scene canvas:active{cursor:grabbing}
.nexus-scene-controls{position:absolute;bottom:16px;left:18px;right:18px;display:flex;align-items:center;justify-content:space-between;gap:12px;font:600 10px/1.4 system-ui;letter-spacing:.12em;color:#dce8ef;pointer-events:none}
.nexus-scene-controls button{pointer-events:auto;border:1px solid #ffffff60;border-radius:99px;background:#101721;color:#fff;padding:8px 12px;font:inherit;letter-spacing:normal;cursor:pointer}
.nexus-scene-controls button:focus-visible{outline:3px solid #fff;outline-offset:3px}
@media(max-width:600px){.nexus-scene{min-height:300px}.nexus-scene-controls span{max-width:150px}}
`;

// Le script est livré avec le site, et reste utilisable hors ligne après export.
const SCENE_JS = `
;(() => {
  document.querySelectorAll('[data-nexus-scene]').forEach((scene) => {
    const canvas = scene.querySelector('canvas'), button = scene.querySelector('[data-scene-toggle]');
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx || !button) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let paused = reduced.matches, visible = true, frame = 0, dragging = false, lastX = 0, lastY = 0;
    let yaw = 0.45, pitch = -0.2, width = 0, height = 0;
    const points = [];
    // Sphère de points en 3 dimensions, avec projection perspective et profondeur.
    for (let lat = 0; lat <= 16; lat++) for (let lon = 0; lon < 32; lon++) {
      const a = Math.PI * lat / 16, b = Math.PI * 2 * lon / 32;
      points.push([Math.sin(a)*Math.cos(b), Math.cos(a), Math.sin(a)*Math.sin(b)]);
    }
    function syncButton() { button.textContent = paused ? 'Animer' : 'Pause animation'; button.setAttribute('aria-pressed', String(paused)); }
    function resize() {
      const rect = scene.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width; height = rect.height;
      canvas.width = Math.max(1, Math.round(width*dpr)); canvas.height = Math.max(1, Math.round(height*dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw();
    }
    function draw() {
      ctx.clearRect(0, 0, width, height);
      const scale = Math.min(width, height) * 0.36;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const projected = points.map(([x,y,z]) => {
        const rx=x*cy-z*sy, rz=x*sy+z*cy, ry=y*cp-rz*sp, depth=y*sp+rz*cp;
        const perspective=3.5/(3.5-depth);
        return {x:width/2+rx*scale*perspective,y:height/2+ry*scale*perspective,z:depth,p:perspective};
      }).sort((a,b) => a.z-b.z);
      for (const p of projected) {
        const opacity = Math.max(.12, (p.z+1.5)/2.8);
        ctx.beginPath(); ctx.arc(p.x,p.y,Math.max(1,2.8*p.p),0,Math.PI*2);
        ctx.fillStyle = 'rgba(170,230,220,' + opacity + ')'; ctx.fill();
      }
      ctx.beginPath(); ctx.ellipse(width/2,height/2,scale*1.36,scale*.32,-.32,0,Math.PI*2);
      ctx.strokeStyle='rgba(196,238,224,.55)'; ctx.lineWidth=1; ctx.stroke();
    }
    function tick() { frame=0; if (paused || !visible || document.hidden) return; yaw+=0.003; draw(); frame=requestAnimationFrame(tick); }
    function schedule() { if (!frame && !paused && visible && !document.hidden) frame=requestAnimationFrame(tick); }
    button.addEventListener('click', () => { paused=!paused; syncButton(); schedule(); });
    reduced.addEventListener('change', (e) => { paused=e.matches; syncButton(); schedule(); });
    canvas.addEventListener('pointerdown', (e) => { dragging=true; lastX=e.clientX; lastY=e.clientY; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (!dragging) return; yaw+=(e.clientX-lastX)*.01; pitch=Math.max(-1.4,Math.min(1.4,pitch+(e.clientY-lastY)*.01)); lastX=e.clientX; lastY=e.clientY; draw(); });
    canvas.addEventListener('pointerup', () => { dragging=false; });
    canvas.addEventListener('pointercancel', () => { dragging=false; });
    document.addEventListener('visibilitychange', schedule);
    if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { visible=entries[0].isIntersecting; schedule(); }).observe(scene);
    window.addEventListener('resize', resize);
    syncButton(); resize(); schedule();
  });
})();
`;

export function wantsImmersive3d(prompt: string): boolean {
  return /\b(?:3\s*d|three\.js|webgl|tridimensionnel(?:le)?|immersif\s+interactif)\b/i.test(prompt);
}

/** Ajoute la scène à la page d'accueil sans modifier les autres pages ni les ressources existantes. */
export function addImmersiveScene(files: WebProjectFile[]): WebProjectFile[] {
  const index = files.find(f => f.path === 'index.html');
  if (!index || index.content.includes('data-nexus-scene')) return files;
  const hero = /(<section\b[^>]*class=["'][^"']*\bhero\b[^"']*["'][^>]*>)/i;
  let html = index.content;
  if (hero.test(html)) html = html.replace(hero, `$1\n${SCENE_MARKUP}`);
  else if (/<\/main\s*>/i.test(html)) html = html.replace(/<\/main\s*>/i, `${SCENE_MARKUP}\n</main>`);
  else if (/<\/body\s*>/i.test(html)) html = html.replace(/<\/body\s*>/i, `${SCENE_MARKUP}\n</body>`);
  else html += SCENE_MARKUP;
  if (!/href=["'](?:\.\/)?style\.css(?:[?#][^"']*)?["']/i.test(html)) {
    const tag = '<link rel="stylesheet" href="style.css">';
    html = /<\/head\s*>/i.test(html) ? html.replace(/<\/head\s*>/i, `${tag}</head>`) : tag + html;
  }
  if (!/src=["'](?:\.\/)?script\.js(?:[?#][^"']*)?["']/i.test(html)) {
    const tag = '<script src="script.js" defer></script>';
    html = /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, `${tag}</body>`) : html + tag;
  }
  const css = files.find(f => f.path === 'style.css');
  const js = files.find(f => f.path === 'script.js');
  const result = files.map(f => {
    if (f === index) return { ...f, content: html };
    if (f === css) return { ...f, content: f.content + '\n' + SCENE_CSS + '\n.hero > .nexus-scene{max-width:1100px;margin:1.5rem auto;}' };
    if (f === js) return { ...f, content: f.content + '\n' + SCENE_JS };
    return f;
  });
  if (!css) result.push({ path: 'style.css', content: SCENE_CSS });
  if (!js) result.push({ path: 'script.js', content: SCENE_JS });
  return result;
}

const BASE_CSS = `
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--fg);font-family:system-ui,sans-serif}a{color:inherit}header,main,footer{max-width:1280px;margin:auto;padding-left:clamp(20px,5vw,72px);padding-right:clamp(20px,5vw,72px)}header{display:flex;justify-content:space-between;align-items:center;padding-top:26px;padding-bottom:26px;border-bottom:1px solid #ffffff24}header a{text-decoration:none}nav{display:flex;gap:24px;font-size:13px}.brand{font-weight:800;letter-spacing:.12em}.hero{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:5vw;padding:clamp(60px,10vw,140px) 0}.eyebrow{color:var(--accent);font-size:12px;letter-spacing:.18em;text-transform:uppercase;font-weight:700}h1{font-size:clamp(3rem,7vw,6.5rem);line-height:.98;letter-spacing:-.06em;margin:24px 0}h1 em{color:var(--accent);font-family:Georgia,serif;font-weight:400}.lead{color:var(--muted);font-size:1.1rem;line-height:1.7;max-width:480px}.cta{display:inline-block;background:var(--accent);color:#10161b;text-decoration:none;font-weight:700;padding:15px 22px;border-radius:99px;margin-top:20px}.nexus-scene{min-height:510px}.section{padding:80px 0;border-top:1px solid #ffffff24}.section h2{font-size:clamp(2rem,4vw,3.5rem);letter-spacing:-.04em}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.card{border:1px solid #ffffff24;padding:26px;border-radius:18px}.card p,.section p{color:var(--muted);line-height:1.7}footer{padding-top:30px;padding-bottom:40px;font-size:13px;color:var(--muted)}@media(max-width:760px){.hero{grid-template-columns:1fr}.nexus-scene{min-height:340px}.cards{grid-template-columns:1fr}nav{gap:12px}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
`;

type Variant = { id: string; title: string; category: SiteTemplatePreset['category']; tagline: string; heading: string; accent: string; description: string; bg: string; highlight: string; glow: string };
const VARIANTS: Variant[] = [
  { id:'3d_orbit', title:'Orbit — Studio immersif', category:'agency', tagline:'Studio créatif indépendant', heading:'Des idées qui prennent', accent:'une autre dimension.', description:'Un espace pour explorer des identités, des expériences et des histoires numériques.', bg:'#0b1019', highlight:'#b8f1d8', glow:'#22535b' },
  { id:'3d_specimen', title:'Specimen — Portfolio vivant', category:'portfolio', tagline:'Portfolio expérimental', heading:'La curiosité comme', accent:'point de départ.', description:'Une collection de projets, de recherches et de formes en mouvement.', bg:'#151118', highlight:'#f4b4a6', glow:'#684050' },
  { id:'3d_horizon', title:'Horizon — Produit interactif', category:'landing', tagline:'Une nouvelle perspective', heading:'Imaginez la suite,', accent:'ensemble.', description:'Une page de lancement conçue pour raconter votre produit autrement.', bg:'#101528', highlight:'#c9c6ff', glow:'#3a417b' },
];

function template(v: Variant): SiteTemplatePreset {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${v.title}</title><meta name="description" content="${v.description}"><link rel="stylesheet" href="style.css"></head><body>
<header><a class="brand" href="#top">${v.title.split(' — ')[0].toUpperCase()} / 03</a><nav aria-label="Navigation"><a href="#approche">Approche</a><a href="#contact">Contact</a></nav></header>
<main id="top"><section class="hero"><div><span class="eyebrow">${v.tagline}</span><h1>${v.heading} <em>${v.accent}</em></h1><p class="lead">${v.description}</p><a class="cta" href="#approche">Découvrir l’approche ↓</a></div>${SCENE_MARKUP}</section>
<section id="approche" class="section"><span class="eyebrow">01 / Notre approche</span><h2>Donner du relief aux idées.</h2><div class="cards"><article class="card"><h3>Explorer</h3><p>Imaginer un univers qui reflète votre projet et ses ambitions.</p></article><article class="card"><h3>Créer</h3><p>Composer une expérience visuelle et interactive accessible sur tous les écrans.</p></article><article class="card"><h3>Partager</h3><p>Faire vivre votre histoire, de la première visite aux prochaines étapes.</p></article></div></section>
<section id="contact" class="section"><span class="eyebrow">02 / À vous de jouer</span><h2>Une idée à faire grandir ?</h2><p>Personnalisez cette page avec votre histoire et vos coordonnées dans le studio.</p><a class="cta" href="#top">Retour en haut ↑</a></section></main><footer>${v.title.split(' — ')[0]} · Un modèle à personnaliser</footer><script src="script.js" defer></script></body></html>`;
  return { id:v.id, title:v.title, category:v.category, description:'Page immersive avec scène 3D géométrique interactive, sans dépendance externe. À personnaliser.', badge:'3D interactive', gradient:'from-teal-500/20 to-indigo-500/10', icon:'Sparkles', tags:['3D','Interactif','Canvas','Responsive'], theme:'dark', prompt:`${v.tagline} avec scène 3D interactive`, defaultFiles:[{path:'index.html',content:html},{path:'style.css',content:`:root{--bg:${v.bg};--fg:#f7f8fa;--muted:#bac5ca;--accent:${v.highlight};--scene-glow:${v.glow}}\n`+BASE_CSS+SCENE_CSS},{path:'script.js',content:SCENE_JS}] };
}
export const IMMERSIVE_3D_TEMPLATES = VARIANTS.map(template);
