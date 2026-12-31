# Instala JARVIS en Windows, o lo actualiza si ya lo tienes (tu memoria, tu voz y tus skills se quedan).
#   irm https://isaacrosarojas-code.github.io/jarvis/instalar.ps1 | iex
# Baja el instalador de la ultima version de GitHub Releases (isaacrosarojas-code/jarvis) y lo corre sin preguntas.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = 'isaacrosarojas-code/jarvis'
# Donde esta instalado (se pudo elegir otro disco): lo dice el registro; si no, la carpeta de siempre.
function Donde {
  $u = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq 'JARVIS' -and $_.InstallLocation } | Select-Object -First 1
  if ($u) { return (Join-Path $u.InstallLocation 'JARVIS.exe') }
  return (Join-Path $env:LOCALAPPDATA 'Programs\JARVIS\JARVIS.exe')
}
$app = Donde
$ya = Test-Path $app

function Paso($n, $texto) { Write-Host ('  [' + $n + '/4] ') -ForegroundColor DarkCyan -NoNewline; Write-Host $texto -ForegroundColor White }
Clear-Host
Write-Host ''
Write-Host '        _   _   ___ __   __ ___  ___ ' -ForegroundColor Cyan
Write-Host '     _ | | /_\ | _ \ \ / /|_ _|/ __|' -ForegroundColor Cyan
Write-Host '    | || |/ _ \|   / \ V /  | | \__ \' -ForegroundColor Cyan
Write-Host '     \__//_/ \_\_|_\  \_/  |___||___/' -ForegroundColor Cyan
Write-Host ''
Write-Host '    ASISTENTE PERSONAL INTELIGENTE  -  WINDOWS' -ForegroundColor DarkYellow
Write-Host '    -------------------------------------------' -ForegroundColor DarkCyan
Write-Host ''
Write-Host ($(if ($ya) { '  Ya tienes JARVIS: lo actualizo a la ultima version. Tu memoria, tu voz y tus videos se quedan.' } else { '  Instalo JARVIS por primera vez. Tarda 1 o 2 minutos.' })) -ForegroundColor Gray
Write-Host ''
Paso 1 'Buscando la ultima version...'
$r = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'jarvis-instalador' }
$a = $r.assets | Where-Object { $_.name -match '^JARVIS-Setup-.*\.exe$' } | Select-Object -First 1
if (-not $a) { throw 'No encontre el instalador de Windows en la ultima version.' }
Paso 2 "Bajando JARVIS $($r.tag_name) ($([math]::Round($a.size / 1MB)) MB)..."
$archivo = Join-Path $env:TEMP $a.name
Invoke-WebRequest $a.browser_download_url -OutFile $archivo -UseBasicParsing

# Si hay un JARVIS de antes (el que corria en el navegador), se apaga para que no se pelee con este por el puerto 8787.
# Al abrirse, JARVIS 2.0 termina de retirarlo: guarda su programa en _jarvis_antiguo y sigue con su memoria y su voz.
Get-ChildItem ([Environment]::GetFolderPath('MyDocuments')), (Join-Path $env:USERPROFILE 'OneDrive\Documents'), (Join-Path $env:USERPROFILE 'OneDrive\Documentos') -Filter jarvis -Directory -ErrorAction SilentlyContinue |
  Where-Object { Test-Path (Join-Path $_.FullName 'cerebro') } | ForEach-Object { Set-Content -Path (Join-Path $_.FullName 'apagado.flag') -Value 'apagado' -Encoding ASCII -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'vigilante\.ps1|observador\.ps1|mantener-despierto\.ps1|iniciar-studio\.ps1|iniciar-jarvis\.ps1' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-NetTCPConnection -LocalPort 8787,5173,8790 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }

# Si esta abierto, se cierra para poder reemplazarlo (lo tuyo vive en tu carpeta de datos, no se toca).
Get-Process JARVIS -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
Paso 3 'Instalando (sin permisos de administrador)...'
Start-Process $archivo -ArgumentList '/S' -Wait
Remove-Item $archivo -Force -ErrorAction SilentlyContinue
$app = Donde
if (-not (Test-Path $app)) { throw 'El instalador termino pero no encuentro JARVIS. Abre el .exe a mano desde la pagina de descargas.' }
Paso 4 'Abriendo JARVIS...'
Write-Host ''
Write-Host "  LISTO: JARVIS $($r.tag_name) esta instalado." -ForegroundColor Green
Write-Host '  Al abrir, instala solo sus skills para Claude Code. Para claude.ai, sube los .zip de la pagina de descargas.'
Start-Process $app
