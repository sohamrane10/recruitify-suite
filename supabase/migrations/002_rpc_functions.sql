-- Recruitify suite: atomic transactional RPC functions
-- Both functions run in a single transaction and lock the rows they mutate.

create or replace function public.advance_to_offer_stage(
  p_candidate_id bigint,
  p_comment text,
  p_actor_email text,
  p_actor_role text
)
returns public.candidates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_candidate public.candidates%rowtype;
  v_client public.active_clients%rowtype;
  v_from_stage text;
  v_role text;
begin
  -- SECURITY DEFINER bypasses RLS, so enforce the staff role here as well as in
  -- the dashboard UI. Recruiters cannot move candidates to Offer Stage.
  v_role := public.current_staff_role();
  if v_role is null or v_role not in ('master', 'manager') then
    raise exception 'Only managers and masters can move a candidate to Offer Stage.'
      using errcode = '42501';
  end if;

  -- Lock the candidate row for the whole transaction.
  select *
    into v_candidate
    from public.candidates
   where id = p_candidate_id
   for update;

  if not found then
    raise exception 'Candidate % was not found.', p_candidate_id
      using errcode = 'P0002';
  end if;

  if v_candidate.stage <> 'Client Shortlist 1' then
    raise exception 'Candidate must be in Client Shortlist 1 before moving to Offer Stage (current stage: %).', v_candidate.stage
      using errcode = 'P0001';
  end if;

  if v_candidate.assigned_client_id is null then
    raise exception 'Candidate % has no assigned client.', p_candidate_id
      using errcode = 'P0001';
  end if;

  -- Lock the assigned client before reading or changing its vacancy count.
  select *
    into v_client
    from public.active_clients
   where id = v_candidate.assigned_client_id
   for update;

  if not found then
    raise exception 'Assigned client % was not found.', v_candidate.assigned_client_id
      using errcode = 'P0002';
  end if;

  if v_client.vacant_positions <= 0 then
    raise exception 'Client "%" has no vacant positions left. Cannot move candidate to Offer Stage.', v_client.company_name
      using errcode = 'P0001';
  end if;

  v_from_stage := v_candidate.stage;

  update public.active_clients
     set vacant_positions = vacant_positions - 1
   where id = v_client.id;

  update public.candidates
     set stage = 'Offer Stage'
   where id = v_candidate.id
   returning * into v_candidate;

  insert into public.candidate_stage_history (
    candidate_id,
    from_stage,
    to_stage,
    decision,
    comment,
    actor_email,
    actor_role
  ) values (
    v_candidate.id,
    v_from_stage,
    'Offer Stage',
    'Approved',
    coalesce(nullif(btrim(p_comment), ''), 'Moved to Offer Stage'),
    coalesce(nullif(auth.jwt() ->> 'email', ''), nullif(btrim(p_actor_email), '')),
    v_role
  );

  return v_candidate;
end;
$$;

create or replace function public.promote_pending_client(p_pending_id bigint)
returns public.active_clients
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pending public.pending_clients%rowtype;
  v_active public.active_clients%rowtype;
  v_role text;
begin
  -- Only managers and masters may promote a pending client. RLS alone cannot
  -- enforce this because the function runs as its owner.
  v_role := public.current_staff_role();
  if v_role is null or v_role not in ('master', 'manager') then
    raise exception 'Only managers and masters can promote a pending client.'
      using errcode = '42501';
  end if;

  select *
    into v_pending
    from public.pending_clients
   where id = p_pending_id
   for update;

  if not found then
    raise exception 'Pending client % was not found.', p_pending_id
      using errcode = 'P0002';
  end if;

  insert into public.active_clients (
    company_name,
    location,
    contact_number,
    email,
    requirement,
    vacant_positions,
    status
  ) values (
    v_pending.company_name,
    v_pending.location,
    v_pending.contact_number,
    v_pending.email,
    v_pending.requirement,
    v_pending.vacant_positions,
    'Active'
  )
  returning * into v_active;

  delete from public.pending_clients
   where id = p_pending_id;

  return v_active;
end;
$$;

revoke all on function public.advance_to_offer_stage(bigint, text, text, text) from public;
revoke all on function public.promote_pending_client(bigint) from public;

grant execute on function public.advance_to_offer_stage(bigint, text, text, text) to authenticated, service_role;
grant execute on function public.promote_pending_client(bigint) to authenticated, service_role;
