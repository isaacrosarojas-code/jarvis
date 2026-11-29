# Descarga Piper (voz neural que funciona sin internet) y voces en espanol.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$OutputEncoding = New-Object System.Text.UTF8Encoding $false
$dir = Split-Path -Parent $PSScriptRoot
$p = Join-Path $dir 'piper'
New-Item -ItemType Directory -Force -Path $p, (Join-Path $p 'voces') | Out-Null

if (-not (Test-Path (Join-Path $p 'piper\piper.exe'))) {
  Write-Host 'Descargando motor Piper...'
  Invoke-WebRequest 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip' -OutFile (Join-Path $p 'piper.zip')
  Expand-Archive (Join-Path $p 'piper.zip') -DestinationPath $p -Force
  Remove-Item (Join-Path $p 'piper.zip')
}

$voces = @(
  @{ n = 'es_MX-ald-medium';    u = 'es/es_MX/ald/medium' },
  @{ n = 'es_ES-davefx-medium'; u = 'es/es_ES/davefx/medium' }
)
foreach ($v in $voces) {
  $dest = Join-Path $p ("voces\" + $v.n + '.onnx')
  if (-not (Test-Path $dest)) {
    Write-Host ('Descargando voz ' + $v.n + ' ...')
    $base = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/' + $v.u + '/' + $v.n
    Invoke-WebRequest ($base + '.onnx?download=true') -OutFile $dest
    Invoke-WebRequest ($base + '.onnx.json?download=true') -OutFile ($dest + '.json')
  }
}

Write-Host 'Probando la voz...'
$exe = Join-Path $p 'piper\piper.exe'
$model = Join-Path $p 'voces\es_MX-ald-medium.onnx'
'Hola señor. Mi nueva voz ya está instalada y funciona sin internet.' | & $exe -m $model -f (Join-Path $p 'prueba.wav') 2>$null
if (Test-Path (Join-Path $p 'prueba.wav')) {
  Write-Host 'VOZ INSTALADA CORRECTAMENTE'
  (New-Object Media.SoundPlayer (Join-Path $p 'prueba.wav')).PlaySync()
} else {
  Write-Host 'ERROR: no se pudo generar la voz de prueba'
}
