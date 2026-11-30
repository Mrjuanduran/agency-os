-- 007 · Scoring de leads, duplicados, reparto Premium, contacto protegido y notificaciones
alter table public.leads
  add column if not exists score int,
  add column if not exists score_label text check (score_label in ('premium','standard','basic')),
  add column if not exists score_breakdown jsonb not null default '[]'::jsonb,
  add column if not exists assigned_at timestamptz,
  add column if not exists dup_of uuid references public.leads(id) on delete set null,
  add column if not exists email_norm text,
  add column if not exists phone_norm text;
create index if not exists leads_email_norm_idx on public.leads (email_norm);
create index if not exists leads_phone_norm_idx on public.leads (phone_norm);
create index if not exists leads_score_idx on public.leads (score desc);
update public.leads set assigned_at = created_at where assigned_agent_id is not null and assigned_at is null;

alter table public.agents add column if not exists premium_eligible boolean not null default false;
alter table public.agency_settings add column if not exists scoring_rules jsonb;

-- Registro inmutable de quién vio un teléfono
create table if not exists public.contact_reveals (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  profile_id uuid not null references public.profiles(id),
  kind text not null default 'phone',
  created_at timestamptz not null default now()
);
create index if not exists contact_reveals_idx on public.contact_reveals (lead_id, profile_id, created_at);
alter table public.contact_reveals enable row level security;
drop policy if exists reveals_self on public.contact_reveals;
create policy reveals_self on public.contact_reveals for select to authenticated
  using (profile_id = auth.uid() or public.get_my_role() = 'ceo');
revoke update, delete, truncate on public.contact_reveals from anon, authenticated;
grant select on public.contact_reveals to authenticated;
grant all on public.contact_reveals to service_role;

-- CONTACTO PROTEGIDO: ningún usuario con sesión puede leer email, teléfono ni token de baja directamente.
-- Solo el servidor (service role) los lee, y solo cuando el rol y las reglas lo permiten.
revoke select on public.leads from authenticated;
grant select (id, funnel_id, lead_type, full_name, state, age, monthly_budget, is_licensed, stage, assigned_agent_id,
  qualification_data, annualized_premium, acquisition_cost, email_consent, tcpa_consent, unsubscribed, unsubscribed_at,
  scheduled_at, zoom_link, cal_booking_uid, created_at, updated_at, followup_step, last_followup_at, alerted_at,
  escalated_at, score, score_label, score_breakdown, assigned_at, dup_of) on public.leads to authenticated;

-- Reparto: los leads Premium van primero a los agentes marcados como premium_eligible (si no hay, rotación normal)
create or replace function public.assign_agent(p_premium boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_premium then
    select id into v_id from public.agents
     where status = 'active' and round_robin_active and premium_eligible
       and license_expiration is not null and license_expiration >= current_date
     order by last_lead_assigned_at asc, created_at asc limit 1 for update skip locked;
  end if;
  if v_id is null then
    select id into v_id from public.agents
     where status = 'active' and round_robin_active
       and license_expiration is not null and license_expiration >= current_date
     order by last_lead_assigned_at asc, created_at asc limit 1 for update skip locked;
  end if;
  if v_id is not null then
    update public.agents set last_lead_assigned_at = now(), leads_assigned_today = leads_assigned_today + 1,
           leads_assigned_total = leads_assigned_total + 1 where id = v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public.assign_agent(boolean) from public, anon, authenticated;
grant execute on function public.assign_agent(boolean) to service_role;

-- capture_lead v3: puntaje, duplicados (conserva el agente original) y reparto Premium
create or replace function public.capture_lead(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_agent uuid; v_lead public.leads%rowtype; v_ts timestamptz;
begin
  if nullif(p->>'dup_agent','') is not null then
    v_agent := (p->>'dup_agent')::uuid;           -- duplicado: mismo agente, sin consumir la rotación
  elsif p->>'lead_type' = 'client' then
    v_agent := public.assign_agent(coalesce((p->>'premium')::boolean, false));
  end if;
  insert into public.leads (funnel_id, lead_type, full_name, email, phone, state, age, monthly_budget, is_licensed,
      assigned_agent_id, assigned_at, email_consent, tcpa_consent, qualification_data,
      score, score_label, score_breakdown, email_norm, phone_norm, dup_of)
  values (nullif(p->>'funnel_id','')::uuid, p->>'lead_type', p->>'full_name', lower(p->>'email'),
      nullif(p->>'phone',''), nullif(p->>'state',''), nullif(p->>'age','')::int,
      nullif(p->>'monthly_budget','')::numeric, coalesce((p->>'is_licensed')::boolean,false),
      v_agent, case when v_agent is not null then now() end,
      (p->>'email_consent_checked')::boolean, (p->>'phone_consent_checked')::boolean,
      coalesce(p->'qualification_data','{}'::jsonb),
      nullif(p->>'score','')::int, nullif(p->>'score_label',''), coalesce(p->'score_breakdown','[]'::jsonb),
      nullif(p->>'email_norm',''), nullif(p->>'phone_norm',''), nullif(p->>'dup_of','')::uuid)
  returning * into v_lead;
  insert into public.consent_logs (lead_id, email, phone, ip_address, user_agent,
      exact_consent_text_shown, consent_version, email_consent_checked, phone_consent_checked)
  values (v_lead.id, v_lead.email, v_lead.phone, nullif(p->>'ip_address','')::inet, p->>'user_agent',
      p->>'exact_consent_text_shown', p->>'consent_version', v_lead.email_consent, v_lead.tcpa_consent)
  returning consented_at into v_ts;
  return jsonb_build_object('lead_id', v_lead.id, 'unsubscribe_token', v_lead.unsubscribe_token,
                            'assigned_agent_id', v_agent, 'consented_at', v_ts);
end $$;
revoke execute on function public.capture_lead(jsonb) from public, anon, authenticated;
grant execute on function public.capture_lead(jsonb) to service_role;
