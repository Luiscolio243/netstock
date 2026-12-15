<#
.SYNOPSIS
  Updates the local NetStock to the latest version (desktop shortcut "Actualizar NetStock").

.DESCRIPTION
  1. Starts Docker Desktop if needed.
  2. Checks GitHub for a new version; if there is none, just makes sure NetStock is running.
  3. Backs up the database to C:\NetStock\respaldos (keeps the last 10) before touching anything.
  4. Downloads the new version (git pull --ff-only) and rebuilds the containers; the API applies
     the new database migrations when it starts.
  5. If the build fails, goes back to the previous version so the workshop can keep working.
  Data, the admin account and the certificate are kept. No administrator needed. It can also run
  from a USB drive: it always updates C:\NetStock.

.PARAMETER Root
  Install folder. By default the copy this script belongs to, or C:\NetStock when run from a USB drive.
#>
param([string]$Root)

. (Join-Path $PSScriptRoot 'netstock-comun.ps1')

$root = $Root
if (-not $root) {
  $root = 'C:\NetStock'
  try {
    $here = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
    if (Test-Path (Join-Path $here 'docker-compose.local.yml')) { $root = $here }
  } catch { }
}

Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '  Actualizar NetStock' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host "  Carpeta: $root"

if (-not (Test-Path (Join-Path $root '.env'))) {
  Write-Warn "No encontré NetStock instalado en $root. Para instalarlo usa instalar-netstock.bat."
  exit 1
}
# Only a copy made by instalar-netstock.bat (never a developer's checkout, which it would rebuild).
if ((Get-EnvValue $root 'COMPOSE_FILE') -notmatch 'docker-compose\.local\.yml') {
  Write-Warn "$root no es una copia local instalada con instalar-netstock.bat: no la actualizo."
  exit 1
}
$httpsPort = Get-EnvValue $root 'HTTPS_PORT' '8443'

function Invoke-Git { & $script:git -c safe.directory=* -C $root @args }
function Get-VersionDate([string]$Rev) {
  (Invoke-Native { Invoke-Git log -1 '--format=%cd' '--date=format:%d/%m/%Y %H:%M' $Rev }) | Select-Object -Last 1
}

# The desktop shortcut "Actualizar NetStock", for next time (also when run from a USB drive).
function Add-UpdateShortcut {
  $desktop = [Environment]::GetFolderPath('Desktop')
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut((Join-Path $desktop 'Actualizar NetStock.lnk'))
  $link.TargetPath = Join-Path $root 'scripts\instalador\actualizar-netstock.bat'
  $link.WorkingDirectory = $root
  $link.IconLocation = "$env:SystemRoot\System32\shell32.dll,238"
  $link.Description = 'Respalda los datos y descarga la última versión de NetStock'
  $link.Save()
}

# ---------------------------------------------------------------- 1. Docker
Write-Step 'Arrancando Docker'
if (-not (Start-DockerEngine 300)) {
  Write-Warn 'Docker Desktop no arrancó. Ábrelo desde el menú Inicio, espera a que diga "Engine running" y vuelve a intentar.'
  exit 1
}
Write-Ok 'Listo'

# ---------------------------------------------------------------- 2. New version?
Write-Step 'Buscando una versión nueva'
$script:git = Find-Git
if (-not $git) {
  Write-Warn 'No encontré Git en esta PC. Corre instalar-netstock.bat (como administrador) para reinstalarlo.'
  exit 1
}
$before = (Invoke-Native { Invoke-Git rev-parse HEAD }) | Select-Object -Last 1
Invoke-Native { Invoke-Git fetch --quiet origin } | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Warn 'No pude conectarme a GitHub. Revisa que la PC tenga internet y vuelve a intentar.'
  exit 1
}
$latest = (Invoke-Native { Invoke-Git rev-parse '@{u}' }) | Select-Object -Last 1
Write-Info "Versión instalada: $(Get-VersionDate $before)"

