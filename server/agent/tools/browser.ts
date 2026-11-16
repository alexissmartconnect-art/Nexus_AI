/**
 * Outils « navigateur interne » du mini-agent : l'agent ouvre de vraies pages dans le Chromium
 * du serveur, clique, saisit, défile et capture l'écran. Il observe ensuite le résultat réel.
 *
 * Les outils ne sont proposés QUE si un `BrowserManager` est branché (voir server.ts) : sans
 * Chromium installé, ils n'apparaissent pas dans le registre, donc l'agent ne peut pas les appeler.
 */
import type { BrowserManager } from '../../browser/manager';
import { interpretStrictUrl, resolveSearchEngine, searchUrl } from '../../browser/policy';
import type { BrowserSession } from '../../browser/session';
import { isExtractionKind, type BrowserSnapshot, type ExtractionKind } from '../../browser/pageScript';
import type { AgentTool, ToolContext, ToolOutcome } from '../types';

const MAX_OBS_TEXT = 3500;
const MAX_OBS_ELEMENTS = 45;

/** Résumé textuel d'une page : adresse, titre, éléments numérotés, extrait de texte. */
export function describeSnapshot(snapshot: BrowserSnapshot, opts: { textChars?: number; maxElements?: number } = {}): string {
  const textLimit = Math.max(0, Math.min(8000, opts.textChars ?? MAX_OBS_TEXT));
  const elementLimit = Math.max(0, Math.min(120, opts.maxElements ?? MAX_OBS_ELEMENTS));
  const elements = snapshot.elements.slice(0, elementLimit).map((el) => {
    const href = el.href ? ` → ${el.href.slice(0, 140)}` : '';
    const value = el.value ? ` [valeur: ${el.value.slice(0, 60)}]` : '';
    return `${el.ref}. ${el.role} « ${el.name.slice(0, 100) || '(sans libellé)'} »${value}${href}`;
  });
  const lines = [
    `Adresse : ${snapshot.url}`,
    `Titre : ${snapshot.title || '(sans titre)'}`,
    `Défilement : ${snapshot.scroll.y}/${snapshot.scroll.maxY} px`,
    '',
    'Éléments interactifs :',
    elements.length ? elements.join('\n') : '(aucun élément interactif détecté)',
  ];
  if (textLimit > 0) {
    lines.push('', 'Texte visible :', snapshot.text.slice(0, textLimit) || '(page sans texte lisible)');
  }
  return lines.join('\n');
}

/** Session de l'utilisateur courant (créée à la demande) — jamais partagée entre comptes. */
async function sessionFor(manager: BrowserManager, ctx: ToolContext): Promise<BrowserSession> {
  const existing = manager.list(ctx.uid)[0];
  if (existing && !existing.isClosed) return existing;
  return manager.create(ctx.uid);
}

const navOutcome = async (session: BrowserSession, label: string): Promise<ToolOutcome> => {
  const snapshot = await session.snapshot();
  return {
    ok: true,
    summary: `${label} : ${snapshot.title || snapshot.url}`.slice(0, 200),
    data: describeSnapshot(snapshot),
  };
};

