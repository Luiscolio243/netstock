# NetStock

Inventario de equipos de red (ONUs Cdata/Tenda y MikroTik) para el taller de recuperación de un ISP.
Reemplaza la captura manual en Excel por una PWA que lee las etiquetas con la cámara del celular.

> 🚧 En construcción por fases. Listas: **Fase 1 (MVP)** API + base de datos + login con roles + CRUD de equipos + PWA con
> escaneo de códigos de barras · **Fase 2** lectura de etiquetas con IA de visión (Gemini → Groq) · **Fase 3** agente
> MikroTik en Python ([agent/README.md](agent/README.md)).
> El README completo (arquitectura en Mermaid, capturas y deploy) llega en la Fase 5.

## Stack

| Capa                 | Tecnología                                                               |
| -------------------- | ------------------------------------------------------------------------ |
| API                  | NestJS 12 (ESM) · TypeScript · Prisma 7 · PostgreSQL 17 · Swagger        |
| Web                  | React 19 · Vite 8 · Tailwind CSS 4 · TanStack Query · PWA (Workbox)      |
| Lectura de etiquetas | `BarcodeDetector` nativo + ZXing WebAssembly (sin internet ni IA)        |
| Compartido           | `packages/shared`: enums, schemas zod y validadores usados por API y web |
| Infra                | Docker Compose · npm workspaces                                          |

## Estructura

```
apps/api        API REST (NestJS + Prisma)
apps/web        PWA (React + Vite)
packages/shared Schemas zod, enums y helpers compartidos
agent/          Agente MikroTik en Python: MNDP + API/SSH → NetStock, con cola offline
```

## Correr en local

Requisitos: Node 22.12+, Docker Desktop.

```bash
cp .env.example .env        # y llena JWT_ACCESS_SECRET, POSTGRES_PASSWORD y SEED_ADMIN_PASSWORD
```

**Opción A — todo en Docker** (lo más parecido a producción):

```bash
docker compose up -d --build
# Web: http://localhost:8088   ·  API docs: http://localhost:8088/api/docs
```

**Opción B — modo desarrollo** (hot reload):

```bash
npm install
npm run db:up          # solo PostgreSQL en Docker
npm run db:migrate     # aplica migraciones
npm run db:seed        # sucursal Los Mochis, catálogo, admin y técnico de prueba
npm run dev            # API :3000 + Web :5173
```

## Probar en el celular

La cámara del navegador solo funciona con **HTTPS** (o en `localhost`). Hay dos formas:

### Opción 1 — misma red WiFi, certificado local (recomendada para el día a día)

Una sola vez en la PC:

```powershell
winget install --id FiloSottile.mkcert -e
npm run certs     # crea apps/web/certs/ con un certificado para localhost y las IP de la PC
```

Una sola vez en el celular, instala la autoridad certificadora `apps/web/certs/netstock-dev-ca.crt` (pásala por cable USB, correo o WhatsApp a ti mismo):

- **Android:** Ajustes → Seguridad → Cifrado y credenciales → Instalar un certificado → **Certificado de CA**.
- **iPhone:** abre el archivo → Ajustes → Perfil descargado → Instalar; luego Ajustes → General → Información → **Ajustes de confianza de certificados** → activa "mkcert".

Cada vez:

```powershell
npm run dev       # la terminal muestra https://<IP-de-tu-PC>:5173
```

Abre esa URL en el celular. **Si no carga (tiempo agotado)**, tu WiFi aísla a los equipos entre sí (pasa en redes abiertas tipo hotspot o de invitados): usa la Opción 2. Si Windows pregunta por el Firewall, permite a Node.js en **redes privadas** (y asegúrate de que tu WiFi esté marcada como red privada). Si la IP de la PC cambia, vuelve a correr `npm run certs`.

> El certificado solo sirve en tu red y la CA queda solo en tus dispositivos: no la compartas. `apps/web/certs/` está en `.gitignore`.

### Opción 2 — túnel de Cloudflare (funciona en cualquier red, sin instalar nada en el celular)

```powershell
winget install --id Cloudflare.cloudflared
```

Con `npm run dev` corriendo (y el certificado de `npm run certs`), en otra terminal:

```powershell
npm run tunnel
```

O, si usas el stack de Docker (`http://localhost:8088`): `cloudflared tunnel --url http://localhost:8088`.

Abre en el celular la URL `https://….trycloudflare.com` que imprime. La URL es pública mientras el túnel esté abierto (protegida por el login); ciérralo con `Ctrl+C` al terminar. Si PowerShell no reconoce `cloudflared` justo después de instalarlo, abre una terminal nueva.

En ambos casos usa **Agregar a pantalla de inicio** para instalar la PWA.

> Puertos usados: web Docker `8088`, web dev `5173`, API `3000`, PostgreSQL `5433` (para no chocar con un PostgreSQL instalado en Windows en `5432`).

## Scripts

| Comando             | Qué hace                                       |
| ------------------- | ---------------------------------------------- |
| `npm run dev`       | API + web + shared en modo watch               |
| `npm test`          | Tests unitarios (Vitest) de todos los paquetes |
| `npm run lint`      | ESLint en todo el monorepo                     |
| `npm run typecheck` | Chequeo de tipos de todos los paquetes         |
| `npm run build`     | Build de producción                            |
| `npm run certs`     | Certificado HTTPS local para probar en la WiFi |
| `npm run tunnel`    | Túnel de Cloudflare hacia `npm run dev`        |
