/**
 * Dossier Renseignement — lecteur de la voix off.
 *
 * Priorité : Gemini TTS via /api/gemini/tts (PCM 24 kHz base64) → décodage Web Audio.
 * Repli : speechSynthesis du navigateur (toujours disponible, hors quota).
 * Le moteur choisi au slot « voice.engine » pilote la chaîne ; en « auto », Gemini d'abord.
 */

import type { DossierApiSlots } from './types';

export type VoicePlaybackState = 'idle' | 'loading' | 'playing' | 'error';
export type VoicePlaybackCallbacks = {
  onStateChange?: (s: VoicePlaybackState) => void;
  onError?: (message: string) => void;
};

let audioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;
let currentToken = 0;

const getCtx = (): AudioContext => {
  if (!audioCtx) audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  return audioCtx;
};

/** Décode PCM 16 bits little-endian base64 en AudioBuffer mono. */
function decodePcmBase64(base64: string, sampleRate: number): AudioBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const ctx = getCtx();
  // Un éventuel en-tête WAV (« RIFF ») de 44 octets est ignoré si présent.
  const hasWavHeader = bytes.length > 44 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  const offset = hasWavHeader ? 44 : 0;
  const samples = new Int16Array(bytes.buffer, offset, Math.floor((bytes.length - offset) / 2));
  const buffer = ctx.createBuffer(1, samples.length, sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
  return buffer;
}

const parseRate = (mimeType: string | undefined, fallback = 24000): number => {
  const m = /rate=(\d+)/.exec(mimeType || '');
  const n = m ? parseInt(m[1], 10) : NaN;
  return Number.isFinite(n) && n >= 8000 ? n : fallback;
};

/** Stoppe toute lecture en cours (Gemini ou navigateur). */
export function stopVoice(): void {
  currentToken++;
  try { currentSource?.stop(); } catch { /* déjà arrêtée */ }
  currentSource = null;
  try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
}

function speakWithBrowser(text: string, lang: string, onDone: () => void, onError: (m: string) => void): boolean {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return false;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.98;
    const voices = synth.getVoices();
    const preferred = voices.find((v) => v.lang?.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
    if (preferred) utterance.voice = preferred;
    utterance.onend = onDone;
    utterance.onerror = () => onError('La synthèse vocale du navigateur a échoué.');
    synth.cancel();
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/**
 * Lit le script en entier. Renvoie une promesse résolue quand la lecture démarre
 * (ou échoue). Les transitions d'état passent par les callbacks.
 */
export async function playVoiceOff(
  text: string,
  voice: DossierApiSlots['voice'],
  callbacks: VoicePlaybackCallbacks = {},
  geminiApiKey?: string,
): Promise<void> {
  const clean = (text || '').trim();
  if (!clean) { callbacks.onError?.('Aucun script voix off généré.'); return; }

  stopVoice();
  const token = ++currentToken;
  callbacks.onStateChange?.('loading');

  const done = () => { if (token === currentToken) callbacks.onStateChange?.('idle'); };
  const fail = (m: string) => { if (token === currentToken) { callbacks.onStateChange?.('error'); callbacks.onError?.(m); } };

  // Moteur navigateur forcé : pas d'appel réseau.
  if (voice.engine === 'browser') {
    const ok = speakWithBrowser(clean, voice.languageCode, done, fail);
    if (!ok) fail('SpeechSynthesis indisponible dans ce navigateur.');
    else callbacks.onStateChange?.('playing');
    return;
  }

  try {
    const geminiKey = geminiApiKey?.trim() || undefined;
    const res = await fetch('/api/gemini/tts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(geminiKey ? { 'x-gemini-api-key': geminiKey } : {}),
      },
      body: JSON.stringify({ text: clean.slice(0, 1500), voiceName: voice.voiceName, languageCode: voice.languageCode }),
    });

    if (token !== currentToken) return;
    if (!res.ok) {
      const info = await res.json().catch(() => ({} as any));
      const message = info?.error || `TTS HTTP ${res.status}`;
      // Repli explicite et visible : on prévient, puis on tente le navigateur.
      const ok = speakWithBrowser(clean, voice.languageCode, done, fail);
      if (ok) { callbacks.onStateChange?.('playing'); return; }
      fail(message);
      return;
    }

    const data = await res.json().catch(() => ({} as any));
    if (!data?.ok || !data?.audio) { fail('Réponse TTS sans audio.'); return; }

    const ctx = getCtx();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    const buffer = decodePcmBase64(data.audio, parseRate(data.mimeType, 24000));
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = done;
    currentSource = source;
    source.start();
    callbacks.onStateChange?.('playing');
  } catch (e: any) {
    if (token !== currentToken) return;
    const ok = speakWithBrowser(clean, voice.languageCode, done, fail);
    if (ok) { callbacks.onStateChange?.('playing'); return; }
    fail(e?.message || 'Lecture voix off impossible.');
  }
}
