/**
 * Dossier Renseignement — exports professionnels.
 * Markdown · JSON structuré · planche PNG 1200×1600 (html2canvas) · PDF/impression système.
 */

import html2canvas from 'html2canvas';
import type { DossierData } from './types';
import { countWords } from './generate';
import { VOICEOFF_MAX_WORDS, VOICEOFF_MIN_WORDS } from './constants';

const fmtCm = (n: number | null) => (n == null ? '—' : `${Math.round(n)} cm`);
const fmtKg = (n: number | null, kind: string) => (n == null ? '—' : `${Math.round(n)} kg (${kind})`);
const entityLabel = (d: DossierData) => (d.entityType === 'fictional' ? 'Personnage de fiction (canon)' : 'Personne réelle (sources publiques)');

/** Markdown complet, structuré et lisible hors application. */
export function dossierToMarkdown(d: DossierData): string {
  const words = countWords(d.voiceOff.script);
  const legalSection = (title: string, entries: DossierData['legal']['proven'], empty: string) => {
    if (!entries.length) return `### ${title}\n\n_${empty}_\n`;
    return `### ${title}\n\n${entries
      .map((e) => `- **${e.title}** — ${e.detail}${e.nuance ? `\n  - *Nuance :* ${e.nuance}` : ''}`)
      .join('\n')}\n`;
  };

  return `# 🗄️ DOSSIER DE RENSEIGNEMENT — ${d.fullName}

> ${d.title}
> ${d.identityLine}

**Type :** ${entityLabel(d)}
**Généré le :** ${new Date(d.generatedAt).toLocaleString('fr-FR')} · **Moteur :** ${d.generatedBy}
**Protocole d'objectivité :** ${d.objectivityNote}

---

## 1 & 2 — CARTE SUPÉRIEURE · BIOMÉTRIE & PSYCHOLOGIE

### 🧬 Biométrie
| Donnée | Valeur |
|---|---|
| Taille | ${fmtCm(d.biometrics.heightCm)} |
| Poids | ${fmtKg(d.biometrics.weightKg, d.biometrics.weightKind)} |
| Contexte de mensuration | ${d.biometrics.measurementContext} |
| Corpulence | ${d.biometrics.build} |
| Posture | ${d.biometrics.posture} |
| Signes distinctifs | ${d.biometrics.distinctiveSigns} |

### 🧠 Profil psychologique dominant
- **Profil :** ${d.psychology.dominantProfile}
- **Courant philosophique :** ${d.psychology.philosophicalCurrent}
- **Tempérament :** ${d.psychology.temperament.join(', ') || '—'}
- **Moteurs :** ${d.psychology.motivators.join(', ') || '—'}

**Traduction dans les actes :**
${d.psychology.translationInActs}

---

## 3 — CARTE LATÉRALE GAUCHE · 4 COMPÉTENCES / 100

${d.skills.map((s) => `- **${s.name}** — ${s.score}/100\n  - Impact : ${s.impact}`).join('\n')}

---

## 4 — CARTE LATÉRALE DROITE · FORCES, FAILLES & ACCOMPLISSEMENTS

### ✅ Forces (max 3)
${d.strengths.map((s) => `- ${s}`).join('\n')}

### ⚠️ Failles (max 3)
${d.weaknesses.map((s) => `- ${s}`).join('\n')}

### 🏆 Accomplissements à impact mesurable
${d.accomplishments.map((a) => `- **${a.label}**${a.metric ? ` — ${a.metric}` : ''}${a.year ? ` (${a.year})` : ''}`).join('\n')}

---

## 5 — CARTE INFÉRIEURE · CLOISONNEMENT JURIDIQUE

${legalSection('[PROUVÉ / CONDAMNÉ]', d.legal.proven, 'Aucun fait juridiquement établi dans les sources publiques.')}
${legalSection('[EN COURS]', d.legal.ongoing, 'Aucune procédure en cours connue.')}
${legalSection('[NON PROUVÉ / FORTE SUSPICION]', d.legal.unproven, 'Aucune allégation sérieuse non établie.')}

---

## 6 — SCRIPT VOIX OFF (≈ 50 s · rotation Face → Profil → Arrière → Dessus)

### Script complet (${words} mots — cible ${VOICEOFF_MIN_WORDS}–${VOICEOFF_MAX_WORDS})
${d.voiceOff.script}

### Déroulé synchronisé
- **FACE (0–12,5 s) :** ${d.voiceOff.beats.face}
- **PROFIL (12,5–25 s) :** ${d.voiceOff.beats.profile}
- **ARRIÈRE (25–37,5 s) :** ${d.voiceOff.beats.back}
- **DESSUS (37,5–50 s) :** ${d.voiceOff.beats.top}

---

_Portrait et vidéo générés par IA — reconstruction artistique, pas une archive photographique réelle. Fiche produite par le Studio Nexus — Dossier Renseignement._
`;
}

