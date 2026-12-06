# Voice Maker — Gemini TTS

**Live app:** https://text2voice-ai.vercel.app

A fast browser-only text-to-speech app. Bring your own Google Gemini API key, paste a script, pick one of 30 voices, and download a clean WAV.

- No backend, no database, no login.
- The API key is stored only in the browser's `localStorage` and sent directly to Google.
- Long scripts are split into sentence-safe chunks and stitched into one WAV.
- Also includes free on-device browser voices (Web Speech API).

## Run locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

## Build

```bash
npm run build
```

The static site is written to `dist/`.

## Deploy to Vercel (recommended)

### Option A — GitHub + Vercel dashboard

1. Create a new GitHub repository.
2. Upload this folder (or push it with Git).
3. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
4. Framework preset: **Vite**
   - Build command: `npm run build`
   - Output directory: `dist`
5. Press **Deploy**. No environment variables are needed.

### Option B — Vercel CLI

```bash
npm i -g vercel
cd gemini-voice-maker
vercel login
vercel --prod
```

When asked:
- Set up and deploy? **Y**
- Which scope? your account
- Link to existing project? **N**
- Project name: `text2voice-ai`
- Directory: `./`
- Override settings? **N**

Vercel gives you a permanent `https://your-project.vercel.app` URL.

## Deploy to Netlify (drag and drop)

1. Run `npm run build`.
2. Open [app.netlify.com/drop](https://app.netlify.com/drop).
3. Drag the whole `dist` folder onto the page.
4. Netlify gives you a public URL immediately.

You can also connect the Git repo and set build command `npm run build`, publish directory `dist`.

## Use on Blogger

Blogger cannot run a Vite/React app directly. The reliable way is:

1. Deploy the app to Vercel or Netlify (above).
2. In Blogger, create a new **Page**.
3. Switch the editor to **HTML view** and paste:

```html
<iframe
  src="https://YOUR-PROJECT.vercel.app"
  title="Voice Maker"
  style="width:100%;height:100vh;min-height:900px;border:0;border-radius:16px"
  allow="clipboard-write"
></iframe>
```

4. Publish the page. The app runs inside the Blogger page, but its files stay on Vercel.

> A plain link to the Vercel URL is even more reliable than an iframe, because some Blogger themes or browsers restrict iframes.

## Gemini API key

Create a free key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey), paste it into the app, press **Test key**, then **Save key**.

The key is saved per browser and per domain. If you move from a preview URL to a custom domain, paste the key once on the new domain.

## Preview samples

The voice picker plays a two-second sample for each voice without asking the visitor for a key. Those samples are static files, generated once:

```bash
node scripts/generate-samples.mjs <GEMINI_API_KEY>
```

It writes `public/samples/<voice>.wav` plus `public/samples/index.json`, which the picker reads. Existing files are skipped, so re-running only fills gaps (add `--force` to rebuild all 30). Until `index.json` exists the play buttons simply do not render.

## Notes

- TTS request: `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent?key=...`
- Default model: `gemini-2.5-flash-preview-tts`
- Response audio is raw PCM (`audio/L16`, 24 kHz, mono) or WAV; PCM is wrapped in a WAV header in the browser.
- PDF import loads `pdfjs-dist` from jsDelivr on first use.
