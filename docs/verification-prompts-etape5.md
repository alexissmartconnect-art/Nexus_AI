# Vérification réelle des cartes média (étape 5)

Modèle : gemini-3.5-flash-lite (API Gemini réelle) — exécuté le 2026-10-25T19:55:54.568Z (UTC) par `scripts/verify-prompt-structures.ts`.
Ancien = cartes de la branche etape-4-byok ; Nouveau = src/data/mediaPromptCards.ts. Validation par src/lib/promptStructures.ts.
Les sorties sont stochastiques : trois exécutions ont donné (nouveau) 14/18, 12/18 puis 17/18 ; l'ancien format est jugé selon la structure officielle (il échoue par construction sur H3/Suno car ses champs/format diffèrent).

## Conformes (ancien → nouveau), dernière exécution
- p8_ltx2_cinematic : 0/4 → 4/4
- p9_minimax_h3 : 0/4 → 3/4
- p_kling_cinematic : 2/2 → 2/2
- p_krea2_realtime : 0/2 → 2/2
- p_suno_master : 0/4 → 4/4
- p_suno_style : 2/2 → 2/2

## Échecs restants (nouveau)
- p9_minimax_h3 #2 : Chaque dialogue <d>…</d> doit être précédé d'un identifiant de locuteur (S1).

## Exemples avant / après (idée n°1)

### p8_ltx2_cinematic — old (KO: Le prompt LTX doit être un seul paragraphe (pas de saut de ligne ni de liste). | Pas de liste à puces : décrire en prose continue.)

```text
En tant que réalisateur et prompt engineer spécialisé dans **LTX Video 2.0 / LTX-2**, je sais que ce modèle excelle particulièrement dans le rendu de la physique corporelle complexe, l'interaction des fluides (pluie) et la gestion des optiques anamorphiques à fort contraste cinématique. 

Voici ton prompt optimisé et ta note de mise en scène.

### 1. Le Prompt Final (Prêt à copier-coller)

> Dynamic low-angle tracking shot, fast lateral pan following a cyberpunk female runner mid-air as she executes a high-speed parkour leap across a massive neon-lit Tokyo rooftop gap. Heavy nocturnal rain, volumetric fog, and swirling high-velocity glowing neon water droplets frozen mid-air by motion blur. Cinematic 35mm anamorphic lens, striking cyberpunk color palette with deep obsidian shadows, electric cyan and magenta neon rim lighting, wet asphalt reflections, photorealistic 4K, 24fps, hyper-detailed skin textures and glowing cyberware, physically accurate cloth and hair simulation in gale-force wind.

---

### 2. Note de Mise en Scène (Réalisation & Timing)

*   **Mouvements clés :** Le plan commence par capter l'impulsion de la coureuse sur le bord du premier toit (gauche du cadre). Pendan
```

### p8_ltx2_cinematic — new (OK)

```text
A cinematic cyberpunk action film shot on location in Tokyo at night with a gritty, tense visual style. The scene is set on a rain-slicked neon-lit rooftop with towering skyscrapers and glowing holographic advertisements in the background. A female runner in a soaked tactical jacket sprints forward, leaps off the ledge across a wide chasm toward the opposite roof, and lands in a hard sliding roll. Her jaw is clenched tight, and her eyes are wide with focused adrenaline. The camera rapidly tracks alongside her sideways, matching her speed before tilting down to follow her landing. The audio features a heavy downpour slamming onto metal roofing, screeching futuristic sirens in the distance, and a low pulsing synth-bass rhythm.
```

### p9_minimax_h3 — old (KO: Champ integrated_multimodal_description manquant. | Champ overall_soundscape manquant.)

```text
En tant que superviseur de plan et prompt engineer spécialisé pour **MiniMax Hailuo H3 (Video-01)**, j'ai optimisé ton idée pour exploiter pleinement ses points forts : la fluidité des interactions physiques, le réalisme des textures mouillées et les mouvements de caméra dynamiques.

Voici le prompt prêt à l'emploi (en anglais, requis par le modèle) suivi des paramètres de génération recommandés.

### Prompt Optimisé (Prêt à l'emploi)

> **[Shot Type & Camera Motion]** : Dynamic low-angle tracking shot, fast-paced lateral motion following the runner, complex camera arc matching the trajectory of the jump, subtle natural handheld drift.
> 
> **[Primary Physical Action]** : A female cyberpunk runner in mid-air leaping across a wide gap between two rain-slicked Tokyo rooftops at night, powerful leg extension, fluid airborne momentum, landing seamlessly on the opposite wet concrete edge with a natural physical absorption impact.
> 
> **[Human Details & Micro-Expressions]** : Intense focused gaze locked on the landing point, slight strain visible in jaw muscles, realistic breathing chest movement, wet strands of dark hair sticking to her face, tactical techwear fabric clinging to her sk
```

