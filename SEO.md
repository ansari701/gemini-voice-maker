# SEO plan — text2voice-ai.vercel.app

Keyword → page map. One primary intent per URL; no two pages compete for the same query.

## Pages

| URL | Primary keyword | Secondary / long tail | Intent |
|---|---|---|---|
| `/` | free ai voice generator | gemini tts voice generator, text to speech no signup, ai voiceover wav | Transactional |
| `/gemini-tts` | gemini tts | what is gemini tts, gemini text to speech, gemini tts pricing, gemini tts vs elevenlabs | Informational |
| `/gemini-tts-voices` | gemini tts voices | gemini voice names, gemini tts voice list, kore puck charon voice | Reference |
| `/gemini-tts-api-key` | gemini api key | gemini tts api key, gemini api key free, gemini 403 / 429 error | Setup |
| `/hindi-text-to-speech` | hindi text to speech | hindi ai voice, hindi voice generator, devanagari tts | Transactional-guided |
| `/hinglish-text-to-speech` | hinglish text to speech | hindi english mixed voice, indian english tts | Transactional-guided |
| `/youtube-shorts-voiceover` | ai voiceover for youtube shorts | reels voiceover, shorts script word count, tiktok voice generator | Workflow |
| `/free-text-to-speech-wav-download` | text to speech wav download | tts wav file, ai voice wav download | Transactional |
| `/about` | — | trust / E-E-A-T | Trust |
| `/privacy` | — | trust / E-E-A-T | Trust |

## Internal linking rules

- The hub `/gemini-tts` links to every guide; every guide links back to the hub and to the app.
- Site-wide footer carries the full page list (10 links) — small site, so a flat nav is better than a deep tree.
- Money page (`/`) links out to all guides in a "Go deeper" block; guides link back with a CTA box, not a bare link.

## Technical checklist

- [x] Canonical on every page, self-referencing, absolute
- [x] Unique title and description per page, primary keyword in the title
- [x] One H1 per page, keyword in the H1
- [x] `sitemap.xml` with all indexable URLs, `lastmod` updated
- [x] `robots.txt` allows everything and points at the sitemap
- [x] JSON-LD: `WebApplication`, `Organization`, `WebSite`, `FAQPage`, `Article`, `BreadcrumbList`, `AboutPage`, `PrivacyPolicy`
- [x] OG + Twitter card on every page
- [x] 1200×630 OG image
- [x] Static HTML for all guide pages (no JS required to read)
- [x] Internal links resolve, no redirect chains
- [x] Old domain redirects 308 → new domain
- [ ] Search Console: sitemap submitted, 10 URLs requested for indexing
- [ ] Backlinks (needs owner accounts — see below)

## Backlink plan

Backlinks cannot be created without the owner's accounts. Priority order for manual work:

1. ~~**Dev.to**~~ — **published** at https://dev.to/mark_arshad_a81959ae97fda/why-most-ai-voiceovers-sound-fake-and-the-9-fixes-that-actually-work-4n85, canonical set to `/blog/why-ai-voiceovers-sound-fake`.
2. **Hashnode** — same article, set the canonical/original URL to `/blog/why-ai-voiceovers-sound-fake`. The GraphQL API needs Hashnode Pro since May 2026, so publish from the editor.
3. **GitHub** — repo README links to the live site (already set). Repo topics and description also set.
4. **Product Hunt / AlternativeTo** — list as a free Gemini TTS front end. AlternativeTo listings rank and send traffic.
5. **Reddit** — r/SideProject, r/InternetIsBeautiful, r/artificial. One post each, disclose that you built it, answer comments.
6. **Hacker News** — Show HN, once, with the angle that the app is free and needs no account.
7. **Quora / Stack Overflow** — answer existing "how to make a Hindi voiceover" questions with a real answer, link only where it helps.
8. **YouTube** — one 60-second demo video using the tool; description link. Video results also surface in Google.

Avoid: paid link networks, comment spam, PBNs, and "submit your site to 500 directories" services. They cost more than they return.

## Measurement

- Week 1: confirm 10 URLs are indexed (`site:text2voice-ai.vercel.app`), zero coverage errors.
- Week 2–3: check Search Console → Performance. Any query ranking 11–20 is the next content target.
- Week 4–8: long-tail queries should start producing impressions. Double down on the cluster that gets impressions, not the one that feels popular.
