/**
 * Génération d'une présentation pour l'outil client `create_presentation` : même pipeline que le
 * Studio de présentations (plan → slides → images), sans changer d'onglet. Le résultat est gardé
 * en mémoire ; l'utilisateur déclenche lui-même les téléchargements (PPTX / PDF) depuis la carte.
 * Importé à la demande : le moteur de présentations n'alourdit pas le chargement initial.
 */
import type { ApiKeyRecord } from '../../types';
import type { AgentDeliverable } from './types';

export const DECK_TIMEOUT_MS = 140_000;

export async function generateDeckForAgent(
  input: { topic: string; slides?: number },
  apiKeys: ApiKeyRecord[],
  signal: AbortSignal,
  onProgress?: (message: string) => void,
): Promise<AgentDeliverable> {
  const [gen, adapter, img] = await Promise.all([import('../deck/generate'), import('../deck/llmAdapter'), import('../deck/imagePrompts')]);
  const { suggestTheme } = await import('../deck/themes');
  const llm = adapter.makeClientLlm(apiKeys);
  const imageFn = adapter.makeClientImageFn();
  const models = adapter.modelChain('agnes/agnes-2.5-flash');
  const { topic, sourceText } = img.splitUserInput(input.topic);
  const language = img.detectLanguage(input.topic);
  const base = {
    topic,
    slideCount: input.slides && input.slides >= 3 ? Math.min(15, Math.floor(input.slides)) : img.defaultSlideCount(sourceText),
    tone: 'professionnel' as const,
    language,
    withImages: true,
    imageLevel: 'cover' as const,
    sourceText,
  };
  const opt = { llm, models, signal, imageFn, onProgress: (e: { message: string }) => onProgress?.(e.message) };
  const outline = await gen.generateOutline(base, opt);
  const theme = suggestTheme(`${topic} ${input.topic.slice(0, 600)}`);
  const built = await gen.buildDeckFromOutline(outline.outline, { ...base, theme }, opt);
  return { kind: 'deck', title: built.deck.title, deck: built.deck, slideCount: built.deck.slides.length };
}
