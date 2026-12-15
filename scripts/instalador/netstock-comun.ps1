# Shared helpers for the NetStock local install (instalar-netstock.ps1 and abrir-netstock.ps1).
# Windows PowerShell 5.1 compatible. User-facing messages are in Spanish.

$ErrorActionPreference = 'Stop'

function Write-Step([string]$Text) { Write-Host ''; Write-Host "==> $Text" -ForegroundColor Cyan }
function Write-Ok([string]$Text) { Write-Host "    $Text" -ForegroundColor Green }
function Write-Info([string]$Text) { Write-Host "    $Text" }
function Write-Warn([string]$Text) { Write-Host "    $Text" -ForegroundColor Yellow }

<#
  Runs a native program without PowerShell 5.1 turning its stderr into terminating errors.
  Returns the output lines; the exit code stays in $LASTEXITCODE.
#>
function Invoke-Native([scriptblock]$Block) {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Block 2>&1 | ForEach-Object { "$_" } }
  finally { $ErrorActionPreference = $previous }
}

# Programs installed by winget during this session are not in $env:Path yet.
function Update-SessionPath {
  $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $user = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$machine;$user;$(Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin')"
}

<#
  Finds git.exe even when it is not in this session's PATH: a per-user install (another account's
  profile when the administrator is a different user) or a machine install made by this script.
#>
function Find-Git {
  $cmd = Get-Command git -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    (Join-Path $env:ProgramFiles 'Git\cmd\git.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Git\cmd\git.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Git\cmd\git.exe')
  ) + @(Get-ChildItem 'C:\Users\*\AppData\Local\Programs\Git\cmd\git.exe' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) { $env:Path = "$(Split-Path -Parent $c);$env:Path"; return $c }
  }
  return $null
}

function Find-Mkcert {
  $cmd = Get-Command mkcert -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\mkcert.exe'),
    (Join-Path $env:ProgramFiles 'WinGet\Links\mkcert.exe')
  ) + @(Get-ChildItem 'C:\Users\*\AppData\Local\Microsoft\WinGet\Links\mkcert.exe' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
  foreach ($c in $candidates) { if (Test-Path $c) { return $c } }
  $packages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
  if (Test-Path $packages) {
    $found = Get-ChildItem $packages -Filter 'mkcert*.exe' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found.FullName }
  }
  return $null
}

<#
  IPv4 addresses the phones can reach: adapters that are up and either have a default gateway or are
  a physical Wi-Fi/Ethernet card (a fixed IP is often set without a gateway). Virtual adapters (WSL,
  Docker, Hyper-V) are left out.
#>
function Get-LanIPs {
  $physical = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue |
      Where-Object { $_.Status -eq 'Up' } | ForEach-Object { $_.ifIndex })
  $ips = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
    Where-Object { $_.NetAdapter.Status -eq 'Up' -and ($_.IPv4DefaultGateway -or $physical -contains $_.InterfaceIndex) } |
    ForEach-Object { $_.IPv4Address.IPAddress } |
    Where-Object { $_ -and $_ -notlike '169.254.*' -and $_ -notlike '127.*' }
  return @($ips | Select-Object -Unique)
}

function Get-PhoneUrls([string]$Port) {
  return @(Get-LanIPs | ForEach-Object { "https://${_}:$Port" })
}

<#
  Issues the HTTPS certificate with mkcert for localhost, the PC name and its current network IPs,
  and copies the local certificate authority to certs\public for the phones.
#>
function New-NetStockCertificate([string]$Root) {
  $mkcert = Find-Mkcert
  if (-not $mkcert) { throw 'No encontré mkcert. Vuelve a correr instalar-netstock.bat.' }
  $local = Join-Path $Root 'certs\local'
  $public = Join-Path $Root 'certs\public'
  New-Item -ItemType Directory -Force -Path $local, $public | Out-Null

  $ips = @(Get-LanIPs)
  $names = @('localhost', '127.0.0.1', $env:COMPUTERNAME) + $ips
  $out = Invoke-Native { & $mkcert -cert-file (Join-Path $local 'netstock.pem') -key-file (Join-Path $local 'netstock-key.pem') @names }
  if ($LASTEXITCODE -ne 0) { throw "mkcert no pudo crear el certificado: $($out -join ' ')" }

  $caRoot = ((Invoke-Native { & $mkcert -CAROOT }) -join '').Trim()
  Copy-Item (Join-Path $caRoot 'rootCA.pem') (Join-Path $public 'netstock-ca.crt') -Force
  Set-Content -Path (Join-Path $local 'ips.txt') -Value ($ips -join "`r`n") -Encoding ASCII
  return $ips
}

# True when the certificate already covers every current network IP of the PC.
function Test-CertificateCurrent([string]$Root) {
  $local = Join-Path $Root 'certs\local'
  if (-not (Test-Path (Join-Path $local 'netstock.pem'))) { return $false }
  $saved = @()
  $file = Join-Path $local 'ips.txt'
  if (Test-Path $file) { $saved = @(Get-Content $file | Where-Object { $_ }) }
  foreach ($ip in Get-LanIPs) { if ($saved -notcontains $ip) { return $false } }
  return $true
}

function Test-DockerReady {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { return $false }
  Invoke-Native { docker info } | Out-Null
  return ($LASTEXITCODE -eq 0)
}

# Starts Docker Desktop if needed and waits until the engine answers (up to $Seconds).
function Start-DockerEngine([int]$Seconds = 300) {
  Update-SessionPath
  if (Test-DockerReady) { return $true }
  $exe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (-not (Test-Path $exe)) { return $false }
  Start-Process $exe
  Write-Info 'Esperando a Docker Desktop (la primera vez tarda unos minutos)...'
  Write-Info 'Si aparece una ventana de Docker con condiciones de uso, dale Accept; la cuenta de Docker no es necesaria (Skip).'
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 5
    if (Test-DockerReady) { return $true }
  }
  return $false
}

# Reads one value from the .env file (quotes removed).
function Get-EnvValue([string]$Root, [string]$Name, [string]$Default = '') {
  $file = Join-Path $Root '.env'
  if (-not (Test-Path $file)) { return $Default }
  foreach ($line in Get-Content $file) {
    if ($line -match "^\s*$([regex]::Escape($Name))=(.*)$") { return $Matches[1].Trim().Trim("'").Trim('"') }
  }
  return $Default
}

# Waits until the API answers through the web container (HTTP, only reachable from this PC).
function Wait-NetStock([string]$Root, [int]$Seconds = 900) {
  $port = Get-EnvValue $Root 'WEB_PORT' '8088'
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $r = Invoke-WebRequest "http://127.0.0.1:$port/api/health/live" -UseBasicParsing -TimeoutSec 5
      if ($r.StatusCode -eq 200) { return $true }
    } catch { }
    Start-Sleep -Seconds 5
  }
  return $false
}
