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

| Tema               | Decisión                                                                                 | Motivo                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Validación         | **zod** en `packages/shared` (no class-validator)                                        | Mismas reglas en API y web; Swagger con `z.toJSONSchema`                  |
| Contraseñas        | **argon2id** (no bcrypt)                                                                 | Recomendación actual de OWASP                                             |
| Lector de etiqueta | `BarcodeDetector` nativo + ponyfill **ZXing WASM** (no html5-qrcode)                     | html5-qrcode sin mantenimiento desde 2023; el WASM se precachea (offline) |
| Tests              | **Vitest** (no Jest)                                                                     | NestJS 12 es ESM-only y su plantilla trae Vitest; misma API que Jest      |
| Rol técnico        | `TECHNICIAN` en código, "Técnico" en la UI                                               | Código en inglés                                                          |
| Auth               | Access JWT en memoria (15 min) + refresh rotativo en cookie httpOnly                     | Detección de reuso con gracia de 10 s; login limitado a 5/min             |
| Prisma 7           | Generador `prisma-client` (ESM) en `apps/api/src/generated` + `PrismaPg`                 | El CLI no lee `.env` solo: `prisma.config.ts` usa `process.loadEnvFile`   |
| IA de visión       | `VisionProvider` con `fetch` directo (sin SDKs); Gemini → Groq de respaldo               | Cambiar de proveedor o modelo es solo `.env`; los modelos gratis cambian  |
| API keys de agente | `nsk_` + 256 bits aleatorios, se guarda **SHA-256** (no argon2), `X-Agent-Key`           | Key de alta entropía: argon2 solo frenaría cada envío del agente          |
| Equipo sin serial  | Serial provisional `SIN-SN-<MAC>`; el agente lo reemplaza al leer el real                | Serial sigue obligatorio y único; no hay que tocar la UI                  |
| Cola del agente    | SQLite (stdlib) _write-ahead_: se guarda antes de enviar                                 | Nada se pierde si se cae la API o se cierra el agente                     |
| Historial          | Se conserva `DeviceEvent` (no `EquipmentHistory`) + columna `source`                     | Renombrar no aportaba; el origen distingue web, escáner, IA y agente      |
| Estadísticas       | Agregadas en PostgreSQL (`groupBy` + `date_trunc`), un solo `GET /api/stats`             | El cliente nunca descarga los equipos para graficar                       |
| Zona horaria       | `APP_TIME_ZONE` (America/Mazatlan) para días, semanas, "este mes" y el Excel             | Un registro de las 6 p. m. no debe caer en el día siguiente (UTC)         |
| Excel              | **exceljs** en el backend, mismos filtros que la lista, máx. 50 000 filas                | Encabezados, filtro y anchos reales; no depende del navegador             |
| Gráficas           | **Recharts**, Panel cargado con `lazy()`                                                 | Los técnicos en el celular no descargan Recharts                          |
| Puertos locales    | PostgreSQL **5433**, web Docker **8088**, web dev 5173, API 3000                         | La PC del usuario ya usa 5432 (PostgreSQL nativo) y 8080                  |
| Rol demo           | `VIEWER` ("Solo lectura"): todo GET de ADMIN, cualquier otra cosa 403 `READ_ONLY`        | Demo pública para reclutadores sin riesgo de que borren datos             |
| Tests e2e          | Supertest + PostgreSQL real (`netstock_test`), SWC (`unplugin-swc`) en Vitest            | Prueban guards, pipes y filtros reales; SWC emite la metadata de Nest     |
| Deploy             | Render (API Docker) + Neon (PG) + Vercel (PWA con _rewrite_ `/api` → Render)             | Gratis; mismo origen → cookie `SameSite=Strict` y CORS cerrado            |
| Health             | `/api/health/live` sin BD (Render, keep-alive); `/api/health` con BD (Docker)            | Un ping constante no debe impedir que Neon se suspenda                    |
| Proxy y CORS       | `TRUST_PROXY` explícito (nunca `true`; 4 en Render), `CORS_ORIGINS` vacío = cerrado      | IP real para rate limit; medido: Vercel → Cloudflare → LB → proxy local   |
| Login              | 5/min por IP + **10/min por usuario** (`LoginRateLimitGuard`)                            | Llamando directo a Render se puede falsificar la IP; por usuario no       |
| Importar Excel     | Admin → Importar: vista previa y luego importación, ambas releen el archivo              | Sin estado en el servidor; nada se guarda sin que el admin lo vea         |
| Abrir Captura LHG  | `.reg` generado en la web con esquemas `netstock-lhg-*:` (HKCU), un `.bat` fijo cada uno | La web no puede abrir programas; sin `%1` no hay inyección desde la URL   |
| Copia local        | `scripts/instalador` + `docker-compose.local.yml`: mkcert, HTTPS 8443 en la LAN          | La cámara exige HTTPS; los datos no salen de la WiFi                      |
| Producción         | **Sin demo** (datos reales de la empresa) y Swagger apagado                              | Inventario confidencial; la demo solo en local con `DEMO_SEED=true`       |

