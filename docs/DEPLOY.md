# Despliegue gratuito: Neon + Render + Vercel

```
Navegador ──► Vercel (PWA estática)  ──/api/*──►  Render (API en Docker)  ──►  Neon (PostgreSQL)
```

- **Vercel** sirve la PWA y reenvía `/api/*` a Render (_rewrite_). Para el navegador todo es el mismo dominio, así que
  la cookie del refresh token sigue siendo `SameSite=Strict` y no hace falta abrir CORS.
- **Render** construye `apps/api/Dockerfile`. En cada arranque aplica las migraciones pendientes
  (`prisma migrate deploy`), corre el seed idempotente (con `DEMO_SEED=true` carga los datos demo) y levanta la API.
- **Neon** es la base de datos. La de Render gratis expira a los 30 días; la de Neon no.

Límites del plan gratuito: la API se duerme tras 15 min sin tráfico (despierta en ~1 min; el workflow
`keep-alive.yml` la mantiene despierta de día) y el disco de Render es efímero, así que las fotos subidas en la demo se
pierden al reiniciar.

## 1. Neon (base de datos)

1. Entra a <https://neon.tech> con tu cuenta de GitHub y crea un proyecto `netstock`, PostgreSQL 17, región
   **AWS US West 2 (Oregon)** (la misma zona que Render, para menos latencia).
2. En **Connect**, **apaga "Connection pooling"** y copia la cadena de conexión. Debe verse así (sin `-pooler` en el
   host):
   `postgresql://usuario:contraseña@ep-xxxx.us-west-2.aws.neon.tech/neondb?sslmode=require`
   Las migraciones de Prisma necesitan la conexión directa. Elige el formato **"Connection string"**: los formatos
   ".env" y "psql" agregan `DATABASE_URL=`, `psql` o comillas, y Prisma responde **P1013** ("the scheme is not
   recognized"). Quita también `&channel_binding=require`.

## 2. Render (API)

1. Entra a <https://render.com> con GitHub → **New → Blueprint** → elige el repositorio `netstock`.
2. Render lee `render.yaml` y pide los valores marcados como secretos:
   - `DATABASE_URL`: la cadena de Neon del paso anterior.
   - `SEED_ADMIN_PASSWORD`: la contraseña de tu usuario `admin` (mín. 8 caracteres; solo se usa la primera vez).
   - `SEED_DEMO_PASSWORD`: la contraseña pública del usuario `demo` (la vas a poner en el README).
   - `GEMINI_API_KEY` y `GROQ_API_KEY`: opcionales; sin ellas el botón "Leer con IA" no aparece.
   - `JWT_ACCESS_SECRET` lo genera Render solo.
3. **Apply**. El primer build tarda unos minutos. Al terminar, abre `https://<tu-servicio>.onrender.com/api/health`:
   debe responder `{"status":"ok","db":"up"}`. Si después cambias una variable en **Environment**, guarda con
   **"Save, rebuild, and deploy"**: "Save only" no reinicia la API.
4. Si Render le puso otro nombre al servicio (por ejemplo `netstock-api-x1y2`), cambia la URL del primer _rewrite_ en
   [`apps/web/vercel.json`](../apps/web/vercel.json) y haz commit.

## 3. Vercel (web)

1. Entra a <https://vercel.com> con GitHub → **Add New → Project** → importa `netstock`.
2. **Root Directory:** `apps/web`. Lo demás (instalación, build, carpeta `dist`, _rewrites_ y cabeceras de seguridad)
   ya está en `apps/web/vercel.json`.
3. **Deploy**. Abre la URL que te da (`https://netstock-xxxx.vercel.app`) y entra con `demo`.

## 4. Mantener la demo despierta (opcional)

En GitHub: **Settings → Secrets and variables → Actions → Variables → New repository variable**
`DEMO_API_URL` = `https://<tu-servicio>.onrender.com`. El workflow **Keep demo awake** hace un ping cada 10 minutos
de 6:00 a 23:59 (hora de Sinaloa) a `/api/health/live`, que no consulta la base, así Neon sí puede suspenderse.
Las 750 h gratis de Render alcanzan para tenerla encendida todo el mes.

## 5. Verificar

- Entra como `demo`: se ve el aviso de solo lectura, el Panel tiene datos y no aparecen botones de editar.
- `https://<vercel>/api/docs` muestra Swagger (ponle `SWAGGER_ENABLED=false` en Render si prefieres ocultarlo).
- **IP real del cliente** (`TRUST_PROXY=4`): la cadena medida es Vercel → Cloudflare → balanceador de Render → proxy
  local → API, así que la IP del navegador queda 4 saltos atrás. Para comprobarlo, intenta entrar 6 veces seguidas con
  un usuario inventado desde la web: el 6.º intento debe responder "Demasiados intentos. Espera un minuto.". Si nunca se
  bloquea, la API ve una IP distinta en cada intento (valor muy bajo); si bloquea a clientes distintos a la vez, el
  valor es muy alto.
- Quien llame directo al host de Render (sin Vercel) puede falsificar `X-Forwarded-For` y saltarse el límite por IP.
  Por eso el login también tiene un límite **por usuario** (10 intentos por minuto) que no depende de la IP.

## Despliegues siguientes

Cada push a `main` dispara el CI. Render despliega la API solo cuando el CI pasa (`autoDeployTrigger: checksPass`) y
Vercel publica la web en cada push. Las migraciones nuevas se aplican solas al arrancar la API.