/** Fabrique les outils navigateur d'un gestionnaire donné. */
export function browserAgentTools(manager: BrowserManager, env: NodeJS.ProcessEnv = process.env): AgentTool[] {
  const engine = resolveSearchEngine(env.BROWSER_SEARCH_ENGINE);

  const openTool: AgentTool = {
    name: 'browser_open',
    description: 'Ouvre une adresse http(s) publique dans le navigateur interne et renvoie l’observation de la page (éléments numérotés + texte).',
    args: { url: { type: 'string', description: 'Adresse complète (https://…)', required: true, max: 2048 } },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 60_000,
    label: (args) => ({ label: `Ouvre ${String(args.url ?? '').slice(0, 80)}`, spoken: 'J’ouvre la page dans le navigateur.' }),
    run: async (ctx, args) => {
      const target = interpretStrictUrl(args.url);
      if (target.ok === false) return { ok: false, summary: target.error, data: `Refusé : ${target.error}` };
      const session = await sessionFor(manager, ctx);
      await session.navigate(target.url);
      return navOutcome(session, 'Page ouverte');
    },
  };

  const searchTool: AgentTool = {
    name: 'browser_search',
    description: 'Lance une recherche web DANS le navigateur interne (page de résultats réelle), puis renvoie les résultats visibles et les éléments cliquables.',
    args: { query: { type: 'string', description: 'Mots clés de recherche', required: true, max: 300 } },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 60_000,
    label: (args) => ({ label: `Recherche navigateur « ${String(args.query ?? '').slice(0, 70)} »`, spoken: 'Je lance la recherche dans le navigateur.' }),
    run: async (ctx, args) => {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) return { ok: false, summary: 'Recherche vide.', data: 'Refusé : mots clés requis.' };
      const session = await sessionFor(manager, ctx);
      await session.navigate(searchUrl(query, engine));
      return navOutcome(session, `Recherche « ${query.slice(0, 60)} »`);
    },
  };

  const observeTool: AgentTool = {
    name: 'browser_observe',
    description: 'Observe la page courante du navigateur interne : adresse, titre, éléments interactifs numérotés et texte visible.',
    args: {},
    kind: 'server',
    confirm: 'never',
    timeoutMs: 25_000,
    label: () => ({ label: 'Observe la page du navigateur', spoken: 'Je regarde la page.' }),
    run: async (ctx) => {
      const session = await sessionFor(manager, ctx);
      const snapshot = await session.snapshot();
      return { ok: true, summary: `Page observée : ${snapshot.title || snapshot.url}`.slice(0, 200), data: describeSnapshot(snapshot) };
    },
  };

  const clickTool: AgentTool = {
    name: 'browser_click',
    description: 'Clique sur un élément numéroté de la dernière observation (vrai clic souris dans Chromium).',
    args: { ref: { type: 'number', description: 'Numéro de l’élément observé', required: true, integer: true, min: 1, max: 10_000 } },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 30_000,
    label: (args) => ({ label: `Clic sur l’élément ${String(args.ref ?? '')}`, spoken: 'Je clique sur l’élément.' }),
    run: async (ctx, args) => {
      const session = await sessionFor(manager, ctx);
      const outcome = await session.act({ type: 'click', ref: Number(args.ref) }, { allowSubmit: true });
      const snapshot = await session.snapshot();
      return { ok: true, summary: outcome.summary, data: describeSnapshot(snapshot, { textChars: 2000 }) };
    },
  };

  const typeTool: AgentTool = {
    name: 'browser_type',
    description: 'Saisit du texte dans un champ de la page (référence d’élément) et peut valider avec Entrée.',
    args: {
      ref: { type: 'number', description: 'Numéro du champ observé', integer: true, min: 1, max: 10_000 },
      text: { type: 'string', description: 'Texte à saisir', required: true, max: 2000 },
      submit: { type: 'boolean', description: 'Valider avec Entrée après la saisie' },
    },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 30_000,
    label: (args) => ({ label: `Saisie dans le champ ${String(args.ref ?? '')}`, spoken: 'Je saisis le texte.' }),
    run: async (ctx, args) => {
      const session = await sessionFor(manager, ctx);
      const outcome = await session.act({ type: 'type', ref: Number(args.ref), text: String(args.text ?? ''), submit: args.submit === true }, { allowSubmit: true });
      const snapshot = await session.snapshot();
      return { ok: true, summary: outcome.summary, data: describeSnapshot(snapshot, { textChars: 1800, maxElements: 30 }) };
    },
  };

  const pressTool: AgentTool = {
    name: 'browser_press',
    description: 'Envoie une touche au navigateur (Enter, Tab, Escape, ArrowDown, PageDown, Home, End…).',
    args: { key: { type: 'string', description: 'Nom de la touche', required: true, max: 20 } },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 20_000,
    label: (args) => ({ label: `Touche ${String(args.key ?? '')}`, spoken: 'J’appuie sur la touche.' }),
    run: async (ctx, args) => {
      const session = await sessionFor(manager, ctx);
      const outcome = await session.act({ type: 'press', key: String(args.key ?? '') }, { allowSubmit: true });
      const snapshot = await session.snapshot();
      return { ok: true, summary: outcome.summary, data: describeSnapshot(snapshot, { textChars: 1500, maxElements: 25 }) };
    },
  };

  const scrollTool: AgentTool = {
    name: 'browser_scroll',
    description: 'Fait défiler la page du navigateur interne pour révéler la suite du contenu.',
    args: { dy: { type: 'number', description: 'Pixels (positif vers le bas)', integer: true, min: -20_000, max: 20_000 } },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 20_000,
    label: (args) => ({ label: `Défilement ${String(args.dy ?? 600)} px`, spoken: 'Je fais défiler la page.' }),
    run: async (ctx, args) => {
      const session = await sessionFor(manager, ctx);
      await session.act({ type: 'scroll', dy: Number(args.dy ?? 600) });
      const snapshot = await session.snapshot();
      return { ok: true, summary: `Défilement à ${snapshot.scroll.y} px`, data: describeSnapshot(snapshot, { textChars: 1800, maxElements: 25 }) };
    },
  };

  const screenshotTool: AgentTool = {
    name: 'browser_screenshot',
    description: 'Capture l’écran réel du navigateur interne (image JPEG) et la joint à la réponse.',
    args: {},
    kind: 'server',
    confirm: 'never',
    timeoutMs: 30_000,
    label: () => ({ label: 'Capture du navigateur', spoken: 'Je capture l’écran du navigateur.' }),
    run: async (ctx) => {
      const session = await sessionFor(manager, ctx);
      const shot = await session.screenshot('jpeg', 60);
      const snapshot = await session.snapshot();
      return {
        ok: true,
        summary: `Capture de ${snapshot.title || snapshot.url}`.slice(0, 200),
        data: `Capture d’écran ${shot.width}×${shot.height} de ${snapshot.url}`,
        artifact: { kind: 'image', src: shot.dataUrl, alt: `Capture — ${snapshot.title || snapshot.url}`, provider: 'Chromium', model: session.engine, tier: 'free' },
      };
    },
  };

  const extractTool: AgentTool = {
    name: 'browser_extract',
    description: 'Extrait une structure de la page du navigateur : texte complet, liens, tableaux, formulaires ou titres (résultat JSON borné).',
    args: {
      kind: {
        type: 'enum',
        description: 'Nature de l’extraction : text, links, tables, forms ou headings',
        required: true,
        values: ['text', 'links', 'tables', 'forms', 'headings'] as const,
      },
      limit: { type: 'number', description: 'Nombre d’éléments (ou d’unités de texte) à extraire', integer: true, min: 1, max: 200 },
    },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 30_000,
    label: (args) => ({ label: `Extraction ${String(args.kind ?? '')} de la page`, spoken: 'J’extrais les données de la page.' }),
    run: async (ctx, args) => {
      const kind = args.kind;
      if (!isExtractionKind(kind)) return { ok: false, summary: 'Type d’extraction inconnu.', data: 'Refusé : kind doit valoir text, links, tables, forms ou headings.' };
      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(200, Math.trunc(args.limit))) : 50;
      const session = await sessionFor(manager, ctx);
      const extraction = await session.extract(kind as ExtractionKind, limit);
      const counts: string[] = [];
      if (extraction.links) counts.push(`${extraction.links.length} liens`);
      if (extraction.tables) counts.push(`${extraction.tables.length} tableaux`);
      if (extraction.forms) counts.push(`${extraction.forms.length} formulaires`);
      if (extraction.headings) counts.push(`${extraction.headings.length} titres`);
      if (extraction.text) counts.push(`${extraction.text.length} caractères`);
      return {
        ok: true,
        summary: `Extraction ${kind} : ${counts.join(', ') || 'aucun élément'}${extraction.truncated ? ' (bornée)' : ''}`,
        data: JSON.stringify(extraction),
      };
    },
  };

  const fillFormTool: AgentTool = {
    name: 'browser_fill_form',
    description: 'Remplit plusieurs champs du formulaire de la page (clés = nom ou libellé du champ). Ne valide JAMAIS le formulaire : un envoi se fait ensuite par un clic explicite.',
    args: {
      values: {
        type: 'string',
        description: 'Objet JSON des valeurs, par exemple {"Courriel":"exemple@domaine.fr","Ville":"Lyon"}',
        required: true,
        max: 4000,
      },
      formIndex: { type: 'number', description: 'Index du formulaire à remplir (0 par défaut : premier formulaire)', integer: true, min: 0, max: 9 },
    },
    kind: 'server',
    confirm: 'never',
    timeoutMs: 30_000,
    label: (args) => ({ label: 'Remplissage du formulaire', spoken: 'Je remplis les champs du formulaire.' }),
    run: async (ctx, args) => {
      let values: Record<string, unknown>;
      try {
        const parsed = JSON.parse(String(args.values ?? ''));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('objet attendu');
        values = parsed as Record<string, unknown>;
      } catch {
        return { ok: false, summary: 'Valeurs de formulaire illisibles.', data: 'Refusé : « values » doit être un objet JSON { "champ": "valeur" }.' };
      }
      if (Object.keys(values).length === 0) return { ok: false, summary: 'Aucune valeur fournie.', data: 'Refusé : au moins un champ est requis.' };
      if (Object.keys(values).length > 40) return { ok: false, summary: 'Trop de valeurs (40 maximum).', data: 'Refusé : 40 champs maximum par remplissage.' };
      const formIndex = typeof args.formIndex === 'number' ? Math.max(0, Math.min(9, Math.trunc(args.formIndex))) : undefined;
      const session = await sessionFor(manager, ctx);
      const outcome = await session.fillForm(values, formIndex === undefined ? {} : { formIndex });
      const filled = outcome.plan.assignments.map((a) => `${a.field.label || a.field.name || a.field.ref} = ${a.applied.slice(0, 60)}`);
      const skipped = outcome.plan.skipped.map((s) => `${s.label} (${s.reason})`);
      return {
        ok: outcome.failures.length === 0,
        summary: `${outcome.applied} champ(s) rempli(s)${outcome.failures.length ? ` · ${outcome.failures.length} échec(s)` : ''}`,
        data: [
          filled.length ? `Rempli : ${filled.slice(0, 12).join(' ; ')}` : 'Aucun champ rempli.',
          skipped.length ? `Ignoré : ${skipped.slice(0, 6).join(' ; ')}` : '',
          outcome.failures.length ? `Échecs : ${outcome.failures.slice(0, 6).join(' ; ')}` : '',
          outcome.plan.unmatchedKeys.length ? `Clés sans champ : ${outcome.plan.unmatchedKeys.slice(0, 6).join(', ')}` : '',
          'Le formulaire n’a PAS été envoyé : un clic sur le bouton d’envoi reste nécessaire.',
        ].filter(Boolean).join('\n'),
      };
    },
  };

  return [openTool, searchTool, observeTool, clickTool, typeTool, pressTool, scrollTool, screenshotTool, extractTool, fillFormTool];
}
