export type ProgressInfo = {
  ratio: number;
  completed: number;
  total: number;
  charsDone: number;
  charsTotal: number;
};

export type GenerateOptions = {
  apiKey: string;
  text: string;
  voice: string;
  model: string;
  style?: string;
  languageCode?: string;
  concurrency?: number;
  signal?: AbortSignal;
  onProgress?: (info: ProgressInfo) => void;
};

export type GenerateResult = {
  blob: Blob;
  durationSec: number;
  sampleRate: number;
  chunkCount: number;
};

export type Prefs = {
  text?: string;
  voice?: string;
  model?: string;
  style?: string;
  purpose?: string;
  accent?: string;
  language?: string;
  engine?: "gemini" | "device";
};

const API = "https://generativelanguage.googleapis.com/v1beta";
const KEY_STORAGE = "gvm.gemini.key";
const PREFS_STORAGE = "gvm.prefs";
const SAMPLE_RATE = 24000;
const MAX_CHARS = 1200;

class GeminiError extends Error {
  status: number;
  raw: string;
  constructor(status: number, raw: string) {
    super("Gemini request failed");
    this.status = status;
    this.raw = raw;
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let length = 0;
  for (const p of parts) length += p.length;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function pcmToWavBlob(pcm: Uint8Array, sampleRate = SAMPLE_RATE, channels = 1, bits = 16): Blob {
  const blockAlign = (channels * bits) / 8;
  const byteRate = sampleRate * blockAlign;
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bits, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, pcm.length, true);
  const pcmBuffer = pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer;
  return new Blob([header, pcmBuffer], { type: "audio/wav" });
}

function isWav(bytes: Uint8Array): boolean {
  return bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
}

function parseRate(mime: string): number {
  const match = /rate=(\d+)/i.exec(mime || "");
  return match ? Number(match[1]) : SAMPLE_RATE;
}

function floatTo16(input: Float32Array): Uint8Array {
  const out = new Uint8Array(input.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return out;
}

async function decodeWavToPcm24k(buffer: ArrayBuffer): Promise<Uint8Array> {
  const Ctx =
    (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error("This browser cannot decode the audio. Try Chrome, Edge or Safari.");
  const ctx = new Ctx();
  try {
    const audio = await ctx.decodeAudioData(buffer.slice(0));
    const frames = Math.max(1, Math.ceil(audio.duration * SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, frames, SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = audio;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return floatTo16(rendered.getChannelData(0));
  } finally {
    ctx.close().catch(() => undefined);
  }
}

async function normalizeChunk(bytes: Uint8Array, mime: string): Promise<Uint8Array> {
  const wav = isWav(bytes) || /wav|riff/i.test(mime);
  if (!wav && parseRate(mime) === SAMPLE_RATE) return bytes;
  const bytesBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = wav ? new Blob([bytesBuffer], { type: "audio/wav" }) : pcmToWavBlob(bytes, parseRate(mime), 1, 16);
  return decodeWavToPcm24k(await blob.arrayBuffer());
}

function splitChunks(text: string, maxChars = MAX_CHARS): string[] {
  const norm = text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (norm.length <= maxChars) return [norm];

  const sentences = norm.split(/(?<=[.!?۔।…])\s+|\n{2,}/).filter((s) => s.trim().length > 0);
  const chunks: string[] = [];
  let current = "";

  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      flush();
      const words = sentence.split(/\s+/);
      let part = "";
      for (const word of words) {
        if (word.length > maxChars) {
          if (part.trim()) {
            chunks.push(part.trim());
            part = "";
          }
          for (let i = 0; i < word.length; i += maxChars) {
            chunks.push(word.slice(i, i + maxChars));
          }
          continue;
        }
        const candidate = part ? part + " " + word : word;
        if (candidate.length > maxChars && part) {
          chunks.push(part);
          part = word;
        } else {
          part = candidate;
        }
      }
      if (part.trim()) chunks.push(part.trim());
      continue;
    }
    const candidate = current ? current + " " + sentence : sentence;
    if (candidate.length > maxChars) {
      flush();
      current = sentence;
    } else {
      current = candidate;
    }
  }
  flush();
  return chunks.length ? chunks : [norm];
}

function friendlyError(status: number, raw: string): string {
  const text = raw || "";
  if (/API_KEY_INVALID|API key not valid/i.test(text)) {
    return "That key was rejected. Copy it again from Google AI Studio.";
  }
  if (status === 400 && /API key/i.test(text)) {
    return "That key looks invalid. Check it and try again.";
  }
  if (/SERVICE_DISABLED|has not been used|is disabled/i.test(text)) {
    return "The Generative Language API is off for this key's project. Enable it in Google Cloud.";
  }
  if (status === 403 || /PERMISSION_DENIED/i.test(text)) {
    return "This key is not allowed to use Gemini TTS. Use a key from a project with the Gemini API enabled.";
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)) {
    return "Free-tier limit reached. Wait a minute, then try again with fewer chunks.";
  }
  if (status >= 500) {
    return "Google is busy right now. Try again in a moment.";
  }
  if (status === 404) {
    return "This model is not available on your key. Pick Flash 2.5 and try again.";
  }
  return "Gemini could not make the voice. Check the key and try again.";
}

async function synthesizeChunk(
  apiKey: string,
  model: string,
  voice: string,
  text: string,
  style: string | undefined,
  languageCode: string | undefined,
  signal: AbortSignal | undefined,
): Promise<{ bytes: Uint8Array; mime: string }> {
  const prompt = style ? "Read " + style + ": " + text : text;
  const body: Record<string, unknown> = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
        ...(languageCode ? { languageCode } : {}),
      },
    },
  };

  const cleanModel = model.replace(/^models\//, "");
  const url = API + "/models/" + encodeURIComponent(cleanModel) + ":generateContent?key=" + encodeURIComponent(apiKey);

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });

      if (response.ok) {
        const json = await response.json();
        const parts = json?.candidates?.[0]?.content?.parts ?? [];
        const audioPart = parts.find((p: { inlineData?: { data?: string } }) => p?.inlineData?.data);
        if (!audioPart) {
          const blocked = json?.promptFeedback?.blockReason;
          const finish = json?.candidates?.[0]?.finishReason;
          if (blocked) throw new Error("Google blocked this text (" + blocked + "). Try rephrasing.");
          throw new Error("No audio came back" + (finish ? " (" + finish + ")" : "") + ". Try shorter text or another voice.");
        }
        return {
          bytes: base64ToBytes(audioPart.inlineData.data),
          mime: audioPart.inlineData.mimeType || "",
        };
      }

      const raw = await response.text();
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        lastError = new GeminiError(response.status, raw);
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
        continue;
      }
      throw new GeminiError(response.status, raw);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (error instanceof TypeError) {
        lastError = error;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
          continue;
        }
      }
      throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Gemini could not make the voice.");
}

