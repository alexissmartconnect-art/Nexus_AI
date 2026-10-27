/**
 * generate_image : chaîne GRATUITE uniquement (Agnes, Cloudflare, Gemini ; Pollinations si autorisé).
 * Jamais de dépense implicite : l'étape payante (OpenRouter) n'existe qu'avec l'option « repli payant »
 * activée par l'utilisateur ET après sa confirmation explicite, avec le coût estimé affiché.
 */
import { assessRequest, guardThirdPartyPrompt } from '../../ai/policy';
import { generateImageChain, ImageChainError, PAID_IMAGE_ESTIMATE_EUR, type ImageChainSuccess } from '../../ai/imageChain';
import { getImageProxyKey, toSignedProxyUrl } from '../../media/imageProxy';
import type { AgentTool, ToolArtifact, ToolContext, ToolOutcome } from '../types';

const SIZES: Record<string, [number, number]> = {
  '1:1': [1024, 1024],
  '16:9': [1280, 720],
  '9:16': [720, 1280],
  '4:3': [1024, 768],
  '3:4': [768, 1024],
};

function toArtifact(img: ImageChainSuccess, alt: string): ToolArtifact {
  return {
    kind: 'image',
    src: toSignedProxyUrl(getImageProxyKey(), img.image),
    alt: alt.slice(0, 200),
    provider: img.provider,
    model: img.model,
    tier: img.tier,
    watermark: img.watermark,
  };
}

export const generateImageTool: AgentTool = {
  name: 'generate_image',
  description: "Génère une image à partir d'une description (générateurs gratuits uniquement). L'image est affichée à l'utilisateur.",
  args: {
    prompt: { type: 'string', required: true, max: 900, description: "Description détaillée de l'image." },
    aspect: { type: 'enum', values: ['1:1', '16:9', '9:16', '4:3', '3:4'], description: 'Format (défaut 1:1).' },
  },
  kind: 'server',
  confirm: 'never',
  timeoutMs: 75_000,
  label: () => ({ label: "Génération d'une image", spoken: "Je génère l'image." }),
  async run(ctx: ToolContext, args): Promise<ToolOutcome> {
    const prompt = String(args.prompt);
    if (assessRequest({ text: prompt, env: ctx.env, allProviders: ['agnes', 'cloudflare', 'gemini'] }).level === 'secret') {
      return { ok: false, summary: 'Image refusée : contenu sensible dans la description.', data: 'Refusé : la description contient une donnée sensible, rien n’a été envoyé.' };
    }
    const cleanPrompt = guardThirdPartyPrompt(prompt);
    const aspect = typeof args.aspect === 'string' && SIZES[args.aspect] ? args.aspect : '1:1';
    const [width, height] = SIZES[aspect];
    const base = { prompt: cleanPrompt, width, height, aspectRatio: aspect, fetchImpl: ctx.fetchImpl, env: ctx.env, timeoutMs: 60_000, maxAttempts: 1 };

    let freeFailure = '';
    try {
      const out = await generateImageChain({
        ...base,
        agnesKey: ctx.keys.agnesKey,
        geminiKey: ctx.keys.geminiKey,
        cloudflareToken: ctx.keys.cloudflareToken,
        cloudflareAccountId: ctx.keys.cloudflareAccountId,
        openrouterKey: undefined,
        allowPublicFree: ctx.options.allowPublicImages,
        allowPaid: false,
      });
      if (out.tier !== 'free') throw new Error('garde-fou : une étape payante a répondu sans autorisation');
      return {
        ok: true,
        summary: `Image générée (${out.label || `${out.provider}/${out.model}`}).`,
        data: `Image générée avec succès via ${out.provider} (${out.model}) et affichée à l'utilisateur. Ne décris pas son contenu comme si tu l'avais vue.`,
        artifact: toArtifact(out, prompt),
      };
    } catch (err: any) {
      if (ctx.signal.aborted) throw err;
      freeFailure = err instanceof ImageChainError ? err.message : String(err?.message || 'erreur');
    }

    if (ctx.options.paidFallback && ctx.keys.openrouterKey) {
      const ok = await ctx.confirm({
        summary: `Les générateurs gratuits ont échoué. Générer l'image avec OpenRouter (payant, environ ${PAID_IMAGE_ESTIMATE_EUR.toFixed(2).replace('.', ',')} €) ?`,
        details: [`Description : ${cleanPrompt.slice(0, 160)}`, 'Dépense réelle sur votre clé OpenRouter, sous le plafond quotidien.'],
        costEur: PAID_IMAGE_ESTIMATE_EUR,
      });
      if (!ok) return { ok: false, summary: 'Image payante refusée : aucune dépense.', data: "L'utilisateur a refusé le repli payant. Aucune image n'a été générée ; explique-le simplement." };
      try {
        const out = await generateImageChain({ ...base, openrouterKey: ctx.keys.openrouterKey, allowPaid: true, allowPublicFree: false });
        return {
          ok: true,
          summary: `Image générée (payant, ≈ ${out.costEur.toFixed(2)} €).`,
          data: `Image générée via ${out.provider} (${out.model}) après confirmation et affichée à l'utilisateur.`,
          artifact: toArtifact(out, prompt),
        };
      } catch (err: any) {
        if (ctx.signal.aborted) throw err;
        return { ok: false, summary: 'Génération payante échouée.', data: `Échec : ${String(err?.message || 'erreur').slice(0, 300)}` };
      }
    }
    return {
      ok: false,
      summary: 'Aucune image : générateurs gratuits indisponibles.',
      data: `Échec de la génération gratuite : ${freeFailure.slice(0, 400)}. Aucune dépense payante n'est autorisée sans confirmation ; explique-le à l'utilisateur.`,
    };
  },
};
