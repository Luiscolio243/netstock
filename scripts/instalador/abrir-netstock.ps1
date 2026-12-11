<#
.SYNOPSIS
  Daily launcher of the local NetStock (desktop shortcut "NetStock").

.DESCRIPTION
  Starts Docker Desktop if needed, re-issues the HTTPS certificate when the PC got a new IP on the
  WiFi (otherwise the phones would get a certificate error), starts the containers, opens NetStock
  in the browser and shows the address to type on the phone. No administrator needed.
#>
. (Join-Path $PSScriptRoot 'netstock-comun.ps1')

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if (-not (Test-Path (Join-Path $root '.env'))) {
  Write-Warn "No encontré la instalación en $root. Corre primero instalar-netstock.bat."
  exit 1
}
$httpsPort = Get-EnvValue $root 'HTTPS_PORT' '8443'

Write-Step 'Arrancando Docker'
if (-not (Start-DockerEngine 300)) {
  Write-Warn 'Docker Desktop no arrancó. Ábrelo desde el menú Inicio, espera a que diga "Engine running" y vuelve a abrir NetStock.'
  exit 1
}
Write-Ok 'Listo'

$renewed = $false
if (-not (Test-CertificateCurrent $root)) {
  Write-Step 'La PC cambió de dirección en la red: renuevo el certificado HTTPS'
  New-NetStockCertificate $root | Out-Null
  $renewed = $true
  Write-Ok 'Listo (el celular no tiene que instalar nada nuevo)'
}

Write-Step 'Arrancando NetStock'
Push-Location $root
try {
  $out = Invoke-Native { docker compose up -d }
  $code = $LASTEXITCODE
  if ($code -eq 0 -and $renewed) { Invoke-Native { docker compose restart web } | Out-Null }
} finally { Pop-Location }
if ($code -ne 0) {
  Write-Warn 'Docker no pudo arrancar NetStock:'
  $out | Select-Object -Last 15 | ForEach-Object { Write-Host "      $_" }
  exit 1
}
if (-not (Wait-NetStock $root 180)) {
  Write-Warn 'NetStock no responde todavía. Espera un minuto y vuelve a abrir el acceso directo.'
  exit 1
}
Write-Ok 'NetStock está corriendo'

Start-Process "https://localhost:$httpsPort"
Write-Host ''
Write-Host "  En esta PC:     https://localhost:$httpsPort"
$urls = Get-PhoneUrls $httpsPort
if ($urls.Count -eq 0) { Write-Warn 'Esta PC no está conectada a una red: el celular no puede entrar.' }
foreach ($url in $urls) { Write-Host "  En el celular:  $url" -ForegroundColor Yellow }
Write-Host ''
Write-Host '  El celular debe estar en la misma WiFi que esta PC. Puedes cerrar esta ventana:'
Write-Host '  NetStock sigue corriendo mientras Docker Desktop esté abierto.'
