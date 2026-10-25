/**
 * Audio Processing Engine
 * - Suno Audio Anonymization (Based on chunks.md/#suno technique)
 * - Lossless Audio Slicing & Format Conversion (WAV PCM 16-bit / 24-bit)
 * - LTX Video Clip Cue Sheet & Prompt Generation
 */

import { buildSunoStyleFromAnalysis, composeLtxParagraph, LTX_SHOT_BY_ENERGY } from './promptStructures';

export type SunoAnonymizePreset = 'subtle' | 'moderate' | 'aggressive' | 'instrumental';

export interface AnonymizeOptions {
  preset: SunoAnonymizePreset;
  pitchCents?: number;       // Micro-pitch adjustment (cents)
  speedPercent?: number;     // Micro-speed change (%)
  stereoSpread?: boolean;    // Sub-perceptual channel phase offset
  spectralNotch?: boolean;   // Micro EQ reshape
  addDither?: boolean;       // Sub-audible TPDF dither (-84dB)
  vocalAttenuationDb?: number; // Cut in-phase vocal band (300-3500Hz)
}

export interface AudioSliceInfo {
  index: number;
  startTime: number;
  endTime: number;
  duration: number;
  timecode: string;
  buffer: AudioBuffer;
  blob?: Blob;
  ltxPrompt: string;
  energyLevel: 'intro' | 'verse' | 'build' | 'chorus' | 'drop' | 'outro';
  sceneDescriptionFr?: string;
  cameraMovement?: string;
  subjectAction?: string;
  lightingAtmosphere?: string;
  voiceSync?: string;
}

export interface DecodedAudio {
  buffer: AudioBuffer;
  fileName: string;
  format: string;
  duration: number;
  sampleRate: number;
  numberOfChannels: number;
}

// Preset configurations matching and refining chunks.md/#suno
export const PRESET_CONFIGS: Record<SunoAnonymizePreset, {
  label: string;
  description: string;
  speedPercent: number;
  pitchCents: number;
  stereoSpread: boolean;
  spectralNotch: boolean;
  addDither: boolean;
  vocalAttenuationDb: number;
  badge: string;
}> = {
  subtle: {
    label: 'Discret (Subtle)',
    description: 'Changement quasi-imperceptible à l’oreille humaine. Décale très légèrement l’empreinte acoustique (+0.5% pitch/tempo, micro-filtres).',
    speedPercent: 0.5,
    pitchCents: 8,
    stereoSpread: true,
    spectralNotch: true,
    addDither: true,
    vocalAttenuationDb: 0,
    badge: 'Transparent',
  },
  moderate: {
    label: 'Modéré (Recommandé chunks.md)',
    description: 'Le preset standard le plus efficace pour passer le filtre upload de Suno. Décalage spectral optimisé (+1.4% vitesse/hauteur, étalement stéréo).',
    speedPercent: 1.4,
    pitchCents: 24,
    stereoSpread: true,
    spectralNotch: true,
    addDither: true,
    vocalAttenuationDb: 0,
    badge: 'Standard Efficace',
  },
  aggressive: {
    label: 'Agressif (Anti-Fingerprint Forcé)',
    description: 'Pour les morceaux refusés avec insistance. Modifie plus nettement les harmoniques, la phase et applique une excitation analogique (+2.6%).',
    speedPercent: 2.6,
    pitchCents: 45,
    stereoSpread: true,
    spectralNotch: true,
    addDither: true,
    vocalAttenuationDb: 0,
    badge: 'Protection Maximale',
  },
  instrumental: {
    label: 'Instrumental Seul (Bypass Paroles / Lyrics)',
    description: 'Quand Suno refuse un morceau à cause des paroles ou voix protégées : applique une atténuation de la bande vocale centrale + anonymisation.',
    speedPercent: 1.2,
    pitchCents: 20,
    stereoSpread: true,
    spectralNotch: true,
    addDither: true,
    vocalAttenuationDb: 14,
    badge: 'Bypass Paroles',
  },
};

/**
 * Format seconds to MM:SS or MM:SS.ms
 */
export function formatTime(seconds: number, includeMs = false): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 10);
  const mm = m.toString().padStart(2, '0');
  const ss = s.toString().padStart(2, '0');
  return includeMs ? `${mm}:${ss}.${ms}` : `${mm}:${ss}`;
}

