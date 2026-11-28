-- 004 · KPIs reales: producción personal del CEO (agent_id nulo) y gasto publicitario para CPL / CPA
alter table public.policies alter column agent_id drop not null;  -- null = producción personal del CEO
create index if not exists policies_lead_idx on public.policies (lead_id);
create index if not exists policies_agent_idx on public.policies (agent_id);
alter table public.agency_settings
  add column if not exists ad_spend_clients numeric(10,2) not null default 0,
  add column if not exists ad_spend_recruit numeric(10,2) not null default 0;
