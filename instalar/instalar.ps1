# Instala JARVIS en Windows, o lo actualiza si ya lo tienes (tu memoria, tu voz y tus skills se quedan).
#   irm https://__PAGINA__/instalar.ps1 | iex
# Baja el instalador de la última versión de GitHub Releases (__REPO__) y lo corre sin preguntas.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = '__REPO__'
# Dónde está instalado (se pudo elegir otro disco): lo dice el registro; si no, la carpeta de siempre.
function Donde {
  $u = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq 'JARVIS' -and $_.InstallLocation } | Select-Object -First 1
  if ($u) { return (Join-Path $u.InstallLocation 'JARVIS.exe') }
  return (Join-Path $env:LOCALAPPDATA 'Programs\JARVIS\JARVIS.exe')
}
$app = Donde
$ya = Test-Path $app

Write-Host ''
Write-Host '  JARVIS 2.0 · Windows' -ForegroundColor Cyan
Write-Host ($(if ($ya) { '  Ya lo tienes: lo actualizo a la última versión.' } else { '  Lo instalo por primera vez.' }))
$r = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'jarvis-instalador' }
$a = $r.assets | Where-Object { $_.name -match '^JARVIS-Setup-.*\.exe$' } | Select-Object -First 1
if (-not $a) { throw 'No encontré el instalador de Windows en la última versión.' }
Write-Host "  Bajando $($a.name) ($([math]::Round($a.size / 1MB)) MB)..."
$archivo = Join-Path $env:TEMP $a.name
Invoke-WebRequest $a.browser_download_url -OutFile $archivo -UseBasicParsing

# Si está abierto, se cierra para poder reemplazarlo (lo tuyo vive en tu carpeta de datos, no se toca).
Get-Process JARVIS -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
Write-Host '  Instalando...'
Start-Process $archivo -ArgumentList '/S' -Wait
Remove-Item $archivo -Force -ErrorAction SilentlyContinue
$app = Donde
if (-not (Test-Path $app)) { throw 'El instalador terminó pero no encuentro JARVIS. Abre el .exe a mano desde la página de descargas.' }
Write-Host "  Listo: JARVIS $($r.tag_name). Lo abro." -ForegroundColor Green
Write-Host '  Al abrir, instala solo sus skills para Claude Code. Para claude.ai, sube los .zip de la página de descargas.'
Start-Process $app
