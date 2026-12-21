[CmdletBinding()]
param(
    [Parameter(Mandatory)][System.Net.IPAddress]$TvAddress,
    [Parameter(Mandatory)][System.Net.IPAddress]$ListenAddress,
    [ValidateRange(1024,65535)][int]$HttpsPort = 8443,
    [string]$Caddy = 'caddy'
)
$ErrorActionPreference = 'Stop'
foreach ($address in @($TvAddress, $ListenAddress)) {
    if ($address.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) {
        throw 'Esta configuración requiere direcciones IPv4 privadas.'
    }
    $octets = $address.GetAddressBytes()
    $isPrivate = ($octets[0] -eq 10) -or ($octets[0] -eq 192 -and $octets[1] -eq 168) -or
        ($octets[0] -eq 172 -and $octets[1] -ge 16 -and $octets[1] -le 31)
    if (-not $isPrivate) { throw 'Usa las direcciones de tu red doméstica, no direcciones públicas.' }
}
$program = Get-Command $Caddy -CommandType Application -ErrorAction Stop
$env:LUMA_TELEVISION = "${TvAddress}:8686"
$env:LUMA_ADDRESS = "$ListenAddress"
$env:LUMA_LISTEN = "$ListenAddress"
$env:LUMA_HTTPS_PORT = "$HttpsPort"
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    & $program.Source validate --config server/Caddyfile --adapter caddyfile
    if ($LASTEXITCODE) { throw 'No se pudo validar Caddy.' }
    Write-Host "Abre https://${ListenAddress}:$HttpsPort en Safari."
    Write-Host 'Consulta docs/iphone.md para el certificado. Ctrl+C detiene el servidor.'
    & $program.Source run --config server/Caddyfile --adapter caddyfile
    if ($LASTEXITCODE) { throw "Caddy terminó con el código $LASTEXITCODE." }
} finally { Pop-Location }
