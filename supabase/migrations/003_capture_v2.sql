-- 003 · capture_lead v2: guarda qualification_data (prioridad, rango de presupuesto) y devuelve la hora del consentimiento.
create or replace function public.capture_lead(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_agent uuid; v_lead public.leads%rowtype; v_ts timestamptz;
begin
  if p->>'lead_type' = 'client' then v_agent := public.assign_next_agent(); end if;
  insert into public.leads (funnel_id, lead_type, full_name, email, phone, state, age,
      monthly_budget, is_licensed, assigned_agent_id, email_consent, tcpa_consent, qualification_data)
  values (nullif(p->>'funnel_id','')::uuid, p->>'lead_type', p->>'full_name', lower(p->>'email'),
      nullif(p->>'phone',''), nullif(p->>'state',''), nullif(p->>'age','')::int,
      nullif(p->>'monthly_budget','')::numeric, coalesce((p->>'is_licensed')::boolean,false),
      v_agent, (p->>'email_consent_checked')::boolean, (p->>'phone_consent_checked')::boolean,
      coalesce(p->'qualification_data','{}'::jsonb))
  returning * into v_lead;
  insert into public.consent_logs (lead_id, email, phone, ip_address, user_agent,
      exact_consent_text_shown, consent_version, email_consent_checked, phone_consent_checked)
  values (v_lead.id, v_lead.email, v_lead.phone, nullif(p->>'ip_address','')::inet,
      p->>'user_agent', p->>'exact_consent_text_shown', p->>'consent_version',
      v_lead.email_consent, v_lead.tcpa_consent)
  returning consented_at into v_ts;
  return jsonb_build_object('lead_id', v_lead.id, 'unsubscribe_token', v_lead.unsubscribe_token,
                            'assigned_agent_id', v_agent, 'consented_at', v_ts);
end $$;

revoke execute on function public.capture_lead(jsonb) from public, anon, authenticated;
grant execute on function public.capture_lead(jsonb) to service_role;