async function generate(options: GenerateOptions): Promise<GenerateResult> {
  const text = options.text.trim();
  if (!text) throw new Error("Write or paste a script first.");
  if (!options.apiKey.trim()) throw new Error("Add your Gemini API key first.");
  if (!options.voice) throw new Error("Pick a voice first.");

  const chunks = splitChunks(text, MAX_CHARS);
  const totalChars = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const results: Uint8Array[] = new Array(chunks.length);
  let completed = 0;
  let charsDone = 0;
  let cursor = 0;
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 3, chunks.length));

  const worker = async () => {
    while (true) {
      const index = cursor++;
      if (index >= chunks.length) return;
      if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const raw = await synthesizeChunk(
        options.apiKey.trim(),
        options.model,
        options.voice,
        chunks[index],
        options.style,
        options.languageCode,
        options.signal,
      );
      results[index] = await normalizeChunk(raw.bytes, raw.mime);
      completed += 1;
      charsDone += chunks[index].length;
      options.onProgress?.({
        ratio: totalChars ? charsDone / totalChars : 0,
        completed,
        total: chunks.length,
        charsDone,
        charsTotal: totalChars,
      });
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const pcm = concatBytes(results);
  if (!pcm.length) throw new Error("Gemini returned empty audio. Try again.");
  const blob = pcmToWavBlob(pcm, SAMPLE_RATE, 1, 16);
  return {
    blob,
    durationSec: pcm.length / (SAMPLE_RATE * 2),
    sampleRate: SAMPLE_RATE,
    chunkCount: chunks.length,
  };
}

function estimateSeconds(text: string): number {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return Math.max(0, words / 2.5);
}

function loadKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

function saveKey(key: string) {
  try {
    localStorage.setItem(KEY_STORAGE, key.trim());
  } catch {
    /* storage unavailable */
  }
}

function clearKey() {
  try {
    localStorage.removeItem(KEY_STORAGE);
  } catch {
    /* storage unavailable */
  }
}

function loadPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_STORAGE) || "{}") as Prefs;
  } catch {
    return {};
  }
}

function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(PREFS_STORAGE, JSON.stringify(prefs));
  } catch {
    /* storage unavailable */
  }
}

async function validateKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  if (!apiKey.trim()) return { ok: false, message: "Paste a key first." };
  try {
    const response = await fetch(API + "/models/gemini-2.5-flash-preview-tts?key=" + encodeURIComponent(apiKey.trim()));
    if (response.ok) return { ok: true, message: "Key works. Gemini TTS is ready." };
    const raw = await response.text();
    return { ok: false, message: friendlyError(response.status, raw) };
  } catch {
    return { ok: false, message: "Couldn't reach Google. Check your connection or an ad blocker." };
  }
}

function describeError(error: unknown): string {
  if (error instanceof GeminiError) return friendlyError(error.status, error.raw);
  if (error instanceof DOMException && error.name === "AbortError") return "Generation stopped.";
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Try again.";
}

export const geminiTts = {
  KEY_STORAGE,
  loadKey,
  saveKey,
  clearKey,
  loadPrefs,
  savePrefs,
  validateKey,
  generate,
  splitChunks,
  estimateSeconds,
  friendlyError,
  describeError,
  pcmToWavBlob,
};
