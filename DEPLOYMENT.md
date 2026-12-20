# Recruitify deployment — one web app

Recruitify runs as **one web app with one URL**:

| Piece | Host | Folder | URL |
| --- | --- | --- | --- |
| Web app (React SPA + `/api/*` proxy) | Vercel | `apps/ops-dashboard` | https://recruitify-suite.vercel.app |
| Backend JSON API | Render (Python, gunicorn) | `services/ai-platform` | https://recruitify-ai-platform-oq7b.onrender.com |

Vercel rewrites `/api/:path*` to the Render backend, so the browser only talks to the Vercel origin. The old standalone assistant service and its Render service are retired; the guide chatbot is `POST /api/assistant/chat` on the same backend.

## 1. Database (Supabase project `crqxtayvacbkvuyrunoz`)

Run migrations in order in the Supabase SQL editor, or apply them with the pooler connection:

1. `supabase/migrations/001_init_schema.sql`
2. `supabase/migrations/002_rpc_functions.sql`
3. `supabase/migrations/003_rls_policies.sql`
4. `supabase/migrations/004_pipeline_studio.sql`
5. `supabase/migrations/005_custom_pipelines.sql`

Migration 005 adds custom organisation pipelines (`pipeline_templates`), `candidates.pipeline_id`, and updates `move_candidate_stage` to accept stages from the candidate's custom pipeline.

Migration 004 adds the expanded pipeline stages (`Yet to be Contacted`, `Screening`, `Online Interview Scheduled`, `Online Interview Cleared`, `In-Person Interview`, `Shortlisted For Further Rounds`, `Offer Stage`, `Rejected`, `Rejected by Client`), the `move_candidate_stage` RPC, the `interviews` and `psychometric_assessments` tables, `screening_results.candidate_id`, and supporting RLS policies.

The first master is created in Supabase Auth and linked in `public.authorized_masters` (see README section 2).

## 2. Backend on Render

Blueprint: `render.yaml` (one service, `recruitify-ai-platform`).

Environment variables:

- `FLASK_ENV=production`, `SECRET_KEY` (32+ chars), `COOKIE_SECURE=true`
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable key), `SUPABASE_SERVICE_ROLE_KEY`
- `GROQ_API_KEY` (chat, screening, interview questions/evaluation, psychometrics, Whisper transcription)
- `GROQ_MODEL_DEEP=openai/gpt-oss-120b`, `GROQ_MODEL_FAST=openai/gpt-oss-20b`, `GROQ_MODEL_VISION=qwen/qwen3.8-27b`, `GROQ_MODEL_TRANSCRIBE=whisper-large-v3-turbo`
- `PERPLEXITY_API_KEY` (optional, live company research)
- `OPS_DASHBOARD_ORIGIN=https://recruitify-suite.vercel.app`

Health check: `GET /health`.

## 3. Web app on Vercel

- Project root: `apps/ops-dashboard`
- Build: `npm run build`, output `dist`
- `vercel.json` rewrites `/api/:path*` to the Render backend and then falls back to `/index.html` for SPA routes.
- Browser env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key only), `VITE_BRAND_NAME`. Never put server secrets in `VITE_*`.

## 4. Post-deploy checks

1. `GET https://recruitify-ai-platform-oq7b.onrender.com/health` returns `ok`.
2. Open https://recruitify-suite.vercel.app and sign in as master (`ranesoham007@gmail.com`).
3. Overview shows real-time metrics: Active Jobs, Total Candidates, Average Match Score, interviews, psychometrics.
4. Add a candidate in Team Workspace → they appear in Candidate Pipeline at `Yet to be Contacted`; move stages; Offer Stage reserves one client vacancy.
5. Job Architect: create a job; CV Screening: screen a CV against it and open the report (decision, reasoning, saturation, skill gaps, Interview Architect, notes).
6. AI Interviews: enable camera + microphone, record an answer (transcribed by Whisper), finish and generate the report.
7. Psychometrics: generate a test, answer, submit, view profile and best-fit roles.
8. In-app Guide chatbot opens from the bottom-right button and can navigate to a page.
