# NetStock

Inventario de equipos de red (ONUs Cdata/Tenda y MikroTik) para el taller de recuperación de un ISP.
Reemplaza la captura manual en Excel por una PWA que lee las etiquetas con la cámara del celular.

> 🚧 En construcción por fases. **Fase 1 (MVP)** lista: API + base de datos + login con roles + CRUD de equipos + PWA con escaneo de códigos de barras.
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
agent/          Agente MikroTik en Python (Fase 3)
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
npm run db:seed        # sucursal Los Mochis, catálogo inicial y usuario admin
npm run dev            # API :3000 + Web :5173
```

## Probar en el celular

La cámara del navegador solo funciona con **HTTPS**. Con la app corriendo en Docker, abre un túnel temporal gratuito de Cloudflare (no requiere cuenta):

```bash
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:8088
```

Abre en el celular la URL `https://….trycloudflare.com` que imprime, inicia sesión y usa **Agregar a pantalla de inicio** para instalar la PWA. La URL es pública mientras el túnel esté abierto (protegida por el login); ciérralo con `Ctrl+C` al terminar.

> Puertos usados: web `8088`, PostgreSQL `5433` (para no chocar con un PostgreSQL instalado en Windows en `5432`).

## Scripts

| Comando             | Qué hace                                       |
| ------------------- | ---------------------------------------------- |
| `npm run dev`       | API + web + shared en modo watch               |
| `npm test`          | Tests unitarios (Vitest) de todos los paquetes |
| `npm run lint`      | ESLint en todo el monorepo                     |
| `npm run typecheck` | Chequeo de tipos de todos los paquetes         |
| `npm run build`     | Build de producción                            |
