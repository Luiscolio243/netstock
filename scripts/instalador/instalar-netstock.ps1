<#
.SYNOPSIS
  Installs (or updates) a local copy of NetStock on this PC, usable from phones on the same WiFi.

.DESCRIPTION
  Run it with instalar-netstock.bat (asks for administrator). It can be run again at any time:
  it skips what is already done, so the same file also updates NetStock to the latest version.

    1. Installs Git, Docker Desktop and mkcert with winget (and WSL if Windows lacks it).
    2. Downloads NetStock into C:\NetStock (or updates it).
    3. Creates .env with random secrets and the administrator the user types.
    4. Creates the local certificate authority and the HTTPS certificate for this PC's IPs.
    5. Opens the HTTPS port in the Windows firewall (private networks only).
    6. Builds and starts the containers, and leaves "NetStock" shortcuts on the desktop.

  Nothing leaves this PC: the database lives in Docker on this PC and the phones connect over the WiFi.
#>
param(
  [string]$Folder = 'C:\NetStock',
  [string]$Repo = 'https://github.com/Luiscolio243/netstock.git'
)

. (Join-Path $PSScriptRoot 'netstock-comun.ps1')

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Warn 'Abre instalar-netstock.bat (pide permisos de administrador); no corras este archivo directo.'
  exit 1
}

# A click inside the console window (QuickEdit) pauses the script until Esc is pressed: turn it off.
try {
  Add-Type -Namespace NetStock -Name ConsoleMode -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern IntPtr GetStdHandle(int handle);
[DllImport("kernel32.dll")] public static extern bool GetConsoleMode(IntPtr handle, out uint mode);
[DllImport("kernel32.dll")] public static extern bool SetConsoleMode(IntPtr handle, uint mode);
'@
  $stdin = [NetStock.ConsoleMode]::GetStdHandle(-10)
  $mode = [uint32]0
  if ([NetStock.ConsoleMode]::GetConsoleMode($stdin, [ref]$mode)) {
    [void][NetStock.ConsoleMode]::SetConsoleMode($stdin, (($mode -band (-bnot [uint32]0x40)) -bor [uint32]0x80))
  }
} catch { }

Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '  Instalador de NetStock (copia local para esta PC)' -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host "  Carpeta: $Folder"

# ---------------------------------------------------------------- 1. Programs
Write-Step 'Programas necesarios (Git, Docker Desktop, mkcert)'
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
  Write-Warn 'Falta winget. Instala "Instalador de aplicación" (App Installer) desde Microsoft Store y vuelve a abrir el instalador.'
  exit 1
}
Write-Info 'Al instalarlos con winget se aceptan las licencias de Git, Docker Desktop y mkcert.'

