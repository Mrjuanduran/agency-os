# Puesta en marcha de Agency OS (paso a paso)

Tiempo estimado: 60–90 min (más la espera de DNS de Resend, que puede tardar de minutos a unas horas).

## Qué funciona de verdad al terminar
- Formulario público `/` → guarda el lead, asigna agente por Round-Robin, registra el consentimiento (inmutable), genera el correo con Claude y lo envía por Resend con pie legal.
- `/api/unsubscribe`, `/privacy`, `/terms`, `/disclosures`.
- `/demo/agency-os-demo.html`: el dashboard completo con DATOS DE EJEMPLO (aún no conectado a la base de datos).

## 0. Cuentas que necesitas
Supabase · Resend · Anthropic (consola API) · GitHub · Render. No necesitas instalar nada en tu computadora para desplegar.

## 1. Supabase (base de datos)
1. supabase.com → New project (guarda la contraseña de la base).
2. **SQL Editor → New query**: pega TODO el contenido de `supabase/migrations/001_agency_os_full.sql` → Run. Debe terminar sin errores.
3. **Project Settings → API**: copia `Project URL`, `anon public key` y `service_role key` (esta última es secreta).
4. Nueva consulta, con tus datos reales:
```sql
update agency_settings set
  llc_name='Tu Agencia LLC',
  business_address='123 Main St, Suite 100, Miami, FL 33101',
  ceo_email='tu@correo.com',
  fmo_name='Nombre de tu FMO',
  fmo_contracting_email='contracting@tu-fmo.com'
where id=1;

-- Agente de prueba para el Round-Robin (licencia vigente)
insert into agents (npn, license_state, license_expiration) values ('00000000','FL','2027-12-31');
```
5. **Authentication → Users → Add user** con tu correo; luego en SQL:
```sql
update profiles set role='ceo' where email='tu@correo.com';
```

## 2. Resend (correo)
1. resend.com → Domains → Add domain; copia los registros DNS (SPF/DKIM) a donde compraste tu dominio y pulsa Verify.
2. API Keys → Create → copia la clave.
3. Remitente: `Tu Agencia <hola@tudominio.com>`.
- Prueba rápida mientras verificas el dominio: Resend permite enviar desde `onboarding@resend.dev` solo a tu propio correo (confirma el límite actual en su documentación).

## 3. Anthropic
console.anthropic.com → API Keys → crea una clave y carga crédito.

## 4. GitHub
1. Crea un repositorio PRIVADO.
2. Descomprime `agency-os.zip` y sube el contenido de la carpeta `agency-os` (Add file → Upload files, o con git). No subas archivos `.env`.

## 5. Render (publicar)
1. render.com → New → **Blueprint** → conecta el repo (lee `render.yaml`).
2. Completa las variables de entorno:

| Variable | Valor |
|---|---|
| NEXT_PUBLIC_SUPABASE_URL | Project URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | anon key |
| SUPABASE_SERVICE_ROLE_KEY | service_role key |
| RESEND_API_KEY / RESEND_FROM_EMAIL | del paso 2 |
| ANTHROPIC_API_KEY | del paso 3 |
| NEXT_PUBLIC_APP_URL | la URL de Render (ej. https://agency-os.onrender.com) |
| NEXT_PUBLIC_LLC_NAME / NEXT_PUBLIC_BUSINESS_ADDRESS | tus datos |
| CRON_SECRET | cadena larga aleatoria |

3. Deploy. Las variables `NEXT_PUBLIC_*` se incorporan al compilar: si cambias alguna, haz **Clear build cache & deploy**.
4. Si Render te da otra URL de la esperada, corrige `NEXT_PUBLIC_APP_URL` y vuelve a desplegar ANTES de enviar correos (el enlace de baja depende de ella).

## 6. Prueba completa (checklist)
- [ ] Abre la URL, llena el formulario con tu correo y marca el consentimiento por correo.
- [ ] Recibes el correo con pie legal (LLC, dirección, descargo, Unsubscribe).
- [ ] En Supabase → Table Editor: aparecen `leads`, `consent_logs` y `messages`; el lead tiene `assigned_agent_id`.
- [ ] Haz clic en Unsubscribe: página de confirmación y `unsubscribed = true`.
- [ ] Prueba la inmutabilidad (debe fallar): `update consent_logs set email='x';`
- [ ] Prueba el bloqueo: escribe `123-45-6789` en el nombre → el formulario responde con error.
- [ ] Abre `/privacy`, `/terms`, `/disclosures` y `/demo/agency-os-demo.html`.

## 7. Antes de captar leads reales
- Revisión legal de los textos (privacidad, términos, divulgaciones, consentimiento TCPA).
- Aprobación de compliance de tu FMO / aseguradora para materiales y anuncios.
- Dominio propio en Render (Settings → Custom Domains) y HTTPS (automático).
- Quita o protege `/demo/` si no quieres mostrarlo públicamente.

## Pendiente de construir (siguiente fase)
Login real con roles y dashboard/portal conectados a Supabase, `/api/onboarding/dispatch-fmo` con purga del W-9, subida real de documentos, y CRM con datos reales.

## Conectar Cal.com (marca las citas en el CRM)

1. En Render → Environment agrega `CAL_WEBHOOK_SECRET` con una clave larga inventada por ti (mínimo 16 caracteres).
2. En Cal.com → Settings → Developer → Webhooks → New:
   - Subscriber URL: `https://TU-APP.onrender.com/api/cal/webhook`
   - Eventos: Booking created, Booking rescheduled, Booking cancelled, Booking rejected, Booking no-show updated
   - Secret: la misma clave del paso 1
3. Usa "Ping test" y haz una reserva de prueba con el enlace que recibe un lead.

## Tareas y recordatorios

Ejecuta `supabase/migrations/009_crm.sql`. El correo de recordatorio sale en la siguiente ejecución programada (`.github/workflows/tick.yml`).

