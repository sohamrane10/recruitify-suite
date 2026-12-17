-- Recruitify suite: core schema
-- Idempotent migration for Supabase PostgreSQL. Run in migration order.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Jobs (AI Platform mandates)
-- ---------------------------------------------------------------------------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  role_title text not null,
  company_name text,
  company_summary text,
  salary_range text,
  tech_stack text[] not null default '{}'::text[],
  reporting_line text,
  location text,
  jd_html text,
  outreach_email text,
  linkedin_post text,
  enrichment_used boolean not null default false,
  enrichment_sources jsonb not null default '{}'::jsonb,
  status text not null default 'Active'
    constraint jobs_status_check check (status in ('Active', 'Paused', 'Closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Operations Dashboard: clients and candidate pipeline
-- ---------------------------------------------------------------------------
create table if not exists public.active_clients (
  id bigint generated always as identity primary key,
  company_name text not null,
  location text,
  contact_number text,
  email text,
  requirement text,
  vacant_positions integer not null default 1
    constraint active_clients_vacant_positions_check check (vacant_positions >= 0),
  status text not null default 'Active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pending_clients (
  id bigint generated always as identity primary key,
  company_name text not null,
  location text,
  contact_number text,
  email text,
  requirement text,
  vacant_positions integer not null default 1
    constraint pending_clients_vacant_positions_check check (vacant_positions >= 0),
  status text not null default 'Pending',
  feedback_report text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.candidates (
  id bigint generated always as identity primary key,
  full_name text not null,
  applied_designation text,
  age integer
    constraint candidates_age_check check (age between 18 and 90),
  total_experience numeric(4, 1)
    constraint candidates_total_experience_check check (total_experience >= 0),
  relevant_experience numeric(4, 1)
    constraint candidates_relevant_experience_check check (relevant_experience >= 0),
  current_organization text,
  reason_for_leaving text,
  previous_employment text,
  qualifications text,
  reporting_to text,
  direct_reportees integer not null default 0
    constraint candidates_direct_reportees_check check (direct_reportees >= 0),
  current_salary_ctc text,
  expected_salary_ctc text,
  notice_period text,
  relocation_allowed boolean not null default false,
  assigned_client_id bigint references public.active_clients(id) on delete set null,
  assigned_client_name text,
  stage text not null default 'Pending Review'
    constraint candidates_stage_check check (
      stage in (
        'Pending Review',
        'Sourced',
        'Internal Shortlist',
        'Client Shortlist 1',
        'Offer Stage',
        'Rejected',
        'Rejected by Client'
      )
    ),
  internal_comments text,
  client_feedback text,
  resume_raw_meta jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.candidate_stage_history (
  id bigint generated always as identity primary key,
  candidate_id bigint not null references public.candidates(id) on delete cascade,
  from_stage text,
  to_stage text not null,
  decision text,
  comment text,
  actor_email text,
  actor_role text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- AI Platform: screening results, extraction diagnostics and notes
-- ---------------------------------------------------------------------------
create table if not exists public.screening_results (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.jobs(id) on delete set null,
  candidate_name text,
  filename text,
  file_type text,
  extracted_text text,
  overall_score numeric(5, 2)
    constraint screening_results_overall_score_check check (overall_score between 0 and 100),
  category text
    constraint screening_results_category_check check (category in ('Elite', 'Strong', 'Considerations', 'Irrelevant')),
  recommendation text
    constraint screening_results_recommendation_check check (recommendation in ('ACCEPTED', 'REJECTED')),
  executive_summary text,
  match_reasoning text,
  requirement_saturation_pct numeric(5, 2)
    constraint screening_results_saturation_check check (requirement_saturation_pct between 0 and 100),
  career_snapshot jsonb not null default '{}'::jsonb,
  ats_analysis jsonb not null default '{}'::jsonb,
  ai_content_check jsonb not null default '{}'::jsonb,
  skill_buckets jsonb not null default '{}'::jsonb,
  interview_script jsonb not null default '{}'::jsonb,
  psychometrics jsonb not null default '{}'::jsonb,
  score_weights jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- screening_id stays nullable so a parse can be logged even if AI evaluation
-- fails before a screening result exists.
create table if not exists public.extraction_logs (
  id uuid primary key default gen_random_uuid(),
  screening_id uuid references public.screening_results(id) on delete cascade,
  jd_source text,
  cv_filename text,
  mime_type text,
  extraction_method text
    constraint extraction_logs_method_check check (
      extraction_method in ('pypdf', 'python-docx', 'plaintext', 'groq-vision-ocr', 'hybrid')
    ),
  ocr_triggered boolean not null default false,
  char_count integer
    constraint extraction_logs_char_count_check check (char_count >= 0),
  duration_ms integer
    constraint extraction_logs_duration_check check (duration_ms >= 0),
  warnings jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.candidate_notes (
  id uuid primary key default gen_random_uuid(),
  screening_id uuid not null references public.screening_results(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  note_text text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Staff authorization tables. No plaintext passwords: staff authenticate with
-- Supabase Auth (auth.users). password_hash exists only for optional local
-- server-side hash verification (bcrypt/argon2) and is never populated here.
-- ---------------------------------------------------------------------------
create table if not exists public.authorized_masters (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  email text not null unique,
  password_hash text,
  full_name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.authorized_managers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  email text not null unique,
  password_hash text,
  full_name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.authorized_recruiters (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete cascade,
  email text not null unique,
  password_hash text,
  full_name text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists authorized_masters_email_lower_idx on public.authorized_masters (lower(email));
create unique index if not exists authorized_managers_email_lower_idx on public.authorized_managers (lower(email));
create unique index if not exists authorized_recruiters_email_lower_idx on public.authorized_recruiters (lower(email));

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists jobs_created_at_idx on public.jobs (created_at desc);
create index if not exists jobs_status_idx on public.jobs (status);
create index if not exists screening_results_job_id_idx on public.screening_results (job_id);
create index if not exists screening_results_created_at_idx on public.screening_results (created_at desc);
create index if not exists screening_results_category_idx on public.screening_results (category);
create index if not exists extraction_logs_screening_id_idx on public.extraction_logs (screening_id);
create index if not exists candidate_notes_screening_id_idx on public.candidate_notes (screening_id);
create index if not exists candidates_stage_idx on public.candidates (stage);
create index if not exists candidates_assigned_client_id_idx on public.candidates (assigned_client_id);
create index if not exists candidate_stage_history_candidate_id_idx on public.candidate_stage_history (candidate_id, created_at desc);
create index if not exists active_clients_status_idx on public.active_clients (status);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
drop trigger if exists jobs_set_updated_at on public.jobs;
create trigger jobs_set_updated_at before update on public.jobs
  for each row execute function public.set_updated_at();

drop trigger if exists active_clients_set_updated_at on public.active_clients;
create trigger active_clients_set_updated_at before update on public.active_clients
  for each row execute function public.set_updated_at();

drop trigger if exists pending_clients_set_updated_at on public.pending_clients;
create trigger pending_clients_set_updated_at before update on public.pending_clients
  for each row execute function public.set_updated_at();

drop trigger if exists candidates_set_updated_at on public.candidates;
create trigger candidates_set_updated_at before update on public.candidates
  for each row execute function public.set_updated_at();
