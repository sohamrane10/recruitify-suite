-- Recruitify suite: row level security
-- The service role bypasses RLS and must only be used from backend code.

-- ---------------------------------------------------------------------------
-- Role resolution helper. SECURITY DEFINER prevents recursive RLS checks when
-- policies call this function.
-- ---------------------------------------------------------------------------
create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (
      select 1 from public.authorized_masters
       where auth_user_id = auth.uid() and active = true
    ) then 'master'
    when exists (
      select 1 from public.authorized_managers
       where auth_user_id = auth.uid() and active = true
    ) then 'manager'
    when exists (
      select 1 from public.authorized_recruiters
       where auth_user_id = auth.uid() and active = true
    ) then 'recruiter'
    else null
  end;
$$;

revoke all on function public.current_staff_role() from public;
grant execute on function public.current_staff_role() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS on every application table
-- ---------------------------------------------------------------------------
alter table public.jobs enable row level security;
alter table public.screening_results enable row level security;
alter table public.extraction_logs enable row level security;
alter table public.candidate_notes enable row level security;
alter table public.active_clients enable row level security;
alter table public.pending_clients enable row level security;
alter table public.candidates enable row level security;
alter table public.candidate_stage_history enable row level security;
alter table public.authorized_masters enable row level security;
alter table public.authorized_managers enable row level security;
alter table public.authorized_recruiters enable row level security;

-- Table privileges are gated by RLS. Anonymous users get no table access.
revoke all on public.jobs, public.screening_results, public.extraction_logs, public.candidate_notes,
  public.active_clients, public.pending_clients, public.candidates, public.candidate_stage_history,
  public.authorized_masters, public.authorized_managers, public.authorized_recruiters
  from anon;

grant select, insert, update, delete on public.jobs, public.screening_results, public.extraction_logs,
  public.candidate_notes, public.active_clients, public.pending_clients, public.candidates,
  public.candidate_stage_history, public.authorized_masters, public.authorized_managers,
  public.authorized_recruiters
  to authenticated;

grant usage, select on sequence public.active_clients_id_seq to authenticated;
grant usage, select on sequence public.pending_clients_id_seq to authenticated;
grant usage, select on sequence public.candidates_id_seq to authenticated;
grant usage, select on sequence public.candidate_stage_history_id_seq to authenticated;

-- The backend service-role client needs full table access; RLS is bypassed for service_role.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Master: full CRUD on every table, including staff authorization tables
-- ---------------------------------------------------------------------------
drop policy if exists masters_manage_jobs on public.jobs;
create policy masters_manage_jobs on public.jobs
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_screening_results on public.screening_results;
create policy masters_manage_screening_results on public.screening_results
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_extraction_logs on public.extraction_logs;
create policy masters_manage_extraction_logs on public.extraction_logs
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_candidate_notes on public.candidate_notes;
create policy masters_manage_candidate_notes on public.candidate_notes
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_active_clients on public.active_clients;
create policy masters_manage_active_clients on public.active_clients
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_pending_clients on public.pending_clients;
create policy masters_manage_pending_clients on public.pending_clients
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_candidates on public.candidates;
create policy masters_manage_candidates on public.candidates
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_stage_history on public.candidate_stage_history;
create policy masters_manage_stage_history on public.candidate_stage_history
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_authorized_masters on public.authorized_masters;
create policy masters_manage_authorized_masters on public.authorized_masters
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_authorized_managers on public.authorized_managers;
create policy masters_manage_authorized_managers on public.authorized_managers
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

drop policy if exists masters_manage_authorized_recruiters on public.authorized_recruiters;
create policy masters_manage_authorized_recruiters on public.authorized_recruiters
  for all to authenticated
  using (public.current_staff_role() = 'master')
  with check (public.current_staff_role() = 'master');

-- ---------------------------------------------------------------------------
-- Manager: read/write candidates, stage history, active and pending clients.
-- Managers cannot read or manage authorized_* tables.
-- ---------------------------------------------------------------------------
drop policy if exists managers_manage_candidates on public.candidates;
create policy managers_manage_candidates on public.candidates
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

drop policy if exists managers_manage_stage_history on public.candidate_stage_history;
create policy managers_manage_stage_history on public.candidate_stage_history
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

drop policy if exists managers_manage_active_clients on public.active_clients;
create policy managers_manage_active_clients on public.active_clients
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

drop policy if exists managers_manage_pending_clients on public.pending_clients;
create policy managers_manage_pending_clients on public.pending_clients
  for all to authenticated
  using (public.current_staff_role() = 'manager')
  with check (public.current_staff_role() = 'manager');

-- ---------------------------------------------------------------------------
-- Recruiter: create/read candidates, move Pending Review -> Sourced with a
-- client, read active clients for the sourcing dropdown, and view/upload jobs
-- and screening results. Recruiters cannot delete clients, approve shortlists,
-- or read any authorized_* table.
-- ---------------------------------------------------------------------------
drop policy if exists recruiters_read_candidates on public.candidates;
create policy recruiters_read_candidates on public.candidates
  for select to authenticated
  using (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_create_candidates on public.candidates;
create policy recruiters_create_candidates on public.candidates
  for insert to authenticated
  with check (
    public.current_staff_role() = 'recruiter'
    and stage = 'Pending Review'
    and assigned_client_id is null
  );

drop policy if exists recruiters_source_candidates on public.candidates;
create policy recruiters_source_candidates on public.candidates
  for update to authenticated
  using (public.current_staff_role() = 'recruiter' and stage = 'Pending Review')
  with check (
    public.current_staff_role() = 'recruiter'
    and stage = 'Sourced'
    and assigned_client_id is not null
  );

drop policy if exists recruiters_read_stage_history on public.candidate_stage_history;
create policy recruiters_read_stage_history on public.candidate_stage_history
  for select to authenticated
  using (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_log_stage_history on public.candidate_stage_history;
create policy recruiters_log_stage_history on public.candidate_stage_history
  for insert to authenticated
  with check (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_read_active_clients on public.active_clients;
create policy recruiters_read_active_clients on public.active_clients
  for select to authenticated
  using (public.current_staff_role() = 'recruiter');

-- Recruiters see pending clients and feedback reports read-only. There is no
-- insert, update or delete policy for recruiters on this table, so feedback
-- auto-save and promotion remain manager/master only.
drop policy if exists recruiters_read_pending_clients on public.pending_clients;
create policy recruiters_read_pending_clients on public.pending_clients
  for select to authenticated
  using (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_read_jobs on public.jobs;
create policy recruiters_read_jobs on public.jobs
  for select to authenticated
  using (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_create_jobs on public.jobs;
create policy recruiters_create_jobs on public.jobs
  for insert to authenticated
  with check (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_read_screening_results on public.screening_results;
create policy recruiters_read_screening_results on public.screening_results
  for select to authenticated
  using (public.current_staff_role() = 'recruiter');

drop policy if exists recruiters_create_screening_results on public.screening_results;
create policy recruiters_create_screening_results on public.screening_results
  for insert to authenticated
  with check (public.current_staff_role() = 'recruiter');
