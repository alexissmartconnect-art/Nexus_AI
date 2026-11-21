/** Prompts du créateur d'applis, construits à partir du registre (skills, bibliothèques, langages). */
import { LIBRARIES, LANGUAGES, detectSkills, type SkillDef } from './registry';
import type { WebProjectFile } from '../../components/webStudio/webStudioTypes';

export const SCAFFOLD_PATHS = ['index.html', 'src/main.tsx', 'package.json', 'vite.config.ts', 'tsconfig.json'] as const;

function librariesBlock(): string {
  return LIBRARIES.filter((l) => l.allowedInApps)
    .map((l) => `- ${l.specifiers.join(' / ')} : ${l.usage}`)
    .join('\n');
}

function refusedBlock(): string {
  return LIBRARIES.filter((l) => !l.allowedInApps).map((l) => l.specifiers.join(' / ')).join(', ');
}

function skillsBlock(skills: SkillDef[]): string {
  return skills.map((s) => `### ${s.title}\n${s.guide}`).join('\n\n');
}

const OUTPUT_FORMAT = `FORMAT DE SORTIE OBLIGATOIRE (rien d'autre) :
=== FILE: src/App.tsx ===
<contenu complet du fichier>
=== END FILE ===
(un bloc par fichier, contenu COMPLET, jamais « … » ni « reste inchangé »)
=== SUMMARY ===
<2 phrases en français : ce que fait l'appli>`;

export function stackRules(): string {
  return `STACK : React 18+ + TypeScript + Tailwind (classes utilitaires). Projet Vite.
FICHIERS FOURNIS ET PROTÉGÉS (ne pas les écrire) : ${SCAFFOLD_PATHS.join(', ')}. src/main.tsx importe ./App et ./index.css.
Tu écris src/App.tsx (export default function App), src/index.css (optionnel, quelques règles globales), et tes fichiers dans src/ (components/, lib/, types.ts).
LANGAGES :
${LANGUAGES.map((l) => `- ${l.label} (${l.role === 'preview' ? 'aperçu en direct' : 'exporté seulement'}) : ${l.rule}`).join('\n')}
BIBLIOTHÈQUES AUTORISÉES (aucune autre : tout autre import externe est REFUSÉ) :
${librariesBlock()}
INTERDITES : ${refusedBlock()}, et tout paquet non listé.
RÈGLES TECHNIQUES : imports relatifs sans extension ; \`import type\` pour les types ; pas de import.meta ni process.env dans src/ ; pas d'appel réseau au chargement sans gestion d'erreur ; aucun secret.`;
}

export function planSystemPrompt(skills: SkillDef[]): string {
  return `Tu es l'architecte d'un créateur d'applis web (React + TypeScript). Tu reçois la description d'une appli en français.
Réponds UNIQUEMENT par un JSON valide :
{"name":"Nom court","summary":"1 phrase","features":["…"],"libraries":["recharts"],"files":[{"path":"src/App.tsx","role":"…"}]}
- 2 à 10 fichiers, tous dans src/ (ou server/ uniquement si un serveur exportable est demandé).
- src/App.tsx obligatoire. Ne liste pas ${SCAFFOLD_PATHS.join(', ')}.
- "libraries" : seulement parmi ${LIBRARIES.filter((l) => l.allowedInApps && l.preview !== 'builtin').map((l) => l.id).join(', ')} (laisser vide si inutile).

${stackRules()}

COMPÉTENCES À APPLIQUER :
${skillsBlock(skills)}`;
}

export interface AppPlan {
  name: string;
  summary: string;
  features: string[];
  libraries: string[];
  /** Bibliothèques demandées par le modèle mais refusées (non supportées par l'aperçu). */
  refusedLibraries: string[];
  files: { path: string; role: string }[];
}

export function codeSystemPrompt(skills: SkillDef[]): string {
  return `Tu es un développeur React + TypeScript senior. Tu écris une appli complète et fonctionnelle, sans texte de remplissage.

${stackRules()}

COMPÉTENCES À APPLIQUER :
${skillsBlock(skills)}

${OUTPUT_FORMAT}`;
}

export function codeUserPrompt(prompt: string, plan: AppPlan): string {
  return `DEMANDE DE L'UTILISATEUR :\n${prompt}\n\nPLAN VALIDÉ :\nNom : ${plan.name}\nRésumé : ${plan.summary}\nFonctions : ${plan.features.join(' ; ') || '—'}\nBibliothèques : ${plan.libraries.join(', ') || 'aucune'}\nFichiers à écrire :\n${plan.files.map((f) => `- ${f.path} : ${f.role}`).join('\n')}\n\nÉcris maintenant TOUS ces fichiers.`;
}

function filesDump(files: WebProjectFile[]): string {
  return files
    .filter((f) => !(SCAFFOLD_PATHS as readonly string[]).includes(f.path) || f.path === 'src/main.tsx')
    .map((f) => `=== FILE: ${f.path} ===\n${f.content}\n=== END FILE ===`)
    .join('\n');
}

export function fixSystemPrompt(skills: SkillDef[]): string {
  return `Tu corriges une appli React + TypeScript qui ne s'affiche pas. Trouve la cause réelle de l'erreur et corrige-la.
Renvoie uniquement les fichiers modifiés, en entier. Ne touche pas aux fichiers protégés.

${stackRules()}

COMPÉTENCES À APPLIQUER :
${skillsBlock(skills)}

${OUTPUT_FORMAT}`;
}

export function fixUserPrompt(files: WebProjectFile[], errors: string[], attempt: number, max: number): string {
  return `CORRECTION ${attempt}/${max}.\nERREURS RÉELLES (validation ou console de l'aperçu) :\n${errors.map((e) => `- ${e}`).join('\n')}\n\nFICHIERS ACTUELS :\n${filesDump(files)}`;
}

export function editSystemPrompt(skills: SkillDef[]): string {
  return `Tu modifies une appli React + TypeScript existante selon la demande de l'utilisateur. Garde tout ce qui marche, change seulement ce qui est demandé.
Renvoie uniquement les fichiers créés ou modifiés, en entier.

${stackRules()}

COMPÉTENCES À APPLIQUER :
${skillsBlock(skills)}

${OUTPUT_FORMAT}`;
}

export function editUserPrompt(files: WebProjectFile[], instruction: string): string {
  return `DEMANDE :\n${instruction}\n\nFICHIERS ACTUELS :\n${filesDump(files)}`;
}

export { detectSkills };