/**
 * Fiche en texte brut (sans Markdown) — idéale pour coller dans un post, un chat
 * ou un champ texte (« Copier la fiche »).
 */
export function dossierToPlainText(d: DossierData): string {
  const L: string[] = [];
  const sep = '----------------------------------------';
  L.push(`DOSSIER DE RENSEIGNEMENT — ${d.fullName}`);
  L.push(d.title);
  L.push(d.identityLine);
  L.push(`Type : ${entityLabel(d)}`);
  L.push(sep);
  L.push('BIOMÉTRIE');
  L.push(`Taille : ${fmtCm(d.biometrics.heightCm)} · Poids : ${fmtKg(d.biometrics.weightKg, d.biometrics.weightKind)} · Corpulence : ${d.biometrics.build}`);
  L.push(`Posture : ${d.biometrics.posture} · Signes distinctifs : ${d.biometrics.distinctiveSigns}`);
  L.push(`Mensuration : ${d.biometrics.measurementContext}`);
  L.push('');
  L.push('PROFIL PSYCHOLOGIQUE');
  L.push(`Profil dominant : ${d.psychology.dominantProfile} · Courant : ${d.psychology.philosophicalCurrent}`);
  L.push(`Tempérament : ${d.psychology.temperament.join(', ') || '—'} · Moteurs : ${d.psychology.motivators.join(', ') || '—'}`);
  L.push(`Traduction dans les actes : ${d.psychology.translationInActs}`);
  L.push('');
  L.push('COMPÉTENCES /100');
  d.skills.forEach((s) => L.push(`- ${s.name} : ${s.score}/100 — ${s.impact}`));
  L.push('');
  L.push('FORCES');
  d.strengths.forEach((s) => L.push(`+ ${s}`));
  L.push('FAILLES');
  d.weaknesses.forEach((s) => L.push(`- ${s}`));
  L.push('ACCOMPLISSEMENTS');
  d.accomplishments.forEach((a) => L.push(`* ${a.label}${a.metric ? ` — ${a.metric}` : ''}${a.year ? ` (${a.year})` : ''}`));
  L.push(sep);
  L.push('CLOISONNEMENT JURIDIQUE');
  const block = (title: string, entries: DossierData['legal']['proven']) => {
    L.push(title);
    if (!entries.length) { L.push('- Aucun élément connu publiquement.'); return; }
    entries.forEach((e) => L.push(`- ${e.title} — ${e.detail}${e.nuance ? ` (nuance : ${e.nuance})` : ''}`));
  };
  block('[PROUVÉ / CONDAMNÉ]', d.legal.proven);
  block('[EN COURS]', d.legal.ongoing);
  block('[NON PROUVÉ / FORTE SUSPICION] (conditionnel)', d.legal.unproven);
  L.push(sep);
  L.push('SCRIPT VOIX OFF (rotation Face → Profil → Arrière → Dessus)');
  L.push(d.voiceOff.script);
  L.push('');
  L.push(`Synthèse IA (${d.generatedBy}) — vérifiez les sources primaires avant publication. Dossier Renseignement · Studio Nexus.`);
  return L.join('\n');
}

/** Télécharge un texte comme fichier (dialogue système). */
export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Nom de fichier sûr dérivé du personnage. */
export function safeSlug(name: string): string {
  return (name || 'dossier')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'dossier';
}

export function exportDossierMarkdown(d: DossierData): void {
  downloadTextFile(`dossier-${safeSlug(d.fullName)}.md`, dossierToMarkdown(d), 'text/markdown;charset=utf-8');
}

export function exportDossierJson(d: DossierData): void {
  downloadTextFile(`dossier-${safeSlug(d.fullName)}.json`, JSON.stringify(d, null, 2), 'application/json;charset=utf-8');
}

/** Attend que les images d'un nœud soient chargées (ou en erreur), borné par un délai. */
async function waitForImages(node: HTMLElement, timeoutMs = 4000): Promise<void> {
  const imgs = Array.from(node.querySelectorAll('img'));
  if (!imgs.length) return;
  await Promise.race([
    Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) return resolve();
            img.onload = () => resolve();
            img.onerror = () => resolve();
          }),
      ),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

