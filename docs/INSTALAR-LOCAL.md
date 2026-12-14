# Instalar NetStock en una PC (copia local)

Esta guía es para dejar NetStock funcionando en la computadora de una persona (por ejemplo, el encargado del
taller) y escanear equipos con su celular por la WiFi. Es una **copia aparte**: tiene su propia base de datos
en esa PC y no se sincroniza con la versión en internet.

## Qué se necesita

- Windows 10 u 11 de 64 bits, con una cuenta de **administrador**.
- 8 GB de RAM o más y unos 15 GB libres en el disco.
- Internet durante la instalación (después ya no hace falta).
- El celular y la PC en la **misma WiFi**. Algunas WiFi (de invitados, hotspots o redes públicas) no dejan que
  los equipos se vean entre sí; con esas el celular no puede entrar.

## 1. Instalar en la PC

1. Copia a una USB la carpeta `scripts\instalador` del proyecto. Basta con estos tres archivos:
   `instalar-netstock.bat`, `instalar-netstock.ps1` y `netstock-comun.ps1`.
2. En la PC, doble clic en **`instalar-netstock.bat`** y dale **Sí** al permiso de administrador.
3. El instalador hace todo solo, paso por paso:
   - Instala **Git**, **Docker Desktop** y **mkcert** (y el subsistema de Linux de Windows si falta).
   - Si Windows tiene que **reiniciar**, te pregunta. Al volver a entrar se abre solo para continuar.
   - Cuando se abre **Docker Desktop** por primera vez: dale **Accept** a sus condiciones. No hace falta crear
     cuenta de Docker (**Skip**).
   - Descarga NetStock en `C:\NetStock`.
   - Te pide el **usuario y la contraseña del administrador** de esta copia.
   - Windows pregunta si instalar un certificado ("autoridad certificadora"): dale **Sí**. Es el que permite que
     la página abra con HTTPS.
   - Si la red está marcada como **pública**, pregunta si marcarla como privada. Hazlo solo si es la WiFi del
     taller.
   - Construye y arranca NetStock. La primera vez tarda de 5 a 15 minutos.
4. Al terminar abre NetStock en el navegador y deja dos cosas en el escritorio:
   - **NetStock**: el acceso directo para el día a día.
   - **NetStock-certificado-celular.crt**: el archivo que se instala en el celular.

## 2. Preparar el celular (una sola vez)

El navegador del celular solo deja usar la cámara si la página abre con HTTPS y confía en el certificado. Por
eso el celular instala una vez el certificado de esa PC.

Pasa el archivo `NetStock-certificado-celular.crt` al celular (WhatsApp Web contigo mismo, cable USB o correo).
También se puede bajar desde el celular en `https://<dirección de la PC>:8443/certificado/netstock-ca.crt`
aceptando el aviso de seguridad.

**Android** (los nombres cambian un poco según la marca; si no lo encuentras, busca "certificado" en Ajustes):

1. El celular debe tener bloqueo de pantalla (PIN, patrón o huella).
2. **Ajustes → Seguridad y privacidad → Más ajustes de seguridad → Cifrado y credenciales → Instalar un
   certificado → Certificado de CA**.
3. Dale **Instalar de todas formas** y elige el archivo `.crt`.

**iPhone:**

1. Abre el archivo `.crt` (desde Archivos o Safari). Sale "Perfil descargado".
2. **Ajustes → Perfil descargado → Instalar**.
3. **Ajustes → General → Información → Ajustes de confianza de certificados** y activa el certificado de
   **mkcert**.

Luego abre en el celular la dirección que muestra el acceso directo, por ejemplo `https://192.168.1.50:8443`,
entra con tu usuario y, desde el menú del navegador, **Agregar a pantalla de inicio**. Queda como una app.

## 3. Uso diario

- En la PC: doble clic en **NetStock**. Arranca Docker si hace falta, abre el sistema y muestra la dirección
  para el celular. La PC tiene que estar prendida para que el celular funcione.
- Si la PC cambió de dirección en la WiFi, el acceso directo renueva el certificado solo y muestra la dirección
  nueva. El celular no tiene que instalar nada otra vez. Para que la dirección no cambie, en el módem se le puede
  reservar una IP fija a la PC (reserva DHCP).
