# Agente MikroTik de NetStock

Detecta los MikroTik que se conectan al banco de pruebas (MNDP, lo mismo que la pestaña _Neighbors_ de Winbox),
los lee por API (8728) o SSH (22) y los registra en NetStock. Si un equipo aparece pero no se puede leer, lo registra
como **Requiere Netinstall** con la MAC y el modelo que anuncia. Si la API no responde, guarda los reportes en
`queue.db` y los reenvía solos.

## Instalación en la PC del banco de pruebas (Windows)

1. Instala Python 3.11 o más nuevo desde <https://www.python.org/downloads/> y marca **Add python.exe to PATH**.
2. Copia la carpeta `agent/` a la PC (o clona el repo).
3. En NetStock: **Admin → Agentes → Crear API key** (por ejemplo "Banco LMM", sucursal Los Mochis). Copia la key:
   solo se muestra una vez.
4. Copia `config.example.yaml` como `config.yaml` y llena:
   - `api_url`: la URL de NetStock terminada en `/api` (ej. `http://192.168.1.50:8088/api`).
   - `api_key`: la key del paso 3.
   - `branch`: código de la sucursal (ej. `LMM`).
   - `credentials`: usuario/contraseña de los equipos (se prueban en orden).
5. Cierra Winbox (usa el mismo puerto UDP 5678).
6. Doble clic en `iniciar.bat` (instala dependencias la primera vez). Si los equipos traen IP de otra red:
   clic derecho → **Ejecutar como administrador** para que el agente pueda agregar una IP temporal.
7. La primera vez Windows puede preguntar si permites a Python usar la red: permite **redes privadas**.

En consola verás, por ejemplo:

```
[10:15:02] -> Detectado RBLHG-5nD - MAC 48:8F:5A:01:02:03 - IP 192.168.88.1
[10:15:04]    Detectado LHG 5 - SN HD208A1B2C3 - enviado OK (nuevo)
```

## Opciones

```powershell
iniciar.bat --excel          # también escribe al Excel viejo (sección excel en config.yaml)
iniciar.bat --interactive    # si no lo puede leer, pide contraseña o el serial a mano
iniciar.bat --retry-failed   # reintenta reportes que la API rechazó (ej. después de corregir config)
```

## Cómo decide

- **Duplicados:** en la misma sesión cada MAC y cada serial se envía una vez. Entre sesiones, la API actualiza el
  equipo existente y agrega una entrada al historial en vez de crear otro.
- **Ilegible → Netinstall:** tras `read_attempts` intentos se envía sin serial; NetStock le pone un serial provisional
  `SIN-SN-<MAC>`. Pasados `retry_unreadable_after_seconds` lo vuelve a intentar leer; cuando lo logra (por ejemplo
  después del Netinstall) el serial real reemplaza al provisional y el historial queda completo.
- **Cola:** cada reporte se guarda en `queue.db` antes de enviarse. Sin conexión, 5xx o 429 → reintento con espera
  creciente (5 s, 10 s, 20 s… máx. 5 min). Key inválida o revocada (401/403) también se reintenta, para no perder
  nada mientras se corrige `config.yaml`. Datos rechazados (400) quedan como fallidos: `--retry-failed`.

## Desarrollo

```powershell
cd agent
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
```
