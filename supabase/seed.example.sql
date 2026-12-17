-- Recruitify suite: optional local/demo seed data
-- Do not run this file against production.
--
-- Staff accounts are intentionally NOT seeded with passwords.
-- 1. In Supabase Dashboard > Authentication > Users, create each staff user.
-- 2. Copy the auth user UUID and insert an authorization row, for example:
--
--   insert into public.authorized_masters (auth_user_id, email, full_name)
--   values ('00000000-0000-0000-0000-000000000000', 'master@example.com', 'Master Admin')
--   on conflict (email) do nothing;
--
--   insert into public.authorized_managers (auth_user_id, email, full_name)
--   values ('00000000-0000-0000-0000-000000000001', 'manager@example.com', 'Talent Manager')
--   on conflict (email) do nothing;
--
--   insert into public.authorized_recruiters (auth_user_id, email, full_name)
--   values ('00000000-0000-0000-0000-000000000002', 'recruiter@example.com', 'Talent Recruiter')
--   on conflict (email) do nothing;
--
-- Password hashes are never seeded as plaintext. Supabase Auth owns credentials.

insert into public.active_clients (company_name, location, contact_number, email, requirement, vacant_positions, status)
select 'Northstar Analytics', 'Bengaluru, India', '+91 80 5550 0101', 'talent@northstar.example',
       'Two senior backend engineers with Python, PostgreSQL and cloud experience.', 3, 'Active'
where not exists (
  select 1 from public.active_clients where company_name = 'Northstar Analytics'
);

insert into public.pending_clients (company_name, location, contact_number, email, requirement, vacant_positions, status, feedback_report)
select 'Lumen Health Labs', 'Pune, India', '+91 20 5550 0144', 'people@lumenhealth.example',
       'Hiring a product-minded engineering manager for a clinical data platform.', 1, 'Pending',
       'Discovery call completed. Waiting for signed terms before activation.'
where not exists (
  select 1 from public.pending_clients where company_name = 'Lumen Health Labs'
);

insert into public.candidates (
  full_name, applied_designation, age, total_experience, relevant_experience,
  current_organization, reason_for_leaving, previous_employment, qualifications,
  reporting_to, direct_reportees, current_salary_ctc, expected_salary_ctc,
  notice_period, relocation_allowed, assigned_client_id, assigned_client_name,
  stage, internal_comments
)
select 'Aarav Mehta', 'Senior Backend Engineer', 31, 8.5, 7.0,
       'Helix Systems', 'Looking for larger platform ownership.', 'DataForge Labs',
       'B.Tech Computer Science', 'Engineering Manager', 0,
       'INR 28 LPA', 'INR 36 LPA', '60 days', true,
       ac.id, ac.company_name, 'Pending Review', null
from public.active_clients ac
where ac.company_name = 'Northstar Analytics'
  and not exists (
    select 1 from public.candidates c where c.full_name = 'Aarav Mehta'
  )
limit 1;

insert into public.candidate_stage_history (candidate_id, from_stage, to_stage, decision, comment, actor_email, actor_role)
select c.id, null, 'Pending Review', 'Created', 'Seeded demo candidate.', 'system@example.com', 'master'
from public.candidates c
where c.full_name = 'Aarav Mehta'
  and not exists (
    select 1 from public.candidate_stage_history h where h.candidate_id = c.id
  )
limit 1;
