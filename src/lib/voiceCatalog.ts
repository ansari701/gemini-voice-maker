export type VoiceGender = "Female" | "Male";
export type GeminiVoice = { name: string; tag: string; gender: VoiceGender };
export type TtsModelOption = { id: string; label: string; hint: string };
export type LanguageOption = { code: string; label: string };
export type StyleOption = { id: string; label: string; phrase: string | null };
export type PurposeOption = { id: string; label: string; phrase: string | null };
export type AccentOption = { id: string; label: string; phrase: string | null };

const voices: GeminiVoice[] = [
  { name: "Kore", tag: "Firm", gender: "Female" },
  { name: "Puck", tag: "Upbeat", gender: "Male" },
  { name: "Charon", tag: "Informative", gender: "Male" },
  { name: "Zephyr", tag: "Bright", gender: "Female" },
  { name: "Fenrir", tag: "Excitable", gender: "Male" },
  { name: "Leda", tag: "Youthful", gender: "Female" },
  { name: "Orus", tag: "Firm", gender: "Male" },
  { name: "Aoede", tag: "Breezy", gender: "Female" },
  { name: "Callirrhoe", tag: "Easy-going", gender: "Female" },
  { name: "Autonoe", tag: "Bright", gender: "Female" },
  { name: "Enceladus", tag: "Breathy", gender: "Male" },
  { name: "Iapetus", tag: "Clear", gender: "Male" },
  { name: "Umbriel", tag: "Easy-going", gender: "Male" },
  { name: "Algieba", tag: "Smooth", gender: "Male" },
  { name: "Despina", tag: "Smooth", gender: "Female" },
  { name: "Erinome", tag: "Clear", gender: "Female" },
  { name: "Algenib", tag: "Gravelly", gender: "Male" },
  { name: "Rasalgethi", tag: "Informative", gender: "Male" },
  { name: "Laomedeia", tag: "Upbeat", gender: "Female" },
  { name: "Achernar", tag: "Soft", gender: "Female" },
  { name: "Alnilam", tag: "Firm", gender: "Male" },
  { name: "Schedar", tag: "Even", gender: "Male" },
  { name: "Gacrux", tag: "Mature", gender: "Female" },
  { name: "Pulcherrima", tag: "Forward", gender: "Female" },
  { name: "Achird", tag: "Friendly", gender: "Male" },
  { name: "Zubenelgenubi", tag: "Casual", gender: "Male" },
  { name: "Vindemiatrix", tag: "Gentle", gender: "Female" },
  { name: "Sadachbia", tag: "Lively", gender: "Female" },
  { name: "Sadaltager", tag: "Knowledgeable", gender: "Male" },
  { name: "Sulafat", tag: "Warm", gender: "Female" },
];

const models: TtsModelOption[] = [
  { id: "gemini-2.5-flash-preview-tts", label: "Flash 2.5", hint: "Fastest. The 30-40 second turn." },
  { id: "gemini-2.5-pro-preview-tts", label: "Pro 2.5", hint: "Richer delivery, slower." },
  { id: "gemini-3.1-flash-tts-preview", label: "Flash 3.1", hint: "Newest flash, if your key has it." },
];

const languages: LanguageOption[] = [
  { code: "", label: "Auto-detect" },
  { code: "en-US", label: "English (US)" },
  { code: "en-GB", label: "English (UK)" },
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "ur-PK", label: "Urdu" },
  { code: "bn-IN", label: "Bangla" },
  { code: "ar-SA", label: "Arabic" },
  { code: "es-ES", label: "Spanish" },
  { code: "fr-FR", label: "French" },
  { code: "de-DE", label: "German" },
  { code: "pt-BR", label: "Portuguese (Brazil)" },
  { code: "it-IT", label: "Italian" },
  { code: "nl-NL", label: "Dutch" },
  { code: "pl-PL", label: "Polish" },
  { code: "ru-RU", label: "Russian" },
  { code: "tr-TR", label: "Turkish" },
  { code: "id-ID", label: "Indonesian" },
  { code: "ms-MY", label: "Malay" },
  { code: "vi-VN", label: "Vietnamese" },
  { code: "th-TH", label: "Thai" },
  { code: "fil-PH", label: "Filipino" },
  { code: "fa-IR", label: "Persian" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "mr-IN", label: "Marathi" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "pa-IN", label: "Punjabi" },
  { code: "sw-KE", label: "Swahili" },
  { code: "ja-JP", label: "Japanese" },
  { code: "ko-KR", label: "Korean" },
  { code: "zh-CN", label: "Chinese (Mandarin)" },
];

const styles: StyleOption[] = [
  { id: "natural", label: "Natural", phrase: null },
  { id: "cheerful", label: "Cheerful", phrase: "cheerfully" },
  { id: "calm", label: "Calm", phrase: "calmly" },
  { id: "warm", label: "Warm", phrase: "warmly" },
  { id: "serious", label: "Serious", phrase: "seriously" },
  { id: "energetic", label: "Energetic", phrase: "with energy and excitement" },
  { id: "dramatic", label: "Dramatic", phrase: "dramatically" },
  { id: "whisper", label: "Whisper", phrase: "in a soft whisper" },
  { id: "empathetic", label: "Empathetic", phrase: "with empathy" },
  { id: "authoritative", label: "Authoritative", phrase: "with authority" },
  { id: "conversational", label: "Conversational", phrase: "conversationally" },
];

const purposes: PurposeOption[] = [
  { id: "general", label: "General", phrase: null },
  { id: "narration", label: "Narration", phrase: "like a narrator" },
  { id: "voiceover", label: "Voice-over", phrase: "like a confident voice-over artist" },
  { id: "audiobook", label: "Audiobook", phrase: "like an audiobook narrator" },
  { id: "explainer", label: "Explainer", phrase: "like a friendly explainer" },
  { id: "ad", label: "Ad read", phrase: "like an energetic ad read" },
  { id: "podcast", label: "Podcast", phrase: "like a podcast host" },
];

const accents: AccentOption[] = [
  { id: "natural", label: "Natural", phrase: null },
  { id: "american", label: "American", phrase: "in an American accent" },
  { id: "british", label: "British", phrase: "in a British accent" },
  { id: "indian", label: "Indian English", phrase: "in an Indian English accent" },
  { id: "australian", label: "Australian", phrase: "in an Australian accent" },
  { id: "canadian", label: "Canadian", phrase: "in a Canadian accent" },
  { id: "irish", label: "Irish", phrase: "in an Irish accent" },
  { id: "southafrican", label: "South African", phrase: "in a South African accent" },
  { id: "neutral", label: "Neutral", phrase: "in a neutral accent" },
];

export const voiceCatalog = {
  voices,
  models,
  languages,
  styles,
  purposes,
  accents,
  defaultVoice: "Kore",
  defaultModel: models[0].id,
  defaultStyle: "natural",
  defaultPurpose: "general",
  defaultAccent: "natural",
  getVoice: (name: string) => voices.find((v) => v.name === name) ?? voices[0],
  getModel: (id: string) => models.find((m) => m.id === id) ?? models[0],
  getStyle: (id: string) => styles.find((s) => s.id === id) ?? styles[0],
  getPurpose: (id: string) => purposes.find((p) => p.id === id) ?? purposes[0],
  getAccent: (id: string) => accents.find((a) => a.id === id) ?? accents[0],
};
