/**
 * Banc de latence du pipeline vocal NON live (onglet Orbe) : STT → LLM (1er jeton, 1re phrase) → TTS (1re phrase).
 * Appels RÉELS aux fournisseurs, avec le MÊME code serveur que la production (transcribeAudioWithFallbacks,
 * runGeminiTts, withGeminiModelReplacement) et le même modèle/prompt vocal que l'app. Seul l'hébergement
 * (réseau navigateur ↔ serveur Hostinger) n'est pas mesuré ici.
 *
 *   node --import tsx scripts/voice-pipeline-bench.ts [répétitions=5]      (GEMINI_API_KEY_PAID ou GEMINI_API_KEY)
 *
 * Aucune clé n'est affichée. Sortie : JSON (min / médiane / max en ms par étape).
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GoogleGenAI, Modality } from '@google/genai';
import { withGeminiModelReplacement } from '../server/ai/modelResolver';
import { runGeminiTts } from '../server/ai/tts';
import { transcribeAudioWithFallbacks } from '../server/ai/transcription';
import { sanitizeLiveVoice, LIVE_SPEECH_LANGUAGE } from '../src/lib/liveVoice';
import { VOICE_FAST_GEMINI_MODEL, VOICE_MAX_OUTPUT_TOKENS, buildVoiceSystemPrompt } from '../src/lib/voiceLatency';
import { findSpeechBoundary } from '../src/lib/voiceAudioCore';

const KEY = (process.env.GEMINI_API_KEY_PAID || process.env.GEMINI_API_KEY || '').trim();
if (!KEY) { console.error('GEMINI_API_KEY_PAID (ou GEMINI_API_KEY) manquante.'); process.exit(2); }
const N = Math.max(1, Number(process.argv[2]) || 5);
const ai = withGeminiModelReplacement(new GoogleGenAI({ apiKey: KEY }), { apiKey: KEY });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stat = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return { n: s.length, min: s[0], median: s[Math.floor((s.length - 1) / 2)], max: s[s.length - 1] }; };

/** Voix de test (Gemini TTS, hors mesure) → webm/opus 48 kHz mono comme MediaRecorder d'un téléphone. */
async function questionWebm(text: string): Promise<Buffer> {
  const dir = mkdtempSync(join(tmpdir(), 'vbench-'));
  try {
    const r: any = await (ai as any).models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: { parts: [{ text }] },
      config: { responseModalities: [Modality.AUDIO], speechConfig: { languageCode: 'fr-FR', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } },
    });
    const part = r.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
    writeFileSync(join(dir, 'in.pcm'), Buffer.from(part.inlineData.data, 'base64'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', join(dir, 'in.pcm'), '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', join(dir, 'out.webm')]);
    return readFileSync(join(dir, 'out.webm'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function stt(audio: Buffer) {
  const t = performance.now();
  const out = await transcribeAudioWithFallbacks({ providerKeys: { gemini: KEY }, base64Data: audio.toString('base64'), cleanMime: 'audio/webm' });
  return { ms: performance.now() - t, text: String((out.body as any).text || ''), provider: String((out.body as any).provider || (out.body as any).model || 'gemini') };
}

/** LLM en flux, comme /api/ai/run : 1er jeton, puis délai jusqu'à la 1re phrase prononçable (findSpeechBoundary). */
async function llm(question: string) {
  const t = performance.now();
  const stream: any = await (ai as any).models.generateContentStream({
    model: VOICE_FAST_GEMINI_MODEL,
    contents: [{ role: 'user', parts: [{ text: question }] }],
    config: { systemInstruction: buildVoiceSystemPrompt("Tu es NEXUS, une intelligence artificielle d'élite conversationnelle, directe, précise, naturelle et concise. Réponds en français fluide."), maxOutputTokens: VOICE_MAX_OUTPUT_TOKENS },
  });
  let firstToken = 0, firstSentence = 0, buf = '', first = '', all = '';
  for await (const c of stream) {
    const piece = c.text || '';
    if (!piece) continue;
    if (!firstToken) firstToken = performance.now() - t;
    all += piece; buf += piece;
    if (!firstSentence) { const b = findSpeechBoundary(buf, true); if (b) { firstSentence = performance.now() - t; first = buf.slice(0, b.end).trim(); } }
  }
  const total = performance.now() - t;
  if (!firstSentence) { firstSentence = total; first = all.trim(); }
  return { firstToken, firstSentence, total, firstSentenceText: first, text: all };
}

/** TTS d'une phrase comme /api/gemini/tts (non streaming côté Gemini : le serveur attend tout l'audio). */
async function tts(sentence: string) {
  const t = performance.now();
  const r = await runGeminiTts({
    timeoutMs: 10_000,
    generate: (modelName, signal) => (ai as any).models.generateContent({
      model: modelName,
      contents: { parts: [{ text: sentence }] },
      config: { abortSignal: signal, responseModalities: [Modality.AUDIO], speechConfig: { languageCode: LIVE_SPEECH_LANGUAGE, voiceConfig: { prebuiltVoiceConfig: { voiceName: sanitizeLiveVoice('Zephyr') } } } },
    }),
  });
  const bytes = Buffer.from(r.audio, 'base64').length;
  return { ms: performance.now() - t, audioSec: bytes / 2 / 24000 };
}

async function main() {
  const questions = [
    'Bonjour Nexus. Quelle est la capitale de la France ?',
    "Explique-moi en deux phrases comment fonctionne la photosynthèse, s'il te plaît.",
  ];
  const audios = [];
  for (const q of questions) audios.push(await questionWebm(q));
  const rows: Record<string, number[]> = { stt_short: [], stt_long: [], llm_first_token: [], llm_first_sentence: [], llm_total: [], tts_first_sentence: [] };
  const extra: Record<string, unknown> = { audioBytes: audios.map((a) => a.length) };
  const samples: Record<string, string> = {};
  for (let i = 0; i < N; i++) {
    const a = await stt(audios[0]); rows.stt_short.push(a.ms); samples.stt_short = a.text; extra.sttProvider = a.provider;
    const b = await stt(audios[1]); rows.stt_long.push(b.ms); samples.stt_long = b.text;
    const l = await llm(a.text || questions[0]);
    rows.llm_first_token.push(l.firstToken); rows.llm_first_sentence.push(l.firstSentence); rows.llm_total.push(l.total);
    samples.llm_first_sentence = l.firstSentenceText;
    const s = await tts(l.firstSentenceText || 'Bonjour.');
    rows.tts_first_sentence.push(s.ms); extra.ttsAudioSecLast = +s.audioSec.toFixed(2);
    await sleep(300);
  }
  const out: Record<string, unknown> = { model: VOICE_FAST_GEMINI_MODEL };
  for (const [k, v] of Object.entries(rows)) out[k] = stat(v.map((x) => Math.round(x)));
  console.log(JSON.stringify({ ...out, ...extra, sampleChars: Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, v.length])) }, null, 1));
}
main().catch((e) => { console.error('ÉCHEC :', String(e?.message || e).replace(/AIza[0-9A-Za-z_-]{20,}/g, '[clé masquée]')); process.exit(1); });