/** Sonde si une image distante peut être lue en CORS (sinon html2canvas la sautera/fera échouer). */
const canLoadWithCors = (src: string): Promise<boolean> =>
  new Promise((resolve) => {
    if (!/^https?:\/\//i.test(src)) return resolve(true); // data: et relatifs sont sûrs
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(false), 6000);
    probe.onload = () => { clearTimeout(timer); resolve(true); };
    probe.onerror = () => { clearTimeout(timer); resolve(false); };
    probe.src = src;
  });

const placeholderInitials = (label: string): string =>
  (label || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?';

/** Remplace les <img> du clone par des initiales (planche garantie quand un portrait distant n'est pas CORS-safe). */
function replaceImagesWithPlaceholders(node: HTMLElement, name: string): number {
  const imgs = Array.from(node.querySelectorAll('img'));
  let replaced = 0;
  for (const img of imgs) {
    const host = document.createElement('div');
    host.textContent = placeholderInitials(name);
    host.style.cssText = [
      'width:100%', 'height:100%', 'display:flex', 'align-items:center', 'justify-content:center',
      'font-size:96px', 'font-weight:900', 'color:rgba(103,232,249,0.35)', 'background:#060a14',
      "font-family:'Plus Jakarta Sans', system-ui, sans-serif", 'letter-spacing:0.05em',
    ].join(';');
    img.replaceWith(host);
    replaced += 1;
  }
  return replaced;
}

/**
 * Planche PNG haute résolution 1200×1600 : capture un CLONE hors écran du nœud
 * « #dossier-export-sheet » (rendu à largeur fixe) via html2canvas.
 *
 * Chaîne de robustesse (jamais silencieuse) :
 *  1. sonde CORS des images distantes → celles qui échouent sont remplacées par des initiales AVANT capture ;
 *  2. capture classique ; en cas d'échec, aplatissement du fond (radial-gradient non supporté) et nouvel essai ;
 *  3. si tout échoue, l'erreur réelle est remontée à l'appelant (toast honnête).
 * Le nœud visible dans l'app n'est JAMAIS muté (on travaille sur un clone).
 */
export async function exportDossierPng(node: HTMLElement, name: string): Promise<{ replacedImages: number }> {
  // Laisse les polices/images se stabiliser avant capture.
  try { await (document as any).fonts?.ready; } catch { /* best effort */ }

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-12000px;top:0;width:1200px;z-index:-1;pointer-events:none;';
  const clone = node.cloneNode(true) as HTMLElement;
  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    // 1. Sonde CORS : remplacer les images distantes illisibles plutôt que perdre toute la planche.
    let replaced = 0;
    for (const img of Array.from(clone.querySelectorAll('img'))) {
      const src = img.getAttribute('src') || '';
      if (!(await canLoadWithCors(src))) {
        const hostPh = document.createElement('div');
        hostPh.textContent = placeholderInitials(name);
        hostPh.style.cssText = [
          'width:100%', 'height:100%', 'display:flex', 'align-items:center', 'justify-content:center',
          'font-size:96px', 'font-weight:900', 'color:rgba(103,232,249,0.35)', 'background:#060a14',
          "font-family:'Plus Jakarta Sans', system-ui, sans-serif",
        ].join(';');
        img.replaceWith(hostPh);
        replaced += 1;
      } else {
        img.setAttribute('crossorigin', 'anonymous');
      }
    }

    const capture = async () => {
      await waitForImages(clone, 4000);
      const canvas = await html2canvas(clone, {
        backgroundColor: '#05070d',
        scale: 1, // nœud déjà dimensionné à 1200×1600
        useCORS: true,
        allowTaint: false,
        logging: false,
        width: 1200,
        height: Math.max(1600, clone.scrollHeight || 1600),
        windowWidth: 1200,
      });
      const blob: Blob | null = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png', 1));
      if (!blob) throw new Error('Capture PNG impossible (canvas vide).');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dossier-${safeSlug(name)}-1200x1600.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };

    try {
      await capture();
    } catch (firstError) {
      console.warn('[dossier] PNG — échec de la capture, aplatissement du fond et nouvel essai :', firstError);
      clone.style.background = '#05070d'; // radial-gradient parfois non supporté par html2canvas
      try {
        await capture();
      } catch (secondError) {
        // Dernier recours : tout remplacer par des initiales (images restantes)
        replaced += replaceImagesWithPlaceholders(clone, name);
        console.warn('[dossier] PNG — deuxième échec, remplacement de toutes les images :', secondError);
        await capture(); // si ceci échoue, l'erreur remonte à l'appelant
      }
    }

    return { replacedImages: replaced };
  } finally {
    document.body.removeChild(host);
  }
}

/** Impression système → « Enregistrer au format PDF » de la boîte de dialogue. */
export function printDossier(): void {
  window.print();
}
