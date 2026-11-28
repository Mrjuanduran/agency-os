-- 002 · Permisos para usuarios autenticados (login con roles)
-- El acceso a filas sigue limitado por las políticas RLS de la migración 001.
-- Los permisos de UPDATE por columna de leads y candidates ya quedaron definidos en 001.
grant select on public.profiles, public.agency_settings, public.agents, public.candidates,
  public.candidate_documents, public.funnels, public.leads, public.messages,
  public.policies, public.consent_logs to authenticated;
grant insert on public.messages, public.candidate_documents to authenticated;
