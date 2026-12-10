# Desarrollo local

Requisitos: Node 22.12+, Docker Desktop y (para el agente) Python 3.12+.

```powershell
copy .env.example .env      # llena POSTGRES_PASSWORD, JWT_ACCESS_SECRET y SEED_ADMIN_PASSWORD
npm install                 # instala todo y compila packages/shared
npm run db:up               # solo PostgreSQL en Docker (puerto 5433)
npm run db:migrate          # aplica migraciones
npm run db:seed             # sucursal, catálogo, admin y técnico de prueba
npm run db:seed:demo        # opcional: usuario demo de solo lectura + ~200 equipos de ejemplo
npm run dev                 # API :3000 + web :5173 (HTTPS si existe apps/web/certs)
```

Para la lectura con IA hace falta al menos `GEMINI_API_KEY` o `GROQ_API_KEY` en `.env` (y reiniciar `npm run dev`).

## Calidad

| Comando                             | Qué hace                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `npm test`                          | Tests unitarios (Vitest) de shared, api y web                            |
| `npm run test:e2e`                  | API completa contra PostgreSQL real (base `netstock_test`, se crea sola) |
| `npm run test:cov -w @netstock/api` | Cobertura de la API (`apps/api/coverage/lcov-report/index.html`)         |
| `npm run lint`                      | ESLint (TypeScript + reglas de React Hooks) en todo el monorepo          |
| `npm run format:check`              | Prettier                                                                 |
| `npm run typecheck`                 | `tsc --noEmit` en todos los paquetes                                     |
| `npm run build`                     | Build de producción                                                      |

Agente: `cd agent; .venv\Scripts\python -m pytest` (crear el `.venv`: ver [agent/README.md](../agent/README.md)).

Los tests e2e nunca tocan tus datos: usan `TEST_DATABASE_URL` o, si no existe, tu `DATABASE_URL` con la base
renombrada a `netstock_test`, y se niegan a correr si el nombre de la base no contiene `test`.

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

## Puertos

Web Docker `8088`, web dev `5173`, API `3000`, PostgreSQL `5433` (para no chocar con un PostgreSQL instalado en
Windows en `5432`).