## Estructura

```
apps/api         NestJS 12 + Prisma 7 + PostgreSQL 17 (Swagger en /api/docs)
  prisma/        schema, migraciones, seed idempotente
  src/auth       login/refresh/logout, guards globales (JWT, roles, throttle)
  src/devices    CRUD de equipos, lookup por serial, eventos de historial, fotos
  src/catalog    marcas y modelos (alias y patrón de serial para futuras marcas)
  src/vision     lectura de etiquetas con IA: proveedores, fallback, límite por usuario, log
  src/agent      API keys del agente (admin) y POST /agent/devices (upsert con historial)
  src/stats      GET /stats para el Panel (solo ADMIN)
  src/import     importación de Excel (parser puro en excel-import.ts + vista previa/importación, solo ADMIN)
  src/branches   sucursales · src/users (solo ADMIN) · src/storage (disco local)
  test/          e2e (Supertest) contra PostgreSQL real: flujo completo y matriz de permisos
apps/web         React 19 + Vite 8 + Tailwind 4 + TanStack Query, PWA (vite-plugin-pwa)
  src/features/scan     escáner continuo + asignación de códigos a S/N / MAC / GPON SN + "Leer con IA"
  src/features/devices  lista con filtros, exportar a Excel, buscar escaneando, alta, detalle con historial
  src/features/dashboard  Panel (solo ADMIN): tarjetas y gráficas con Recharts
  src/features/admin    usuarios, catálogo, sucursales, API keys del agente, importar Excel, guía y botones de Captura LHG
packages/shared  enums, etiquetas en español, schemas zod, helpers de identificadores
scripts/         dev-certs.ps1 (HTTPS local con mkcert) · instalador/ (copia local en Windows: instalar, abrir y actualizar)
deploy/local/    https.conf de nginx para la copia local (lo monta docker-compose.local.yml)
agent/           agente MikroTik en Python (netstock_agent/, tests/, config.example.yaml, iniciar.bat)
docs/            DEVELOPMENT.md (dev, tests, celular), DEPLOY.md (Neon + Render + Vercel), INSTALAR-LOCAL.md, screenshots/
.github/         ci.yml (lint, tests, e2e, build, pytest, imágenes Docker) y keep-alive.yml (ping a la demo)
render.yaml      Blueprint de Render · apps/web/vercel.json (rewrite /api y cabeceras de seguridad)
```

## Comandos

```powershell
npm install              # instala todo y compila packages/shared
npm run db:up            # PostgreSQL en Docker (puerto 5433)
npm run db:migrate       # migraciones (dev)
npm run db:seed          # sucursal, catálogo, admin y técnico de prueba
npm run db:seed:demo     # usuario demo (solo lectura) + ~200 equipos de ejemplo (pide SEED_DEMO_PASSWORD)
# DEMO_CLEANUP=true + seed: borra los datos demo (nunca junto con DEMO_SEED=true)
npm run dev              # API :3000 + web :5173 (HTTPS si existe apps/web/certs)
npm run certs            # certificado HTTPS local para probar en la WiFi
npm run tunnel           # túnel de Cloudflare a npm run dev (redes con aislamiento de clientes)
cd agent; .venv\Scripts\python -m pytest     # tests del agente (crear .venv: ver agent/README.md)
npm run lint; npm run typecheck; npm test; npm run build
npm run test:e2e         # API contra PostgreSQL real (crea y migra netstock_test; nunca toca la base de dev)
npm run test:cov -w @netstock/api   # cobertura (apps/api/coverage)
docker compose up -d --build   # stack completo en http://localhost:8088
```

