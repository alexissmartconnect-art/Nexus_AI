/**
 * Audio Processing Engine
 * - Suno Audio Anonymization (Based on chunks.md/#suno technique)
 * - Lossless Audio Slicing & Format Conversion (WAV PCM 16-bit / 24-bit)
 * - LTX Video Clip Cue Sheet & Prompt Generation
 */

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
  baseAtmosphere: string;
  cameraStyles: string[];
  lightingStyles: string[];
}> = {
  cinematic_movie: {
    label: 'Cinématique 35mm Film',
    icon: '🎬',
    baseAtmosphere: 'Hollywood 35mm anamorphic footage, photorealistic film grain, moody natural tones, shallow depth of field',
    cameraStyles: [
      'slow cinematic camera push-in, low-angle perspective',
      'smooth tracking gimbal shot following the subject',
      'intense handheld camera motion with subtle shake',
      'sweeping 360 crane orbit, dramatic elevation change',
      'extreme close-up macro focus pulling to wide background',
    ],
    lightingStyles: [
      'golden hour volumetric side-lighting with soft haze',
      'dramatic chiaroscuro lighting, deep shadows and rim light',
      'overcast moody diffused daylight, cinematic palette',
    ],
  },
  cyberpunk_tokyo: {
    label: 'Cyberpunk & Néo-Néon',
    icon: '🌆',
    baseAtmosphere: 'Blade Runner neon aesthetic, rainy reflective streets, holographic billboards, cybernetic glow, 4k render',
    cameraStyles: [
      'fast low-angle tracking shot through misty neon alleys',
      'dynamic drone flythrough between towering glowing skyscrapers',
      'Dutch angle camera rotation amidst neon sign reflections',
      'rapid kinetic zoom-in with chromatic aberration effects',
    ],
    lightingStyles: [
      'vibrant cyan and magenta neon backlighting casting wet reflections',
      'flickering strobe holographic glow with rain particles',
      'high-contrast electric purple rim lighting',
    ],
  },
  dark_fantasy: {
    label: 'Dark Fantasy & Épique',
    icon: '🌌',
    baseAtmosphere: 'Eldritch dark fantasy realm, mystical embers, ancient towering ruins, cinematic atmospheric fog, photorealistic',
    cameraStyles: [
      'slow ominous camera pan across towering gothic stone arches',
      'ground-level creeping camera revealing glowing mystical runes',
      'dramatic upward tilt towards an ominous blood-red lunar eclipse',
      'dynamic sweeping tracking shot over misty enchanted ground',
    ],
    lightingStyles: [
      'ethereal turquoise fire glow against pitch-black shadows',
      'golden divine light rays breaking through thunderous storm clouds',
      'bioluminescent mist and floating magical particles',
    ],
  },
  retro_vhs_90s: {
    label: 'Clip Musical Rétro VHS 90s',
    icon: '📼',
    baseAtmosphere: 'Authentic 90s MTV music video, nostalgic analog tape distortion, scanlines, warm saturated colors, fisheye lens',
    cameraStyles: [
      'wide fisheye skateboard-style dynamic camera swooping close',
      'rapid glitch zoom cuts and tilt-pan retro music video transitions',
      'slow handheld pan across sun-drenched retro convertible',
      'canted angle tracking with vintage tape tracking jitter',
    ],
    lightingStyles: [
      'warm vintage sunset tungsten backlight, soft optical flares',
      'saturated neon club strobes with analog phosphor trail',
      'harsh flash on-camera aesthetic with heavy contrast',
    ],
  },
  action_fpv: {
    label: 'Action & Drone FPV Rapide',
    icon: '🏎️',
    baseAtmosphere: 'High-octane racing and action cinema, intense motion blur, hyper-kinetic energy, 8k crisp details',
    cameraStyles: [
      'ultra-fast FPV acrobatic drone dive skimming centimeters above ground',
      'whip-pan rapid rotation matching dynamic vehicle drift',
      'barrel-roll camera maneuver through tight obstacles',
      'high-speed chase tracking shot locked onto subject',
    ],
    lightingStyles: [
      'blinding directional speed flares and asphalt sparks',
      'strobe hazard lights and high-velocity headlight streaks',
      'intense midday harsh sun with high-speed shutter look',
    ],
  },
  anime_lofi: {
    label: 'Anime Ghibli & Lo-Fi Chill',
    icon: '🧘',
    baseAtmosphere: 'Makoto Shinkai / Studio Ghibli masterwork anime aesthetic, hand-drawn detailing, soft pastel skies, peaceful mood',
    cameraStyles: [
      'gentle drifting camera following cherry blossom petals in the wind',
      'peaceful slow push-in through a sunlit train window',
      'panoramic slow pan across a breathtaking cloudy landscape at dusk',
      'intimate focus on raindrops sliding down window pane',
    ],
    lightingStyles: [
      'warm golden sunbeams illuminating floating dust motes',
      'gentle pastel twilight gradients with twinkling distant stars',
      'soft water reflections under overcast afternoon light',
    ],
  },
  scifi_space: {
    label: 'Sci-Fi Spatial & Nébuleuses',
    icon: '🪐',
    baseAtmosphere: 'Interstellar space odyssey, hyper-detailed cosmic nebulae, sleek titanium starship hull, zero-gravity physics',
    cameraStyles: [
      'weightless zero-gravity orbital camera rotation around massive spacecraft',
      'dramatic pull-back from cockpit window into deep cosmic void',
      'hyperspace camera acceleration with star-streak warping',
      'flyby past swirling planetary ring particles in crisp detail',
    ],
    lightingStyles: [
      'harsh stark sunlight of deep space against endless void',
      'glowing violet and stellar blue emission nebula backlighting',
      'pulsing green cockpit telemetry reflections on astronaut visor',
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

  // 4. Generate Suno Recommended Prompt & Musical Structure
  const tempoLabel = estimatedBpm >= 135 ? 'Fast Tempo' : estimatedBpm <= 90 ? 'Slow Downtempo' : 'Midtempo';
  const energyDesc = energyProfile === 'explosive'
    ? 'High dynamic drive, aggressive transient hits, punchy master grade'
    : energyProfile === 'high'
    ? 'Driving rhythm, warm bass presence, tight compression'
    : energyProfile === 'low'
    ? 'Intimate acoustic atmosphere, natural dynamics, spacious reverb'
    : 'Balanced modern production, organic stereo spread';

  const sunoRecommendedPrompt = `[Style: ${tempoLabel}, ${estimatedBpm} BPM] [Dynamics: ${energyProfile.toUpperCase()}, ${dynamicRangeDb.toFixed(1)} dB Dynamic Range] [Sound Design: ${energyDesc}]`;

  const musicalStructureSuggestion = [
    `[00:00 - Intro] Atmosphere setup (${tempoLabel})`,
    `[Couplet 1] Narration, instrumentation épurée`,
    `[Montée / Build] Intensification percussive vers ${estimatedBpm} BPM`,
    `[Refrain / Chorus] Dynamique maximale (${energyProfile})`,
    `[Outro] Décroissance et fondu acoustique`,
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
    : 'a cinematic central character navigating an evolving visual atmosphere';

  return energyProgression.map((energy, idx) => {
    const cam = themeDef.cameraStyles[idx % themeDef.cameraStyles.length];
    const light = themeDef.lightingStyles[idx % themeDef.lightingStyles.length];

    let action = '';
    let descFr = '';
    if (energy === 'intro') {
      action = `Atmospheric opening sequence, subtle continuous motion, establishing shot revealing ${subjectSummary}`;
      descFr = `Introduction & Plan d'ouverture : Révélation atmosphérique progressive du sujet dans son décor.`;
    } else if (energy === 'verse') {
      action = `Fluid character progression, determined movement, environmental storytelling with ${subjectSummary}`;
      descFr = `Couplet & Narration : Déplacement fluide et immersion du personnage dans l'environnement.`;
    } else if (energy === 'build') {
      action = `Accelerating camera tension, rising kinetic movement, wind and environmental particles intensifying around ${subjectSummary}`;
      descFr = `Montée en tension : Accélération du mouvement, particules et anticipation du pic d'énergie.`;
    } else if (energy === 'chorus') {
      action = `Explosive visual dynamism, high-octane physical motion, expressive focal action of ${subjectSummary} with crisp depth of field`;
      descFr = `Refrain & Point culminant : Déferlement visuel dynamique et action physique intense au cœur du plan.`;
    } else if (energy === 'drop') {
      action = `Peak visual climax, hyper-kinetic motion synchronization, dynamic camera rotation, visual shockwave around ${subjectSummary}`;
      descFr = `Drop & Climax : Effet cinétique maximal, rotation rapide de caméra et impact visuel saisissant.`;
    } else {
      action = `Slow poetic camera retreat, dissipating atmospheric particles, deep silhouette of ${subjectSummary} fading into distance`;
      descFr = `Outro & Conclusion : Recul poétique de la caméra, silhouette dans la pénombre et fondu naturel.`;
    }

    // Classic LTX Video 2.0 / MiniMax prompt structure
    const prompt = `[Camera Movement: ${cam}] [Subject & Physical Action: ${action}] [Environment & Atmosphere: ${themeDef.baseAtmosphere}] [Lighting & Lens Optics: ${light}, 35mm anamorphic lens, photorealistic 4k 24fps, zero morphing, continuous temporal motion physics]`;

    return {
      prompt,
      energy,
      sceneDescriptionFr: descFr,
      cameraMovement: cam,
      subjectAction: action,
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
      prompt: `[LTX Video Clip ${i + 1}] Cinematic motion, high visual fidelity, 4k.`,
      energy: 'verse' as const,
      sceneDescriptionFr: `Séquence ${i + 1}`,
      cameraMovement: 'Cinematic tracking shot',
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
