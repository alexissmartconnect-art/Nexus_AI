import { ApiKeyRecord } from '../types';
import { executeOrchestratedChat, getActiveUserEmail } from './orchestratorEngine';

export interface LinkedInPost {
  hook: string;
  body: string;
  callToAction: string;
  hashtags: string[];
  fullPost: string;
}

export interface TwitterThread {
  tweets: string[];
  hashtags: string[];
}

export interface InstagramCarouselSlide {
  slideNumber: number;
  title: string;
  content: string;
  bgGradient: string;
}

export interface InstagramCarousel {
  title: string;
  slides: InstagramCarouselSlide[];
  caption: string;
  hashtags: string[];
}

/**
 * Generates an optimized, high-engagement LinkedIn Post.
 */
export async function generateLinkedInPost(
  topic: string,
  tone: 'professional' | 'casual' | 'expert' = 'expert',
  apiKeys: ApiKeyRecord[],
  selectedModel: string = 'gemini-3.5-flash'
): Promise<LinkedInPost> {
  const prompt = `Tu es un Copywriter LinkedIn numéro 1. Rédige un post LinkedIn viral et à forte valeur ajoutée sur : "${topic}".
Ton : ${tone}.
Structure obligatoire :
1. Une phrase d'accroche (Hook)percutante qui stoppe le scroll.
2. 3 à 5 paragraphes courts espacés avec puces ou emojis discrets.
3. Une question d'engagement ou Call To Action clair à la fin.
4. 5 hashtags stratégiques à la fin.

Format exact attendu dans ta réponse :
HOOK:
[L'accroche ici]

BODY:
[Le corps du post ici]

CTA:
[La question ou le CTA ici]

HASHTAGS:
#tag1 #tag2 #tag3 #tag4 #tag5`;

  const res = await executeOrchestratedChat({
    messages: [{ id: '1', role: 'user', content: prompt, time: '' }],
    selectedModel,
    apiKeys,
    userEmail: getActiveUserEmail(),
  });

  const text = res.text || '';
  const hookMatch = text.match(/HOOK:\n([\s\S]+?)(?=\n\nBODY:|\nBODY:|$)/i);
  const bodyMatch = text.match(/BODY:\n([\s\S]+?)(?=\n\nCTA:|\nCTA:|$)/i);
  const ctaMatch = text.match(/CTA:\n([\s\S]+?)(?=\n\nHASHTAGS:|\nHASHTAGS:|$)/i);
  const hashtagsMatch = text.match(/HASHTAGS:\n([\s\S]+?)$/i);

  const hook = hookMatch?.[1]?.trim() || `💡 Pourquoi ${topic} change la donne aujourd'hui ?`;
  const body = bodyMatch?.[1]?.trim() || text;
  const cta = ctaMatch?.[1]?.trim() || 'Et vous, quelle est votre vision sur le sujet ? Dites-le moi en commentaire !';
  const hashtagsRaw = hashtagsMatch?.[1]?.trim() || '#Innovation #Tech #AI #Business #Growth';
  const hashtags = hashtagsRaw.split(/\s+/).filter((h) => h.startsWith('#'));

  const fullPost = `${hook}\n\n${body}\n\n${cta}\n\n${hashtags.join(' ')}`;

  return {
    hook,
    body,
    callToAction: cta,
    hashtags,
    fullPost,
  };
}

/**
 * Generates an Instagram Carousel (5 slides content + visual design prompts).
 */
export async function generateInstagramCarousel(
  topic: string,
  apiKeys: ApiKeyRecord[],
  selectedModel: string = 'gemini-3.5-flash'
): Promise<InstagramCarousel> {
  const prompt = `Rédige un carrousel Instagram viral de 5 slides sur : "${topic}".
Pour chaque slide, fournis :
- Titre accrocheur (max 5 mots)
- Contenu ultra-condensé (2 à 3 points clés max)

Ensuite, fournis la légende (caption) Instagram et 8 hashtags.

Format structuré exact :
SLIDE 1: [Titre] | [Contenu]
SLIDE 2: [Titre] | [Contenu]
SLIDE 3: [Titre] | [Contenu]
SLIDE 4: [Titre] | [Contenu]
SLIDE 5: [Titre] | [Contenu]

CAPTION:
[Légende Instagram complète avec emojis]

HASHTAGS:
#tag1 #tag2 #tag3 #tag4 #tag5 #tag6 #tag7 #tag8`;

  const res = await executeOrchestratedChat({
    messages: [{ id: '1', role: 'user', content: prompt, time: '' }],
    selectedModel,
    apiKeys,
    userEmail: getActiveUserEmail(),
  });

  const text = res.text || '';
  const slides: InstagramCarouselSlide[] = [];
  const gradients = [
    'from-violet-600 to-indigo-900',
    'from-blue-600 to-cyan-900',
    'from-emerald-600 to-teal-900',
    'from-purple-600 to-pink-900',
    'from-amber-600 to-orange-900',
  ];

  for (let i = 1; i <= 5; i++) {
    const slideRegex = new RegExp(`SLIDE ${i}:\\s*([^|]+)\\|\\s*([\\s\\S]+?)(?=\\nSLIDE|\\nCAPTION:|$)`, 'i');
    const match = text.match(slideRegex);
    if (match) {
      slides.push({
        slideNumber: i,
        title: match[1].trim(),
        content: match[2].trim(),
        bgGradient: gradients[i - 1],
      });
    } else {
      slides.push({
        slideNumber: i,
        title: `Slide ${i} - ${topic}`,
        content: `Point clé ${i} à retenir sur ${topic}.`,
        bgGradient: gradients[i - 1],
      });
    }
  }

  const captionMatch = text.match(/CAPTION:\n([\s\S]+?)(?=\nHASHTAGS:|$)/i);
  const hashtagsMatch = text.match(/HASHTAGS:\n([\s\S]+?)$/i);

  const caption = captionMatch?.[1]?.trim() || `Découvrez les secrets de ${topic} en 5 slides ! 🚀 Save this post!`;
  const hashtagsRaw = hashtagsMatch?.[1]?.trim() || '#Tech #AI #InstagramTips #Growth #Design #Innovation #Future #Success';
  const hashtags = hashtagsRaw.split(/\s+/).filter((h) => h.startsWith('#'));

  return {
    title: topic,
    slides,
    caption,
    hashtags,
  };
}