Para probar la IA hace falta al menos `GEMINI_API_KEY` o `GROQ_API_KEY` en `.env` (reiniciar `npm run dev`).
Los nombres de modelo por defecto se revisaron en dic-2026; si un proveedor responde 404/400 por modelo, cambiar
`GEMINI_MODEL` / `GROQ_MODEL`. El puerto 3001 de la PC ya está ocupado por otro programa.
El agente usa el UDP 5678: Winbox no puede estar abierto a la vez. Python 3.14 en la PC del usuario.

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

### ✅ Fase 2 — IA de visión como respaldo (terminada)

- **API:** `POST /api/vision/extract` (multipart, campo `image`, máx 5 MB, bytes mágicos) y `GET /api/vision/status`.
  - `VisionProvider` con `GeminiProvider`, `GroqProvider` y `OpenRouterProvider` (Groq y OpenRouter comparten la
    clase OpenAI-compatible). Se eligen con `VISION_PROVIDER` / `VISION_FALLBACK_PROVIDER`; modelo por `*_MODEL`.
  - Si el principal falla por lo que sea (429, 5xx, timeout, red, JSON inválido) se intenta el de respaldo.
    Sin key en ningún proveedor → 503 `VISION_DISABLED`; ambos fallan → 503 `VISION_UNAVAILABLE`.
  - La respuesta del modelo se valida con zod (`parseVisionResponse` en shared): MAC normalizada, serial no vacío,
    GPON SN con formato; lo que no cumple o el modelo marca como dudoso vuelve con `confidence: "low"`.
    Una respuesta válida con campos dudosos **no** dispara el fallback (lo revisa el técnico).
  - Marca/modelo leídos se buscan en el catálogo (nombre o alias, `matchCatalog`); si no coinciden → `low`.
  - Límite por usuario (`VISION_RATE_PER_MINUTE`/`_PER_DAY`, 5/min y 60/día) → 429 `VISION_RATE_LIMIT`.
  - Tabla `VisionRequest`: una fila por intento (proveedor, modelo, ms, éxito, fallback, status HTTP, error,
    campos dudosos). Además una línea `[Vision] provider=… latency=…ms` en el log.
- **Web:** en Escanear, "Leer con IA" (solo si `/vision/status` dice `enabled`): foto → compresión → API →
  mismo flujo que el escáner (serial existente abre el detalle; si no, formulario). Campos dudosos en amarillo
  con aviso arriba; se quitan al editarlos. La foto de la etiqueta se ofrece como foto del equipo (casilla).
  El almacenamiento sigue detrás de `StorageService` (disco local; S3/R2 = otra implementación).
- **Tests:** shared 29, api 33, web 7.

### ✅ Fase 3 — Agente MikroTik (terminada)

- **API:** tabla `AgentKey` (hash SHA-256, prefijo visible, sucursal opcional, último uso, revocada).
  - Admin: `GET/POST /api/agent-keys`, `DELETE /api/agent-keys/:id` (revoca). La key completa solo sale al crearla.
  - Agente (`@Public()` + `AgentKeyGuard`, header `X-Agent-Key`): `GET /api/agent/ping`, `POST /api/agent/devices`.
    El JWT de usuario no sirve en rutas del agente y la key no sirve en rutas de usuario.
  - Upsert: busca por serial → serial provisional `SIN-SN-<MAC>` → (si no trae serial) último equipo con esa MAC.
    Crear/actualizar pasa por `DevicesService`, así que queda en el historial con actor `agent:<nombre de la key>`.
    `detectedAt` (hora de detección, útil para la cola) se usa como fecha del evento.
  - Modelo desconocido → se crea solo bajo la marca MikroTik (tipo Router/Antena, alias = board) y se anota.
  - Sucursal por código; si la key está limitada a una sucursal, otra → 403.
  - `Device` ganó `firmware` (versión de RouterOS) e `identity`; la lista filtra por `source`.
