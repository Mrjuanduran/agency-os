-- 008 · Seguridad. Ejecutar DESPUÉS de desplegar el código que acompaña a esta migración.
-- La aplicación escribe siempre desde el servidor (service role), así que los usuarios con sesión no necesitan escribir.
begin;

-- 1) Nadie con sesión (ni anónimo) puede escribir tablas directamente con la API de Supabase
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;

-- 2) La configuración (comisiones, gasto, reglas) solo la lee el personal; el candidato la recibe filtrada por el servidor
drop policy if exists settings_auth_select on public.agency_settings;
drop policy if exists settings_staff_select on public.agency_settings;
create policy settings_staff_select on public.agency_settings for select to authenticated
  using (public.get_my_role() in ('ceo','onboarding_specialist'));

-- 3) Limpia del historial los enlaces que contenían el correo del lead o su token de baja
update public.messages
   set body = regexp_replace(body, '\?[^[:space:]]*(email|token)=[^[:space:]]*', '', 'gi')
 where body ~* '\?[^[:space:]]*(email|token)=';

commit;

-- 4) Los documentos solo se suben desde el servidor
drop policy if exists onboarding_docs_insert_own on storage.objects;

-- Comprobación: las cuatro filas deben decir true
select 'Sin escritura directa en las tablas' as control,
  not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon','authenticated') and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE'))
  and not exists (select 1 from information_schema.role_column_grants where table_schema = 'public' and grantee in ('anon','authenticated') and privilege_type in ('INSERT','UPDATE')) as ok
union all select 'Configuración solo para el personal',
  not exists (select 1 from pg_policies where tablename = 'agency_settings' and policyname = 'settings_auth_select')
union all select 'Historial sin correos ni tokens en enlaces',
  not exists (select 1 from public.messages where body ~* '\?[^[:space:]]*(email|token)=')
union all select 'Subida de documentos solo desde el servidor',
  not exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'onboarding_docs_insert_own');
