/**
 * Client autonome TTS neural Microsoft Edge (gratuit, sans clé API).
 *
 * Protocole WebSocket porté depuis `msedge-tts` v2.1.1 (MIT © 2021-2025,
 * https://github.com/peterbot30/msedge-tts) — algorithmes Sec-MS-GEC v2 et
 * CS64 inclus en copie intégrale (attribution MIT conservée).
 *
 * Dépendance : `ws` (déjà en dépendance du projet, sans scripts de cycle de
 * vie → compatible `npm install` Hostinger). Aucune autre dépendance.
 * Compatible Node 22 (crypto.subtle global).
 */
import WebSocket from "ws";
import { randomUUID } from "node:crypto";

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const WSS_URL = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const OUTPUT_FORMAT = "audio-24khz-96kbitrate-mono-mp3";
const JSON_XML_DELIM = "\r\n\r\n";
const AUDIO_DELIM = "Path:audio\r\n";
const HANDSHAKE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
const HANDSHAKE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";
const VOICE_LANG_REGEX = /\b[a-z]{2,}-[A-Z]{2}\b/;
const MIN_VALID_AUDIO_BYTES = 1000; // ~0.1 s de MP3 96 kbit/s : en dessous, l'audio est tronqué

// ---------------------------------------------------------------------------
// Sec-MS-GEC v2 — port intégral de msedge-tts SecMsGec.js (MIT).
// "Sec-MS-GEC" v2 = "<checksum CS64>-<SHA-256>" de la ligne de copyright Edge
// suivie de l'entrée v1 (ticks Windows + token client de confiance).
// ---------------------------------------------------------------------------
const EDGE_COPYRIGHT = "Copyright (C) Microsoft Corporation. All rights reserved.";
const SWAP_FIRST_WORD = { swappedWord: 0xef0569fb, swappedSum: 0x76f50f34, swappedProduct: 0xc3efea97 };
const SWAP_SECOND_WORD = { swappedWord: 0xc31713db, swappedSum: 0x1881ce3c, swappedProduct: 0x35bd1ec9 };
const MIX_FIRST_WORD = [0xcf98b111, 0x87085b9f, 0x12ceb96d, 0x257e1d83];
const MIX_SECOND_WORD = [0xa27416f5, 0xd38396ff, 0x7c932b89, 0xbfa49f69];

function swapHalves(value: number): number {
  return ((value << 16) | (value >>> 16)) >>> 0;
}

function swapTerm(
  word: number,
  key: number,
  multipliers: { swappedWord: number; swappedSum: number; swappedProduct: number },
): number {
  const sum = Math.imul(word, key) + Math.imul(swapHalves(word), multipliers.swappedWord);
  const product = Math.imul(swapHalves(sum), multipliers.swappedSum) >>> 0;
  return (Math.imul(swapHalves(product), multipliers.swappedProduct) + product) >>> 0;
}

function swapAndMultiply(value: number, multipliers: number[]): number {
  let result = value;
  for (const multiplier of multipliers) {
    result = Math.imul(swapHalves(result), multiplier) >>> 0;
  }
  return result;
}

function cs64(message: Uint8Array, digest: Uint8Array): Uint8Array {
  const digestView = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const firstKey = (digestView.getUint32(0, true) | 1) >>> 0;
  const secondKey = (digestView.getUint32(4, true) | 1) >>> 0;
  // Le message est lu comme paires de mots 32 bits little-endian, complété à zéro.
  const padded = new Uint8Array(Math.ceil(message.length / 8) * 8);
  padded.set(message);
  const words = new DataView(padded.buffer);
  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;
  for (let offset = 0; offset < padded.length; offset += 8) {
    const firstWord = words.getUint32(offset, true);
    const secondWord = words.getUint32(offset + 4, true);
    const firstSwap = swapTerm(firstWord, firstKey, SWAP_FIRST_WORD);
    lastSwap = swapTerm(secondWord, secondKey, SWAP_SECOND_WORD);
    swapSum = (swapSum + firstSwap + lastSwap) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + firstWord, firstKey), MIX_FIRST_WORD);
    mixSum = (mixSum + mix) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + secondWord, secondKey), MIX_SECOND_WORD);
    mixSum = (mixSum + mix) >>> 0;
  }
  const checksum = new Uint8Array(8);
  const checksumView = new DataView(checksum.buffer);
  checksumView.setUint32(0, lastSwap ^ mix, true);
  checksumView.setUint32(4, swapSum ^ mixSum, true);
  return checksum;
}

function toUpperHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

async function hashSecMsGecV2(ticksAndToken: string): Promise<string> {
  const message = new TextEncoder().encode(EDGE_COPYRIGHT + ticksAndToken);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", message));
  return `${toUpperHex(cs64(message, digest))}-${toUpperHex(digest)}`;
}

async function generateSecMsGec(clockOffsetMs: number): Promise<string> {
  const ticks = Math.floor((Date.now() + clockOffsetMs) / 1000) + 11644473600;
  const rounded = ticks - (ticks % 300);
  const windowsTicks = rounded * 10000000;
  return hashSecMsGecV2(`${windowsTicks}${TRUSTED_CLIENT_TOKEN}`);
}

// ---------------------------------------------------------------------------
// Cartographie des voix Nexus → voix neurales Edge françaises (gratuites).
// ---------------------------------------------------------------------------
const EDGE_VOICE_MAP: Record<string, string> = {
  zephyr: "fr-FR-DeniseNeural",
  puck: "fr-FR-CelesteNeural",
  charon: "fr-FR-HenriNeural",
  kore: "fr-CA-SylvieNeural",
  fenrir: "fr-CA-AnickNeural",
};

export function resolveEdgeVoice(voiceName?: string): string {
  const key = (voiceName ?? "").trim().toLowerCase();
  if (key && EDGE_VOICE_MAP[key]) return EDGE_VOICE_MAP[key];
  if (voiceName && /\b[a-z]{2,}-[A-Z]{2,}-[A-Za-z]+Neural\b/.test(voiceName)) return voiceName;
  return "fr-FR-DeniseNeural";
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export interface EdgeTtsResult {
  /** Audio MP3 en base64 (mono 24 kHz, 96 kbit/s). */
  audio: string;
  mimeType: "audio/mpeg";
  /** Nombre d'octets MP3 bruts. */
  bytes: number;
  /** Voix Edge effectivement utilisée. */
  voice: string;
}

interface Session {
  voice: string;
  locale: string;
  escapedText: string;
  audio: Buffer[];
  audioBytes: number;
  turnEnded: boolean;
  settled: boolean;
  resolve: (result: EdgeTtsResult) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  socket: WebSocket;
  handshakeStatus?: number;
  serverDate?: string;
  closeError?: Error;
}

function settle(session: Session, error?: Error): void {
  if (session.settled) return;
  session.settled = true;
  clearTimeout(session.timer);
  if (error) {
    session.reject(error);
    return;
  }
  const audio = Buffer.concat(session.audio);
  session.resolve({
    audio: audio.toString("base64"),
    mimeType: "audio/mpeg",
    bytes: audio.length,
    voice: session.voice,
  });
}

function closeSocket(session: Session): void {
  try {
    if (session.socket.readyState === WebSocket.OPEN || session.socket.readyState === WebSocket.CONNECTING) {
      session.socket.close();
    }
  } catch {
    /* noop */
  }
}

function runOnce(session: Session, clockOffsetMs: number, timeoutMs: number): Promise<EdgeTtsResult> {
  return new Promise<EdgeTtsResult>(async (resolve, reject) => {
    session.resolve = resolve;
    session.reject = reject;
    session.timer = setTimeout(() => {
      closeSocket(session);
      settle(session, new Error(`Edge TTS : timeout après ${timeoutMs} ms`));
    }, timeoutMs);
    (session.timer as unknown as { unref?: () => void }).unref?.();

    let ws: WebSocket;
    try {
      const secMsGec = await generateSecMsGec(clockOffsetMs);
      const synthUrl =
        `${WSS_URL}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
        `&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=2-143.0.3650.96` +
        `&ConnectionId=${randomUUID()}`;
      ws = new WebSocket(synthUrl, {
        headers: { "User-Agent": HANDSHAKE_UA, Origin: HANDSHAKE_ORIGIN },
        handshakeTimeout: 10_000,
      });
    } catch (error) {
      settle(session, error instanceof Error ? error : new Error(String(error)));
      return;
    }
    session.socket = ws;
    ws.binaryType = "arraybuffer";

    ws.on("unexpected-response", (request, response) => {
      session.handshakeStatus = response.statusCode;
      session.serverDate = (response.headers as Record<string, string | undefined>)?.date;
      request.destroy();
      response.destroy();
    });

    ws.on("open", () => {
      const config =
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config${JSON_XML_DELIM}` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
                outputFormat: OUTPUT_FORMAT,
              },
            },
          },
        });
      const ssml =
        `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" ` +
        `xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="${session.locale}">` +
        `<voice name="${session.voice}">` +
        `<prosody pitch="+0Hz" rate="+0%" volume="+0%">${session.escapedText}</prosody>` +
        `</voice></speak>`;
      const requestId = randomUUID().replace(/-/g, "");
      const request =
        `X-RequestId:${requestId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `Path:ssml${JSON_XML_DELIM}` +
        ssml;
      // Les deux messages sont ordonnés par la file d'envoi de `ws`.
      ws.send(config);
      ws.send(request);
    });

    ws.on("message", (data: Buffer | ArrayBuffer) => {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      const message = buffer.toString("utf8");
      if (message.includes("Path:turn.end")) {
        session.turnEnded = true;
        // Le serveur coupe la socket juste après : on laisse `close` trancher,
        // mais si la socket reste ouverte on livre l'audio déjà reçu.
        const deliver = setTimeout(() => {
          if (session.audioBytes >= MIN_VALID_AUDIO_BYTES) settle(session);
          else if (session.turnEnded && session.audioBytes > 0) settle(session);
        }, 300);
        (deliver as unknown as { unref?: () => void }).unref?.();
      } else if (message.includes("Path:audio") && data instanceof ArrayBuffer) {
        const dataStartIndex = buffer.indexOf(AUDIO_DELIM) + AUDIO_DELIM.length;
        if (dataStartIndex > AUDIO_DELIM.length) {
          const chunk = buffer.subarray(dataStartIndex);
          session.audio.push(chunk);
          session.audioBytes += chunk.length;
        }
      }
      // Path:turn.start / Path:response / Path:audio.metadata → ignorés.
    });

    ws.on("close", () => {
      if (session.audioBytes >= MIN_VALID_AUDIO_BYTES) {
        // Audio substantiel reçu (turn.end explicite ou non) → on livre.
        settle(session);
      } else if (session.handshakeStatus === 403) {
        settle(
          session,
          Object.assign(new Error(`Edge TTS 403 (status=${session.handshakeStatus})`), {
            edgeTts403: true,
            serverDate: session.serverDate,
          }),
        );
      } else if (session.closeError) {
        settle(session, session.closeError);
      } else {
        settle(
          session,
          new Error(
            `Edge TTS : connexion fermée avant la fin de la synthèse (audio=${session.audioBytes} o)`,
          ),
        );
      }
    });

    ws.on("error", (error: Error) => {
      session.closeError = error;
    });
  });
}

/**
 * Synthesize `text` with a free Edge neural voice and return MP3 (base64).
 *
 * @throws Error — si la synthèse échoue (réseau, 403 persistant, timeout, audio vide).
 */
export async function synthesizeWithEdgeTts(
  text: string,
  voiceName?: string,
  timeoutMs = 15_000,
): Promise<EdgeTtsResult> {
  const cleanText = (text ?? "").replace(/\s+/g, " ").trim();
  if (!cleanText) throw new Error("Edge TTS : texte vide");
  if (cleanText.length > 4000) throw new Error("Edge TTS : texte trop long");

  const voice = resolveEdgeVoice(voiceName);
  const locale = VOICE_LANG_REGEX.exec(voice)?.[0] ?? "fr-FR";
  const base: Omit<Session, "resolve" | "reject" | "timer" | "socket"> = {
    voice,
    locale,
    escapedText: escapeXml(cleanText),
    audio: [],
    audioBytes: 0,
    turnEnded: false,
    settled: false,
  };

  let clockOffset: number | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const session = { ...base, resolve: () => undefined, reject: () => undefined, timer: undefined as unknown as NodeJS.Timeout, socket: undefined as unknown as WebSocket };
    try {
      return await runOnce(session, clockOffset ?? 0, timeoutMs);
    } catch (error) {
      const err = error as Error & { edgeTts403?: boolean; serverDate?: string };
      // 403 avec en-tête Date → dérive d'horloge : recalculer le GEC et réessayer.
      if (err.edgeTts403 && err.serverDate && attempt === 0) {
        const serverTime = Date.parse(err.serverDate);
        if (Number.isFinite(serverTime)) {
          clockOffset = serverTime - Date.now();
          continue;
        }
      }
      throw err;
    }
  }
  throw new Error("Edge TTS : 403 persistant");
}