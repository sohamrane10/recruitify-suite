-- Recruitify unified app: candidate video-call interviews with proctoring.
-- Idempotent migration. Run after 001, 002, 003, 004 and 005.

alter table public.interviews
  add column if not exists candidate_token uuid not null default gen_random_uuid();

alter table public.interviews
  add column if not exists proctoring jsonb not null default '{}'::jsonb;

alter table public.interviews
  add column if not exists started_at timestamptz;

alter table public.interviews
  add column if not exists completed_at timestamptz;

create unique index if not exists interviews_candidate_token_idx
  on public.interviews (candidate_token);
