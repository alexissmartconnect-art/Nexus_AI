/**
 * Vérification RÉELLE (requêtes minuscules, sans donnée personnelle) du palier gratuit par tâche.
 * Usage : set -a; . ~/secrets/nexus.env; set +a; npx tsx scripts/verify-free-tiers.ts
 * N'affiche jamais de clé. Consomme quelques jetons ; 1 image Agnes ; ~0,00001 $ OpenRouter payant.
 */
import { GoogleGenAI, Modality } from '@google/genai';
import { probeProvider, PROBE_MODELS, redactKeys } from '../server/ai/providerProbe';
import { dispatchText } from '../server/ai/orchestrator';
import { transcribeAudioWithFallbacks } from '../server/ai/transcription';
import { runGeminiTts } from '../server/ai/tts';
import { generateImageChain } from '../server/ai/imageChain';
import { OpenRouterCatalog } from '../server/ai/openrouterCatalog';
import { assessRequest } from '../server/ai/policy';
import { tierOf } from '../server/ai/freeTier';
import { GEMINI_FLASH, GEMINI_FLASH_PREVIEW } from '../src/lib/modelDefaults';
import type { ProviderId } from '../server/ai/types';

const env = process.env;
const keys = {
  gemini: (env.GEMINI_API_KEY || '').trim(),
  groq: (env.GROQ_API_KEY || '').trim(),
  openrouter: (env.OPENROUTER_API_KEY || '').trim(),
  qwen: (env.QWEN_API_KEY || '').trim(),
  agnes: (env.AGNES_API_KEY || '').trim(),
};
const allKeys = Object.values(keys).filter(Boolean);
type Row = { tache: string; fournisseur: string; modele: string; palier: string; ok: boolean; detail: string };
const rows: Row[] = [];
const add = (r: Row) => { rows.push({ ...r, detail: redactKeys(r.detail, allKeys) }); console.log(`${r.ok ? 'OK  ' : 'KO  '} ${r.tache.padEnd(10)} ${r.fournisseur}/${r.modele} [${r.palier}] ${redactKeys(r.detail, allKeys)}`); };

async function chat(tache: string, provider: ProviderId, model: string) {
  const key = (keys as any)[provider];
  if (!key) return add({ tache, fournisseur: provider, modele: model, palier: tierOf(provider, model, env), ok: false, detail: 'clé absente' });
  const saved = PROBE_MODELS[provider];
  PROBE_MODELS[provider] = model;
  const r = await probeProvider(provider, key, { serverKeys: {}, fetchImpl: fetch, env });
  PROBE_MODELS[provider] = saved;
  add({ tache, fournisseur: provider, modele: model, palier: r.tier === 'free' ? 'gratuit' : 'PAYANT', ok: r.ok, detail: r.ok ? `${r.latencyMs} ms` : `${r.kind}${r.status ? ' HTTP ' + r.status : ''} ${r.message ?? ''}` });
}