- **Agente (`agent/`):** MNDP (`mndp.py`), lectura API/SSH con varias credenciales (`routeros.py`), IP temporal
  `/30` con `netsh` (`network.py`), cola SQLite con backoff (`send_queue.py`), cliente HTTP (`api_client.py`),
  lógica de duplicados/Netinstall (`core.py`), `config.yaml` (ignorado) y modos `--excel`, `--interactive`,
  `--retry-failed`. Estados en inglés (`NEEDS_NETINSTALL`), ruta `/api/agent/devices` (código en inglés).
- **Web:** insignia de origen en lista y detalle, filtro por origen, aviso de serial provisional, firmware e
  identity en el detalle, pestaña Admin → Agentes (crear/copiar una vez/revocar).
- **Tests:** shared 29, api 48, web 7, agente 44 (pytest).

### ✅ Fase 4 — Panel, historial y exportación (terminada)

- **Historial:** `DeviceEvent` ganó `source` (BARCODE, MANUAL, AI_VISION, AGENT; la migración rellena los
  eventos viejos). El cliente manda `source` al actualizar (el detalle abierto desde el escáner registra BARCODE o
  AI_VISION). La línea de tiempo muestra insignia de origen, icono de agente y nombres de modelo y sucursal en vez
  de ids (`names` en el evento).
- **Panel (`/dashboard`, solo ADMIN, ancho de PC):** `GET /api/stats?from&to&branchId&bucket=day|week`.
  - Tarjetas: total, recuperados, dañados, requieren Netinstall, registrados este mes. "Este mes" respeta la
    sucursal pero no el rango de fechas.
  - Gráficas: estado (colores de estado), marca, top 10 modelos, sucursal, registros por día o semana (relleno con
    ceros; mínimo 30 días o 12 semanas si no hay fecha inicial; máximo 400 puntos) y tasa de recuperación por marca.
  - Filtros en la URL (rangos rápidos, fechas, sucursal, día/semana). Cada tarjeta alterna gráfica/tabla.
- **Excel:** `GET /api/devices/export` con los filtros de la lista (sin paginar), columnas Fecha, Sucursal, Marca,
  Modelo, Serial, MAC, Estado, Origen, Técnico, Notas. Técnico = quien lo registró o `Agente: <key>`. Fecha en
  hora local. Encabezado en negritas, autofiltro, fila fija y anchos ajustados. Más de 50 000 → 413
  `EXPORT_TOO_LARGE`. El conteo va en `X-Export-Count`.
- **Búsqueda:** botón de cámara en la lista; un serial registrado abre su ficha, cualquier otro código se busca.
  La búsqueda encuentra la MAC escrita sin separadores o con guiones.
- **Usuarios:** `lastLoginAt` (se actualiza al iniciar sesión y al renovarla) como "Último acceso" en Admin.
- **Tests:** shared 29, api 66, web 7, agente 44 (pytest).

### ✅ Fase 5 — Calidad, CI y preparación del deploy (terminada)

- **Tests:** unitarios nuevos (usuarios, API keys, guards JWT/roles, límite de IA, filtro de errores, bytes
  mágicos, env, rotación y reuso del refresh token, alta/borrado/foto de equipos) con cobertura v8
  (auth 98 %, visión 97 %, agente 89 %, equipos 83 %). **E2E** con Supertest contra PostgreSQL real: login → alta →
  duplicado 409 → cambio de estado → historial → Excel → panel, matriz de permisos (técnico 403 en rutas de admin,
  demo 403 `READ_ONLY` en escrituras), cookie del refresh, uploads falsos (415) y cabeceras de seguridad.
- **Lint:** `eslint-plugin-react-hooks` (reglas del React Compiler) y `react-refresh` en la web; 0 warnings
  (`--max-warnings 0` en CI). Se corrigieron refs en render, `setState` en efectos, `watch` → `useWatch` y el debounce
  de búsqueda (ahora en el handler, sin dependencias ocultas).
- **Seguridad:** `CORS_ORIGINS` (cerrado por defecto), `TRUST_PROXY` configurable, `SWAGGER_ENABLED`, CSP,
  `Permissions-Policy` y demás cabeceras en nginx (`security-headers.inc`) y Vercel. La API usa `PORT` si el host
  lo inyecta.
