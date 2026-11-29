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

# Si hay un JARVIS de antes (el que corria en el navegador), se apaga para que no se pelee con este por el puerto 8787.
# Al abrirse, JARVIS 2.0 termina de retirarlo: guarda su programa en _jarvis_antiguo y sigue con su memoria y su voz.
Get-ChildItem ([Environment]::GetFolderPath('MyDocuments')), (Join-Path $env:USERPROFILE 'OneDrive\Documents'), (Join-Path $env:USERPROFILE 'OneDrive\Documentos') -Filter jarvis -Directory -ErrorAction SilentlyContinue |
  Where-Object { Test-Path (Join-Path $_.FullName 'cerebro') } | ForEach-Object { Set-Content -Path (Join-Path $_.FullName 'apagado.flag') -Value 'apagado' -Encoding ASCII -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'vigilante\.ps1|observador\.ps1|mantener-despierto\.ps1|iniciar-studio\.ps1|iniciar-jarvis\.ps1' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-NetTCPConnection -LocalPort 8787,5173,8790 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }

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