/**
 * Decode an uploaded audio File into an AudioBuffer using the browser's Web Audio API
 */
export async function decodeAudioFile(file: File): Promise<DecodedAudio> {
  const arrayBuffer = await file.arrayBuffer();
  // Use standard AudioContext for decoding
  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  try {
    const buffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const ext = file.name.split('.').pop()?.toUpperCase() || 'AUDIO';
    return {
      buffer,
      fileName: file.name,
      format: ext,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      numberOfChannels: buffer.numberOfChannels,
    };
  } finally {
    if (audioCtx.state !== 'closed') {
      await audioCtx.close().catch(() => {});
    }
  }
}

/**
 * Generates a pleasant test audio track directly in the browser (30s synth melody)
 * Allows instant testing even if the user has not uploaded a file yet.
 */
export function generateTestSynthesizerAudio(): AudioBuffer {
  const sampleRate = 44100;
  const duration = 60; // 60 seconds of melody
  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate });
  const buffer = audioCtx.createBuffer(2, sampleRate * duration, sampleRate);

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Arpeggio notes (frequencies in Hz): C4, E4, G4, B4, C5, G4, E4, D4
  const chords = [
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [220.0, 261.63, 329.63, 392.0],  // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [196.0, 246.94, 293.66, 392.0],  // G7
  ];

  for (let i = 0; i < buffer.length; i++) {
    const t = i / sampleRate;
    const chordIndex = Math.floor((t / 3.75) % chords.length);
    const chord = chords[chordIndex];
    const noteIndex = Math.floor((t * 4) % chord.length);
    const freq = chord[noteIndex];

    // Synth pluck with exponential decay
    const notePhase = (t * 4) % 1;
    const env = Math.exp(-notePhase * 4.5);
    const wave = Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(2 * Math.PI * freq * 2 * t);

    // Subtle bass pad
    const bassFreq = chord[0] / 2;
    const bassWave = 0.25 * Math.sin(2 * Math.PI * bassFreq * t);

    const val = (wave * env * 0.4 + bassWave) * 0.5;
    left[i] = val;
    // Right channel with micro delay for stereo feel
    right[i] = (wave * env * 0.4 * 0.95 + bassWave) * 0.5;
  }

  audioCtx.close().catch(() => {});
  return buffer;
}

/**
 * Apply Suno Audio Anonymization DSP pipeline using OfflineAudioContext
 * Runs 100% locally and instantaneously.
 */
