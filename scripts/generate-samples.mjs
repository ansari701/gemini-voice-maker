// Generates the 30 preview samples that ship in public/samples/.
//
//   node scripts/generate-samples.mjs <GEMINI_API_KEY> [options]
//
// Options:
//   --force                 rebuild every sample, even if the file exists
//   --dry                   list the 30 voices and exit
//   --model=<id>            TTS model (default gemini-2.5-flash-preview-tts)
//   --text=<template>       spoken line, {name} is replaced by the voice name
//   --jobs=<n>              parallel requests (default 2)
//
// Each voice gets a short WAV used by the play button in the voice picker, so
// visitors can hear a voice without entering a key. Re-running skips files that
// already exist. On the free tier the daily request quota is small, so split
// the 30 voices across models and days if you hit a 429.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.join(root, "public", "samples");

const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const key = args.find((arg) => !arg.startsWith("--")) || process.env.GEMINI_API_KEY;
const force = args.includes("--force");
const dry = args.includes("--dry");
const MODEL = option("model") || "gemini-2.5-flash-preview-tts";
const TEXT = option("text") || "Namaste. This is the {name} voice. Here is how I sound.";
const JOBS = Math.max(1, Number(option("jobs") || 2));
const SAMPLE_RATE = 24000;

if (!key && !dry) {
  console.error("Missing key. Usage: node scripts/generate-samples.mjs <GEMINI_API_KEY> [--force]");
  process.exit(1);
}

const catalog = fs.readFileSync(path.join(root, "src", "lib", "voiceCatalog.ts"), "utf8");
const names = [...catalog.matchAll(/\{\s*name:\s*"([^"]+)",\s*tag:/g)].map((m) => m[1]);

if (names.length !== 30) {
  console.error(`Expected 30 voices in voiceCatalog.ts, found ${names.length}`);
  process.exit(1);
}

if (dry) {
  console.log(`30 voices found:\n${names.join(", ")}`);
  process.exit(0);
}

function wav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let quotaGone = false;

async function speak(name) {
  const body = {
    contents: [{ parts: [{ text: TEXT.replaceAll("{name}", name) }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: name } } },
    },
  };

  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );

    const raw = await res.text();
    let json = null;
    try {
      json = JSON.parse(raw);
    } catch {
      /* non-JSON error page */
    }

    if (res.status === 429) {
      const message = json?.error?.message || raw;
      if (/per day|daily/i.test(message) || json?.error?.details?.some((d) => d.quotaId?.includes("PerDay"))) {
        quotaGone = true;
        const retry = /retry in ([^.]+)/i.exec(message)?.[1];
        throw new Error(`Daily quota exhausted${retry ? ` (resets in ${retry})` : ""}`);
      }
      const wait = 4000 * attempt;
      console.log(`retry  ${name} in ${Math.round(wait / 1000)}s (HTTP 429)`);
      await sleep(wait);
      continue;
    }

    if (res.status >= 500) {
      const wait = 3000 * attempt;
      console.log(`retry  ${name} in ${Math.round(wait / 1000)}s (HTTP ${res.status})`);
      await sleep(wait);
      continue;
    }

    if (!res.ok) {
      throw new Error(`${res.status} ${raw.slice(0, 180)}`);
    }

    const inline = json?.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData;
    if (!inline?.data) {
      const reason = json?.promptFeedback?.blockReason;
      throw new Error(reason ? `blocked (${reason})` : "no audio in response");
    }

    const mime = inline.mimeType || "";
    const audioBytes = Buffer.from(inline.data, "base64");

    // Some models return a finished WAV; the 2.5 preview models return raw PCM.
    if (/wav/i.test(mime)) {
      const rate = audioBytes.length > 44 ? audioBytes.readUInt32LE(24) : SAMPLE_RATE;
      return { bytes: audioBytes, rate };
    }

    const rate = Number(/rate=(\d+)/.exec(mime)?.[1] || SAMPLE_RATE);
    return { bytes: wav(audioBytes, rate), rate };
  }

  throw new Error("Still rate limited after 6 attempts");
}

fs.mkdirSync(outDir, { recursive: true });

const manifestPath = path.join(outDir, "index.json");
const manifest = { generatedAt: new Date().toISOString(), voices: [] };
if (fs.existsSync(manifestPath)) {
  try {
    const previous = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.generatedAt = previous.generatedAt || manifest.generatedAt;
    manifest.voices = Array.isArray(previous.voices) ? previous.voices : [];
  } catch {
    /* start fresh */
  }
}

const queue = [...names];
const failures = [];

async function worker() {
  for (;;) {
    if (quotaGone) return;
    const name = queue.shift();
    if (!name) return;

    const file = `${name.toLowerCase()}.wav`;
    const target = path.join(outDir, file);
    if (!force && fs.existsSync(target)) {
      console.log(`skip   ${name}`);
      continue;
    }

    try {
      const { bytes, rate } = await speak(name);
      fs.writeFileSync(target, bytes);
      const durationSec = Math.round(((bytes.length - 44) / (rate * 2)) * 10) / 10;
      manifest.voices = manifest.voices.filter((v) => v.name !== name);
      manifest.voices.push({ name, file, durationSec, bytes: bytes.length, model: MODEL });
      console.log(`ok     ${name}  ${durationSec}s  ${Math.round(bytes.length / 1024)} KB`);
    } catch (error) {
      failures.push({ name, error: String(error.message || error) });
      console.error(`FAILED ${name}: ${error.message || error}`);
      if (quotaGone) return;
    }
  }
}

await Promise.all(Array.from({ length: JOBS }, () => worker()));

manifest.voices.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");

const done = fs.readdirSync(outDir).filter((file) => file.endsWith(".wav")).length;
console.log(`\n${done}/30 samples in public/samples (${manifest.voices.length} in index.json)`);
if (failures.length) {
  console.error(`${failures.length} failed: ${failures.map((f) => f.name).join(", ")}`);
  process.exit(1);
}