- Para que los técnicos usen su propio celular: créales usuario en **Admin → Usuarios** e instala el certificado
  en cada celular.

## 4. Cargar el inventario

La copia arranca vacía (sucursal Los Mochis y el catálogo base). Para pasarle los equipos:

1. En la versión de internet, **Equipos → Exportar a Excel**.
2. En la copia local, **Admin → Importar**, sube ese Excel y revisa la vista previa.

Se pasa el estado actual de cada equipo; el historial completo y las fotos no.

## 5. Actualizar a una versión nueva

Doble clic en el acceso directo **Actualizar NetStock** del escritorio (no pide administrador). Hace esto:

1. Arranca Docker y revisa en GitHub si hay una versión nueva. Si no la hay, solo dice "Ya tienes la última versión".
2. **Respalda la base de datos** en `C:\NetStock\respaldos` (guarda los últimos 10) antes de tocar nada.
3. Descarga la versión nueva y la vuelve a construir (tarda unos minutos). Los cambios a la base se aplican solos.
4. Si la versión nueva no se puede construir, **regresa sola a la anterior** para que el taller siga trabajando.

Los datos, los usuarios y el certificado del celular se conservan. Después, en el celular cierra NetStock y vuelve a
abrirlo.

Si el acceso directo todavía no existe (instalaciones anteriores a dic-2026), copia a una USB
`actualizar-netstock.bat`, `actualizar-netstock.ps1` y `netstock-comun.ps1` de `scripts\instalador` y dale doble
clic a `actualizar-netstock.bat` desde la USB: actualiza `C:\NetStock` y deja el acceso directo en el escritorio.

## 6. Respaldo

Cada actualización deja un respaldo en `C:\NetStock\respaldos`. Para sacar uno a mano, en PowerShell:

```powershell
cd C:\NetStock; cmd /c "docker compose exec -T db pg_dump -U netstock netstock > respaldo-netstock.sql"
```

Guarda los respaldos fuera de la PC (USB). Exportar a Excel también sirve como respaldo rápido de la lista.

Para restaurar uno (borra lo que hay ahora y deja la base como estaba en el respaldo), en PowerShell, uno por uno
y cambiando `NOMBRE` por el del archivo:

```powershell
cd C:\NetStock; docker compose stop api
```

```powershell
'DROP DATABASE netstock WITH (FORCE); CREATE DATABASE netstock;' | docker compose exec -T db psql -U netstock -d postgres
```

```powershell
cmd /c "docker compose exec -T db psql -q -U netstock -d netstock < respaldos\NOMBRE.sql"; docker compose start api
```

## Si algo falla

| Problema                                     | Qué hacer                                                                                                                        |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| El celular no abre la página                 | Misma WiFi que la PC, PC prendida y acceso directo abierto. Si la WiFi aísla los equipos (invitados, hotspot) no va a funcionar. |
| El celular dice que la conexión no es segura | Falta instalar el certificado (paso 2) o la dirección cambió: abre el acceso directo NetStock y usa la dirección que muestra.    |
| La cámara no abre                            | Entra con `https://` (no `http://`) y dale permiso de cámara al navegador.                                                       |
| "Docker Desktop no arrancó"                  | Ábrelo desde el menú Inicio, espera a que diga _Engine running_ y vuelve a abrir NetStock. Si sigue igual, reinicia la PC.       |
| La red es pública                            | Vuelve a correr el instalador y acepta marcarla como privada (solo si es la WiFi del taller).                                    |

## Seguridad

- Los datos no salen de la PC: el celular se conecta por la WiFi, sin pasar por internet.
- Desde otros equipos de la red solo se entra por HTTPS; la versión sin cifrar (`http://localhost:8088`) solo
  abre en la misma PC.
- Protege la sesión de Windows con contraseña: ahí están la base y `C:\NetStock\.env`.
- El archivo `.crt` se puede compartir con los celulares del taller. La carpeta `mkcert` de la PC (con la llave
  del certificado) no se comparte nunca.
