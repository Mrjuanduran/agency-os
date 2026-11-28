# Agency OS · base Next.js (captura de leads + consent logs + Resend)

## 1. Supabase
1. Crea el proyecto. En **SQL Editor** ejecuta `supabase/migrations/001_agency_os_full.sql` (o `supabase db push` con la CLI).
2. Edita la fila única de `agency_settings` (nombre de la LLC, dirección, email del CEO, FMO).
3. Crea tu usuario en Auth y hazte CEO: `update profiles set role='ceo' where email='tu@correo.com';`
4. Para que el Round-Robin asigne leads necesitas al menos un agente con `status='active'`, `round_robin_active=true` y `license_expiration` vigente. Sin agentes elegibles el lead queda sin asignar.

## 2. Local
```bash
cp .env.example .env.local   # completa los valores
npm install
npm run dev
```
Prueba rápida: abre `/`, envía el formulario y revisa `leads`, `consent_logs` y `messages`.

## 3. Resend
Verifica tu dominio (SPF + DKIM) y usa un remitente de ese dominio en `RESEND_FROM_EMAIL`.

## 4. GitHub + Render
`git init && git add . && git commit -m "Agency OS base"` → sube a GitHub → en Render: **New > Blueprint** (usa `render.yaml`) y completa las variables de entorno. Define `NEXT_PUBLIC_APP_URL` con la URL pública antes del primer envío (el enlace de baja depende de ella).

## Notas de seguridad
- `SUPABASE_SERVICE_ROLE_KEY` solo en el servidor. Las escrituras sensibles (captura, consent_logs, purga de W-9) usan service role.
- `consent_logs`: trigger que bloquea UPDATE/DELETE/TRUNCATE. Un superusuario de la base aún podría desactivar el trigger: restringe el acceso admin.
- Los usuarios autenticados solo pueden actualizar columnas permitidas (GRANT por columna); reasignaciones y cambios de estado de candidatos deben ir por rutas de servidor.
- Los textos legales y de consentimiento son plantillas: revísalos con tu asesor legal y el compliance de tu FMO antes de producción.
