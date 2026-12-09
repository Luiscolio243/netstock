<#
.SYNOPSIS
  Crea un certificado HTTPS local para probar la PWA desde el celular en la misma red WiFi.

.DESCRIPTION
  La cámara del navegador solo funciona con HTTPS. Este script usa mkcert para:
    1. Crear (una sola vez) una autoridad certificadora local y registrarla en Windows.
    2. Emitir un certificado válido para localhost y las IP de esta PC en la red local.
  El certificado queda en apps/web/certs/ (ignorado por git) y Vite lo usa automáticamente.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/dev-certs.ps1
#>
$ErrorActionPreference = 'Stop'

$mkcert = Get-Command mkcert -ErrorAction SilentlyContinue
if (-not $mkcert) {
  $candidate = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\mkcert.exe'
  if (Test-Path $candidate) { $mkcert = Get-Command $candidate }
}
if (-not $mkcert) {
  Write-Host 'mkcert no está instalado. Instálalo con:' -ForegroundColor Yellow
  Write-Host '  winget install --id FiloSottile.mkcert -e'
  exit 1
}
$mkcertPath = $mkcert.Source

# IPv4 addresses of this PC on the local network (Wi-Fi / Ethernet), excluding loopback and link-local.
$ips = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -in 'Dhcp', 'Manual' } |
  Select-Object -ExpandProperty IPAddress -Unique

$root = Split-Path -Parent $PSScriptRoot
$certDir = Join-Path $root 'apps\web\certs'
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

Write-Host 'Registrando la autoridad certificadora local en Windows (puede pedir confirmación)...' -ForegroundColor Cyan
& $mkcertPath -install

$names = @('localhost', '127.0.0.1', '::1') + $ips
& $mkcertPath -cert-file (Join-Path $certDir 'dev-cert.pem') -key-file (Join-Path $certDir 'dev-key.pem') @names

$caRoot = (& $mkcertPath -CAROOT).Trim()
Copy-Item (Join-Path $caRoot 'rootCA.pem') (Join-Path $certDir 'netstock-dev-ca.crt') -Force

Write-Host ''
Write-Host 'Listo. Certificado válido para:' -ForegroundColor Green
$names | ForEach-Object { Write-Host "  - $_" }
Write-Host ''
Write-Host 'Siguiente paso en el celular: instala la autoridad certificadora que está en' -ForegroundColor Cyan
Write-Host "  $(Join-Path $certDir 'netstock-dev-ca.crt')"
Write-Host '(ver README, sección "Probar en el celular"). Luego corre: npm run dev'
foreach ($ip in $ips) { Write-Host "  y abre en el celular: https://${ip}:5173" }
