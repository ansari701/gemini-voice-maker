import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AudioLines,
  Check,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Info,
  KeyRound,
  Loader2,
  Mic,
  Moon,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { geminiTts, type ProgressInfo } from "./lib/geminiTts";
import { voiceCatalog, type VoiceGender } from "./lib/voiceCatalog";
import { useBrowserSpeech } from "./lib/useBrowserSpeech";
import { loadSampleIndex, sampleSrc, type SampleEntry } from "./lib/voiceSamples";
import { pdfText } from "./lib/pdfText";

const SAMPLE =
  "Namaste! This is Voice Maker.\n\n" +
  "Type anything — a YouTube script, a reel, a whole chapter — and pick a voice. In about thirty seconds you get a clean WAV file you can drop straight into your edit.\n\n" +
  "Try Hindi, English, or the two mixed together. Gemini reads it the way you wrote it.";

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Is Voice Maker free to use?",
    a: "Yes. The app itself is free and there is no signup. You use your own Google Gemini API key, and Gemini TTS includes a free tier, so short voiceovers usually cost nothing.",
  },
  {
    q: "Do I need an account or login?",
    a: "No. There is no account, no email and no server. Your key is stored only in your browser's local storage and sent directly to Google.",
  },
  {
    q: "Which Gemini TTS voices can I choose?",
    a: "All 30 prebuilt Gemini voices, 15 female and 15 male, including Kore, Puck, Charon, Zephyr, Fenrir, Aoede, Sulafat and Sadaltager.",
  },
  {
    q: "Can I download the audio as a WAV file?",
    a: "Yes. Every generation ends with a 24 kHz, 16-bit mono WAV you can download and drop straight into Premiere, CapCut, DaVinci Resolve or Audacity.",
  },
  {
    q: "Does it work for Hindi and Hinglish scripts?",
    a: "Yes. Language auto-detect handles mixed Hindi-English (Hinglish) scripts, and you can also pin the language to Hindi, English (India), Urdu, Tamil or any of 30+ options.",
  },
  {
    q: "How long does one voiceover take?",
    a: "A short script renders in about 30 seconds. Longer scripts are split into sentence-safe chunks and generated in parallel, then stitched into a single WAV.",
  },
  {
    q: "Is my API key safe?",
    a: "The key never touches our servers because there are no servers. It stays in this browser's local storage and goes directly to Google's Gemini endpoint. You can remove it any time.",
  },
  {
    q: "Can I download audio made with the on-device voices?",
    a: "No. On-device voices are spoken by your browser's own speech engine, and that audio never passes through the page, so there is no file to save. Switch the engine to Gemini TTS if you need a downloadable WAV.",
  },
  {
    q: "Can I use the generated audio commercially?",
    a: "Commercial use is governed by Google's Gemini API terms and the voice you pick. Check Google's terms for your use case before publishing.",
  },
];

type Engine = "gemini" | "device";
type Status = "idle" | "working" | "done";

type ResultData = {
  url: string;
  durationSec: number;
  sizeBytes: number;
  voice: string;
  model: string;
  chunkCount: number;
  elapsedSec?: number;
};

type ToastItem = { id: number; tone: "default" | "success" | "error"; text: string };

function formatEstimate(seconds: number): string {
  if (!seconds) return "0s";
  if (seconds < 60) return Math.round(seconds) + "s";
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return minutes + "m " + rest + "s";
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes + ":" + rest.toString().padStart(2, "0");
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("gvm.theme");
    const prefers = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = saved ? saved === "dark" : prefers;
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);
  const toggle = () => {
    setDark((current) => {
      const next = !current;
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem("gvm.theme", next ? "dark" : "light");
      return next;
    });
  };
  return { dark, toggle };
}

function useToasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const notify = (text: string, tone: ToastItem["tone"] = "default") => {
    const id = ++counter.current;
    setItems((current) => [...current.slice(-2), { id, tone, text }]);
    setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 3800);
  };

  return { items, notify };
}