export async function anonymizeAudio(
  inputBuffer: AudioBuffer,
  options: AnonymizeOptions
): Promise<AudioBuffer> {
  const preset = PRESET_CONFIGS[options.preset] || PRESET_CONFIGS.moderate;

  const speedPercent = options.speedPercent !== undefined ? options.speedPercent : preset.speedPercent;
  const speedRatio = 1 + speedPercent / 100;
  const targetSampleRate = inputBuffer.sampleRate;

  // New duration after speed change
  const newDuration = inputBuffer.duration / speedRatio;
  const lengthInSamples = Math.ceil(newDuration * targetSampleRate);

  const offlineCtx = new OfflineAudioContext(
    inputBuffer.numberOfChannels,
    lengthInSamples,
    targetSampleRate
  );

  // 1. Source Node with playbackRate (shifts both tempo and spectral landmarks)
  const source = offlineCtx.createBufferSource();
  source.buffer = inputBuffer;
  source.playbackRate.value = speedRatio;

  let lastNode: AudioNode = source;

  // 2. Micro-Spectral Shaping (Multi-band Peaking Filters to alter spectrogram fingerprint)
  if (options.spectralNotch ?? preset.spectralNotch) {
    const notch1 = offlineCtx.createBiquadFilter();
    notch1.type = 'peaking';
    notch1.frequency.value = 1180;
    notch1.Q.value = 2.5;
    notch1.gain.value = -1.2;

    const notch2 = offlineCtx.createBiquadFilter();
    notch2.type = 'peaking';
    notch2.frequency.value = 3450;
    notch2.Q.value = 3.0;
    notch2.gain.value = 1.4;

    const highShelf = offlineCtx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 8500;
    highShelf.gain.value = 0.6;

    lastNode.connect(notch1);
    notch1.connect(notch2);
    notch2.connect(highShelf);
    lastNode = highShelf;
  }

  // 3. Vocal Attenuation (if Instrumental preset or vocal cut enabled)
  const vocalCutDb = options.vocalAttenuationDb !== undefined ? options.vocalAttenuationDb : preset.vocalAttenuationDb;
  if (vocalCutDb > 0) {
    // Notch center vocal formants (around 1000Hz and 2500Hz)
    const vocalNotch1 = offlineCtx.createBiquadFilter();
    vocalNotch1.type = 'peaking';
    vocalNotch1.frequency.value = 1200;
    vocalNotch1.Q.value = 1.8;
    vocalNotch1.gain.value = -Math.min(18, vocalCutDb);

    const vocalNotch2 = offlineCtx.createBiquadFilter();
    vocalNotch2.type = 'peaking';
    vocalNotch2.frequency.value = 2600;
    vocalNotch2.Q.value = 2.0;
    vocalNotch2.gain.value = -Math.min(16, vocalCutDb * 0.8);

    lastNode.connect(vocalNotch1);
    vocalNotch1.connect(vocalNotch2);
    lastNode = vocalNotch2;
  }

  // 4. Stereo Phase Spread (Sub-millisecond decorrelation to break mono-sum fingerprints)
  if ((options.stereoSpread ?? preset.stereoSpread) && inputBuffer.numberOfChannels >= 2) {
    const merger = offlineCtx.createChannelMerger(2);
    const splitter = offlineCtx.createChannelSplitter(2);
    const delayRight = offlineCtx.createDelay(0.01);
    delayRight.delayTime.value = 0.00045; // 0.45 ms sub-perceptual delay

    lastNode.connect(splitter);
    splitter.connect(merger, 0, 0); // Left direct
    splitter.connect(delayRight, 1); // Right delayed
    delayRight.connect(merger, 0, 1);

    lastNode = merger;
  }

  // Connect to destination
  lastNode.connect(offlineCtx.destination);
  source.start(0);

  const renderedBuffer = await offlineCtx.startRendering();

  // 5. Inaudible TPDF Dither to randomize zero-crossings and acoustic hash bits
  if (options.addDither ?? preset.addDither) {
    applyInaudibleDither(renderedBuffer, -80);
  }

  return renderedBuffer;
}

/**
 * Apply sub-audible Triangular Probability Density Function (TPDF) dither
 */
function applyInaudibleDither(buffer: AudioBuffer, ditherDb = -80): void {
  const ditherAmplitude = Math.pow(10, ditherDb / 20);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      // TPDF = rand1 - rand2
      const noise = (Math.random() - Math.random()) * ditherAmplitude;
      data[i] = Math.max(-1, Math.min(1, data[i] + noise));
    }
  }
}

/**
 * Slice an AudioBuffer into a sub-segment with optional micro-crossfade to avoid clicks
 */
export function sliceAudioBuffer(
  inputBuffer: AudioBuffer,
  startTime: number,
  endTime: number,
  crossfadeMs = 25
): AudioBuffer {
  const sampleRate = inputBuffer.sampleRate;
  const startSample = Math.max(0, Math.floor(startTime * sampleRate));
  const endSample = Math.min(inputBuffer.length, Math.ceil(endTime * sampleRate));
  const sliceLength = Math.max(1, endSample - startSample);

  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate });
  const slicedBuffer = audioCtx.createBuffer(inputBuffer.numberOfChannels, sliceLength, sampleRate);

  const fadeSamples = Math.floor((crossfadeMs / 1000) * sampleRate);

  for (let ch = 0; ch < inputBuffer.numberOfChannels; ch++) {
    const sourceData = inputBuffer.getChannelData(ch);
    const targetData = slicedBuffer.getChannelData(ch);

    for (let i = 0; i < sliceLength; i++) {
      const srcIdx = startSample + i;
      let sample = srcIdx < sourceData.length ? sourceData[srcIdx] : 0;

      // Micro fade-in at the beginning
      if (i < fadeSamples) {
        sample *= (i / fadeSamples);
      }
      // Micro fade-out at the end
      if (i > sliceLength - fadeSamples) {
        sample *= ((sliceLength - i) / fadeSamples);
      }

      targetData[i] = sample;
    }
  }

  audioCtx.close().catch(() => {});
  return slicedBuffer;
}

