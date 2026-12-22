# ✒️ Quill — AI-Powered Video Captioning

Quill transcribes speech from an uploaded MP4 and renders a new video with dynamic,
**karaoke-style captions** burned directly into the footage. Built with **Next.js 16**,
**React 19**, and **Remotion 4**.

<p align="center">
  <img src="docs/screenshots/01-home.png" alt="Quill home" width="78%" />
</p>

---

## ✨ Features

- **Drag-and-drop MP4 → captioned MP4**, end to end.
- **Karaoke captions** — each word highlights in time with the audio, word-level timing.
- **🆕 Language modes** — English, **Hindi / Hinglish** (multilingual), or auto-detect.
- **🆕 Caption positioning** — place captions at the **top, middle, or bottom** of the video.
- **Two transcription engines** — local **whisper.cpp** for dev, **AssemblyAI** for serverless.
- **Cloud rendering** — heavy video rendering runs on **AWS Remotion Lambda**, output to S3.
- **Download** the final video and the raw **.srt** captions.

<p align="center">
  <img src="docs/screenshots/02-controls-hinglish-top.png" alt="Language and caption position controls" width="78%" />
</p>

---

## 🧩 How it works (pipeline)

```
MP4 ──▶ (client) extract WAV with ffmpeg.wasm
     ──▶ POST /api/transcribe  ──▶ whisper.cpp OR AssemblyAI ──▶ word-level SRT
     ──▶ srtToCaptionPages()   ──▶ TikTok-style caption pages (tokens + timings)
     ──▶ POST /api/render      ──▶ upload video to S3 ──▶ renderMediaOnLambda()
     ──▶ poll progress         ──▶ final captioned MP4 URL (S3)
```

The `CaptionComposition` (Remotion) layers the video and the animated captions. Each word's
highlight is driven by `progress = (now - word.start) / word.duration`.

---

## 🌐 Hindi / Hinglish support

The original pipeline used Whisper's **English-only** `small.en` model, so Hindi/Hinglish
speech came out wrong. Now:

- Selecting **Hindi / Hinglish** (or **Auto-detect**) switches to a **multilingual** model
  (whisper) or sets the **language** (AssemblyAI), so code-switched Hindi-English speech is
  transcribed correctly.
- whisper transcribes Hindi in **Devanagari** by default. If you specifically want *romanized*
  Hinglish (Latin script), add a transliteration step (e.g. a Devanagari→Latin library) after
  transcription — documented as a follow-up, not shipped, to avoid a lossy default.

---

## 🖥 Running locally

**Prerequisites:** Node 20+ (works on 22+). Local transcription uses whisper.cpp, which is
downloaded and compiled on first run.

```bash
npm install
cp .env.example .env.local        # fill in what you need
npm run dev                        # http://localhost:3000
```

For a purely local run you can leave the AWS vars empty and just preview captions; the final
**render** step needs AWS Remotion Lambda configured (see below).

> Note: `package.json` previously pinned `@remotion/compositor-linux-x64-musl` as a hard
> dependency, which broke `npm install` on macOS/Windows. It's been removed — Remotion
> resolves the correct per-platform compositor automatically. Both `dev` and `build` use
> `--webpack` because the project relies on a custom webpack config (Next 16 defaults to
> Turbopack).

---

## ☁️ Deployment — Vercel + AWS

The frontend/API deploys to **Vercel**; rendering runs on **AWS Remotion Lambda**;
transcription uses **AssemblyAI** in production. Full step-by-step (IAM, Lambda deploy, S3,
env vars) is in **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.

Set `TRANSCRIPTION_PROVIDER=assemblyai` in production — local whisper.cpp cannot run on
Vercel's serverless filesystem.

---

## 🔧 Configuration

See **[.env.example](.env.example)** for every variable. Highlights:

| Variable | What it does |
|---|---|
| `TRANSCRIPTION_PROVIDER` | `whisper` (local) or `assemblyai` (cloud) |
| `ASSEMBLYAI_API_KEY` | AssemblyAI auth (cloud transcription) |
| `WHISPER_MODEL_EN` / `WHISPER_MODEL_MULTI` | Whisper model per language mode |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | AWS auth |
| `REMOTION_FUNCTION_NAME`, `REMOTION_SERVE_URL`, `REMOTION_BUCKET` | Remotion Lambda |

---

## 📁 Project structure

```
src/
├── app/
│   ├── api/transcribe/   # whisper OR assemblyai → word-level SRT
│   ├── api/render/       # upload to S3 + renderMediaOnLambda + poll
│   ├── api/upload/       # (optional) GCP signed upload URLs
│   └── page.tsx          # upload UI + language/position controls
├── components/captions/  # CaptionDisplay (karaoke highlight)
├── lib/
│   ├── whisper.ts        # local whisper.cpp transcription (multilingual-aware)
│   ├── assemblyai.ts     # cloud transcription provider
│   ├── captions.ts       # SRT → Remotion caption pages
│   └── client/ffmpeg.ts  # client-side WAV extraction
├── remotion/             # Root + CaptionComposition (position-aware)
└── types.ts              # shared types + language/position enums
```

---

## 🎤 What to explain in an interview

**1. "Walk me through the pipeline."**
Client extracts audio with ffmpeg.wasm → `/api/transcribe` returns a word-level SRT → the SRT
is parsed into Remotion "caption pages" → `/api/render` uploads the video to S3 and triggers a
Remotion Lambda render, then polls S3 for the finished MP4. The split keeps CPU-heavy work off
the web tier.

**2. "Why two transcription providers?"**
whisper.cpp is free and local — perfect for dev — but it compiles a native binary and writes to
disk, which is impossible on Vercel's serverless runtime. AssemblyAI is an HTTP API, so it runs
anywhere and has strong Hindi support. A single env var (`TRANSCRIPTION_PROVIDER`) swaps them,
behind a common interface.

**3. "How did you add Hinglish?"**
Whisper has English-only (`.en`) and multilingual models. The language selector maps `en` to the
English model and `hi`/`auto` to a multilingual model, passing the language code (or `auto` for
detection) into `transcribe()`. For AssemblyAI it sets `language_code` or enables
`language_detection`. Honest caveat: whisper outputs Hindi in Devanagari; true romanized
"Hinglish" needs an extra transliteration pass.

**4. "How does caption positioning work?"**
A `position` prop (`top`/`middle`/`bottom`) flows UI → `/api/render` → Remotion input props →
`CaptionComposition`, which maps it to flex alignment + vertical padding computed from the video
height, so placement is resolution-independent.

**5. "Why render on Lambda instead of in the API route?"**
Rendering a full video is minutes of CPU work — it would time out on a serverless function and
can't scale. Remotion Lambda fans a render out across many Lambda invocations in parallel and
writes the result to S3; the API route just orchestrates and polls.

**6. "Known limitations / next steps?"**
No live Remotion `<Player>` preview before render; input videos are uploaded `public-read` (could
move to presigned URLs); no job queue — a long render ties up one request (a webhook/callback
from Lambda would be cleaner than polling); romanized Hinglish not yet implemented.

---

## 🙏 Acknowledgements

Built with [Remotion](https://remotion.dev), [AssemblyAI](https://assemblyai.com), and
[whisper.cpp](https://github.com/ggerganov/whisper.cpp).
