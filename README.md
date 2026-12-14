# NetStock

[![CI](https://github.com/Luiscolio243/netstock/actions/workflows/ci.yml/badge.svg)](https://github.com/Luiscolio243/netstock/actions/workflows/ci.yml)
![Node 22](https://img.shields.io/badge/node-22-339933?logo=node.js&logoColor=white)
![NestJS 12](https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)

**Inventario de equipos de red para el taller de recuperación de un ISP.** Los técnicos escanean la etiqueta del
equipo con el celular, registran en qué estado quedó y el sistema guarda todo el historial. Si la etiqueta no se
puede escanear, una IA de visión la lee desde una foto. Los MikroTik ni siquiera hay que escanearlos: un agente los
detecta en la red del banco de pruebas y los registra solo.

### 🔒 Despliegue

La instancia en producción (<https://netstock-alpha.vercel.app>) guarda el inventario real de la empresa, así que
**no tiene cuenta demo pública** y la documentación de la API está apagada. Para verla con datos de ejemplo,
levántala en local con `DEMO_SEED=true` (ver [Correr en local](#correr-en-local-con-docker-3-comandos)): crea un usuario de solo
lectura y ~200 equipos de los últimos 90 días.

---

## El problema

En la sucursal de Los Mochis, los equipos que se retiran de los clientes (ONUs Cdata y Tenda, antenas y routers
MikroTik como el LHG 5 o el RB951) llegan al taller para revisarse: unos se recuperan, otros necesitan Netinstall y
otros van a desecho. El registro se hacía **a mano en un Excel**:

- copiar un serial de 12 caracteres y una MAC por equipo, con errores de dedo frecuentes;
- equipos repetidos sin que nadie lo notara (el mismo serial capturado dos veces, en dos fechas);
- ningún historial: si un equipo volvía al taller, no había forma de saber qué se le hizo antes;
- reportes armados a mano para saber cuántos equipos se recuperaron en el mes.

NetStock reemplaza ese Excel por una **PWA mobile-first** que vive en el celular del técnico, un **panel** para el
administrador y un **agente** que automatiza la captura de los MikroTik.

## Funciones principales

### Escaneo de etiquetas con la cámara

El escáner lee **todos los códigos de la etiqueta** a la vez y sugiere cuál es el S/N, la MAC y el GPON SN; el
técnico solo confirma. Si el serial ya existe, abre directamente la ficha del equipo para actualizar su estado.
Funciona sin internet (el decodificador ZXing en WebAssembly queda en caché).

> 📸 **Captura pendiente:** `docs/screenshots/01-escaner.gif`

<!-- ![Escáner de etiquetas](docs/screenshots/01-escaner.gif) -->

### Lectura con IA como respaldo

Para etiquetas dañadas o sin código de barras: una foto → la API la manda a un modelo de visión (Gemini, con Groq de
respaldo) → el formulario llega lleno. Los campos dudosos se marcan en amarillo para que el técnico los revise.

> 📸 **Captura pendiente:** `docs/screenshots/02-lectura-ia.png`

<!-- ![Lectura con IA](docs/screenshots/02-lectura-ia.png) -->

### Ficha del equipo con historial

Cada cambio queda registrado: quién, cuándo, de qué estado a cuál, qué campos cambiaron y desde dónde (escáner,
formulario, IA o agente).

> 📸 **Captura pendiente:** `docs/screenshots/03-historial.png`

<!-- ![Historial del equipo](docs/screenshots/03-historial.png) -->

### Lista, búsqueda y exportación a Excel

Filtros por texto, estado, marca, modelo, sucursal, origen y fechas. Se puede buscar escaneando un código, y la
lista filtrada se exporta a un `.xlsx` real (encabezados, autofiltro y fechas en hora local).

> 📸 **Captura pendiente:** `docs/screenshots/04-lista.png`

<!-- ![Lista de equipos](docs/screenshots/04-lista.png) -->

### Importar el Excel del taller

El historial que ya existía en Excel no se pierde: en **Admin → Importar** se sube el `.xlsx` y se ve una vista
previa fila por fila (nuevo, ya registrado, sin serial o con error y por qué) antes de guardar nada. Reconoce las
columnas de los Excel del taller (una hoja por modelo de MikroTik, o una hoja por día de revisión de ONUs con MAC,
PON S/N y potencia) y las del Excel que exporta NetStock; el modelo sale de la columna Modelo o del nombre de la
hoja, y los modelos que falten se pueden crear en el catálogo en el mismo paso. Las filas sin estatus quedan
"En revisión".
Los equipos importados conservan su fecha original y quedan con el origen "Excel" en el historial.

**Admin → Captura LHG** junta el paso a paso del programa de captura de seriales del taller (instalar, calibrar,
capturar, fotos de equipos que no prenden, importar) y botones que lo abren en la laptop. Una página web no puede
abrir programas, así que la pestaña genera un `.reg` que registra en Windows (solo para el usuario, sin
administrador) cuatro esquemas `netstock-lhg-*:`; cada uno corre un `.bat` fijo y no recibe parámetros de la URL.

### Panel para el administrador

Totales, equipos por estado, marca, modelo y sucursal, registros por día o semana y tasa de recuperación por marca.
Todo se agrega en PostgreSQL: el navegador nunca descarga los equipos para graficar.

> 📸 **Captura pendiente:** `docs/screenshots/05-panel.png`

<!-- ![Panel](docs/screenshots/05-panel.png) -->

### Agente MikroTik

Un programa en Python que corre en la PC del banco de pruebas: descubre los MikroTik conectados (MNDP), entra por
API o SSH, lee serial, modelo, MAC y versión de RouterOS, y los manda a la API. Si no puede entrar, el equipo queda
como "Requiere Netinstall". Detalles en [agent/README.md](agent/README.md).

> 📸 **Captura pendiente:** `docs/screenshots/06-agente.png`

<!-- ![Agente MikroTik](docs/screenshots/06-agente.png) -->

## Arquitectura

```mermaid
flowchart LR
    subgraph taller["Taller"]
        tecnico["Técnico<br/>(celular)"]
        admin["Administrador<br/>(PC)"]
        mikrotik[("Equipos<br/>MikroTik")]
        subgraph banco["PC del banco de pruebas"]
            agente["Agente Python<br/>MNDP + API/SSH"]
            cola[("Cola SQLite<br/>write-ahead")]
        end
    end

    subgraph web["Vercel (o nginx en Docker)"]
        pwa["PWA React<br/>BarcodeDetector + ZXing WASM<br/>Service Worker"]
    end

    subgraph api["Render (Docker)"]
        nest["API NestJS<br/>JWT + roles + rate limit"]
        vision["VisionService<br/>adaptador de proveedores"]
        storage["StorageService<br/>fotos"]
    end

    db[("PostgreSQL<br/>Neon")]
    gemini{{"Gemini<br/>(principal)"}}
    groq{{"Groq<br/>(respaldo)"}}

    tecnico --> pwa
    admin --> pwa
    pwa -- "/api (mismo origen)" --> nest
    nest --> db
    nest --> storage
    nest --> vision
    vision --> gemini
    vision -. "si falla" .-> groq
    mikrotik -- "MNDP UDP 5678" --> agente
    agente -- "API / SSH" --> mikrotik
    agente --> cola
    cola -- "X-Agent-Key + reintentos" --> nest
```

La web y la API se sirven bajo **el mismo dominio** (nginx en Docker, el proxy de Vite en desarrollo y un _rewrite_
de Vercel en producción). Así la cookie del refresh token puede ser `SameSite=Strict` y CORS queda cerrado.

## Stack

| Capa         | Tecnología                                                                           |
| ------------ | ------------------------------------------------------------------------------------ |
| API          | NestJS 12 (ESM) · TypeScript · Prisma 7 · PostgreSQL 17 · Swagger · exceljs          |
| Web          | React 19 · Vite 8 · Tailwind CSS 4 · TanStack Query · React Hook Form · Recharts     |
| PWA          | vite-plugin-pwa (Workbox) · `BarcodeDetector` nativo + ponyfill ZXing WebAssembly    |
| Compartido   | `packages/shared`: enums, etiquetas en español, schemas **zod** usados por API y web |
| IA de visión | Gemini y Groq (también OpenRouter) con `fetch` directo, sin SDKs                     |
| Agente       | Python 3 · librouteros · paramiko · SQLite (stdlib) · pytest                         |
| Calidad      | Vitest · Supertest · ESLint · Prettier · GitHub Actions                              |
| Infra        | Docker multi-stage · Docker Compose · Render · Neon · Vercel                         |

## Decisiones técnicas

**Código de barras primero, IA como respaldo.** Leer un código de barras es instantáneo, gratis, exacto y funciona
sin internet; un modelo de visión tarda segundos, tiene cuota y puede equivocarse en un carácter. Por eso el
escáner es el camino normal y la IA solo entra cuando la etiqueta está rota o borrosa. Además, la respuesta de la IA
nunca se guarda directo: se valida con zod (formato de MAC, GPON SN, serial), se cruza con el catálogo, y lo
dudoso se marca para que el técnico lo confirme.

**Adaptador de proveedores de IA.** Los modelos gratuitos cambian de nombre, de cuota y de disponibilidad cada pocos
meses. `VisionService` habla con una interfaz `VisionProvider`, y cada proveedor (Gemini, Groq, OpenRouter) es una
clase con `fetch` directo. Cambiar de proveedor o de modelo es editar `.env`, no código. Si el principal responde
429, 5xx, tarda demasiado o devuelve JSON inválido, se intenta el de respaldo, y cada intento queda en la tabla
`VisionRequest` (proveedor, modelo, latencia, error) para saber qué tan bien funciona cada uno.

**Cola local en el agente.** La PC del banco de pruebas cambia su IP para hablar con cada MikroTik, la red del taller
no es estable y la API puede estar dormida (plan gratuito). El agente guarda cada lectura en SQLite **antes** de
intentar enviarla (_write-ahead_) y reintenta con _backoff_; si la API responde un error de validación, la lectura se
aparta para revisarla. Así no se pierde un equipo ya diagnosticado aunque se caiga la red o se cierre el programa.

Otras decisiones:

- **zod compartido** entre API y web: las mismas reglas validan el formulario y el endpoint, y generan el esquema
  de Swagger (`z.toJSONSchema`).
- **Serial único con 409 útil:** un duplicado responde `DEVICE_EXISTS` con el equipo existente, y la web abre su
  ficha en vez de mostrar un error.
- **Serial provisional `SIN-SN-<MAC>`** para equipos sin serial legible; el agente lo reemplaza cuando lee el real.
- **Estadísticas en la base de datos** (`groupBy` + `date_trunc` en la zona horaria del taller): un registro de las
  6 p. m. no cae en el día siguiente por estar en UTC.
- **El catálogo es dato, no código:** agregar una marca o modelo nuevo se hace desde Admin.

## Seguridad

- Contraseñas con **argon2id**. Login limitado a 5 intentos por minuto por IP y 10 por usuario (aunque alguien
  falsifique su IP); mensaje de error que no revela si el usuario existe.
- **Access JWT** de 15 minutos en memoria + **refresh token rotativo** en cookie `httpOnly`, `SameSite=Strict`, con
  detección de reuso (si un token ya rotado se vuelve a usar, se cierran todas las sesiones del usuario).
- **Roles** con un guard global: ADMIN, Técnico y Solo lectura (demo). Un técnico recibe 403 en usuarios,
  catálogo, API keys, panel y borrado; la cuenta demo recibe 403 en cualquier escritura.
- **helmet** en la API, **CSP** y `Permissions-Policy` (cámara solo para el propio sitio) en la web, **CORS cerrado**
  por defecto (lista blanca `CORS_ORIGINS`) y `trust proxy` explícito para que nadie falsifique su IP.
- **Uploads** validados por tamaño y por _bytes mágicos_ (un `.php` renombrado a `.jpg` se rechaza).
- **API keys del agente** de 256 bits; solo se guarda su SHA-256 y se muestran una sola vez.
- Los errores internos nunca devuelven detalles (ni cadenas de conexión) al cliente.
- Secretos solo en variables de entorno; la API no arranca con un `JWT_ACCESS_SECRET` corto.

Límites conocidos: al desactivar un usuario sus sesiones se revocan al instante, pero un access token ya emitido
sigue valiendo hasta 15 minutos. En el plan gratuito de Render, las fotos subidas se pierden al reiniciar (disco efímero de Render; en
producción `StorageService` se cambiaría por S3/R2).

## Calidad y CI

| Suite                       | Tests | Qué cubre                                                                      |
| --------------------------- | ----: | ------------------------------------------------------------------------------ |
| API unitarios (Vitest)      |   134 | Equipos, auth, visión, agente, usuarios, guards, panel, Excel, importación     |
| API e2e (Supertest + PG 17) |    40 | Login → alta → duplicado 409 → historial → importación → borrado; permisos     |
| Shared                      |    31 | Normalización de MAC/serial/GPON, clasificación de códigos, respuesta de la IA |
| Web                         |    14 | Asignación de códigos escaneados y `.reg` de los botones de Captura LHG        |
| Agente (pytest)             |    44 | MNDP, cola SQLite, reintentos, duplicados, Netinstall                          |

En cada push y pull request, [GitHub Actions](.github/workflows/ci.yml) corre: formato, ESLint sin warnings,
typecheck, tests unitarios con cobertura, e2e contra un PostgreSQL real, build de producción, pytest del agente y
el build de las dos imágenes Docker.

## Correr en local con Docker (3 comandos)

Requisitos: Git y Docker Desktop.

```bash
git clone https://github.com/Luiscolio243/netstock.git && cd netstock
cp .env.example .env   # llena POSTGRES_PASSWORD, JWT_ACCESS_SECRET y SEED_ADMIN_PASSWORD
docker compose up -d --build
```

Abre <http://localhost:8088> (documentación de la API en <http://localhost:8088/api/docs>) y entra con el usuario
de `SEED_ADMIN_USERNAME`. Las migraciones y el seed corren solos al arrancar. Para cargar los datos de ejemplo,
pon `DEMO_SEED=true` y `SEED_DEMO_PASSWORD` en `.env` antes del último comando.

Modo desarrollo (hot reload), tests y cómo probar en el celular: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
Despliegue gratuito paso a paso: [docs/DEPLOY.md](docs/DEPLOY.md).

### Copia local para una PC del taller, con celulares por WiFi

`scripts\instalador\instalar-netstock.bat` instala todo en Windows con doble clic: Git, Docker Desktop y mkcert
(winget), descarga el proyecto en `C:\NetStock`, genera `.env` con secretos al azar, crea una autoridad
certificadora local y el certificado para las IP de la PC, abre el puerto en el firewall (solo redes privadas) y
arranca el stack con `docker-compose.local.yml`: HTTPS en el puerto 8443 para los celulares (la cámara lo exige) y
HTTP solo en `127.0.0.1`. El acceso directo **NetStock** renueva el certificado si la PC cambió de IP y **Actualizar
NetStock** respalda la base, descarga la última versión y la reconstruye (si falla, regresa a la anterior). Guía para el
encargado, con los pasos para instalar el certificado en Android y iPhone: [docs/INSTALAR-LOCAL.md](docs/INSTALAR-LOCAL.md).

## Estructura

```
apps/api         API REST: NestJS + Prisma (auth, devices, catalog, vision, agent, stats, users…)
  prisma/        schema, migraciones, seed idempotente y datos demo
  test/          e2e contra PostgreSQL real
apps/web         PWA: React + Vite (scan, devices, dashboard, admin)
packages/shared  schemas zod, enums, etiquetas y helpers de identificadores
agent/           agente MikroTik en Python, con su cola offline y tests
scripts/         certificados de desarrollo e instalador local para Windows (scripts/instalador)
deploy/local/    HTTPS de nginx para la copia local (docker-compose.local.yml)
.github/         CI y keep-alive de la API en Render
render.yaml      Blueprint de Render (API)  ·  apps/web/vercel.json (web)
```

## Autor

Hecho por [@Luiscolio243](https://github.com/Luiscolio243).
