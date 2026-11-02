import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { generateSiteFromPrompt, MAX_PLAN_REPAIRS, planSystemPrompt, type SimpleChatFn } from '../src/components/webStudio/webStudioSimpleGenerator';
import { auditSite, detectSiteType } from '../src/components/webStudio/siteProfiles';
import { buildLocalProSite, pickPhotos, DEFAULT_LOCAL_PLAN } from '../src/components/webStudio/localProSite';
import { ATTACHMENT_LIMITS, altFromName, dominantColor, materializeIllustrations, parseVisionLines, validateAttachments } from '../src/components/webStudio/siteMedia';

const BD = 'site vitrine de créateur de bande dessinée avec un canard fou et un androide';
const plan = (extra: any = {}) => ({
  businessName: 'Atelier Coin-Coin', tagline: 'BD et illustration', heroTitle: 'Des bulles qui décoiffent,', heroAccent: 'pour de vrai',
  heroSubtitle: 'Albums, planches originales et commandes illustrées autour d’un canard fou et de son androïde.',
  activity: 'Auteur de bande dessinée', schemaType: 'Person', city: 'Bordeaux', about: 'Je dessine depuis quinze ans des histoires absurdes et tendres. Mes albums mêlent science-fiction, humour et une vraie tendresse pour les personnages. Je travaille à la main puis en couleurs numériques, depuis mon atelier bordelais.',
  imagePrompt: 'comic book art, crazy duck and friendly android, bold ink', siteType: 'creator',
  services: Array.from({ length: 6 }, (_, i) => ({ title: `Album ${i + 1}`, description: 'Une série complète en couleurs de quarante-huit pages, dédicacée à la main, avec un ex-libris numéroté et une jaquette exclusive pour les lecteurs de la boutique.', icon: 'star', price: 'dès 18 €' })),
  steps: Array.from({ length: 4 }, (_, i) => ({ title: `Étape${i}`, description: 'On échange sur votre idée, le format, le nombre de planches et le délai souhaité avant de lancer les crayonnés.' })),
  testimonials: Array.from({ length: 3 }, (_, i) => ({ name: `Lecteur ${i}`, role: 'Lecteur', quote: 'Un humour rare, des planches superbes et un duo de personnages attachants que mes enfants réclament chaque soir avant de dormir.', rating: 5 })),
  faq: Array.from({ length: 5 }, (_, i) => ({ q: `Question ${i} ?`, a: 'Oui, avec plaisir : comptez deux semaines pour une planche couleur, envoi soigné sous carton rigide partout en France.' })),
  stats: [{ value: '12', label: 'albums' }, { value: '3', label: 'prix' }, { value: '40k', label: 'lecteurs' }, { value: '15', label: 'ans' }],
  people: [{ name: 'Canard Fou', role: 'Héros', description: 'Un canard imprévisible qui fonce toujours tête baissée.' }, { name: 'Andro-7', role: 'Acolyte', description: 'Un androïde logique qui tente de limiter les dégâts.' }],
  gallery: [{ title: 'Planche 1', caption: 'La fuite' }, { title: 'Planche 2', caption: 'Le laboratoire' }, { title: 'Planche 3', caption: 'Le duel' }],
  ...extra,
});
const mockChat = (answers: any[]): { chat: SimpleChatFn; calls: string[] } => {
  const calls: string[] = [];
  return { calls, chat: async ({ system, user }) => { calls.push(system.slice(0, 40) + '|' + user.slice(0, 20000)); const a = answers[Math.min(calls.length - 1, answers.length - 1)]; return { text: typeof a === 'string' ? a : JSON.stringify(a), model: 'mock', provider: 'mock' }; } };
};

