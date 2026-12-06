---
title: Building a browser-only Gemini TTS app: no backend, no signup, 30 voices
published: true
description: A static Vite app that calls Gemini TTS directly, stitches PCM into WAV, chunks scripts at sentence boundaries, and never sees your API key.
tags: gemini, ai, typescript, webdev
cover_image: https://text2voice-ai.vercel.app/og-image.png
canonical_url: https://text2voice-ai.vercel.app/blog/browser-only-gemini-tts
---
I built this because I did not want to pay a subscription to read a 150-word script out loud. The result is a static Vite app that calls Gemini TTS straight from the browser: no backend, no key stored on a server, no account. Below is the part I would have wanted to read first - the request shape, the WAV header, and the chunking rules that keep a long narration from sounding like a chain of accidents.

[Voice Maker](https://text2voice-ai.vercel.app/) is a static Vite + React app with **no backend, no database, and no account system**. The browser talks to the Gemini API directly. This post covers the parts that were annoying and the mistakes I would avoid next time.

## The request is smaller than you think

Gemini TTS is a normal `generateContent` call with two additions: you ask for an audio modality, and you name a voice.

```ts
const res = await fetch(
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: script }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
        },
      },
    }),
  }
);
```

What comes back is base64 audio in `candidates[0].content.parts[0].inlineData.data`, with a MIME type like `audio/L16;rate=24000`.

That is the whole integration. The model returns headerless 24 kHz signed 16-bit PCM, which is a great default for speech and a terrible default for editors. So the client wraps it in a 44-byte RIFF header and hands you a `.wav`:

```ts
function toWav(pcm: Uint8Array, sampleRate = 24000, channels = 1): Blob {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + pcm.length, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);          // PCM chunk size
  view.setUint16(20, 1, true);           // format: PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true); // byte rate
  view.setUint16(32, channels * 2, true); // block align
  view.setUint16(34, 16, true);          // bits per sample
  write(36, "data");
  view.setUint32(40, pcm.length, true);
  return new Blob([header, pcm], { type: "audio/wav" });
}
```

Two lines of care matter here: `setUint32(4, ...)` must be the total file size minus 8, and every multi-byte field is little-endian. Get either wrong and the file plays in VLC but not in Premiere.

## Chunking without cutting words in half

A single request has a text limit, so long scripts need splitting. Splitting by character count is the obvious approach and the wrong one — you get a chunk that ends mid-word and a hard click in the audio.

The version that shipped:

1. Walk the text and collect **sentence boundaries** (`.`, `!`, `?`, `।`, plus newlines).
2. Greedily pack sentences into chunks under 1,200 characters.
3. If a single sentence is longer than the limit, fall back to clause boundaries, then words.
4. Generate chunks with **concurrency 3** and concatenate the PCM buffers in order.

Concurrency 3 is a deliberate compromise. Higher and you start collecting 429s on the free tier; lower and a ten-minute narration takes ten minutes to render. The chunk results are kept, so a mid-job rate limit is retryable instead of fatal.

The Devanagari danda (`।`) in that sentence list is not a detail. Hindi scripts do not use periods, and a splitter that only knows `.` treats an entire Hindi paragraph as one unbreakable sentence.

## The key problem

There is no way to hide an API key in a purely client-side app. Anyone can open DevTools. So the honest design is not "we protect your key" — it is "we never receive it".

Concretely:

- The key is stored in `localStorage` under a single namespaced entry.
- It is sent only to `generativelanguage.googleapis.com`, as a query parameter, from the browser.
- No request goes to the site's own origin except for static files.
- "Remove key" deletes the entry; clearing site data does the same thing.

This is why the app is free and why there is no billing: usage is billed to the user's own Google project. Gemini TTS has a free tier, so a short voiceover costs nothing, and the paid rates for `gemini-2.5-flash-preview-tts` are around $10 per million audio output tokens — cents for a few thousand words.

The trade-off is real and worth stating: a user who does not have a Google account cannot use it. That is a product decision, not an oversight.

## The Vercel gotcha that cost an afternoon

I wanted clean URLs, so I enabled `cleanUrls: true`. Everything worked. Then Google Search Console verification failed, because the verification file lived at `/googlef173d52f606d3206.html` and `cleanUrls` responded with a **308 redirect** to `/googlef173d52f606d3206`. Google's verifier does not follow that redirect.

The fix was to delete `cleanUrls` and declare explicit rewrites instead:

```json
{
  "trailingSlash": false,
  "rewrites": [
    { "source": "/gemini-tts", "destination": "/gemini-tts.html" },
    { "source": "/about", "destination": "/about.html" }
  ]
}
```

Rewrites serve the file at 200 without touching the `.html` path. If you are verifying a Vite site on Vercel and the verification file "exists but is not found", check the redirect before you touch anything else.

## What I would do differently

- **Write for the ear, not the page.** The biggest quality jump was not a model upgrade, it was breaking paragraphs into lines. TTS inserts pauses at breaks; a wall of text reads as one flat block.
- **Pin the language for Devanagari.** Auto-detect works, but pinning Hindi removes a guess when the whole script is in one script.
- **Spell out numbers.** `₹2,500` may be read in English or Hindi. `ढाई हज़ार रुपये` never is.
- **Ship the static pages first.** The app is client-rendered; the guides are plain HTML. The HTML pages are what actually rank, and they were a weekend of writing.

## Try it

The app is at [text2voice-ai.vercel.app](https://text2voice-ai.vercel.app/) — 30 Gemini voices, WAV download, no account.

If you want the reference material rather than the tool:

- [All 30 Gemini TTS voices, with gender and style](https://text2voice-ai.vercel.app/gemini-tts-voices)
- [Getting a free Gemini API key, and the errors you will hit](https://text2voice-ai.vercel.app/gemini-tts-api-key)
- [What Gemini TTS actually is, and what it costs](https://text2voice-ai.vercel.app/gemini-tts)
- [Hindi text to speech without the robotic accent](https://text2voice-ai.vercel.app/hindi-text-to-speech)

The source is public: [github.com/ansari701/gemini-voice-maker](https://github.com/ansari701/gemini-voice-maker). If you spot something wrong in the post, open an issue — I would rather fix it than leave a bad snippet floating around.
