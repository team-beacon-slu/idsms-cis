-- Adviser notes (Dec 2026): a company's contact person, seen by staff only, and the
-- company's supervisors listed per department, so an intern picks their supervisor
-- instead of typing the name (no more 10 spellings of one person). A change of
-- supervisor still lands in placement_supervisors (032) as a dated copy, now with the
-- department. After 001-034. Additive; safe to re-run.
alter table public.companies add column if not exists contact_name text;
alter table public.companies add column if not exists contact_position text;
alter table public.companies add column if not exists contact_details text;

create table if not exists public.company_supervisors (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id),
  department  text not null,
  name        text not null,
  position    text,
  contact     text not null,
  created_by  uuid references public.users(id),
  created_at  timestamptz(3) not null default current_timestamp
);
create index if not exists company_supervisors_company_id_idx
  on public.company_supervisors (company_id);
create index if not exists company_supervisors_created_by_idx
  on public.company_supervisors (created_by);
alter table public.company_supervisors enable row level security;

alter table public.placement_supervisors add column if not exists department text;