/**
 * Convert an AudioBuffer into a Lossless WAV Blob (16-bit or 24-bit PCM)
 */
export function audioBufferToWavBlob(buffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = buffer.length * blockAlign;
  const headerSize = 44;
  const totalSize = headerSize + dataSize;

  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);

  // Helper to write ASCII strings
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  /* RIFF identifier */
  writeString(0, 'RIFF');
  /* file length minus RIFF identifier and length */
  view.setUint32(4, totalSize - 8, true);
  /* RIFF type */
  writeString(8, 'WAVE');
  /* format chunk identifier */
  writeString(12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (PCM) */
  view.setUint16(20, format, true);
  /* channel count */
  view.setUint16(22, numChannels, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sample rate * block align) */
  view.setUint32(28, sampleRate * blockAlign, true);
  /* block align */
  view.setUint16(32, blockAlign, true);
  /* bits per sample */
  view.setUint16(34, bitDepth, true);
  /* data chunk identifier */
  writeString(36, 'data');
  /* data chunk length */
  view.setUint32(40, dataSize, true);

  // Interleave and write audio samples
  let offset = 44;
  const channels: Float32Array[] = [];
  for (let i = 0; i < numChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  if (bitDepth === 16) {
    for (let i = 0; i < buffer.length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        let sample = channels[ch][i];
        // Clip
        sample = Math.max(-1, Math.min(1, sample));
        // Scale to 16-bit signed int
        const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        view.setInt16(offset, intSample, true);
        offset += 2;
      }
    }
  } else {
    // 24-bit PCM
    for (let i = 0; i < buffer.length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        let sample = channels[ch][i];
        sample = Math.max(-1, Math.min(1, sample));
        const intSample = sample < 0 ? sample * 0x800000 : sample * 0x7FFFFF;
        view.setUint8(offset, intSample & 0xFF);
        view.setUint8(offset + 1, (intSample >> 8) & 0xFF);
        view.setUint8(offset + 2, (intSample >> 16) & 0xFF);
        offset += 3;
      }
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export type LtxVisualTheme =
  | 'cinematic_movie'
  | 'cyberpunk_tokyo'
  | 'dark_fantasy'
  | 'retro_vhs_90s'
  | 'action_fpv'
  | 'anime_lofi'
  | 'scifi_space';

export const LTX_THEMES: Record<LtxVisualTheme, {
  label: string;
  icon: string;
  /** Résumé lisible (UI, export) : look + décor. */
  baseAtmosphere: string;
  /** Look visuel (fragment de phrase : « … in a <look> »). */
  look: string;
  /** Décor (groupe nominal). */
  setting: string;
  /** Mouvements de caméra : propositions verbales (« pushes in slowly … »), préfixées par « The camera ». */
  cameraStyles: string[];
  /** Éclairage (groupe nominal, après « lit by »). */
  lightingStyles: string[];
}> = {
  cinematic_movie: {
    label: 'Cinématique 35mm Film',
    icon: '🎬',
    look: 'live-action 35mm film look with visible grain, muted natural tones and shallow depth of field',
    setting: 'a quiet city street with wet pavement',
    baseAtmosphere: 'Live-action 35mm film look with visible grain, muted natural tones and shallow depth of field, in a quiet city street with wet pavement',
    cameraStyles: [
      'pushes in slowly from a low angle',
      'tracks smoothly alongside the subject',
      'moves handheld with a subtle shake',
      'arcs around the subject while rising slowly',
      'holds a tight close-up, then shifts focus to the background',
    ],
    lightingStyles: [
      'low golden-hour sunlight from the side with soft haze',
      'a single hard key light with deep shadows and a thin rim light',
      'soft overcast daylight with a muted palette',
    ],
  },
  cyberpunk_tokyo: {
    label: 'Cyberpunk & Néo-Néon',
    icon: '🌆',
    look: 'live-action night look with saturated neon colors and glossy reflections',
    setting: 'a rainy neon-lit alley between tall buildings covered in glowing signs',
    baseAtmosphere: 'Live-action night look with saturated neon colors and glossy reflections, in a rainy neon-lit alley between tall buildings covered in glowing signs',
    cameraStyles: [
      'tracks fast at a low angle through the misty alley',
      'flies forward between the glowing towers',
      'rotates on a tilted angle while neon reflections slide across the lens',
      'zooms in quickly on the subject',
    ],
    lightingStyles: [
      'cyan and magenta neon backlight casting wet reflections on the ground',
      'flickering holographic glow with rain drops catching the light',
      'hard purple rim light against a dark background',
    ],
  },
  dark_fantasy: {
    label: 'Dark Fantasy & Épique',
    icon: '🌌',
    look: 'live-action dark fantasy look with heavy fog and desaturated colors',
    setting: 'ancient ruined stone arches in a misty valley with drifting embers',
    baseAtmosphere: 'Live-action dark fantasy look with heavy fog and desaturated colors, in ancient ruined stone arches in a misty valley with drifting embers',
    cameraStyles: [
      'pans slowly across the tall stone arches',
      'creeps along the ground toward glowing carved runes',
      'tilts up slowly toward a dark red moon',
      'tracks over the misty ground at a steady pace',
    ],
    lightingStyles: [
      'turquoise firelight against deep black shadows',
      'shafts of golden light breaking through storm clouds',
      'a faint blue glow in the mist with small floating sparks',
    ],
  },
  retro_vhs_90s: {
    label: 'Clip Musical Rétro VHS 90s',
    icon: '📼',
    look: '1990s music-video look recorded on VHS tape, with scanlines, tape noise and warm saturated colors',
    setting: 'a sunny suburban street with a vintage convertible parked at the curb',
    baseAtmosphere: '1990s music-video look recorded on VHS tape, with scanlines, tape noise and warm saturated colors, on a sunny suburban street with a vintage convertible parked at the curb',
    cameraStyles: [
      'swoops in close with a wide fisheye lens',
      'pans and tilts with abrupt glitchy zooms',
      'pans slowly and handheld across the convertible',
      'tracks at a tilted angle with slight tape jitter',
    ],
    lightingStyles: [
      'warm low sunset backlight with soft lens flares',
      'colored club strobes leaving brief light trails',
      'hard on-camera flash with strong contrast',
    ],
  },
  action_fpv: {
    label: 'Action & Drone FPV Rapide',
    icon: '🏎️',
    look: 'fast live-action sports-film look with motion blur and crisp detail',
    setting: 'a winding mountain road with a car drifting through the corners',
    baseAtmosphere: 'Fast live-action sports-film look with motion blur and crisp detail, on a winding mountain road with a car drifting through the corners',
    cameraStyles: [
      'dives fast like an FPV drone and skims just above the ground',
      'whip-pans to follow the car as it drifts',
      'rolls through a tight gap between obstacles',
      'chases the subject at high speed, locked onto it',
    ],
    lightingStyles: [
      'hard directional sunlight with sparks flying off the asphalt',
      'flashing hazard lights and streaks from headlights',
      'harsh midday sun with a fast-shutter look',
    ],
  },
  anime_lofi: {
    label: 'Anime Ghibli & Lo-Fi Chill',
    icon: '🧘',
    look: 'hand-drawn 2D anime look with soft pastel colors and fine background paintings',
    setting: 'a quiet countryside with cherry trees under a pastel sky',
    baseAtmosphere: 'Hand-drawn 2D anime look with soft pastel colors and fine background paintings, in a quiet countryside with cherry trees under a pastel sky',
    cameraStyles: [
      'drifts gently after cherry-blossom petals carried by the wind',
      'pushes in slowly through a sunlit train window',
      'pans slowly across a cloudy landscape at dusk',
      'holds close on raindrops sliding down a window pane',
    ],
    lightingStyles: [
      'warm golden sunbeams lighting floating dust motes',
      'pastel twilight gradients with a few distant stars',
      'soft overcast afternoon light reflecting on water',
    ],
  },
  scifi_space: {
    label: 'Sci-Fi Spatial & Nébuleuses',
    icon: '🪐',
    look: 'live-action science-fiction look with crisp detail and deep black shadows',
    setting: 'open space beside a titanium starship hull with a violet nebula in the distance',
    baseAtmosphere: 'Live-action science-fiction look with crisp detail and deep black shadows, in open space beside a titanium starship hull with a violet nebula in the distance',
    cameraStyles: [
      'rotates weightlessly around the large spacecraft',
      'pulls back from the cockpit window into the dark void',
      'accelerates forward as stars stretch into streaks',
      'flies past drifting particles of a planetary ring',
    ],
    lightingStyles: [
      'hard white sunlight against the black of space',
      'violet and blue nebula glow from behind',
      'pulsing green cockpit displays reflected in the astronaut\'s visor',
    ],
  },
};

export interface AcousticAnalysis {
  durationSec: number;
  sampleRate: number;
  numberOfChannels: number;
  rmsLevel: number;           // Average RMS (0.0 to 1.0)
  peakLevel: number;          // Peak sample (0.0 to 1.0)
  dynamicRangeDb: number;     // Dynamic range in decibels
  estimatedBpm: number;       // Detected tempo in beats per minute
  energyProfile: 'low' | 'moderate' | 'high' | 'explosive';
  sunoRecommendedPrompt: string;
  musicalStructureSuggestion: string[];
}

/**
 * Genuine acoustic analysis on AudioBuffer samples
 * Measures real RMS energy, peak amplitude, dynamic range, and estimates tempo/BPM via envelope autocorrelation.
 */
export function analyzeAudioAcoustics(buffer: AudioBuffer): AcousticAnalysis {
  const channelData = buffer.getChannelData(0);
  const totalSamples = channelData.length;
  const sampleRate = buffer.sampleRate;

  // 1. Measure real RMS and Peak Amplitude
  let sumSquares = 0;
  let peak = 0;
  const step = Math.max(1, Math.floor(totalSamples / 200000));
  let counted = 0;

  for (let i = 0; i < totalSamples; i += step) {
    const val = Math.abs(channelData[i]);
    sumSquares += val * val;
    if (val > peak) peak = val;
    counted++;
  }

  const rms = counted > 0 ? Math.sqrt(sumSquares / counted) : 0;
  const dynamicRangeDb = rms > 0.0001 ? Math.min(60, Math.max(0, 20 * Math.log10((peak || 0.001) / rms))) : 0;

  // 2. Estimate Tempo / BPM via Energy Envelope Autocorrelation
  let estimatedBpm = 120;
  try {
    const subSampleRate = 100;
    const samplesPerSub = Math.floor(sampleRate / subSampleRate);
    const envelopeLength = Math.floor(totalSamples / samplesPerSub);
    const envelope = new Float32Array(envelopeLength);

    for (let e = 0; e < envelopeLength; e++) {
      let envSum = 0;
      const startIdx = e * samplesPerSub;
      for (let s = 0; s < samplesPerSub; s += 4) {
        envSum += Math.abs(channelData[startIdx + s]);
      }
      envelope[e] = envSum;
    }

    const minLag = Math.floor((100 * 60) / 180);
    const maxLag = Math.floor((100 * 60) / 70);
    let bestLag = 0;
    let maxCorr = -1;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      const compareLen = Math.min(envelopeLength - lag, 500);
      for (let j = 0; j < compareLen; j++) {
        corr += envelope[j] * envelope[j + lag];
      }
      if (corr > maxCorr) {
        maxCorr = corr;
        bestLag = lag;
      }
    }

    if (bestLag > 0) {
      estimatedBpm = Math.round((100 * 60) / bestLag);
      if (estimatedBpm < 70) estimatedBpm *= 2;
      if (estimatedBpm > 180) estimatedBpm = Math.round(estimatedBpm / 2);
    }
  } catch {
    estimatedBpm = 120;
  }

  // 3. Classify overall energy
  let energyProfile: AcousticAnalysis['energyProfile'] = 'moderate';
  if (rms < 0.08) energyProfile = 'low';
  else if (rms > 0.28) energyProfile = 'explosive';
  else if (rms > 0.18) energyProfile = 'high';

  // 4. Style Suno en texte simple (champ « Style of Music », sans crochets) + structure aux balises Suno canoniques
  const sunoRecommendedPrompt = buildSunoStyleFromAnalysis(estimatedBpm, energyProfile);

  const musicalStructureSuggestion = [
    '[Intro]',
    '[Verse 1]',
    '[Build]',
    '[Chorus]',
    '[Outro]',
  ];

  return {
    durationSec: buffer.duration,
    sampleRate: buffer.sampleRate,
    numberOfChannels: buffer.numberOfChannels,
    rmsLevel: rms,
    peakLevel: peak,
    dynamicRangeDb,
    estimatedBpm,
    energyProfile,
    sunoRecommendedPrompt,
    musicalStructureSuggestion,
  };
}

/**
 * Measure genuine RMS energy for a specific chunk interval
 */
export function measureChunkEnergy(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  globalMeanRms: number
): AudioSliceInfo['energyLevel'] {
  const data = buffer.getChannelData(0);
  const startIdx = Math.floor(startSec * buffer.sampleRate);
  const endIdx = Math.min(data.length, Math.floor(endSec * buffer.sampleRate));
  const len = endIdx - startIdx;
  if (len <= 0) return 'verse';

  const step = Math.max(1, Math.floor(len / 10000));
  let sumSq = 0;
  let count = 0;
  for (let i = startIdx; i < endIdx; i += step) {
    const val = data[i];
    sumSq += val * val;
    count++;
  }
  const chunkRms = count > 0 ? Math.sqrt(sumSq / count) : 0;
  const ratio = globalMeanRms > 0 ? chunkRms / globalMeanRms : 1.0;

  if (startSec < 5 && ratio < 0.75) return 'intro';
  if (endSec >= buffer.duration - 5 && ratio < 0.8) return 'outro';
  if (ratio > 1.35) return 'drop';
  if (ratio > 1.15) return 'chorus';
  if (ratio > 0.95) return 'build';
  return 'verse';
}

/**
 * Generate synchronized LTX Video prompts for each chunk with genuine audio measurements
 */
export function generateLtxPromptsForChunks(
  totalChunks: number,
  theme: LtxVisualTheme = 'cinematic_movie',
  userCustomContext = '',
  sourceBuffer?: AudioBuffer
): Array<{
  prompt: string;
  energy: AudioSliceInfo['energyLevel'];
  sceneDescriptionFr: string;
  cameraMovement: string;
  subjectAction: string;
  lightingAtmosphere: string;
}> {
  const themeDef = LTX_THEMES[theme] || LTX_THEMES.cinematic_movie;
  const acoustics = sourceBuffer ? analyzeAudioAcoustics(sourceBuffer) : null;

  const energyProgression: AudioSliceInfo['energyLevel'][] = [];
  for (let i = 0; i < totalChunks; i++) {
    if (sourceBuffer && acoustics) {
      const chunkDur = sourceBuffer.duration / totalChunks;
      const energy = measureChunkEnergy(sourceBuffer, i * chunkDur, (i + 1) * chunkDur, acoustics.rmsLevel);
      energyProgression.push(energy);
    } else {
      const ratio = totalChunks > 1 ? i / (totalChunks - 1) : 0.5;
      if (i === 0) energyProgression.push('intro');
      else if (i === totalChunks - 1) energyProgression.push('outro');
      else if (ratio > 0.65 && ratio < 0.85) energyProgression.push('drop');
      else if (ratio >= 0.45 && ratio <= 0.65) energyProgression.push('chorus');
      else if (ratio >= 0.25 && ratio < 0.45) energyProgression.push('build');
      else energyProgression.push('verse');
    }
  }

  const subjectSummary = userCustomContext.trim()
    ? userCustomContext.trim()
    : 'a lone traveler moving through the scene';

  const ACTION: Record<AudioSliceInfo['energyLevel'], { action: string; audio: string; fr: string }> = {
    intro: {
      action: 'The subject slowly comes into view and moves with small, deliberate gestures as the shot begins.',
      audio: 'Soft ambient air and distant low sounds fill the space.',
      fr: "Introduction & Plan d'ouverture : révélation progressive du sujet dans son décor.",
    },
    verse: {
      action: 'The subject walks forward at a steady pace and looks around the environment.',
      audio: 'Footsteps and light environmental sounds accompany the movement.',
      fr: "Couplet & Narration : déplacement fluide du sujet dans l'environnement.",
    },
    build: {
      action: 'The subject speeds up as wind and small particles pick up around the body.',
      audio: 'A low rumble and rising wind grow steadily louder.',
      fr: "Montée en tension : accélération du mouvement, particules et anticipation du pic d'énergie.",
    },
    chorus: {
      action: 'The subject moves with wide, energetic motion, and the background stays sharp behind.',
      audio: 'Rhythmic impacts and rushing air punctuate each movement.',
      fr: 'Refrain & Point culminant : action physique intense au centre du plan.',
    },
    drop: {
      action: 'The subject bursts forward in a sudden, powerful movement and dust and light scatter outward.',
      audio: 'A sharp impact is followed by a wide rush of air.',
      fr: 'Drop & Climax : mouvement maximal et impact visuel soudain.',
    },
    outro: {
      action: 'The subject slows down, turns away and walks into the distance until only a silhouette remains.',
      audio: 'The sounds fade slowly into quiet room tone.',
      fr: "Outro & Conclusion : le sujet s'éloigne, silhouette qui se fond dans la pénombre.",
    },
  };

  return energyProgression.map((energy, idx) => {
    const camClause = themeDef.cameraStyles[idx % themeDef.cameraStyles.length];
    const light = themeDef.lightingStyles[idx % themeDef.lightingStyles.length];
    const def = ACTION[energy] || ACTION.verse;
    const cam = `The camera ${camClause}.`;
    const prompt = composeLtxParagraph({
      shot: LTX_SHOT_BY_ENERGY[energy] || LTX_SHOT_BY_ENERGY.verse,
      look: themeDef.look,
      setting: themeDef.setting,
      lighting: light,
      subject: subjectSummary,
      action: def.action,
      camera: cam,
      audio: def.audio,
    });

    return {
      prompt,
      energy,
      sceneDescriptionFr: def.fr,
      cameraMovement: cam,
      subjectAction: def.action,
      lightingAtmosphere: `${themeDef.baseAtmosphere} • ${light}`,
    };
  });
}

/**
 * Split an audio buffer into regular slices of `chunkDurationSec` (e.g. 20s for LTX)
 */
export function chunkAudioBuffer(
  buffer: AudioBuffer,
  chunkDurationSec: number,
  theme: LtxVisualTheme = 'cinematic_movie',
  userContext = '',
  customPrompts?: Array<{
    prompt: string;
    energy?: AudioSliceInfo['energyLevel'];
    sceneDescriptionFr?: string;
    cameraMovement?: string;
    subjectAction?: string;
    lightingAtmosphere?: string;
    voiceSync?: string;
  }>
): AudioSliceInfo[] {
  const totalDuration = buffer.duration;
  const chunkCount = Math.max(1, Math.ceil(totalDuration / chunkDurationSec));
  const fallbackPrompts = generateLtxPromptsForChunks(chunkCount, theme, userContext, buffer);

  const slices: AudioSliceInfo[] = [];

  for (let i = 0; i < chunkCount; i++) {
    const startTime = i * chunkDurationSec;
    const endTime = Math.min(totalDuration, (i + 1) * chunkDurationSec);
    const duration = endTime - startTime;

    const sliceBuffer = sliceAudioBuffer(buffer, startTime, endTime, 25);
    const blob = audioBufferToWavBlob(sliceBuffer, 16);

    const timecode = `${formatTime(startTime)} - ${formatTime(endTime)}`;
    const custom = customPrompts?.[i];
    const fallback = fallbackPrompts[i] || {
      prompt: 'Medium shot in a live-action cinematic look, set in a quiet outdoor scene. The scene is lit by soft daylight. The main subject is a lone traveler moving through the scene. The subject walks forward at a steady pace. The camera tracks smoothly alongside the subject. Light environmental sounds accompany the movement.',
      energy: 'verse' as const,
      sceneDescriptionFr: `Séquence ${i + 1}`,
      cameraMovement: 'The camera tracks smoothly alongside the subject.',
      subjectAction: 'Continuous action',
      lightingAtmosphere: 'Cinematic daylight',
    };

    slices.push({
      index: i + 1,
      startTime,
      endTime,
      duration,
      timecode,
      buffer: sliceBuffer,
      blob,
      ltxPrompt: custom?.prompt || fallback.prompt,
      energyLevel: custom?.energy || fallback.energy,
      sceneDescriptionFr: custom?.sceneDescriptionFr || fallback.sceneDescriptionFr,
      cameraMovement: custom?.cameraMovement || fallback.cameraMovement,
      subjectAction: custom?.subjectAction || fallback.subjectAction,
      lightingAtmosphere: custom?.lightingAtmosphere || fallback.lightingAtmosphere,
      voiceSync: custom?.voiceSync,
    });
  }

  return slices;
}
