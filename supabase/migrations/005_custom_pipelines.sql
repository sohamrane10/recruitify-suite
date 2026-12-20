-- Recruitify unified app: custom organisation pipelines and free-text candidate context.
-- Idempotent migration. Run after 001, 002, 003 and 004.

-- ---------------------------------------------------------------------------
-- 1. Custom pipeline templates (one or more per organisation)
-- ---------------------------------------------------------------------------
create table if not exists public.pipeline_templates (
  id uuid primary key default gen_random_uuid(),
  org_name text not null,
  name text not null default 'Hiring pipeline',
  description text,
  stages jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pipeline_templates_stages_check check (
    jsonb_typeof(stages) = 'array' and jsonb_array_length(stages) >= 2
  )
);
create index if not exists pipeline_templates_created_at_idx on public.pipeline_templates (created_at desc);

drop trigger if exists pipeline_templates_set_updated_at on public.pipeline_templates;
create trigger pipeline_templates_set_updated_at before update on public.pipeline_templates
  for each row execute function public.set_updated_at();

alter table public.pipeline_templates enable row level security;
revoke all on public.pipeline_templates from anon;
grant select, insert, update, delete on public.pipeline_templates to authenticated;
grant all on public.pipeline_templates to service_role;

drop policy if exists staff_manage_pipeline_templates on public.pipeline_templates;
create policy staff_manage_pipeline_templates on public.pipeline_templates
  for all to authenticated
  using (public.current_staff_role() is not null)
  with check (public.current_staff_role() is not null);

-- ---------------------------------------------------------------------------
-- 2. Assign candidates to a custom pipeline (null = default pipeline)
-- ---------------------------------------------------------------------------
alter table public.candidates
  add column if not exists pipeline_id uuid references public.pipeline_templates(id) on delete set null;
create index if not exists candidates_pipeline_id_idx on public.candidates (pipeline_id);

-- Custom pipelines can use any stage name, so the fixed stage check constraint
-- is replaced by validation inside move_candidate_stage().
alter table public.candidates drop constraint if exists candidates_stage_check;

-- ---------------------------------------------------------------------------
-- 3. Stage move RPC that understands custom pipelines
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
  v_stages jsonb;
begin
  v_role := public.current_staff_role();
  if v_role is null or v_role not in ('master', 'manager', 'recruiter') then
    raise exception 'You are not authorized to move candidates.' using errcode = '42501';
  end if;

  select * into v_candidate from public.candidates where id = p_candidate_id for update;
  if not found then
    raise exception 'Candidate % was not found.', p_candidate_id using errcode = 'P0002';
  end if;

  if v_candidate.pipeline_id is not null then
    select stages into v_stages from public.pipeline_templates where id = v_candidate.pipeline_id;
    if v_stages is not null and jsonb_typeof(v_stages) = 'array' and jsonb_array_length(v_stages) > 0 then
      select array_agg(coalesce(item ->> 'name', item #>> '{}'))
        into v_allowed
      from jsonb_array_elements(v_stages) as item;
    end if;
  end if;

  if p_to_stage is null or not (p_to_stage = any(v_allowed)) then
    raise exception 'Unknown pipeline stage: %', coalesce(p_to_stage, 'null') using errcode = '22023';
  end if;

  if v_candidate.stage = p_to_stage then
    return v_candidate;
  end if;

  -- Any stage whose name contains "offer" reserves one client vacancy.
  if lower(p_to_stage) like '%offer%' then
    if v_candidate.assigned_client_id is null then
      raise exception 'Assign this candidate to an active client before moving to an offer stage.'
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
    case when lower(p_to_stage) like '%reject%' then 'Rejected' else 'Moved' end,
    coalesce(nullif(btrim(p_comment), ''), 'Moved to ' || p_to_stage),
    coalesce(nullif(auth.jwt() ->> 'email', ''), 'system'),
    v_role
  );

  return v_candidate;
end;
$$;

revoke all on function public.move_candidate_stage(bigint, text, text) from public;
grant execute on function public.move_candidate_stage(bigint, text, text) to authenticated, service_role;