### p9_minimax_h3 — new (OK)

```text
integrated_multimodal_description: [Shot 1] Cinematic, live-action, a young woman wearing a neon-yellow utility jacket leaps across the gap between two wet concrete rooftops in Tokyo at night, heavy rain falling through purple and cyan neon lights reflecting in puddles. Her face shows a sharp, determined expression with gritted teeth and short, visible breaths in the cool air. She launches from the edge, body extended mid-air, and lands in a rolling motion. The camera tracks right with medium amplitude at fast speed, following her trajectory from one roof to the other. At 00:04.500, the camera cuts to a medium close-up shot of her face as she pushes herself up from the wet ground, water droplets splashing around her boots, while the camera pushes in with small amplitude at slow speed toward her intense eyes.

overall_soundscape: Heavy relentless rain pounding against concrete and metal rooftop structures, mixed with distant urban traffic hums, low electronic synthesizer pulses from billboards, and the sharp physical sound of rubber-soled boots sliding and splashing on wet asphalt upon landing.

non_diegetic_music: Dark cyberpunk synthwave track with a driving electronic bassline, w
```

### p_suno_master — old (KO: Pack Title / Style of Music / Exclude Styles / Lyrics absent (format non reconnu). | Style trop long (2632).)

```text
*(Enfile sa veste en cuir usée, pose son café filtre tiède sur la console Neve 8078, ajuste ses lunettes de soleil en intérieur et regarde l'écran de contrôle avec un sourire confiant).*

Salut l'artiste. Ici ton Directeur Artistique et Ingé Son. Pour ce road trip de nuit sur la côte, cette nostalgie amère de la fin de l'été, on va chercher une vibe **Indie Folk Acoustique teinté de Pop Moderne** — dans l'esprit d'un Bon Iver nocturne croisé avec la mélancolie organique de Fleetwood Mac. Pas de plastique, pas d'effets numériques cheap. On veut du bois, de la sueur, de l'air salin et de l'analogique pur. 

Voici ton pack de production clé en main pour **Suno v6 (Moteur 48kHz, Stéréo Spatialisée)**. Copie, colle, et laisse la magie opérer.

---

### 1. 🎛️ CHAMP « STYLE OF MUSIC » (Pour Suno v6 Custom Mode)

**Style Prompt Principal v6 (Optimisé <150 caractères) :**
> Indie folk acoustic, 110 BPM, A minor, warm analog tape, wooden acoustic guitar fingerpicking, live brushed drums, Neve console, 48kHz binaural

**Style Prompt Variante v6 (Version plus intimiste & nocturne) :**
> Melancholic indie pop, 110 BPM, A minor, close-mic male vocals, warm tube bass, subtle vinyl warmth, organi
```

### p_suno_master — new (OK)

```text
{
 "title": "Neon Coastline",
 "style": "synthwave, late summer road trip, nostalgic mood, ethereal male vocals, analog synthesizer arpeggios, gated drums, warm bassline, 110 bpm, a minor, cinematic production",
 "excludeStyles": "heavy metal, acoustic guitar, fast drums, aggressive vocals, modern pop",
 "lyrics": "[Intro]\n[Verse 1: soft, intimate vocals]\nDashboard glowing red\nSalt air fills my head\nCity fading far behind\nGhost towns in my mind\n\n[Pre-Chorus]\nAugust slipping through the glass\nShadows of the things we passed\n\n[Chorus]\nDrive into the neon night\nOcean fading out of sight\nEnd of summer, fading slow\nNowhere else I need to go\n\n[Verse 2]\nHeadlights on the empty lane\nChasing down the fading pain\nTape is playing our old song\nWhere we used to belong\n\n[Pre-Chorus]\nAugust slipping through the glass\nShadows of the things we passed\n\n[Chorus]\nDrive into the neon night\nOcean fading out of sight\nEnd of summer, fading slow\nNowhere else I need to go\n\n[Bridge]\nWarm wind on the coastal highway\nNothing left to say\n(Fade away)\n\n[Instrumental Break]\n\n[Chorus]\nDrive into the neon night\nOcean fading out of sight\nEnd of summer, fading slow\nNowhere e
```
