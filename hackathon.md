# Hackathon log

- **Project:** Last Call
- **Event:** Build Break
- **What it does:** A detective game where you question three suspects over the phone with your own voice and match their lies to documents.
- **Live app:** https://cmdr-chara.github.io/last-call/
- **Repo:** https://github.com/cmdr-chara/last-call
- **Frontend:** Other
- **Convex deployment:** https://stoic-stork-926.convex.cloud
- **Components:** none
- **Partner stack:** convex, assemblyai
- **Convex features:** schema, indexes, queries, mutations, actions, scheduled functions, realtime queries
- **Auth:** none
- **AI models:** gemma-4-31b through AssemblyAI LLM Gateway, assemblyai-stt-3-7-realtime-agent, AssemblyAI text-to-speech
- **Started:** 2026-12-25T17:56:15Z
- **Last updated:** 2026-12-25T18:59:30Z

## Partner evidence

- **Convex:** game state, suspects' replies, incoming calls and live updates (`convex/schema.ts`, `convex/calls.ts`, `convex/voice.ts`, `src/App.svelte`)
- **AssemblyAI:** realtime transcription, character replies through LLM Gateway, spoken voices and short-lived browser tokens (`convex/voice.ts`, `src/lib/phone.ts`)

## Log

### 2026-12-25 - 58a9606
Built a playable phone call with one suspect. The player speaks or types, the
suspect answers aloud, and a statement can be matched to the document that
disproves it. Convex features: schema, index, queries, mutations, actions,
scheduled functions (`convex/calls.ts`, `convex/voice.ts`, `src/lib/phone.ts`).

### 2026-12-25 - 92f4e4f
Expanded the call into a full case with three suspects, nine lies, eight
documents and four endings. After a call, a suspect can phone a colleague and
repeat what the player said. Added incoming calls, a guide for the first lie,
and English and Italian (`convex/story.ts`, `convex/calls.ts`, `src/App.svelte`).

### 2026-12-25 - 11e7c56
Published the interface to GitHub Pages and the backend to Convex. Limited
games per day, calls per game and voice tokens per call, because players share
one AssemblyAI account (`.github/workflows/pages.yml`, `convex/calls.ts`).