function wavFromPcm(pcm: Buffer, rate: number): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function main() {
  // CHAT / NOTES / WEB
  await chat('chat', 'gemini', GEMINI_FLASH);
  await chat('chat', 'gemini', 'gemini-3.5-flash-lite');
  await chat('chat', 'groq', 'openai/gpt-oss-120b');
  await chat('chat', 'openrouter', 'openrouter/free');
  await chat('chat', 'openrouter', 'openai/gpt-4o-mini');
  await chat('chat', 'agnes', 'agnes-3.0-flash');
  await chat('chat', 'qwen', 'qwen3.8-flash');
  await chat('notes', 'gemini', 'gemini-3.5-flash-lite');
  await chat('web', 'gemini', 'gemini-3.5-flash-lite');
  await chat('web', 'gemini', GEMINI_FLASH_PREVIEW);

  // TTS puis STT (le PCM synthétisé sert d'audio d'entrée réel)
  let pcm: Buffer | null = null;
  if (keys.gemini) {
    try {
      const ai = new GoogleGenAI({ apiKey: keys.gemini });
      const t = await runGeminiTts({
        attempts: 1,
        generate: (model, signal) => ai.models.generateContent({
          model, contents: { parts: [{ text: 'Bonjour, ceci est un test.' }] },
          config: { abortSignal: signal, responseModalities: [Modality.AUDIO], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } } },
        }),
      });
      pcm = Buffer.from(t.audio, 'base64');
      add({ tache: 'tts', fournisseur: 'gemini', modele: t.model, palier: 'gratuit', ok: true, detail: `${pcm.length} octets PCM` });
    } catch (e: any) {
      add({ tache: 'tts', fournisseur: 'gemini', modele: 'gemini-3.8-flash-lite-tts', palier: 'gratuit', ok: false, detail: `${e?.status ?? ''} ${e?.code ?? ''} ${String(e?.message ?? e).slice(0, 160)}` });
    }
  }
  if (pcm) {
    const wav = wavFromPcm(pcm, 24000).toString('base64');
    for (const [label, pk] of [['gemini', { gemini: keys.gemini }], ['groq', { groq: keys.groq }]] as const) {
      const out = await transcribeAudioWithFallbacks({ providerKeys: pk as any, base64Data: wav, cleanMime: 'audio/wav' });
      add({ tache: 'stt', fournisseur: label, modele: String((out.body as any).model ?? (label === 'groq' ? 'whisper-large-v3-turbo' : 'gemini-3.5-*')), palier: 'gratuit', ok: out.status === 200, detail: out.status === 200 ? `transcrit : « ${String((out.body as any).text).slice(0, 60)} »` : String((out.body as any).error ?? out.status).slice(0, 200) });
    }
  } else {
    add({ tache: 'stt', fournisseur: '-', modele: '-', palier: '-', ok: false, detail: 'non testé : pas d\'audio (TTS en échec)' });
  }

  // IMAGES
  for (const [label, input] of [['agnes', { agnesKey: keys.agnes }], ['gemini', { geminiKey: keys.gemini }]] as const) {
    if (!(input as any)[label + 'Key']) { add({ tache: 'image', fournisseur: label, modele: '-', palier: '?', ok: false, detail: 'clé absente' }); continue; }
    try {
      const r = await generateImageChain({ prompt: 'a small red circle on white background', width: 512, height: 512, maxAttempts: 1, timeoutMs: 90_000, env, ...(input as any) });
      add({ tache: 'image', fournisseur: r.provider, modele: r.model, palier: tierOf(r.provider, r.model, env) === 'free' ? 'gratuit' : 'PAYANT', ok: true, detail: 'image reçue' });
    } catch (e: any) {
      const at = (e?.attempts ?? []).map((a: any) => `${a.model}:${a.kind ?? 'ko'}`).join(', ');
      add({ tache: 'image', fournisseur: label, modele: '-', palier: '?', ok: false, detail: `${e?.status ?? ''} ${at} ${String(e?.message ?? '').slice(0, 120)}` });
    }
  }

  // ORB (Live)
  if (keys.gemini) {
    const model = 'gemini-3.8-live';
    try {
      const ai = new GoogleGenAI({ apiKey: keys.gemini });
      const outcome = await new Promise<string>((resolve) => {
        const timer = setTimeout(() => resolve('timeout 10 s'), 10_000);
        ai.live.connect({
          model, config: { responseModalities: [Modality.AUDIO] },
          callbacks: {
            onopen: () => {},
            onmessage: (m: any) => { if (m?.setupComplete) { clearTimeout(timer); resolve('OK'); } },
            onerror: (e: any) => { clearTimeout(timer); resolve('erreur ' + String(e?.message ?? e).slice(0, 160)); },
            onclose: (e: any) => { clearTimeout(timer); resolve(`fermée code=${e?.code} raison=${String(e?.reason ?? '').slice(0, 160)}`); },
          },
        }).then((s) => setTimeout(() => s.close(), 500)).catch((e) => { clearTimeout(timer); resolve('connect: ' + String(e?.message ?? e).slice(0, 160)); });
      });
      add({ tache: 'orb-live', fournisseur: 'gemini', modele: model, palier: 'gratuit', ok: outcome === 'OK', detail: outcome });
    } catch (e: any) {
      add({ tache: 'orb-live', fournisseur: 'gemini', modele: model, palier: 'gratuit', ok: false, detail: String(e?.message ?? e).slice(0, 200) });
    }
  }

  // OPENROUTER : liste gratuite vivante + bascule serveur models:[...]
  if (keys.openrouter) {
    const cat = new OpenRouterCatalog(fetch);
    const free = await cat.freeModels().catch(() => []);
    console.log(`OpenRouter : ${free.length} modèle(s) :free au catalogue : ${free.map((m: any) => m.id).join(', ') || '(aucun)'}`);
    const ctx = { decision: assessRequest({ text: 'ok', env, allProviders: ['openrouter'], paidProviders: ['openrouter'] }), apiKey: keys.openrouter, fetchImpl: fetch, timeoutMs: 30_000, maxAttempts: 1 };
    try {
      const r = await dispatchText({ provider: 'openrouter', model: 'openrouter/free', fallbackModels: ['openai/gpt-4o-mini'], messages: [{ role: 'user', content: 'Réponds par le seul mot : ok' }], maxOutputTokens: 16 } as any, ctx as any);
      add({ tache: 'or-bascule', fournisseur: 'openrouter', modele: `models:[free,gpt-4o-mini] → ${r.model}`, palier: tierOf('openrouter', r.model, env) === 'free' ? 'gratuit' : 'PAYANT', ok: !!r.text, detail: 'bascule serveur OpenRouter' });
    } catch (e: any) {
      add({ tache: 'or-bascule', fournisseur: 'openrouter', modele: 'models:[free,gpt-4o-mini]', palier: '?', ok: false, detail: `${e?.kind ?? ''} ${String(e?.message ?? e).slice(0, 160)}` });
    }
    console.log(`OpenRouter crédit restant : ${await cat.creditRemainingUsd(keys.openrouter)} $`);
  }
  console.log('\nJSON:' + JSON.stringify(rows));
}
main().catch((e) => { console.error('Échec script :', redactKeys(String(e?.message ?? e), allKeys)); process.exit(1); });