- **Rol `VIEWER`:** guard global (solo GET/HEAD/OPTIONS; ve rutas de ADMIN), la web oculta editar, estado, foto,
  "Nuevo" y "Leer con IA", y muestra un aviso de cuenta demo. `canSeeAdmin` / `readOnly` en `useAuth`.
- **Seed demo** (`prisma/demo.ts`, determinista e idempotente): usuario `demo`, sucursal Culiacán, 3 técnicos
  (contraseña aleatoria), 200 equipos en 90 días con historial, todos los estados y orígenes.
- **Docker:** API en 3 etapas (build, deps de producción, runtime con `dist` + `prisma`), no-root, `tini`; migraciones
  y seed al arrancar. La imagen sigue en ~865 MB: casi todo es el CLI de Prisma (para `migrate deploy`).
- **CI/CD:** `ci.yml` (formato, lint, typecheck, unitarios + cobertura, e2e con servicio postgres, build, pytest,
  build de imágenes) y `keep-alive.yml` (variable `DEMO_API_URL`). README nuevo con badge, Mermaid y decisiones.
- **Tests:** shared 29, api 102 + 28 e2e, web 7, agente 44 (pytest).

### ✅ Deploy (hecho)

- Web: <https://netstock-alpha.vercel.app> (Vercel, Root Directory `apps/web`). API:
  <https://netstock-api-kdrk.onrender.com> (Render Blueprint, plan free). Base: Neon (conexión directa, Oregon).
- Usuarios en producción: `admin` (contraseña de `SEED_ADMIN_PASSWORD`, solo al crearlo). La cuenta `demo` y los
  datos de ejemplo se quitaron en la fase 6 (van a subirse equipos reales). Variable de repo `DEMO_API_URL`
  configurada para `keep-alive.yml`.
- Inventario real importado el 10-dic-2026 desde Admin → Importar: 171 MikroTik (9 modelos creados al importar) y
  57 ONUs Cdata/Tenda de la sucursal Yécora.
- Lecciones: la cadena de Neon va en formato "Connection string" (el formato .env da P1013); en Render guardar con
  "Save, rebuild, and deploy"; la cadena de proxies se midió con un endpoint temporal (ya quitado) → `TRUST_PROXY=4`.

### ✅ Fase 6 — Importar el Excel del taller y producción privada (terminada)

- **Producción sin demo:** `DEMO_CLEANUP=true` hace que el seed borre los equipos de los técnicos demo y del agente
  demo, los técnicos, el usuario de solo lectura y la sucursal Culiacán si queda vacía (`removeDemo` en
  `prisma/demo.ts`). Ya corrió en producción el 10-dic-2026; `render.yaml` quedó con `DEMO_SEED=false`,
  `DEMO_CLEANUP=false`, `SWAGGER_ENABLED=false` y sin variables `SEED_DEMO_*`.
- **Estado nuevo `IN_REVIEW`** ("En revisión", violeta; migración `in_review_status`): "En evaluación",
  "A reparación" y las filas importadas sin estatus. "Para piezas" se importa como Reciclaje electrónico.
