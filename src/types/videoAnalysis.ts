export interface VideoViralAnalysis {
  id: string;
  title: string;
  detectedLanguage: string;
  durationEstimated: string;
  platformCategory: 'tiktok' | 'shorts' | 'reels' | 'youtube_long' | 'linkedin';
  viralScore: number; // 0 - 100
  scores: {
    hookStrength: number; // 0 - 100
    retentionPacing: number; // 0 - 100
    emotionalImpact: number; // 0 - 100
    shareability: number; // 0 - 100
    algorithmFit: number; // 0 - 100
  };
  executiveSummary: string;
  hookAnalysis: {
    hookText: string;
    hookType: string;
    hookRating: 'S-Tier' | 'A-Tier' | 'B-Tier' | 'Needs Improvement';
    whyItWorks: string;
    alternativeHooks: string[];
  };
  timelineBreakdown: Array<{
    timestamp: string;
    phase: string;
    actionDescription: string;
    spokenText: string;
    retentionSignal: 'high' | 'medium' | 'drop_risk';
    editingTip: string;
    /** Observé dans la vidéo (optionnel : absent si non observable). */
    shotType?: string;
    cameraMove?: string;
    onScreenText?: string;
    /** Même description visuelle, en anglais, pour les générateurs. */
    visualDescriptionEn?: string;
  }>;
  /** Style visuel OBSERVÉ (jamais déduit du titre) — sert à « Recréer cette vidéo ». */
  visualStyle?: {
    subjects?: string;
    setting?: string;
    lighting?: string;
    colors?: string;
    cameraWork?: string;
    textOverlays?: string;
    musicVoice?: string;
    pacing?: string;
    aspectRatio?: string;
    en?: Partial<Record<'subjects' | 'setting' | 'lighting' | 'colors' | 'cameraWork' | 'textOverlays' | 'musicVoice' | 'pacing', string>>;
  };
  psychologicalTriggers: Array<{
    trigger: string;
    explanation: string;
  }>;
  keyThemes: string[];
  targetAudience: {
    persona: string;
    painPoint: string;
    desire: string;
  };
  transcriptSegments: Array<{
    time: string;
    speaker: string;
    text: string;
  }>;
  fullTranscript: string;
  speakingSpeedWpm: number;
  analysisMethod?: 'multimodal_direct' | 'transcript_grounded' | 'metadata_web_grounded';
  isDirectAudioPresent?: boolean;
  /** Vidéo réellement regardée par Gemini (aujourd'hui : URL YouTube lue en direct). */
  watchedVideoUrl?: string;
  watchedVideoProvider?: 'youtube';
  realVideoStats?: {
    views?: number;
    likes?: number;
    comments?: number;
    shares?: number;
    authorName?: string;
    authorHandle?: string;
    authorAvatar?: string;
    soundTitle?: string;
    videoDownloadUrl?: string;
    coverUrl?: string;
    extractedVia?: string;
    /** Identifiant YouTube : alimente le lecteur synchronisé de l'application. */
    videoId?: string;
    watchUrl?: string;
  };
  remakeBlueprint: {
    titleIdea: string;
    suggestedHook: string;
    stepByStepScript: Array<{
      shot: string;
      visualDirection: string;
      audioVoiceover: string;
      onScreenText: string;
      soundEffectOrMusic: string;
    }>;
    recommendedHashtags: string[];
    thumbnailConcept: string;
    bestCallToAction: string;
  };
}

export interface VideoPresetExample {
  id: string;
  title: string;
  platform: 'tiktok' | 'shorts' | 'reels' | 'youtube_long';
  views: string;
  niche: string;
  description: string;
  sampleTranscript: string;
  sampleAnalysis: VideoViralAnalysis;
}
