import { applyZeroRetentionToPayload, getZeroRetentionHeaders, isZeroRetentionActive } from './zeroRetention';

/** Construction et validation du scénario ToonViral. */
export const TOON_PHASES = ['Accroche', 'Escalade 1', 'Escalade 2', 'Rebondissement', 'Climax burlesque', 'Chute finale'] as const;
export interface ToonScene { action: string; dialogue: string; raccord: string }
export interface ToonStory { titre: string; personnage: string; scenes: ToonScene[] }

export function storyRequest(idea: string, dialogue: string, style: string, description: string): string {
  return `Écris une histoire comique originale pour adolescents et adultes, verticale 9:16, en français uniquement. Elle dure 60 secondes : exactement six séquences successives de dix secondes : ${TOON_PHASES.join(', ')}. Chaque action doit découler de la précédente ; maintiens le personnage, son apparence, sa tenue, les objets et le lieu cohérents. Prévois des dialogues courts qui tiennent dans chaque séquence, et une chute drôle. Ne recopie pas de consignes techniques dans les dialogues. Réponds uniquement en JSON valide, sans markdown, sous cette forme : {"titre":"...","personnage":"description visuelle constante","scenes":[{"action":"action précise","dialogue":"réplique en français","raccord":"état final à reprendre dans la scène suivante"}]} ; exactement six scènes.\nStyle : ${style}\nImage jointe : inspire-toi des détails réellement visibles du personnage et de sa tenue. Précisions facultatives de l’utilisateur : ${description || 'aucune'}\nIdée d'histoire : ${idea}\nIdées de dialogues : ${dialogue || 'libres'}`;
}
export function parseToonStory(text: string): ToonStory {
  let value: any;
  try { value = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
  catch { throw new Error('Le scénario reçu ne contient pas de JSON valide. Réessayez.'); }
  const valid = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
  if (!valid(value?.titre) || !valid(value?.personnage) || !Array.isArray(value?.scenes) || value.scenes.length !== 6 || !value.scenes.every((s: any) => valid(s?.action) && valid(s?.dialogue) && valid(s?.raccord))) {
    throw new Error('Le scénario est incomplet : six scènes avec action, dialogue et raccord sont nécessaires. Réessayez.');
  }
  return value;
}
export function scenePrompt(story: ToonStory, index: number, style: string): string {
  const scene = story.scenes[index];
  if (!scene) throw new Error('Séquence introuvable.');
  return [`Vidéo verticale 9:16, dix secondes, dessin animé ${style}, comédie pour adolescents et adultes.`, `Personnage identique à l’image de référence : ${story.personnage}.`, index ? `Continuité avec la scène précédente : ${story.scenes[index - 1].raccord}.` : 'Début de l’histoire.', `Action : ${scene.action}.`, `Dialogue parlé en français : « ${scene.dialogue} ».`, `Fin de scène : ${scene.raccord}.`, 'Son et voix en français si le modèle les prend en charge. Aucun texte incrusté, titre, sous-titre, filigrane, consigne ou information technique à l’image.'].join('\n');
}

/** Appel multimodal : la pièce jointe est traitée par la cascade vision de Nexus. */
export async function requestToonStory(opts: { image: string; idea: string; dialogue: string; style: string; description: string; apiKeys?: Record<string, string>; fetchImpl?: typeof fetch; signal?: AbortSignal }): Promise<ToonStory> {
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(opts.image)) throw new Error('Une image PNG, JPEG, WebP ou GIF est nécessaire pour écrire le scénario.');
  const body = applyZeroRetentionToPayload('free', '/api/ai/run', {
    strategy: 'FREE', systemInstruction: 'Tu es scénariste de comédies courtes. Réponds uniquement en français et en JSON valide.',
    messages: [{ role: 'user', content: storyRequest(opts.idea, opts.dialogue, opts.style, opts.description) }],
    attachments: [{ name: 'personnage', dataUrl: opts.image }], apiKeys: opts.apiKeys,
    temperature: 0.3, maxOutputTokens: 2500, zeroRetention: isZeroRetentionActive(),
  });
  const response = await (opts.fetchImpl || fetch)('/api/ai/run', { method: 'POST', headers: { 'Content-Type': 'application/json', ...getZeroRetentionHeaders() }, body: JSON.stringify(body), signal: opts.signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) throw new Error(data.error || `Scénariste vision indisponible (HTTP ${response.status}). Vérifiez une clé compatible avec la vision.`);
  if (data.tier && data.tier !== 'free' || typeof data.costEur === 'number' && data.costEur > 0) throw new Error('Réponse non gratuite écartée.');
  return parseToonStory(String(data.text || ''));
}
