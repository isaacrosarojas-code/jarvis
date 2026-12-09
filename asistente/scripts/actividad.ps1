# Observador de actividad de JARVIS (lo enciende el puente si esta activado en Opciones - Asistente).
# Cada minuto anota que programa y que ventana estas usando (solo en tu laptop,
# en jarvis-actividad.log de la carpeta de datos de JARVIS). No toma capturas ni graba
# teclas. Se pausa si existe el archivo jarvis-observador-pausa.
# Uno solo a la vez: si el puente se reinicia, no se juntan dos.
$unico = New-Object System.Threading.Mutex($false, 'Local\JarvisObservadorActividad')
if (-not $unico.WaitOne(0)) { exit }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class FG {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII p);
  public static uint IdleMs() { LII l = new LII(); l.cbSize = 8; GetLastInputInfo(ref l); return (uint)Environment.TickCount - l.dwTime; }
}
'@
$datos = if ($env:JARVIS_DATOS) { $env:JARVIS_DATOS } else { $env:USERPROFILE }
$log   = Join-Path $datos 'jarvis-actividad.log'
$pausa = Join-Path $datos 'jarvis-observador-pausa'
$ultimo = ''
while ($true) {
  if (-not (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue)) { break }
  if (-not (Test-Path $pausa)) {
    try {
      $h = [FG]::GetForegroundWindow()
      $sb = New-Object System.Text.StringBuilder 512
      [void][FG]::GetWindowText($h, $sb, 512)
      $procId = [uint32]0
      [void][FG]::GetWindowThreadProcessId($h, [ref]$procId)
      $proc = (Get-Process -Id $procId -ErrorAction SilentlyContinue).ProcessName
      $titulo = $sb.ToString()
      if ($titulo.Length -gt 120) { $titulo = $titulo.Substring(0, 120) }
      if ([FG]::IdleMs() -ge 300000) { $estado = 'AUSENTE (sin usar la laptop)' } else { $estado = "$proc | $titulo" }
      if ($estado -ne $ultimo) {
        Add-Content -Path $log -Value ('{0:yyyy-MM-dd HH:mm} {1}' -f (Get-Date), $estado) -Encoding UTF8
        $ultimo = $estado
        $lineas = @(Get-Content $log -Encoding UTF8)
        if ($lineas.Count -gt 400) { $lineas | Select-Object -Last 300 | Set-Content $log -Encoding UTF8 }
      }
    } catch { }
  }
  Start-Sleep -Seconds 60
}
