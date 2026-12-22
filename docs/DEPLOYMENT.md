# 🚀 Deploying Quill — Vercel (frontend) + AWS (backend)

Quill has two very different workloads:

1. **The web app + light API** — upload UI, orchestration, polling. Cheap, fast, stateless.
2. **The heavy compute** — speech-to-text transcription and GPU/CPU-bound video rendering.
   Long-running and resource-hungry.

The right split is therefore:

| Workload | Where | Why |
|---|---|---|
| Next.js app + API routes | **Vercel** | Zero-config Next.js hosting, global edge, preview deploys |
| Video rendering | **AWS — Remotion Lambda** | Purpose-built for parallel, server-side Remotion renders |
| File storage | **AWS S3** | Durable storage for input videos + rendered output |
| Transcription | **AssemblyAI** (cloud API) | Runs over HTTP, so it works from Vercel; strong Hindi/Hinglish support |

```
         ┌────────── Vercel ──────────┐        ┌──────────── AWS ────────────┐
Browser →│ Next.js UI + /api routes   │───────▶│ Remotion Lambda (render)    │
         │  /api/transcribe ──────────┼───┐    │ S3 (input + output videos)  │
         │  /api/render ──────────────┼─┐ │    └─────────────────────────────┘
         └────────────────────────────┘ │ └──▶ AssemblyAI API (transcription)
                                         └────▶ Remotion Lambda renderMediaOnLambda()
```

> **Why not run Whisper on Vercel?** The local whisper.cpp path (`TRANSCRIPTION_PROVIDER=whisper`)
> downloads and compiles a native binary and writes to disk — none of which works on Vercel's
> ephemeral, read-only serverless filesystem, and it would blow past function time limits. So in
> production we use AssemblyAI for transcription. Keep whisper for local development.

---

## Part A — AWS setup (the "backend")

### A1. Create an IAM user for Remotion + S3

1. In the AWS Console → IAM, create a user (e.g. `quill-remotion`) with **programmatic access**.
2. Attach a policy with the permissions Remotion Lambda needs. Remotion generates the exact,
   least-privilege policy for you:
   ```bash
   npx remotion lambda policies user     # prints the IAM policy JSON to paste in
   ```
   Also ensure the user can `s3:PutObject`/`s3:GetObject` on your bucket (the app uploads input
   videos directly).
3. Save the **Access Key ID** and **Secret Access Key** — you'll put them in Vercel's env.

### A2. Deploy the Remotion Lambda function

With the AWS keys exported in your shell (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
`REMOTION_AWS_ACCESS_KEY_ID` etc. as Remotion expects):

```bash
# 1. Deploy the render function (note the function name it prints)
npx remotion lambda functions deploy

# 2. Bundle the Remotion project and upload it to S3 as a "site".
#    This prints a serveUrl — the backend needs it.
npx remotion lambda sites create src/remotion/index.tsx --site-name=quill
```

- The **function name** → `REMOTION_FUNCTION_NAME`.
- The **serveUrl** → `REMOTION_SERVE_URL`.
- Remotion creates a bucket named like `remotionlambda-<region>-xxxx` → `REMOTION_BUCKET`.
- The region you deployed to → `AWS_REGION`.

> Re-run `remotion lambda sites create` whenever you change anything under `src/remotion/`
> (e.g. the caption composition) so Lambda renders the latest code.

### A3. S3 CORS / public read

The render route uploads input videos with `ACL: public-read` so Lambda can fetch them, and the
rendered output is served from S3. Make sure the bucket allows public reads of those objects (or
switch to presigned URLs if you prefer private objects).

### A4. Get an AssemblyAI key

Create an account at assemblyai.com and copy the API key → `ASSEMBLYAI_API_KEY`.

---

## Part B — Vercel setup (the "frontend")

### B1. Import the repo

1. Push this repo to GitHub.
2. In Vercel → **New Project** → import the repo. Framework preset: **Next.js** (auto-detected).

### B2. Environment variables

In Vercel → Project → Settings → Environment Variables, add:

| Variable | Example | Purpose |
|---|---|---|
| `TRANSCRIPTION_PROVIDER` | `assemblyai` | Use the cloud transcriber in production |
| `ASSEMBLYAI_API_KEY` | `…` | AssemblyAI auth |
| `AWS_REGION` | `us-east-1` | Region of your Lambda + bucket |
| `AWS_ACCESS_KEY_ID` | `AKIA…` | IAM user key |
| `AWS_SECRET_ACCESS_KEY` | `…` | IAM user secret |
| `REMOTION_FUNCTION_NAME` | `remotion-render-…` | From `functions deploy` |
| `REMOTION_SERVE_URL` | `https://remotionlambda-…s3…/sites/quill/index.html` | From `sites create` |
| `REMOTION_BUCKET` | `remotionlambda-us-east-1-abc123` | Remotion's S3 bucket |

### B3. Function duration

The `/api/render` route uploads the video, kicks off the Lambda render, then **polls** for
completion (the heavy work is on Lambda, not on Vercel). Still, give the route headroom —
on Vercel, raise the max duration for `/api/render` (Pro plans allow up to 300s). The route
already caps its own wait at 90s; tune `MAX_WAIT_TIME_MS` if your videos are longer.

### B4. Deploy

Push to the connected branch (or click **Deploy**). Vercel runs `next build` and ships it.
Preview deployments are created for every PR.

---

## Alternative: a single self-hosted backend (EC2 / ECS / Fly.io)

If you'd rather **not** use AssemblyAI and keep whisper.cpp, run the whole Next.js app on a
box with a persistent disk and no time limit (EC2, ECS Fargate, Fly.io, Railway). There,
`TRANSCRIPTION_PROVIDER=whisper` works, and you can even render locally with
`@remotion/renderer` instead of Lambda. Trade-off: you manage the server and scaling yourself.

---

## Environment variable reference (all)

| Variable | Required | Default | Notes |
|---|---|---|---|
| `TRANSCRIPTION_PROVIDER` | no | `whisper` | `whisper` (local) or `assemblyai` (cloud) |
| `ASSEMBLYAI_API_KEY` | if assemblyai | — | AssemblyAI key |
| `WHISPER_MODEL_EN` | no | `small.en` | English whisper model |
| `WHISPER_MODEL_MULTI` | no | `small` | Multilingual model (Hindi/Hinglish/auto) |
| `WHISPER_CPP_VERSION` | no | `1.5.5` | whisper.cpp version |
| `AWS_REGION` | for render | — | e.g. `us-east-1` |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | for render | — | IAM creds |
| `REMOTION_FUNCTION_NAME` | for render | — | Lambda function |
| `REMOTION_SERVE_URL` | for render | — | Remotion site URL |
| `REMOTION_BUCKET` | for render | — | S3 bucket |

> Commands above target Remotion **4.0.377** (this project's version). Remotion's CLI is
> stable across 4.x, but always cross-check flags against the docs for your exact version.