$needsRestart = $false
$packages = @(
  @{ Id = 'Git.Git'; Name = 'Git'; Scope = 'machine'; Present = { [bool](Find-Git) } },
  @{ Id = 'FiloSottile.mkcert'; Name = 'mkcert'; Scope = 'machine'; Present = { [bool](Find-Mkcert) } },
  @{ Id = 'Docker.DockerDesktop'; Name = 'Docker Desktop'; Present = { Test-Path (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe') } }
)
Update-SessionPath
foreach ($p in $packages) {
  if (& $p.Present) { Write-Ok "$($p.Name): ya está instalado"; continue }
  Write-Info "Instalando $($p.Name) (puede tardar varios minutos)..."
  # Machine scope for the packages that offer it: a per-user install would only exist for the admin account.
  $scopeArgs = @()
  if ($p.Scope) { $scopeArgs = @('--scope', $p.Scope) }
  Invoke-Native { winget install --id $p.Id -e --silent @scopeArgs --accept-source-agreements --accept-package-agreements } | Out-Null
  $code = $LASTEXITCODE
  Update-SessionPath
  if ($code -eq 3010) { $needsRestart = $true }
  if (-not (& $p.Present)) {
    if ($p.Id -eq 'Docker.DockerDesktop' -and $code -eq 0) { $needsRestart = $true }
    elseif ($code -eq -1978335107) {
      # 0x8A15007D: winget refuses to touch a package installed only for one user from an admin window.
      Write-Warn "$($p.Name) ya está instalado solo para un usuario de Windows y winget no lo puede usar desde el administrador."
      Write-Warn "Desinstálalo en Configuración > Aplicaciones > Aplicaciones instaladas ($($p.Name)) y vuelve a abrir el instalador:"
      Write-Warn 'se instala de nuevo para toda la PC.'
      exit 1
    }
    else { Write-Warn "No se pudo instalar $($p.Name) (código $code). Revisa el internet y vuelve a abrir el instalador."; exit 1 }
  }
  Write-Ok "$($p.Name): instalado"
}

# ---------------------------------------------------------------- 2. Source code
Write-Step "Descargando NetStock en $Folder"
$git = Find-Git
if (Test-Path (Join-Path $Folder '.git')) {
  $out = Invoke-Native { & $git -c "safe.directory=*" -C $Folder pull --ff-only }
  if ($LASTEXITCODE -ne 0) { Write-Warn "No se pudo actualizar ($($out -join ' ')). Sigo con la versión que ya está." }
  else { Write-Ok 'Actualizado a la última versión' }
} else {
  if ((Test-Path $Folder) -and (Get-ChildItem $Folder -Force | Select-Object -First 1)) {
    Write-Warn "La carpeta $Folder ya existe y no es de NetStock. Bórrala o usa otra carpeta y vuelve a intentar."
    exit 1
  }
  $out = Invoke-Native { & $git clone --depth 1 $Repo $Folder }
  if ($LASTEXITCODE -ne 0) { Write-Warn "No se pudo descargar: $($out -join ' ')"; exit 1 }
  Write-Ok 'Descargado'
}
$root = $Folder
$installer = Join-Path $root 'scripts\instalador\instalar-netstock.bat'

# ---------------------------------------------------------------- 3. WSL and restart
Write-Step 'Subsistema de Windows para Linux (lo usa Docker)'
# "wsl --status" fails when WSL is installed but has no distribution yet (Docker adds its own), so it
# is not a reliable check: a running Docker engine or "wsl --version" means WSL is there.
$wslMarker = Join-Path $root '.wsl-install-attempted'
# Calling wsl.exe before WSL is installed shows a hidden "press any key to install" prompt, so look for
# the installed WSL (C:\Program Files\WSL) instead of asking wsl.exe.
$wslReady = (Test-DockerReady) -or (Test-Path (Join-Path $env:ProgramFiles 'WSL\wsl.exe'))
if ($wslReady) {
  Write-Ok 'Listo'
} elseif (Test-Path $wslMarker) {
  # Already installed once and restarted: do not loop through restarts.
  Remove-Item $wslMarker -Force
  Write-Warn 'WSL sigue sin instalarse después de reiniciar. Abre "Terminal (administrador)" y corre: winget install --id Microsoft.WSL -e --source winget'
  Write-Warn 'Si dice que falta la virtualización, actívala en el BIOS (Virtualization Technology). Luego reinicia y vuelve a abrir el instalador.'
  exit 1
} else {
  # "wsl --install" failed with "Error catastrófico" on a real PC; the features plus winget's package work.
  Write-Info 'Activando las funciones de Windows para WSL...'
  Invoke-Native { dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart } | Out-Null
  Invoke-Native { dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart } | Out-Null
  Write-Info 'Instalando WSL (tarda unos minutos)...'
  Invoke-Native { winget install --id Microsoft.WSL -e --silent --source winget --accept-source-agreements --accept-package-agreements } | Out-Null
  Set-Content -Path $wslMarker -Value (Get-Date -Format s) -Encoding ASCII
  $needsRestart = $true
}

if ($needsRestart) {
  # Resume automatically after the restart (the copy in C:\NetStock, the USB may be gone).
  Set-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce' -Name 'NetStockInstall' -Value "`"$installer`""
  Write-Host ''
  Write-Warn 'Windows necesita reiniciar para terminar de instalar Docker/WSL.'
  Write-Warn 'Al volver a entrar, el instalador se abre solo para continuar (acepta el permiso de administrador).'
  $answer = Read-Host '    ¿Reiniciar ahora? (S/N)'
  if ($answer -match '^[sS]') { Restart-Computer -Force }
  exit 0
}

if (-not (Start-DockerEngine 420)) {
  Write-Warn 'Docker Desktop no arrancó. Ábrelo desde el menú Inicio, acepta sus condiciones y espera a que diga'
  Write-Warn '"Engine running"; luego vuelve a abrir el instalador. Si sigue igual, reinicia la PC.'
  exit 1
}
Write-Ok 'Docker está corriendo'

# ---------------------------------------------------------------- 4. Settings (.env)
Write-Step 'Configuración'
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) {
  Write-Ok '.env ya existe: se conserva (el administrador y las contraseñas no cambian)'
} else {
  function New-Secret([int]$Bytes) {
    $b = New-Object byte[] $Bytes
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
    return ([Convert]::ToBase64String($b) -replace '[+/=]', '')
  }
  Write-Info 'Crea el usuario administrador de esta copia (no uses la contraseña de producción).'
  $user = Read-Host '    Usuario (Enter = admin)'
  if (-not $user) { $user = 'admin' }
  while ($user -notmatch '^[a-zA-Z0-9._-]{3,32}$') { $user = Read-Host '    Usa de 3 a 32 letras, números, punto o guion. Usuario' }
  $name = Read-Host '    Nombre para mostrar (Enter = Encargado)'
  if (-not $name) { $name = 'Encargado' }
  $name = $name -replace "['\r\n]", ''
  while ($true) {
    $p1 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host '    Contraseña (mínimo 8)' -AsSecureString)))
    $p2 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host '    Repite la contraseña' -AsSecureString)))
    if ($p1 -ne $p2) { Write-Warn 'No coinciden.'; continue }
    if ($p1.Length -lt 8) { Write-Warn 'Debe tener al menos 8 caracteres.'; continue }
    if ($p1 -match "['\r\n]") { Write-Warn 'Sin comillas simples.'; continue }
    break
  }

  $dbPassword = New-Secret 24
  $values = [ordered]@{
    POSTGRES_PASSWORD = $dbPassword
    DATABASE_URL = "postgresql://netstock:$dbPassword@localhost:5433/netstock?schema=public"
    NODE_ENV = 'production'
    JWT_ACCESS_SECRET = New-Secret 48
    SWAGGER_ENABLED = 'false'
    SEED_ADMIN_USERNAME = $user
    SEED_ADMIN_NAME = "'$name'"
    SEED_ADMIN_PASSWORD = "'$p1'"
    SEED_TECH_USERNAME = ''
    SEED_TECH_PASSWORD = ''
    HTTPS_PORT = '8443'
    COMPOSE_FILE = 'docker-compose.yml;docker-compose.local.yml'
  }
  $lines = [Collections.Generic.List[string]](Get-Content (Join-Path $root '.env.example'))
  foreach ($key in $values.Keys) {
    $index = -1
    for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match "^#?\s*$key=") { $index = $i; break } }
    $line = "$key=$($values[$key])"
    if ($index -ge 0) { $lines[$index] = $line } else { $lines.Add($line) }
  }
  # Without BOM: Docker Compose would read it as part of the first variable name.
  [IO.File]::WriteAllText($envFile, (($lines -join "`r`n") + "`r`n"), (New-Object Text.UTF8Encoding($false)))
  $p1 = $null; $p2 = $null
  Write-Ok ".env creado (contraseñas de la base y del token generadas al azar)"
}
$httpsPort = Get-EnvValue $root 'HTTPS_PORT' '8443'

