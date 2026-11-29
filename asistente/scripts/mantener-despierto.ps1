# Evita que Windows suspenda la laptop mientras JARVIS este encendido.
# Se cierra solo cuando JARVIS se apaga.
Add-Type -Namespace Jarvis -Name Energia -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
while ($true) {
  [Jarvis.Energia]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null
  Start-Sleep -Seconds 30
  if (-not (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue)) { break }
}
[Jarvis.Energia]::SetThreadExecutionState([uint32]"0x80000000") | Out-Null
