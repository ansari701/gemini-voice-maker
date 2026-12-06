export type SampleEntry = { name: string; file: string; durationSec?: number };

type SampleIndex = { voices?: SampleEntry[] };

let pending: Promise<Map<string, SampleEntry>> | null = null;

/**
 * The voice picker reads /samples/index.json, which is written by
 * scripts/generate-samples.mjs. If the manifest is missing (local dev before
 * the samples are generated) the picker simply hides the play buttons.
 */
export function loadSampleIndex(): Promise<Map<string, SampleEntry>> {
  if (pending) return pending;

  pending = fetch("/samples/index.json", { cache: "force-cache" })
    .then((response) => (response.ok ? (response.json() as Promise<SampleIndex>) : null))
    .then((index) => {
      const map = new Map<string, SampleEntry>();
      for (const entry of index?.voices ?? []) {
        if (entry?.name && entry?.file) map.set(entry.name, entry);
      }
      return map;
    })
    .catch(() => new Map<string, SampleEntry>());

  return pending;
}

export const sampleSrc = (entry: SampleEntry) => "/samples/" + entry.file;
