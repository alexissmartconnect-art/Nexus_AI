/** Pièces jointes du chat : parsing serveur, construction des parts, filtrage vision, label de coût. Aucun réseau. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseRunBody } from '../server/ai/routes';
import { supportsVision, requestHasMedia } from '../server/ai/chatMedia';
import { toOpenAiMessages } from '../server/ai/adapters/openaiCompat';
import { filterCandidatesForAttachments } from '../src/lib/attachmentRouting';
import { displayCostEur } from '../src/lib/pricing';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const PDF = 'data:application/pdf;base64,JVBERi0xLjQ=';

describe('pièces jointes chat', () => {
  it('parseRunBody attache image et PDF au dernier message utilisateur', () => {
    const input: any = parseRunBody({
      messages: [{ role: 'user', content: 'Décris' }],
      attachments: [{ name: 'a.png', type: 'image/png', dataUrl: PNG }, { name: 'f.pdf', type: 'application/pdf', dataUrl: PDF }],
    });
    const last = input.messages[input.messages.length - 1];
    assert.equal(last.media?.length, 2);
    assert.equal(last.media[0].mimeType, 'image/png');
    assert.ok(requestHasMedia(input.messages));
  });

  it('toOpenAiMessages envoie image_url et, si demandé, le PDF en file', () => {
    const msgs = toOpenAiMessages({ model: 'x', messages: [{ role: 'user', content: 'hi', media: [
      { mimeType: 'image/png', data: 'iVBORw0KGgo=' }, { mimeType: 'application/pdf', data: 'JVBERi0xLjQ=', name: 'f.pdf' }] }] } as any, { pdfAsFile: true });
    const parts = msgs[0].content as any[];
    assert.ok(parts.some((p) => p.type === 'image_url'));
    assert.ok(parts.some((p) => p.type === 'file'));
  });

  it('supportsVision : jamais un modèle texte seul', () => {
    assert.equal(supportsVision('gemini', 'gemini-3.5-flash'), true);
    assert.equal(supportsVision('groq', 'llama-3.3-70b-versatile'), false);
  });

  it('filtre client : retire les modèles qui ne voient pas les images', () => {
    const out = filterCandidatesForAttachments(
      [{ provider: 'groq', model: 'llama-3.3-70b-versatile' }, { provider: 'gemini', model: 'gemini-3.5-flash' }],
      [{ name: 'a.png', type: 'image/png', dataUrl: PNG, mediaKind: 'image' } as any]
    );
    assert.deepEqual(out.map((c) => c.provider), ['gemini']);
  });

  it('label : un modèle payant renvoyé sans préfixe n\'est plus « Gratuit »', () => {
    const eur = displayCostEur('openai/gpt-4o-mini', 1000, 1000, 'openrouter');
    assert.ok(eur === undefined || eur > 0);
    assert.equal(displayCostEur('openrouter/free'), 0);
    assert.equal(displayCostEur('gemini-3.5-flash', 10, 10, 'gemini'), 0);
  });
});