# ---------------------------------------------------------------- 5. HTTPS certificate
Write-Step 'Certificado HTTPS (la cámara del celular solo funciona con HTTPS)'
$mkcert = Find-Mkcert
Write-Info 'Registrando la autoridad certificadora local en esta PC. Si Windows pregunta si instalar el certificado, dale Sí.'
Invoke-Native { & $mkcert -install } | Out-Null
$ips = New-NetStockCertificate $root
if ($ips.Count -eq 0) { Write-Warn 'Esta PC no está conectada a una red (WiFi o cable): el celular no podrá entrar hasta que se conecte.' }
Write-Ok "Certificado para: localhost, $env:COMPUTERNAME $(if ($ips) { ', ' + ($ips -join ', ') })"

# ---------------------------------------------------------------- 6. Firewall and network profile
Write-Step 'Firewall de Windows'
$ruleName = 'NetStock HTTPS (celulares)'
if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP -LocalPort $httpsPort -Action Allow -Profile Private, Domain | Out-Null
}
Write-Ok "Puerto $httpsPort abierto solo en redes privadas"
$public = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' })
foreach ($net in $public) {
  Write-Warn "La red '$($net.Name)' está marcada como pública: Windows no deja entrar a los celulares."
  $answer = Read-Host '    ¿Marcarla como privada? Hazlo solo si es la red del taller, no una WiFi pública (S/N)'
  if ($answer -match '^[sS]') {
    Set-NetConnectionProfile -InterfaceIndex $net.InterfaceIndex -NetworkCategory Private
    Write-Ok "Red '$($net.Name)' marcada como privada"
  }
}

