-- 005 · Onboarding real: bitácora inmutable, horario de clases y lectura de perfiles para el Onboarding Specialist
alter table public.agency_settings add column if not exists class_schedule text
  default E'Martes 7:00 PM CT · Q&A semanal del examen estatal\nJueves 7:00 PM CT · Clase en vivo: repaso y ética\nSábado 10:00 AM CT · Sala de práctica del simulador';

create table if not exists public.onboarding_events (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  event text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists onboarding_events_candidate_idx on public.onboarding_events (candidate_id, created_at);

create or replace function public.onboarding_events_immutable() returns trigger
language plpgsql as $$ begin raise exception 'onboarding_events es de solo inserción'; end $$;
drop trigger if exists oe_no_update_delete on public.onboarding_events;
create trigger oe_no_update_delete before update or delete on public.onboarding_events
  for each row execute function public.onboarding_events_immutable();

alter table public.onboarding_events enable row level security;
drop policy if exists oe_staff_select on public.onboarding_events;
create policy oe_staff_select on public.onboarding_events for select to authenticated
  using (public.get_my_role() in ('ceo','onboarding_specialist'));
drop policy if exists oe_self_select on public.onboarding_events;
create policy oe_self_select on public.onboarding_events for select to authenticated
  using (candidate_id in (select id from public.candidates where profile_id = auth.uid()));
revoke update, delete, truncate on public.onboarding_events from anon, authenticated;
grant select on public.onboarding_events to authenticated;
grant all on public.onboarding_events to service_role;

-- El Onboarding Specialist necesita ver nombre y correo de candidatos y agentes
drop policy if exists profiles_onboarding_select on public.profiles;
create policy profiles_onboarding_select on public.profiles for select to authenticated
  using (public.get_my_role() = 'onboarding_specialist' and role in ('candidate','agent'));
