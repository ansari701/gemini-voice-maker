// Generates the 30 preview samples that ship in public/samples/.
//
//   node scripts/generate-samples.mjs <GEMINI_API_KEY> [--force]
//
// Each voice gets a ~2.5 second WAV used by the play button in the voice
// picker, so visitors can hear a voice without entering a key. Re-running
// skips files that already exist unless --force is passed.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.join(root, "public", "samples");

const args = process.argv.slice(2);
const key = args.find((arg) => !arg.startsWith("--")) || process.env.GEMINI_API_KEY;
const force = args.includes("--force");
const dry = args.includes("--dry");

if (!key && !dry) {
  console.error("Missing key. Usage: node scripts/generate-samples.mjs <GEMINI_API_KEY> [--force]");
  process.exit(1);
}

const MODEL = "gemini-2.5-flash-preview-tts";
const SAMPLE_RATE = 24000;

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

async function speak(name) {
  const text = `Namaste. This is the ${name} voice. Here is how I sound.`;
  const body = {
    contents: [{ parts: [{ text }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: name } } },
    },
  };

  for (let attempt = 1; attempt <= 8; attempt++) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );

    if (res.status === 429 || res.status >= 500) {
      const wait = 4000 * attempt;
      console.log(`retry  ${name} in ${Math.round(wait / 1000)}s (HTTP ${res.status})`);
      await sleep(wait);
      continue;
    }

    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`${res.status} ${detail.slice(0, 200)}`);
    }

    const json = await res.json();
    const inline = json?.candidates?.[0]?.content?.parts?.find((part) => part.inlineData)?.inlineData;
    if (!inline?.data) throw new Error("No audio in response: " + JSON.stringify(json).slice(0, 200));

    const rate = Number(/rate=(\d+)/.exec(inline.mimeType || "")?.[1] || SAMPLE_RATE);
    return wav(Buffer.from(inline.data, "base64"), rate);
  }

  throw new Error("Still rate limited after 8 attempts");
}

fs.mkdirSync(outDir, { recursive: true });

const manifest = { model: MODEL, generatedAt: new Date().toISOString(), voices: [] };
for (const entry of fs.existsSync(path.join(outDir, "index.json"))
  ? JSON.parse(fs.readFileSync(path.join(outDir, "index.json"), "utf8")).voices || []
  : []) {
  manifest.voices.push(entry);
}

const queue = [...names];
const failures = [];

async function worker() {
  for (;;) {
    const name = queue.shift();
    if (!name) return;

    const file = `${name.toLowerCase()}.wav`;
    const target = path.join(outDir, file);
    if (!force && fs.existsSync(target)) {
      console.log(`skip   ${name}`);
      continue;
    }

    try {
      const bytes = await speak(name);
      fs.writeFileSync(target, bytes);
      const durationSec = Math.round(((bytes.length - 44) / (SAMPLE_RATE * 2)) * 10) / 10;
      manifest.voices = manifest.voices.filter((v) => v.name !== name);
      manifest.voices.push({ name, file, durationSec, bytes: bytes.length });
      console.log(`ok     ${name}  ${durationSec}s  ${Math.round(bytes.length / 1024)} KB`);
    } catch (error) {
      failures.push({ name, error: String(error.message || error) });
      console.error(`FAILED ${name}: ${error.message || error}`);
    }
  }
}

await Promise.all([worker(), worker()]);

manifest.voices.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name));
fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(manifest, null, 2) + "\n");

console.log(`\n${manifest.voices.length}/30 samples in public/samples`);
if (failures.length) {
  console.error(`${failures.length} failed: ${failures.map((f) => f.name).join(", ")}`);
  process.exit(1);
}
