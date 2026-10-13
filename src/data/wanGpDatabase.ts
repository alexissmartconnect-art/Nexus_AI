// Base de données de référence technique et d'optimisation pour Wan2GP (WanGP v12.72+)
// Conçue pour l'optimisation des prompts et des paramètres d'inférence pour chaque outil de la suite WanGP.

export interface WanGpModelConfig {
  id: string;
  name: string;
  baseModelType: string;
  category: 't2v' | 'i2v' | 'v2v_edit' | 'controlnet' | 'audio_avatar' | 'motion' | 'multi_shot';
  categoryLabel: string;
  badge: string;
  badgeColor: string;
  description: string;
  idealUseCases: string[];
  recommendedParams: {
    resolution: string;
    videoLength: number;
    durationSeconds: string;
    forceFps: number | string;
    numInferenceSteps: number;
    sampleSolver: 'unipc' | 'euler' | 'dpm++' | 'causvid' | 'lcm';
    flowShift: number;
    guidancePhases: number;
    switchThreshold: number;
    guidanceScale: number;
    guidance2Scale?: number;
    guidance3Scale?: number;
    videoPromptType?: string;
    imagePromptType?: string;
    denoisingStrength?: number;
    maskingStrength?: number;
    controlNetWeight?: number;
    altGuidanceScale?: number;
    skipStepsCacheType?: 'tea' | 'mag' | 'none';
    skipStepsMultiplier?: number;
    multiPromptsGenType?: 'FG' | 'W' | 'PW' | 'G';
  };
  vramGuidance: {
    minVram: string;
    profileMmgp: string;
    quantizationTip: string;
  };
  promptEngineeringRules: string[];
  negativePrompt: string;
  templatePrompt: string;
  examplePrompt: string;
  configJsonSnippet: Record<string, any>;
}

export interface WanGpHardwareProfile {
  vramCategory: '6-8gb' | '8-12gb' | '12-16gb' | '16-24gb' | '24gb+';
  label: string;
  vramRange: string;
  mmgpProfile: number;
  mmgpProfileName: string;
  recommendedCheckpoint: string;
  attentionBackend: string;
  resolutionAdvice: string;
  cacheAdvice: string;
  tips: string[];
}

export const WANGP_HARDWARE_PROFILES: WanGpHardwareProfile[] = [
  {
    vramCategory: '6-8gb',
    label: 'GPU Modeste (6 à 8 Go)',
    vramRange: '6 - 8 Go VRAM (GTX 1060, RTX 2060, RTX 3070 8G, RTX 4060 8G)',
    mmgpProfile: 5,
    mmgpProfileName: 'Extreme Low-Memory (ou 4.5)',
    recommendedCheckpoint: 'INT8 Quanto, GGUF Q4 ou Wan 1.3B / Wan 5B',
    attentionBackend: 'SDPA (Pascal) ou SageAttention 1.0.6 (Turing) / 2.2.0',
    resolutionAdvice: '832x480 natif, puis upscaling spatial FlashVSR ou SeedVR2 post-génération',
    cacheAdvice: 'TeaCache activé (skip_steps_multiplier=1.75)',
    tips: [
      'Désactivez impérativement l’accélération matérielle du navigateur (scripts start-chrome-no-gpu) pour récupérer 1 à 4 Go de VRAM.',
      'Utilisez override_profile=4.5 ou 5 dans la configuration.',
      'Priorisez les résolutions 832x480 (480p) et activez RIFLEx pour les vidéos de plus de 5s.',
    ],
  },
  {
    vramCategory: '8-12gb',
    label: 'GPU Moyen (8 à 12 Go)',
    vramRange: '8 - 12 Go VRAM (RTX 3060 12G, RTX 4070 12G, Apple Silicon 16G)',
    mmgpProfile: 4,
    mmgpProfileName: 'Dynamic Offload (Par Défaut)',
    recommendedCheckpoint: 'FP8 (e4m3), INT8 Quanto ou GGUF Q4/Q5',
    attentionBackend: 'SageAttention 2.2.0 (Ampere / Ada)',
    resolutionAdvice: '832x480 natif avec 40-50 pas, ou 720p avec modèles distillés / Lightning',
    cacheAdvice: 'TeaCache ou MagCache activé pour +30-50% de vitesse',
    tips: [
      'Le profil 4 offre le compromis parfait entre vitesse et sécurité mémoire.',
      'Pour le 720p, privilégiez le rendu en 832x480 avec DLSS 5 ou FlashVSR.',
      'Avec Wan 2.2, l’architecture Dual-Expert MoE Temporel s’exécute fluidement couche par couche.',
    ],
  },
  {
    vramCategory: '12-16gb',
    label: 'GPU Confort (12 à 16 Go)',
    vramRange: '12 - 16 Go VRAM (RTX 4070 Ti Super 16G, RTX 4080 16G, RX 7800 XT)',
    mmgpProfile: 4,
    mmgpProfileName: 'Dynamic Offload Haute Vitesse (ou Profil 2)',
    recommendedCheckpoint: 'FP8 ou BF16 natif (avec profil 4/2)',
    attentionBackend: 'SageAttention 2.2.0 ou Sol-Attn (RTX 40xx)',
    resolutionAdvice: '1280x720 natif direct ou 832x480 ultra-rapide',
    cacheAdvice: 'MagCache activé (ratios par couche calibrés)',
    tips: [
      'Activez Sol-Attn sur RTX 40xx pour un gain de +15-25% sans dégradation visuelle.',
      'Permet d’exécuter Bernini-R en Video-to-Video avec 1 à 2 images de référence complètes.',
      'Animate 2 KV-Cache peut être basculé en mode "GPU (Faster)".',
    ],
  },
  {
    vramCategory: '16-24gb',
    label: 'GPU Pro (16 à 24 Go)',
    vramRange: '16 - 24 Go VRAM (RTX 3090 24G, RTX 4090 24G, RX 7900 XTX 24G)',
    mmgpProfile: 2,
    mmgpProfileName: 'Modular VRAM + RAM Mirror (ou Profil 1)',
    recommendedCheckpoint: 'BF16 natif complet',
    attentionBackend: 'FlashAttention-2 ou SageAttention 2',
    resolutionAdvice: '1280x720 (720p) natif sur 81-121 frames',
    cacheAdvice: 'First Block Cache ou TeaCache selon besoin',
    tips: [
      'Le profil 2 conserve les tenseurs miroirs en RAM système pour commuter instantanément de modèle.',
      'Permet d’utiliser Bernini-R 14B avec vidéo complète + 3 images de référence sans ralentissement.',
      'Upsampler PiD ou Qwen VAE PiD(1.5) direct au décodage.',
    ],
  },
  {
    vramCategory: '24gb+',
    label: 'Station de Travail & Datacenter (24 Go+)',
    vramRange: '24 - 80 Go VRAM (RTX 4090, A100, H100, H200, B200)',
    mmgpProfile: 1,
    mmgpProfileName: 'Full VRAM + RAM Mirror',
    recommendedCheckpoint: 'BF16 natif non quantifié',
    attentionBackend: 'Sol-Attn, FlashAttention-2 ou Compilation PyTorch (torch.compile)',
    resolutionAdvice: '1280x720 et multi-phases Two-Phase Latent Upscaling vers 1080p/4K',
    cacheAdvice: 'Aucun saut nécessaire, inférence pleine fidélité',
    tips: [
      'Profil 1 : tout reste en VRAM, 0 milliseconde de déchargement.',
      'Activez `compile: ["transformer", "transformer2"]` pour compiler le DiT et gagner 30% de vitesse brute.',
      'Génération simultanée vidéo + audio stéréo 48 kHz native (LTX-2 22B Distilled).',
    ],
  },
];