- **Origen `IMPORT`** ("Excel") en `CaptureSource` (migración `import_source`), insignia en la web.
- **API (solo ADMIN):** `POST /api/import/devices/preview` (no escribe) y `POST /api/import/devices` (multipart
  `file` + `branchId` opcional para filas sin sucursal + `createModelsBrandId` opcional).
  - Busca la fila de encabezados en las primeras 15 filas de cada hoja y reconoce sinónimos (Fecha revisión,
    Sucursal Origen, Numero Serie, MAC Addres, PON S/N, Marca ONU, Modelo, Estatus Inicial/Final, Observaciones,
    Potencia recibida…). Probado con los dos Excel reales: MikroTik (una hoja por modelo) y ONUs (una hoja por día
    llamada `2026-12-01`, sin columna de fecha). También lee el Excel que exporta NetStock.
  - Modelo: columna Modelo o el **nombre de la hoja** (no si es fecha u "Hoja1"). Coincidencia **exacta** con el
    nombre o un alias (`findModel`, sin espacios/guiones: "Disc5nD" = "Disc-5nD"); "LHG 5 ac" no es "LHG 5". Una
    marca con un solo modelo (ONU genérica) no necesita modelo. Con "Crear los modelos que falten" (marca elegida,
    MikroTik por defecto) los que no existen se crean en la misma transacción con el tipo habitual de la marca.
  - Estado por palabras ("recuperado", "no funciona" → Dañado, "reciclaje"/"para piezas" → Reciclaje, "en
    evaluación"/"a reparación" → En revisión); el texto original queda en la nota si no coincide con la etiqueta.
    MAC tomada de Observaciones ("E01 AA:BB:…") si no hay columna MAC; la potencia va a la nota. Fecha en
    `APP_TIME_ZONE`; solo fecha → mediodía local; fechas futuras son error.
  - Resultado por fila: NEW, EXISTS (serial ya en la base), ERROR (modelo/sucursal/estado desconocido, serial
    repetido en el archivo) o SKIPPED (sin serial ni MAC). Solo MAC → serial provisional `SIN-SN-<MAC>`.
  - Máx. 5000 filas (413 `IMPORT_TOO_LARGE`), archivo no xlsx → 400 `IMPORT_BAD_FILE`. Se escribe en una transacción
    (`createManyAndReturn` + `skipDuplicates` en bloques de 500) con evento CREATED fechado con la fecha del Excel.
- **Web:** Admin → Importar (oculto para solo lectura): sucursal por defecto, casilla "Crear en el catálogo los
  modelos que falten" + marca, vista previa automática, filtros por resultado con conteo, confirmación y enlace a
  `/devices?source=IMPORT`.
- **Admin → Captura LHG:** guía paso a paso del programa de captura de seriales del taller (carpeta `Seriales LHG`:
  instalar.bat, calibrar.bat, correr.bat, carpeta `fotos`) y botones Instalar / Calibrar / Abrir captura / Abrir
  carpeta. La pestaña genera `botones-captura-lhg.reg` (UTF-16, HKCU, sin administrador) con la carpeta que escribe
  el admin (validada: sin `" % ^ ! & | < >`); cada esquema `netstock-lhg-<acción>:` corre `cmd.exe /d /c call
"<carpeta>\<bat>"` y no lee la URL. Fuera de Windows los botones se desactivan. También hay `.reg` para quitarlos.
- **Tests:** shared 29, api 131 + 32 e2e, web 14, agente 44 (pytest).

### ✅ Copia local para el encargado (terminada)

- **Instalador** `scripts/instalador/instalar-netstock.bat` (se eleva a admin) → `instalar-netstock.ps1` +
  `netstock-comun.ps1` (PowerShell 5.1, archivos con BOM por los acentos). Se puede volver a correr: salta lo hecho y
  actualiza (`git pull --ff-only`). Pasos: winget (Git, Docker Desktop, mkcert) → clon en `C:\NetStock` → WSL (si
  hay que reiniciar deja un `RunOnce` que apunta a la copia en `C:\NetStock`) → espera a Docker → `.env` desde
  `.env.example` con secretos al azar, admin que se teclea (valores con comillas simples por la interpolación de
  Compose), `NODE_ENV=production`, Swagger apagado y `COMPOSE_FILE=docker-compose.yml;docker-compose.local.yml` →
  `mkcert -install` + certificado para localhost, el nombre de la PC y las IP con puerta de enlace → regla de
  firewall (TCP 8443, privada/dominio) y oferta de marcar la red como privada → `docker compose up -d --build` →
  accesos directos en el escritorio (NetStock y el `.crt` para el celular).
- **`actualizar-netstock.bat`** (acceso directo "Actualizar NetStock", sin admin; también corre desde una USB y
  actualiza `C:\NetStock`): `git fetch` → si hay versión nueva, `pg_dump` a `respaldos/` (últimos 10, con `cmd /c`
  para no re-codificar bytes) → `git pull --ff-only` → `docker compose up -d --build`; si la construcción falla,
  `git reset --hard` a la versión anterior y la vuelve a levantar. El `.bat` va en un bloque `( … )` porque `git pull`
  lo reemplaza mientras corre.
- **`abrir-netstock.bat`** (acceso directo, sin admin): arranca Docker Desktop, renueva el certificado si cambió la
  IP (`certs/local/ips.txt`), `docker compose up -d`, abre el navegador y muestra la dirección para el celular.
- **nginx:** el cuerpo del server pasó a `apps/web/nginx-locations.inc` (puerto 80 y `deploy/local/https.conf`, 443).
  El override publica 443 en la LAN, el 80 solo en `127.0.0.1` (`ports: !override`) y sirve la CA en
  `/certificado/netstock-ca.crt`. Probado en esta PC: certificado válido por IP, cookie `Secure`, contexto seguro.
- **Guía:** `docs/INSTALAR-LOCAL.md` (requisitos, instalar, certificado en Android/iPhone, uso diario, importar,
  actualizar, respaldo con `pg_dump`, problemas).
- **Probado en la PC del encargado (dic-2026):** `wsl --install` falló con "Error catastrófico" y `wsl.exe` mostraba
  un "presione una tecla" invisible; ahora se activan las funciones con `dism`, se instala `Microsoft.WSL` con winget
  y WSL se detecta por `C:\Program Files\WSL` (marcador `.wsl-install-attempted` para no reiniciar en bucle). La
  consola desactiva QuickEdit (un clic pausaba el instalador).

### ✅ Borrar registros sin uso y ajustes para celular (terminado)

- **Borrar (solo ADMIN):** `DELETE /api/branches/:id`, `/api/users/:id`, `/api/catalog/brands/:id` (con sus modelos)
  y `/api/catalog/models/:id`. Solo si nada los usa; si no, 409 `IN_USE` con el mensaje "La sucursal tiene 54 equipos
  y 2 usuarios: desactívala…" (`assertUnused` + `describeUsage` en shared). Un usuario con equipos o movimientos en
  el historial no se borra (el historial conserva su nombre) y el admin no puede borrarse a sí mismo.
- Las listas de admin traen `usage` (conteos): la web muestra "54 equipos y 2 usuarios" o "Sin uso" y el botón
  Borrar (con confirmación) solo cuando no hay uso.
- **Celular:** fechas sin desbordarse en iOS, filtros con etiqueta arriba y "Todos", "← Equipos" en el detalle
  (regresa con filtros si vino de la lista), última tarjeta del Panel a todo el ancho y espacio para la barra del
  iPhone. **Bug corregido:** el `<select>` de sucursal (y el de modelo al editar) mostraba la primera opción mientras
  el formulario guardaba otra; ahora se reaplica el valor cuando llegan las opciones.
- **Tests:** shared 31, api 134 + 40 e2e, web 14, agente 44 (pytest).

### ✅ Rediseño visual de la web (rama `redesign/web`)

- Tokens en `apps/web/src/index.css` (`@theme`): base grafito (`bg`, `surface`, `surface-2/3`, `border`,
  `border-field`, `text`, `text-muted`, `text-subtle`), `brand` cian (con alias `brand-*`), `danger-solid`, `warn`,
  radios 6/10/14 px y la utilidad `serial` (mono con cero tachado). Fuentes del sistema (sin Inter).
- **Una sola fuente de color por estado:** `components/status-colors.ts` (clases, hex para Recharts e ícono). Los
  orígenes son neutros: el color solo significa estado. Campo dudoso de IA con borde punteado y "Revisar".
- `buttonClass()` en `components/button-styles.ts` (44/52 px) también para los `<Link>`; todo lo táctil mide 44 px.
- Equipos: filtros en `<details>` "Filtros (n activos)", filas con franja del estado. Admin en columnas alineadas
  desde `lg` (`features/admin/AdminList.tsx`, columna de acciones de ancho fijo). Panel con control segmentado.
- Pendiente: la lista de equipos no tiene estado de error (si falla la carga dice "Aún no hay equipos").

### ⏳ Pendiente

- Tomar las capturas marcadas como "Captura pendiente" en el README (en local, con datos demo).
- Opcional: recortar la imagen de la API (quitar Prisma Studio, PGlite y los runtimes de otras bases) o correr las
  migraciones en un paso aparte.