# ---------------------------------------------------------------- 7. Start
Write-Step 'Construyendo y arrancando NetStock (la primera vez tarda de 5 a 15 minutos)'
Push-Location $root
try {
  $out = Invoke-Native { docker compose up -d --build }
  $code = $LASTEXITCODE
  # Pick up a new certificate if the containers were already running.
  if ($code -eq 0) { Invoke-Native { docker compose restart web } | Out-Null }
} finally { Pop-Location }
if ($code -ne 0) {
  Write-Warn 'Docker no pudo arrancar NetStock:'
  $out | Select-Object -Last 15 | ForEach-Object { Write-Host "      $_" }
  exit 1
}
if (-not (Wait-NetStock $root 600)) {
  Write-Warn 'NetStock arrancó pero no responde todavía. Espera un par de minutos y usa el acceso directo NetStock.'
  exit 1
}
Write-Ok 'NetStock está corriendo'

# ---------------------------------------------------------------- 8. Shortcuts
Write-Step 'Accesos directos en el escritorio'
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut((Join-Path $desktop 'NetStock.lnk'))
$link.TargetPath = Join-Path $root 'scripts\instalador\abrir-netstock.bat'
$link.WorkingDirectory = $root
$link.IconLocation = "$env:SystemRoot\System32\shell32.dll,13"
$link.Description = 'Abre NetStock y muestra la dirección para el celular'
$link.Save()
$update = $shell.CreateShortcut((Join-Path $desktop 'Actualizar NetStock.lnk'))
$update.TargetPath = Join-Path $root 'scripts\instalador\actualizar-netstock.bat'
$update.WorkingDirectory = $root
$update.IconLocation = "$env:SystemRoot\System32\shell32.dll,238"
$update.Description = 'Respalda los datos y descarga la última versión de NetStock'
$update.Save()
Copy-Item (Join-Path $root 'certs\public\netstock-ca.crt') (Join-Path $desktop 'NetStock-certificado-celular.crt') -Force
Write-Ok 'NetStock (abre el sistema), Actualizar NetStock y NetStock-certificado-celular.crt (para el celular)'

# ---------------------------------------------------------------- Done
Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host '  NetStock quedó instalado' -ForegroundColor Green
Write-Host '============================================================' -ForegroundColor Green
Write-Host "  En esta PC:     https://localhost:$httpsPort"
foreach ($url in Get-PhoneUrls $httpsPort) { Write-Host "  En el celular:  $url" -ForegroundColor Yellow }
Write-Host ''
Write-Host '  Para el celular (una sola vez): instala el archivo NetStock-certificado-celular.crt del'
Write-Host '  escritorio. Los pasos para Android y iPhone están en la guía que se abre ahora.'
Write-Host '  Después, cada día: doble clic en el acceso directo NetStock.'
Start-Process "https://localhost:$httpsPort"
$guide = Join-Path $root 'docs\INSTALAR-LOCAL.md'
if (Test-Path $guide) { Start-Process notepad.exe $guide }
