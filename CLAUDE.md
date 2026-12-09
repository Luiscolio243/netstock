# CLAUDE.md — NetStock

Guía del proyecto para Claude Code (y para cualquier persona que retome el trabajo).

## Qué es

Inventario de equipos de red del taller de recuperación de un ISP (sucursal Los Mochis): ONUs Cdata/Tenda y
MikroTik (LHG 5, RB951…). Los técnicos escanean la etiqueta con el celular (PWA), registran el estado del equipo y
el sistema guarda el historial. Proyecto de portafolio (Full Stack Jr / Backend Node.js / integración de IA).

## Reglas de trabajo (acordadas con el usuario)

- **Código, nombres, comentarios y commits en inglés.** La interfaz de usuario en **español**.
- Conventional commits. Un commit (o varios lógicos) al terminar cada fase.
- Mostrar el plan y esperar el OK antes de una fase nueva. **Preguntar en vez de suponer.**
- Al terminar cada fase: explicar paso a paso cómo probarla en el celular y en la PC (Windows).
- Secretos solo en `.env` (ignorado). Toda variable nueva va también en `.env.example` sin valor real.
- El catálogo de marcas/modelos es **dato** administrable (no un enum): agregar una marca nueva no requiere código.

## Decisiones técnicas (no cambiarlas sin preguntar)

| Tema               | Decisión                                                                 | Motivo                                                                    |
| ------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Validación         | **zod** en `packages/shared` (no class-validator)                        | Mismas reglas en API y web; Swagger con `z.toJSONSchema`                  |
| Contraseñas        | **argon2id** (no bcrypt)                                                 | Recomendación actual de OWASP                                             |
| Lector de etiqueta | `BarcodeDetector` nativo + ponyfill **ZXing WASM** (no html5-qrcode)     | html5-qrcode sin mantenimiento desde 2023; el WASM se precachea (offline) |
| Tests              | **Vitest** (no Jest)                                                     | NestJS 12 es ESM-only y su plantilla trae Vitest; misma API que Jest      |
| Rol técnico        | `TECHNICIAN` en código, "Técnico" en la UI                               | Código en inglés                                                          |
| Auth               | Access JWT en memoria (15 min) + refresh rotativo en cookie httpOnly     | Detección de reuso con gracia de 10 s; login limitado a 5/min             |
| Prisma 7           | Generador `prisma-client` (ESM) en `apps/api/src/generated` + `PrismaPg` | El CLI no lee `.env` solo: `prisma.config.ts` usa `process.loadEnvFile`   |
| Puertos locales    | PostgreSQL **5433**, web Docker **8088**, web dev 5173, API 3000         | La PC del usuario ya usa 5432 (PostgreSQL nativo) y 8080                  |

## Estructura

```
apps/api         NestJS 12 + Prisma 7 + PostgreSQL 17 (Swagger en /api/docs)
  prisma/        schema, migraciones, seed idempotente
  src/auth       login/refresh/logout, guards globales (JWT, roles, throttle)
  src/devices    CRUD de equipos, lookup por serial, eventos de historial, fotos
  src/catalog    marcas y modelos (alias y patrón de serial para futuras marcas)
  src/branches   sucursales · src/users (solo ADMIN) · src/storage (disco local)
apps/web         React 19 + Vite 8 + Tailwind 4 + TanStack Query, PWA (vite-plugin-pwa)
  src/features/scan     escáner continuo + asignación de códigos a S/N / MAC / GPON SN
  src/features/devices  lista con filtros, alta, detalle con historial, edición
  src/features/admin    usuarios, catálogo, sucursales
packages/shared  enums, etiquetas en español, schemas zod, helpers de identificadores
scripts/         dev-certs.ps1 (HTTPS local con mkcert)
agent/           (Fase 3) agente MikroTik en Python
```

## Comandos

```powershell
npm install              # instala todo y compila packages/shared
npm run db:up            # PostgreSQL en Docker (puerto 5433)
npm run db:migrate       # migraciones (dev)
npm run db:seed          # sucursal, catálogo, admin y técnico de prueba
npm run dev              # API :3000 + web :5173 (HTTPS si existe apps/web/certs)
npm run certs            # certificado HTTPS local para probar en la WiFi
npm run tunnel           # túnel de Cloudflare a npm run dev (redes con aislamiento de clientes)
npm run lint; npm run typecheck; npm test; npm run build
docker compose up -d --build   # stack completo en http://localhost:8088
```

Notas del entorno del usuario: la WiFi `hotspotDEMOs` es abierta y aísla a los clientes, así que el celular no llega
a la IP de la PC; para probar en el celular usar `npm run tunnel`. Además: el registro de npm es lento (usar `--prefer-offline`) y la telemetría de Prisma se
cuelga, así que usar `CHECKPOINT_DISABLE=1`. Si `cloudflared`/`mkcert` no se reconocen tras instalarlos con
winget, abrir una terminal nueva.

## Estado por fases

### ✅ Fase 1 — MVP (terminada)

- **API:** login con roles ADMIN/TECHNICIAN, usuarios, sucursales, catálogo, CRUD de equipos.
  - Lista paginada con filtros: texto, estado, marca, modelo, sucursal y rango de fechas (`from`/`to`).
  - Serial único: crear uno repetido responde **409 `DEVICE_EXISTS`** con `deviceId` y el equipo completo (`device`).
  - `GET /api/devices/lookup?serial=` para el escáner. Avisos si la MAC o el GPON SN se repiten en otro equipo.
  - Historial `DeviceEvent`: CREATED, STATUS_CHANGED, UPDATED (diff de campos), RESCANNED.
  - Foto opcional (validación por bytes mágicos). Manejo de errores uniforme (`AllExceptionsFilter`).
  - Seed: sucursal Los Mochis, catálogo (Cdata/Tenda "ONU genérica", MikroTik LHG 5 y RB951Ui-2HnD), admin
    (`SEED_ADMIN_*`) y técnico de prueba opcional (`SEED_TECH_*`, se omite si no hay contraseña).
- **Web (PWA, mobile-first):** Login, Escanear, Lista de equipos, Detalle, Alta/Edición, Admin.
  - El escáner lee todos los códigos de la etiqueta y sugiere cuál es S/N, MAC o GPON SN; el técnico confirma.
  - Serial existente → abre el detalle con aviso y permite cambiar el estado ahí mismo.
  - El formulario incluye marca, modelo, estado, sucursal (preseleccionada la del usuario), notas y foto.
- **Infra:** Docker Compose (db, api, web con nginx). HTTPS local con mkcert o túnel de Cloudflare.
- **Tests:** shared 8, api 14, web 5 (Vitest).

### ⏳ Pendiente

- **Fase 2:** fallback con IA de visión (Gemini Flash; Groq/OpenRouter de respaldo) detrás de un adaptador
  `VisionProvider` elegido con `VISION_PROVIDER`; reintento en 429, validación zod, marca de baja confianza.
- **Fase 3:** agente Python (adaptar `lhg_serial.py`) que hace POST a `/api/devices` con API key; equipos vistos por
  MNDP que no responden la API → "Requiere Netinstall".
- **Fase 4:** dashboard, historial y exportación a Excel (Fecha, Sucursal, Marca, Modelo, Serial, MAC, Estado, Notas).
- **Fase 5:** tests e2e, GitHub Actions (lint + tests), README con diagrama Mermaid y capturas, deploy.
