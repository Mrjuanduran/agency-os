-- =====================================================================
-- AGENCY OS · Migración 001 (esquema completo)
-- Stack: Supabase (Postgres + Auth + Storage) · Resend · Claude
-- Las escrituras sensibles (captura de leads, consent_logs, purga de W-9,
-- cambios de estado de candidatos) se hacen desde el servidor con la
-- service role key. Los usuarios autenticados tienen permisos mínimos.
-- =====================================================================

-- 1. PERFILES Y ROLES ---------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'candidate'
    check (role in ('ceo','agent','onboarding_specialist','candidate')),
  full_name text not null,
  email text not null unique,
  phone text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, full_name, email)
  values (new.id, 'candidate',
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)),
          new.email)
  on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.get_my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- 2. CONFIGURACIÓN GLOBAL (fila única) ---------------------------------
create table public.agency_settings (
  id int primary key default 1 check (id = 1),
  llc_name text not null default 'Tu Agencia LLC',
  business_address text not null default 'Dirección comercial pendiente',
  fmo_name text,
  fmo_contracting_email text,
  contract_version text not null default 'ICA-2026.11',
  ceo_email text,
  ceo_comp_level numeric(5,2) not null default 90.00,
  default_agent_comp_level numeric(5,2) not null default 75.00,
  pre_licensing_url text,
  qa_zoom_url text,
  eo_partner_url text,
  ce_partner_url text,
  cal_client_event_slug text,
  cal_recruit_event_slug text,
  commission_tiers jsonb not null default '[
    {"level": 75, "requirement": "Inicio con licencia activa + E&O"},
    {"level": 80, "requirement": "$15,000 prima anualizada acumulada"},
    {"level": 85, "requirement": "$40,000 prima anualizada + 85% persistencia"}
  ]'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.agency_settings (id) values (1) on conflict (id) do nothing;

-- 3. AGENTES ------------------------------------------------------------
create table public.agents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete cascade,
  npn text,
  license_state text,
  license_expiration date,
  comp_level numeric(5,2) not null default 75.00,
  status text not null default 'active' check (status in ('active','paused','inactive')),
  round_robin_active boolean not null default true,
  last_lead_assigned_at timestamptz not null default '1970-01-01 00:00:00+00',
  leads_assigned_today int not null default 0,
  leads_assigned_total int not null default 0,
  persistence_rate numeric(5,2) not null default 100.00,
  created_at timestamptz not null default now()
);
create index agents_rr_idx on public.agents (last_lead_assigned_at)
  where status = 'active' and round_robin_active;

create or replace function public.my_agent_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.agents where profile_id = auth.uid();
$$;

-- 4. CANDIDATOS Y DOCUMENTOS -------------------------------------------
create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete cascade,
  track text not null check (track in ('licensed','unlicensed')),
  status text not null default 'in_progress'
    check (status in ('in_progress','ready_for_review','sent_to_fmo','appointment_active')),
  npn text,
  license_state text,
  license_expiration date,
  step_progress jsonb not null default '{
    "course_started": false, "simulator_score": 0, "state_exam_passed": false,
    "fingerprints_done": false, "license_uploaded": false, "eo_uploaded": false,
    "w9_uploaded": false, "agreement_signed": false
  }'::jsonb,
  docs_verified jsonb not null default '{"license": false, "coi": false, "w9": false}'::jsonb,
  agreement_version text,
  agreement_signed_name text,
  agreement_signed_at timestamptz,
  agreement_signed_ip inet,
  fmo_dispatched_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.candidate_documents (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  doc_type text not null check (doc_type in ('license','coi','w9','signed_agreement')),
  storage_path text,
  file_name text not null,
  verified boolean not null default false,
  verified_by uuid references public.profiles(id),
  purge_after timestamptz,
  purged_at timestamptz,
  uploaded_at timestamptz not null default now()
);

-- 5. FUNNELS Y LEADS ----------------------------------------------------
create table public.funnels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  lead_type text not null check (lead_type in ('client','recruitment')),
  headline text,
  cta text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.funnels (name, slug, lead_type, headline, cta) values
  ('IUL + Living Benefits', 'iul-consulta', 'client',
   '¿Y si tu seguro de vida también te protegiera en vida?', 'Solicitar consulta gratuita')
on conflict (slug) do nothing;

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  funnel_id uuid references public.funnels(id) on delete set null,
  lead_type text not null check (lead_type in ('client','recruitment')),
  full_name text not null,
  email text not null,
  phone text,
  state text,
  age int,
  monthly_budget numeric(10,2),
  is_licensed boolean not null default false,
  stage text not null default 'Nuevo' check (stage in
    ('Nuevo','Calificado por IA','Cita Agendada','No Show','Aplicación Enviada','Póliza Emitida')),
  assigned_agent_id uuid references public.agents(id) on delete set null,
  qualification_data jsonb not null default '{}'::jsonb,
  annualized_premium numeric(10,2) not null default 0,
  acquisition_cost numeric(8,2) not null default 0,
  email_consent boolean not null default false,
  tcpa_consent boolean not null default false,       -- consentimiento de llamadas
  unsubscribed boolean not null default false,
  unsubscribed_at timestamptz,
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  scheduled_at timestamptz,
  zoom_link text,
  cal_booking_uid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_agent_idx on public.leads (assigned_agent_id);
