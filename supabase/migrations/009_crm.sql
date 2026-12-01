-- 009 · Tareas con recordatorio y etapa "Calificado por IA" automática. Ejecutar ANTES de desplegar el código.
begin;

create table if not exists public.lead_tasks (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  assigned_to uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  due_at timestamptz not null,
  source text not null default 'manual' check (source in ('manual','cal')),
  done_at timestamptz,
  reminded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists lead_tasks_open_idx on public.lead_tasks (assigned_to, due_at) where done_at is null;
create index if not exists lead_tasks_lead_idx on public.lead_tasks (lead_id);
alter table public.lead_tasks enable row level security;
drop policy if exists lead_tasks_select on public.lead_tasks;
create policy lead_tasks_select on public.lead_tasks for select to authenticated using (
  public.get_my_role() = 'ceo'
  or assigned_to = auth.uid()
  or lead_id in (select id from public.leads where assigned_agent_id = public.my_agent_id()));
revoke all on public.lead_tasks from anon, authenticated;
grant select on public.lead_tasks to authenticated;
grant all on public.lead_tasks to service_role;

create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_cal_uid_idx on public.leads (cal_booking_uid);

-- Un lead "Nuevo" con calificación Premium o Estándar pasa solo a "Calificado por IA" (según las reglas de puntaje)
create or replace function public.qualify_lead() returns trigger language plpgsql as $$
begin
  if new.stage = 'Nuevo' and new.score_label in ('premium','standard') then new.stage := 'Calificado por IA'; end if;
  return new;
end $$;
drop trigger if exists leads_qualify on public.leads;
create trigger leads_qualify before insert or update of score_label on public.leads
  for each row execute function public.qualify_lead();

-- Leads que ya existían
update public.leads set stage = 'Calificado por IA' where stage = 'Nuevo' and score_label in ('premium','standard');

commit;

select 'Tareas creadas' as control, to_regclass('public.lead_tasks') is not null as ok
union all select 'Etapa automática activa', exists (select 1 from pg_trigger where tgname = 'leads_qualify')
union all select 'Nadie con sesión escribe tareas', not exists (select 1 from information_schema.role_table_grants where table_name = 'lead_tasks' and grantee in ('anon','authenticated') and privilege_type <> 'SELECT');
