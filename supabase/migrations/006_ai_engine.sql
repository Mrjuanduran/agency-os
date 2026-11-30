-- 006 · Motor de IA (horario de oficina): configuración, bandeja de aprobación, briefings y bitácora de ejecuciones
alter table public.agency_settings
  add column if not exists ai_enabled boolean not null default false,
  add column if not exists ai_mode text not null default 'supervised' check (ai_mode in ('supervised','auto')),
  add column if not exists office_start int not null default 9 check (office_start between 0 and 23),
  add column if not exists office_end int not null default 18 check (office_end between 1 and 24),
  add column if not exists office_days text not null default '1,2,3,4,5',
  add column if not exists daily_email_limit int not null default 60,
  add column if not exists last_tick_at timestamptz,
  add column if not exists last_briefing_on date;

alter table public.leads
  add column if not exists followup_step int not null default 0,
  add column if not exists last_followup_at timestamptz,
  add column if not exists alerted_at timestamptz,
  add column if not exists escalated_at timestamptz;

alter table public.candidates
  add column if not exists nudge_count int not null default 0,
  add column if not exists last_nudge_at timestamptz;

create table if not exists public.ai_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'followup',
  lead_id uuid references public.leads(id) on delete cascade,
  to_email text not null,
  subject text not null,
  body text not null,
  status text not null default 'pending' check (status in ('pending','sent','rejected','failed')),
  meta jsonb not null default '{}'::jsonb,
  decided_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  resend_id text
);
create index if not exists ai_outbox_status_idx on public.ai_outbox (status, created_at);
create index if not exists ai_outbox_lead_idx on public.ai_outbox (lead_id);

create table if not exists public.briefings (
  id uuid primary key default gen_random_uuid(),
  on_date date not null,
  audience text not null check (audience in ('ceo','agent')),
  profile_id uuid references public.profiles(id) on delete cascade,
  subject text not null,
  body text not null,
  facts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists briefings_unique_idx
  on public.briefings (on_date, audience, coalesce(profile_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  summary jsonb not null default '{}'::jsonb
);

alter table public.ai_outbox enable row level security;
alter table public.briefings enable row level security;
alter table public.ai_runs enable row level security;
drop policy if exists ai_outbox_ceo on public.ai_outbox;
create policy ai_outbox_ceo on public.ai_outbox for select to authenticated using (public.get_my_role() = 'ceo');
drop policy if exists briefings_ceo on public.briefings;
create policy briefings_ceo on public.briefings for select to authenticated using (public.get_my_role() = 'ceo');
drop policy if exists briefings_self on public.briefings;
create policy briefings_self on public.briefings for select to authenticated using (profile_id = auth.uid());
drop policy if exists ai_runs_ceo on public.ai_runs;
create policy ai_runs_ceo on public.ai_runs for select to authenticated using (public.get_my_role() = 'ceo');

grant select on public.ai_outbox, public.briefings, public.ai_runs to authenticated;
grant all on public.ai_outbox, public.briefings, public.ai_runs to service_role;