export const WANGP_MODELS_DATABASE: WanGpModelConfig[] = [
  {
    id: 'wangp_wan22_t2v',
    name: 'Wan 2.2 Text-to-Video (T2V) 14B Dual-Expert',
    baseModelType: 't2v_2_2',
    category: 't2v',
    categoryLabel: 'Text-to-Video',
    badge: 'Wan 2.2 MoE Dual-Expert',
    badgeColor: 'border-purple-500/40 bg-purple-500/10 text-purple-300',
    description:
      'Génération cinématographique pure à partir d’une description textuelle. Exploite la nouvelle architecture Dual-Expert temporelle : un modèle High Noise pour les mouvements et la composition macro, suivi d’un modèle Low Noise pour le photoréalisme et la micro-texture.',
    idealUseCases: [
      'Plans cinématographiques autonomes et narratifs sans image source',
      'Plans avec caméra en mouvement (dolly push, tracking, panoramique)',
      'Environnements atmosphériques complexes (brouillard volumétrique, pluie, éclairage cinématique)',
      'Génération haute fidélité anatomique humaine et physique organique',
    ],
    recommendedParams: {
      resolution: '1280x720',
      videoLength: 81,
      durationSeconds: '5.06s (81 frames à 16 fps)',
      forceFps: 16,
      numInferenceSteps: 45,
      sampleSolver: 'unipc',
      flowShift: 12.0,
      guidancePhases: 2,
      switchThreshold: 875,
      guidanceScale: 4.0,
      guidance2Scale: 3.0,
      imagePromptType: 'T',
      skipStepsCacheType: 'tea',
      skipStepsMultiplier: 1.75,
      multiPromptsGenType: 'G',
    },
    vramGuidance: {
      minVram: '12 Go (FP8/INT8 Quanto) ou 24 Go (BF16)',
      profileMmgp: 'Profil 4 (12-16G) ou Profil 1 (24G+)',
      quantizationTip: 'Sur 12 Go VRAM, utiliser le checkpoint FP8 ou INT8 Quanto avec SageAttention 2.',
    },
    promptEngineeringRules: [
      'Structure primordiale : [Valeur de plan et mouvement de caméra] + [Sujet principal et apparence détaillée] + [Action concrète et micro-mouvements] + [Décor et météo] + [Éclairage et optique].',
      'Bannir les mots vides de sens ("photorealistic, 8k, trending on artstation") et utiliser du vocabulaire de chef opérateur ("35mm anamorphic lens, shallow depth of field, natural volumetric morning backlight, fine film grain").',
      'Toujours spécifier la physique des éléments légers (cheveux, fumée, poussière en suspension, reflets d’eau) pour ancrer le réalisme temporel.',
    ],
    negativePrompt:
      'static, cartoon, 3d render, plastic skin, oversaturated, fast cuts, deformed hands, extra limbs, blurry, stuttering motion, text, watermark, logo, low resolution, overexposed',
    templatePrompt:
      '[VALEUR DE PLAN ET MOUVEMENT DE CAMÉRA : ex. Slow cinematic forward dolly push-in, low-angle shot] of [SUJET PRINCIPAL ET APPARENCE DÉTAILLÉE : ex. a seasoned deep-sea diver in a weathered bronze retro-futuristic diving suit], [ACTION CONCRÈTE ET MICRO-MOUVEMENTS : ex. slowly kneeling down to examine a bioluminescent coral formation, gently reaching out with a gloved hand]. [DÉCOR ET ENVIRONNEMENT : ex. Sunken ancient gothic cathedral on the ocean floor, schools of iridescent jellyfish drifting past stained glass ruins]. [ÉCLAIRAGE ET COLORIMÉTRIE : ex. Beams of volumetric turquoise sunlight filtering through deep water, ambient organic glow]. [QUALITÉ CINÉMATOGRAPHIQUE : ex. 35mm anamorphic lens, shallow depth of field, delicate floating water particles, authentic motion blur, natural film grain].',
    examplePrompt:
      'Slow cinematic forward dolly push-in, medium-close low-angle shot of a weary cybernetic detective in a damp charcoal trench coat, standing under flickering neon signs in a rain-drenched Tokyo alley. He raises a glowing holographic lighter to ignite a cigarette, thin ribbons of smoke curling upward into the misty air as raindrops splash off his metallic prosthetic fingers. Neon-lit puddle reflections, steam venting from street grates, shallow depth of field, cinematic teal and amber color grade, 35mm film texture, authentic organic motion.',
    configJsonSnippet: {
      client_id: '',
      prompt: 'A cinematic drone shot...',
      image_prompt_type: 'T',
      resolution: '1280x720',
      video_length: 81,
      force_fps: 16,
      num_inference_steps: 45,
      sample_solver: 'unipc',
      flow_shift: 12.0,
      guidance_phases: 2,
      switch_threshold: 875,
      guidance_scale: 4.0,
      guidance2_scale: 3.0,
      skip_steps_cache_type: 'tea',
      skip_steps_multiplier: 1.75,
      override_profile: -1,
    },
  },
  {
    id: 'wangp_wan22_i2v',
    name: 'Wan 2.2 Image-to-Video (I2V) 14B',
    baseModelType: 'i2v_2_2',
    category: 'i2v',
    categoryLabel: 'Image-to-Video',
    badge: 'Image Start (I2V)',
    badgeColor: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    description:
      'Animation cinématique fluide et photoréaliste à partir d’une image de départ (`Start Image`). Wan 2.2 I2V partage la même structure que T2V, permettant d’appliquer les LoRAs de style et de caméra T2V directement sur vos images fixes.',
    idealUseCases: [
      'Donner vie à une photo de portrait, de mode ou un rendu 3D fixe',
      'Créer des plans d’ouverture ou de dialogue avec mouvements de tête et regards naturels',
      'Mettre en mouvement des paysages avec brise dans les arbres et reflets d’eau',
      'Génération vidéo contrôlée par une image de concept art',
    ],
    recommendedParams: {
      resolution: '1280x720',
      videoLength: 81,
      durationSeconds: '5.06s (81 frames à 16 fps)',
      forceFps: 16,
      numInferenceSteps: 40,
      sampleSolver: 'unipc',
      flowShift: 5.0,
      guidancePhases: 2,
      switchThreshold: 900,
      guidanceScale: 3.5,
      guidance2Scale: 3.5,
      imagePromptType: 'S',
      denoisingStrength: 0.9,
      maskingStrength: 0.1,
      skipStepsCacheType: 'tea',
      skipStepsMultiplier: 1.75,
    },
    vramGuidance: {
      minVram: '12 Go VRAM',
      profileMmgp: 'Profil 4',
      quantizationTip: 'Aligner impérativement la résolution de génération sur les proportions exactes de l’image source.',
    },
    promptEngineeringRules: [
      'RÈGLE D’OR I2V : Ne décrivez JAMAIS les détails statiques déjà visibles sur l’image (couleur des yeux, forme des vêtements, décor fixe).',
      'Concentrez 100% de votre prompt sur la cinématique, les mouvements corporels, la trajectoire caméra et la physique dynamique.',
      'Spécifiez les micro-mouvements : battements de cils, respiration de la poitrine, déviation du regard, mèches de cheveux dans le vent.',
    ],
    negativePrompt:
      'morphing, sudden jerky jumps, face distortion, multiple faces, zooming jitter, artificial distortion, static image, cartoonish animation, camera shake',
    templatePrompt:
      'The camera [MOUVEMENT DE CAMÉRA : ex. gently pulls back while executing a subtle clockwise roll]. [SUJET : ex. The character] [MICRO-MOUVEMENT DU VISAGE : ex. blinks softly, shifts gaze from the distance toward the lens, and exhales with a slight subtle smile]. [MOUVEMENT DU CORPS OU DES MAINS : ex. Slowly raising their right hand to adjust the collar]. [PHYSIQUE DYNAMIQUE DES ÉLÉMENTS : ex. Wind gently rustles the loose strands of hair and the fabric of the coat, dust particles drift lazily through the light beam]. Smooth continuous kinematic motion, natural physics, consistent lighting throughout.',
    examplePrompt:
      'The camera performs a slow cinematic push-in on the woman’s face. She blinks naturally, turns her head slightly toward the open window on the left, and a soft melancholic smile forms on her lips. A gentle breeze catches her dark wavy hair, blowing strands across her cheek while the sheer curtain behind her sways gracefully in the afternoon breeze. Natural eye saccades, lifelike organic breathing motion, flawless facial consistency.',
    configJsonSnippet: {
      image_prompt_type: 'S',
      resolution: '1280x720',
      video_length: 81,
      force_fps: 16,
      num_inference_steps: 40,
      sample_solver: 'unipc',
      flow_shift: 5.0,
      guidance_phases: 2,
      switch_threshold: 900,
      guidance_scale: 3.5,
      guidance2_scale: 3.5,
      denoising_strength: 0.9,
      masking_strength: 0.1,
    },
  },
  {
    id: 'wangp_lightning_v2',
    name: 'Wan 2.2 Enhanced Lightning v2 14B (Timeline 4-Step)',
    baseModelType: 'i2v_2_2',
    category: 'i2v',
    categoryLabel: 'Génération Ultra-Rapide (4 Steps)',
    badge: '4-Step Lightning Timeline',
    badgeColor: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    description:
      'Pipeline de génération vidéo ultra-accéléré en 4 étapes seulement ! Offre une compréhension contextuelle extraordinaire des chorégraphies caméra et des timelines seconde par seconde grâce à sa syntaxe dédiée.',
    idealUseCases: [
      'Génération ultra-rapide (5 à 15 secondes par vidéo selon GPU)',
      'Chorégraphies de caméra multi-angles complexes (0s -> 1s -> 2s -> 3s -> 4s -> 5s)',
      'Itérations rapides et storyboarding animé',
      'Production en masse de plans dynamiques pour clips et réseaux sociaux',
    ],
    recommendedParams: {
      resolution: '1280x720',
      videoLength: 81,
      durationSeconds: '5.06s (81 frames)',
      forceFps: 16,
      numInferenceSteps: 4,
      sampleSolver: 'euler',
      flowShift: 5.0,
      guidancePhases: 2,
      switchThreshold: 900,
      guidanceScale: 1.0,
      guidance2Scale: 1.0,
      imagePromptType: 'S',
      multiPromptsGenType: 'FG',
    },
    vramGuidance: {
      minVram: '12 Go VRAM',
      profileMmgp: 'Profil 4',
      quantizationTip: 'Guidage unitaire obligatoire (`guidance_scale = 1.0`). Ne jamais augmenter le CFG sur un modèle distillateur 4 steps.',
    },
    promptEngineeringRules: [
      'SYNTAXE TIMELINE OBLIGATOIRE : Découpez impérativement le prompt seconde par seconde avec la structure `(at 0 seconds: ...) (at 1 second: ...)`.',
      'Assurez-vous que `multi_prompts_gen_type` est réglé sur "FG" (Full Generation) afin de ne pas découper la timeline en jobs séparés.',
      'Le prompt négatif doit rester vide ou désactivé car le modèle est entraîné en guidage CFG unitaire.',
    ],
    negativePrompt: '',
    templatePrompt:
      '(at 0 seconds: [Plan initial, cadrage et position de départ du sujet, caméra statique ou légère amorce]).\n(at 1 second: [Début du mouvement d\'action, amorce du mouvement de caméra ou léger zoom]).\n(at 2 seconds: [Accélération ou pivot de l\'action, changement d\'angle de caméra : tracking ou panoramique]).\n(at 3 seconds: [Point culminant de l\'action, mouvement caméra orbital ou travelling fluide]).\n(at 4 seconds: [Gros plan ou focus sur les détails fins de l\'action en cours]).\n(at 5 seconds: [Stabilisation finale de l\'action, recadrage harmonieux et fin du plan]).',
    examplePrompt:
      '(at 0 seconds: wide frontal shot of an artisan barista standing behind a rustic dark wood espresso bar, warm ambient cafe lighting, camera static).\n(at 1 second: medium shot from the front as he lifts a gleaming stainless steel milk pitcher, tilting it with precision, slight camera push-in).\n(at 2 seconds: camera shifts to a high-angle side view, tracking his steady hands as silky steamed microfoam pours into a ceramic cup).\n(at 3 seconds: smooth 180-degree camera orbit around the cup, capturing the intricate rosetta latte art blooming on the coffee surface).\n(at 4 seconds: tight macro close-up on the blooming foam pattern, steam rising gently under warm spotlight reflections).\n(at 5 seconds: camera pulls back to a balanced medium shot as the barista places the finished cup on a wooden saucer with a satisfied smile).',
    configJsonSnippet: {
      image_prompt_type: 'S',
      resolution: '1280x720',
      video_length: 81,
      num_inference_steps: 4,
      sample_solver: 'euler',
      flow_shift: 5.0,
      guidance_phases: 2,
      switch_threshold: 900,
      guidance_scale: 1.0,
      guidance2_scale: 1.0,
      multi_prompts_gen_type: 'FG',
    },
  },
  {
    id: 'wangp_shotplan',
    name: 'Wan 2.2 ShotPlan 14B (Cinématographie Multi-Plans avec Hard Cuts)',
    baseModelType: 'shotplan_t2v_2_2',
    category: 'multi_shot',
    categoryLabel: 'Multi-Plans / Cinématographie',
    badge: 'ShotPlan Prompt Relay (Hard Cuts)',
    badgeColor: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    description:
      'Génère une séquence cinématographique complète comportant 2 à 4 plans distincts coupés franc (hard cuts) au sein d’une seule vidéo de 81 frames à 16 fps, tout en maintenant l’identité du personnage et la cohérence de l’univers grâce au Prompt Relay.',
    idealUseCases: [
      'Générer un mini-film complet (Plan large -> Plan moyen -> Gros plan)',
      'Changement d’angle dramatique instantané (hard cut) sans coupure externe',
      'Cohérence narrative avec le même personnage dans différents axes de caméra',
      'Production de spots publicitaires condensés en 5 secondes',
    ],
    recommendedParams: {
      resolution: '832x480',
      videoLength: 81,
      durationSeconds: '5.06s (81 frames)',
      forceFps: 16,
      numInferenceSteps: 50,
      sampleSolver: 'unipc',
      flowShift: 5.0,
      guidancePhases: 2,
      switchThreshold: 875,
      guidanceScale: 5.0,
      guidance2Scale: 5.0,
      imagePromptType: 'T',
      multiPromptsGenType: 'FG',
    },
    vramGuidance: {
      minVram: '12 Go VRAM',
      profileMmgp: 'Profil 4',
      quantizationTip: 'La résolution native d’entraînement de ShotPlan est 832x480 (480p).',
    },
    promptEngineeringRules: [
      'STRUCTURE OBLIGATOIRE : Écrire d’abord un paragraphe décrivant le personnage et le style commun à toute la séquence.',
      'Découper ensuite les plans avec les balises de pourcentages temporels contigus : `[0%:33%]`, `[33%:66%]`, `[66%:]`.',
      'Chaque plan doit spécifier explicitement le cadrage, l’axe caméra et l’action en cours.',
    ],
    negativePrompt:
      'static, blurry, jump cut glitch, duplicate characters, discontinuous outfit, distorted eyes, 3d render, cartoon, oversaturated, low quality',
    templatePrompt:
      '[DESCRIPTION GLOBALE COMMUNE : Personnage récurrent, style visuel, lumière, environnement, contraintes de continuité].\n[0%:33%] [PLAN 1 : Établissement de la scène, plan large, cadrage initial, action de départ].\n[33%:66%] [PLAN 2 : Hard cut vers plan moyen ou travelling latéral, progression de l\'action].\n[66%:] [PLAN 3 : Hard cut vers gros plan serré ou contre-plongée dramatique, résolution de la scène].',
    examplePrompt:
      'A coherent cinematic narrative sequence inside an antique dimly lit bookstore, the same elegant scholar wearing wire-rimmed glasses and a tweed waistcoat throughout, warm tungsten lamplight, floating dust motes, cinematic 35mm continuity.\n[0%:33%] Wide establishing shot from the end of a narrow aisle lined with towering bookshelves, as the scholar walks slowly toward the camera inspecting book spines.\n[33%:66%] Medium side tracking shot as he stops, reaches up to a high mahogany shelf, and carefully slides out a heavy leather-bound grimoire with embossed gold lettering.\n[66%:] Tight intimate close-up on his focused face and hands as he opens the book, the pale yellow pages fluttering while his eyes widen in quiet awe.',
    configJsonSnippet: {
      image_prompt_type: 'T',
      resolution: '832x480',
      video_length: 81,
      num_inference_steps: 50,
      sample_solver: 'unipc',
      flow_shift: 5.0,
      guidance_phases: 2,
      switch_threshold: 875,
      guidance_scale: 5.0,
      guidance2_scale: 5.0,
      multi_prompts_gen_type: 'FG',
    },
  },
  {
    id: 'wangp_bernini_replace',
    name: 'Wan 2.2 Bernini-R 14B (Édition Vidéo & Remplacement Vêtement/Objet)',
    baseModelType: 'bernini',
    category: 'v2v_edit',
    categoryLabel: 'Édition Vidéo & Références',
    badge: 'Bernini-R Video-to-Video Edit',
    badgeColor: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
    description:
      'Modèle d’édition vidéo directe assisté par images de référence. Permet de remplacer des vêtements, accessoires ou objets dans une vidéo source tout en préservant le visage, la posture corporelle, les mouvements et le décor de fond.',
    idealUseCases: [
      'Remplacer la tenue d’une personne filmée par un vêtement issu d’une photo de référence (Virtual Try-On Vidéo)',
      'Modifier un objet tenu en main ou présent dans la scène',
      'Modifier la météo ou l’atmosphère sans altérer la vidéo d’origine',
      'Changer de style vestimentaire tout en préservant le mouvement réel',
    ],
    recommendedParams: {
      resolution: '832x480',
      videoLength: 81,
      durationSeconds: '5.06s (81 frames)',
      forceFps: 16,
      numInferenceSteps: 40,
      sampleSolver: 'unipc',
      flowShift: 5.0,
      guidancePhases: 2,
      switchThreshold: 875,
      guidanceScale: 4.0,
      guidance2Scale: 4.0,
      videoPromptType: 'VI',
      controlNetWeight: 1.25,
      altGuidanceScale: 4.5,
    },
    vramGuidance: {
      minVram: '12 Go (V2V simple) ou 16 Go (V2V + images de référence)',
      profileMmgp: 'Profil 4 ou 2',
      quantizationTip: 'Ne pas utiliser de LoRA accélérateur lors de l’utilisation de références d’images sur Bernini.',
    },
    promptEngineeringRules: [
      'Désigner les médias en langage naturel : "in the source video" et "from the reference image".',
      'Formuler une clause de préservation obligatoire : "Preserve the person\'s face, body shape, pose, bodily motion, camera framing, lighting, shadows, and the background completely unchanged."',
      'Décrire précisément comment le nouvel élément doit réagir à la physique de la scène (plis du tissu, reflets de lumière).',
    ],
    negativePrompt:
      'face distortion, changing background, altered camera path, jittery fabric, temporal flickering, disfigured body, artifacts',
    templatePrompt:
      'Replace [ÉLÉMENT CIBLÉ DANS LA VIDÉO SOURCE : ex. the person\'s blue denim jacket] in the source video with [ÉLÉMENT DE L\'IMAGE DE RÉFÉRENCE : ex. the crimson embroidered bomber jacket] from the reference image. Preserve the person\'s face, hair, body shape, original pose, bodily motion, camera framing, lighting, shadows, and the background completely unchanged. Keep the clothing folds and physical movement stable across all frames with no flickering.',
    examplePrompt:
      'Replace the man\'s plain grey hoodie in the source video with the brown vintage shearling leather jacket from the reference image. Preserve the person\'s face, facial expressions, hairstyle, walking motion, background street, camera movement, and natural shadows. Match the original scene lighting, perspective, and natural fabric creases flawlessly across all frames.',
    configJsonSnippet: {
      video_prompt_type: 'VI',
      image_prompt_type: 'T',
      resolution: '832x480',
      video_length: 81,
      num_inference_steps: 40,
      flow_shift: 5.0,
      sample_solver: 'unipc',
      guidance_phases: 2,
      switch_threshold: 875,
      guidance_scale: 4.0,
      guidance2_scale: 4.0,
      control_net_weight: 1.25,
      alt_guidance_scale: 4.5,
    },
  },
  {
    id: 'wangp_vace_inpaint',
    name: 'Wan VACE 14B (ControlNet Vidéo Inpainting & Remplacement avec Masque)',
    baseModelType: 'vace_14B',
    category: 'controlnet',
    categoryLabel: 'ControlNet Vidéo & Masquage',
    badge: 'VACE Video Inpainting',
    badgeColor: 'border-blue-500/40 bg-blue-500/10 text-blue-300',
    description:
      'Architecture ControlNet vidéo dédiée. Permet de remplacer un personnage ou un objet détouré à l’aide d’un masque vidéo (généré avec l’outil intégré Matanyone), en respectant la pose OpenPose, la profondeur ou les contours.',
    idealUseCases: [
      'Remplacement d’acteur filmé par un personnage de synthèse ou cosplay',
      'Inpainting vidéo propre d’objets indésirables ou de logos',
      'Modification chirurgicale d’une zone spécifique de la vidéo',
      'Génération guidée par squelette OpenPose extrait d’une vidéo réelle',
    ],
    recommendedParams: {
      resolution: '832x480',
      videoLength: 81,
      durationSeconds: '5.06s (81 frames)',
      forceFps: 16,
      numInferenceSteps: 40,
      sampleSolver: 'unipc',
      flowShift: 5.0,
      guidancePhases: 1,
      switchThreshold: 0,
      guidanceScale: 5.0,
      videoPromptType: 'VAI',
      controlNetWeight: 1.0,
    },
    vramGuidance: {
      minVram: '12 Go VRAM',
      profileMmgp: 'Profil 4',
      quantizationTip: 'Zone masque blanc (255) = zone modifiée / Noir (0) = zone intacte.',
    },
    promptEngineeringRules: [
      'Décrire le nouveau sujet et stipuler qu’il remplace la zone masquée en épousant la gestuelle.',
      'Exiger l’intégration photométrique : "Integrate seamlessly with the background lighting, casting accurate ground shadows".',
      'Préciser la stabilité du décor non masqué.',
    ],
    negativePrompt:
      'blurry, deformed, extra fingers, low quality, artifacts in unmasked area, floating subject, missing contact shadows',
    templatePrompt:
      '[DESCRIPTION DU NOUVEAU SUJET : ex. A heroic medieval knight in polished fluted steel plate armor with a white fur mantle], replacing the masked subject in the video while matching the exact underlying body pose, posture, and movements. [INTEGRATION DANS LA SCÈNE : ex. Integrate seamlessly with the background lighting, casting accurate ground shadows, realistic armor metal reflections]. Keep the unmasked background and camera movement perfectly stable.',
    examplePrompt:
      'A futuristic cybernetic cyborg with glowing orange optical sensors and brushed carbon fiber plating, replacing the masked actor in the video while faithfully following the original human running motion, body turns, and arm swings. Seamless lighting integration, realistic environmental reflections on the chassis, natural contact shadows on the asphalt.',
    configJsonSnippet: {
      video_prompt_type: 'VAI',
      resolution: '832x480',
      video_length: 81,
      num_inference_steps: 40,
      flow_shift: 5.0,
      sample_solver: 'unipc',
      guidance_scale: 5.0,
      control_net_weight: 1.0,
    },
  },
  {
    id: 'wangp_multitalk_infinitetalk',
    name: 'Wan MultiTalk & InfiniteTalk (Avatar Parlant & Synchro Labiale)',
    baseModelType: 'infinitetalk',
    category: 'audio_avatar',
    categoryLabel: 'Avatar Vidéo & Audio',
    badge: 'Lip-Sync & Mémoire Longue',
    badgeColor: 'border-pink-500/40 bg-pink-500/10 text-pink-300',
    description:
      'Génération d’avatars parlants haute fidélité synchronisés sur une piste audio vocale, avec support de mémoire persistante et fenêtres glissantes infinies pour des discours continus sans perte d’identité.',
    idealUseCases: [
      'Création d’un présentateur, formateur ou porte-parole virtuel parlant',
      'Synchronisation labiale exacte sur une voix off ou un fichier de podcast',
      'Vidéos éducatives et tutoriels longs de plusieurs minutes',
      'Avatars pour réseaux sociaux en format vertical 720x1280',
    ],
    recommendedParams: {
      resolution: '832x480',
      videoLength: 81,
      durationSeconds: 'Modulable par audio (81 frames par fenêtre)',
      forceFps: 25,
      numInferenceSteps: 35,
      sampleSolver: 'euler',
      flowShift: 7.0,
      guidancePhases: 1,
      switchThreshold: 0,
      guidanceScale: 5.0,
      imagePromptType: 'S',
      videoPromptType: '0KI',
    },
    vramGuidance: {
      minVram: '12 Go VRAM',
      profileMmgp: 'Profil 4',
      quantizationTip: 'La cadence de MultiTalk est 25 FPS native. Utiliser une piste vocale propre et débruitée.',
    },
    promptEngineeringRules: [
      'Image de départ (`image_start`) : choisir un portrait net, de face ou 3/4 face, avec la bouche fermée au repos.',
      'Décrire les micro-expressions d’élocution : hochements de tête, clignements d’yeux, pauses expressives, mouvements de sourcils.',
      'Utiliser les commandes mémoire `[/store_mem]`, `[/load_mem=man]`, `[/drop_mem]` pour préserver l’identité sur les très longs discours multi-fenêtres.',
    ],
    negativePrompt:
      'lip desync, robotic mouth movement, distorted teeth, face drifting, unnatural blinking, static shoulders, audio glitches',
    templatePrompt:
      'Close-up cinematic portrait of [DESCRIPTION DU LOCUTEUR : ex. an articulate female news anchor in a tailored navy blazer], speaking naturally and expressively in perfect lip-sync with the incoming audio track. [ÉMOTIONS ET MICRO-EXPRESSIONS : ex. subtle brow movements, thoughtful pauses, engaging eye contact, natural head tilts]. [DÉCOR ET LUMIÈRE : ex. Modern broadcasting studio background with soft bokeh lighting]. Perfectly locked facial identity, photorealistic teeth and tongue articulation, zero temporal jitter.',
    examplePrompt:
      'Medium close-up portrait of a charismatic bearded professor in a dimly lit lecture hall, speaking enthusiastically with authentic articulation matched to the speech rhythm, subtle smiles, expressive hand gestures occasionally entering the lower frame, warm ambient library illumination, crisp 4k detail.',
    configJsonSnippet: {
      image_prompt_type: 'S',
      video_prompt_type: '0KI',
      resolution: '832x480',
      video_length: 81,
      force_fps: 25,
      num_inference_steps: 35,
      sample_solver: 'euler',
      flow_shift: 7.0,
      guidance_scale: 5.0,
      sliding_window_size: 81,
      sliding_window_overlap: 9,
    },
  },
  {
    id: 'wangp_animate2_driving',
    name: 'Wan Animate 2 (Animation par Driving Video)',
    baseModelType: 'animate2',
    category: 'motion',
    categoryLabel: 'Transfert de Mouvement & Animation',
    badge: 'Animate 2 + KV Cache',
    badgeColor: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
    description:
      'Prend une image de personnage et une vidéo de contrôle ("driving video") pour animer le personnage selon la gestuelle et les expressions de la vidéo guide. Intègre un KV-Cache accéléré permettant un gain de vitesse de +50%.',
    idealUseCases: [
      'Animer une photo ou une illustration fixe à partir de votre propre vidéo webcam',
      'Reproduire une chorégraphie de danse complexe sur un avatar fixe',
      'Transfert d’expressions faciales dynamiques',
    ],
    recommendedParams: {
      resolution: '832x480',
      videoLength: 65,
      durationSeconds: '4.06s (65 frames)',
      forceFps: 'control',
      numInferenceSteps: 40,
      sampleSolver: 'dpm++',
      flowShift: 5.0,
      guidancePhases: 1,
      switchThreshold: 0,
      guidanceScale: 3.0,
      imagePromptType: 'S',
      videoPromptType: 'UV',
    },
    vramGuidance: {
      minVram: '12 Go VRAM (KV-Cache en RAM) ou 16 Go+ (KV-Cache en GPU)',
      profileMmgp: 'Profil 4',
      quantizationTip: 'Régler animate2_kv_cache sur "Enabled (GPU)" pour +50% de rapidité si la VRAM le permet.',
    },
    promptEngineeringRules: [
      'Renseigner à la fois le `prompt` (décrivant le personnage cible) et `alt_prompt` (décrivant la driving video).',
      'Forcer `force_fps` sur "control" pour caler automatiquement la cadence sur la vidéo de commande.',
      'Utiliser le solveur "dpm++" recommandé pour Animate 2.',
    ],
    negativePrompt:
      'deformed face, unnatural anatomy, jittery motion, missing limbs, low resolution, clothing tearing',
    templatePrompt:
      'Prompt principal : [DESCRIPTION DU PERSONNAGE CIBLE ET STYLE : ex. A young woman in a red dress performs a graceful dance routine, spinning and waving her arms, studio lighting, full body, photorealistic].\nDriving Video Prompt (alt_prompt) : [DESCRIPTION DE LA VIDÉO DE COMMANDE : ex. A person dancing and gesturing in a neutral studio].',
    examplePrompt:
      'Prompt : A martial artist in black silk robes executing a fluid tai chi sequence, serene forest clearing, morning fog, graceful limb trajectories, photorealistic.\nAlt Prompt : A person performing tai chi movements on an indoor mat with clear silhouette.',
    configJsonSnippet: {
      image_prompt_type: 'S',
      video_prompt_type: 'UV',
      resolution: '832x480',
      video_length: 65,
      num_inference_steps: 40,
      sample_solver: 'dpm++',
      flow_shift: 5.0,
      guidance_scale: 3.0,
      force_fps: 'control',
    },
  },
  {
    id: 'wangp_ltx2_soundtrack',
    name: 'LTX-2 / LTX-2.3 Distilled 1.1 22B (Vidéo + Bande Sonore & Dialogue Natif)',
    baseModelType: 'ltx2_22B_distilled_1_1',
    category: 't2v',
    categoryLabel: 'Vidéo + Audio Stéréo Natif',
    badge: 'Vidéo + Audio 48kHz Stéréo',
    badgeColor: 'border-red-500/40 bg-red-500/10 text-red-300',
    description:
      'Modèle vidéo colossal de 22 milliards de paramètres capable de générer simultanément la vidéo cinématographique ET une bande sonore stéréo 48 kHz complète (bruitages ambiants, musique et dialogues parlés entre guillemets).',
    idealUseCases: [
      'Générer un plan de cinéma avec ambiance sonore et dialogues synchronisés en un seul run',
      'Scènes de dialogue avec répliques parlées naturelles',
      'Paysages sonores immersifs (pluie sur vitre, moteurs, foule, feu qui crépite)',
    ],
    recommendedParams: {
      resolution: '1280x720',
      videoLength: 241,
      durationSeconds: '10 secondes à 24 fps',
      forceFps: 24,
      numInferenceSteps: 8,
      sampleSolver: 'unipc',
      flowShift: 5.0,
      guidancePhases: 1,
      switchThreshold: 0,
      guidanceScale: 1.0,
    },
    vramGuidance: {
      minVram: '16 Go VRAM (profil 4) ou 24 Go (profil 1)',
      profileMmgp: 'Profil 4 ou 1',
      quantizationTip: 'Modèle distillé à 8 pas d’inférence ultra-rapides. Activer l’option "Generate Video & Soundtrack".',
    },
    promptEngineeringRules: [
      'Insérer les répliques de dialogue directement entre guillemets dans le prompt pour que le modèle les synthétise vocalement !',
      'Décrire le paysage acoustique : réverbération de la pièce, bruit des pas, tintement de verres, vent dans les branches.',
      'Indiquer le ton et le timbre de la voix (voix grave, murmure, rire étouffé, voix rauque).',
    ],
    negativePrompt: '',
    templatePrompt:
      '[DÉCOR, ATMOSPHÈRE ET SITUATION : ex. A warm sunlit kitchen on a quiet Sunday morning]. The camera starts in a tight cinematic close-up on [PERSONNAGE 1 : ex. an elderly craftsman with kind expressive eyes]. He speaks in a gentle voice: "[DIALOGUE PERSONNAGE 1 : ex. We built this table forty years ago, and it hasn\'t wobbled once.]" The camera slowly pans to reveal [PERSONNAGE 2 : ex. his teenage granddaughter listening attentively]. She laughs softly and replies: "[DIALOGUE PERSONNAGE 2 : ex. That\'s because you made it to survive an earthquake, Grandpa.]" [PAYSAGE SONORE ET BRUITAGES : ex. Sound of warm natural spoken dialogue with room reverberation, the soft clinking of the ceramic mug on wood, birds chirping outside]. Cinematic lighting, shallow depth of field.',
    examplePrompt:
      'A rainy harbor tavern at night. The camera begins in a moody medium shot of a weather-beaten sea captain sitting by a foggy window. He takes a sip from his glass, sets it down with a heavy clink, looks directly toward his crewmate and mutters grimly: "The tide is turning earlier than expected. If we don\'t cast off now, we\'re trapped till dawn." The camera slowly dollies forward as the sound of howling coastal wind rattles the windowpanes, rain hammers against the glass, and distant harbor foghorns echo rhythmically across the cold water.',
    configJsonSnippet: {
      resolution: '1280x720',
      video_length: 241,
      force_fps: 24,
      num_inference_steps: 8,
      guidance_scale: 1.0,
      custom_settings: {
        generate_audio: true,
      },
    },
  },
];
