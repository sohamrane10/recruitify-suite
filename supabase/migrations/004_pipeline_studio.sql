-- Recruitify unified app: expanded hiring pipeline, AI interviews, psychometric tests.
-- Idempotent migration. Run after 001, 002 and 003.

-- ---------------------------------------------------------------------------
-- 1. Expanded candidate stage set
-- ---------------------------------------------------------------------------
alter table public.candidates drop constraint if exists candidates_stage_check;
alter table public.candidates add constraint candidates_stage_check check (
  stage in (
    'Yet to be Contacted',
    'Screening',
    'Online Interview Scheduled',
    'Online Interview Cleared',
    'In-Person Interview',
    'Shortlisted For Further Rounds',
    'Offer Stage',
    'Rejected',
    'Rejected by Client',
    -- Legacy stages kept so existing flows keep working
    'Pending Review',
    'Sourced',
    'Internal Shortlist',
    'Client Shortlist 1'
  )
);

alter table public.candidates alter column stage set default 'Yet to be Contacted';

-- Link screening results to pipeline candidates.
alter table public.screening_results
  add column if not exists candidate_id bigint references public.candidates(id) on delete set null;
create index if not exists screening_results_candidate_id_idx on public.screening_results (candidate_id);

-- ---------------------------------------------------------------------------
-- 2. AI interview sessions
-- ---------------------------------------------------------------------------
create table if not exists public.interviews (
  id uuid primary key default gen_random_uuid(),
  candidate_id bigint references public.candidates(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  candidate_name text,
  role_title text,
  jd_text text,
  cv_text text,
  questions jsonb not null default '[]'::jsonb,
  transcript jsonb not null default '[]'::jsonb,
  result jsonb not null default '{}'::jsonb,
  status text not null default 'in_progress'
    constraint interviews_status_check check (status in ('in_progress', 'completed', 'cancelled')),
  duration_seconds integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists interviews_candidate_id_idx on public.interviews (candidate_id, created_at desc);
create index if not exists interviews_created_at_idx on public.interviews (created_at desc);

drop trigger if exists interviews_set_updated_at on public.interviews;
create trigger interviews_set_updated_at before update on public.interviews
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Psychometric assessments
-- ---------------------------------------------------------------------------
create table if not exists public.psychometric_assessments (
  id uuid primary key default gen_random_uuid(),
  candidate_id bigint references public.candidates(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  candidate_name text,
  role_title text,
  questions jsonb not null default '[]'::jsonb,
  responses jsonb not null default '[]'::jsonb,
  result jsonb not null default '{}'::jsonb,
  status text not null default 'in_progress'
    constraint psychometric_status_check check (status in ('in_progress', 'completed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists psychometric_candidate_id_idx on public.psychometric_assessments (candidate_id, created_at desc);
create index if not exists psychometric_created_at_idx on public.psychometric_assessments (created_at desc);

drop trigger if exists psychometric_set_updated_at on public.psychometric_assessments;
create trigger psychometric_set_updated_at before update on public.psychometric_assessments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Row level security for new tables and access fixes
-- ---------------------------------------------------------------------------
alter table public.interviews enable row level security;
alter table public.psychometric_assessments enable row level security;

revoke all on public.interviews, public.psychometric_assessments from anon;
grant select, insert, update, delete on public.interviews, public.psychometric_assessments to authenticated;
grant all on public.interviews, public.psychometric_assessments to service_role;

-- Any staff member can manage interviews and psychometric assessments.
drop policy if exists staff_manage_interviews on public.interviews;
create policy staff_manage_interviews on public.interviews
  for all to authenticated
  using (public.current_staff_role() is not null)
  with check (public.current_staff_role() is not null);

drop policy if exists staff_manage_psychometric on public.psychometric_assessments;
create policy staff_manage_psychometric on public.psychometric_assessments
  for all to authenticated
  using (public.current_staff_role() is not null)
  with check (public.current_staff_role() is not null);

-- Managers can also review jobs, screening results, logs and notes in the unified app.
drop policy if exists managers_manage_jobs on public.jobs;
create policy managers_manage_jobs on public.jobs
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

drop policy if exists managers_manage_screening_results on public.screening_results;
create policy managers_manage_screening_results on public.screening_results
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

drop policy if exists managers_manage_extraction_logs on public.extraction_logs;
create policy managers_manage_extraction_logs on public.extraction_logs
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

drop policy if exists managers_manage_candidate_notes on public.candidate_notes;
create policy managers_manage_candidate_notes on public.candidate_notes
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

drop policy if exists recruiters_read_candidate_notes on public.candidate_notes;
create policy recruiters_read_candidate_notes on public.candidate_notes
  for select to authenticated
  using (public.current_staff_role() = 'recruiter');

-- Recruiters can insert candidates at the new intake stage and move candidates
-- along the pipeline. Managers and masters already have full access.
drop policy if exists recruiters_create_candidates on public.candidates;
create policy recruiters_create_candidates on public.candidates
  for insert to authenticated
  with check (
    public.current_staff_role() = 'recruiter'
    and stage in ('Yet to be Contacted', 'Pending Review')
    and assigned_client_id is null
  );

drop policy if exists recruiters_update_candidates on public.candidates;
create policy recruiters_update_candidates on public.candidates
  for update to authenticated
  using (public.current_staff_role() = 'recruiter')
  with check (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_create_candidate_notes on public.candidate_notes;
create policy recruiters_create_candidate_notes on public.candidate_notes
  for insert to authenticated
  with check (public.current_staff_role() = 'recruiter');

-- ---------------------------------------------------------------------------
-- 5. Atomic pipeline stage move RPC (any staff role)
-- ---------------------------------------------------------------------------
create or replace function public.move_candidate_stage(
  p_candidate_id bigint,
  p_to_stage text,
  p_comment text default null
)
returns public.candidates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_candidate public.candidates%rowtype;
  v_client public.active_clients%rowtype;
  v_role text;
  v_from text;
  v_allowed text[] := array[
    'Yet to be Contacted', 'Screening', 'Online Interview Scheduled',
    'Online Interview Cleared', 'In-Person Interview', 'Shortlisted For Further Rounds',
    'Offer Stage', 'Rejected', 'Rejected by Client'
  ];
begin
  v_role := public.current_staff_role();
  if v_role is null or v_role not in ('master', 'manager', 'recruiter') then
    raise exception 'You are not authorized to move candidates.' using errcode = '42501';
  end if;

  if p_to_stage is null or not (p_to_stage = any(v_allowed)) then
    raise exception 'Unknown pipeline stage: %', coalesce(p_to_stage, 'null') using errcode = '22023';
  end if;

  select * into v_candidate from public.candidates where id = p_candidate_id for update;
  if not found then
    raise exception 'Candidate % was not found.', p_candidate_id using errcode = 'P0002';
  end if;

  if v_candidate.stage = p_to_stage then
    return v_candidate;
  end if;

  if p_to_stage = 'Offer Stage' then
    if v_candidate.assigned_client_id is null then
      raise exception 'Assign this candidate to an active client before moving to Offer Stage.'
        using errcode = 'P0001';
    end if;
    select * into v_client from public.active_clients
      where id = v_candidate.assigned_client_id for update;
    if not found then
      raise exception 'Assigned client was not found.' using errcode = 'P0002';
    end if;
    if v_client.vacant_positions <= 0 then
      raise exception 'Client "%" has no vacant positions left.', v_client.company_name using errcode = 'P0001';
    end if;
    update public.active_clients
      set vacant_positions = vacant_positions - 1
      where id = v_client.id;
  end if;

  v_from := v_candidate.stage;

  update public.candidates
    set stage = p_to_stage,
        internal_comments = coalesce(nullif(btrim(p_comment), ''), internal_comments)
    where id = v_candidate.id
    returning * into v_candidate;

  insert into public.candidate_stage_history (
    candidate_id, from_stage, to_stage, decision, comment, actor_email, actor_role
  ) values (
    v_candidate.id,
    v_from,
    p_to_stage,
    case when p_to_stage in ('Rejected', 'Rejected by Client') then 'Rejected' else 'Moved' end,
    coalesce(nullif(btrim(p_comment), ''), 'Moved to ' || p_to_stage),
    coalesce(nullif(auth.jwt() ->> 'email', ''), 'system'),
    v_role
  );

  return v_candidate;
end;
$$;

revoke all on function public.move_candidate_stage(bigint, text, text) from public;
grant execute on function public.move_candidate_stage(bigint, text, text) to authenticated, service_role;