Push-Location $root
try {
  if ($before -eq $latest) {
    Write-Ok 'Ya tienes la última versión. No hay nada que actualizar.'
    Invoke-Native { docker compose up -d } | Out-Null
    if (-not (Test-CertificateCurrent $root)) {
      Write-Step 'La PC cambió de dirección en la red: renuevo el certificado HTTPS'
      New-NetStockCertificate $root | Out-Null
      Invoke-Native { docker compose restart web } | Out-Null
      Write-Ok 'Listo (el celular no tiene que instalar nada nuevo)'
    }
    if (Wait-NetStock $root 180) { Write-Ok 'NetStock está corriendo' }
    if (Test-Path (Join-Path $root 'scripts\instalador\actualizar-netstock.bat')) { Add-UpdateShortcut }
    exit 0
  }
  Write-Ok "Hay una versión nueva: $(Get-VersionDate $latest)"

  # -------------------------------------------------------------- 3. Backup first
  Write-Step 'Respaldando los datos antes de actualizar'
  $backupDir = Join-Path $root 'respaldos'
  New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
  $backup = Join-Path $backupDir ('netstock-{0}.sql' -f (Get-Date -Format 'yyyy-MM-dd_HHmm'))
  $pgUser = Get-EnvValue $root 'POSTGRES_USER' 'netstock'
  $pgDb = Get-EnvValue $root 'POSTGRES_DB' 'netstock'
  Invoke-Native { docker compose up -d db } | Out-Null
  $ready = $false
  for ($i = 0; $i -lt 30 -and -not $ready; $i++) {
    Invoke-Native { docker compose exec -T db pg_isready -U $pgUser -d $pgDb } | Out-Null
    $ready = ($LASTEXITCODE -eq 0)
    if (-not $ready) { Start-Sleep -Seconds 2 }
  }
  # cmd's redirection keeps the dump's bytes as they are (PowerShell 5.1 would re-encode them).
  Invoke-Native { cmd /c "docker compose exec -T db pg_dump -U $pgUser -d $pgDb > `"$backup`"" } | Out-Null
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $backup) -or (Get-Item $backup).Length -lt 1024) {
    Remove-Item $backup -Force -ErrorAction SilentlyContinue
    Write-Warn 'No pude respaldar la base de datos, así que no actualicé nada. NetStock sigue como estaba.'
    exit 1
  }
  Get-ChildItem $backupDir -Filter 'netstock-*.sql' | Sort-Object Name -Descending | Select-Object -Skip 10 |
    Remove-Item -Force
  Write-Ok "Respaldo: $backup ($([math]::Round((Get-Item $backup).Length / 1KB)) KB)"

  # -------------------------------------------------------------- 4. Download and rebuild
  Write-Step 'Descargando la versión nueva'
  $pull = Invoke-Native { Invoke-Git pull --ff-only --quiet }
  if ($LASTEXITCODE -ne 0) {
    Write-Warn 'No pude descargarla: alguien cambió archivos a mano en la carpeta de NetStock.'
    (Invoke-Native { Invoke-Git status --short }) | Select-Object -First 10 | ForEach-Object { Write-Host "      $_" }
    $pull | Select-Object -Last 5 | ForEach-Object { Write-Host "      $_" }
    Write-Warn 'NetStock sigue con la versión anterior. Mándale una foto de esto a quien te lo instaló.'
    exit 1
  }
  Write-Ok 'Listo'

  # Reload the helpers just downloaded: the IP detection may have changed in this version.
  . (Join-Path $root 'scripts\instalador\netstock-comun.ps1')
  $renewed = $false
  if (-not (Test-CertificateCurrent $root)) {
    Write-Step 'La PC cambió de dirección en la red: renuevo el certificado HTTPS'
    New-NetStockCertificate $root | Out-Null
    $renewed = $true
    Write-Ok 'Listo (el celular no tiene que instalar nada nuevo)'
  }

  Write-Step 'Construyendo NetStock (tarda unos minutos; no cierres esta ventana)'
  $ErrorActionPreference = 'Continue'
  docker compose up -d --build --remove-orphans
  $code = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'

  if ($code -ne 0) {
    Write-Warn 'La versión nueva no se pudo construir. Regreso a la anterior para que puedan seguir trabajando...'
    Invoke-Native { Invoke-Git reset --hard --quiet $before } | Out-Null
    $ErrorActionPreference = 'Continue'
    docker compose up -d --build
    $ErrorActionPreference = 'Stop'
    Write-Warn "Quedó la versión del $(Get-VersionDate $before). Tus datos están bien (respaldo en $backup)."
    Write-Warn 'Mándale una foto de esta ventana a quien te lo instaló.'
    exit 1
  }

  # nginx reads the certificate only when it starts.
  if ($renewed) { Invoke-Native { docker compose restart web } | Out-Null }

  if (-not (Wait-NetStock $root 600)) {
    Write-Warn 'NetStock se actualizó pero no responde todavía. Espera un par de minutos y abre el acceso directo NetStock.'
    Write-Warn "Si sigue sin abrir, en PowerShell: cd $root; docker compose logs --tail 50 api"
    exit 1
  }
  Write-Ok 'NetStock está corriendo'
} finally { Pop-Location }

Add-UpdateShortcut

Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host "  NetStock quedó actualizado (versión del $(Get-VersionDate HEAD))" -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green
Write-Host "  En esta PC:     https://localhost:$httpsPort"
foreach ($url in Get-PhoneUrls $httpsPort) { Write-Host "  En el celular:  $url" -ForegroundColor Yellow }
Write-Host ''
Write-Host '  En el celular cierra NetStock y vuelve a abrirlo para ver la versión nueva.'
Write-Host '  La próxima vez usa el acceso directo "Actualizar NetStock" del escritorio.'
Start-Process "https://localhost:$httpsPort"