create index leads_email_idx on public.leads (lower(email));

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

-- 6. MENSAJES Y PÓLIZAS -------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  channel text not null default 'email' check (channel in ('email','whatsapp','note')),
  sender_type text not null check (sender_type in ('ai','lead','agent','system')),
  subject text,
  body text not null,
  resend_message_id text,
  created_at timestamptz not null default now()
);
create index messages_lead_idx on public.messages (lead_id, created_at);

create table public.policies (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  agent_id uuid not null references public.agents(id) on delete restrict,
  client_name text not null,
  carrier text not null default 'LSW / National Life Group',
  product text not null default 'IUL + Living Benefits',
  annualized_premium numeric(10,2) not null,
  agent_comp_level numeric(5,2) not null,
  ceo_comp_level numeric(5,2) not null,
  status text not null default 'underwriting'
    check (status in ('underwriting','issued','at_risk','lapsed')),
  issued_at date,
  created_at timestamptz not null default now()
);

-- 7. CONSENT LOGS INMUTABLES -------------------------------------------
create table public.consent_logs (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete restrict,
  email text not null,
  phone text,
  ip_address inet,
  user_agent text,
  exact_consent_text_shown text not null,
  consent_version text not null,
  email_consent_checked boolean not null,
  phone_consent_checked boolean not null,
  consented_at timestamptz not null default (now() at time zone 'utc')
);
create index consent_logs_lead_idx on public.consent_logs (lead_id);

create or replace function public.consent_logs_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'consent_logs es de solo inserción: no se permite editar, borrar ni truncar';
end $$;
create trigger consent_logs_no_update_delete before update or delete on public.consent_logs
  for each row execute function public.consent_logs_immutable();
create trigger consent_logs_no_truncate before truncate on public.consent_logs
  for each statement execute function public.consent_logs_immutable();
revoke update, delete, truncate on public.consent_logs from anon, authenticated;

-- 8. FUNCIONES DE SERVIDOR (solo service_role) -------------------------
-- Round-Robin atómico: agente activo, con rotación habilitada y licencia vigente,
-- el que lleva más tiempo sin recibir lead. SKIP LOCKED evita carreras.
create or replace function public.assign_next_agent() returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.agents
   where status = 'active' and round_robin_active
     and license_expiration is not null and license_expiration >= current_date
   order by last_lead_assigned_at asc, created_at asc
   limit 1 for update skip locked;
  if v_id is not null then
    update public.agents set last_lead_assigned_at = now(),
           leads_assigned_today = leads_assigned_today + 1,
           leads_assigned_total = leads_assigned_total + 1
     where id = v_id;
  end if;
  return v_id;
end $$;