describe('Qualité générale : routage par type de site', () => {
  it('détecte le type de site', () => {
    assert.equal(detectSiteType(BD), 'creator');
    assert.equal(detectSiteType('Page de lancement pour un SaaS de facturation'), 'saas');
    assert.equal(detectSiteType('Site pour une association de protection des animaux'), 'association');
    assert.equal(detectSiteType('Plombier à Lyon'), 'local');
  });
  it('le créateur de BD passe par le plan (plus de repli générique) avec illustrations', async () => {
    const { chat, calls } = mockChat([plan()]);
    const site = await generateSiteFromPrompt({ prompt: BD, chat });
    assert.equal(site.siteType, 'creator');
    assert.equal(calls.length, 1, 'un seul appel : plan complet');
    const html = site.files.find((f) => f.path === 'index.html')!.content;
    assert.match(html, /data-illus="https:\/\/image\.pollinations\.ai\//);
    assert.doesNotMatch(html, /dépannage informatique/i);
    assert.ok(site.audit?.ok, `audit : ${site.audit?.issues.join(', ')}`);
  });
  it('plan incomplet : une seule réparation (garde-fou de coût)', async () => {
    const { chat, calls } = mockChat([plan({ people: [], gallery: [] }), plan({ people: [], gallery: [] })]);
    await generateSiteFromPrompt({ prompt: BD, chat });
    assert.equal(calls.length, 1 + MAX_PLAN_REPAIRS);
    assert.match(calls[1], /Il manque/);
  });
  it('le contexte des pièces jointes est transmis au plan', async () => {
    const { chat, calls } = mockChat([plan()]);
    await generateSiteFromPrompt({ prompt: BD, chat, context: 'Tarif planche : 120 €' });
    assert.match(calls[0], /INFORMATIONS FOURNIES PAR LE CLIENT[\s\S]*120 €/);
  });
  it('conseil de design propre au type (pas l’exemple dépanneur)', () => {
    assert.match(planSystemPrompt('creator', false), /Design conseillé pour ce type/);
    assert.doesNotMatch(planSystemPrompt('local', false), /Design conseillé pour ce type/);
  });
});

describe('Qualité générale : hero sans emoji et densité', () => {
  it('audit : refuse emoji dans le hero, sections vides et contenu maigre', () => {
    const bad = auditSite([{ path: 'index.html', content: '<section class="hero"><h1>🦆 Salut</h1></section><section id="vide"><h2>Vide</h2></section>' }]);
    assert.equal(bad.ok, false);
    assert.ok(bad.issues.some((i) => /emoji/.test(i)));
    assert.ok(bad.issues.some((i) => /maigre/.test(i)));
    assert.ok(bad.issues.some((i) => /vide/.test(i)));
  });
  for (const t of ['creator', 'saas', 'association', 'event', 'personal']) {
    it(`site ${t} construit : audit OK, hero imagé sans emoji`, () => {
      const files = buildLocalProSite(plan({ siteType: t }) as any);
      const a = auditSite(files);
      assert.ok(a.ok, a.issues.join(', '));
      const doc = new JSDOM(files.find((f) => f.path === 'index.html')!.content).window.document;
      assert.ok(doc.querySelector('.hero-photo img, .hero-visual img'), 'image hero');
    });
  }
});

describe('Qualité générale : pièces jointes', () => {
  it('limites et erreurs claires', () => {
    const big = { name: 'gros.pdf', type: 'application/pdf', size: ATTACHMENT_LIMITS.maxPdfBytes + 1 };
    const exe = { name: 'virus.exe', type: 'application/x-msdownload', size: 10 };
    const ok = { name: 'logo.png', type: 'image/png', size: 2000 };
    const r = validateAttachments([big, exe, ok]);
    assert.deepEqual(r.accepted, [ok]);
    assert.match(r.errors[0], /trop lourd/);
    assert.match(r.errors[1], /format non pris en charge/);
    const many = validateAttachments(Array.from({ length: 3 }, () => ok), ATTACHMENT_LIMITS.maxFiles - 1);
    assert.equal(many.accepted.length, 1);
    assert.match(many.errors[0], /maximum/);
  });
  it('photos de l’utilisateur placées avant les images génériques', () => {
    const ph = pickPhotos({ ...DEFAULT_LOCAL_PLAN, userImages: [{ src: 'images/upload-1.webp', alt: 'Vitrine' }] } as any, 4);
    assert.equal(ph[0].src, 'images/upload-1.webp');
    assert.notEqual(ph[1].src, 'images/upload-1.webp');
    const html = buildLocalProSite({ ...DEFAULT_LOCAL_PLAN, userImages: [{ src: 'images/upload-1.webp', alt: 'Vitrine' }] } as any).find((f) => f.path === 'index.html')!.content;
    assert.match(html.match(/<(figure class="container hero-photo|aside class="hero-visual)[\s\S]*?<\/(figure|aside)>/)![0], /images\/upload-1\.webp/);
  });
  it('src d’image utilisateur non sûre ignorée', () => {
    const html = buildLocalProSite({ ...DEFAULT_LOCAL_PLAN, userImages: [{ src: 'javascript:alert(1)', alt: 'x' }, { src: 'https://evil.example/x.png', alt: 'y' }] } as any)[0].content;
    assert.doesNotMatch(html, /javascript:alert|evil\.example/);
  });
  it('vision, nom de fichier et couleur dominante', () => {
    assert.deepEqual(parseVisionLines('1. Une vitrine\n2) Un pain', 2), ['Une vitrine', 'Un pain']);
    assert.equal(altFromName('vitrine_boulangerie.jpg'), 'Vitrine boulangerie');
    const px = new Uint8ClampedArray(4 * 400); for (let i = 0; i < px.length; i += 4) px.set([200, 60, 30, 255], i);
    assert.equal(dominantColor(px), '#c83c1e');
  });
  it('illustrations téléchargées une par une et servies en local', async () => {
    const html = buildLocalProSite(plan() as any).find((f) => f.path === 'index.html')!;
    let active = 0, peak = 0, n = 0;
    const m = await materializeIllustrations([html], async () => { active++; peak = Math.max(peak, active); n++; await new Promise((r) => setTimeout(r, 2)); active--; return new Blob([new Uint8Array(4096)], { type: 'image/jpeg' }); });
    assert.equal(peak, 1, 'jamais en parallèle');
    assert.equal(m.assets.length, n);
    assert.doesNotMatch(m.files[0].content, /data-illus=/);
    assert.match(m.files[0].content, /src="images\/illustration-1\.jpg"/);
  });
});