export default function App() {
  const { dark, toggle: toggleTheme } = useTheme();
  const { items: toasts, notify } = useToasts();

  const [hasKey, setHasKey] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const [text, setText] = useState("");
  const [voice, setVoice] = useState(voiceCatalog.defaultVoice);
  const [model, setModel] = useState(voiceCatalog.defaultModel);
  const [styleId, setStyleId] = useState(voiceCatalog.defaultStyle);
  const [purposeId, setPurposeId] = useState(voiceCatalog.defaultPurpose);
  const [accentId, setAccentId] = useState(voiceCatalog.defaultAccent);
  const [language, setLanguage] = useState("_auto");
  const [engine, setEngine] = useState<Engine>("gemini");
  const [deviceVoice, setDeviceVoice] = useState("");

  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState<ProgressInfo | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultData | null>(null);
  const [importing, setImporting] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const resultUrlRef = useRef<string | null>(null);

  const speech = useBrowserSpeech();

  useEffect(() => {
    setHasKey(Boolean(geminiTts.loadKey()));
    const prefs = geminiTts.loadPrefs();
    if (prefs.text) setText(prefs.text);
    if (prefs.voice && voiceCatalog.voices.some((item) => item.name === prefs.voice)) setVoice(prefs.voice);
    if (prefs.model && voiceCatalog.models.some((item) => item.id === prefs.model)) setModel(prefs.model);
    if (prefs.style && voiceCatalog.styles.some((item) => item.id === prefs.style)) setStyleId(prefs.style);
    if (prefs.purpose && voiceCatalog.purposes.some((item) => item.id === prefs.purpose)) setPurposeId(prefs.purpose);
    if (prefs.accent && voiceCatalog.accents.some((item) => item.id === prefs.accent)) setAccentId(prefs.accent);
    if (prefs.language) setLanguage(prefs.language);
    if (prefs.engine) setEngine(prefs.engine);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const id = setTimeout(() => {
      geminiTts.savePrefs({
        text,
        voice,
        model,
        style: styleId,
        purpose: purposeId,
        accent: accentId,
        language,
        engine,
      });
    }, 500);
    return () => clearTimeout(id);
  }, [hydrated, text, voice, model, styleId, purposeId, accentId, language, engine]);

  useEffect(() => {
    if (deviceVoice || speech.voices.length === 0) return;
    const preferred =
      speech.voices.find((item) => /^hi/i.test(item.lang)) ??
      speech.voices.find((item) => /^en-IN/i.test(item.lang)) ??
      speech.voices.find((item) => /^en/i.test(item.lang)) ??
      speech.voices[0];
    setDeviceVoice(preferred.name);
  }, [speech.voices, deviceVoice]);

  useEffect(() => {
    if (status !== "working") return;
    const startedAt = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 200);
    return () => clearInterval(id);
  }, [status]);

  useEffect(
    () => () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    },
    [],
  );

  const trimmed = text.trim();
  const chars = text.length;
  const chunks = useMemo(() => (trimmed ? geminiTts.splitChunks(text).length : 0), [text, trimmed]);
  const estimate = useMemo(() => geminiTts.estimateSeconds(text), [text]);
  const selectedStyle = voiceCatalog.getStyle(styleId);
  const selectedModel = voiceCatalog.getModel(model);
  const selectedPurpose = voiceCatalog.getPurpose(purposeId);
  const selectedAccent = voiceCatalog.getAccent(accentId);
  const direction = [selectedStyle.phrase, selectedPurpose.phrase, selectedAccent.phrase]
    .filter((part): part is string => Boolean(part))
    .join(", ");
  const deviceBusy = engine === "device" && speech.speaking;
  const percent = Math.round((progress?.ratio ?? 0) * 100);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const extracted = await pdfText(file);
      if (!extracted.trim()) throw new Error("No readable text in that file. Try pasting it instead.");
      setText(extracted);
      notify("Imported " + file.name, "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that file.");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleGenerate = async () => {
    setError(null);

    if (!trimmed) {
      setError("Write or paste a script first.");
      return;
    }

    if (engine === "device") {
      if (!speech.supported) {
        setError("This browser has no built-in voices. Switch to Gemini TTS.");
        return;
      }
      speech.speak(text, { voiceName: deviceVoice || undefined });
      return;
    }

    if (!hasKey) {
      setKeyOpen(true);
      notify("Add your Gemini key to start");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("working");
    setProgress({ ratio: 0, completed: 0, total: chunks, charsDone: 0, charsTotal: chars });
    const startedAt = performance.now();

    try {
      const output = await geminiTts.generate({
        apiKey: geminiTts.loadKey(),
        text,
        voice,
        model,
        style: direction || undefined,
        languageCode: language === "_auto" ? undefined : language,
        signal: controller.signal,
        onProgress: setProgress,
      });

      const url = URL.createObjectURL(output.blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = url;

      setResult({
        url,
        durationSec: output.durationSec,
        sizeBytes: output.blob.size,
        voice,
        model,
        chunkCount: output.chunkCount,
        elapsedSec: (performance.now() - startedAt) / 1000,
      });
      setStatus("done");
      notify("Voice ready — " + Math.round(output.durationSec) + "s of audio", "success");
    } catch (err) {
      const message = geminiTts.describeError(err);
      if (message !== "Generation stopped.") setError(message);
      setStatus(result ? "done" : "idle");
    } finally {
      abortRef.current = null;
    }
  };

  const generateLabel = deviceBusy
    ? "Stop speaking"
    : engine === "device"
      ? "Speak on this device"
      : status === "working"
        ? "Recording..."
        : "Generate voice";

  return (
    <div className="page">
      <header className="header">
        <div className="headerInner">
          <div className="brand">
            <span className="mark" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
            <span className="wordmark">
              Voice<span>Maker</span>
            </span>
          </div>
          <div className="headerRight">
            <button
              type="button"
              className={"btn btnSm btnPill " + (hasKey ? "btnOutline" : "btnSecondary")}
              onClick={() => setKeyOpen(true)}
            >
              {hasKey ? <Check size={15} className="keyOk" /> : <KeyRound size={15} />}
              <span className="keyText">{hasKey ? "Gemini key saved" : "Add Gemini key"}</span>
            </button>
            <button type="button" className="btn btnGhost btnIcon" onClick={toggleTheme} aria-label="Toggle theme">
              {dark ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main">
        <section className="hero">
          <p className="eyebrow">
            <Sparkles size={13} />
            Gemini TTS · runs in your browser
          </p>
          <h1 className="h1">
            Free AI voice generator. Give your words a <em>voice.</em>
          </h1>
          <p className="lede">
            Paste a script, pick one of thirty Gemini voices, and get a clean WAV in about half a minute. No
            account and no upload — your key stays on this device.
          </p>
          <div className="badges">
            <span className="badge">
              <span className="dot" />
              30 voices · male &amp; female
            </span>
            <span className="badge">~30s render</span>
            <span className="badge">WAV download</span>
            <span className="badge">Hindi · English · 30+ languages</span>
          </div>
        </section>

        <div className="studio">
          <div className="col">
            <section className="card">
              <div className="cardHead">
                <div>
                  <p className="stepNo">01 — Script</p>
                  <h2 className="cardTitle">What should it say?</h2>
                </div>
                <span className="limit">{chars.toLocaleString()} chars</span>
              </div>

              <textarea
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Paste your script, article, or reel voiceover here..."
                aria-label="Script"
                className="textarea scriptArea"
              />

              <div className="meter">
                <span>{chars.toLocaleString()} characters</span>
                <span className="meterDot" />
                <span>~{formatEstimate(estimate)} of audio</span>
                <span className="meterDot" />
                <span>
                  {chunks} {chunks === 1 ? "part" : "parts"}
                </span>
                <span className="meterHint">
                  {trimmed ? "Long scripts are split and stitched automatically" : "Gemini splits long scripts for you"}
                </span>
              </div>

              <div className="rowActions">
                <button
                  type="button"
                  className="btn btnOutline btnSm"
                  onClick={() => fileRef.current?.click()}
                  disabled={importing}
                >
                  {importing ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                  {importing ? "Reading..." : "Import PDF / TXT"}
                </button>
                <button
                  type="button"
                  className="btn btnGhost btnSm"
                  onClick={() => {
                    setText(SAMPLE);
                    setError(null);
                    notify("Sample script loaded");
                  }}
                >
                  <FileText size={14} />
                  Try a sample
                </button>
                {text ? (
                  <button
                    type="button"
                    className="btn btnGhost btnSm clear"
                    onClick={() => {
                      setText("");
                      setError(null);
                    }}
                  >
                    <Trash2 size={14} />
                    Clear
                  </button>
                ) : null}
              </div>

              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                className="fileInput"
                onChange={(event) => handleFile(event.target.files?.[0])}
              />
            </section>

            <section className="card">
              <div className="cardHead">
                <div>
                  <p className="stepNo">02 — Voice</p>
                  <h2 className="cardTitle">
                    <AudioLines size={18} className="titleIcon" />
                    Choose a voice
                  </h2>
                </div>
                <span className="selectedVoice">
                  {voiceCatalog.getVoice(voice).gender} · {voiceCatalog.getVoice(voice).tag}
                </span>
              </div>
              <VoicePicker value={voice} onChange={setVoice} />
              <p className="voiceHint">30 prebuilt voices · 15 female · 15 male</p>
            </section>
          </div>

          <aside className="col">
            <section className="card">
              <div className="cardHead">
                <div>
                  <p className="stepNo">03 — Render</p>
                  <h2 className="cardTitle">Studio settings</h2>
                </div>
                <span className={"liveBadge" + (status === "working" ? " live" : "")}>
                  <span className="liveDot" />
                  {status === "working" ? "Live" : "Ready"}
                </span>
              </div>

              <div className="settings">
                <div className="engine" role="tablist" aria-label="Engine">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={engine === "gemini"}
                    className={"engineBtn" + (engine === "gemini" ? " engineActive" : "")}
                    onClick={() => setEngine("gemini")}
                  >
                    <Wand2 size={15} />
                    Gemini TTS
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={engine === "device"}
                    className={"engineBtn" + (engine === "device" ? " engineActive" : "")}
                    onClick={() => setEngine("device")}
                  >
                    <Mic size={15} />
                    On-device
                  </button>
                </div>

                {engine === "gemini" && !hasKey ? (
                  <div className="keyNotice">
                    <KeyRound size={16} />
                    <span>Add your Gemini key once. It stays in this browser.</span>
                    <button type="button" className="keyLink" onClick={() => setKeyOpen(true)}>
                      Add key
                    </button>
                  </div>
                ) : null}

                {engine === "gemini" ? (
                  <>
                    <div className="field">
                      <label className="label" htmlFor="model">
                        Model
                      </label>
                      <select id="model" className="select" value={model} onChange={(e) => setModel(e.target.value)}>
                        {voiceCatalog.models.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <p className="help">{selectedModel.hint}</p>
                    </div>

                    <div className="field">
                      <label className="label" htmlFor="purpose">
                        Use for
                      </label>
                      <select
                        id="purpose"
                        className="select"
                        value={purposeId}
                        onChange={(e) => setPurposeId(e.target.value)}
                      >
                        {voiceCatalog.purposes.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <p className="help">Narration, voice-over, audiobook, explainer, ad or podcast.</p>
                    </div>

                    <div className="field">
                      <label className="label" htmlFor="style">
                        Expression
                      </label>
                      <select
                        id="style"
                        className="select"
                        value={styleId}
                        onChange={(e) => setStyleId(e.target.value)}
                      >
                        {voiceCatalog.styles.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <p className="help">
                        {selectedStyle.phrase
                          ? "Gemini is asked to read " + selectedStyle.phrase + "."
                          : "Natural pacing, no extra emotion."}
                      </p>
                    </div>

                    <div className="fieldRow">
                      <div className="field">
                        <label className="label" htmlFor="accent">
                          Accent
                        </label>
                        <select
                          id="accent"
                          className="select"
                          value={accentId}
                          onChange={(e) => setAccentId(e.target.value)}
                        >
                          {voiceCatalog.accents.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                        <p className="help">
                          {selectedAccent.phrase ? "Reads " + selectedAccent.phrase + "." : "No accent direction."}
                        </p>
                      </div>

                      <div className="field">
                        <label className="label" htmlFor="language">
                          Language
                        </label>
                        <select
                          id="language"
                          className="select"
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                        >
                          <option value="_auto">Auto-detect</option>
                          {voiceCatalog.languages
                            .filter((item) => item.code !== "")
                            .map((item) => (
                              <option key={item.code} value={item.code}>
                                {item.label}
                              </option>
                            ))}
                        </select>
                        <p className="help">
                          {language === "_auto" ? "Auto handles Hinglish." : "Hint sent to Gemini."}
                        </p>
                      </div>
                    </div>

                    <p className="direction">
                      <span className="directionLabel">Direction</span>
                      {direction
                        ? "Read " + direction + "."
                        : "No extra direction — read the script as written."}
                    </p>
                  </>
                ) : (
                  <div className="field">
                    <label className="label" htmlFor="device-voice">
                      Device voice
                    </label>
                    {speech.voices.length > 0 ? (
                      <select
                        id="device-voice"
                        className="select"
                        value={deviceVoice}
                        onChange={(e) => setDeviceVoice(e.target.value)}
                      >
                        {speech.voices.map((item) => (
                          <option key={item.name} value={item.name}>
                            {item.name + " · " + item.lang}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="help">
                        {speech.supported ? "Loading your device voices..." : "This browser has no built-in voices."}
                      </p>
                    )}
                    <p className="help">
                      Instant and free. Uses the voices already installed in your browser — no key needed.
                    </p>
                    <div className="deviceNote">
                      <Info size={15} className="deviceNoteIcon" />
                      <div>
                        <p>
                          On-device audio is spoken by your browser, not by this page. The browser never exposes
                          that audio, so there is no file to download.
                        </p>
                        <p>
                          Need a WAV?{" "}
                          <button type="button" className="inlineLink" onClick={() => setEngine("gemini")}>
                            Switch to Gemini TTS
                          </button>{" "}
                          — it exports a 24 kHz WAV.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {error ? (
                  <div className="errorBox" role="alert">
                    <AlertCircle size={16} className="errorIcon" />
                    <span>{error}</span>
                  </div>
                ) : null}

                <button
                  type="button"
                  className="btn btnPrimary btnLg generate"
                  onClick={() => {
                    if (deviceBusy) {
                      speech.stop();
                      return;
                    }
                    void handleGenerate();
                  }}
                  disabled={status === "working"}
                >
                  {deviceBusy ? (
                    <Square size={16} />
                  ) : engine === "device" ? (
                    <Mic size={17} />
                  ) : status === "working" ? (
                    <Loader2 size={17} className="spin" />
                  ) : (
                    <Play size={17} />
                  )}
                  {generateLabel}
                </button>

                {status === "working" ? (
                  <div className="progressBox" aria-live="polite">
                    <div className="progressTop">
                      <span>
                        {progress && progress.total > 0
                          ? "Part " + Math.min(progress.completed + 1, progress.total) + " of " + progress.total
                          : "Warming up..."}
                      </span>
                      <span>
                        {elapsed.toFixed(1)}s · {percent}%
                      </span>
                    </div>
                    <div className="progress">
                      <div className="progressIndicator" style={{ width: percent + "%" }} />
                    </div>
                    <div className="progressFoot">
                      <span>
                        {progress
                          ? progress.charsDone.toLocaleString() + " / " + progress.charsTotal.toLocaleString() + " characters"
                          : "Sending to Gemini"}
                      </span>
                      <button type="button" className="cancel" onClick={() => abortRef.current?.abort()}>
                        <Square size={10} />
                        Stop
                      </button>
                    </div>
                  </div>
                ) : null}

                <p className="fineprint">
                  <ShieldCheck size={13} />
                  {engine === "gemini"
                    ? "Audio is generated by Google with your key, then saved as a WAV on this device."
                    : "Plays through your browser's speech engine. Nothing leaves this device."}
                </p>
              </div>
            </section>

            {result ? <ResultCard result={result} onRegenerate={() => void handleGenerate()} /> : null}

            <section className="note">
              <p className="noteHand">No uploads, no account — your key stays right here.</p>
              <div className="noteRows">
                <div>
                  <span>Free tier</span>
                  <span>Gemini TTS at $0</span>
                </div>
                <div>
                  <span>Long scripts</span>
                  <span>Split &amp; stitched</span>
                </div>
                <div>
                  <span>Output</span>
                  <span>24 kHz mono WAV</span>
                </div>
              </div>
            </section>
          </aside>
        </div>

        <section className="steps">
          <div className="step">
            <span className="stepNum">1</span>
            <h3>Drop in a script</h3>
            <p>Type it, paste it, or import a PDF. Long pieces are split into parts and stitched back together.</p>
          </div>
          <div className="step">
            <span className="stepNum">2</span>
            <h3>Pick a voice</h3>
            <p>Thirty voices — male and female — plus purpose, expression and accent direction.</p>
          </div>
          <div className="step">
            <span className="stepNum">3</span>
            <h3>Keep the WAV</h3>
            <p>Listen, download, and drop it into your editor. No watermarks and no extra steps.</p>
          </div>
        </section>

        <section className="seo" aria-labelledby="seo-heading">
          <div className="seoBlock">
            <h2 className="seoTitle" id="seo-heading">
              A free AI voice generator that runs in your browser
            </h2>
            <p className="seoText">
              Voice Maker turns a written script into a finished voiceover without a recording booth, a
              subscription or a login. Paste your text, choose one of 30 Gemini TTS voices, and download a
              24 kHz WAV you can drop straight into Premiere, CapCut, DaVinci Resolve or Audacity. Because the
              app calls Google&apos;s Gemini API directly from your browser, your script and your API key never
              pass through our server.
            </p>
          </div>

          <div className="seoGrid">
            <article className="seoCard">
              <h3>YouTube Shorts and Reels voiceovers</h3>
              <p>
                Short, punchy scripts render in seconds. Pick an upbeat voice like Puck or Fenrir for reels,
                or a calmer voice like Kore for tutorials, and export a clean WAV with no watermark.
              </p>
            </article>
            <article className="seoCard">
              <h3>Hindi, Hinglish and Indian English</h3>
              <p>
                Mixed Hindi-English scripts are common on Indian YouTube. Language auto-detect reads
                &ldquo;Aaj hum baat karenge&rdquo; the way you wrote it, and you can pin Hindi or English
                (India) for consistent delivery.
              </p>
            </article>
            <article className="seoCard">
              <h3>Narration, audiobooks and explainers</h3>
              <p>
                Long chapters are split into sentence-safe chunks, generated in parallel and stitched into one
                file, so a 10-minute narration still arrives as a single WAV instead of twenty fragments.
              </p>
            </article>
          </div>

          <div className="seoBlock" id="voices">
            <h2 className="seoTitle">All 30 Gemini TTS voices</h2>
            <p className="seoText">
              Gemini ships 30 prebuilt voices: 15 female and 15 male. Each one has a different texture, from
              firm and informative to breezy and excitable. Press the play button on any voice in the picker
              above to hear a two-second sample — no API key needed.
            </p>
            <ul className="seoVoiceList">
              {voiceCatalog.voices.map((item) => (
                <li key={item.name}>
                  <strong>{item.name}</strong>
                  <span>
                    {item.gender} · {item.tag}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="seoBlock">
            <h2 className="seoTitle">Go deeper</h2>
            <div className="seoLinks">
              <a href="/gemini-tts">
                Gemini TTS — models, pricing and how it works
                <span>Guide</span>
              </a>
              <a href="/gemini-tts-voices">
                Gemini TTS voices — all 30 names, gender and style
                <span>Reference list</span>
              </a>
              <a href="/gemini-tts-api-key">
                Get a free Gemini API key
                <span>Setup</span>
              </a>
              <a href="/hindi-text-to-speech">
                Hindi text to speech — Devanagari and Roman Hindi
                <span>Guide</span>
              </a>
              <a href="/hinglish-text-to-speech">
                Hinglish text to speech — Hindi-English scripts
                <span>Guide</span>
              </a>
              <a href="/youtube-shorts-voiceover">
                Voiceover for Shorts and Reels
                <span>Workflow</span>
              </a>
              <a href="/free-text-to-speech-wav-download">
                Free text to speech with WAV download
                <span>Guide</span>
              </a>
            </div>
          </div>

          <div className="seoBlock" id="faq">
            <h2 className="seoTitle">Frequently asked questions</h2>
            <div className="faqList">
              {FAQ.map((item) => (
                <details key={item.q} className="faqItem">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <footer className="foot">
          <span>Voice Maker · powered by Gemini TTS</span>
          <nav className="footLinks" aria-label="Site">
            <a href="/gemini-tts">Gemini TTS</a>
            <a href="/gemini-tts-voices">Voices</a>
            <a href="/gemini-tts-api-key">API key</a>
            <a href="/hindi-text-to-speech">Hindi TTS</a>
            <a href="/hinglish-text-to-speech">Hinglish TTS</a>
            <a href="/youtube-shorts-voiceover">Shorts voiceover</a>
            <a href="/free-text-to-speech-wav-download">WAV download</a>
            <a href="/about">About</a>
            <a href="/privacy">Privacy</a>
          </nav>
          <span>
            Your key stays in this browser.{" "}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              Get one free
            </a>
          </span>
        </footer>
      </main>

      <KeyDialog
        open={keyOpen}
        onClose={() => setKeyOpen(false)}
        onSaved={() => setHasKey(Boolean(geminiTts.loadKey()))}
        notify={notify}
      />

      <div className="toastStack" aria-live="polite">
        {toasts.map((item) => (
          <div key={item.id} className={"toast toast_" + item.tone}>
            {item.tone === "success" ? <Check size={14} /> : item.tone === "error" ? <AlertCircle size={14} /> : null}
            <span>{item.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function VoicePicker({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const [gender, setGender] = useState<"all" | VoiceGender>("all");
  const [samples, setSamples] = useState<Map<string, SampleEntry> | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let alive = true;
    void loadSampleIndex().then((map) => {
      if (alive) setSamples(map);
    });
    return () => {
      alive = false;
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPreviewing(null);
  };

  const togglePreview = (entry: SampleEntry) => {
    if (previewing === entry.name) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(sampleSrc(entry));
    audio.preload = "auto";
    audioRef.current = audio;
    setPreviewing(entry.name);
    const clear = () => setPreviewing((current) => (current === entry.name ? null : current));
    audio.onended = clear;
    audio.onerror = clear;
    void audio.play().catch(clear);
  };

  const counts = useMemo(
    () => ({
      all: voiceCatalog.voices.length,
      Female: voiceCatalog.voices.filter((voice) => voice.gender === "Female").length,
      Male: voiceCatalog.voices.filter((voice) => voice.gender === "Male").length,
    }),
    [],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return voiceCatalog.voices.filter((voice) => {
      const matchesGender = gender === "all" || voice.gender === gender;
      const matchesQuery =
        !q ||
        voice.name.toLowerCase().includes(q) ||
        voice.tag.toLowerCase().includes(q) ||
        voice.gender.toLowerCase().includes(q);
      return matchesGender && matchesQuery;
    });
  }, [query, gender]);

  return (
    <div className="voiceWrap">
      <div className="voiceSearch">
        <Search size={15} className="searchIcon" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a voice"
          aria-label="Find a voice"
          className="input searchInput"
        />
      </div>

      <div className="filters" role="tablist" aria-label="Voice gender">
        {(["all", "Female", "Male"] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={gender === item}
            onClick={() => setGender(item)}
            className={"filter" + (gender === item ? " filterActive" : "")}
          >
            {item === "all" ? "All voices" : item}
            <span className="count">{counts[item]}</span>
          </button>
        ))}
      </div>

      <div className="voiceGrid" role="radiogroup" aria-label="Gemini voice">
        {filtered.map((item) => {
          const selected = item.name === value;
          const sample = samples?.get(item.name);
          return (
            <div key={item.name} className="voiceCell">
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChange(item.name)}
                className={"voiceChip" + (selected ? " selectedChip" : "")}
              >
                <span className="voiceName">{item.name}</span>
                <span className="voiceTag">
                  <span className="gender">{item.gender}</span> · {item.tag}
                </span>
              </button>
              {sample ? (
                <button
                  type="button"
                  className={"chipPlay" + (previewing === item.name ? " chipPlayActive" : "")}
                  onClick={() => togglePreview(sample)}
                  aria-label={(previewing === item.name ? "Stop " : "Play ") + item.name + " sample"}
                  title="Hear a 2-second sample"
                >
                  {previewing === item.name ? <Square size={10} /> : <Play size={10} />}
                </button>
              ) : null}
            </div>
          );
        })}
        {filtered.length === 0 ? <p className="empty">No voice matches that.</p> : null}
      </div>
      {samples && samples.size > 0 ? (
        <p className="voiceHint">Tap ▶ on any voice to hear a 2-second sample. No key needed.</p>
      ) : null}
    </div>
  );
}

function ResultCard({ result, onRegenerate }: { result: ResultData; onRegenerate: () => void }) {
  const [playing, setPlaying] = useState(false);
  const modelLabel = voiceCatalog.getModel(result.model).label;
  const fileName = "voice-maker-" + result.voice.toLowerCase() + ".wav";

  return (
    <section className="resultCard">
      <div className="resultHead">
        <div>
          <p className="resultLabel">Ready</p>
          <h2 className="resultTitle">Your voice is ready</h2>
        </div>
        <div className={"wave" + (playing ? " waveActive" : "")} aria-hidden="true">
          {Array.from({ length: 18 }).map((_, index) => {
            const height = 0.22 + (((index * 37) % 13) / 13) * 0.78;
            return <span key={index} style={{ height: height * 100 + "%" }} />;
          })}
        </div>
      </div>

      <audio
        controls
        src={result.url}
        className="audio"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />

      <div className="meta">
        <span className="pill">{result.voice}</span>
        <span className="pill">{formatDuration(result.durationSec)}</span>
        <span className="pill">{formatSize(result.sizeBytes)}</span>
        <span className="pill">{modelLabel}</span>
        {result.chunkCount > 1 ? <span className="pill">{result.chunkCount} parts</span> : null}
        {result.elapsedSec ? <span className="pill">made in {result.elapsedSec.toFixed(0)}s</span> : null}
      </div>

      <div className="resultActions">
        <a className="btn btnPrimary btnLg downloadBtn" href={result.url} download={fileName}>
          <Download size={17} />
          Download WAV
        </a>
        <button type="button" className="btn btnOutline btnLg" onClick={onRegenerate}>
          <RefreshCw size={16} />
          Generate again
        </button>
      </div>
    </section>
  );
}

function KeyDialog({
  open,
  onClose,
  onSaved,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  notify: (text: string, tone?: ToastItem["tone"]) => void;
}) {
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (open) {
      setValue(geminiTts.loadKey());
      setStatus(null);
      setReveal(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    const result = await geminiTts.validateKey(value);
    setStatus(result);
    setTesting(false);
  };

  const handleSave = () => {
    if (!value.trim()) {
      setStatus({ ok: false, message: "Paste a key first." });
      return;
    }
    geminiTts.saveKey(value);
    onSaved();
    notify("Gemini key saved in this browser", "success");
    onClose();
  };

  const handleRemove = () => {
    geminiTts.clearKey();
    onSaved();
    notify("Gemini key removed");
    onClose();
  };

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Your Gemini API key">
        <button type="button" className="dialogClose" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <div className="dialogHead">
          <h2 className="dialogTitle">Your Gemini API key</h2>
          <p className="dialogDesc">
            The key is saved only in this browser and sent straight to Google. It never touches our server.
          </p>
        </div>

        <div className="dialogBody">
          <div className="keyInputWrap">
            <input
              type={reveal ? "text" : "password"}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="AIza..."
              autoComplete="off"
              spellCheck={false}
              aria-label="Gemini API key"
              className="input keyInput"
            />
            <button
              type="button"
              className="reveal"
              onClick={() => setReveal((current) => !current)}
              aria-label={reveal ? "Hide key" : "Show key"}
            >
              {reveal ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          {status ? (
            <p className={"keyStatus " + (status.ok ? "statusOk" : "statusBad")}>{status.message}</p>
          ) : null}

          <div className="keySteps">
            <p className="keyStepTitle">No key yet? It takes a minute.</p>
            <ol className="keyList">
              <li>Open Google AI Studio and create a free API key.</li>
              <li>Paste it above and press Test, then Save.</li>
              <li>Gemini TTS on the free tier costs nothing to try.</li>
            </ol>
            <a className="keyLinkOut" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              Get a free key in Google AI Studio
              <ExternalLink size={14} />
            </a>
          </div>

          <p className="privacy">
            <ShieldCheck size={16} className="privacyIcon" />
            Stored in this browser only. Clear it any time with Remove.
          </p>
        </div>

        <div className="dialogFoot">
          <button type="button" className="btn btnGhost btnSm removeBtn" onClick={handleRemove}>
            Remove
          </button>
          <div className="dialogFootRight">
            <button type="button" className="btn btnOutline btnSm" onClick={handleTest} disabled={testing}>
              {testing ? "Testing..." : "Test key"}
            </button>
            <button type="button" className="btn btnPrimary btnSm" onClick={handleSave}>
              Save key
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