-- Lead + consent_log + asignación en UNA transacción: no puede existir un lead sin su prueba de consentimiento.
create or replace function public.capture_lead(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_agent uuid; v_lead public.leads%rowtype;
begin
  if p->>'lead_type' = 'client' then v_agent := public.assign_next_agent(); end if;
  insert into public.leads (funnel_id, lead_type, full_name, email, phone, state, age,
      monthly_budget, is_licensed, assigned_agent_id, email_consent, tcpa_consent)
  values (nullif(p->>'funnel_id','')::uuid, p->>'lead_type', p->>'full_name', lower(p->>'email'),
      nullif(p->>'phone',''), nullif(p->>'state',''), nullif(p->>'age','')::int,
      nullif(p->>'monthly_budget','')::numeric, coalesce((p->>'is_licensed')::boolean,false),
      v_agent, (p->>'email_consent_checked')::boolean, (p->>'phone_consent_checked')::boolean)
  returning * into v_lead;
  insert into public.consent_logs (lead_id, email, phone, ip_address, user_agent,
      exact_consent_text_shown, consent_version, email_consent_checked, phone_consent_checked)
  values (v_lead.id, v_lead.email, v_lead.phone, nullif(p->>'ip_address','')::inet,
      p->>'user_agent', p->>'exact_consent_text_shown', p->>'consent_version',
      v_lead.email_consent, v_lead.tcpa_consent);
  return jsonb_build_object('lead_id', v_lead.id, 'unsubscribe_token', v_lead.unsubscribe_token,
                            'assigned_agent_id', v_agent);
end $$;

revoke execute on function public.assign_next_agent() from public, anon, authenticated;
revoke execute on function public.capture_lead(jsonb) from public, anon, authenticated;
grant execute on function public.assign_next_agent() to service_role;
grant execute on function public.capture_lead(jsonb) to service_role;

-- 9. ROW LEVEL SECURITY -------------------------------------------------
alter table public.profiles enable row level security;
alter table public.agency_settings enable row level security;
alter table public.agents enable row level security;
alter table public.candidates enable row level security;
alter table public.candidate_documents enable row level security;
alter table public.funnels enable row level security;
alter table public.leads enable row level security;
alter table public.messages enable row level security;
alter table public.policies enable row level security;
alter table public.consent_logs enable row level security;

-- profiles
create policy profiles_ceo_all on public.profiles for all to authenticated
  using (public.get_my_role() = 'ceo') with check (public.get_my_role() = 'ceo');
create policy profiles_self_select on public.profiles for select to authenticated using (id = auth.uid());
-- agency_settings
create policy settings_ceo_all on public.agency_settings for all to authenticated
  using (public.get_my_role() = 'ceo') with check (public.get_my_role() = 'ceo');
create policy settings_auth_select on public.agency_settings for select to authenticated using (true);
-- agents
create policy agents_ceo_all on public.agents for all to authenticated
  using (public.get_my_role() = 'ceo') with check (public.get_my_role() = 'ceo');
create policy agents_onboarding_select on public.agents for select to authenticated
  using (public.get_my_role() = 'onboarding_specialist');
create policy agents_self_select on public.agents for select to authenticated using (profile_id = auth.uid());
-- candidates
create policy candidates_staff_all on public.candidates for all to authenticated
  using (public.get_my_role() in ('ceo','onboarding_specialist'))
  with check (public.get_my_role() in ('ceo','onboarding_specialist'));
create policy candidates_self_select on public.candidates for select to authenticated using (profile_id = auth.uid());
create policy candidates_self_update on public.candidates for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
-- candidate_documents
create policy cdocs_staff_all on public.candidate_documents for all to authenticated
  using (public.get_my_role() in ('ceo','onboarding_specialist'))
  with check (public.get_my_role() in ('ceo','onboarding_specialist'));
create policy cdocs_self_select on public.candidate_documents for select to authenticated
  using (candidate_id in (select id from public.candidates where profile_id = auth.uid()));
create policy cdocs_self_insert on public.candidate_documents for insert to authenticated
  with check (candidate_id in (select id from public.candidates where profile_id = auth.uid()) and verified = false);
-- funnels
create policy funnels_ceo_all on public.funnels for all to authenticated
  using (public.get_my_role() = 'ceo') with check (public.get_my_role() = 'ceo');
create policy funnels_public_select on public.funnels for select to anon, authenticated using (active);
-- leads
create policy leads_ceo_all on public.leads for all to authenticated
  using (public.get_my_role() = 'ceo') with check (public.get_my_role() = 'ceo');
create policy leads_agent_select on public.leads for select to authenticated
  using (assigned_agent_id = public.my_agent_id());
create policy leads_agent_update on public.leads for update to authenticated
  using (assigned_agent_id = public.my_agent_id()) with check (assigned_agent_id = public.my_agent_id());
-- messages
create policy messages_ceo_all on public.messages for all to authenticated
  using (public.get_my_role() = 'ceo') with check (public.get_my_role() = 'ceo');
create policy messages_agent_select on public.messages for select to authenticated
  using (lead_id in (select id from public.leads where assigned_agent_id = public.my_agent_id()));
create policy messages_agent_insert on public.messages for insert to authenticated
  with check (sender_type = 'agent' and lead_id in
    (select id from public.leads where assigned_agent_id = public.my_agent_id()));
-- policies
create policy policies_ceo_all on public.policies for all to authenticated
  using (public.get_my_role() = 'ceo') with check (public.get_my_role() = 'ceo');
create policy policies_agent_select on public.policies for select to authenticated
  using (agent_id = public.my_agent_id());
-- consent_logs: solo lectura para el CEO; los INSERT los hace el servidor (service role)
create policy consent_ceo_select on public.consent_logs for select to authenticated
  using (public.get_my_role() = 'ceo');

-- Permisos por columna: RLS no limita columnas, los GRANT sí.
-- Cambios sensibles (reasignar leads, estado de candidatos, verificación) pasan por rutas de servidor.
revoke update on public.leads from authenticated;
grant update (stage, qualification_data, annualized_premium, scheduled_at, zoom_link, cal_booking_uid)
  on public.leads to authenticated;
revoke update on public.candidates from authenticated;
grant update (step_progress, npn, license_state, license_expiration) on public.candidates to authenticated;

-- 10. STORAGE PRIVADO ---------------------------------------------------
insert into storage.buckets (id, name, public) values ('onboarding-docs','onboarding-docs', false)
  on conflict (id) do nothing;
create policy onboarding_docs_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'onboarding-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy onboarding_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'onboarding-docs' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.get_my_role() in ('ceo','onboarding_specialist')));
-- La purga del W-9 se hace con la service role desde /api/onboarding/dispatch-fmo.
